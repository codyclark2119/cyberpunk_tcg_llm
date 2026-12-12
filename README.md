# Cyberpunk TCG Online

A monorepo for a Cyberpunk TCG platform and its AI harness:

- **Deterministic TypeScript engine** (`packages/engine`): the sole authority for rules, legality, hidden state, RNG and legal-action enumeration. It plays the fixed Arasaka-vs-Merc Demo format end to end, and all 192 games of its deterministic match matrix reach supported terminals. Further cards enter only through reviewed, immutable revisions (API admission batches V1–V6).
- **Web platform** (`apps/web`, `packages/graphql`, `packages/persistence`): Next.js and Apollo over versioned Mongo content (or the fixture repositories). The web catalog still serves the four development fixture cards; engine-admitted revisions are exercised by tests and replays, not yet published to it.
- **Python AI harness** (`games/`, `harness/`, `data/`): rules Q&A over the official rules and card corpus, with retrieval, a rubric-based judge and LoRA fine-tuning on Apple Silicon via MLX. For gameplay it receives public observations and engine-enumerated legal actions, and returns only an `actionId`. A local policy layer (`games/cyberpunk/policy_bot.py`) validates each decision and picks an offered action with a deterministic baseline or optional [local MLX inference](docs/local-mlx-bot.md). Everything runs locally; the external simulator bridge was [retired](docs/simulator-bot-retirement.md), and reviving it is [an option under exploration](docs/simulator-bot-option-2026-12-04.md) since 2026-12-04.

Gameplay runs locally in Python, not in the web app: the [local play UI](docs/local-play-ui.md) (`scripts/play_local.py`) lets you play the engine against a local bot. The web app has no gameplay, authentication, matchmaking or WebSockets. Working rules for both halves are in [CLAUDE.md](CLAUDE.md); the documentation index is [docs/README.md](docs/README.md).

## Workspace and dependencies

```text
apps/web/                      Next.js App Router, React, Apollo Client, composition root
packages/domain/src/           canonical schemas/types, IDs, deck validator, repository contracts, hashing
packages/engine/src/           deterministic headless engine API
packages/graphql/src/          SDL, operations, generated types, thin Apollo resolvers, pagination
packages/persistence/src/      fixture and Mongo adapters and environment validation
packages/training-harness/src/  training position schemas, candidate evaluation, JSONL import/export
scripts/                       Node tools (setup, validation, replay writers, reviews) and Python CLIs
tests/                         pure tests, dependency checks and committed replay fixtures
tests/integration/             isolated Mongo integration tests
games/cyberpunk/               Python game layer: markup, cards, errata, chunking, prompts, engine adapter
harness/core/                  game-agnostic Python harness: JSONL I/O, retrieval, judge, SFT, calibration
data/                          dated source snapshot: raw API captures, processed corpus, engine candidates
eval/ models/                  evaluation sets, runs and reports; local model weights (gitignored)
docs/                          milestone reports and admission records, indexed in docs/README.md
```

Dependency direction:

- Web composes GraphQL with persistence adapters. UI imports only generated client documents, not server services.
- GraphQL depends on domain contracts. Adapters are injected through `GraphContext`; GraphQL does not import database drivers.
- Persistence implements domain repository contracts and maps database envelopes to canonical models.
- Engine depends only on domain and Zod. Domain depends only on Zod and Node's deterministic SHA-256 primitive. Neither imports React, Next, Apollo, GraphQL, database drivers, networking, or WebSockets.
- Training harness depends on domain and engine. It has no database or model-provider integration.
- The Python harness reaches the engine only through the JSONL worker (`scripts/engine-worker.ts`, wrapped by `games/cyberpunk/engine_adapter.py`). Besides `createGame` and the state ops, the worker's `composeScenario` builds one exact MAIN-step position from a public description ([docs/engine-scenario-2026-11-21.md](docs/engine-scenario-2026-11-21.md)). Nothing under `harness/` imports from `games/`.
- The policy layer (`games/cyberpunk/policy_bot.py`, `policy_prompt.py`, `policy_mlx.py`) only chooses among offered action IDs; it implements no rules and invents no actions.

`npm test` checks package manifests and source imports to enforce these boundaries. Shared packages export TypeScript source and are transpiled by Next/tsx. They are private workspaces, not published libraries. The current headless runtime is Node.js; browser-only/WASM packaging would need a hashing adapter.

## Local development

Run all commands from the repository root. Existing root `.env`, `.env.local`, and environment precedence are preserved by `scripts/web.mjs`; do not move secrets into `apps/web`.

```bash
npm ci
cp .env.example .env.local
npm run dev
```

Use the Node version pinned in `.nvmrc` (`nvm use`); the manual validation workflow runs the same version. The lockfile pins resolved dependencies.

### Fixture-only mode

Set `MONGODB_URI=` in root `.env.local`. The empty value overrides a URI in `.env`; exported shell variables take precedence. Restart Next after changing modes. Card search and deck validation use the four fixture cards and default ruleset without either database.

### Mongo mode

Set the following in root `.env.local` (development credentials only):

```env
MONGODB_URI=mongodb://localhost:27017
MONGODB_DATABASE=cyberpunk_tcg_content
GRAPHQL_INTERNAL_URL=http://localhost:3000/api/graphql
```

```bash
npm run infra:up
npm run mongo:indexes
npm run mongo:seed
npm run dev
```

`mongo:seed` explicitly publishes the four fixtures and default ruleset. Repeating it reports `REPLAY`; conflicting content under an existing revision/version fails. No seed runs implicitly at startup. Index creation alone does not populate cards.

Configured but unavailable Mongo produces an actionable error, never a silent fixture fallback. Missing ruleset content and missing text indexes also produce visible setup errors. Mongo search uses its text index; fixture search uses case-insensitive substring matching, preserving starter behavior.

Compose remains infrastructure-only: MongoDB 7, a loopback port, a named volume and a healthcheck. `npm run infra:down` preserves volumes. If ports are occupied, use `MONGO_PORT=27018 npm run infra:up` and change the connection URL accordingly. Compose reads `.env`, not `.env.local`; shell overrides work for both.

Setup scripts use the app's root environment; integration tests use explicit `TEST_*` URLs instead.

## Canonical domain and runtime boundaries

Schemas are the source of canonical domain types. Card IDs, revisions, ruleset IDs/versions, player/match/deck/command IDs and version/sequence counters have distinct Zod brands. Entity IDs are UUIDs; content IDs are bounded ASCII identifiers. Counters keep the integer ranges of the retired PostgreSQL schema.

Environment configuration, imported fixture content, Mongo envelopes, GraphQL inputs, and external JSONL positions are parsed at their boundaries. Trusted domain functions do not repeatedly parse data. Expected legality/stale-state failures use discriminated `Result` values; corrupt storage and infrastructure faults throw.

Deck legality takes an explicit ruleset. The default `beta@0.3.0` keeps the starter's 3 unique Legends, 40–50 main cards, 3-copy limit, and existing RAM validation. Repeated entries are aggregated before checking copy limits.

`canonicalSerialize` sorts object keys recursively, preserves array order, and rejects lossy/non-JSON values, cycles, accessors and nonfinite numbers. SHA-256 helpers cover card snapshots, rulesets, states and command requests. Content identity excludes storage timestamps. This is a documented project JSON canonicalization contract, not a claim of complete RFC 8785 conformance.

## Mongo ownership and immutable history

- `cards`: one current/searchable projection per stable `_id`; contains indexed search fields, current revision, content hash, and mapped snapshot.
- `card_revisions`: immutable snapshots, unique `(cardId, revision)`, schema version and SHA-256 content hash.
- `ruleset_revisions`: immutable snapshots, unique `(rulesetId, version)`, schema version and content hash. Rulesets are selected by exact version; no implicit “latest” pointer is needed yet.

Publishing uses insert-only history. A duplicate identity with identical content returns `REPLAY`; different content returns `CONFLICT`. The atomic current-projection update cannot replace a newer revision with an older one. Replaying publication repairs missing/outdated projections from the newest stored revision. Readers validate envelope identity and content hash.

Standalone Mongo works: no replica set or multi-document transaction is required. History and projection are intentionally eventually consistent during an interrupted publish. Repair is explicit through replay, not a background worker. Database credentials must eventually restrict direct mutation of revision collections; application immutability is enforced by adapter contracts, not a Mongo administrator-proof policy.

Legacy card envelopes are not silently converted into invented historical snapshots. This local database was empty before explicitly seeding fixtures. Other installations with legacy card documents need a deliberate importer/migration before using these adapters.

