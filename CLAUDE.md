# CLAUDE.md

Working guidance for this repository. [README.md](README.md) covers setup,
commands and architecture; [docs/README.md](docs/README.md) indexes the milestone
and admission records.

## What this is

One repository, two halves, and one authority boundary between them:

- **TypeScript engine and platform** (`packages/`, `apps/web/`, `tests/`, most of
  `scripts/`). The deterministic engine is the only authority for rules, legality,
  hidden state, RNG, legal-action enumeration and state transitions.
- **Python AI harness** (`games/`, `harness/`, `data/`, `eval/`, `scripts/*.py`).
  It may read public observations and engine-enumerated legal actions, and return an
  engine-offered `actionId`. It never implements game rules, and nothing under
  `harness/` may import from `games/`.

Everything runs locally: the engine plus local MLX models. The external simulator's
HTTP bot bridge was retired on 2026-11-11
([docs/simulator-bot-retirement.md](docs/simulator-bot-retirement.md)). Since
2026-12-04 Cody treats a v1alpha1 bot bridge as an option to explore alongside the
assistant work ([docs/simulator-bot-option-2026-12-04.md](docs/simulator-bot-option-2026-12-04.md)):
- Each step is its own approved scope and PR.
- The operator's guide and sample requests stay in the git-ignored
  `local/simulator-bot/`, never in a commit.
- Inside a sim match, the sim's offered actions are the authority, as the engine's are
  for local play.

**The game launched in 2026 and is in open beta.** No base model knows it; anything a
model appears to recall about Cyberpunk TCG is confabulated, and some terms invert
other games' conventions (only **ready** Units attack, only **spent** Units can be
attacked). The rules and cards move, so `data/` is a dated snapshot and every
measurement is against that snapshot.

## Commands

Use the Node version in `.nvmrc` (`nvm use`); the manual workflow uses the same one.

```bash
scripts/run_tests.sh --quick # static checks, unit suite, Python suites; no Docker
scripts/run_tests.sh         # full tier: adds build, diff check, deck rules, integration
scripts/run_tests.sh --only unit   # one step; --list names them
npm run hooks:install        # pre-push hook runs --quick (SKIP_LOCAL_VALIDATION=1 bypasses)
npm run validate:ui          # loopback console for the same runs

# The steps it runs, individually:
npm run typecheck && npm run lint && npm run validate:cards
npm test                     # ~1,375 unit tests, about a minute
npm run build
npm run test:integration     # needs TEST_MONGODB_URI
python scripts/test_cyberpunk.py && python scripts/test_harness_core.py
python scripts/test_engine_candidates.py && python scripts/test_engine_adapter.py
python scripts/test_policy_bot.py && python scripts/test_policy_mlx.py
python scripts/test_local_match.py   # full baseline games on the real engine worker
python scripts/test_audit_match_records.py   # replays match records on the engine worker
python scripts/test_local_prompt.py && python scripts/test_training_records.py
python scripts/test_validation_console.py && python scripts/test_play_app.py
python scripts/test_assistant_tools.py && python scripts/test_assistant_deck_tools.py
python scripts/test_assistant_loop.py && python scripts/test_assistant_ui.py
python scripts/test_assistant_eval.py && python scripts/test_assistant_retrieval.py
python scripts/test_tf_dataset.py   # rules-only true/false LoRA set: mutations, balance, leak guard
python scripts/test_engine_tf_items.py   # engine-verified legality items: replays labels on the engine
python scripts/test_engine_positions.py  # engine oracle position catalog: cache, stale checks, hidden info
python scripts/test_engine_check.py      # engine_check tool: verdicts recounted from the position index
python scripts/test_engine_scenario.py   # engine_scenario: step matcher and diffs on composed scenarios
python scripts/eval_engine_scenarios.py --check  # stage-1 quiz card scenarios on the engine (report current)
python scripts/eval_engine_check.py --check  # engine_check vs the engine on held-out positions (report current)
python scripts/test_engine_quiz.py       # held-out engine quiz: reserved seeds, isolation, same-name drop, balance
python scripts/check_deck_rules.py --negative-control
```

