#!/usr/bin/env node
// Health probe for the browser-side search engines.
//
//   npm run engines:health
//   npm run engines:health -- --query "quantum error correction" --only hn,crossref
//   npm run engines:health -- --json          # machine-readable, nothing else on stdout
//   npm run engines:health -- --strict        # also fail on empty and slow engines
//
// `engines:verify` asks the *deployed* web-search function whether its engines answer; it needs
// .env, a live Supabase project and a deployed function. This script asks the other question, and
// it works on a bare checkout with no credentials: are the keyless public APIs the browser engines
// parse still shaped the way those parsers expect?
//
// Nothing here re-implements an engine. The real `src/lib/clientEngines.ts` is bundled with the
// esbuild that ships with vite and imported, so a parser that drifts from its endpoint fails here
// for the same reason it would fail in the browser. Only the browser edges are stubbed — `window`
// timers and `DOMParser` — which is the same split the experiment suites use.
//
// Exit codes: 0 healthy, 1 an engine is broken or its parser no longer matches the response,
// 2 the probe could not run at all.

import { asUrl, bundle, tmpPath } from '../experiments/lib/build.mjs';

const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 && args[at + 1] ? args[at + 1] : fallback;
};
const has = (name) => args.includes(`--${name}`);

const QUERY = flag('query', 'protein folding');
const LIMIT = Number(flag('limit', '5'));
const ONLY = flag('only', '')
  .split(',')
  .map((id) => id.trim())
  .filter(Boolean);
const AS_JSON = has('json');
const STRICT = has('strict');

/** Past this, an engine answered but would have spent most of the client's 8s budget doing it. */
const SLOW_MS = Number(flag('slow-ms', '4000'));

/** The engines' own `fetchJson` gives up at 8s; this is the outer guard for a hang that outlives it. */
const HARD_TIMEOUT_MS = Number(flag('timeout', '20000'));

// ── the browser edges, stubbed ────────────────────────────────────────────────
// `fetchJson` arms its abort timer through `window.setTimeout`, and the HTML-to-text helper parses
// fragments with `DOMParser`. Both are browser-only, so Node needs stand-ins. Neither carries any
// of the logic under test: the parsers, the URLs and the field names all stay the real ones.
globalThis.window = {
  setTimeout: (...callArgs) => setTimeout(...callArgs),
  clearTimeout: (...callArgs) => clearTimeout(...callArgs),
};

globalThis.DOMParser = class {
  parseFromString(html) {
    const text = String(html)
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, ' ')
      // the entities these engines actually emit in a title or a body; a full decoder is not the
      // point of the stub, and an undecoded `&amp;` would only ever shorten a snippet
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#3[49];/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
    return { body: { textContent: text } };
  }
};

// ── fetching, with the response body kept ─────────────────────────────────────
// The defect this script exists to make visible: a public API that answers a throttled request
// with HTTP 200 and a paragraph of plain text instead of JSON. `fetchJson` sees `resp.ok`, calls
// `resp.json()`, the parse throws, the catch swallows it, and the engine reports the same empty
// list it would report for "nothing matched". Instrumenting `fetch` is what tells those apart —
// the status alone never will.
const captures = [];
const realFetch = globalThis.fetch;

globalThis.fetch = async (url, init) => {
  const started = Date.now();
  const capture = { url: String(url), status: 0, contentType: '', bytes: 0, json: false, jsonError: '', keys: [], ms: 0 };
  captures.push(capture);
  try {
    const response = await realFetch(url, init);
    capture.status = response.status;
    capture.contentType = response.headers.get('content-type') ?? '';
    // clone() so the engine's own .json() still receives an unread body
    const body = await response.clone().text().catch(() => '');
    capture.bytes = Buffer.byteLength(body, 'utf8');
    try {
      const parsed = JSON.parse(body);
      capture.json = true;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) capture.keys = Object.keys(parsed).slice(0, 6);
      else if (Array.isArray(parsed)) capture.keys = ['[array]'];
    } catch (error) {
      capture.jsonError = String(error.message ?? error).slice(0, 80);
      capture.preview = body.replace(/\s+/g, ' ').trim().slice(0, 90);
    }
    capture.ms = Date.now() - started;
    return response;
  } catch (error) {
    capture.ms = Date.now() - started;
    capture.error = String(error?.name ?? error).slice(0, 60);
    throw error;
  }
};

