# Fieldwork — Perfected Build Specification
Version 2026-12-06 · authoritative

Authoritative build specification for Fieldwork — the product as wanted, not as it is. It is the source of truth for behaviour; the repository is the source of truth for current implementation and deployment state. Where they disagree, report the disagreement and resolve it in favour of this specification. A companion living checklist tracks every request ever made and its completion state.

**Contents**
0. How to use this document · 1. Product rules · 2. Vision · 3. Stack and conventions · 4. Search path (end to end) · 5. Engines · 6. Ranking specification · 7. Answer contract · 8. Zero usable sources — one behaviour · 9. Stops, replacement and retry · 10. Rating an answer · 11. UI requirements · 12. Data and security · 13. Composer transforms (bangs) · 14. Engine intelligence · 15. Provenance and corroboration · 16. Scope limits · 17. Open gaps (value order) · 18. Blocked / deployment · 19. Standing instructions (meta) · 20. Acceptance checks · 21. Build order (remaining) · Appendix A — current state snapshot

## 0. How to use this document

**Task.** Inspect the repository; bring it into compliance with this specification. Preserve the existing architecture unless a requirement cannot be met within it.

**Before changing files.** List the unmet requirements and the files you expect to change. Do not rewrite something that already satisfies a requirement.

**Numbering.** §1–§15 keep their numbers — cross-references depend on them. Amend text in place; never renumber.

**Done means.** Every requirement in §1–§15 implemented; `npm run smoke` green (count per CONTRIBUTING.md); ranking sub-gate green; recall gate green; no secret in client bundle, log, commit or report; final report lists changes, checks with real output, and any deployment work not completed.

§1–§15 are stable requirements. §16–§18 are standing rules and open work, not product rules. Appendix A is a dated snapshot, not a requirement.

## 1. Product rules (non-negotiable)

1.1 **Nothing silently returns nothing.** Every search reports per engine whether it answered, was empty, lacked a key, or failed — with a human-readable detail. A blank panel is a bug.

1.2 **An answer is never presented as sourced when it is not.** The transcript labels unsourced answers, the model is told what it does and does not have, the UI never invents a citation.

1.3 **The answer is the product; search feeds it.** The app may reformat an answer; it may never extend one. Follow-up chips, subject queries and ledger rows are parsed from the answer's own text. Nothing is generated at render time, so the UI cannot hallucinate. A thin or empty search informs the answer, it does not replace it — the single exception being a turn the user stopped or replaced, which must say so rather than answer something nobody is waiting for.

1.4 **Ranking is measured, not guessed.** A constant that cannot be shown to move a metric over the contested fixture is a constant nobody can defend.

1.5 **Degrade honestly, never silently.** A stale deployment, a missing column, a rejected key or an empty engine changes what the UI says, never what it claims.

1.6 **Provenance over volume.** A corroborated page is paid once per page, not once per listing; an aggregator listing is a pointer, never a source; collapsed copies are visible, never invisible.

1.7 **The researcher picks the model and the voice.** The inference model is a per-conversation choice from a selectable roster, and the voice may be flavoured by a persona preset. Neither may relax citations, the ledger, the audit or the budget.

1.8 **Everything happens in one turn.** Many engines, dorks, bangs, tools and page reads resolve into the same chat message the answer lives in. The researcher never juggles tabs to assemble a picture.

1.9 **Iteration is bounded and measured.** A loop runs only while a check reports an uncovered claim, for at most three rounds, and each round must reduce uncovered claims or the loop stops. A loop that cannot show reduction is a loop that wanders.

1.10 **Semantic is a lane, not a mode of truth.** A semantic hit is scored on embedding distance, ranked beside lexical hits, and only kept if it separates on the fixture. Similarity expansion re-enters at a penalty so an expansion can never outrank its own seed.

1.11 **Cost is tiered by scope.** Anything per-call with second-scale latency — neural retrieval, agent runs, extra answerers, harvested answer lanes — sits behind Deep and never on the default keystroke path.

1.12 **A lane's prose is not a source.** An answer engine's citations are evidence; its sentences are a claim about evidence. Only pages are ranked and only pages are cited.

1.13 **Catalogue size is not dispatch size.** The catalogue may grow without limit; a run dispatches at most twelve engines. More lanes than that degrade coverage faster than they add it.

## 2. Vision

Fieldwork is a single-page research console for evidence gathering on the open, deep and dark web. A researcher asks a question; Fieldwork fans it out across many engines, fuses and ranks what comes back, and answers with numbered citations and a claim ledger they can audit. The promise is traceability, not volume: every factual sentence in an answer is tied to a source, and sources that disagree are shown disagreeing rather than averaged into a number nobody reported. The researcher brings their own model and voice; the console never decides those for them. When a question is too big for one query, it is decomposed into sub-queries and iterated — but never past a stated ceiling, and never without the gap check saying why.

**Who it is for.** Analysts, journalists, due-diligence and security researchers doing multi-source verification where being wrong is expensive. The unit of work is an investigation (a conversation), not a query.

**What it is not.** Not a chatbot with search bolted on, not a crawler, not a scraping farm. Search informs an answer a human can audit; it never replaces judgement.

**Attribute provenance.** Each borrowed attribute is pinned to a section so it cannot quietly drop out.

| Source | Attribute kept | Where |
|---|---|---|
| etools.ch | metasearch fan-out — one query, many engines, one result set | §4, §5 |
| Venice.ai | private inference, selectable uncensored model roster, LLM + search in one place | §7, §12 |
| Kagi | ranking treated as a product, cited LLM answer, bangs | §6, §7, §13 |
| Exa.ai | neural retrieval, similarity expansion, multi-step agent | §5, §6, §12, §14 |
| Perplexica / Morphic / Scira | provider abstraction, citation-chip UI, tool routing | §5, §11 |
| whoogle / 4get / Librey | self-host tier, instance config | §5.4, §5.5 |
| Carrot2 | result clustering | §6 |
| GHDB / sitedorks / dorkgen | dork packs, generated dorks | §13.1 |
| dorks | operator playbooks and strict filters | §11, §13 |
| one chat | every result read, ranked and answered in the same turn | §4, §11 |