`scripts/run_tests.sh --list` is the authoritative list of steps. The Python suites
need `python -m pip install -r requirements.txt` (NumPy, FastAPI, Uvicorn, httpx);
model work on Apple Silicon adds `requirements-mlx-bot.txt`.

Tests use `node:test` through tsx, and the Python suites are plain scripts with asserts
(no pytest). Run a single TypeScript file with
`node --import tsx --test tests/<name>.test.ts`.

## Engine rules

- **Engine identity pins everything generated.** `scripts/engine-identity.ts` hashes
  `packages/domain/src`, `packages/engine/src`, `packages/wire/src`,
  `scripts/engine-worker.ts`, itself and `package-lock.json`. Editing any of these,
  including `npm install` changing the lockfile, makes every committed replay and
  schema stale. Bump the version string in that file for a deliberate runtime change.
- **Never hand-edit hashes or generated fixtures.** Regenerate with
  `npm run baseline:regenerate -- --preserved <last pre-change commit>` (about 40
  minutes; matrix traces go to `DEMO_MATRIX_TRACE_DIR`, default
  `/tmp/tcg-reboot-model-a-traces`). Ordinary replays are registered in
  `scripts/lib/replay-registry.ts`; `npm run replays:generate -- --check` names any
  that drifted. Then classify the
  diff: pin and legal-action-order changes are expected; changes to chosen actions,
  events or final states must be intended by the engine change. Commit the
  regeneration separately from the runtime change.
- **Cards enter only through reviewed admission.** Source text, API data and parser
  hints are evidence, never executable mechanics. Each admission explicitly authors an
  immutable `CardRevisionSnapshot` with its mechanics and execution scope, keeps
  admission gates exact and fail-closed, and adds no runtime dispatch on card names.
  Existing revisions, fixed Demo decks and pinned source evidence are never edited in
  place. Record each new batch in `docs/api-admission-batch-v<N>.md` and add it to
  `docs/README.md`.
- **Determinism is a feature.** No wall-clock time, unseeded randomness or
  hash-order-dependent selection in engine code; replays must survive reversed
  legal-action lists.

## Validation

Validation is local-first: GitHub runs nothing automatically.
`scripts/run_tests.sh` is the one entry point (`--quick` before every push, the full
default before asking for a merge; the full tier starts Docker for the integration
Mongo unless `--no-infra`). It has no path filters, skips or conditional steps, so
do not work around it. Every exact pass line, such as `all 91 tests passed`, lives in
the pin table at the top of that script; update the row when you add or remove a
Python test. `.github/workflows/manual-validation.yml` runs the same script on demand
only. A stale baseline is a real failure, fixed by regeneration. See
[docs/ci-validation.md](docs/ci-validation.md).

## AI harness rules

The data pipeline, all idempotent from `data/raw/` and needing no network except the
fetches:

```bash
python scripts/fetch_rules.py && python scripts/fetch_tournament_rules.py
python scripts/fetch_cards.py && python scripts/fetch_errata.py
python scripts/ingest.py && python scripts/build_cards.py && python scripts/build_errata.py
python scripts/chunk_corpus.py
```

- **Never re-fetch or re-ingest as a side effect of another task.** A snapshot refresh
  is its own change and moves `RULES_VERSION` in `games/cyberpunk/prompts.py` in the
  same commit. The Tournament Rules (`fetch_tournament_rules.py`, ids `TR 3.4.2`) are a
  second document with their own `TOURNAMENT_RULES_VERSION`; refreshing one never moves
  the other's date.
- **Errata override printed card text.** They come from the CMS API, not the rendered
  page. An erratum that joins no card, or joins the wrong one, is a hard error. Keep
  it that way.
- **272/272 deck agreement proves little**: every public deck is legal. Run
  `check_deck_rules.py --negative-control` after any change to `deckbuilding.py`.
- **An unknown keyword must break the build.** Add it to the vocabulary in
  `games/cyberpunk/markup.py`; do not let it classify silently.
- **A card's identity is its slug**, never its name; several cards share names.
- Scripts are CLIs (`argparse` with `description=__doc__`, a docstring explaining why).
  Read and write data with `harness.core.io.read_jsonl` / `write_jsonl_atomic`, refuse to
  shrink a corpus without `--force` via `guard_shrink`, and anchor paths on `REPO_ROOT`.
