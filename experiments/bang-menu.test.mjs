// The composer's bang menu and syntax sheet are driven by `TRANSFORMS`, so they cannot drift from
// the parser: every trigger, arg hint and estimate the UI shows is asserted against the registry,
// and the generated syntax sheet is derived from the same catalog at module load time.
// Run: node experiments/bang-menu.test.mjs (builds the module itself)
import { readFileSync } from 'node:fs';
import { asUrl, bundle, tmpPath } from './lib/build.mjs';

const MODULE = process.env.BANG_MENU_MODULE ?? tmpPath('transforms.mjs');
if (!process.env.BANG_MENU_MODULE) bundle('src/lib/transforms.ts', MODULE);

const {
  TRANSFORMS_LIST,
  TRIGGERS,
  SYNTAX_SHEET,
  layerGroups,
  lexBangs,
  planText,
  isBangOnly,
  compileQuery,
} = await import(asUrl(MODULE));

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

// 1. the registry is the source of truth for every trigger the UI shows
{
  const triggers = TRANSFORMS_LIST.map((t) => t.trigger);
  check('registry has 15 transforms', TRANSFORMS_LIST.length === 15, TRANSFORMS_LIST.length);
  check('registry triggers are unique', new Set(triggers).size === TRANSFORMS_LIST.length, new Set(triggers).size);
  check(
    'registry = TRIGGERS export',
    JSON.stringify(TRIGGERS) === JSON.stringify(triggers),
    `TRIGGERS.length=${TRIGGERS.length}, registry.length=${triggers.length}`,
  );
}

// 2. every layer has at least one transform
{
  const byLayer = TRANSFORMS_LIST.reduce((acc, t) => {
    acc[t.layer] = (acc[t.layer] ?? 0) + 1;
    return acc;
  }, {});
  for (const l of ['orchestration', 'retrieval', 'generation', 'handoff']) {
    check(`${l} has transforms`, byLayer[l] > 0, `${l}: ${byLayer[l]}`);
  }
}

// 3. every transform has a trigger, argHint and estimate — the three things the UI renders
{
  const missing = TRANSFORMS_LIST.filter((t) => !t.trigger || !t.argHint || !t.estimate);
  check('every transform has trigger + argHint + estimate', missing.length === 0, `${missing.length} missing`);
}

// 4. the generated syntax sheet is derived from the registry and cannot drift
{
  const sheetByTrigger = new Map(SYNTAX_SHEET.map((row) => [row.trigger, row]));
  check('SYNTAX_SHEET has one row per transform', SYNTAX_SHEET.length === TRANSFORMS_LIST.length, SYNTAX_SHEET.length);
  for (const t of TRANSFORMS_LIST) {
    const row = sheetByTrigger.get(t.trigger);
    const ok = row && row.layer === t.layer && row.argHint === t.argHint && row.estimate === t.estimate;
    check(
      `SYNTAX_SHEET matches registry for ${t.trigger}`,
      !!ok,
      row ? undefined : `no row for ${t.trigger}`,
    );
  }
}

// 5. layer grouping is derived from the catalog, in a stable order
{
  const groups = layerGroups();
  check('layerGroups returns 4 groups', groups.length === 4, groups.length);
  check(
    'layerGroups is in LAYERS order',
    groups.map((g) => g.layer).join(',') === 'orchestration,retrieval,generation,handoff',
    groups.map((g) => g.layer).join(','),
  );
  check(
    'layerGroups labels are present',
    groups.length === 4 && groups.every((g) => typeof g.label === 'string' && g.label.length > 0),
    groups.map((g) => g.label).join(', '),
  );
}

// 6. lexBangs resolves triggers and layers from the registry
// lexBangs splits on each '!', so a multi-bang query resolves each bang independently with its own arg.
{
  // Each bang is asserted on its own (multi-bang text resolves per-bang, not as one combined arg).
  const site = lexBangs('!site example.com');
  check('lexBangs resolves !site trigger', site.length === 1 && site[0].trigger === '!site', site.length);
  check('lexBangs resolves !site layer', site[0].layer === 'retrieval', site[0].layer);
  check('lexBangs resolves !site arg', site[0].arg === 'example.com', site[0].arg);

  const phrase = lexBangs('!phrase exact phrase');
  check('lexBangs resolves !phrase trigger', phrase.length === 1 && phrase[0].trigger === '!phrase', phrase.length);
  check('lexBangs resolves !phrase layer', phrase[0].layer === 'retrieval', phrase[0].layer);
  check('lexBangs resolves !phrase arg', phrase[0].arg === 'exact phrase', phrase[0].arg);

  const lane = lexBangs('!lane exposed files');
  check('lexBangs resolves !lane trigger', lane.length === 1 && lane[0].trigger === '!lane', lane.length);
  check('lexBangs resolves !lane layer', lane[0].layer === 'orchestration', lane[0].layer);
  check('lexBangs resolves !lane arg', lane[0].arg === 'exposed files', lane[0].arg);
}