Not copied on purpose: a dead-end results page with no answer, a closed ranking, semantic-only recall, an agent that runs until it feels finished.

## 3. Stack and conventions

**Frontend.** React 18 + Vite + TypeScript + Tailwind SPA. No chart library — graphs and bars are hand-rolled.

**Backend.** Supabase for Postgres, auth, RLS and edge functions. Featherless and additional providers for inference behind the single `supabase/functions/llm-proxy`; the roster is data, not code. Server-side engines through `supabase/functions/web-search`. Self-hosted engines run behind the same function. Embeddings run through `llm-proxy` against a named model; vectors live in Postgres via `pgvector`.

**Logic.** Pure logic lives in `src/lib/*.ts` with no React or Supabase imports, so it can be tested.

**Tests.** `experiments/*.test.mjs`, each self-bundling its target with esbuild, all registered in `scripts/smoke.sh` (Node runner; `scripts/smoke.sh` is a shim).

**Build.** `tsc -b && vite build`. **Gate.** `npm run smoke` (no network) and `npm run smoke -- --live` (read-only probes).

**Migrations.** Additive and timestamped under `supabase/migrations/`. Extensions are created in a migration, never by hand in the dashboard, so a rebuilt environment matches.

**Secrets** never reach the client, a log, a commit or a report. Reports name keys, never values.

**Preview** runs through `npm run dev:preview` on the port the panel hands this VM (`PORT`/`PREVIEW_PORT`, 3000 by default) with its hostname in `.preview-host`.

**Portability.** No `npx` in harnesses, no literal `/tmp`, so the gate runs on Windows, Linux and macOS.

**Licence.** AGPL projects (SearXNG, 4get, Librey, Whoogle) run unmodified as a service. No forks, no vendored patches, or the obligation propagates.

## 4. Search path (end to end)

Classify query intent (§14) → decide whether the turn searches at all.
If the turn is Deep or the question is multi-part, plan it into sub-queries (§12) before dispatch.
Choose engines by surface (surface, deep, dark, code, infra, files, registry, identity, region) or by research preset; cap the set at twelve (§14).
Fan out with per-engine timeouts (6 s server-side, 30 s total client-side).
If the selection returns nothing, retry on keyless engines (`src/lib/engines.ts`).
Normalise and deduplicate.
Fuse and rank (§6).
Cluster on Deep, then cap per domain.
Expand from the top seeds at a penalty (§6).
Run the gap check; if claims are uncovered and the round budget allows, loop back to plan (§14).
Persist sources (with publication dates) and the per-lane run record.
Answer with citations (§7).

One run at a time: starting a new run aborts the previous one, and every state write is guarded by an identity check, so a slow engine cannot overwrite newer results. Cancelling cancels search and generation, including in-flight loop rounds and agent polls.

## 5. Engines

**Server-runtime** (run inside `web-search`): DuckDuckGo, Brave, Google CSE, Exa, SearXNG, Tavily, Firecrawl (web); arXiv, OpenAlex, Crossref, Europe PMC, Semantic Scholar, CORE, BASE (academic); Wikipedia, Wikidata, GitHub, grep.app, searchcode, Hacker News, Stack Overflow, Lemmy, Open Library, Answer Overflow (community); Internet Archive (deep web); Ahmia (clearnet index of onion services); crt.sh, Shodan, urlscan.io, VirusTotal, OCCRP Aleph, CourtListener, Intelligence X (OSINT).

**Browser-runtime** (keyless, CORS-open, called from the page): keyless engines in `src/lib/engines.ts`, plus the browser-lane set in §5.2.

`needsSetup` engines stay silent until their key or URL exists, so a missing key degrades ranking instead of blanking the page.

**Status contract.** Engine status is closed and typed: `ok`, `empty`, `missing_key`, `error`, `unknown_engine`, `key_fallback`, `stale`, each with a defined severity and counting rule. Adding a status means adding its severity and counting rule. A missing or failed engine never empties the response.

### 5.1 Semantic lane

A semantic lane is an ordinary engine with a declared `relevanceMode: 'semantic'`. Two variants, in cost order:

**Local.** The query is embedded through `llm-proxy` and matched by cosine distance over embeddings of page text the app already stored (`sources`), via pgvector. Private, no marginal cost, survives an Exa outage, and gets better as the corpus grows.

**Remote.** Exa `type: neural` behind `web-search`, gated behind the Deep scope. `/findSimilar` is used for expansion (§6), not for first-pass retrieval — it needs a URL, not a query.

Both emit the same shape as any other lane so fusion, entity resolution and coverage quota need no special case. Only the relevance term differs.

**Ceilings.** Semantic lanes are excluded from Auto-scope dispatch. Exa search is capped at 5 QPS and contents at 100 QPS upstream; the app's own per-lane cap is 1 call per run, 3 when expanding. Embeddings are computed once per canonical URL and reused — never re-embedded per run.

### 5.2 Catalogue rules

An engine enters `src/lib/engines.catalogue.ts` only with (a) a URL template containing `{q}`, (b) a capability row, (c) a test proving the template round-trips, (d) a lane kind and a privacy class. Bookmarks are material, not specifications: origin-strip every candidate first (`dashboard.exa.ai/login?redirect=/` → `dashboard.exa.ai`, the DeepSeek `authorize` blob with its base64 `device_id` → `chat.deepseek.com`, `programmablesearchengine.google.com/controlpanel/all` → control panel, not an engine). No engine is added on the strength of a bookmark title.

**Wireable (JSON or Atom, server runtime):** OpenAlex, Semantic Scholar, CORE, BASE, arXiv, Marginalia, Mojeek, Stract, Brave, Mwmbl, Wiby, searchcode, Intelligence X, OCCRP Aleph, CourtListener, VirusTotal, Pipl, PubMed, Unpaywall.

