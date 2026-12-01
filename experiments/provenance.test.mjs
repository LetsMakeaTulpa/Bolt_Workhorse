// Provenance: what the Sources panel renders about a fused row — its publisher, the wire copy it
// credits, whether it is an aggregator, and the outlets fusion folded into it. Also the display
// labels, because a compound `duckduckgo+brave` row must not show a raw id in a chip.
//
// The numbers here come from the members fusion already resolved, so this suite proves the display
// cannot claim independence the ranking did not see — and that it does not move the score.
// Run: node experiments/provenance.test.mjs
import { bundle, tmpPath } from './lib/build.mjs';
import { pathToFileURL } from 'node:url';

const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
};

const asUrl = (path) => (path.startsWith('file:') ? path : pathToFileURL(path).href);

const provOut = tmpPath('fieldwork-provenance.mjs');
bundle('src/lib/provenance.ts', provOut);
const fusionOut = tmpPath('fieldwork-provenance-fusion.mjs');
bundle('src/lib/fusion.ts', fusionOut);
const labelsOut = tmpPath('fieldwork-provenance-labels.mjs');
bundle('src/lib/engines.ts', labelsOut);
const cardOut = tmpPath('fieldwork-provenance-card.mjs');
bundle('src/components/SourceCard.tsx', cardOut, ['--jsx=automatic', '--external:react', '--external:react-dom']);

const { publisherOf, originOf, isAggregatorHost, wireCreditOf, independenceLabel, provenanceSummary, readProvenance } =
  await import(asUrl(provOut));
const { fuseResults } = await import(asUrl(fusionOut));
const { engineLabel } = await import(asUrl(labelsOut));
const React = await import('react');
const { renderToStaticMarkup } = await import('react-dom/server');
const { SourceCard } = await import(asUrl(cardOut));

// ── the publisher behind a host ──────────────────────────────────────────────
check('the registrable domain is the publisher', publisherOf('https://edition.cnn.com/2026/tech') === 'cnn.com', publisherOf('https://edition.cnn.com/2026/tech'));
check('a two-part public suffix keeps three labels', publisherOf('https://www.bbc.co.uk/news/x') === 'bbc.co.uk', publisherOf('https://www.bbc.co.uk/news/x'));
check('origin drops www and the port', originOf('http://www.example.org:8080/a') === 'example.org', originOf('http://www.example.org:8080/a'));
check('an unparseable url has no origin', originOf('not a url') === '', originOf('not a url'));

// ── aggregator and wire credit, read from the page's own text ──────────────────
check('google news is an aggregator', isAggregatorHost('https://news.google.com/rss/articles/x') === true);
check('msn is an aggregator', isAggregatorHost('https://www.msn.com/en-us/news/x') === true);
check('a newspaper is not an aggregator', isAggregatorHost('https://www.nytimes.com/x') === false);
check(
  'a credited wire is named',
  wireCreditOf({ title: 'Bank fined', snippet: '(Reuters) - The regulator said…', publisher: 'theguardian.com' }) === 'Reuters',
);
check(
  "the agency's own page credits nobody",
  wireCreditOf({ title: 'Reuters: bank fined', snippet: 'Reuters staff', publisher: 'reuters.com' }) === null,
);
check('a page crediting no agency says nothing', wireCreditOf({ title: 'Bank fined', snippet: 'Our reporter writes.', publisher: 'example.org' }) === null);

// ── one row, several outlets ────────────────────────────────────────────────────
const STORY = 'Regulator fines bank record penalty over laundering failures';
const syndicated = fuseResults('regulator fines bank record penalty laundering failures', {
  duckduckgo: [
    {
      title: STORY,
      url: 'https://www.theguardian.com/business/regulator-fines-bank',
      snippet: '(Reuters) - The regulator fined the bank a record penalty.',
      source_engine: 'duckduckgo',
      published: '2026-11-01',
    },
  ],
  brave: [
    {
      title: 'Regulator fines bank record penalty over laundering case',
      url: 'https://apnews.com/article/regulator-fines-bank',
      snippet: 'A record penalty was imposed over laundering failures.',
      source_engine: 'brave',
      published: '2026-11-01',
    },
    {
      title: 'Regulator fines bank record penalty over laundering probe',
      url: 'https://www.nytimes.com/2026/11/01/business/regulator-fines-bank',
      snippet: 'The bank will pay a record penalty, the regulator said.',
      source_engine: 'brave',
    },
  ],
});

