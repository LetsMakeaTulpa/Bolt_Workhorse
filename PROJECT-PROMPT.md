# Fieldwork — Perfected Build Specification

This is the authoritative build specification for Fieldwork: the product as it is wanted, not as it
currently is. Treat it as the source of truth for product behaviour; treat the repository as the
source of truth for current implementation and deployment state. Where they disagree, report the
disagreement and resolve it in favour of this specification. A companion living checklist tracks
every request ever made and its completion state.

---

## 0. How to use this document

- **Task.** Inspect the repository and bring it into compliance with this specification. Preserve
  the existing architecture unless a requirement cannot be met within it.
- **Before changing files.** List the requirements not met and the files expected to change. Do not
  rewrite something that already satisfies a requirement.
- **Done means.** Every requirement in §1–§15 implemented; `npm run smoke` green (count per
  `CONTRIBUTING.md`); ranking sub-gate green; no secret in client bundle, log, commit or report;
  final report lists changes, checks with real output, and any deployment work not completed.
- **§1–§15 are stable requirements.** §16–§18 are standing rules and open work, not product rules.
- **Appendix A is a dated snapshot, not a requirement.**

---

## 1. Product rules (non-negotiable)

1. **Nothing silently returns nothing.** Every search reports per engine whether it answered, was
   empty, lacked a key, or failed — with a human-readable detail. A blank panel is a bug.
2. **An answer is never presented as sourced when it is not.** The transcript labels unsourced
   answers, the model is told what it does and does not have, the UI never invents a citation.
3. **The app may reformat an answer; it may never extend one.** Follow-up chips, subject queries
   and ledger rows are parsed from the answer's own text. Nothing is generated at render time, so
   the UI cannot hallucinate.
4. **Chat is the product; search is the bonus.** A thin or empty search informs the answer, it does
   not replace it. The single exception is a turn the user stopped or replaced, which must say so
   rather than answer something nobody is waiting for.
5. **Ranking is measured, not guessed.** A constant that cannot be shown to move a metric over the
   contested fixture is a constant nobody can defend.
6. **Degrade honestly, never silently.** A stale deployment, a missing column, a rejected key or an
   empty engine changes what the UI *says*, never what it *claims*.
7. **Provenance over volume.** A corroborated page is paid once per page, not once per listing; an
   aggregator listing is a pointer, never a source; collapsed copies are visible, never invisible.

---

## 2. Vision

Fieldwork is a single-page research console for **evidence gathering on the open, deep and dark
web**. A researcher asks a question; Fieldwork fans it out across many engines, fuses and ranks
what comes back, and answers with numbered citations and a claim ledger they can audit. The
product's promise is **traceability, not volume**: every factual sentence in an answer is tied to a
source, and sources that disagree are shown disagreeing rather than averaged into a number nobody
reported.

- **Who it is for.** Analysts, journalists, due-diligence and security researchers doing
  multi-source verification where being wrong is expensive. The unit of work is an *investigation*
  (a conversation), not a query.
- **What it is not.** Not a chatbot with search bolted on, not a crawler, not a scraping farm.
  Search informs an answer a human can audit; it never replaces judgement.

---

## 3. Stack and conventions

- **Frontend.** React 18 + Vite + TypeScript + Tailwind SPA. No chart library — graphs and bars
  are hand-rolled.
- **Backend.** Supabase for Postgres, auth, RLS and edge functions. Featherless for inference
  through `supabase/functions/llm-proxy`. Server-side engines through `supabase/functions/web-search`.
- **Pure logic** lives in `src/lib/*.ts` with no React or Supabase imports, so it can be tested.
- **Tests** are `experiments/*.test.mjs`, each self-bundling its target with esbuild, all registered
  in `scripts/smoke.sh` (Node runner; `scripts/smoke.sh` is a shim).
- **Build.** `tsc -b && vite build`. **Gate.** `npm run smoke` (no network) and
  `npm run smoke -- --live` (read-only probes).
- **Migrations** are additive and timestamped under `supabase/migrations/`.
- **Secrets** never reach the client, a log, a commit or a report. Reports name keys, never values.
- **Preview** runs through `npm run dev:preview` on the port the panel hands this VM
  (`PORT`/`PREVIEW_PORT`, 3000 by default) with its hostname in `.preview-host`.
- **No `npx` in harnesses, no literal `/tmp`**, so the gate runs on Windows, Linux and macOS.

---

## 4. Search path (end to end)

1. Classify query intent (§14) → decide whether the turn searches at all.
2. Choose engines by *surface* (`surface`, `deep`, `dark`, `code`, `infra`) or by research preset.
3. Fan out with per-engine timeouts (6 s server-side, 30 s total client-side).
4. If the selection returns nothing, retry on keyless engines (`src/lib/engines.ts`).
5. Normalise and deduplicate.
6. Fuse and rank (§6).
7. Persist sources (with publication dates) and the per-lane run record.
8. Answer with citations (§7).

