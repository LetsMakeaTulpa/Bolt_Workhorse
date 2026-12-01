export type Layer = 'orchestration' | 'retrieval' | 'generation' | 'handoff';

export const LAYERS: Layer[] = ['orchestration', 'retrieval', 'generation', 'handoff'];

export const LAYER_LABELS: Record<Layer, string> = {
  orchestration: 'Orchestration',
  retrieval: 'Retrieval',
  generation: 'Generation',
  handoff: 'Handoff',
};

export type TransformKey =
  // orchestration
  | 'lane'
  | 'scope'
  // retrieval
  | 'site'
  | 'file'
  | 'before'
  | 'after'
  | 'phrase'
  | 'exclude'
  | 'raw'
  // generation
  | 'summary'
  | 'outline'
  | 'trace'
  // handoff
  | 'retry'
  | 'recent'
  | 'save';

export interface TransformDefinition {
  key: TransformKey;
  layer: Layer;
  trigger: string;
  argHint: string;
  estimate: string;
  description: string;
}

export const TRANSFORMS: Record<TransformKey, TransformDefinition> = {
  // orchestration
  lane: {
    key: 'lane',
    layer: 'orchestration',
    trigger: '!lane',
    argHint: '<lane> <query>',
    estimate: 'runs every dork for a lane against <query>',
    description: 'Run every dork in a lane against a target, batched by group.',
  },
  scope: {
    key: 'scope',
    layer: 'orchestration',
    trigger: '!scope',
    argHint: '<scope|engine...> <query>',
    estimate: 'retunes the selected engines before running <query>',
    description: 'Pick a scope preset or a few engines and run a plain query.',
  },
  // retrieval
  site: {
    key: 'site',
    layer: 'retrieval',
    trigger: '!site',
    argHint: '<domain> <query>',
    estimate: 'limits retrieval to one domain / subdomain',
    description: 'Restrict the search to a single site.',
  },
  file: {
    key: 'file',
    layer: 'retrieval',
    trigger: '!file',
    argHint: '<extension> <query>',
    estimate: 'restricts retrieval to a file extension',
    description: 'Limit retrieval to a file type.',
  },
  before: {
    key: 'before',
    layer: 'retrieval',
    trigger: '!before',
    argHint: '<date> <query>',
    estimate: 'returns results published before <date>',
    description: 'Search published-before a date.',
  },
  after: {
    key: 'after',
    layer: 'retrieval',
    trigger: '!after',
    argHint: '<date> <query>',
    estimate: 'returns results published after <date>',
    description: 'Search published-after a date.',
  },
  phrase: {
    key: 'phrase',
    layer: 'retrieval',
    trigger: '!phrase',
    argHint: '<phrase>',
    estimate: 'matches the exact phrase <phrase>',
    description: 'Exact phrase match.',
  },
  exclude: {
    key: 'exclude',
    layer: 'retrieval',
    trigger: '!exclude',
    argHint: '<term> <query>',
    estimate: 'drops results containing <term>',
    description: 'Exclude a term from the results.',
  },
  raw: {
    key: 'raw',
    layer: 'retrieval',
    trigger: '!raw',
    argHint: '<query>',
    estimate: 'collect sources for the panel, no answer',
    description: 'Sources-only run: gather, fuse and rank without answering.',
  },
  // generation
  summary: {
    key: 'summary',
    layer: 'generation',
    trigger: '!summary',
    argHint: '<query>',
    estimate: 'compose a short answer from the retrieved sources',
    description: 'Answer the query from sources, briefly.',
  },
  outline: {
    key: 'outline',
    layer: 'generation',
    trigger: '!outline',
    argHint: '<query>',
    estimate: 'compose a structured outline from the retrieved sources',
    description: 'Answer with headings, from sources.',
  },
  trace: {
    key: 'trace',
    layer: 'generation',
    trigger: '!trace',
    argHint: '<query>',
    estimate: 'answer with a source chain rather than a single verdict',
    description: 'Answer showing where each claim came from.',
  },
  // handoff
  retry: {
    key: 'retry',
    layer: 'handoff',
    trigger: '!retry',
    argHint: '<messageId>',
    estimate: 're-answer a failed turn from its stored sources',
    description: 'Retry a turn that already stored sources.',
  },
  recent: {
    key: 'recent',
    layer: 'handoff',
    trigger: '!recent',
    argHint: '<query>',
    estimate: 're-search the same question for recent pages',
    description: 'Re-run the query on the Recent scope.',
  },
  save: {
    key: 'save',
    layer: 'handoff',
    trigger: '!save',
    argHint: '<messageId>',
    estimate: 'file a message\'s sources as a finding',
    description: 'Save a message\'s sources as a finding.',
  },
};

/** Every trigger the UI shows is read from this registry, never hard-coded. */
export const TRIGGERS: string[] = Object.values(TRANSFORMS).map((t) => t.trigger);

export const TRANSFORMS_LIST: TransformDefinition[] = Object.values(TRANSFORMS);

export interface ResolvedBang {
  key: TransformKey;
  layer: Layer;
  trigger: string;
  arg: string;
  start: number;
  end: number;
}