- **Never train on the eval set. Never silently change a measurement**: check
  `git diff --quiet` on `data/gold/` and `eval/runs/` before touching them, and say so
  if they change. Gold data means a person reviewed it.

[docs/ai-source/CLAUDE.legacy.md](docs/ai-source/CLAUDE.legacy.md) records the traps
this harness already fell into (weak fixtures, mutations that were not the bug, corpus
tests that cannot catch code bugs). Read it before changing the corpus or its tests.

## Chat assistant

The local chat assistant (`games/cyberpunk/assistant/`, chat page `games/cyberpunk/assistant_app.py`) answers rules
and card questions with Qwen3 native tool calling, run on the Mac through MLX.

- **The turn** (`loop.run_turn`) runs in this order:
  - Preload: rules search and card lookups, injected as earlier tool calls.
  - Engine probe (`_engine_probe`): a no-thinking step offering only the probe tool `engine_try`
    (`engine_template.py`). The model names the play, the card and the target, and code lays out the board for
    `engine_scenario`. It only runs when the preload looked up a card.
  - The answer, with thinking on.
  - Restriction check (`_verify_answer`): re-asks after a No-style answer.
  - Eval switches: `--no-engine-probe`, `--no-verify-restrictions`.
- **Every behaviour change bumps `ASSISTANT_PROMPT_VERSION`** in `loop.py`, with a dated comment saying why. The eval,
  prompt and UI suites assert the stamp.
- **The engine is the answer key for card questions.** The engine and composeScenario belong to the engine side;
  `engine_scenario.py` and `engine_template.py` only lay out boards and match steps to engine offers.
  `data/scenario/quiz-checks-v1.json` holds hand-written engine checks of quiz questions. It is eval-derived, so it
  never feeds a prompt.
- **Measure with `scripts/eval_assistant.py`, scoring every keyed question once per arm**
  ([docs/full-quiz-measure-2026-12-04.md](docs/full-quiz-measure-2026-12-04.md)):
  - Mixed quiz: all of `data/gold/quiz_mc_2026-11-13.jsonl` with `--pass-mark 53` (60 of its 64 questions are keyed).
  - Official test: all of `data/gold/official_basic_test.jsonl` (37 of 40 keyed).
  - Pass bar (Cody, 2026-12-11): at least 53 of 60 on the full keyed quiz (docs/full-quiz-measure-2026-12-04.md). Model
    size does not matter and speed is secondary: the default is the Qwen3.8-27B 8-bit.
  - The 40-question seeds are retired. An item gets the same answer in every sample, so seeds 1 to 3 were overlapping
    views of one answer set.
- **Compare arms only within one batch, and judge a change by where its flips land.**
  - Runs within one batch are deterministic. Identical prompts gave different answers on different days, so every
    batch carries its own baseline arm.
  - The version stamp alone flipped 13 of 97 keyed outcomes. A total difference under about 7 of 97 is noise unless
    the flips land on the questions the change touched.
  - Name the target questions before the run. Split the flips by whether the change touched the question's input.
  - Add a stamp-control arm (the baseline with only the stamp changed) when a change touches nearly every question,
    such as prompt text.
  - Results are dated docs (`docs/engine-probe-quiz-*.md`, `docs/*-quiz-*.md`).
- **Tried and dropped**, with no need to retry without a new reason:
  - LoRA fine-tuning;
  - a game-flow outline in the prompt (v6);
  - preload card demos (v10, off by default);
  - engine_check, which the model never calls on its own;
  - a research step after the probe (v22): 2 questions gained, 3 lost, so it is off by default since v23
    (`--research`; docs/research-step-results-2026-12-06.md).

## Model runs on the Mac

Models run only on Cody's Mac (M3 Max, 64 GB; Qwen3-8B 4-bit about 1.4 s per move). Cloud sessions cannot run them.

- Ask Cody before every model run, and check first that no other job (a model batch or an engine baseline
  regeneration) is using the Mac. Only one runs at a time.