## Retired PostgreSQL layer

The PostgreSQL adapters (owned decks, matches and the command ledger), their SQL migrations, `npm run db:migrate` and the Compose service were removed on 2026-11-11. No runtime path used them: the web app and GraphQL read only Mongo or fixture content, and engine state lives in replays and match records. The orphaned domain contracts (`DeckRepository`, `MatchRepository`, `CommandRepository` and their deck and command-request schemas) and the `pg` and `@types/pg` dependencies were removed on 2026-11-12 in an engine-identity bump, since the lockfile is part of the engine identity. Milestone reports dated before then describe the layer as it was.

## Engine and training contracts

The normalized schema-2 engine consumes a pinned `ContentBundle`, validates object/zone references, and returns frozen states. Semantic actions are separate from command metadata; models select engine-generated action IDs. Training positions and individual attempts are separate records. The offline JSONL worker and small Python adapter share this same engine.

The [documentation index](docs/README.md) lists the milestone reports behind each engine capability, the Demo format and match matrix, and every card admission batch.

```bash
npm run --silent training:demo
npm run contracts:export
npm run --silent engine:worker < requests.jsonl
```

The demo emits three synthetic gameplay decision positions (Gig choice, main, payment), not full official gameplay or gold training data.

Python reads and writes both record types through `harness/core/training_records.py`, which validates every record against the exported `packages/wire/schemas/trainingPosition.v1.json` and `trainingAttempt.v1.json` and fails closed on unknown fields or versions. It also holds the hook a local match runner uses to log one attempt per decision (`build_position`, `TrainingLog.log_attempt`). Hashes stay engine-checked: `scripts/check-training-records.ts` runs Python-written files through `importPositions` and `validateTrainingPosition`, and `scripts/test_training_records.py` round-trips records between the two languages. See [docs/training-record-migration.md](docs/training-record-migration.md) for the gold-store plan.

## GraphQL and code generation

Apollo remains at `/api/graphql` with explicit App Router GET/POST wrappers. `codegen.ts` derives resolver signatures and typed client documents from SDL and operations; domain `Card` is mapped into generated resolver types. UI query/result interfaces are no longer handwritten duplicates. Generated files are checked in and regenerated by typecheck/build. Generated output is lint-ignored; authored source remains linted.

Card lists now use a connection:

```graphql
query Cards($after: String) {
  cards(first: 20, after: $after, filter: { search: "red" }) {
    edges { cursor node { id revision name } }
    pageInfo { endCursor hasNextPage }
  }
}
```

Cursors are opaque base64url envelopes containing format version, stable card ID and normalized filter hash. Pagination uses `_id` keysets, not array offsets, requests at most 100 cards, and rejects malformed or mismatched-filter cursors. The UI supports loading subsequent pages. Current-catalog changes between pages do not constitute a frozen historical snapshot. The connection shape intentionally changes the old list API; external callers must migrate.