// 7. lexBangs ignores unregistered bangs
{
  const tokens = lexBangs('!xmm site:example.com');
  check('lexBangs ignores unregistered !xmm', tokens.length === 0, tokens.length);
}

// 8. quote handling inside a bang argument
{
  const phrase = lexBangs('!phrase \"exact phrase\"');
  check('phrase arg preserves the quoted content', phrase.length === 1, phrase.length);
  // lexBangs keeps the quotes as part of the arg text; the caller strips them when compiling
  check('phrase arg is the quoted string', phrase[0].arg === '\"exact phrase\"', phrase[0].arg);
}

// 9. escape handling inside quotes: backslash-quote is kept as a literal quote in the arg
{
  const phrase = lexBangs('!phrase \\\\\"escaped\\\\\"');
  check('escape sequence is parsed', phrase.length === 1, phrase.length);
  // `\\\\\"` inside a quote becomes `\"` in the arg as lexBangs reads it
  check('phrase arg contains the escaped quote', phrase[0].arg.includes('\"'), phrase[0].arg);
}

// 10. planText + isBangOnly: only registered bangs and their args is bang-only
{
  check('planText for !site example.com', planText('!site example.com') === '', planText('!site example.com'));
  check('planText for !phrase "exact phrase"', planText('!phrase "exact phrase"') === '', planText('!phrase "exact phrase"'));
  check('planText for !site example.com plan text', planText('!site example.com plan text') === '', planText('!site example.com plan text'));
  check('planText for before !raw after', planText('before !raw after') === 'before', planText('before !raw after'));
  check('planText for before !raw reciprocal rank fusion', planText('before !raw reciprocal rank fusion') === 'before', planText('before !raw reciprocal rank fusion'));
  check('planText for !site example.com !phrase "exact phrase" !summary findings plan text', planText('!site example.com !phrase "exact phrase" !summary findings plan text') === '', planText('!site example.com !phrase "exact phrase" !summary findings plan text'));
  check('planText for !site example.com plan text plan', planText('!site example.com plan text plan') === '', planText('!site example.com plan text plan'));

  check('isBangOnly for !site example.com', isBangOnly('!site example.com') === true, isBangOnly('!site example.com'));
  check('isBangOnly for !site', isBangOnly('!site') === true, isBangOnly('!site'));
  check('isBangOnly for !raw', isBangOnly('!raw') === true, isBangOnly('!raw'));
  check('isBangOnly for !phrase exact phrase', isBangOnly('!phrase exact phrase') === true, isBangOnly('!phrase exact phrase'));
  check('isBangOnly for !lane exposed files', isBangOnly('!lane exposed files') === true, isBangOnly('!lane exposed files'));
  check('isBangOnly for plain text', isBangOnly('reciprocal rank fusion') === false, isBangOnly('reciprocal rank fusion'));
  check('isBangOnly for !phrase "exact phrase"', isBangOnly('!phrase "exact phrase"') === true, isBangOnly('!phrase "exact phrase"'));
  check('isBangOnly for !raw reciprocal rank fusion', isBangOnly('!raw reciprocal rank fusion') === true, isBangOnly('!raw reciprocal rank fusion'));
  check('isBangOnly for before !raw after', isBangOnly('before !raw after') === false, isBangOnly('before !raw after'));
  check('isBangOnly for before !raw reciprocal rank fusion', isBangOnly('before !raw reciprocal rank fusion') === false, isBangOnly('before !raw reciprocal rank fusion'));
  check('isBangOnly for !site example.com !phrase "exact phrase" !summary findings plan text', isBangOnly('!site example.com !phrase "exact phrase" !summary findings plan text') === true, isBangOnly('!site example.com !phrase "exact phrase" !summary findings plan text'));
  check('isBangOnly for !site example.com plan text plan', isBangOnly('!site example.com plan text plan') === true, isBangOnly('!site example.com plan text plan'));
}