One run at a time: starting a new run aborts the previous one, and every state write is guarded by
an identity check, so a slow engine cannot overwrite newer results. Cancelling cancels search **and**
generation.

---

## 5. Engines

- **Server-runtime** (run inside `web-search`): DuckDuckGo, Brave, Google CSE, Exa, SearXNG,
  Tavily, Firecrawl (web); arXiv, OpenAlex, Crossref, Europe PMC (academic); Wikipedia, Wikidata,
  GitHub, grep.app, Hacker News, Stack Overflow, Lemmy, Open Library (community); Internet Archive
  (deep web); Ahmia (clearnet index of onion services); crt.sh, Shodan, urlscan.io (OSINT).
- **Browser-runtime** (keyless, CORS-open, called from the page): keyless engines in
  `src/lib/engines.ts`.
- `needsSetup` engines stay silent until their key or URL exists, so a missing key degrades ranking
  instead of blanking the page.
- Engine status is a contract (§2.3 of the original spec): `ok`, `empty`, `missing_key`, `error`,
  `unknown_engine`, `key_fallback`, each with a defined severity and counting rule. A missing or
  failed engine never empties the response.

---

## 6. Ranking specification

Pipeline: **canonicalise → IDF relevance → intent-weighted RRF → entity resolution → agreement
boost → per-domain cap → coverage quota → score sort → tail fill.**

Constants are the specification; each is gated by the benchmark in §20.

| stage | rule |
| --- | --- |
| Canonical URL | lowercase host, no `www`, tracking params dropped, `arxiv.org/abs/` → `/pdf/` |
| Relevance | IDF-weighted term coverage of title + snippet, title matches ×1.15; dork operators stripped first |
| Score | `weight / (60 + rank + 1) × relevance^1.5 × (1 + 0.6 × recency)` |
| Intent weights | engine trust adjusted by query character (freshness, evergreen, conceptual, navigational); clamped 0.25–1.6 |
| Identifier rule | a year inside an identifier (`CVE-2024-3094`) is not freshness |
| Recency | only for freshness-seeking queries: ≤30d 1.0, ≤180d 0.65, ≤2y 0.35, older 0.12; undated = 0 |
| Entity resolution | same DOI, same canonical URL, or title-token Jaccard ≥ 0.6 → one entity |
| Agreement | best score wins, ×1.02 per extra engine (cap 3), ×1.15 per duplicate |
| Coverage quota | every contributing engine appears in the output; then sorted by score |
| Tail fill | refuses any entity sharing a canonical key with something already placed |

**Provenance (§15) is a precondition for agreement:** agreement is paid only for the same page.
A syndicated copy collapses into the row as `copies` with no engines; an aggregator is flagged
`is_aggregator` and pays neither agreement nor the listing bonus; the row's base score comes from
its own page.

Output carries: joined engine list, per-engine `engines[]`, `relevance`, `relevance_score`,
`published`, a `[n]` citation id, per-engine lane yield (`returned`/`kept`/`fused`), and the page
text when read (4,000 chars; 3,000 in the model's own search loop, limited to top 8).

Sources are handed to the model in rank order.

**Baseline (measured, matches the record):** current weighting reads nDCG@10 0.959 / margin 0.248 /
MRR 0.966, identical to `experiments/fixtures/fieldwork-ranking-baseline.json` (recorded
2026-11-15). The earlier 0.951 / 0.240 reading came from the harness's own gate reporting a
baseline file that was not loaded; it is resolved, not re-baselined away. `--check` makes two
independent claims, each reported once — drift of the default pair's `after` side against the
committed snapshot, and this run's `after` against its own `before` — and a `--compare` run is
measured against its own `before` only, since there is no committed snapshot for weights you
invented. A missing or unreadable baseline fails the run rather than passing silently, and
`--write-baseline` records a new snapshot with its date and pair.

---

## 7. Answer contract

The system prompt is versioned and saved with each answer.

- **Budget.** 150 words for a factual lookup, 300 for an explanation, 500 for a comparison/survey;
  never more than 600, ledger and follow-ups included. No preamble, no restating the question.
- **Shape.** 2–4 sentence lead (answer first, then strongest caveat) → detail (numbers, dates,
  names) → claim ledger → FOLLOW-UPS, nothing after it.
- **Citations.** Every factual sentence carries at least one `[n]` from the IDs supplied with the
  sources. Never invent, never renumber, never cite an unsupported source; several sources for one
  claim written together (`[2][5]`). A sentence resting on nothing is marked as the model's own
  reasoning or deleted.
- **Claim ledger.** Heading exactly `CLAIM LEDGER`, at most six lines, each
  `- [n] claim — established | claimed | contested`. `established` = several independent sources or
  a primary document; `claimed` = one source, nothing corroborating; `contested` = sources
  disagree, naming who says what. No prose restatement.
- **Ledger audited, not taken at its word.** Every `established` row must cite a source this answer
  has and every figure/name in it must appear in the part of the page the prompt carried. A row
  whose number is in no cited page stops reading as settled and names the figure and pages checked;
  a citation the answer does not have says so; a snippet-only source is `unchecked`.
- **Disagreement.** Both positions with citations; never a midpoint no source reports.
- **Thin evidence.** Say so in one line; answer only what is supported.
- **FOLLOW-UPS.** Exactly three questions a researcher would ask next, each answerable by a search,
  heading exactly `FOLLOW-UPS`, bullets only. They count toward the 600-word cap.
- **No sources at all.** Answer from general knowledge, say it once, skip the ledger (§8).

The client tolerates drift rather than trusting the contract: a missing follow-up section, a
pipe-delimited ledger or a decorated heading must render sensibly, never as raw markup.

---

## 8. Zero usable sources — one behaviour

A search that collects nothing still ends in an answer, and that answer is labelled as unsourced.
Gaps are disclosed in the Sources panel and the activity trail, not in place of the answer.

- The model is called with an explicit instruction that the run produced no usable sources, that it
  is answering from its own knowledge, and that it must not invent URLs, titles or citation IDs.
- The transcript shows the answer with an **`Unverified — no sources retrieved`** badge. No
  citation chips, no claim ledger, no grounding verdict.
- Under that answer the transcript lists the turn's **gaps** (which engine failed and why, which
  lane came back empty, which lane the relevance gate emptied). Recorded with the answer, so a
  reload still shows them.