// ── the engines, from the shipping source ─────────────────────────────────────
let engines;
try {
  const out = tmpPath('clientEngines.mjs');
  bundle('src/lib/clientEngines.ts', out);
  ({ CLIENT_ENGINES: engines } = await import(`${asUrl(out)}?t=${Date.now()}`));
} catch (error) {
  console.error(`Could not bundle src/lib/clientEngines.ts: ${error.message ?? error}`);
  process.exit(2);
}

const selected = ONLY.length ? engines.filter((engine) => ONLY.includes(engine.id)) : engines;
if (selected.length === 0) {
  console.error(`No client engine matched --only ${ONLY.join(',')}`);
  process.exit(2);
}

const hostOf = (raw) => {
  try {
    return new URL(raw).hostname.replace(/^www\./, '');
  } catch {
    return '?';
  }
};

/** The shape every Source is supposed to have, checked against what the parser actually returned. */
function contractIssues(engineId, results) {
  const issues = [];
  results.forEach((result, index) => {
    const at = `${engineId}[${index}]`;
    if (typeof result.url !== 'string' || !/^https?:\/\//.test(result.url)) issues.push(`${at}: no usable url`);
    if (typeof result.title !== 'string' || result.title.trim() === '') issues.push(`${at}: no title`);
    if (typeof result.snippet !== 'string') issues.push(`${at}: snippet is not a string`);
    if (result.source_engine !== engineId) issues.push(`${at}: source_engine is "${result.source_engine}", expected "${engineId}"`);
    if (result.url && result.url.length > 2048) issues.push(`${at}: url over 2048 chars`);
  });
  return issues;
}

async function probe(engine) {
  captures.length = 0;
  const started = Date.now();
  let results = [];
  let thrown = '';
  try {
    results = await Promise.race([
      engine.search(QUERY, Math.max(3, Math.min(LIMIT, 10))),
      new Promise((_, reject) => setTimeout(() => reject(new Error('probe timeout')), HARD_TIMEOUT_MS)),
    ]);
    if (!Array.isArray(results)) {
      thrown = `search() returned ${typeof results}, not an array`;
      results = [];
    }
  } catch (error) {
    thrown = String(error.message ?? error).slice(0, 80);
    results = [];
  }
  const ms = Date.now() - started;
  const net = captures.map((capture) => ({ ...capture }));
  const issues = contractIssues(engine.id, results);

  // One classification, most severe first, so the exit code has a single thing to read.
  let status = 'ok';
  const notes = [];
  const failedRequest = net.find((c) => c.error || c.status >= 400 || c.status === 0);
  const nonJson = net.find((c) => c.status === 200 && !c.json);
  // `fetchJson` arms its own AbortController, so an abort here is the engine spending its whole 8s
  // budget and giving up — a timeout, which is a different repair from a 4xx or a 5xx.
  const timedOut = net.find((c) => c.error === 'AbortError');

  if (thrown) {
    status = 'error';
    notes.push(thrown);
  } else if (net.length === 0) {
    // the parser declined before reaching the network — crt.sh does this for a query with no domain
    status = 'no-request';
    notes.push('parser returned before any request (query has nothing it can use)');
  } else if (timedOut) {
    status = 'timeout';
    notes.push(`no answer within 8000ms from ${hostOf(timedOut.url)}`);
  } else if (failedRequest) {
    status = 'http-error';
    notes.push(`${failedRequest.status || failedRequest.error || 'no status'} ${hostOf(failedRequest.url)}`);
  } else if (nonJson) {
    // the silent-degradation case: a 200 whose body is not the JSON the parser expects
    status = 'not-json';
    notes.push(`200 but not JSON from ${hostOf(nonJson.url)}: ${nonJson.preview || nonJson.jsonError}`);
  } else if (results.length === 0) {
    status = 'empty';
    notes.push(`parsed ${net[0].keys.join(',') || 'nothing'} and found 0 results`);
  } else if (ms >= SLOW_MS) {
    status = 'slow';
    notes.push(`${ms}ms against the engine's own 8000ms budget`);
  }
  if (issues.length) {
    if (status === 'ok' || status === 'slow') status = 'contract';
    notes.push(`${issues.length} contract issue(s): ${issues[0]}`);
  }

  return {
    engine: engine.id,
    label: engine.label,
    status,
    results: results.length,
    ms,
    domains: [...new Set(results.map((result) => hostOf(result.url)))].slice(0, 3),
    requests: net.map((c) => ({ host: hostOf(c.url), status: c.status, json: c.json, bytes: c.bytes, ms: c.ms })),
    notes,
    issues,
    sample: results.slice(0, 2).map((result) => ({ title: String(result.title ?? '').slice(0, 70), url: result.url })),
  };
}

if (!AS_JSON) {
  console.log(`probing ${selected.length} client engine(s) for "${QUERY}"`);
  console.log('no credentials, no Supabase, no deploy — the public APIs the browser calls\n');
}

const outcomes = [];
for (const engine of selected) {
  if (!AS_JSON) process.stdout.write(`→ ${engine.id} … `);
  const outcome = await probe(engine);
  outcomes.push(outcome);
  if (!AS_JSON) {
    const detail = outcome.notes[0] ? ` · ${outcome.notes[0]}` : '';
    console.log(`${outcome.status} (${outcome.results} results, ${outcome.ms}ms)${detail}`);
  }
}

// ── the ledger ────────────────────────────────────────────────────────────────
const worst = {
  error: 0,
  timeout: 0.5,
  'http-error': 1,
  'not-json': 2,
  contract: 3,
  empty: 4,
  slow: 5,
  ok: 6,
  'no-request': 7,
};
const sorted = [...outcomes].sort((a, b) => worst[a.status] - worst[b.status] || b.ms - a.ms);

if (!AS_JSON) {
  console.log('\nengine          status       results     ms  domains');
  for (const outcome of sorted) {
    console.log(
      `${outcome.engine.padEnd(14)} ${outcome.status.padEnd(11)} ${String(outcome.results).padStart(7)} ${String(outcome.ms).padStart(6)}  ${outcome.domains.join(', ') || '—'}`,
    );
  }

  const problems = sorted.filter((outcome) => outcome.status !== 'ok' && outcome.status !== 'no-request');
  if (problems.length) {
    console.log('\nwhat is wrong');
    for (const outcome of problems) {
      console.log(`  · ${outcome.engine} (${outcome.status})`);
      for (const note of outcome.notes) console.log(`      ${note}`);
      for (const issue of outcome.issues.slice(0, 3)) console.log(`      ${issue}`);
    }
  }

  const clean = sorted.filter((outcome) => outcome.status === 'ok');
  if (clean.length) {
    console.log(`\nanswering cleanly: ${clean.map((outcome) => outcome.engine).join(', ')}`);
    const slowest = clean.reduce((a, b) => (a.ms > b.ms ? a : b));
    console.log(`slowest clean engine: ${slowest.engine} at ${slowest.ms}ms`);
  }
}

// The baseline this run is measured against is a date, a query and the shape of every answer, so a
// later run can diff rather than re-litigate. It lands in the gitignored build cache, not in the
// repo: engine health is a fact about the internet on this afternoon, not source.
const stamp = new Date().toISOString();
const record = { probe: 'engine-health', at: stamp, query: QUERY, limit: LIMIT, outcomes };
const recordPath = tmpPath('engine-health.json');
try {
  const { writeFileSync } = await import('node:fs');
  writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);
} catch {
  // a full or read-only cache is not a probe failure
}