Code generation uses the official [resolver mapper configuration](https://the-guild.dev/graphql/codegen/plugins/typescript/typescript-resolvers) and [typed document generation](https://github.com/dotansimha/graphql-typed-document-node).

## Quality gates

Validation is local-first; GitHub runs nothing automatically. One script runs every gate below and checks each suite's exact pass line or TAP summary:

```bash
scripts/run_tests.sh --quick   # static checks, unit suite and Python suites; no Docker
scripts/run_tests.sh           # full tier: adds build, diff check, deck rules and integration (starts Docker unless --no-infra)
npm run hooks:install          # opt-in pre-push hook running --quick (SKIP_LOCAL_VALIDATION=1 bypasses)
npm run validate:ui            # loopback console with Quick, Full, Full-no-Docker and Single-step runs
```

The individual commands:

```bash
npm run typecheck
npm run lint
npm run validate:cards
npm test
npm run build
TEST_MONGODB_URI=mongodb://127.0.0.1:27017 npm run test:integration
node scripts/smoke-web.mjs fixture
node scripts/smoke-web.mjs mongo
node scripts/smoke-web.mjs unavailable
```

Integration tests create and remove randomized test databases, never application collections. They skip if `TEST_MONGODB_URI` is missing. Use the port Compose was started with. HTTP smoke tests start and stop a temporary production server on port 3011; Mongo mode expects the development fixtures to have been seeded.

`run_tests.sh` rejects skipped tests, and its pin table is the one place that holds every expected pass line. A manual-only GitHub workflow (`manual-validation.yml`) runs the same script on demand. See [Validation](docs/ci-validation.md).

## Regenerating the engine baseline

Replays, wire schemas and matrix reviews pin the engine identity from `scripts/engine-identity.ts`: a version string plus a hash of the domain, engine and wire sources, the engine worker, the identity script itself and `package-lock.json`. Changing any of those makes the committed baseline stale, and validation fails until it is regenerated:

```bash
npm run baseline:regenerate -- --preserved <last commit before the runtime change>
```

This runs every replay writer, the 192-game Demo matrix and its reviews, then confirms the tree is byte-stable. It never commits. Review the diff (version/hash pins and legal-action order are expected to change; chosen actions, events and final states should not, unless the engine change intends it), run the gates, and commit the regeneration separately.

The independent replay fixtures are listed in `scripts/lib/replay-registry.ts` and written by one CLI; `--check` regenerates them in memory and names any file whose committed bytes differ:

```bash
npm run replays:generate                          # write every registered fixture
npm run replays:generate -- turn-replay gear-replay
npm run replays:generate -- --check               # no writes; exit 1 on any byte difference
npm run replays:generate -- --list
DEMO_MATRIX_CONCURRENCY=4 npm run test:matrix -- --check   # matrix; serial and parallel output are identical
```

Matrix traces, which the matrix reviews read back, go to `DEMO_MATRIX_TRACE_DIR` (default `/tmp/tcg-reboot-model-a-traces`).

## AI harness

`requirements.txt` lists the packages the harness imports (NumPy, FastAPI, Uvicorn, httpx), enough for the offline checks, the play UI and the assistant page on any OS. Model work also needs Apple Silicon and the pinned MLX stack in `requirements-mlx-bot.txt` (see the [Mac setup guide](docs/local-mlx-bot.md)):

```bash
python3 -m venv .venv && source .venv/bin/activate
python -m pip install -r requirements.txt                              # any OS
python -m pip install -r requirements.txt -r requirements-mlx-bot.txt  # Apple Silicon model work
```

The offline checks need no GPU and no network after dependency installation. `scripts/run_tests.sh` runs all of them; `scripts/run_tests.sh --list` names every step. The core suites:

```bash
python scripts/test_cyberpunk.py                       # corpus and ingestion
python scripts/test_harness_core.py                    # harness/core
python scripts/test_engine_candidates.py               # engine candidate bridge
python scripts/check_deck_rules.py --negative-control  # deck rules against 272 public decks
python scripts/test_engine_adapter.py                  # Python-to-engine boundary
python scripts/test_policy_bot.py                      # local policy layer: validation, baseline, fallbacks
python scripts/test_policy_mlx.py                      # subprocess policy boundary; no MLX required
python scripts/test_local_match.py                     # bot-vs-bot games on the real engine worker
python scripts/test_local_prompt.py                    # compact gameplay prompt: facts kept, nothing hidden added
python scripts/test_training_records.py                # TrainingPosition/TrainingAttempt records, both languages
python scripts/test_validation_console.py              # the validate:ui console
```

The play UI and assistant suites are listed in their sections below.

`data/` is a dated snapshot of the official card API. The fetch/ingest pipeline, errata handling, deckbuilding and archetype tooling, and the rules for refreshing the snapshot are in [CLAUDE.md](CLAUDE.md), with full detail in [the original harness README](docs/ai-source/README.legacy.md).

The harness was imported from `codyclark2119/cyberpunk_tcg_ai`, now archived, at its last source commit; see [the import record](docs/migration/cyberpunk_tcg_ai-import.md).

### Local gameplay policy

`games/cyberpunk/policy_bot.py` validates a `Decision` (visible context plus the
offered legal actions) and `PolicyRunner` returns one offered `actionId`. The
default chooser is a deterministic smoke-play baseline, not a trained gameplay
model. On Apple Silicon, `MLXPolicy` (`games/cyberpunk/policy_mlx.py`) runs a
persistent local MLX model in its own process; slow, busy or invalid model
decisions fall back to the baseline, and each fallback's failure code is recorded.
The per-decision budget is a setting (`--budget-ms`, default 10,000 ms; local play
has no external deadline), and a late model answer is discarded without blocking
the next decision; see [docs/local-time-budget.md](docs/local-time-budget.md). Follow the
[Mac setup and benchmark guide](docs/local-mlx-bot.md) to install
`requirements-mlx-bot.txt`, download Qwen3-8B's 4-bit weights and measure decision
time with `scripts/benchmark_policy_bot.py`, which now measures positions from real
local engine games. The model reads the position as compact text with a card
reference (`local-choice-v4`): one line per card it can see, with the type, cost,
power, keywords and trimmed rules text of the card's engine-admitted revision;
`scripts/measure_prompt_size.py` (and the play UI's "Prompt size" tab) reports
prompt sizes over real games without a model; see
[docs/local-prompt-v4.md](docs/local-prompt-v4.md) and
[docs/local-prompt-v3.md](docs/local-prompt-v3.md). The external simulator HTTP bridge was
[retired on 2026-11-11](docs/simulator-bot-retirement.md). No external LLM API is
used. A trained gameplay adapter is still a future milestone; the strength eval below
measures play against the baseline.

### Local bot-vs-bot matches

`scripts/run_local_matches.py` plays full games on the local engine. For each
decision the engine names the acting player and offers its legal actions; that
seat's policy (`baseline` or `mlx`) picks one offered `actionId`, and the engine
applies it. Each match is written as JSONL under `local/matches/` (gitignored).
The fixed Demo decks are the default; `--setup` takes any `content` plus
`initialization` the engine's `createGame` accepts. Records (schemaVersion 3) name
each seat's model path and revision and give every decision's chosen index, the
baseline's pick and whether they agree; `--training-dir` also logs model decisions
as TrainingPosition/TrainingAttempt records. See
[docs/local-match-runner.md](docs/local-match-runner.md) and
[docs/local-match-records-v3.md](docs/local-match-records-v3.md).

```bash
python scripts/run_local_matches.py --matches 10 --seed demo            # baseline vs baseline
python scripts/run_local_matches.py --policy baseline mlx --matches 3   # Apple Silicon only
python scripts/run_local_matches.py --policy baseline mlx --budget-ms 20000  # longer thinking time
python scripts/run_local_matches.py --policy baseline mlx --training-dir local/training  # also log training records
```

`scripts/eval_local_strength.py` measures playing strength: N matches per
configuration (model, prompt version, budget) against the baseline, every
configuration on the same seeds and both seats, written under
`local/strength/<run-id>/` with a summary of wins, losses and draws per seat, win
rate with a 95% Wilson interval, baseline agreement, fallbacks, latency and tokens.
Re-running a run id resumes it. The play UI's "Strength" tab launches it and
compares runs. See [docs/local-strength-eval.md](docs/local-strength-eval.md).

```bash
python scripts/eval_local_strength.py --run-id qwen3-v4-first \
  --model models/qwen3-8b-4bit --model models/qwen3-4b-4bit --matches 20   # Apple Silicon only
python scripts/eval_local_strength.py --run-id qwen3-v4-first --summarize-only  # re-summarise, play nothing
python scripts/test_strength_eval.py      # real engine, fake MLX worker
```

`scripts/audit_match_records.py` replays match records on the running engine
worker and compares them with what the engine says: a record from another engine
build is reported stale, and every recorded actionId must be offered, every state
hash and the final hash must match, and fallbacks must not be recorded as model
choices. It counts model choices, fallback reasons and error codes and baseline
agreement, and exits non-zero on any mismatch. The play UI's "Audit" tab runs the
same audit. See [docs/local-match-audit.md](docs/local-match-audit.md).

```bash
python scripts/audit_match_records.py                 # every record in local/matches/
python scripts/audit_match_records.py local/strength/RUN/matches --json
python scripts/test_audit_match_records.py            # real engine; tampered records must fail
```

### Local play UI

`scripts/play_local.py` serves one offline page on `127.0.0.1` where you can play
a match against a local bot, launch bot-vs-bot matches and step through recorded
matches. You see only your seat's public engine view and press the actions the
engine offers; the server accepts only an offered `actionId`. Human matches write
the same records to `local/matches/`. Its "Prompt size" tab runs the
`measure_prompt_size.py` measurement and shows the bot's largest prompt. It needs `fastapi` and `uvicorn`; any bind
off loopback requires the printed token. See [docs/local-play-ui.md](docs/local-play-ui.md).

```bash
python scripts/play_local.py              # then open http://127.0.0.1:8766/
python scripts/test_play_app.py           # needs fastapi and httpx; real engine, baseline bot
```

### Local assistant tools

The local chat assistant gets every card and rule fact from code, never from the
model's memory: `games/cyberpunk/assistant/tools.py` holds `find_card` (name to
slugs, every same-named card listed with an `ambiguous` flag), `get_card` (full facts
by slug, errata attached and marked as overriding the printed text), `search_cards`
(structured filters only), `get_rule` (by rule number, with its section and
sub-rules; `TR 3.4.2` reads the Tournament Rules), `search_rules` (one passage per
rule with its heading path, over both rules documents unless its optional `doc`
filter names one, ranked by
deterministic rule-level BM25 in `assistant/retrieval.py`, fused with an embedding
ranking once a matching rules index exists; the result says which ran and why) and
`card_interactions` (the rules two cards' keywords, triggers and symbols point to).
Each validates its arguments against its JSON schema, fails closed with an error dict,
and returns the slugs, rule ids and errata it used with `rules_version` and
`tournament_rules_version`. The `TOOLS`
registry renders to OpenAI-style function specs (`tool_specs()`) for Qwen3's tool
template. No model runs yet.

The deck tools in `games/cyberpunk/assistant/decks.py` join the same registry and
supply deck facts, never judgment: `parse_deck` (a pasted list, a deck dict or a
public deck id to a normalised deck of slugs; Legends go under a `Legends` line; a
shared, partial or unknown name is reported with its candidates and never guessed),
`check_deck` (`deckbuilding.validate`/`describe`, violations by rule slug, the
format reported as the deck gives it), `deck_profile` (cost curve, colour and type
split, RAM budget against usage, keyword and trigger counts, cards with errata),
`similar_decks` and `archetype_of` (`archetypes` similarity and clustering over the
272 public decks, computed once and cached) and `played_with` (co-occurrence across
the public decks). Every deck tool takes `deck`, `deck_id` or `text`, so they chain.

`scripts/assistant_local.py` serves the Tools page on `127.0.0.1:8767`: pick a tool,
fill the form generated from its schema (a textarea for pasted lists and deck JSON, a
picker over the public decks), see the JSON result. On loopback it answers
only to a loopback `Host` and `Origin` (against DNS rebinding); any other bind needs
the printed token unless `--no-auth`.

```bash
python scripts/assistant_local.py         # then open http://127.0.0.1:8767/
python scripts/test_assistant_tools.py    # needs fastapi and httpx; snapshot data, no model
python scripts/test_assistant_deck_tools.py  # deck tools, same requirements
```

### Local assistant chat

The same page has a chat box. `games/cyberpunk/assistant/loop.py` runs one turn: a
system prompt (`ASSISTANT_PROMPT_VERSION`, with the snapshot's `RULES_VERSION` and `TOURNAMENT_RULES_VERSION`) tells
the model it does not know this game, that every card and rule fact must come from a
tool, to cite card slugs and rule numbers, and to label strategy as judgment. The
model answers with Qwen3's native `<tool_call>` blocks (the tool specs go through the
tokenizer's chat template); the loop parses them strictly, returns an unknown tool,
bad arguments or malformed JSON to the model as a tool error without running
anything, stops after 6 tool calls, and strips `<think>` from the answer. Each answer
carries a trace: every tool, its arguments, ok or error, a summary, its sources and
timings, and any thinking. `POST /api/chat` (`session`, `message`) keeps a short
history per session in memory. The model runs in `scripts/mlx_chat_worker.py`
(protocol `local-chat-v1`, greedy, offline, Apple Silicon only), separate from the
gameplay worker; it starts on the first question. Without `--model` the chat box
answers "no model configured".

Both tool-call forms parse, chosen per `<tool_call>` block and never by model name:
Qwen3's JSON (`{"name": ..., "arguments": {...}}`) and the XML form that Qwen3.5-family
templates (Qwen3.6-35B-A3B, Qwen3.8-27B) ask for, `<function=NAME>` with one
`<parameter=KEY>` per argument. XML values are converted with the tool's own schema
(strings raw, other types as JSON); a value that does not convert, an unknown function
or parameter, a repeated parameter or stray text goes back to the model as a tool error
with its raw text, and the trace marks XML calls `callFormat: "xml"`. Qwen3.5-family
models are not yet measured on the quiz.

On the Mac (not yet run against a real model; the Linux tests use a scripted fake):

```bash
python scripts/assistant_local.py --model models/qwen3-8b-4bit   # then open http://127.0.0.1:8767/
# optional: --adapter <dir>, --no-thinking, --no-preload, --max-tokens N (1..16384),
#           --max-prompt-tokens N (default 32768), --worker-timeout SECONDS (default scales with max tokens)
python scripts/test_assistant_loop.py    # loop, worker parts, chat route; fake model, no mlx
```

The page opens on a Chat tab (the Tools tab is the form above). The header shows the
data snapshot (`RULES_VERSION`, `TOURNAMENT_RULES_VERSION`, card count) and the model's state (none, idle,
loading, ready, error; `GET /api/status`). Answers render through a tiny escaping
markdown subset (paragraphs, lists, bold, inline code); every other model or tool
string is set as text. Under each answer a collapsed trace has one row per model step
and tool call (ok or error, summary, elapsed ms; expand for arguments and result
JSON), flags for the tool-call cap and the token limit, and the card slugs and rule
ids the tools returned; clicking one shows its `get_card` or `get_rule` result in a
side panel without asking the model. The deck panel (`POST /api/deck`, paste or pick a
public deck) runs `parse_deck`, lists unresolved or ambiguous lines with candidates,
and for a resolved deck shows `check_deck` and a compact `deck_profile`; that deck is
held for the session and `loop.deck_context` adds it to the system message as a
labelled `<loaded_deck>` JSON block whose `deck` value the model passes unchanged to
the deck tools, until it is cleared (`/api/deck/clear`). "New chat"
(`/api/chat/reset`) clears the history and keeps the deck. Per-question "think
first" and "look up rules and cards first" toggles default to the server's settings
(both on; see Prompt and context). The four example chips only fill the input.

```bash
python scripts/test_assistant_ui.py      # escaping, deck panel, sessions, status, trace; fake model, needs node
```

### Local assistant eval

`data/gold/quiz_mc_2026-11-12.jsonl` is Cody's 40-question multiple-choice quiz (38
keyed; fields in `data/gold/SCHEMA.md`). It is eval-only, never training data.
`scripts/eval_assistant.py` puts each question and its lettered choices to the same
`run_turn` the chat uses, wrapped in a versioned prompt (`EVAL_PROMPT_VERSION`) that
asks for reasoning and a final `Answer: <letter>` line, parses the last such line
strictly (none means unanswered), and writes `eval/runs/<name>.jsonl`: a header
(model, adapter, thinking, prompt versions, `RULES_VERSION`, `TOURNAMENT_RULES_VERSION`, the set's sha256), one
row per question (chosen, key, outcome, known-incorrect pick, tools called, rule ids
and card slugs returned, cap and length flags, answer, full trace) and a summary. The
file is deterministic and timestamp-free and is never replaced without `--force`;
items with `correct: null` are recorded as unscored. The page's Eval tab shows each
gold set, then each engine-labelled set under `data/engine_quiz/` (marked "engine-labelled,
not gold"), with its key and a review note per question (saved to `eval/notes/`, never to
`data/gold/` or `data/engine_quiz/`), a Run button that starts the scorer with the page's model settings
(one job at a time; chat pauses while it runs) and the runs with per-question
outcomes and traces.

`data/gold/quiz_mc_2026-11-13.jsonl` adds Cody's second quiz: the 11-12 set plus
24 new questions (64 in all, 60 keyed; see `data/gold/SCHEMA.md`). The prompt changes
so far were made after looking at 11-12 misses, so the `cody-quiz2-*` questions are
the held-out measure. Mac runs (not yet run):

```bash
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --name q2-v5-8b-4096 --max-tokens 4096
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3.8-27b-8bit --name q2-v5-27b-12288-c10 --max-tokens 12288 --max-tool-calls 10
```

**Cody's pass standard (2026-11-13).** "The ideal passing would be mixing the
questions into a 40 question quiz and getting minimum 35 correct." So:

- `--sample N --seed S` draws N questions from the set's keyed items only (`correct`
  not null), so every sampled question counts and the denominator is N. The keyed
  items are ranked by `sha256(f"{S}:{id}")`, the first N are taken, and they run in
  set order. The draw depends only on the seed and the ids, never on file order: the
  same seed always gives the same questions, and a different seed a different mix.
  N must be 1..the keyed count (60 for the 11-13 set), `--seed` (a whole number >= 0)
  is required with `--sample`, and `--sample` cannot be combined with `--ids` or
  `--limit`. Seed 1 on the 11-13 set draws 26 `cody-quiz-*` and 14 `cody-quiz2-*`
  questions.
- `--pass-mark K` (1..items run) adds `pass_mark` and `passed` (correct >= K) to the
  summary row and ends the score line with `PASS (35/40 needed)` or `FAIL (35/40 needed)`.
- The header records `sample`, `seed`, `sampled_ids` and `pass_mark` only when they are
  given, so a run without them is byte-identical to before; `--resume` compares them
  like any other setting. The Eval form has Sample, Seed and Pass mark fields (checked
  server-side: a sample needs a seed and excludes "Only these ids" and "First N"), and
  the Runs list shows the seed and PASS/FAIL.
- `--sampler qwen3-thinking` samples the answer stage and the restriction check with Qwen3's thinking-mode settings
  (temperature 0.6, top-p 0.95, top-k 20, min-p 0) instead of greedy decoding; the engine probe stays greedy.
  `--votes N` (1 to 9, default 1, needs `--sampler`) answers each question N times with seeds 1 to N and keeps the
  majority letter (a tie goes to the letter given first). The header records `sampler`, `sampling` and `votes` only
  when given, each item record lists every vote's letter under `votes`, and the seed-1 vote is the answer a
  `--votes 1` run gives. The Eval form has Sampler and Votes fields. See
  [docs/answer-voting-2026-12-05.md](docs/answer-voting-2026-12-05.md).

One 40-question draw is noisy: a couple of questions either way can move a run across
35, so report several seeds (and their mean), not one.

Since 2026-12-05 the quiz is scored in full instead
([docs/full-quiz-measure-2026-12-04.md](docs/full-quiz-measure-2026-12-04.md)). An item
gets the same answer in every sample, so the seeds were overlapping views of one answer
set. The pass bar is 53 of the 60 keyed questions, the same 87.5% as 35 of 40:

```bash
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --name qf-8b --max-tokens 4096 --pass-mark 53
python scripts/eval_assistant.py --set data/gold/official_basic_test.jsonl --model models/qwen3-8b-4bit --name off-8b --max-tokens 4096
```

**The official test (2026-11-13).** `data/gold/official_basic_test.jsonl` is the official
"Level 1 Basic Test" with the site's exact wording and linked cards, imported from
Cody's attempt (`data/raw/official_tests/`) by `scripts/import_test_attempt.py`: 40
questions, 37 keyed. The site returns only whether each answer was right, so the key
is derived from Cody's answers: right means keyed; wrong on a two-option question
keys the other option; wrong with more options leaves it unscored with that option
in `known_incorrect` (Q01, Q14, Q15). Letters follow option order, never the site's
option ids. The importer fails closed on a malformed attempt, a wrong answer count or
letter, a linked slug missing from the card database, or a `correct_count` that does
not match the flags, and prints how many of the questions each other gold set already
holds (38 of 40 are in the 11-13 quiz, which lost the keyword brackets).

Each question's linked cards (`cards`, slugs) are preloaded with `get_card`, after the
usual `search_rules`, instead of guessing cards from names in the text: the test says
which card it means, and several cards share a name. Sets without `cards` run exactly
as before. The run header records `linked_cards: true`; the Eval tab lists the set
and shows each question's linked cards. The site passes at 85% (34/40); Cody's own bar
is 35/40. Without `--pass-mark` the scorer only prints the official rule as a note.

To add a later attempt, save the attempt JSON the site returns (decode any HTML
entities from a chat copy) and your submitted answers ("N. X" per line, letters by
option order) under `data/raw/official_tests/`, then merge it: a question already in
the set must read the same, an unscored key is filled in, and a conflict is an error.

```bash
python scripts/import_test_attempt.py --attempt data/raw/official_tests/<attempt>.raw.json \
    --answers data/raw/official_tests/<attempt>.answers.txt --out data/gold/official_basic_test.jsonl --merge
```

Mac run (not yet run):

```bash
python scripts/eval_assistant.py --set data/gold/official_basic_test.jsonl --model models/qwen3-8b-4bit --name off-v7-8b --max-tokens 4096 --pass-mark 34
```

The baseline on the Mac (not yet run):

```bash
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-12.jsonl --model models/qwen3-8b-4bit --name baseline-qwen3-8b --no-preload --no-thinking
python scripts/test_assistant_eval.py    # gold set, letter parser, scorer (--fake), Eval tab; needs node
```

**Long runs.** Larger models think longer and call more tools than the 8B: a 27B quiz
run hit the 6-call cap on 6 questions and the 4,096-token limit on 2, then was lost at
question 36 when the process restarted. So:

- `--max-tokens` accepts 1..16384 per model step (the scorer, `assistant_local.py`, the
  Eval form and the chat worker share the ceiling, `loop.MAX_TOKENS_LIMIT`). The
  defaults are unchanged (2,048 thinking, 1,024 not).
- `--max-tool-calls N` (1..16, default 6) sets the per-question cap passed to
  `run_turn`. The system prompt states the cap, so the header records the effective
  `max_tool_calls` and, when it is not 6, `system_prompt_sha256` (a default run's
  header is unchanged).
- Each finished question is appended to `eval/runs/<name>.partial.jsonl` (header first,
  flushed per row). At the end the final `<name>.jsonl` is written atomically, the same
  bytes an uninterrupted run writes, and the partial is removed. If a run stops, the
  same command with `--resume` skips the ids already in the partial and finishes it;
  a partial whose header differs (set sha256, model, adapter, thinking, preload, token
  and tool-call limits, prompt versions, tool specs, ids, limit, sample, seed or pass mark) is refused with the
  differing fields named. Without `--resume` an existing partial is refused unless
  `--force`, which starts over. The Eval form has the same two fields and a resume
  box, and its Runs list shows a partial as incomplete.

The next runs on the Mac (not yet run):

```bash
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-12.jsonl --model models/qwen3-next-80b-a3b-thinking-4bit --name v3-both-80b-8192 --max-tokens 8192
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-12.jsonl --model models/qwen3.8-27b-8bit --name v3-both-27b-8192-c10 --max-tokens 8192 --max-tool-calls 10
# if either stops part-way, run the same command again with --resume
```

**Step limits (2026-11-13, prompt `assistant-chat-v5`).** The 27B run
`v4-27b-8192-c10` (32/38) lost three questions to limits rather than to the rules: Q07
was refused as too large after four searches returned long Tournament Rules rows, Q37
asked for two calls with one left and lost both, and Q39's 8,192-token step outlived
the fixed 600 s timeout. So:

- **Bounded tool results.** A `search_rules` passage over 1,500 characters is cut to
  its first 1,500 and marked `truncated: true` (with `text_chars`) and a note to call
  `get_rule`; only 16 of the 820 rules rows are that long, all Tournament Rules (the
  median row is about 100). `get_rule` returns up to 6,000 characters per call and,
  for a longer rule, `truncated`, `next_offset` and an `offset` argument to read on:
  TR A.2.2 (15,266 characters) comes back in three parts that join exactly. Card and
  errata texts are a few hundred characters and are not cut. The `offset` parameter
  takes the prompt-and-spec overhead from 9,619 to 9,744 characters.
- **Prompt guard.** Before each model step the loop estimates the prompt (characters
  / 3 until the worker reports a real count, then the smaller ratio) and, over the
  cap, replaces the oldest tool results with a short note (never the system prompt,
  the question or the latest results), with a `kind: "context"` trace step naming
  them. The estimate is pessimistic, so a prompt still over it with nothing left to
  drop goes to the worker, whose exact count decides. A worker refusal
  (`prompt_too_large`, with the real count and cap) drops more and asks again; if
  nothing more can go the turn ends `context_full` with a clear message instead of a
  model error.
- **Prompt cap 32,768 tokens** (was 16,384), configurable up to 131,072 with
  `--max-prompt-tokens` on the scorer and `assistant_local.py`. The worker also reads
  `max_position_embeddings` from the model's own `config.json` (top level or
  `text_config`) and keeps `max_tokens` of room: Qwen3-8B's config says 40,960, so an
  8,192-token step may send 32,768 prompt tokens and a 16,384-token step 24,576.