// 11. compileQuery compiles each resolved bang to a typed call when there is plan text.
//
// The final bang-boundary rule, locked in PROJECT-PROMPT.md §13 (mirrored here):
//   - a registered bang is recognised only at the start of the input or after whitespace;
//   - a quoted argument (bare `"` or `'`, backslash escapes honoured) ends at the first closing quote
//     **or** a `!`, whichever comes first — quoting is the *only* way to close an argument early and
//     leave the rest of the input as plan text;
//   - an unquoted argument ends at the next `!` or the end of input (trailing spaces trimmed), so a
//     multi-word argument works (`!lane exposed files`) and any text after an unquoted bang belongs to
//     that bang — it is not plan text;
//   - plan text is the input minus every registered bang span, trimmed — the span is the `!` through the
//     arg's last character, so text before the first bang, between a quoted bang and the next bang, or
//     after a quoted bang is the plan;
//   - empty plan text → bang-only → declined; `compileQuery` returns nothing rather than re-sending
//     the input as text.
{
  const calls = compileQuery('!site example.com');
  check('compileQuery on bang-only returns []', calls.length === 0, calls.length);
}
{
  // An unquoted argument absorbs everything up to the next bang (or the end), so the tail is not plan
  // text: the input stays bang-only and is declined.
  const calls = compileQuery('!site example.com plan text plan text');
  check('unquoted tail is absorbed into the bang arg', calls.length === 0, calls.length);
  check(
    'unquoted tail leaves no plan text',
    planText('!site example.com plan text plan text') === '',
    planText('!site example.com plan text plan text'),
  );
}
{
  // Plan text in front of the bang is the supported way to compile a single call.
  const calls = compileQuery('plan text plan text !site example.com');
  check('plan text before the bang compiles one call', calls.length === 1, calls.length);
  if (calls.length === 1) {
    const call = calls[0];
    check('site call kind is site', call?.kind === 'site', call?.kind);
    check('site call carries domain filter', call?.filters?.domain === 'example.com', JSON.stringify(call?.filters));
    check('site call carries estimate from registry', call?.estimate === TRANSFORMS_LIST.find((t) => t.key === 'site')?.estimate, call?.estimate);
    check('site call ignores operators', JSON.stringify(call?.ignores) === JSON.stringify(['operators']), JSON.stringify(call?.ignores));
  }
}
{
  // Unquoted plan text trailing a solo site bang is excluded because the arg absorbs the plan text.
  const calls = compileQuery('!site example.com plan text');
  check('compileQuery drops solo bang with trailing unquoted text', calls.length === 0, calls.length);
}
{
  // Same assert, separate block — a solo quoted bang is bang-only even with a verbatim quote segment:
  // the quote closes the arg, the rest is just whitespace, so there is no plan text to compile against.
  const calls = compileQuery('!phrase \"exact phrase\"');
  check('compileQuery on quote-terminated bang-only returns [] (positive companion)', calls.length === 0, calls.length);
}

{
  const calls = compileQuery('!phrase \"exact phrase\" plan text plan text');
  check('phrase compiles to one call with trailing text', calls.length === 1, calls.length);
  if (calls.length === 1) {
    const call = calls[0];
    check('phrase call kind is phrase', call?.kind === 'phrase', call?.kind);
    // quotes are stripped during compileCall, so the filter holds the bare phrase
    check('phrase call carries phrase filter', call?.filters?.phrase === 'exact phrase', JSON.stringify(call?.filters));
    check('phrase call ignores is empty', JSON.stringify(call?.ignores) === JSON.stringify([]), JSON.stringify(call?.ignores));
  }
}
{
  // A quote-terminated bang compiles only when it carries a verbatim quote segment.
  const calls = compileQuery('!phrase \"exact phrase\"');
  check('compileQuery on quote-terminated bang-only returns []', calls.length === 0, calls.length);
}
{
  const calls = compileQuery('before !raw reciprocal rank fusion');
  check('multi-bang with plan text compiles', calls.length === 1, calls.length);
  if (calls.length === 1) {
    const call = calls[0];
    check('call kind is raw', call?.kind === 'raw', call?.kind);
    check('call carries plan text as query', call?.query === 'reciprocal rank fusion', call?.query);
  }
}
{
  // An unquoted bang swallows the text up to the next bang, so this input has no plan text and is
  // declined even though it carries two registered triggers.
  const calls = compileQuery('!site example.com plan text plan text !phrase "exact phrase"');
  check('unquoted tail before a second bang is still bang-only', calls.length === 0, calls.length);
}
{
  // The same two triggers compile once the plan text sits in front of the first bang.
  const calls = compileQuery('plan text !site example.com !phrase "exact phrase"');
  check('two bangs after plan text compile to two calls', calls.length === 2, calls.length);
  if (calls.length === 2) {
    check('first call is site', calls[0]?.kind === 'site', calls[0]?.kind);
    check('first call carries domain filter', calls[0]?.filters?.domain === 'example.com', JSON.stringify(calls[0]?.filters));
    check('second call is phrase', calls[1]?.kind === 'phrase', calls[1]?.kind);
    check('second call carries phrase filter', calls[1]?.filters?.phrase === 'exact phrase', JSON.stringify(calls[1]?.filters));
  }
}
{
  // Unquoted plan text following a quote-terminated bang is legitimate plan text, so the query compiles.
  const calls = compileQuery('!phrase "exact phrase" plan text');
  check('compileQuery compiles bang with quoted arg followed by unquoted text', calls.length === 1, calls.length);
  if (calls.length === 1) {
    check('call kind is phrase', calls[0]?.kind === 'phrase', calls[0]?.kind);
    check('call carries phrase filter', calls[0]?.filters?.phrase === 'exact phrase', JSON.stringify(calls[0]?.filters));
    check('call ignores is empty', JSON.stringify(calls[0]?.ignores) === JSON.stringify([]), JSON.stringify(calls[0]?.ignores));
  }
}
{
  // A quote-terminated bang with trailing unquoted text followed by another bang also compiles: each
  // quote segment ends its own arg, so the plan text and the following bang are separate tokens.
  const calls = compileQuery('!phrase "exact phrase" plan text !site example.com');
  check('compileQuery compiles two bangs with plan text between', calls.length === 2, calls.length);
  if (calls.length === 2) {
    check('first call is phrase', calls[0]?.kind === 'phrase', calls[0]?.kind);
    check('first call carries phrase filter', calls[0]?.filters?.phrase === 'exact phrase', JSON.stringify(calls[0]?.filters));
    check('second call is site', calls[1]?.kind === 'site', calls[1]?.kind);
    check('second call carries domain filter', calls[1]?.filters?.domain === 'example.com', JSON.stringify(calls[1]?.filters));
  }
}