- Never call the model server, including the assistant's check command, while a benchmark runs.
- Run a quiz batch from its own git worktree at the commit being measured, under `caffeinate` on AC power, with a
  status file that ends in `ALL DONE`. One arm (full quiz and official test, 104 questions) takes about 45 to 60
  minutes.
- `nvm use` for the pinned Node. Pass `PYTHON=.venv/bin/python` to `run_tests.sh`, because the default `python3`
  is Homebrew 3.15 without the requirements.
- An engine runtime change needs `npm run baseline:regenerate` (40 to 60 minutes on the Mac) before its PR.

## Working conventions

- Each area has one owner and one open PR at a time. The engine and composeScenario are one area; the assistant
  (prompt, probe, templates, eval runs) is another. Ask the owner of the other area for changes instead of editing
  its files.
- One PR per part of a task, from a `claude/*` branch to master, never stacked. Cody merges every PR. Pushing and
  opening PRs need his approval unless he has already given it for the task.
- `git reset`, `rebase`, `checkout`, `restore`, `clean`, `stash` and `rm` are denied in `.claude/settings.json`. Work
  around them (`git merge --ff-only origin/master` to catch up, a new commit to undo), never by another route.
- CI is local: GitHub runs nothing by itself. Run `scripts/run_tests.sh --quick` before calling a PR ready, and never
  dispatch a GitHub run or wait on a check unless Cody asks. A PR that adds or removes Python tests edits only its own
  pin rows in `scripts/run_tests.sh`. After a failure, rerun only the failing step (`--only`) while fixing it.
- Never edit `scripts/common.py`: frozen experiments pin its sha256. Never loosen an environment lock file.
- Every tool gets a UI; nothing lingers as a command-line-only command. Deck tools are format agnostic. The AI, not
  rules in code, judges which cards serve a strategy: code supplies every card fact, answers show which tools ran,
  and example prompts are tests, never hard-coded as the only paths.
- Write plans and status as dated documents (`docs/`, indexed in `docs/README.md`) rather than leaving them only in
  chat, so a later session can pick them up.

## Subagents and token use

The main session is the thinker: it plans, proposes scopes, decides every implementation step, writes the prompts,
reviews and commits. It does not read to build understanding.

| Role | Model | Does |
|---|---|---|
| Main session | Opus | Plans, scopes, decides steps, writes fully spelled-out prompts, reviews, commits |
| Explorer | Haiku | Reads one bounded area and reports patterns |
| Reasoning explorer | Sonnet (one at most, reason stated) | Replaces Haiku when the explorer must reason, not summarise |
| Coder | Sonnet | Carries out coding steps exactly as written; does not plan, design or choose syntax |
| Scoped reviewer | Opus | Reviews one approved scope |

1. The main session reads directly only a single file under about 200 lines that it is about to edit, or a diff it
   is about to commit. Repository files, plans, test output and logs otherwise go through explorers.
2. Give each Haiku explorer one bounded area: one module, one tool and its tests, one plan document, one UI page or
   one data folder. It reports function and file names with line numbers, data flow, conventions and open questions,
   briefly and with no pasted file bodies. Use the one Sonnet explorer only to trace a bug across modules or judge
   code against a spec, and say why.
3. From the reports, propose scopes (per issue, file or topic), each with one line on what its reviewer or coder
   covers. Show them to Cody and wait for his approval before starting any scoped agent.
4. After approval, coding goes to Sonnet agents with prompts that spell out the files, functions, step-by-step edits
   and the code to write. Run at most 2 coding agents at a time, and give each only the findings it needs.
5. Delegate only when writing the prompt and running the agent costs fewer tokens than doing the work; otherwise do
   it directly with no agents.
6. Show Cody the verbatim prompt of every agent before or with starting it. Prompts reused for several agents are
   shown once, with a note of which agents share them.

## Documentation

Reports in `docs/` are dated records; do not rewrite history in them. Update
`README.md`, this file, `docs/ci-validation.md` or `docs/README.md` when the thing they
describe changes, and give new milestones their own document.

## Commits

Commit on a feature branch, never on `master`, which only accepts PRs. Pushing,
opening or merging PRs, and any other outward-facing action need the user's approval
first.