- **Per-step timeout** `max(600, 120 + 0.15 x max_tokens)` seconds: 600 at the
  default 2,048 tokens, 1,349 at 8,192 (about 6.7 tokens/s, below the 27B's 10-12),
  or fixed with `--worker-timeout`. The scorer header records `worker_timeout_s` only
  when it is not 600 and `max_prompt_tokens` only when it is not 32,768, so a default
  run's header is unchanged.
- **Tool-call cap.** A reply asking for more calls than remain runs the ones that
  fit, in order, and reports each refused one back as a `cap_exceeded` tool error, so
  the model can still answer; a call asked for with none left ends the turn
  `tool_cap` as before.
- **Prompt `assistant-chat-v5`.** The system prompt's wording is unchanged; the
  version moved because what the model is shown changed: the preload adds implied
  rules (below), search passages can be cut, and `get_rule` has a new argument. A fake
  scorer run differs from v4 only in the prompt version, the tool-spec hash, the
  implied `get_rule` steps and cut Tournament Rules passages; its scores are identical.
- **Implied rules in the preload.** After the search and the cards, the preload runs
  `get_rule` on up to three rules the data connects to what was found
  (`preload.implied_rules`): a hit's short sub-rules (at most 300 characters), one
  hop along the "See X" links of a hit or such a sub-rule (to the glossary entry),
  and the rules under the heading for each linked card's type (Unit: 4.6-4.8), within
  the same 8,000-character budget, traced as auto steps with `implied`. Nothing reads
  the question's wording. Q09 ("can you declare an attack with" a Unit played this
  turn; key No) never says "lag": its search finds 9.3.1, and the expansion adds
  9.3.1.1 "Lagging Units can't attack. See Lag.", the Lag entry 11.3 (its sub-rules and
  the rules pointing at it, 4.7 "Units enter the field with Lag." among them) and 4.6.