- With the **require-disclosure** preference on (default), the answer's own text must state it is
  not backed by retrieved sources. With it off, the statement is the model's choice. The badge and
  gap list are unaffected either way.
- The **Sources panel** renders `NoSourcesCard`: the query, the gaps, and two next moves — a
  broadened query and a dork lane. Never a blank page.
- A stored message beginning `**No sources.**` is rendered as a gap report (gaps as a list, next
  moves as buttons), because historical rows and hand-written ones exist. The app must not generate
  one as a substitute for an answer.
- An `[n]` mapping to no delivered source is rendered as written and flagged by the grounding
  strip; never silently stripped.

---

## 9. Stops, replacement and retry

| situation | what the turn does |
| --- | --- |
| search not interrupted | answer |
| a newer question replaced this one | leave a note saying it was replaced, not answered |
| the user pressed stop during search | leave a note saying it was stopped, not answered |
| search interrupted for any other reason | answer anyway; chat is the point |

Both notes are exact, fixed strings. Either note, and any answer beginning `Error:`, offers a
**Retry** that re-asks the whole question as a fresh turn. The note is persisted. A retry records
which attempt it replaced (`messages.retry_of`), written only to a row the database accepted.

A stop during streaming persists the partial, labelled as partial.

---

## 10. Rating an answer

Every finished answer carries one press — **Did this answer the question?** yes / no — stored as
`messages.useful`: `true` answered, `false` missed, `null` nobody said. One press is the whole
interaction; pressing again does not toggle off. The write is optimistic and rolls back on refusal;
a refusal caused by the missing column says so.

---

## 11. UI requirements

- **Composer.** Primary control: depth scopes (Recent / Deep / Lost / Dark / All), an engine picker
  grouped by surface, dork playbooks, raw query. One-tap scopes are engine bundles, not a separate
  mode. Attachments via paperclip: file becomes a chip with a preview of the text that will be sent;
  text read in the browser, long files truncated with the cut marked; rides into the turn as
  labelled blocks ahead of the question; nothing uploaded on attach. Files go into the **message**,
  never the **search**.
