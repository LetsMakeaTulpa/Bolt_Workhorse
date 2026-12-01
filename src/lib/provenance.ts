/**
 * Where one fused row's pages come from.
 *
 * Fusion resolves several listings into one row (same canonical URL, same DOI, or a near-identical
 * title), and pays agreement for the engines that supplied any of them. That arithmetic is only
 * readable if the row says who those listings were: the publisher that carries the story, the wire
 * service it credits, whether the site is an aggregator republishing someone else, and how many
 * other outlets were collapsed into the same row.
 *
 * Presentation only — nothing here feeds a score. It reads the members fusion already resolved, so
 * the panel shows what the ranking did rather than a second opinion about it.
 */
import type { Provenance, SourceCopy } from '../types';

/** Hosts that republish other people's work rather than reporting it. Matched on host suffix. */
export const AGGREGATOR_HOSTS = [
  'news.google.com',
  'msn.com',
  'news.yahoo.com',
  'flipboard.com',
  'feedly.com',
  'smartnews.com',
  'newsbreak.com',
  'ground.news',
  'biztoc.com',
  'inkl.com',
  'apple.news',
  'newsnow.co.uk',
  'techmeme.com',
  'memeorandum.com',
];

/**
 * Agencies whose copy is syndicated under other mastheads. The order matters: the first match wins,
 * so a page crediting both AP and Reuters is labelled with the one it named first in its own text.
 */
const WIRE_CREDITS: { agency: string; pattern: RegExp }[] = [
  { agency: 'Reuters', pattern: /\breuters\b/i },
  { agency: 'Associated Press', pattern: /\bassociated press\b/i },
  { agency: 'AP', pattern: /\bAP\b/ },
  { agency: 'AFP', pattern: /\b(?:agence france-presse|afp)\b/i },
  { agency: 'Bloomberg', pattern: /\bbloomberg\b/i },
  { agency: 'UPI', pattern: /\bupi\b/i },
  { agency: 'DPA', pattern: /\bdpa\b/i },
  { agency: 'EFE', pattern: /\befe\b/i },
  { agency: 'Xinhua', pattern: /\bxinhua\b/i },
  { agency: 'PTI', pattern: /\bpti\b/i },
  { agency: 'ANI', pattern: /\bani\b/i },
  { agency: 'IANS', pattern: /\bians\b/i },
  { agency: 'Kyodo', pattern: /\bkyodo\b/i },
  { agency: 'TASS', pattern: /\btass\b/i },
];

/** The agency's own site, so an original story is not labelled as a copy of itself. */
const AGENCY_PUBLISHERS = new Set(['reuters.com', 'apnews.com', 'afp.com', 'bloomberg.com', 'upi.com', 'dpa.com', 'efe.com', 'xinhuanet.com', 'ptinews.com', 'ians.in', 'kyodonews.net', 'tass.com']);

/** Two-part public suffixes where the registrable domain is three labels, not two. */
const MULTI_PART_SUFFIXES = new Set([
  'co.uk',
  'org.uk',
  'ac.uk',
  'gov.uk',
  'co.jp',
  'co.nz',
  'co.in',
  'co.za',
  'co.kr',
  'com.au',
  'com.br',
  'com.cn',
  'com.mx',
  'com.tr',
  'com.sg',
  'com.hk',
  'com.ar',
  'com.tw',
  'net.au',
  'org.au',
]);