Preload context on the 36 scored questions (`scripts/eval_retrieval.py --preload`,
lexical, Linux, 2026-11-13; Q09's draft now lists the current Lag ids 4.7, 5.6.4,
9.3.1.1, 11.3.1, 11.3.1.1 and the Adrenaline exception 11.27.2). The search ranking
itself is unchanged (`lexical-bm25-rules` R@1/5/10 0.528/0.778/0.833, the same report
bytes as before the change apart from the draft edit):

| expansion | recall | coverage | chars sent |
| --- | --- | --- | --- |
| none (before) | 0.778 | 0.611 | 4,402 |
| "See X" links only | 0.778 | 0.611 | 4,851 |
| short sub-rules only | 0.778 | 0.616 | 5,329 |
| card type only | 0.778 | 0.634 | 5,122 |
| sub-rules + "See X" | 0.778 | 0.620 | 5,689 |
| all three (default) | 0.778 | 0.634 | 5,996 |

Recall cannot move on this draft (every question the expansion helps already had a
parent-level match); coverage is the measure. No variant lowered either. On Q09 the
search alone matches only 9.3.1.1 (through its parent 9.3.1); with the default the
context holds 9.3.1.1, 11.3.1 and 11.3.1.1. The hybrid ranking was not measured (no
embedding index on Linux).