function isBangChar(ch: string): boolean {
  return /[a-zA-Z0-9_]/.test(ch);
}

/**
 * Parse registered bangs anywhere in the text, with token spans and quote/escape handling.
 * Unregistered `!` tokens are left in the text and not parsed.
 *
 * A registered bang is only recognised when it is at the start of the text or preceded by whitespace,
 * and it always ends at the next `!` or at the end of the string. That keeps a bang's argument from
 * swallowing the following planning text, so `!site example.com plan text` parses as one bang plus
 * plan text, not as a single bang whose argument stretches to the end of the string.
 *
 * Quoted arguments honour backslash escapes and stop at the closing quote even when that comes before
 * the next bang, so `!phrase "exact phrase" plan text` parses the phrase arg as `"exact phrase"` and
 * leaves ` plan text` for `isBangOnly` / `compileQuery` to see as plan text.
 */
export function lexBangs(query: string): ResolvedBang[] {
  const text = String(query ?? '');
  const results: ResolvedBang[] = [];
  let i = 0;

  while (i < text.length) {
    // skip anything that is not the start of a bang
    while (i < text.length && text[i] !== '!') i += 1;
    if (i >= text.length) break;

    // a registered bang is only recognised at the start of the text, or immediately after whitespace
    if (i > 0 && text[i - 1] !== ' ') {
      // not a word boundary — leave the '!' in the text and keep scanning
      i += 1;
      continue;
    }

    const start = i;
    i += 1; // skip the '!' itself

    // a bang token starts with an ascii word character
    if (i >= text.length || !isBangChar(text[i])) {
      // not a real bang token; consume the '!' and keep scanning
      continue;
    }

    const tokenStart = i;
    while (i < text.length && isBangChar(text[i])) i += 1;
    const token = text.slice(tokenStart, i);

    // a bang that would extend past the next whitespace and then hit another bang should still be
    // parsed as a single token, but its arg must not swallow the following token. We stop reading the
    // token at the next `!` so the parser can find the next registered bang.
    const definition = TRANSFORMS[token as TransformKey];
    if (!definition) {
      // not a registered trigger — leave it in the text and keep scanning
      continue;
    }

    // optional space before the argument
    while (i < text.length && text[i] === ' ') i += 1;

    const argStart = i;
    let closed = false;

    if (i < text.length && (text[i] === '"' || text[i] === "'")) {
      // quoted argument — honour backslash escapes inside the quotes; the quote ends at the closing
      // quote or at a bang, whichever comes first, so a quoted arg never eats the next bang
      const quote = text[i];
      i += 1;
      while (i < text.length) {
        const ch = text[i];
        if (ch === '\\' && i + 1 < text.length) {
          i += 2; // skip escaped character
          continue;
        }
        if (ch === quote) {
          i += 1; // skip closing quote
          closed = true;
          break;
        }
        if (ch === '!') {
          // a bang inside a quoted argument still ends the argument so the next token can be parsed
          break;
        }
        i += 1;
      }
          } else {
      // unquoted argument — read until the next bang or end of string. If the argument would run past
      // a space followed by the next bang, stop at that space so the next token can be parsed.
      while (i < text.length && text[i] !== '!') {
        if (text[i] === ' ' && i + 1 < text.length && text[i + 1] === '!') break;
        i += 1;
      }

    // trim trailing whitespace off the span so a following word is not counted as part of the arg
    while (i > argStart && text[i - 1] === ' ') i -= 1;
    }

    results.push({
      key: definition.key,
      layer: definition.layer,
      trigger: definition.trigger,
      arg: text.slice(argStart, i).trim(),
      start,
      end: i,
    });
  }

  return results;
}

/**
 * The planning text that is not part of any registered bang. This is what the search layer compiles
 * into an engine query. When it is empty, the input is bang-only and is declined.
 */
export function planText(query: string): string {
  const text = String(query ?? '');
  const bangs = lexBangs(text);

  let plan = '';
  let pos = 0;
  for (const bang of bangs) {
    if (bang.start < pos) continue; // skip overlapping/zero-length spans
    plan += text.slice(pos, bang.start);
    pos = bang.end;
  }
  plan += text.slice(pos);

  return plan.trim();
}

/**
 * Does the text contain at least one registered bang and nothing else that would make a plain query?
 * Bang-only inputs are declined rather than re-sent as plain text.
 */
export function isBangOnly(query: string): boolean {
  const text = String(query ?? '').trim();
  if (text.length === 0) return false;
  const bangs = lexBangs(text);
  if (bangs.length === 0) return false;

  return planText(text).length === 0;
}

/**
 * Compile a typed retrieval plan from a query that may contain bangs.
 *
 * Returns nothing when the input is bang-only (declined), when there are no registered bangs, or
 * when a bang's layer does not produce a retrieval call. Every call that _is_ returned carries the
 * structured filters a lane run can feed straight to an engine, plus the estimate the UI shows.
 */