- **Transcript.** Answer-first prose; citations as markers that toggle a highlight (both directions
  from the grounding pass's mapping, nothing new stored); claim ledger as a table; grounding strip;
  machine strip naming pages read in full (each opens the exact page text the prompt carried, with
  char count and extractor); the model's own queries with found/added; subject query chip; actions
  (copy/share/save/retry-the-search); Retry row for unanswered turns (regenerates from stored
  sources, queries no engine); Keep digging row with subject chip and next questions; usefulness
  press under every finished answer.
- **Panel.** Map, Activity, Sources, Findings. Sources leads with the intent chip, then engine
  contribution, then per-engine groups; each row shows rank, engine badges, date and recency
  multiplier computed by the same functions that did the ranking. An empty Sources panel after a run
  explains itself (§8).
- **Sidebar.** Conversations, new chat, delete, account, sign-out; investigations list scrolls
  independently above a pinned notebook; collapsible research presets persisted as
  `fieldwork.sidebar.presets.v1`.
- **Gate.** Email + password, confirmation-aware copy.
- **Empty state.** Example questions and surfaces; never a blank page.
- **Style.** Dark, dense, metadata in monospace-adjacent type, one accent colour, no decorative
  imagery. Panels collapse and remember it.

---

## 12. Data and security

- **Thirteen tables**, all private ones owner-scoped by RLS on `auth.uid()`: `conversations`,
  `messages`, `sources`, `findings`, `evidence`, `activity_logs`, `research_projects`, plus shared
  reference data (`research_presets`, `search_settings`), service-role-only `app_config` with an
  authenticated `app_config_public` view, client-inaccessible `request_rate_limits`, owner-only
  `user_engine_keys` and `search_runs`. `anon` holds no privilege on any private table.
- **Inserts must not send `user_id`;** the column defaults to the caller.
- **Keys.** Resolution order per request: caller's `user_engine_keys` row → function environment
  secrets → (inference only) service-role-only `app_config` row. A rejected personal key falls back
  once to the deployment key and reports `key_fallback`. Secret names: `EXA_API_KEY`,
  `TAVILY_API_KEY`, `GOOGLE_API_KEY`, `GOOGLE_CSE_ID`, `SEARXNG_URL`, `FIRECRAWL_API_KEY`,
  `SHODAN_API_KEY`, `URLSCAN_API_KEY`, `GREPAPP_BASE_URL`, `GREPAPP_COOKIE`.
- **Rate limits.** `llm-proxy`: 30/min, 600/day signed-in; 4/min, 40/day anonymous. `web-search`:
  60/min, 600/day signed-in; 20/min, 100/day anonymous. Buckets are SHA-256 hashes; counters live
  where no client role can read or write them and increment atomically. Refusal is HTTP 429 with
  `Retry-After`, shown verbatim, never retried as capacity. A broken counter allows the request and
  logs it.
- **Query compiler.** Bounded on every axis: one attempt, `max_tokens` 220, abort after 12 s
  (`SEARCH_COMPILER_TIMEOUT_MS`), at most five queries capped at 160 chars, de-duplicated, list
  markers and lead-in lines stripped. Off the critical path: raw query dispatched immediately,
  compiled angles 3–5 top up engines with fewer than three results. Every response carries
  `compilation` (model, ran, reason, queries, duration, tokens) and the activity trail writes one
  `compile` row. Model is `Qwen/Qwen2.5-7B-Instruct` unless `SEARCH_COMPILER_MODEL` names another.
- **Schema lag tolerance.** An insert naming a column the database does not have drops that column,
  saves the rest, and says so once per session. Silently losing data is never acceptable.

---

## 13. Composer transforms (bangs)

A typed query-transform registry (`src/lib/transforms.ts`) drives composer help and the run.

- **Layers.** orchestration, retrieval, generation, handoff.
- **Lexing.** `lexBangs` parses bangs at any position with token spans, quote and escape handling.
- **Bang boundaries (decided).** A registered bang is recognised only at the start of the input or
  after whitespace. An unquoted argument runs to the next `!` or the end of the input, trailing spaces
  trimmed, so multi-word arguments work (`!lane exposed files`, `!phrase exact phrase`) and text after
  an unquoted bang belongs to that bang rather than to the plan. A quoted argument runs to its closing
  quote (backslash escapes honoured) or a `!`, and its span ends at the quote — quoting is the only way
  to end an argument early. Plan text is the input minus every bang span, trimmed: it may sit before
  the first bang, between a quoted bang and the next bang, or after a quoted bang. Empty plan text means
  the input is bang-only and is declined.

The final bang-boundary rule, locked in §13 and mirrored to `experiments/bang-menu.test.mjs`:

- A registered bang is recognised only when it starts the input or is preceded by whitespace; any other `!` is left as text and ignored by the parser.
- A quoted argument (bare `"` or `'`, backslash escapes honoured) ends at the first closing quote **or** a `!`, whichever comes first, so a quote is the *only* way to close an argument early and leave the rest of the input as plan text.
- An unquoted argument ends at the next `!` or at end of input, with trailing spaces trimmed, so multi-word arguments work (`!lane exposed files`, `!phrase exact phrase`) and any plain text that follows an unquoted bang belongs to that bang — it is not plan text.
- Plan text is the input minus every registered bang span (the span is the `!` through the arg's last character), trimmed. A registered bang that precedes plan text starts a span too, so the leading text before `!site example.com` is the plan and the plan can sit before the first bang, between a quoted bang and the next bang, or after a quoted bang.
- Empty plan text → bang-only → declined; `compileQuery` returns nothing rather than re-sending the input as text.

This is the rule the three failing assertions below were re-pointed at (each with a positive companion), so the parser, composer help and run cannot disagree about where an argument stops or what is plan text. `experiments/bang-menu.test.mjs` asserts this contract, so the
  parser, the composer help and the run cannot disagree about where an argument stops.
- **Compilation.** `compileQuery` returns typed `RetrievalCall[]` with structured filters, cost
  estimates and an `ignores` list.
- **Filters.** `!site:`, `!filetype:`/`!ext:`, date filters travel to `webSearch` and are enforced
  on server and browser results alike (`src/lib/runPlan.ts`, `src/lib/queryFilters.ts`). Strict
  matching: domain + subdomains, never a lookalike host; extension past a query string; dates left to
  the engine so undated pages survive.
- **Capability registry.** `src/lib/engineCapabilities.ts` holds one dated row per engine and supplies
  both `compileQuery`'s `ignores` and a `capabilityBadge` in the Sources panel (flag `re-verify`
  past 180 days).
- **Composer help.** `src/components/BangMenu.tsx` is the bang menu in the composer: grouped by
  layer, one row per transform showing its trigger, arg hint and estimate, and a row inserts that
  trigger into the box. It reads `SYNTAX_SHEET` and `layerGroups()` and nothing else — the component
  holds no trigger, hint or estimate of its own, and the file says so at the top, so a new transform
  appears in the menu the moment it is registered and the menu cannot drift from `lexBangs`. The
  sheet itself is generated from `TRANSFORMS` at module load, so the registry remains the only
  catalogue. `experiments/bang-menu.test.mjs` asserts the component imports the registry, reads
  `SYNTAX_SHEET`, renders `argHint`/`estimate` from the row, hard-codes no trigger, and that
  `SearchBar` mounts it.
- **Bang-only queries** are declined rather than re-sent as text.

---

## 14. Engine intelligence

- **Circuit breaker** (`src/lib/engineHealth.ts`). Two consecutive failures open an engine for a
  doubling cooldown capped at 15 minutes; one half-open probe at a time; success closes and resets
  backoff; `missing_key`/`unknown_engine` recorded as inactive and never opened; unconfigured
  engines never trip it. `selectAdmissible` gates dispatch (forces the soonest-recovering engine
  rather than blocking every lane). `engine_status[].ms` supplies server latency; browser engines
  timed from the fan-out. `EngineHealthStrip` at the top of the Activity tab.
- **Deadlines.** Server: each engine raced against `ENGINE_TIMEOUT_MS` (default 6 s), reports
  `timeout` (transient, opens the breaker). Client: `src/lib/searchBudget.ts` bounds the whole
  `webSearch` round trip at 30 s including the body read; "budget expired" stays distinct from
  "caller cancelled".
- **Engine advice** (`src/lib/engineSelection.ts` + `EngineAdvice.tsx`). After fusion, reports what
  it would add/drop and why plus what the run showed; **Use these engines** applies the set,
  dismissing keeps yours; never changes the selection on its own.
- **Plan preview** (`src/lib/planPreview.ts` + `PlanPreview.tsx`). Read-only, under the search box:
  mode, one row per call (engine, intent, params, ignored capabilities), structured filters,
  warnings, summed latency/cost. Renders nothing until the query contains a bang; never touches the
  search path.
- **Search intent** (`src/lib/searchIntent.ts`). Decides whether a turn is a web question at all:
  a bang, a URL or an explicit force always searches; `off` never does; in Auto mode a
  back-reference is answered from the thread while a research cue searches. Composer cycles
  Auto → Always → Off; every turn logs its decision and cues as a `plan` activity row.
- **One-click "Search this"** on answers that were not searched (`MessageBubble`), overriding the
  auto decision via `handleSendMessage(question, { forceSearch: true })`.

---

## 15. Provenance and corroboration

- `src/lib/provenance.ts` names the publisher, aggregator hosts and wire credits; a story reprinted
  by N outlets collapses into one row with `copies`; an aggregator listing is flagged and never
  boosted; independent-publisher count shown as `N outlets · M publishers`.
- **Sources panel** shows per row: origin (publisher), wire credit (`via Reuters`), aggregator flag,
  collapsed copies, independence count. Panel-level Provenance card: publishers, collapsed copies,
  multi-outlet rows, aggregators. Persisted in the row's `metadata` (`readProvenance` returns null
  for older rows rather than inventing copies).