if (AS_JSON) {
  console.log(JSON.stringify(record, null, 2));
}

const broken = outcomes.filter((outcome) => ['error', 'timeout', 'http-error', 'not-json', 'contract'].includes(outcome.status));
const soft = outcomes.filter((outcome) => ['empty', 'slow'].includes(outcome.status));

if (!AS_JSON) console.log(`\nrecord: ${recordPath}`);

if (broken.length) {
  if (!AS_JSON) {
    console.error(`\nFAILED — ${broken.length} engine(s) broken or no longer matching their parser`);
    for (const outcome of broken) console.error(`  ✗ ${outcome.engine}: ${outcome.status}`);
  }
  process.exit(1);
}

if (STRICT && soft.length) {
  if (!AS_JSON) {
    console.error(`\nFAILED (--strict) — ${soft.length} engine(s) empty or slow`);
    for (const outcome of soft) console.error(`  ✗ ${outcome.engine}: ${outcome.status}`);
  }
  process.exit(1);
}

if (!AS_JSON) {
  const healthy = outcomes.filter((outcome) => outcome.status === 'ok').length;
  console.log(`\n✓ ${healthy}/${outcomes.length} client engines answered with the shape their parser expects`);
  if (soft.length) console.log(`  (not counted as failures: ${soft.map((o) => `${o.engine} ${o.status}`).join(', ')} — rerun with --strict to fail on these)`);
}