Since prompt v19 (2026-12-04) the expansion also adds, after the three kinds above and
with a limit of its own, up to three short rules beside a search hit under the same
parent (`sibling`: 10.13 -> 10.12 "If you have multiple pending effects, you may resolve
them in any order."). Because these rules come last, they only add to what is sent. See
[docs/preload-sibling-rules-2026-12-04.md](docs/preload-sibling-rules-2026-12-04.md). Prompt v20 turned them
off by default again: they cost 7 mixed points and 1 official point on the Mac
([docs/preload-sibling-quiz-2026-12-04.md](docs/preload-sibling-quiz-2026-12-04.md)).

The reruns on the Mac (not yet run):

```bash
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-12.jsonl --model models/qwen3.8-27b-8bit --name v5-27b-8192-c10 --max-tokens 8192 --max-tool-calls 10
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-12.jsonl --model models/qwen3-8b-4bit --name v5-8b-4096 --max-tokens 4096
# if either stops part-way, run the same command again with --resume
```

### Rules retrieval

`search_rules` ranks the 733 comprehensive rules (2026-10-29 snapshot) and the 87 Tournament Rules rows
(`TR 3.4.2`, added 2026-11-13, see
[the snapshot record](docs/tournament-rules-snapshot-2026-11-13.md)) one rule at a time
(each prefixed by its heading path, heading-only rows down-weighted, stopwords and
light stemming, a named keyword or trigger boosting its glossary rules; errata
included), all in `games/cyberpunk/assistant/retrieval.py`. When `data/processed/corpus_index.npz`
exists and its fingerprint matches that rule-level corpus, it fuses the lexical and
embedding rankings by reciprocal rank fusion (`method: "hybrid"`); a missing, stale
or foreign index, or no embedding model on the machine, falls back to lexical with a
`fallback_reason`. The index is a git-ignored build artifact.

`scripts/eval_retrieval.py` measures recall@1/5/10 of every method on the quiz
against `eval/sets/quiz_mc_expected_rules_draft.jsonl`, an unreviewed Claude draft of
the rules each question needs (a measurement aid, not gold, never training data; 30
rule-answerable questions, the policy and card-only ones skipped with a reason). The
hit rule and query form are in its docstring. Reports go to `eval/reports/`; the Eval
tab's Retrieval panel shows them, the index status, and the "Build rules index" and
"Measure retrieval" actions. Measured on Linux, 2026-11-12 (no index):

| method | recall@1 | recall@5 | recall@10 | chars in top 10 |
| --- | --- | --- | --- | --- |
| old chunk BM25 (`lexical-bm25-chunks`) | 0.533 | 0.733 | 0.867 | 10,710 |
| rule-level lexical (`lexical-bm25-rules`) | 0.533 | 0.767 | 0.767 | 1,475 |

A chunk passage holds about fifteen rules and is credited for all of them, so the old
method's recall is bought with seven times the text. Build the index and measure the
hybrid on the Mac (not yet run). Adding the Tournament Rules changed the corpus
fingerprint, so an index built before 2026-11-13 is reported stale and search falls
back to lexical until it is rebuilt with the first command below (which embeds both
documents; not yet run). With the Tournament Rules the draft scores 36 questions; the
numbers are in the snapshot record.

```bash
python scripts/build_rules_index.py                  # Apple Silicon, mlx-embeddings; --check reports status anywhere
python scripts/eval_retrieval.py --name retrieval-quiz-hybrid --quiet
python scripts/test_assistant_retrieval.py           # rule-level index, fusion on a fake embedder, Eval panel; needs node
```

### Prompt and context

The quiz diagnosis found the 8B model reading about 11.7k characters of system prompt
and tool specs before every question, with thinking off. Three changes, each
switchable so the Mac comparison can isolate it:

- **Lean specs and prompt `assistant-chat-v3`.** Tool descriptions are one or two
  sentences on when to use the tool; names and argument schemas are unchanged (pinned
  against `scripts/fixtures/assistant_tool_schemas_v2.json`; since 2026-11-13 `get_rule`
  also takes `TR` ids and `search_rules` has an optional `doc` filter, and prompt
  `assistant-chat-v4` answers policy from the Tournament Rules instead of calling it
  uncovered: 9,619 characters of overhead). The prompt warns that
  some terms are the reverse of other games, quoting rules 9.1 and 9.3.2.1, says to
  answer only from tool results and to say the snapshot does not cover a question
  (tournament policy is not in it) rather than guess. `scripts/prompt_budget.py`
  prints the overhead (`--tokenizer <model dir>` adds real token counts where
  `transformers` loads it): 11,655 characters before (10,416 specs + 1,239 prompt),
  9,253 after (8,138 + 1,115). Most of what remains is schema (enums and patterns).
- **Preload** (`games/cyberpunk/assistant/preload.py`). Before the model speaks, the
  loop runs `search_rules` on the question (k 5) and links card names in it (exact
  display name or name, longest match first, case- and punctuation-insensitive):
  one card runs `get_card`, a shared name such as "V" runs `find_card` so the model
  gets the candidates. Results go in as tool messages within 8,000 characters
  (printings dropped, long passage lists shortened, a card never cut). They open the
  trace with `auto: true` and do not count against the 6-call cap. The scorer
  preloads the question and its choices, the text `eval_retrieval.py` measures.
  Since prompt `assistant-chat-v5` it also adds implied rules (see Step limits).
- **Thinking on** by default, with 2,048 tokens per model step (1,024 without); 8,192 since `assistant-chat-v24`.

The A/B on the Mac (not yet run), each against the same set and snapshot:

```bash
python scripts/prompt_budget.py --tokenizer models/qwen3-8b-4bit
S=data/gold/quiz_mc_2026-11-12.jsonl M=models/qwen3-8b-4bit
python scripts/eval_assistant.py --set $S --model $M --name v3-base     --no-preload --no-thinking
python scripts/eval_assistant.py --set $S --model $M --name v3-preload  --no-thinking
python scripts/eval_assistant.py --set $S --model $M --name v3-thinking --no-preload
python scripts/eval_assistant.py --set $S --model $M --name v3-both
python scripts/test_assistant_prompt.py   # specs, budget, preload, thinking defaults; fake model, no mlx
```

Each run's header records preload, thinking, `max_tokens`, both prompt versions and
the tool-spec sha256; `tools_called` is what the model chose and `auto_tools` what
the preload ran.

**Prompt `assistant-chat-v7` (2026-11-13): Golden Rules and answering guidance.**
Qwen3-8B 4-bit scored 30, 31 and 31 of 40 on sampled mixed quizzes (pass mark 35),
and in 8 of 10 repeated misses the answering rule was already in its context: it
leaned toward No when nothing "explicitly permits" something, slipped on negated
statements, read effect text as a cost, took the first retrieved rule over a more
specific one, and never searched past the preload. v7 adds two blocks to the system
prompt, about 2,240 characters (roughly 560 tokens at 4 characters a token; the real
count is `prompt_budget.py --tokenizer`):

- **The gameplay Golden Rules 2.1-2.10.2** (`games/cyberpunk/assistant/golden_rules.py`),
  read from `data/processed/rules.jsonl`: every rule under section 2's headings before
  "Respect Your Rival", whose rules (2.11 on) are conduct (civility, personal space,
  hygiene). EXAMPLE blocks are dropped and each rule keeps its id; 1,302 characters.
  The selection must equal a pinned id list, so a snapshot refresh that changes it
  fails instead of quietly changing the prompt.
- **Six general answering rules** (`loop.ANSWERING_GUIDANCE`), naming no card or
  question: the rules are permissive; judge a statement as written (including "not")
  and state that conclusion in one line before the answer line; only a cost gates an
  effect, and effect text resolves as much as possible (2.4, 10.10); numbered
  sub-steps happen in order; the more specific rule and card text (2.5) win; search
  when the preload does not settle it.

Overhead goes from 9,744 to 11,988 characters (system prompt 1,230 to 3,474). The
scorer's question wrapper (`eval-mc-v1`) and its strict letter parser are unchanged,
and a fake scorer run differs from v5 only in the prompt version. (v6, a 1.5k-token
game-flow outline, scored worse and slower, 31/38 against 33/38, and was reverted.)
The guidance was written after reading the misses on both quizzes, so these runs are
not held out; a fresh question batch from Cody is the real test. On the Mac (not yet
run):

```bash
python scripts/prompt_budget.py --tokenizer models/qwen3-8b-4bit
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --name q2-v7-8b-s1 --max-tokens 4096 --sample 40 --seed 1 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --name q2-v7-8b-s2 --max-tokens 4096 --sample 40 --seed 2 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --name q2-v7-8b-s3 --max-tokens 4096 --sample 40 --seed 3 --pass-mark 35
```

### Rules true/false LoRA dataset

The 8B model's quiz misses are reasoning habits, not missing knowledge: it leans No, flips negated
statements, reads effect text as a cost, ignores the more specific rule, and answers No when "no rule
explicitly permits" something. `scripts/build_tf_dataset.py` (plan "LoRA on rules-based true/false",
approved 2026-11-13) writes an SFT set that drills judging a statement, as written, against the rule in
front of it, built only from `data/processed/rules.jsonl` and `tournament_rules.jsonl`. Every usable
rule sentence (EXAMPLE blocks excluded) gives a true restatement and a false twin made by one typed
mutation (polarity, number, ready/spent, friendly/rival, each/only one); a
sentence where no mutation is unambiguous is skipped and counted by reason, and rules about the rules
document itself (the "Official Rules Document" section, 1.1-1.3, and 1.4.1) are excluded structurally.
Negations are only the rules' own and in-sentence flips (may/may not, can/cannot, must/does not have to,
is/is not), never a wrapper, and no item holds two. About a third of items are natural questions made by
inverting the modal ("Can you ...?", "Does a Unit have to ...?"), never "Is it true that". Pairs are
dropped by hash until the Yes share among items with a negation, and among items without one, are both
within 45-55% (the 2x2 is in the manifest), so "not" does not predict the label; Yes/No is exactly 50/50.
Each example is
the scorer's own first-step prompt (v7 system prompt, preload, `eval-mc-v1` wrapper, tool specs; built
by calling `run_turn` with a capturing stand-in model) plus a target: a short `<think>` block, the rule
quoted by number, the one-line conclusion and `Answer: A|B`. The split is by rule id (about 10% valid).
A pair whose rule is not in its own preload is dropped, since the target quotes it. Built on Linux the
preload's `search_rules` is lexical (no rules index), exactly as the scorer is without one; the manifest
records it. Details, mutation rules and the thinking-format reasoning are in the script's docstring.