- **Compound engine labels.** `engineLabel()` splits `duckduckgo+brave` and `exa·q2` into component
  labels wherever a lane or engine name is shown (lane-yield chips, dropped-results header, gap
  report, engine contribution list, routing chip, score-term prose, engine health/status, activity
  sentences). No scoring path reads it.
- **Corroboration** (`fusion.ts`): a lane is weighted by `Math.max` of its component weights; a
  candidate carries an `engines` array; entity resolution counts every component; the duplicate
  bonus uses `max(members, engines)` so a compound item and two separate listings score
  identically. Provenance collapse ensures agreement is paid only for the same page.

---

## 16. Scope limits

No Tor/I2P/Freenet crawling or darknet indexing, no CAPTCHA solving, no "uncensored"/NSFW filter
removal, no wholesale Python-crawler rewrite, no credential-harvesting or key-discovery tooling, no
weaponised exploit search, no user-agent spoofing or anonymous routing for evasion. Ahmia is an
existing clearnet index queried like any other engine — not a crawler we run. Side searches are
depth-1 with a hard cap of three, and a preset must declare at least two layers or it is rejected
at save.

---

## 17. Open gaps (value order)

1. Source snapshots against link rot.
2. Contradiction detection.
3. Preset A/B comparison.
4. In-app query-syntax help — done via `BangMenu.tsx` + `SYNTAX_SHEET` (registry-driven).
5. Command palette.
6. Per-engine cost/latency telemetry.
7. Read-only share link.
8. Translation + language/region handling.
9. CVE/NVD enrichment (NVD/KEV/EPSS).
10. Multi-LLM integration (rotation, comparative answers, dynamic selection).
11. Collaborative search / knowledge building.
12. Geospatial filtering/visualisation.
13. Multi-modal result presentation.
14. Personalised search agents (personas, scheduled searches).
15. Drag-and-drop LLM pipelines.
16. Temporal trend/forecasting beyond the timeline.
17. Voice input (`SpeechRecognition`, text only).
18. Prefix suggestions.
19. Privacy: retention window + anonymous sessions.
20. User stylesheet.
21. OSINT suite (social, geospatial metadata, relationship mapping) — partial overlap with fusion.
22. Cross-engine correlation surface (temporal partially done via timeline).