export interface RetrievalCall {
  kind: string;
  query: string;
  filters: Record<string, unknown>;
  estimate: string;
  layer: Layer;
  trigger: string;
  /** transforms the UI should ignore when compiling a query that uses this trigger */
  ignores: string[];
}

export function compileQuery(query: string): RetrievalCall[] {
  const bangs = lexBangs(query);
  const plan = planText(query);

  if (bangs.length === 0) {
    // plain text — no retrieval calls from this registry; the search layer compiles its own plan
    return [];
  }

  if (plan.length === 0) {
    // a bang-only input is declined, not re-sent as plain text
    return [];
  }

  const calls: RetrievalCall[] = [];

  for (const b of bangs) {
    const definition = TRANSFORMS[b.key];
    if (!definition) continue;

    const call = compileCall(definition, b.arg);
    if (call) calls.push(call);
  }

  return calls;
}

function compileCall(definition: TransformDefinition, arg: string): RetrievalCall | null {
  // strip outer quotes and unescape any backslash-quote pairs inside
  const cleaned = arg
    .replace(/^["']|["']$/g, '')
    .replace(/\\(["'])/g, '$1')
    .trim();

  switch (definition.layer) {
    case 'orchestration': {
      if (definition.key === 'lane' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const lane = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        if (lane) {
          return {
            kind: 'lane',
            query: rest || lane,
            filters: { lane },
            estimate: definition.estimate,
            layer: 'orchestration',
            trigger: '!lane',
            ignores: [],
          };
        }
      }
      if (definition.key === 'scope' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const scopeOrEngine = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        if (scopeOrEngine) {
          return {
            kind: 'scope',
            query: rest || scopeOrEngine,
            filters: { scopeOrEngine },
            estimate: definition.estimate,
            layer: 'orchestration',
            trigger: '!scope',
            ignores: ['operators'],
          };
        }
      }
      break;
    }

    case 'retrieval': {
      if (definition.key === 'site' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const domain = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        return {
          kind: 'site',
          query: rest || domain,
          filters: { domain },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!site',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'file' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const extension = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        return {
          kind: 'filetype',
          query: rest || extension,
          filters: { extension: extension.replace(/^\./, '') },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!file',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'before' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const date = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        return {
          kind: 'before',
          query: rest || date,
          filters: { before: date },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!before',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'after' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const date = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        return {
          kind: 'after',
          query: rest || date,
          filters: { after: date },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!after',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'phrase' && cleaned) {
        return {
          kind: 'phrase',
          query: cleaned,
          filters: { phrase: cleaned },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!phrase',
          ignores: [],
        };
      }
      if (definition.key === 'exclude' && cleaned) {
        const parts = cleaned.split(/\s+/);
        const term = parts[0] || '';
        const rest = parts.slice(1).join(' ');
        return {
          kind: 'exclude',
          query: rest || term,
          filters: { exclude: term },
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!exclude',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'raw' && cleaned) {
        return {
          kind: 'raw',
          query: cleaned,
          filters: {},
          estimate: definition.estimate,
          layer: 'retrieval',
          trigger: '!raw',
          ignores: [],
        };
      }
      break;
    }

    case 'generation': {
      if (cleaned) {
        return {
          kind: definition.key,
          query: cleaned,
          filters: { style: definition.key },
          estimate: definition.estimate,
          layer: 'generation',
          trigger: definition.trigger,
          ignores: [],
        };
      }
      break;
    }

    case 'handoff': {
      const id = cleaned.replace(/^["']|["']$/g, '').trim();
      if (definition.key === 'retry' && id) {
        return {
          kind: 'retry',
          query: id,
          filters: { messageId: id },
          estimate: definition.estimate,
          layer: 'handoff',
          trigger: '!retry',
          ignores: [],
        };
      }
      if (definition.key === 'recent' && cleaned) {
        return {
          kind: 'recent',
          query: cleaned,
          filters: { scope: 'recent' },
          estimate: definition.estimate,
          layer: 'handoff',
          trigger: '!recent',
          ignores: ['operators'],
        };
      }
      if (definition.key === 'save' && id) {
        return {
          kind: 'save',
          query: id,
          filters: { messageId: id },
          estimate: definition.estimate,
          layer: 'handoff',
          trigger: '!save',
          ignores: [],
        };
      }
      break;
    }
  }

  return null;
}

/**
 * The generated syntax sheet: one row per transform, grouped by layer, derived from `TRANSFORMS`
 * at module load time so it cannot drift from the catalog the UI renders.
 */
export interface SyntaxRow {
  layer: Layer;
  layerLabel: string;
  trigger: string;
  argHint: string;
  estimate: string;
  description: string;
}

export const SYNTAX_SHEET: SyntaxRow[] = TRANSFORMS_LIST.map((transform) => ({
  layer: transform.layer,
  layerLabel: LAYER_LABELS[transform.layer],
  trigger: transform.trigger,
  argHint: transform.argHint,
  estimate: transform.estimate,
  description: transform.description,
}));

export function layerGroups(): Array<{ layer: Layer; label: string }> {
  return LAYERS.map((layer) => ({ layer, label: LAYER_LABELS[layer] }));
}