**Browser lane (HTML, no API, needs the proxy path):** CrowdView, GigaBrain, Boardreader, DorkSearch, 4chan search, Tumbex, Bazzly, Ahmia, Anna's Archive, LibGen, Gutenberg, IPFS search, Binsearch, dedigger.

**Semantic-capable, self-hostable:** Vespa, txtai, ZincSearch, Carrot2 (clustering, not retrieval).

**Reference only — never wire:** every `start.me` page, `100searchengines.com`, `vuild.com`, `searchengines` directories, Wikiwand list pages, `fmhy.pages.dev`, `awesome-hacker-search-engines.com`, `seirdy.one`, `booleanstrings.com`, OSS Insight, Useful Forks.

**Products without a search API — launch in a tab, never a lane:** Genspark, Felo, Komo, Perplexity, You.com, Andi, iAsk, Hix.

### 5.3 Lane kinds

`kind: 'result' | 'answer' | 'registry' | 'corpus' | 'selfhost'`. Only `result`, `registry`, `corpus` and `selfhost` contribute ranked sources directly. `answer` contributes citations, harvested at a penalty.

**Answer harvesting.** An answer engine returns prose plus URLs. The URLs enter fusion as `via: 'answer'` at ×0.55 — one hop removed from a primary page, weaker than expansion's ×0.7. The prose is stored on the source row as `answerExcerpt`, never cited directly, and marked unauditable in the ledger audit (§7). An answer lane that returns no URLs contributes nothing but a lane record. An answer engine citing itself is not corroboration.

Answer lanes: Kagi Assistant, Exa `/answer`, Linkup, Jina Deep Search, Consensus.

### 5.4 Self-host tier

Self-hosted lanes run in our own deployment behind `web-search`: SearXNG, 4get, Librey, Whoogle, YaCy. They are `runtime: 'selfhost'`, `auth: 'url'`, cost 0, and never consume a provider quota. 4get is the default self-host lane because one deployment proxies five indices. Self-host lanes are excluded from `key_fallback` accounting and included in health like any other.

### 5.5 Instance pool

`SEARXNG_URL` is a single instance only for local development. In deployment the pool is `searx_instances`, a table of `{url, region, health, last_ok}`. Dispatch rotates to the healthiest instance in the requested region; a failure marks that instance and the breaker opens per instance, not per engine. One dead instance never empties the lane.

### 5.6 Surfaces and axes

Surfaces: `web`, `academic`, `code`, `community`, `deep`, `dark`, `infra`, `osint`, `files`, `registry`, `identity`, `region`.

Capability rows carry `region: string[]` (empty = global) and `privacy: 'no-log' | 'logged' | 'aggregator'`, which drive a `no-log` scope and a region-match multiplier (§6).

### 5.7 Engine rot

The weekly `--live` probe writes `last_ok`. Two consecutive 404/410 set `stale`; `stale` engines leave dispatch but stay listed with the reason. A decay register records dead engines permanently — Gigablast, Neeva, Subscene, Moose, Kartoo, Petalsearch, boogle — so nobody re-adds them.

## 6. Ranking specification

Pipeline: canonicalise → IDF relevance → intent-weighted RRF → entity resolution → agreement boost → cluster (Deep) → per-domain cap → coverage quota → score sort → tail fill → similarity expansion → re-fuse.

Constants are the specification; each is gated by the ranking sub-gate in §20 and the sweep tools.

| stage | rule |
|---|---|
| Canonical URL | lowercase host, no `www`, tracking and referral params dropped (`via`, `fbclid`, `gclid`, `ref`, `from_site`, `dsource`, `entryType`, `stableId`, `s`), **fragment dropped** (`#gsc.tab=0`), params sorted, `arxiv.org/abs/` → `/pdf/` |
| Relevance | IDF-weighted term coverage of title + snippet, title matches ×1.15; dork operators stripped first |
| Semantic relevance | when `relevanceMode: 'semantic'`, cosine similarity replaces term coverage; `semanticScore` is stored separately and never overwrites `relevance_score` |
| Score | `weight / (60 + rank + 1) × relevance^1.5 × (1 + 0.6 × recency)` |
| Intent weights | engine trust adjusted by query character (freshness, evergreen, conceptual, navigational); clamped 0.25–1.6 |
| Region | ×1.1 exact region match, ×1.0 global, ×0.95 wrong region, applied to weight before score |
| Privacy scope | the `no-log` scope filters dispatch to `privacy: 'no-log'` rows |
| Identifier rule | a year inside an identifier (CVE-2024-3094) is not freshness |
| Recency | only for freshness-seeking queries: ≤30 d 1.0, ≤180 d 0.65, ≤2 y 0.35, older 0.12; undated = 0 |
| Entity resolution | same DOI, same canonical URL, or title-token Jaccard ≥ 0.6 → one entity |
| Agreement | best score wins, ×1.02 per extra engine (cap 3), ×1.15 per duplicate |
| Cluster | Deep only: group by title-token overlap and domain before the cap; clustering never changes a score, it only orders the panel |
| Coverage quota | every contributing engine appears in the output; then sorted by score |
| Tail fill | refuses any entity sharing a canonical key with something already placed |
| Answer provenance | `via: 'answer'` enters at ×0.55, tagged with the answer lane; prose never scored |
| Expansion | after fusion, the top 3 canonical URLs are expanded and re-enter at ×0.7, tagged `via: 'similarity'` with their seed id; an expansion never outranks its seed and an already-present URL is merged, not duplicated |
| Plan provenance | every source records how it arrived: `raw`, `compiled`, `expansion`, `answer` or `model` |

Provenance (§15) is a precondition for agreement: agreement is paid only for the same page. A syndicated copy collapses into the row as copies with no engines; an aggregator is flagged `is_aggregator` and pays neither agreement nor the listing bonus; the row's base score comes from its own page.