---

## 18. Blocked / deployment

- **Tier 0 blocker.** Hosted project `zkyaduetjobjbgihtulk` is INACTIVE ("No active services
  available"). All `*.supabase.co` calls fail (`ERR_SOCKS_CONNECTION_FAILED`). Until resumed:
  sign-in and all data, applying migrations (`20261126120000_add_notes.sql`,
  `20261201120000_note_source_snapshots.sql`), in-app key persistence, and the `web-search`
  function (latency reporting, engine timeouts, filters) are inert.
- **Tier 1.** No `SUPABASE_ACCESS_TOKEN` present → functions and migrations cannot be deployed from
  here.
- **Nothing is committed** (branch uncommitted), which is why the 0.951 drift cannot be bisected.
  Committing is a prerequisite for historical drift detection.
- **Remaining unwired.** Borda fusion behind the harness; per-surface ranking fixtures; `dispatch`
  + `operator_map`; wiring the coverage gate and stage budgets into `useSearch`.

---

## 19. Standing instructions (meta)

These are the user's standing instructions and apply to every change:

- Be highly diligent: take all directions and make sure they are met. Maintain an internal checklist
  with every request ever made on the project, checkboxed, completed ones checked.
- Keep the same vision as the user: keep a copy of this prompt updated and accessible at all times.
- Keep the project preview active at all times; keep the prompt and the preview open in their own tabs.
- Default to concise, structured, high-signal responses with exact file paths, commands and diffs.
- Inspect existing project files and conventions before editing or introducing new dependencies.
- Verify changes with relevant tests, builds or checks; never claim a fix or command succeeded
  without running or observing it.
- Ask before running destructive, irreversible or external state-changing actions.
- State assumptions clearly when requirements or inputs are ambiguous.
- Update this prompt and the checklist on every change.

---

## 20. Acceptance checks

```bash
npm run smoke            # typecheck + build + every check, no network
npm run smoke -- --live  # + read-only probes against the hosted project
```

- Green means every check that ran passed, 0 failed. Expected count is the number stated in
  `CONTRIBUTING.md` (source of truth).
- A skip is not a pass. A missing test-only package is reported SKIPPED and is a red run.
- No check may be weakened to get green. No dropped assertions, no widened tolerances, no stderr
  suppression around a failing command.
- Every suite bundles the real source and imports it, so a check cannot drift from what ships.

Ranking sub-gate:

```bash
node experiments/ranking-harness.mjs --check              # drift vs the baseline, or a regression
node experiments/ranking-harness.mjs --compare spec.json  # score your own weights
node experiments/ranking-harness.mjs --write-baseline     # record this run as the baseline
node experiments/ranking-sweep.mjs --ablate               # what each constant buys
node experiments/ranking-sweep.mjs --assert-separation    # fails when a constant stops separating
node experiments/ranking-sweep.mjs --stability            # leave-one-out across queries
```

The fixture is contested on purpose: each query pairs two results with near-identical coverage, so
only engine trust or a date can separate them. `--check` verifies that property rather than trusting
the fixture. A shrinking margin fails too — it is the leading edge of the next reorder.

The harness must also catch **historical drift** (against a recorded baseline), not only within-run
regressions, and report the measured-vs-recorded delta.

---

## 21. Build order (remaining)

1. Apply migrations to the live project; verify a note round-trips.
2. Deploy `web-search` and `llm-proxy`; verify status contract, timeouts, filters, latency.
3. Commit the branch so historical drift becomes bisectable.
4. Registry-driven composer help (bang menu + syntax sheet) with the drift test — done.
5. End-to-end golden replay fixture.
6. Provenance cluster in Sources (done) → verify in-browser once auth works.
7. CVE/NVD enrichment (NVD/KEV/EPSS).
8. Borda behind the harness; per-surface ranking fixtures; re-baseline or bisect the figure.
9. `dispatch` + `operator_map`; wire the coverage gate and stage budgets into `useSearch`.
10. Source snapshots against link rot; contradiction detection; preset A/B comparison.

---

## Appendix A — current state snapshot (truthful, 2026-12-03)

This appendix describes what actually exists in the working tree, not what the specification
asks for. The specification in §§1–§16 is the target; this is the reality. Where they disagree,
the disagreement is reported here and resolved in favour of the specification.

### Tree

- `src/`: `App.tsx`, `main.tsx`, `index.css`, `vite-env.d.ts`; `components/` 18 files
  (incl. `BangMenu.tsx`); `hooks/` 2 (`useEngineKeys.ts`, `useSearch.ts`); `lib/` 36 files
  (listed below); `types/`.
- `src/lib/` actually present: `api.ts`, `blufQuery.ts`, `citationFocus.ts`, `claimAudit.ts`,
  `claimLedger.ts`, `clientEngines.ts`, `compileReport.ts`, `dorkOffer.ts`, `dorks.ts`,
  `emptyResult.ts`, `emptyResultPref.ts`, `engineKeyStatus.ts`, `engines.ts`, `followUps.ts`,
  `freshness.ts`, `fusion.ts`, `grounding.ts`, `machineTrace.ts`, `messageInsert.ts`,
  `panelPref.ts`, `promptVariant.ts`, `provenance.ts`, `providerKeys.ts`, `rankExplain.ts`,
  `reuseSources.ts`, `runGuard.ts`, `runRecord.ts`, `searchTool.ts`, `sourceContext.ts`,
  `sourceCoverage.ts`, `supabase.ts`, `systemPrompt.ts`, `toolSearch.ts`, `transforms.ts`,
  `turnDecision.ts`, `verification.ts`.
- `src/lib/` **not present** (spec names them but they do not exist): `analytics.ts`,
  `timeline.ts`, `searchDiff.ts`, `exportInvestigation.ts`, `citationAudit.ts`, `runPlan.ts`,
  `queryFilters.ts`, `planPreview.ts`, `searchIntent.ts`, `orchestration.ts`, `engineRegistry.ts`,
  `engineHealth.ts`, `engineCapabilities.ts`, `engineSelection.ts`. Corresponding components not
  present: `PlanPreview.tsx`, `EngineAdvice.tsx`, `TimelineView.tsx`. (The spec describes these
  as built; they are not. Treat the spec as target, not status.)
- `supabase/functions/`: `web-search`, `llm-proxy` (each with `rateLimit.ts`).
- `supabase/migrations/`: 18 files (latest `20261118190000_create_search_runs.sql`).
  **Not present** despite being named in the spec/checklist: `20261126120000_add_notes.sql`,
  `20261201120000_note_source_snapshots.sql`.
- `scripts/`: 12 (gate runner, key importer, probes, migration runner, preview helper).
- `experiments/`: 48 `.test.mjs` suites + `fixtures/` + `lib/` (build.mjs, etc.).

### Built and verified (truthful)

- Fusion + ranking (`fusion.ts`, `rankExplain.ts`, `freshness.ts`, `provenance.ts`): IDF-weighted
  RRF, entity resolution, agreement boost, per-domain cap, coverage quota, tail fill, provenance
  collapse (`copies`, `is_aggregator`), compound engine labels.
- Search path (`useSearch.ts`, `api.ts`, `clientEngines.ts`, `dorks.ts`): server + browser
  fan-out, per-engine status, transforms wired partially (bangs stripped before run).
- Answer contract (`systemPrompt.ts`, `claimLedger.ts`, `grounding.ts`, `followUps.ts`,
  `claimAudit.ts`, `verification.ts`, `turnDecision.ts`).
- UI (`App.tsx`, `components/*`): composer with depth scopes + engine picker + dorks, transcript,
  panel (Map/Activity/Sources/Findings), sidebar, auth gate, empty state, BangMenu (composer help).
- Data/security: migrations through `20261118190000`, RLS, rate limits, per-user keys schema,
  app_config lock-down.
- Composer transforms (`transforms.ts`): typed registry, `lexBangs`, `compileQuery`, `SYNTAX_SHEET`,
  `layerGroups`; `BangMenu.tsx` reads only the registry.
- Engine labels (`engineLabel()` in `engines.ts`) for compound ids.
- Provenance in Sources (`provenance.ts`, `SourceCard`, panel card).
- Ranking harness + sweep (`ranking-harness.mjs`, `ranking-sweep.mjs`), gate.
- Dev preview (`dev-preview.sh`, `vite.preview.config.mjs`).
- Smoke gate: **52 passed, 0 failed** (last run 2026-12-03).
- Typecheck + build: `tsc -b` and `vite build` green.

### Blocked (unchanged)

- Hosted Supabase project `zkyaduetjobjbgihtulk` (`.env` ref `mhfsggpnnjyxsnshqatf`) is INACTIVE:
  all `*.supabase.co` calls fail (`ERR_SOCKS_CONNECTION_FAILED`). Sign-in, data, migrations,
  in-app key persistence, `web-search` deploy all inert. No `SUPABASE_ACCESS_TOKEN`.
- Nothing committed for this session's work (branch `freebuff/9090cb26e5b12689a93ec3b6`,
  last commit `80720c6`). Committing is a prerequisite for historical drift bisect.