The **leak guard** fails the build if an item's statement or target shares a word 8-gram with any
question or choice in `data/gold/*.jsonl`, or its statement's difflib ratio to a gold question is 0.8 or
more (normalised text). Rules text overlaps quiz questions that quote rules, so tripped pairs are dropped
and counted (`leak_dropped` in the manifest) rather than the guard being tuned; the guard then runs again
and must pass, and the five nearest pairs are printed and recorded. Training on anything close to the
gold sets would make the quiz score meaningless.

`--scenarios FILE` adds drafted scenario items (`id`, `statement`, `label` true/false,
`source_rule_ids`, `kind: "scenario-drafted"`, optionally `cards`, `habit`, `why`, `lookup_query`), checked
strictly and balanced on their own; the committed v1 set has none. `configs/lora-rules-tf-v1.yaml` holds the `mlx_lm.lora` settings (mlx-lm 0.31.3 key names
checked against its source): rank 8, 16 layers, lr 1e-5, batch 1, grad checkpointing, `mask_prompt`,
max sequence 8,192 (the manifest's longest example is 5.4k tokens at 4 characters a token, 7.1k at 3),
one epoch. On the Mac (not yet run):

```bash
python scripts/build_tf_dataset.py --check     # the committed set is what the code builds (also in the tests)
python scripts/test_tf_dataset.py
python scripts/prompt_budget.py --tokenizer models/qwen3-8b-4bit
mlx_lm.lora --config configs/lora-rules-tf-v1.yaml
python scripts/stamp_adapter.py models/adapters/rules-tf-v1 --dataset data/datasets/rules-tf-v1
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v1 --name q2-tf1-8b-s1 --max-tokens 4096 --sample 40 --seed 1 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v1 --name q2-tf1-8b-s2 --max-tokens 4096 --sample 40 --seed 2 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v1 --name q2-tf1-8b-s3 --max-tokens 4096 --sample 40 --seed 3 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/official_basic_test.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v1 --name off-tf1-8b --max-tokens 4096 --pass-mark 34
```

#### rules-tf-v2: the combined set

`data/datasets/rules-tf-v2` (`--dataset-name rules-tf-v2`; v1 stays the default and byte-identical) combines
all template pairs, the 300 drafted scenarios in `data/datasets/sources/scenarios-drafted-v1.jsonl`
(statements written from one or two rules, each with the failure `habit` it drills and a `why` kept as
provenance only, never in a prompt) and at most 400 engine-position items (`--engine-cap`). What changes
from v1:

- **Lookup examples.** An item whose preload does not show its rule is no longer dropped when one
  `search_rules` call finds it: the builder drives the real `run_turn` with a scripted stand-in that makes
  the call after the preload, so the call format and the tool result are exactly what inference produces.
  The query is written from the question alone, never a rule id: one phrase per engine question class,
  else the row's `lookup_query`, else the statement's key terms. Items the search does not find are
  dropped and counted per kind. Because `mask_prompt` trains only the last message, each lookup item is two
  rows: `lookup` (call, result, answer) and `lookup-call` (the call itself as the target). Items whose
  preload shows the rule stay `direct` (answer, no call). Lookup items are capped at 30% of items.
- **Split.** Engine items by seed (10% of seeds to valid); templates and scenarios by rule id, with no
  rule id in both splits (a scenario whose rules hash to different splits is dropped).
- **Composition.** Engine items are chosen by hash, Yes and No equal per class and spread across classes
  and No reasons; labels are exactly 50/50 and the negation 2x2 stays within 40-60%.
- **Gold cards.** A drafted scenario about a card the gold sets link (`cards`) or name (name with
  subtitle in a question or choice) is dropped (`gold_card_dropped`); engine items on such cards are only
  counted, since the engine decides their labels and they ask only generic legality.

The manifest records counts by kind, class, No reason, habit, label and shape, lookup hits and misses per
kind, the split method per kind, the gold-card counts and sizes by shape. On the current snapshot: 836
items in 979 rows (train 910, valid 69): 224 template, 212 scenario and 400 engine items, 143 of them
lookups (141 engine, 1 template, 1 scenario). Key-term queries find little for templates and scenarios
(their preload already searched the same words; long Tournament Rules rows are cut at 1,500 characters), so
most of their lookup candidates are misses. `configs/lora-rules-tf-v2.yaml` has v1's settings with
`max_seq_length` 9,216 (the longest row, a lookup, is 6.3k tokens at 4 characters a token and 8.3k at 3)
and one epoch (910 iterations). On the Mac (not yet run):

```bash
python scripts/build_tf_dataset.py --dataset-name rules-tf-v2 --scenarios data/datasets/sources/engine-positions-v1.jsonl --scenarios data/datasets/sources/scenarios-drafted-v1.jsonl --check
python scripts/prompt_budget.py --tokenizer models/qwen3-8b-4bit
mlx_lm.lora --config configs/lora-rules-tf-v2.yaml
python scripts/stamp_adapter.py models/adapters/rules-tf-v2 --dataset data/datasets/rules-tf-v2
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v2 --name q2-tf2-8b-s1 --max-tokens 4096 --sample 40 --seed 1 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v2 --name q2-tf2-8b-s2 --max-tokens 4096 --sample 40 --seed 2 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/quiz_mc_2026-11-13.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v2 --name q2-tf2-8b-s3 --max-tokens 4096 --sample 40 --seed 3 --pass-mark 35
python scripts/eval_assistant.py --set data/gold/official_basic_test.jsonl --model models/qwen3-8b-4bit --adapter models/adapters/rules-tf-v2 --name off-tf2-8b --max-tokens 4096 --pass-mark 34
```

### Engine-verified legality items

`scripts/build_engine_tf_items.py` writes a second kind of training item,
`data/datasets/sources/engine-positions-v1.jsonl` (plus `engine-positions-v1.manifest.json`):
"Can you do X now?" questions about real game positions, labelled by the engine. The 8B assistant
misjudges ready/spent, attack targets, timing and costs, and the engine is the authority on all of
them: at each decision point it lists exactly the legal actions. The script plays the fixed Demo decks
on the engine worker with the baseline policy on both seats (24 seeds), and at Main phase and React
Step decisions asks about five action kinds: declaring an attack, an attack's target (the offered
attack is applied to a copy of the state to see which targets the engine then offers), playing a card
from hand, selling, and using [BLOCKER]. A Yes item describes an action the engine offers; a No item a
plausible one in the same position that it does not offer (a spent or lagging attacker, a ready
target, a card the seat cannot pay for, a non-[QUICK] card in the React Step, a card without a Sell
Tag, a second sale, a spent or non-Blocker Unit). Questions use only the acting seat's public
observation (a hidden card in a text fails the build); Python decides no label.

A consistency audit gives each item a signature (its class and every fact its text states, card
identities left out) and drops every item whose signature carries both labels: such a text is missing
a deciding fact. On the committed snapshot no signature conflicts; the manifest counts it per class.
No items whose facts show no reason are never kept. Each class and reason cites one rule id from
`data/processed/rules.jsonl` (checked, fail closed), which the target quotes later. Items are deduped,
capped per (class, label, card), exactly 50/50 per class and overall, and pass the same leak guard as
the template set. `build_tf_dataset.py --scenarios` accepts the file (`kind: "engine-position"`,
validated strictly, cards preloaded with `get_card` as the scorer does); rules-tf-v2 uses it.