check('the three listings fused into one row', syndicated.length === 1, `${syndicated.length} rows`);
const row = syndicated[0];
check('the row carries provenance', Boolean(row?.provenance));
check('the row was carried by three sites', row?.provenance?.outlets === 3, `outlets=${row?.provenance?.outlets}`);
check('the three sites have three owners', row?.provenance?.publishers === 3, `publishers=${row?.provenance?.publishers}`);
check('the other two listings are named as copies', row?.provenance?.copies.length === 2, row?.provenance?.copies.map((copy) => copy.publisher).join(', '));
check('the copies name their own publishers', row?.provenance?.copies.every((copy) => copy.publisher !== row.provenance.publisher));
check('the wire credit is read from the page that carried it', row?.provenance?.wire_credit === 'Reuters', String(row?.provenance?.wire_credit));
check('the agency-free publisher is the owner', row?.provenance?.publisher === 'theguardian.com', row?.provenance?.publisher);
check(
  'the independence phrase says outlets and publishers',
  independenceLabel(row.provenance) === '3 outlets · 3 publishers',
  independenceLabel(row.provenance),
);
check('a compound engine label is recorded on the row', row?.source_engine === 'duckduckgo+brave', row?.source_engine);
check('both engines paid agreement', row?.score_terms?.agreement === 2, `agreement=${row?.score_terms?.agreement}`);
check(
  'provenance did not enter the score: the terms still multiply to it',
  Math.abs(
    row.score_terms.rankTerm *
      row.score_terms.coverage ** row.score_terms.exponent *
      row.score_terms.freshnessMultiplier *
      row.score_terms.agreementMultiplier *
      row.score_terms.mergeMultiplier -
      row.relevance_score,
  ) < 1e-9,
  `${row.relevance_score}`,
);

// ── an aggregator, alone: one outlet, flagged ──────────────────────────────────
const aggregatorRow = fuseResults('regulator fines bank laundering', {
  duckduckgo: [
    {
      title: 'Regulator fines bank over laundering',
      url: 'https://www.msn.com/en-us/news/other/regulator-fines-bank/ar-AA1',
      snippet: 'From wire reports.',
      source_engine: 'duckduckgo',
    },
  ],
})[0];
check('a portal page is flagged as an aggregator', aggregatorRow?.provenance?.aggregator === true);
check('one site is one outlet', aggregatorRow?.provenance?.outlets === 1 && aggregatorRow?.provenance?.copies.length === 0);

// ── the panel-wide count ───────────────────────────────────────────────────────
const summary = provenanceSummary([{ provenance: row.provenance }, { provenance: aggregatorRow.provenance }]);
check('the summary counts distinct publishers across rows', summary.publishers === 4, `publishers=${summary.publishers}`);
check('the summary counts collapsed copies', summary.copies === 2, `copies=${summary.copies}`);
check('the summary counts aggregator rows', summary.aggregators === 1, `aggregators=${summary.aggregators}`);
check('the summary reports how many rows it covers', provenanceSummary([{}, { provenance: row.provenance }]).rows === 2);

// ── what a stored row can still say ─────────────────────────────────────────────
const stored = readProvenance({ provenance: row.provenance });
check('provenance survives the stored-row reader', stored?.outlets === 3 && stored?.copies.length === 2);
check('a row saved before the record reads as unknown, not empty', readProvenance({ score_terms: {} }) === null);
check('a malformed record is rejected', readProvenance({ provenance: { origin: 'x' } }) === null);

// ── the card renders what the panel claims ─────────────────────────────────────
const render = (source) => renderToStaticMarkup(React.createElement(SourceCard, { source }));
const baseCard = {
  title: STORY,
  url: 'https://www.theguardian.com/business/regulator-fines-bank',
  snippet: '(Reuters) - The regulator fined the bank a record penalty.',
  source_engine: 'duckduckgo+brave',
  citation_id: '[1]',
  relevance_score: 0.04,
  query: 'regulator fines bank penalty',
};
const html = render({ ...baseCard, provenance: row.provenance });
check('the card shows the publisher', /theguardian\.com/.test(html));
check('the card shows the wire credit', /via Reuters/.test(html));
check('the card shows the independence count', /3 outlets · 3 publishers/.test(html));
check('the card offers the collapsed copies', /data-provenance-copies=/.test(html) && /2 copies/.test(html));
check('a three-outlet row does not claim to be an aggregator', !/aggregator/.test(html));

const aggHtml = render({
  ...baseCard,
  url: 'https://www.msn.com/en-us/news/other/x/ar-AA1',
  provenance: aggregatorRow.provenance,
});
check('an aggregator row is labelled as one', /aggregator/.test(aggHtml));
check('a single-outlet row shows no independence count', !/1 outlet · 1 publisher/.test(aggHtml));

const plain = render(baseCard);
check('a row with no provenance adds no origin chip', !/data-provenance-copies=/.test(plain) && !/via Reuters/.test(plain));

// ── display labels: a compound lane splits into its engines ──────────────────────
check('a compound label splits into its engines', engineLabel('duckduckgo+brave') === 'DuckDuckGo + Brave', engineLabel('duckduckgo+brave'));
check('a lane suffix is dropped', engineLabel('exa·q2') === 'Exa', engineLabel('exa·q2'));
check('a compound dork lane splits too', engineLabel('duckduckgo·q2+brave') === 'DuckDuckGo + Brave', engineLabel('duckduckgo·q2+brave'));
check('an uncatalogued engine is shown as written', engineLabel('mystery') === 'mystery');
check('an empty id renders nothing', engineLabel('') === '');
check('the lane-yield line names components, not ids', !/duckduckgo\+brave/.test(engineLabel('duckduckgo+brave')));

const failed = results.filter((row) => !row.ok);
console.log(`\n${results.length - failed.length}/${results.length} assertions passed`);
if (failed.length) process.exit(1);