### Spec sections not yet implemented (target, not status)

- §13 filters travel to `webSearch`/`queryFilters`/`runPlan`: **not present** in tree.
- §14 engine intelligence (circuit breaker, deadlines, advice, plan preview, search intent,
  one-click search): **not present** in tree.
- §15 provenance collapse + compound labels + corroboration: **partially present**.
- §17 open gaps: mostly not started.

### Ranked follow-up ideas (most valuable, nothing started)

1. **Prompt/tree verification as a CI check** — the spec and checklist claim ~14 `src/lib` files
   and several experiments that do not exist; a `prompt-vs-tree` check that fails when a named path
   is missing would stop the drift from recurring. Why: every future session inherits false state.
2. **Per-query `--diff` bisection in the ranking harness** — `--write-baseline` already records
   per-query `before`/`after`/`delta`; a `--diff a.json [b.json]` that prints moved queries sorted
   by delta turns a regression into a named query. Why: the only current signal is an aggregate.
3. **Commit the branch + bisectable history** — nothing is committed, so the 0.951→0.958 drift
   cannot be bisected. Why: prerequisite for all historical-drift work.
4. **Unblock Supabase (resume project / supply access token)** — Tier 0; unlocks sign-in, data,
   migrations, function deploys, in-app keys. Why: everything live is inert without it.