Limits: only the admitted Demo card pool (25 cards appear), only legality questions, and only positions
the baseline policy reaches with the two Demo decks; the label holds for this engine version (recorded
in each item's provenance with the seed, decks, decision index and state hash).

```bash
python scripts/build_engine_tf_items.py             # about 3 minutes; needs node and npm dependencies
python scripts/build_engine_tf_items.py --check     # regenerate and compare bytes (also in the tests)
python scripts/build_engine_tf_items.py --verify 40 # replay 40 committed items on the engine
python scripts/test_engine_tf_items.py
```

### Engine quiz (held out)

`scripts/build_engine_quiz.py` writes `data/engine_quiz/engine-quiz-v1.jsonl`: 396 Yes/No questions in the
multiple-choice set format, answered by the engine, from the same five classes and audit as the legality items
above. Its seeds use their own prefix (`engine-quiz-v1`), which never feeds training or a prompt. Each question is
worded as a question, and one that names two of your cards by the same name is dropped. Each class is capped at 60
per label. The Eval tab lists it after the gold sets, marked "engine-labelled, not gold", and keeps review
notes on its questions in `eval/notes/` like any set. Only `eval_store.py` names its folder under `games/`, and
only the Eval tab imports that module, so the set never reaches a prompt.
It never counts as gold, and it counts in a measurement only after Cody accepts its review sample
([docs/engine-quiz-2026-12-05.md](docs/engine-quiz-2026-12-05.md)).

```bash
python scripts/build_engine_quiz.py             # about a minute; needs node and npm dependencies
python scripts/build_engine_quiz.py --check     # rebuild in memory and compare bytes
python scripts/build_engine_quiz.py --verify 40 # replay 40 rows on the engine
python scripts/test_engine_quiz.py
python scripts/eval_assistant.py --set data/engine_quiz/engine-quiz-v1.jsonl --model models/qwen3-8b-4bit --name eq-8b --max-tokens 4096
```

### Engine oracle position catalog

`scripts/build_oracle_positions.py` builds the catalog that the `engine_check` assistant tool
searches (plan section 4, PR 1). It writes `data/oracle/positions-v1.jsonl`, an index of real engine
positions, plus `positions-v1.manifest.json`. Games are played the same way as for the engine-tf
items: Demo decks, baseline policy on both seats, one position per Main phase or React Step decision.
The seeds come from their own prefix, `engine-oracle-v1-<n>`. The engine-tf items (`engine-tf-v1`) and
the tool's future held-out eval (`engine-oracle-eval-v1`) use other prefixes, and the tests check that
no seed is shared. Each row has:

- a stable `position_id`, the seed, decision index and state hash;
- public facts for each card the acting seat can see: slug, side, area, ready or spent (in play only),
  lagging, played this turn, cost, and for its own hand whether its ready payment pieces cover the cost;
- every action the engine offers, with its kind, source and target slug, label and `actionId`. Each
  `DECLARE_ATTACK` also lists the targets the engine offers next, read from a copy of the state;
- the engine identity.

The seat-visibility check that the engine-tf items use runs on every row. The shared helpers live in
`games/cyberpunk/engine_positions.py`. Full states are not committed; they are cached in the gitignored
`local/oracle-cache/`. `load_position(position_id)` reads one, or on a miss replays that one seed. It
raises `stale_positions` if the engine identity or the worker-recomputed state hash disagrees with the
index.

Limits: only the 29 Demo cards can appear. Facts are only what the acting seat sees. "Not offered" is a
fact about the listed positions, not a rule reason. The manifest reports per-card coverage and the
cards never seen in some state.

```bash
python scripts/build_oracle_positions.py          # about 2 minutes; writes the index, manifest and cache
python scripts/build_oracle_positions.py --check  # regenerate and compare bytes (also in the tests)
python scripts/test_engine_positions.py
```

### engine_check: the assistant asks the engine

`engine_check` (`games/cyberpunk/assistant/engine_oracle.py`, prompt `assistant-chat-v8`) answers "can this
play be made?" from the catalog above, never from the model's reasoning and never by running the engine at
question time. Arguments: `play` (`attack`, `attack_target`, `play_from_hand`, `sell`, `block`), `card` (slug),
`target` (rival Unit slug, `attack_target` only) and optional filters `step`, `card_state`, `target_state`,
`lagging`, `played_this_turn`, `affordable`, `sold_this_turn`. Every friendly copy of the card in every matching position is one match:

- `offered`: the engine listed that action for that exact copy in every match (for `attack_target`, the
  target was among the targets offered after declaring that attack);
- `not_offered`: it never did; a fact about these positions, not a rule reason;
- `depends`: both happened. Examples of each come back, with `facts_that_split`, the fact values seen
  only where it was not offered (observational hints for the model to check against the rules);
- a card outside the 29 Demo cards is refused with `no_position`, telling the model to answer from rules and
  card text and say the engine did not check it.

Each example gives the position id, seed, state hash, the card's public facts and the engine's label and
`actionId`. v8 adds one line to the system prompt: give the verdict and a position id, never call a play
legal that it did not offer. The quiz has not been re-run under v8.

On the assistant page, an answer whose trace has an answered `engine_check` carries an
"engine-checked" badge with the verdict, and a `positions` button per check opens the side panel with the
verdict and counts, each example position's public facts and the engine's offered label, and the
`facts_that_split` and `not_visible` lists as the tool returned them. A refused call gets no badge.

```bash
python scripts/test_engine_check.py   # verdicts recounted from the index independently; refusals
python scripts/build_oracle_positions.py --eval --seeds 6   # held-out positions, seed prefix engine-oracle-eval-v1
python scripts/eval_engine_check.py   # the tool against the engine on them: data/oracle/eval-fidelity-v1.json
```

On 309 held-out positions, no settled verdict disagreed with the engine and 91.5% of questions were settled
([docs/engine-oracle-eval-2026-11-15.md](docs/engine-oracle-eval-2026-11-15.md)). `eval_assistant.py
--no-engine-check` runs the quiz without the tool for comparison.

### engine_scenario: an exact situation on the engine

`games/cyberpunk/assistant/engine_scenario.py` answers what an effect does in one exact situation, which
random positions rarely reach. The engine's `composeScenario` op builds the setup (each seat's field,
Legends, hand, trash, deck top, Gigs and Eddies) at the active seat's Main phase; the setup must be a legal
Constructed deck ([docs/engine-scenario-2026-11-21.md](docs/engine-scenario-2026-11-21.md)). Then at most
8 steps, each a kind, a card and an optional target or choice, are matched to exactly one action the engine
offered; no match, or two, stops the run and returns the offers. Only a single-option choice and an Eddie
payment are taken without a step, and both are listed. Each step reports what was applied, a diff of each
seat's own observation, any open choice and the next offers.

Since prompt v9 it is an assistant tool ([docs/engine-scenario-tool-2026-11-24.md](docs/engine-scenario-tool-2026-11-24.md)).
The model may leave out empty zones and the Legends: a seat with no Legends gets three face-down filler
Legends, the first triple the engine accepts as a legal deck, and the report names them. The model sees step
labels, changes and up to 25 offers as short strings. v9 adds one prompt line: build the situation, play the
steps, answer from the changes and offers. On the assistant page an answer that ran it carries an
"engine scenario" badge and a `scenario` button that opens the boards, each step's changes and the offers in
the side panel; the Tools tab takes the setup and steps as JSON and shows the same view.
`eval_assistant.py --no-engine-scenario` runs the quiz without the tool and its line.

In the v8 and v9 quiz runs the 8B never called an engine tool itself. v10
([docs/preload-card-demos-2026-11-25.md](docs/preload-card-demos-2026-11-25.md)) added **card demos** to the
preload; they lowered quiz scores by about 3 points per seed
([docs/preload-card-demos-quiz-2026-11-25.md](docs/preload-card-demos-quiz-2026-11-25.md)), so since v11 they are
off by default and `run_turn(preload_demos=True)` or `eval_assistant.py --preload-demos` turns them on. With
demos on: for each linked card it sent (up to 2 Units, Programs or Gear), the engine plays the card once on a small
fixed board built from the card's type and colour only. Any choice the card opens is resolved with its first
listed option. The model gets the steps, changes and next offers as an `engine_scenario` result before it
answers. Demos have their own 3,500-character budget, so the rules and cards the preload sends do not change.
They are cached per card and engine.

```bash
python scripts/test_engine_scenario.py   # matcher, refusals and diffs; scenarios on the real engine
python scripts/eval_engine_scenarios.py  # stage 1: one scenario per quiz card question, engine answer vs key
```

Stage 1 ([docs/engine-scenario-checks-2026-11-24.md](docs/engine-scenario-checks-2026-11-24.md)): of the 24
keyed card questions, the engine's answer agrees with the key on 21 and disagrees on none; 2 cannot be decided
by any engine and 1 hits an engine fault fixed for bundle 10. The scenarios (`data/scenario/`) are derived from
eval questions and feed no prompt, retrieval or training.