Output carries: joined engine list, per-engine `engines[]`, relevance, `relevance_score`, `semanticScore` where applicable, `via`, `seed`, published, a `[n]` citation id, per-engine lane yield (returned/kept/fused), and the page text when read (4,000 chars; 3,000 in the model's own search loop, limited to top 8).

Sources are handed to the model in rank order.

**Fixture requirement.** The contested fixture gains a `tie: "semantic"` class: a pair equal on embedding distance where only the semantic weight can separate them. `--check` asserts that separation the same way it already asserts the fresh-tie and semantic-tie properties. Without it the semantic weight measures nothing and no one would notice.

**Baseline (dated; re-baseline or bisect — never drift silently).** Current weighting reads nDCG@10 0.951 / margin 0.240 against a recorded 0.958 / 0.252; MRR 0.964. The fixture contains no syndication, so provenance is not the cause. The harness must catch historical drift, not only within-run regressions.

## 7. Answer contract

The system prompt is versioned and saved with each answer.

**Model and voice.** The model is a per-conversation choice from the roster, recorded on the answer row and saved with the prompt version; every answer names the model that wrote it. A persona preset may set tone, register, verbosity bias and emphasis, and may reorder what leads — it may not relax citations, the ledger, the audit or the budget. A missing, unavailable or rate-limited model falls back along a declared chain and the answer says which model actually wrote it; it never silently swaps under the same label.

**Budget.** 150 words for a factual lookup, 300 for an explanation, 500 for a comparison or survey; 600 hard ceiling, ledger and follow-ups included. No preamble, no restating the question.

**Shape.** 2–4 sentence lead (answer first, then strongest caveat) → detail (numbers, dates, names) → claim ledger → FOLLOW-UPS, nothing after it.

**Citations.** Every factual sentence carries at least one `[n]` from the IDs supplied with the sources. Never invent, never renumber, never cite an unsupported source; several sources for one claim written together (`[2][5]`). A sentence resting on nothing is marked as the model's own reasoning or deleted.

**Claim ledger.** Heading exactly `CLAIM LEDGER`, at most six lines, each `- [n] claim — established | claimed | contested`. established = several independent sources or a primary document; claimed = one source, nothing corroborating; contested = sources disagree, naming who says what. No prose restatement.

**Ledger audited, not taken at its word.** Every established row must cite a source this answer has, and every figure/name in it must appear in the part of the page the prompt carried. A row whose number is in no cited page stops reading as settled and names the figure and pages checked; a citation the answer does not have says so; a snippet-only source is unchecked; an `answerExcerpt` source is unchecked because the prose belongs to another model.

**Disagreement.** Both positions with citations; never a midpoint no source reports.

**Thin evidence.** Say so in one line; answer only what is supported.

**FOLLOW-UPS.** Exactly three questions a researcher would ask next, each answerable by a search, heading exactly `FOLLOW-UPS`, bullets only. They count toward the 600-word cap.

**No sources at all.** Answer from general knowledge, say it once, skip the ledger (§8).

### 7.1 Multiple answerers

On Deep, two or three roster models may be asked the same question in parallel over the same ranked sources. Their claims are fused by claim text, not by prose: identical or near-identical claims collapse, conflicts become `contested` rows naming each answerer, and claims no answerer sourced are labelled unsourced.

Agreement across answerers raises confidence **only when the cited publishers differ** — three models agreeing on the same wire copy is one source, not three. The ledger stays the source of truth; the answerer count is shown on the answer, never used as a proxy for corroboration.

The client tolerates drift rather than trusting the contract: a missing follow-up section, a pipe-delimited ledger or a decorated heading must render sensibly, never as raw markup.

## 8. Zero usable sources — one behaviour

A search that collects nothing still ends in an answer, and that answer is labelled as unsourced. Gaps are disclosed in the Sources panel and the activity trail, not in place of the answer.

The model is called with an explicit instruction that the run produced no usable sources, that it is answering from its own knowledge, and that it must not invent URLs, titles or citation IDs.

The transcript shows the answer with an `Unverified — no sources retrieved` badge. No citation chips, no claim ledger, no grounding verdict.

Under that answer the transcript lists the turn's gaps (which engine failed and why, which lane came back empty, which lane the relevance gate emptied, how many loop rounds ran and why they stopped). Recorded with the answer, so a reload still shows them.

With the require-disclosure preference on (default), the answer's own text must state it is not backed by retrieved sources. With it off, the statement is the model's choice. The badge and gap list are unaffected either way.

The Sources panel renders `NoSourcesCard`: the query, the gaps, and two next moves — a broadened query and a dork lane. Never a blank page.

A stored message beginning `**No sources.**` is rendered as a gap report (gaps as a list, next moves as buttons), because historical rows and hand-written ones exist. The app must not generate one as a substitute for an answer.

An `[n]` mapping to no delivered source is rendered as written and flagged by the grounding strip; never silently stripped.

## 9. Stops, replacement and retry

| situation | what the turn does |
|---|---|
| search not interrupted | answer |
| a newer question replaced this one | leave a note saying it was replaced, not answered |
| the user pressed stop during search | leave a note saying it was stopped, not answered |
| search interrupted for any other reason | answer anyway; chat is the point |

Both notes are exact, fixed strings. Either note, and any answer beginning `Error:`, offers a Retry that re-asks the whole question as a fresh turn. The note is persisted. A retry records which attempt it replaced (`messages.retry_of`), written only to a row the database accepted.

A stop during streaming persists the partial, labelled as partial. A stop during a loop round aborts the round and answers on what the previous rounds gathered, labelled with the round it reached.

## 10. Rating an answer

Every finished answer carries one press — Did this answer the question? yes / no — stored as `messages.useful`: true answered, false missed, null nobody said. One press is the whole interaction; pressing again does not toggle off. The write is optimistic and rolls back on refusal; a refusal caused by the missing column says so.

## 11. UI requirements

**Composer.** Primary control: depth scopes (Recent / Deep / Lost / Dark / All), a `no-log` toggle, an engine picker grouped by surface, a model picker and persona preset, dork playbooks, raw query. One-tap scopes are engine bundles, not a separate mode. Attachments via paperclip: file becomes a chip with a preview of the text that will be sent; text read in the browser, long files truncated with the cut marked; rides into the turn as labelled blocks ahead of the question; nothing uploaded on attach. Files go into the message, never the search.

**Transcript.** Answer-first prose; citations as markers that toggle a highlight (both directions from the grounding pass's mapping, nothing new stored); claim ledger as a table; grounding strip; machine strip naming pages read in full (each opens the exact page text the prompt carried, with char count and extractor); the model's own queries with found/added; subject query chip; actions (copy/share/save/retry-the-search); Retry row for unanswered turns (regenerates from stored sources, queries no engine); Keep digging row with subject chip and next questions; usefulness press under every finished answer. Every answer shows the model and persona that produced it, and switching either is a per-conversation change with the switch recorded on the next turn.

**Loop surface.** A running turn shows its round count, the sub-queries of the current round and which claims are still uncovered — the loop is legible while it runs, not reconstructed afterwards. Expansion-sourced rows are visibly marked and name their seed; answer-harvested rows name the answer engine and carry an unchecked badge.

**Panel.** Map, Activity, Sources, Findings. Sources leads with the intent chip, then engine contribution, then per-engine groups; each row shows rank, engine badges, date and recency multiplier computed by the same functions that did the ranking. An empty Sources panel after a run explains itself (§8).

**Sidebar.** Conversations, new chat, delete, account, sign-out; investigations list scrolls independently above a pinned notebook; collapsible research presets persisted as `fieldwork.sidebar.presets.v1`.

**Gate.** Email + password, confirmation-aware copy.

**Empty state.** Example questions and surfaces; never a blank page.

**Style.** Dark, dense, metadata in monospace-adjacent type, one accent colour, no decorative imagery. Panels collapse and remember it.

## 12. Data and security

Fifteen owner- and service-scoped tables plus an authenticated `app_config_public` view: conversations, messages, sources, findings, evidence, activity_logs, research_projects, source_embeddings, searx_instances, plus shared reference data (research_presets, search_settings), service-role-only app_config with the app_config_public view, client-inaccessible request_rate_limits, owner-only user_engine_keys and search_runs. All private tables are owner-scoped by RLS on `auth.uid()`; anon holds no privilege on any private table.

Inserts must not send `user_id`; the column defaults to the caller.

**Privacy.** Query text and page text live in the owner's rows only. A turn sends an engine only what that engine needs, and sends the model only the question, the carried page excerpts and the instructions. Conversation titles and follow-up chips are derived locally, never by a second cloud call. Retention window and anonymous sessions are product attributes, not options (§17).

**Embeddings.** `source_embeddings` holds `source_id`, `model`, `dims`, `vec` and a content hash so a page is embedded once. The RLS policy is written in the same migration as the table, before any row exists. HNSW index on `vec`; the distance operator matches the declared metric. A local semantic query joins through `sources` so it inherits the owner scope rather than re-deriving it. Changing embedding model is a new column value, not an in-place rewrite — mixed dimensions never share an index.

**Keys.** Resolution order per request: caller's `user_engine_keys` row → function environment secrets → (inference only) service-role-only `app_config` row. A rejected personal key falls back once to the deployment key and reports `key_fallback`. Inference keys resolve the same way per provider. Secret names: `EXA_API_KEY`, `TAVILY_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_CSE_ID`, `SEARXNG_URL`, `FIRECRAWL_API_KEY`, `SHODAN_API_KEY`, `URLSCAN_API_KEY`, `GREPAPP_BASE_URL`, `GREPAPP_COOKIE`, `EMBEDDINGS_MODEL`, `BRAVE_API_KEY`, `MOJEEK_API_KEY`, `MARGINALIA_API_KEY`, `STRACT_API_KEY`, `CORE_API_KEY`, `S2_API_KEY`, `OPENALEX_MAILTO`, `BASE_USER`, `BASE_PASS`, `SEARCHCODE_KEY`, `INTELX_API_KEY`, `ALEPH_API_KEY`, `COURTLISTENER_TOKEN`, `VIRUSTOTAL_API_KEY`, `PIPL_API_KEY`, `KAGI_API_KEY`, `LINKUP_API_KEY`, `JINA_API_KEY`, `CONSENSUS_API_KEY`, `UNPAYWALL_EMAIL`, plus one per inference provider.

**Rate limits.** llm-proxy: 30/min, 600/day signed-in; 4/min, 40/day anonymous. web-search: 60/min, 600/day signed-in; 20/min, 100/day anonymous. Buckets are SHA-256 hashes; counters live where no client role can read or write them and increment atomically. Refusal is HTTP 429 with `Retry-After`, shown verbatim, never retried as capacity. A broken counter allows the request and logs it.

**Call budget.** A loop multiplies web-search calls, so `web-search` carries its own counter (above) before the loop ships, and each run declares `maxCalls` (default 12, hard ceiling 24). The planner may not exceed `sub_queries × engines ≤ maxCalls`; a round that would breach it is truncated and says so rather than being silently dropped. Self-host lanes do not consume `maxCalls` — they are ours.

**Query planner (the compiler, extended).** Bounded on every axis: one attempt, `max_tokens` 400, abort after 12 s (`SEARCH_COMPILER_TIMEOUT_MS`), 2–4 sub-queries capped at 160 chars each, de-duplicated, list markers and lead-in lines stripped, each tagged `definitional | comparative | fresh | navigational` and routed to an existing depth scope. Runs only on Deep or when the question carries a multi-part cue. Off the critical path: the raw query is dispatched immediately and planning tops up engines with fewer than three results. Planner failure is non-fatal. Every response carries `compilation` (model, ran, reason, queries, duration, tokens) and the activity trail writes one compile row. Model is `Qwen/Qwen2.5-7B-Instruct` unless `SEARCH_COMPILER_MODEL` names another.

**Schema lag tolerance.** An insert naming a column the database does not have drops that column, saves the rest, and says so once per session. Silently losing data is never acceptable.

## 13. Composer transforms (bangs)

A typed query-transform registry (`src/lib/transforms.ts`) drives composer help and the run. Tools ride the registry's orchestration and handoff layers — there is no separate tool layer to keep in sync.

**Layers.** orchestration, retrieval, generation, handoff.

**Lexing.** `lexBangs` parses bangs at any position with token spans, quote and escape handling.

**Compilation.** `compileQuery` returns typed `RetrievalCall[]` with structured filters, cost estimates and an ignores list.

**Filters.** `!site:`, `!filetype:`/`!ext:`, date filters travel to `webSearch` and are enforced on server and browser results alike (`src/lib/runPlan.ts`, `src/lib/queryFilters.ts`). Strict matching: domain + subdomains, never a lookalike host; extension past a query string; dates left to the engine so undated pages survive.

**Capability registry.** `src/lib/engineCapabilities.ts` holds one dated row per engine and supplies both `compileQuery`'s ignores and a `capabilityBadge` in the Sources panel (flag re-verify past 180 days). Semantic lanes declare `semantic` and are ignored by lexical-only calls.

**Composer help (required; unbuilt — see §21).** A bang menu grouped by layer with arg hints and estimates, plus a generated syntax sheet, so syntax cannot drift from the parser. Every trigger and argHint the UI shows must come from `TRANSFORMS`.

Bang-only queries are declined rather than re-sent as text.

### 13.1 Dork packs

Packs are data, versioned, imported from `src/lib/dorks/packs/*.json`:

```ts
interface DorkPack {
  id: string;
  name: string;
  source: string;      // provenance URL
  licence: string;
  surfaces: Surface[];
  queries: string[];   // raw dork text, unparsed
}
```

Seeded from GHDB, `cipher387/Dorks-collections-list`, `BushidoUK/OSINT-SearchOperators`, `Zarcolio/sitedorks`. Every query must round-trip through the dork parser at import; a pack with failing queries imports partially and reports the count. Model-generated dorks pass through the same parser before the UI shows them. Trophy queries (CCTV, webcam, FRP-bypass) double as recall fixtures (§20).

## 14. Engine intelligence

**Circuit breaker** (`src/lib/engineHealth.ts`). Two consecutive failures open an engine for a doubling cooldown capped at 15 minutes; one half-open probe at a time; success closes and resets backoff; `missing_key`/`unknown_engine`/`stale` recorded as inactive and never opened; unconfigured engines never trip it. `selectAdmissible` gates dispatch (forces the soonest-recovering engine rather than blocking every lane). `engine_status[].ms` supplies server latency; browser engines timed from the fan-out. `EngineHealthStrip` at the top of the Activity tab. Agent runs that time out are a transient failure and open the breaker like any other. Breaker state is per instance for pooled self-host engines (§5.5).

**Dispatch cap** (`src/lib/engineSelection.ts`). `MAX_DISPATCH = 12`. Slots are interleaved across surfaces so a cap never starves one of them — otherwise twelve slots become twelve web engines and the registry and corpus lanes never fire. A capped run records `dispatch capped at 12` in its notes.

**Deadlines.** Server: each engine raced against `ENGINE_TIMEOUT_MS` (default 6 s), reports `timeout` (transient, opens the breaker). Client: `src/lib/searchBudget.ts` bounds the whole `webSearch` round trip at 30 s including the body read; "budget expired" stays distinct from "caller cancelled". Agent polling has its own deadline and does not consume the 30 s round-trip budget. `intelx` is a POST with polling and gets its own budget or it never lands inside 6 s.

**Gap-driven loop.** The fixed two-search allowance is replaced by a measured loop. After each round the grounding check reports uncovered claims; the loop continues only if at least one is uncovered, the round count is under 3, and the call budget allows. Each round must reduce uncovered claims by at least one or the loop stops and records `no_reduction`. Round count, uncovered-before, uncovered-after and stop reason are written to the activity row and survive reload. Exa Agent, when used, is one lane inside a round, never a substitute for the loop.

**Engine advice** (`src/lib/engineSelection.ts` + `EngineAdvice.tsx`). After fusion, reports what it would add/drop and why plus what the run showed; Use these engines applies the set, dismissing keeps yours; never changes the selection on its own.

**Plan preview** (`src/lib/planPreview.ts` + `PlanPreview.tsx`). Read-only, under the search box: mode, one row per call (engine, intent, params, ignored capabilities), structured filters, warnings, summed latency/cost. Renders nothing until the query contains a bang; never touches the search path.

**Search intent** (`src/lib/searchIntent.ts`). Decides whether a turn is a web question at all: a bang, a URL or an explicit force always searches; off never does; in Auto mode a back-reference is answered from the thread while a research cue searches. Composer cycles Auto → Always → Off; every turn logs its decision and cues as a plan activity row.

One-click "Search this" on answers that were not searched (`MessageBubble`), overriding the auto decision via `handleSendMessage(question, { forceSearch: true })`.

## 15. Provenance and corroboration

`src/lib/provenance.ts` names the publisher, aggregator hosts and wire credits; a story reprinted by N outlets collapses into one row with copies; an aggregator listing is flagged and never boosted; independent-publisher count shown as `N outlets · M publishers`.

Sources panel shows per row: origin (publisher), wire credit (`via Reuters`), aggregator flag, collapsed copies, independence count. Panel-level Provenance card: publishers, collapsed copies, multi-outlet rows, aggregators. Persisted in the row's metadata (`readProvenance` returns null for older rows rather than inventing copies).

**Compound engine labels.** `engineLabel()` splits `duckduckgo+brave` and `exa·q2` into component labels wherever a lane or engine name is shown (lane-yield chips, dropped-results header, gap report, engine contribution list, routing chip, score-term prose, engine health/status, activity sentences). No scoring path reads it.

**Corroboration** (`fusion.ts`): a lane is weighted by `Math.max` of its component weights; a candidate carries an `engines` array; entity resolution counts every component; the duplicate bonus uses `max(members, engines)` so a compound item and two separate listings score identically. Provenance collapse ensures agreement is paid only for the same page.

Expansion is not corroboration: a page found twice by similarity still counts once, and only pays agreement when a distinct engine returned it independently. Answer harvesting is not corroboration either: the same URL harvested from two answer engines pays agreement only when the underlying publishers differ.

## 16. Scope limits

No Tor/I2P/Freenet crawling or darknet indexing, no CAPTCHA solving, no "uncensored"/NSFW filter removal, no wholesale Python-crawler rewrite, no credential-harvesting or key-discovery tooling, no weaponised exploit search, no user-agent spoofing or anonymous routing for evasion. Ahmia is an existing clearnet index queried like any other engine — not a crawler we run. Side searches are depth-1 with a hard cap of three, and a preset must declare at least two layers or it is rejected at save. The loop is capped at three rounds; there is no open-ended agent, no scheduled run and no background crawl. Exa Agent is used as a lane, not as an orchestration layer above ours. YaCy and Yioop are in the catalogue as self-host options but we run no crawler of our own. Region lanes are excluded from the default set until translation lands.

## 17. Open gaps (value order)

1. Source snapshots against link rot.
2. Contradiction detection.
3. Preset A/B comparison.
4. In-app query-syntax help (= §13 composer help; interrupted: `querySyntax.ts` deleted, `dorks.ts` keeps operators).
5. Command palette.
6. Per-engine cost/latency telemetry.
7. Read-only share link.
8. Translation + language/region handling (region axes shipped in §5.6; translation is what makes them usable).
9. CVE/NVD enrichment (NVD/KEV/EPSS).
10. Comparative answers and dynamic model selection (per-conversation choice promoted to §7; §7.1 covers parallel answerers).
11. Collaborative search / knowledge building.
12. Geospatial filtering/visualisation.
13. Multi-modal result presentation.
14. Scheduled search agents (personas promoted to §7).
15. Drag-and-drop LLM pipelines.
16. Temporal trend/forecasting beyond the timeline.
17. Voice input (SpeechRecognition, text only).
18. Prefix suggestions.
19. Privacy: retention window + anonymous sessions (§12 makes the attribute required; the mechanism is still open).
20. User stylesheet.
21. OSINT suite (social, geospatial metadata, relationship mapping) — partial overlap with fusion.
22. Cross-engine correlation surface (temporal partially done via timeline).
23. Exa Monitors as a scheduled lane (§16 currently excludes background runs).

## 18. Blocked / deployment

**Tier 0 blocker.** Hosted project `zkyaduetjobjbgihtulk` is INACTIVE ("No active services available"). All `*.supabase.co` calls fail (`ERR_SOCKS_CONNECTION_FAILED`). Until resumed: sign-in and all data, applying migrations (`20261126120000_add_notes.sql`, `20261201120000_note_source_snapshots.sql`, plus the new `vector`, `source_embeddings` and `searx_instances` migrations), in-app key persistence, and the web-search function (latency reporting, engine timeouts, filters) are inert.

**Tier 1.** No `SUPABASE_ACCESS_TOKEN` present → functions and migrations cannot be deployed from here. `create extension vector` cannot be run from the client at all.

**Bisectability.** Nothing is committed (branch uncommitted), which is why the 0.951 drift cannot be bisected. Committing is a prerequisite for historical drift detection.

**Gate ordering.** `smoke.yml` triggers on `push: [main]` only, so the gate runs after the merge and main has been red the whole time. `pull_request` must be added or every future change lands unverified the same way.

Unwired code work is tracked in §21.

## 19. Standing instructions (meta)

These are the user's standing instructions and apply to every change:

1. Be highly diligent: take all directions and make sure they are met. Maintain an internal checklist with every request ever made on the project, checkboxed, completed ones checked.
2. Keep the same vision as the user: keep a copy of this prompt updated and accessible at all times.
3. Keep the project preview active at all times; keep the prompt and the preview open in their own tabs.
4. Default to concise, structured, high-signal responses with exact file paths, commands and diffs.
5. Inspect existing project files and conventions before editing or introducing new dependencies.
6. Verify changes with relevant tests, builds or checks; never claim a fix or command succeeded without running or observing it.
7. Ask before running destructive, irreversible or external state-changing actions.
8. State assumptions clearly when requirements or inputs are ambiguous.
9. Update this prompt and the checklist on every change.

## 20. Acceptance checks

```sh
npm run smoke            # typecheck + build + every check, no network
npm run smoke -- --live  # + read-only probes against the hosted project
```

Green means every check that ran passed, 0 failed. Expected count is the number stated in CONTRIBUTING.md (source of truth). A skip is not a pass. A missing test-only package is reported SKIPPED and is a red run. No check may be weakened to get green. No dropped assertions, no widened tolerances, no stderr suppression around a failing command. Every suite bundles the real source and imports it, so a check cannot drift from what ships.

**Checks required by §5–§14:**

- `experiments/engine-catalogue.test.mjs` — unique ids, every URL has `{q}`, keyed entries declare `keyEnv`, browser entries declare CORS-open, no entry carries a login path or a fragment, every entry declares a lane kind and privacy class.
- `experiments/canonical-url.test.mjs` — each referral param and the fragment are dropped; `cse.google.com/cse?cx=A#gsc.tab=0` and `cse.google.com/cse?cx=A` canonicalise identically.
- `experiments/registry-dedupe.test.mjs` — the raw bookmark fixture collapses to one entry per canonical host; asserts the collapse ratio.
- `experiments/dork-packs.test.mjs` — every shipped pack query parses; a deliberately broken query is rejected with a count.
- `experiments/answer-lane.test.mjs` — harvested citations enter at ×0.55; a citation-less answer contributes no source; prose never receives a citation id.
- `experiments/instance-pool.test.mjs` — a dead instance is skipped and the lane still answers from the next.
- `experiments/rot-probe.test.mjs` — two 410s set `stale`; a 200 clears it.
- `experiments/dispatch-cap.test.mjs` — a plan with 30 admissible engines dispatches 12, interleaved across surfaces, and records the note.
- `experiments/research-loop.test.mjs` — a model stub that never converges halts at round 3 with `no_reduction`; one that converges in 2 halts at 2 with claims covered.
- `experiments/expansion.test.mjs` — an expansion never outranks its seed; an already-present URL merges; a `via: 'similarity'` row with no engine pays no agreement.
- `experiments/semantic-relevance.test.mjs` — `relevanceMode: 'semantic'` scores on cosine and leaves `relevance_score` intact.
- `experiments/call-budget.test.mjs` — a plan exceeding `maxCalls` truncates and reports.
- `experiments/answerer-fusion.test.mjs` — two answerers on one publisher do not read as independent; conflicting claims become contested and name both.
- Ranking fixture: the `tie: "semantic"` class, with `--check` asserting separation.

**Ranking sub-gate:**

```sh
node experiments/ranking-harness.mjs --check              # fails on nDCG or margin regression
node experiments/ranking-harness.mjs --compare spec.json  # score your own weights
node experiments/ranking-sweep.mjs --ablate               # what each constant buys
node experiments/ranking-sweep.mjs --assert-separation    # fails when a constant stops separating
node experiments/ranking-sweep.mjs --stability            # leave-one-out across queries
```

The fixture is contested on purpose: each query pairs two results with near-identical coverage, so only engine trust or a date can separate them. `--check` verifies that property rather than trusting the fixture. A shrinking margin fails too — it is the leading edge of the next reorder.

The harness must also catch historical drift (against a recorded baseline), not only within-run regressions, and report the measured-vs-recorded delta.

**Recall gate (separate from nDCG):**

```sh
node experiments/recall-harness.mjs --check
```

`experiments/recall-fixtures.json` holds trophy queries with known-answer URLs. `--check` asserts at least one known URL is retrieved per query. The nDCG fixture measures *ordering*; this measures *finding*, and it is the only thing that catches a catalogue which ranks the wrong results beautifully.

## 21. Build order (remaining)

1. Apply migrations to the live project; verify a note round-trips.
2. Deploy web-search and llm-proxy; verify status contract, timeouts, filters, latency.
3. Commit the branch so historical drift becomes bisectable; add `pull_request` to `smoke.yml` and get main green.
4. **Vertical slice: local semantic lane** — `vector` extension + `source_embeddings` migration with RLS and HNSW, embed-on-store, cosine retrieval, `relevanceMode: 'semantic'`, and the `tie: "semantic"` fixture class. Stop here and measure: if the lane does not separate on the fixture, the remaining semantic stages are not worth building.
5. Wire the Tier-A engine set against the catalogue with the catalogue, canonicalisation and dedupe tests; add the browser-lane set behind the proxy path. Establish the decay register and the rot probe.
6. Model roster behind llm-proxy: provider table as data, per-conversation choice persisted on the answer row, declared fallback chain with honest labelling, persona presets that touch only voice.
7. Registry-driven composer help (bang menu + syntax sheet) with the drift test.
8. Dork packs: importer, parser round-trip, three seeded packs, recall fixtures from the trophy queries.
9. `web-search` own rate counter, then the gap-driven loop and its tests; retire the fixed two-search allowance.
10. Similarity expansion behind the Deep scope, with the penalty and its tests.
11. Planner (sub-query decomposition, intent tags, `maxCalls`) and the budget test.
12. Remote neural lane via Exa behind Deep; `/findSimilar` as an expansion backend.
13. Answer lanes and citation harvesting; parallel answerers and claim fusion (§7.1).
14. End-to-end golden replay fixture.
15. Verify the provenance cluster in Sources in-browser once auth works (code done).
16. CVE/NVD enrichment (NVD/KEV/EPSS).
17. Borda behind the harness; per-surface ranking fixtures; re-baseline or bisect the figure.
18. `dispatch` + `operator_map`; wire the coverage gate and stage budgets into `useSearch`.
19. Source snapshots against link rot; contradiction detection; preset A/B comparison.
20. Self-host deployment: SearXNG/4get/Librey containers, `searx_instances` pool, instance health.

## Appendix A — current state snapshot (not a requirement)

`src/` ~58 files; `App.tsx` (conversation/turn lifecycle), `hooks/useSearch.ts` (run controller), `lib/` ~34 (fusion, api, engines, grounding, claim audit, ledger, follow-ups, machine trace, tool search, run record, turns, transforms, runPlan, queryFilters, provenance, engineHealth, engineCapabilities, engineSelection, planPreview, searchIntent, searchBudget, orchestration, engineRegistry, searchDiff, exportInvestigation, citationAudit, analytics, timeline).

`supabase/functions/` 2 (web-search, llm-proxy), each with `rateLimit.ts`.
`supabase/migrations/` ~17 (notes + note_source_snapshots pending apply).
`scripts/` ~12 (gate runner, key importer, probes, migration runner, preview helper).
`experiments/` ~60 suites; `lib/` (build.mjs, mock-fetch.mjs, esbuild-run.mjs).

Built and tested (selected): notebook + collapsible presets; analytics strip; timeline view; search-diff re-run; investigation export; citation audit; transforms (94); engine health (82); engine capabilities (41); engine advice (40); corroboration fix; search budget (17); bang wiring (51); plan preview (51); orchestration (81); search intent (49); provenance (45); fusion provenance (42). Smoke: 51 passed, 0 failed locally; main is red on GitHub (both runs failed, exit 1) and `schema drift` has failed 4/4 daily.

Blocked: hosted project INACTIVE; no access token; nothing committed; web-search undeployed (timeouts/filters/latency inert live); `smoke.yml` has no `pull_request` trigger; `storage/` commits plain-text research output to public history.

Open (value order): semantic vertical slice, engine catalogue, model roster + personas, privacy retention + anonymous sessions, provenance cluster (done, pending in-browser verify), golden replay fixture, dork packs, CVE tracking, Borda behind harness, per-surface fixtures, re-baseline/bisect, dispatch + operator_map, gate/stage wiring into `useSearch`, self-host deployment.