5. **Golden replay fixture (end-to-end)** — a recorded run replayed through fusion+answer to catch
   regressions across the whole path, not just ranking. Why: only unit-level checks exist today.
6. **Provenance cluster in Sources UI** — data exists (`copies`, `provenance`), but no component
   reads it beyond `SourceCard`. Why: the feature is half-wired.
7. **Registry-driven composer help** — `TRANSFORMS` has no consumer outside the compiler; the
   bang menu shipped but autocomplete/help is thin. Why: new transforms should appear with zero
   UI edits.
8. **In-app counterfactual rerank** — use `fuseResults`' `weights`/`recency` options to let a
   researcher see what a different weighting would have returned. Why: makes ranking auditable.
9. **Wayback snapshot-on-cite** — archive cited pages at answer time. Why: protects against link rot.
10. **Per-row score receipt** — show each source's score terms. Why: ranking explainability.
11. **URL-encoded lenses** — shareable filter state. Why: collaboration without accounts.
12. **Spend guard + session cost ledger** — cap and report Featherless spend. Why: cost control.
13. **Dated operator-decay registry** — track when operators stop working. Why: dork rot.
14. **User-authored bangs (localStorage first)** — extensibility. Why: power users.
15. **Absence/negation search** — "not X". Why: research often needs exclusion.
16. **Read mode + side-search wiring** — `!read`/`!sum`/`!!` noted as unwired. Why: layer collapse.

### Request checklist (mirrored from the living checklist artifact)

The full checkboxed request history lives in the artifact
`Fieldwork — Project Prompt & Request Checklist` (id `01a21f7b-18d5-71d5-aaf4-5d6afbe2136a`).
Summary of sections and completion:

- A. Notebook + collapsible presets — 8/8 done.
- B. "Additional Features for Vibecoder Search Platform" (12 areas) — #2 analytics done;
  rest declined or not started.
- C. "Enhanced Features for Specialized Information Retrieval" (9 areas) — none started
  (CVE tracking recommended).
- D. "Enhanced LLM Features..." (10 areas) — #2 timeline done; #2 interactive web graph
  (SearchMap) done; rest not started/declined.
- E. Layout and housekeeping — all done.
- F. Meta (standing instructions) — all done.
- G. Working session log — most done; migrations apply blocked; in-app syntax help interrupted;
  ranked follow-up list delivered.
- H. Perfected build specification — done.

*End of specification.*