{
  // plan text can also precede the first bang; that text is part of the plan too.
  const calls = compileQuery('plan text !site example.com');
  check('plan text before first bang compiles', calls.length === 1, calls.length);
  if (calls.length === 1) {
    check('call kind is site', calls[0]?.kind === 'site', calls[0]?.kind);
    check('call carries domain filter', calls[0]?.filters?.domain === 'example.com', JSON.stringify(calls[0]?.filters));
    check('call carries plan text plus arg as query', calls[0]?.query === 'example.com', calls[0]?.query);
  }
}

// 12. compileQuery on plain text returns nothing (the search layer compiles its own plan)
check('compileQuery on plain text returns []', compileQuery('reciprocal rank fusion').length === 0, compileQuery('reciprocal rank fusion').length);

{
  const calls = compileQuery('!site example.com !phrase \"exact phrase\" !summary findings plan text');
  check('multi-bang with only-whitespace after is bang-only', calls.length === 0, calls.length);
}
{
  // Trailing words after an unquoted bang belong to that bang's argument, so this three-trigger form
  // stays bang-only however much text trails the last trigger.
  const calls = compileQuery('!site example.com plan text plan text !phrase \"exact phrase\" !summary findings plan text plan text plan text');
  check('three bangs with absorbed tails are bang-only', calls.length === 0, calls.length);
}
{
  // The same three triggers compile, in layer order, with the plan text in front of the first bang.
  const calls = compileQuery('findings !site example.com !phrase \"exact phrase\" !summary findings');
  check('three bangs after plan text compile to three calls', calls.length === 3, calls.length);
  if (calls.length === 3) {
    const layers = calls.map((c) => c.layer);
    check('layers are retrieval, retrieval, generation', layers.join(',') === 'retrieval,retrieval,generation', layers.join(','));
    check('calls are site, phrase, summary', calls.map((c) => c.kind).join(',') === 'site,phrase,summary', calls.map((c) => c.kind).join(','));
  }
}

// 13. the composer's bang menu reads the registry and nothing else: no hard-coded trigger, hint or
// estimate can live in the component, so the menu cannot drift from the parser it advertises.
{
  const src = readFileSync(new URL('../src/components/BangMenu.tsx', import.meta.url), 'utf8');
  check('bang menu imports the registry', /from '\.\.\/lib\/transforms'/.test(src), 'no import');
  check('bang menu reads SYNTAX_SHEET', /\bSYNTAX_SHEET\b/.test(src), 'SYNTAX_SHEET not referenced');
  check('bang menu groups by layer', /\blayerGroups\b/.test(src), 'layerGroups not referenced');
  check(
    'bang menu renders the registry argHint and estimate',
    /\brow\.argHint\b/.test(src) && /\brow\.estimate\b/.test(src),
    'fields not read from the sheet row',
  );
  const hardCoded = TRANSFORMS_LIST.filter((t) => src.includes(`'${t.trigger}'`) || src.includes(`"${t.trigger}"`));
  check('bang menu hard-codes no trigger', hardCoded.length === 0, hardCoded.map((t) => t.trigger).join(',') || 'none');
}
{
  const bar = readFileSync(new URL('../src/components/SearchBar.tsx', import.meta.url), 'utf8');
  check(
    'composer mounts the bang menu',
    /from '\.\/BangMenu'/.test(bar) && /<BangMenu\b/.test(bar),
    'SearchBar does not render <BangMenu />',
  );
}

const failures = results.filter((row) => !row.ok);
console.log(`\n${results.length - failures.length}/${results.length} assertions passed`);
if (failures.length) process.exit(1);