/** The host a page was published on: lowercase, no `www.`, no port. Empty for an unparseable URL. */
export function originOf(url: string | undefined): string {
  if (!url) return '';
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

/**
 * The publisher behind a host: its registrable domain (`edition.cnn.com` → `cnn.com`), which is what
 * says whether two outlets are actually one owner.
 */
export function publisherOf(urlOrHost: string | undefined): string {
  const host = (urlOrHost ?? '').includes('://') ? originOf(urlOrHost) : String(urlOrHost ?? '').toLowerCase().replace(/^www\./, '');
  const labels = host.split('.').filter(Boolean);
  if (labels.length <= 2) return host;
  const suffix = labels.slice(-2).join('.');
  if (MULTI_PART_SUFFIXES.has(suffix) && labels.length >= 3) return labels.slice(-3).join('.');
  return suffix;
}

/** true when the host is a portal that republishes other outlets' work. */
export function isAggregatorHost(urlOrHost: string | undefined): boolean {
  const host = (urlOrHost ?? '').includes('://') ? originOf(urlOrHost) : String(urlOrHost ?? '').toLowerCase().replace(/^www\./, '');
  if (!host) return false;
  return AGGREGATOR_HOSTS.some((entry) => host === entry || host.endsWith(`.${entry}`));
}

/**
 * The wire service this copy credits, read from its own title and snippet — never assumed from the
 * URL. An agency's own page credits nobody, so it returns null for those publishers.
 */
export function wireCreditOf({
  title = '',
  snippet = '',
  publisher = '',
}: {
  title?: string;
  snippet?: string;
  publisher?: string;
}): string | null {
  if (AGENCY_PUBLISHERS.has(publisher)) return null;
  const text = `${title} ${snippet}`;
  const match = WIRE_CREDITS.find((entry) => entry.pattern.test(text));
  return match ? match.agency : null;
}

/** A page key that folds the cosmetic parts of a URL, so one page listed twice is one copy. */
function pageKey(url: string): string {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${host}${path}${parsed.search}`;
  } catch {
    return String(url ?? '').trim().toLowerCase();
  }
}

/**
 * The provenance of a fused row, from the listings fusion merged into it.
 *
 * `outlets` counts the distinct sites that carried the story (copies plus the representative), and
 * `publishers` the distinct owners behind them — so "6 outlets · 2 publishers" says six sites ran it
 * and two companies own those sites, which is what makes the agreement visible as not independent.
 */
export function provenanceFor(
  members: { url?: string; title?: string; snippet?: string }[],
  representativeUrl?: string,
): Provenance {
  const repUrl = representativeUrl ?? members[0]?.url ?? '';
  const origin = originOf(repUrl);
  const publisher = publisherOf(repUrl);
  const repKey = repUrl ? pageKey(repUrl) : '';

  const seen = new Set<string>(repKey ? [repKey] : []);
  const copies: SourceCopy[] = [];
  const origins = new Set<string>(origin ? [origin] : []);
  const publishers = new Set<string>(publisher ? [publisher] : []);

  for (const member of members) {
    const key = pageKey(member.url ?? '');
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const memberOrigin = originOf(member.url);
    const memberPublisher = publisherOf(memberOrigin);
    if (memberOrigin) origins.add(memberOrigin);
    if (memberPublisher) publishers.add(memberPublisher);
    copies.push({
      title: String(member.title ?? '').trim() || memberOrigin || 'untitled copy',
      origin: memberOrigin,
      publisher: memberPublisher,
    });
  }

  return {
    origin,
    publisher,
    aggregator: isAggregatorHost(origin),
    wire_credit: wireCreditOf({
      title: members.find((member) => pageKey(member.url ?? '') === repKey)?.title ?? '',
      snippet: members.find((member) => pageKey(member.url ?? '') === repKey)?.snippet ?? '',
      publisher,
    }),
    outlets: origins.size,
    publishers: publishers.size,
    copies,
  };
}

/** "6 outlets · 2 publishers" — the row's independence, said in one phrase. */
export function independenceLabel(provenance: Pick<Provenance, 'outlets' | 'publishers'>): string {
  const outlets = `${provenance.outlets} ${provenance.outlets === 1 ? 'outlet' : 'outlets'}`;
  const publishers = `${provenance.publishers} ${provenance.publishers === 1 ? 'publisher' : 'publishers'}`;
  return `${outlets} · ${publishers}`;
}

/** The panel-wide version of the same fact: how much of this list is one story, and who owns it. */
export interface ProvenanceSummary {
  rows: number;
  /** distinct publishers across the list, which is the count agreement cannot see */
  publishers: number;
  /** distinct sites across the list */
  outlets: number;
  /** listings folded into a row beyond its representative */
  copies: number;
  /** rows whose representative is an aggregator rather than a reporter */
  aggregators: number;
  /** rows that carry more than one outlet */
  syndicated: number;
}

export function provenanceSummary(rows: { provenance?: Provenance }[]): ProvenanceSummary {
  const publishers = new Set<string>();
  const outlets = new Set<string>();
  let copies = 0;
  let aggregators = 0;
  let syndicated = 0;
  for (const row of rows) {
    const prov = row.provenance;
    if (!prov) continue;
    if (prov.publisher) publishers.add(prov.publisher);
    if (prov.origin) outlets.add(prov.origin);
    // the copies are owners too: counting only the representative would flatter the list
    for (const copy of prov.copies) {
      if (copy.publisher) publishers.add(copy.publisher);
      if (copy.origin) outlets.add(copy.origin);
    }
    copies += prov.copies.length;
    if (prov.aggregator) aggregators += 1;
    if (prov.outlets > 1) syndicated += 1;
  }
  return { rows: rows.length, publishers: publishers.size, outlets: outlets.size, copies, aggregators, syndicated };
}

/**
 * The stored provenance, if the row has one. Rows saved before fusion recorded it carry only their
 * total, and rebuilding it from the URL alone would invent copies this row never had.
 */
export function readProvenance(metadata: Record<string, unknown> | null | undefined): Provenance | null {
  const raw = metadata?.provenance;
  if (!raw || typeof raw !== 'object') return null;
  const prov = raw as Record<string, unknown>;
  if (typeof prov.origin !== 'string' || typeof prov.publisher !== 'string') return null;
  const numeric = ['outlets', 'publishers'];
  if (!numeric.every((key) => typeof prov[key] === 'number' && Number.isFinite(prov[key] as number))) return null;
  return {
    origin: prov.origin,
    publisher: prov.publisher,
    aggregator: prov.aggregator === true,
    wire_credit: typeof prov.wire_credit === 'string' ? prov.wire_credit : null,
    outlets: prov.outlets as number,
    publishers: prov.publishers as number,
    copies: Array.isArray(prov.copies)
      ? (prov.copies as SourceCopy[]).filter((copy) => copy && typeof copy.title === 'string')
      : [],
  };
}
