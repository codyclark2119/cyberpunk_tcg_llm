# Documentation index

Most documents here are **dated milestone records**. Each describes the engine as it
was when written, including engine versions, artifact hashes, test counts, and
sometimes one machine's paths. They are not rewritten afterwards, and a "current"
banner inside one means current as of its own date. For present behavior, the code,
tests and committed fixtures are authoritative; for the newest capabilities, read the
latest admission batch.

The PostgreSQL layer (deck, match and command-ledger adapters, SQL migrations,
`db:migrate`) was retired on 2026-11-11; no runtime path used it. Reports dated before
then that mention PostgreSQL, its migrations or the command ledger describe it as it
was.

## Start here

| Document | Purpose |
| --- | --- |
| [../README.md](../README.md) | Setup, commands and architecture |
| [../CLAUDE.md](../CLAUDE.md) | Working rules for the engine and the AI harness |
| [ci-validation.md](ci-validation.md) | What local validation (`scripts/run_tests.sh`) runs and why it never skips |
| [comprehensive-rules-refresh-2026-11-13.md](comprehensive-rules-refresh-2026-11-13.md) | 2026-11-13: Comprehensive Rules snapshot refreshed to `updated_at` 2026-10-29 (713 -> 733 nodes; Fight, Steal and Defeat moved into section 11); `scripts/diff_rules_snapshot.py` change report (56 added, 36 removed, 144 renumbered, 44 text-changed), expected-rules id fixes, quiz questions for review, retrieval recall before and after |
| [effect-sell-rule-2026-12-03.md](effect-sell-rule-2026-12-03.md) | 2026-12-03: engine `0.4.105-effect-sell-not-action`: an effect's sell (Bootleg Black Sapphire Show) no longer uses up the turn's Sell a Card action, per the reversed CR 11.12.2.2 of 2026-11-17; baselines changed only in pins and legal-action order |
| [comprehensive-rules-refresh-2026-12-04.md](comprehensive-rules-refresh-2026-12-04.md) | 2026-12-04: Comprehensive Rules snapshot refreshed to `updated_at` 2026-11-17 (733 nodes; one text change: 11.12.2.2 now says an effect's sell is not the Sell a Card action); the three artist-credit errata left out; frozen training sets verified from git history; lexical recall unchanged; the local hybrid index needs a rebuild |
| [tournament-rules-refresh-2026-12-04.md](tournament-rules-refresh-2026-12-04.md) | 2026-12-04: Tournament Rules snapshot refreshed to `updated_at` 2026-12-03 (87 -> 86 nodes): notetaking, sleeves, LGS finals prize splits, sideboarding (at least 40 cards, sideboard at most 7, 3 minutes), a 3-turn round-end, a penalty table (A.3), best-of-1 subsections removed; no gold key or expected-rule id change (Cody keeps the sideboard items at exactly 7); lexical recall unchanged |
| [tournament-rules-snapshot-2026-11-13.md](tournament-rules-snapshot-2026-11-13.md) | 2026-11-13: the official Tournament Rules (`updated_at` 2026-10-28, 87 nodes) added as a second, separately versioned rules document (`TR 3.4.2` ids) for the chat assistant; prompt `assistant-chat-v4`; retrieval recall before and after |
| [engine-scenario-checks-2026-11-24.md](engine-scenario-checks-2026-11-24.md) | 2026-11-24: stage 1 of plan section 7: one hand-written engine scenario per keyed card question (24 questions, 39 ids; `data/scenario/quiz-checks-v1.json`, never used in prompts or training) run by `scripts/eval_engine_scenarios.py`: 21 agree with the keys, 0 disagree, 2 out of reach (cost as a characteristic), 1 engine error (MaxTac observe, fixed for bundle 10); written with the keys in view, two scenarios revised after a first run |
| [engine-scenario-tool-2026-11-24.md](engine-scenario-tool-2026-11-24.md) | 2026-11-24: plan section 7, PR 4: `engine_scenario` becomes an assistant tool (prompt `assistant-chat-v9`): short setups with engine-accepted filler Legends, a trimmed report for the model, an "engine scenario" badge and side panel on the chat page, the Tools-tab form, and `eval_assistant.py --no-engine-scenario`; no model run yet |
| [engine-scenario-quiz-2026-11-25.md](engine-scenario-quiz-2026-11-25.md) | 2026-11-25: stage 2 of plan section 7, Mac runs of prompt v9: with engine_scenario offered the 8B scores 35/35/36 on quiz seeds 1-3 (first pass of the 35/40 bar) and 31/37 on the official set, vs 29/32/31 and 29/37 with `--no-engine-scenario`; the model made 0 tool calls, so the gain comes from the prompt text, not from engine answers; all 14 quiz flips go one way, a stamp-variant check is the next step |
| [engine-scenario-quiz-noise-2026-11-25.md](engine-scenario-quiz-noise-2026-11-25.md) | 2026-11-25: v9 rerun with only the version stamp changed (`assistant-chat-v9b`): 32/32/35 on quiz seeds 1-3 (mean 33.0, against 35.3 for v9 and 30.7 without the tool) and 32/37 official; the 35/40 pass does not hold, a smaller gain from the tool text does; still 0 tool calls |
| [preload-card-demos-2026-11-25.md](preload-card-demos-2026-11-25.md) | 2026-11-25: prompt `assistant-chat-v10`: the preload plays each linked card (up to 2 Units, Programs or Gear) once on a fixed engine board and sends the result as an `engine_scenario` demo, in its own 3,500-character budget; all 109 playable admitted cards demo cleanly; `eval_assistant.py --no-preload-demos`; quiz effect not yet measured |
| [preload-card-demos-quiz-2026-11-25.md](preload-card-demos-quiz-2026-11-25.md) | 2026-11-25: Mac runs of prompt v10: with card demos the 8B scores 28/32/30 on quiz seeds 1-3 and 28/37 official, against 32/34/33 and 29/37 with `--no-preload-demos`; every lost item had a demo the model read as evidence about the question; still 0 tool calls. Demos off by default since `assistant-chat-v11` |
| [engine-probe-quiz-2026-12-02.md](engine-probe-quiz-2026-12-02.md) | 2026-12-02: Mac runs of prompt v13 (engine probe #110, restriction check #111): 29/32/32 and 29/37 official with or without the probe, since all 68 probe scenarios were rejected; the restriction check fixed 2 answers and broke none. Prompt v14 normalizes single-reading scenario slips: 78 of 123 recorded probe calls now reach the engine |
| [engine-probe-quiz-v14-2026-12-02.md](engine-probe-quiz-v14-2026-12-02.md) | 2026-12-02: Mac runs of prompt v14: 33/35/35 and 31/37 official with the probe, 34/36/35 and 29/37 without; 33 of 93 probe calls reached the engine but 30 stopped at their first step. Same prompts gave different answers across the 12-01 and 12-02 batches, so compare arms only within one batch |
| [engine-probe-quiz-v16-2026-12-03.md](engine-probe-quiz-v16-2026-12-03.md) | 2026-12-03: Mac runs of prompt v16 (board templates, engine_try): 33/34/36 and 33/37 official with the probe, 34/35/36 and 33/37 without; 57 of 71 probe calls reached the engine and 42 played every step, yet the score did not move. Two template rejection causes (INVALID_GIG on rival-turn Gig targets, Legends named as PLAY) and the misses by cause |
| [engine-probe-quiz-v17-2026-12-04.md](engine-probe-quiz-v17-2026-12-04.md) | 2026-12-04: Mac A/B of prompt v16 against v17 (double-Gig fix, #128) on the refreshed rules: v16 31/33/34 and 29/37 official, v17 32/33/35 and 30/37; the fix removed both INVALID_GIG rejections and changed no answer; the version stamp alone flipped 19 of 160 item-runs (net +3). Leads: Legends named as PLAY, plays in the rival's turn |
| [engine-probe-quiz-v18-2026-12-04.md](engine-probe-quiz-v18-2026-12-04.md) | 2026-12-04: Mac A/B of prompt v17 against v18 (Legend readings, #130): v17 32/33/35 and 30/37 official, v18 34/35/36 and 31/37; the five Legend PLAY questions went from 2 of 8 item-runs right to 8 of 8, and other flips netted 0; the v17 arm repeated the morning batch word for word; most remaining misses are rule questions with no probe call |
| [preload-sibling-rules-2026-12-04.md](preload-sibling-rules-2026-12-04.md) | 2026-12-04: the rules-question misses in the v17/v18 Mac runs: three never-answered questions lacked the rule that settles them while the search found its neighbour (5.7.2, 10.12, 11.27.2); prompt v19 adds up to three short sibling rules after the other implied rules, reaching all three with the rest of the preload byte-identical and draft coverage unchanged (0.762) |
| [preload-sibling-quiz-2026-12-04.md](preload-sibling-quiz-2026-12-04.md) | 2026-12-04: Mac A/B of prompt v18 against v19 (sibling rules in the preload, #132): v18 34/35/36 and 31/37 official, v19 31/34/33 and 30/37; three target questions turned right on the sibling rule they lacked, but siblings went to 117 of 160 item-runs and 12 flips went wrong against 4 right; recommends siblings off by default; v18 repeated word for word |
| [full-quiz-measure-2026-12-04.md](full-quiz-measure-2026-12-04.md) | 2026-12-04: every keyed question once per arm (60 mixed, 37 official) for v20 and a stamp-only control v20b: 81/97 and 84/97; the stamp alone flipped 13 of 97 outcomes and rewrote most answers, so one-pair differences under about 7 of 97 are noise; 74 questions always right, 8 always wrong, 15 move with the stamp; proposes full-set scoring, flip attribution, a stamp-control arm for prompt-wide changes, and a 53 of 60 pass bar |
| [answer-voting-2026-12-05.md](answer-voting-2026-12-05.md) | 2026-12-05: step-back analysis of the misses (mostly sent rules misread; right and wrong runs saw the same input; greedy decoding against Qwen3's model card; a 3-run majority would score 85/97) and prompt v21: optional seeded sampling (`qwen3-thinking`) and `--votes N` answer voting in the eval and Eval form, default runs unchanged; plan for a greedy against voted batch |
| [answer-voting-results-2026-12-05.md](answer-voting-results-2026-12-05.md) | 2026-12-05: Mac batch of v21, greedy against `--sampler qwen3-thinking --votes 3` on the full mixed quiz and the official test: greedy 80/97 (50/60, 30/37), voted 82/97 (51/60, 31/37) in about three times the time, single samples 79, 82 and 77; 8 flips, net +2, within noise; all three votes wrong on 9 questions; proposes greedy stays the default and scope 2 runs greedy |
| [larger-models-2026-12-05.md](larger-models-2026-12-05.md) | 2026-12-05: Mac batch of v21, greedy with `--max-tokens 8192`, on the full mixed quiz and the official test: 8B 80/97 (50/60), 35B-A3B 82 (52), 80B thinking 81 (51; no tools or probe), 27B 8-bit 87 (54/60, the only one over the bar, 10 flips gained against 3 lost, about 4 min per question). The 27B researches with tools in the answer step and the 8B does not. Cody dropped the 80B on 2026-12-06 |
| [plan-engine-first-2026-12-05.md](plan-engine-first-2026-12-05.md) | 2026-12-05: plan from a step-back review, four scopes approved by Cody: larger models (three downloaded), the engine answering more through `engine_template.py`, a held-out engine-built quiz in `data/engine_quiz/` (valid within the rules, sample-reviewed, never gold), and an ISMCTS opponent bot outside `packages/engine`; survey findings on models, `composeScenario`, engine-verified items and engine speed |
| [research-step-2026-12-06.md](research-step-2026-12-06.md) | 2026-12-06: plan for prompt v22, a no-thinking research step after the engine probe that offers `search_rules` or `get_rule` once and injects only rules not already sent (at most 3), so the 8B can look rules up as the 27B did; measured as `--no-research` against the default in one batch, so every flip traces to the step |
| [research-step-results-2026-12-06.md](research-step-results-2026-12-06.md) | 2026-12-06: the v22 batch, `--no-research` against the default on the 8B: mixed quiz 45 and 45 of 60, official 31 and 30 of 37. The step injected rules on 39 of 104 questions and flipped 2 to right and 3 to wrong; it found 10.12 and 10.13 once but never 5.7.2. Off by default from v23 (`--research` turns it on) |
| [27b-4bit-quiz-2026-12-06.md](27b-4bit-quiz-2026-12-06.md) | 2026-12-06: Mac batch of v23, greedy with `--max-tokens 8192`: the 27B 4-bit scored 50/60 and 29/37 (79), against the in-batch 8B's 46 and 30 (76) and the 8-bit's 87 in the larger-models batch. It answers as accurately as the 8-bit (95% of answered) but left 14 unanswered, mostly greedy thinking loops at the token limit, and took 268 s a question, no faster than the 8-bit |
| [engine-scenario-2026-11-21.md](engine-scenario-2026-11-21.md) | 2026-11-21: `composeScenario` worker op (plan section 7): one exact position at the active seat's MAIN step from a public description (field Units and Gear, Legends by face, hand, trash, deck top, Gigs, Eddies); every card admitted as in `createGame`, the deck completed to a legal CONSTRUCTED composition, structured refusals with paths; `EngineWorker.compose_scenario` |
| [engine-quiz-2026-12-05.md](engine-quiz-2026-12-05.md) | 2026-12-05: held-out engine quiz v1 (`scripts/build_engine_quiz.py`, `data/engine_quiz/`): 396 Yes/No questions from 12 seeded Demo games under the `engine-quiz-v1` prefix, labelled by the engine, five legality classes balanced per class, leak guard 0, a same-name filter (5 dropped), 40 rows re-verified; never gold; a 20-question review sample awaits Cody before it counts in a measurement |
| [engine-oracle-eval-2026-11-15.md](engine-oracle-eval-2026-11-15.md) | 2026-11-15: `engine_check` held-out eval (`scripts/eval_engine_check.py`) on 309 positions from seed prefix `engine-oracle-eval-v1`: 5,743 questions, 0 settled verdicts wrong, 91.5% settled after adding the `affordable` and `sold_this_turn` filters; `eval_assistant.py --no-engine-check` for the quiz comparison; Mac quiz runs: the model never called the tool (27/30/31 with it, 28/31/31 without, v7 32/33/34), and a one-character prompt-stamp change alone moved scores by 2-4 |
| [local-match-audit.md](local-match-audit.md) | 2026-11-14: match record auditor (`scripts/audit_match_records.py`): replays each record on the running engine worker; stale engine identity, non-offered actionIds, state/final hash mismatches and fallbacks recorded as model choices are reported per record and in total, non-zero exit on any; the play UI's "Audit" tab |
| [local-strength-eval.md](local-strength-eval.md) | 2026-11-12: local strength eval (`scripts/eval_local_strength.py`): N matches per model configuration against the baseline on the same seeds, both seats; win rate with a 95% Wilson interval, agreement, fallbacks, latency, tokens; resumable; prompt v3/v4 selectable; the play UI's "Strength" tab |
| [local-match-records-v3.md](local-match-records-v3.md) | 2026-11-12: match records v3 (model path and revision per seat, chosen index, baseline pick and agreement, raw output and tokens) and optional TrainingPosition/TrainingAttempt logging from local matches (`--training-dir`) |
| [training-record-migration.md](training-record-migration.md) | 2026-11-12: Python reader/writer and match-logging hook for the TS training records (`harness/core/training_records.py`); plan for moving the gold store onto TrainingPosition |
| [local-prompt-v4.md](local-prompt-v4.md) | 2026-11-12: gameplay prompt `local-choice-v4` adds a card reference (type, cost, power, tags, keywords, trimmed rules text from the engine content bundle) for every card the acting seat can see; sizes before and after; the play UI's "Prompt size" tab |
| [local-prompt-v3.md](local-prompt-v3.md) | 2026-11-11: compact gameplay prompt (`local-choice-v3`), about a third of v2's size with every visible fact kept; `scripts/measure_prompt_size.py` |
| [local-time-budget.md](local-time-budget.md) | 2026-11-11: local decision budget (10 s default, `--budget-ms`), late model answers drained instead of cascading, failure codes in match records |
| [local-play-ui.md](local-play-ui.md) | 2026-11-11: local play UI: play a bot, launch bot-vs-bot jobs, browse match records |
| [local-match-runner.md](local-match-runner.md) | 2026-11-11: local bot-vs-bot match runner on the engine, its match record and CLI |
| [search-bot-design-2026-12-05.md](search-bot-design-2026-12-05.md) | 2026-12-05: in-process engine speed (`scripts/bench-engine-playouts.ts`, outside the engine identity): 41 actions/s on an idle Mac, 2.9 s per random Demo game, about 80% of the time in `validateState`; design for a search opponent outside `packages/engine`: determinisations from `observe` with the seed replaced and an invariance test (route 1, Cody: the runner hands the bot the true state), flat Monte Carlo with a public-feature evaluation on today's engine, ISMCTS after a validated-state fast path (an engine-owner request), win rate against `baseline_action_id` over 200 seat-alternating matches, a Node bot process and a play UI option |
| [simulator-bot-option-2026-12-04.md](simulator-bot-option-2026-12-04.md) | 2026-12-04: Cody reopens a v1alpha1 simulator bot bridge as an option to explore: the contract in short, the two guide revisions (registration only differs), the example request checked against today's policy layer (parses; no HTTP layer, raw snapshot rendering, no card-id mapping, a possible rules difference), and steps B and C; operator material stays in the git-ignored `local/simulator-bot/` |
| [simulator-bot-retirement.md](simulator-bot-retirement.md) | 2026-11-11: external simulator HTTP bridge retired; what remains of the local policy layer |
| [simulator-bot.md](simulator-bot.md) | Retired record: external simulator v1alpha1 service, baseline policy and model integration boundary |
| [local-mlx-bot.md](local-mlx-bot.md) | Apple Silicon model download, local inference, latency benchmark and adapter loading (written for the retired bridge) |
| [migration/cyberpunk_tcg_ai-import.md](migration/cyberpunk_tcg_ai-import.md) | How the AI repository was merged in, and the authority boundary |

## Card admission

Cards reach the engine only through an explicit, reviewed admission. Batches V1–V3
were recorded in their pull requests (#4, #7, #8); later batches have documents here.

| Batch | Card | Documents |
| --- | --- | --- |
| Candidate review tooling | — | [engine-candidate-admission.md](engine-candidate-admission.md) |
| Coverage inventory (2026-11-14) | all 151 | [card-coverage-inventory.md](card-coverage-inventory.md): which cards are executable, the mechanic families the rest need, recommended order, open rules questions (`npm run coverage:cards`, play UI "Coverage" tab) |
| Constructed games (2026-11-14) | reviewed pool | [constructed-format.md](constructed-format.md): the engine already plays CONSTRUCTED; two reference 40-card decks, deck files as setups in the runner, auditor and play UI |
| Reviewed union (2026-11-15) | 39 | [reviewed-union-2026-11-15.md](reviewed-union-2026-11-15.md): every reviewed card in one content bundle; coverage now 39/151; constructed games can use all 39 |
| V4 (2026-09-17) | Japantown Jonin | [contract](api-admission-batch-v4.md), [implementation status](api-admission-batch-v4-implementation-status.md), [validation](api-admission-batch-v4-validation.md) |
| V5 (2026-09-18) | Detonate | [contract](api-admission-batch-v5.md), [implementation status](api-admission-batch-v5-implementation-status.md), [baseline completion runbook](api-admission-batch-v5-baseline-completion.md) |
| V8 (2026-11-17) | Offduty Malfini, Modded Muramasa, MaxTac Squadron | [shared spend and ready effects](api-admission-batch-v8.md); coverage 45/151 |
| V9 (2026-11-17) | Sandevistan, Modded Kusanagi, Don't Fear the Reaper | [end-turn Gear ready, return to hand, mass spend](api-admission-batch-v9.md); coverage 48/151 |
| V10 (2026-11-17) | Adam Smasher: Metal Over Meat, Jacked-in Voodoo Boy | [defeat all other Units, Program-play attack ban](api-admission-batch-v10.md); coverage 50/151 |
| V11 (2026-11-18) | Octant, Trauma Team Operatives, MaxTac Heavy | [self play-cost reductions](api-admission-batch-v11.md); coverage 53/151 |
| V12 (2026-11-18) | Bonnie and Clyde, Live with the Aftermath | [optional second defeat, each-player defeat](api-admission-batch-v12.md); coverage 55/151 |
| V13 (2026-11-18) | Screw: Lovelorn Fool | [Defeated trash-to-hand return](api-admission-batch-v13.md); coverage 56/151 |
| V14 (2026-11-18) | All Is Lost | [trash 3, return a Unit among them](api-admission-batch-v14.md); coverage 57/151 |
| V15 (2026-11-18) | Les Élémens, Unlikely Bond | [bottom-deck Units](api-admission-batch-v15.md); coverage 59/151 |
| V16 (2026-11-18) | Carnage at the Colosseum, Zetatech Berserk | [play-cost reduction on a Program and a Gear](api-admission-batch-v16.md); coverage 61/151 |
| V17 (2026-11-18) | La Llorona: Ghost of the Past, Augmented Negotiators | ["When this Unit uses Blocker" triggers](api-admission-batch-v17.md); coverage 63/151 |
| V18 (2026-11-19) | Adam Smasher: Ender of Legends | [Go Solo Legend with a Play defeat](api-admission-batch-v18.md); coverage 64/151 |
| V19 (2026-11-19) | Sketchy Ripper | [Attack-trigger Gear search](api-admission-batch-v19.md); coverage 65/151 |
| V20 (2026-11-19) | Hacked Corpo, Valentino Street Racer | [Play trash-3 Program pick and Adrenaline grant](api-admission-batch-v20.md); coverage 67/151 |
| V21 (2026-11-19) | Chrome Fang, Westbrook Netrunner | [Play steal restrictions until your next turn](api-admission-batch-v21.md); coverage 69/151 |
| V22 (2026-11-19) | Pacifica Netrunner, Memory Relapse | [Ready locks until your next turn](api-admission-batch-v22.md); coverage 71/151 |
| V23 (2026-11-19) | MaxTac AV | [Optional Gig swap](api-admission-batch-v23.md); coverage 72/151 |
| V24 (2026-11-19) | Maelstrom Goons | [Steal triggers: equipped rival discard](api-admission-batch-v24.md); coverage 73/151 |
| V25 (2026-11-19) | Wraith Marauders | [Steal trigger: ready a Unit matching the stolen Gig](api-admission-batch-v25.md); coverage 74/151 |
| V26 (2026-11-19) | 6th Street Recruits | [Friendly d6 steal: increase a Gig by up to 6](api-admission-batch-v26.md); coverage 75/151 |
| V27 (2026-11-19) | V: Roamer of the Badlands | [Steal trigger: increase the stolen Gig; end-of-turn draw](api-admission-batch-v27.md); coverage 76/151 |
| V28 (2026-11-19) | Jackie Welles: Ride or Die Choom | [Power and draw counted from friendly Gig parity](api-admission-batch-v28.md); coverage 77/151 |
| V29 (2026-11-19) | Pepe Najarro: Working Doubles | [Value-pair condition: ready up to 2 MERC Legends](api-admission-batch-v29.md); coverage 78/151 |
| V30 (2026-11-19) | Sandayu Oda: Hanako's Guardian | [Spend a rival Unit per value-pair; attack rival Units the turn it's played](api-admission-batch-v30.md); coverage 79/151 |
| V31 (2026-11-19) | Caliber: Totentanz's Top Dog | [{Play} defeat by cost; {Defeated} rival discard, 1 more on a Gig match](api-admission-batch-v31.md); coverage 80/151 |
| V32 (2026-11-20) | Placide: Voodoo Sentinel | [{Play}/{Attack} may discard a Program, then bottom-deck a rival Unit](api-admission-batch-v32.md); coverage 81/151 |
| V33 (2026-11-20) | Maman Brigitte: Spirit of Death | [{Play} may discard 2 Programs, then bottom-deck a rival unequipped Unit](api-admission-batch-v33.md); coverage 82/151 |
| V34 (2026-11-20) | Heywood Ripperdoc | [{Play} may defeat any Gear, draw 1 on a cost/Gig match](api-admission-batch-v34.md); coverage 83/151 |
| V35 (2026-11-20) | Hanako Arasaka: In a Gilded Cage | [{Play} search the top 4, take any costing a friendly Gig's value](api-admission-batch-v35.md); coverage 84/151 |
| V36 (2026-11-20) | Three Mouths One Desire | [Program search: add 1, plus 1 more per friendly min Gig](api-admission-batch-v36.md); coverage 85/151 |
| V37 (2026-11-20) | Peace Offering | [Program: optionally set a Gig to another Gig's value, then value-pair draw](api-admission-batch-v37.md); coverage 86/151 |
| V38 (2026-11-20) | Saul Bright: Stormrider | [Other attacking friendly Units +2; end of turn ready up to 3 friendly Units](api-admission-batch-v38.md); coverage 87/151 |
| V39 (2026-11-20) | Adrenaline Converter | [Gear: host has Adrenaline while a Rival controls 2 more Gigs](api-admission-batch-v39.md); coverage 88/151 |
| V40 (2026-11-20) | Rogue Amendiares: Preem Solo | [Go Solo Legend: a friendly Legend's even steal draws 1, an odd one makes a Rival discard 1](api-admission-batch-v40.md); coverage 89/151 |
| V41 (2026-11-20) | Sasha Yakovleva: Won't Let You Down | [Go Solo Legend: {Attack} reveal the top card into hand for its cost in power; {Defeated} a Rival discards 1](api-admission-batch-v41.md); coverage 90/151 |
| V42 (2026-11-20) | Misty Olszewski: Mender of Broken Spirits | [Unit that can't attack; at its turn's end, name a type and reveal the top card: a match goes to hand and readies 1 Eddie, anything else is trashed](api-admission-batch-v42.md); coverage 91/151 |
| V43 (2026-11-20) | Mox Inciters | [Blocker Unit: {Play} a chosen rival Unit must attack next turn if it can](api-admission-batch-v43.md); coverage 92/151 |
| V44 (2026-11-20) | Pyramid Song | [Modal Program: choose -5 power to a rival Unit or bottom-deck a rival Unit with power 0; both with a friendly min d4](api-admission-batch-v44.md); coverage 93/151 |
| V45 (2026-11-20) | Bootleg Black Sapphire Show | [Program: sell the top card of your deck by effect; draw 2 with an even and an odd friendly Gig](api-admission-batch-v45.md); coverage 94/151 |
| V46 (2026-11-20) | Safety Override | [Quick Program: the next time a friendly Unit loses a fight this turn, defeat the opposing rival Unit after the fight](api-admission-batch-v46.md); coverage 95/151 |
| V47 (2026-11-20) | Appetite for Destruction | [Program: the next time a friendly Unit wins a fight by 3+ power this turn, it also steals a Gig after the fight](api-admission-batch-v47.md); coverage 96/151 |
| V48 (2026-11-20) | The Relic: Experimental Biochip | [Gear: when its host is defeated, play another trash Unit for free, then bottom-deck the host; the first free play, and fixes to V46/V47](api-admission-batch-v48.md); coverage 97/151 |
| V49 (2026-11-20) | Rogue Amendiares: Queen of the Afterlife | [Unit: a paid Quick activation (a rival Unit loses this Unit's power), also as a reaction, and a first below-power steal trigger](api-admission-batch-v49.md); coverage 98/151 |
| V50 (2026-11-20) | Yorinobu Arasaka: Steel Dragon | [Unit: an optional {Play} free play of a cost-4 Unit from hand or trash that can attack rival Units this turn, and a first-ARASAKA-defeat draw](api-admission-batch-v50.md); coverage 99/151 |
| V51 (2026-11-20) | Maelstrom Zealots | [Unit: "when this Unit loses a fight, defeat the opposing rival Unit", the first printed fight-lost trigger](api-admission-batch-v51.md); coverage 100/151 |
| V52 (2026-11-20) | Johnny Silverhand: Never Stop Fighting | [Unit: readies on its first fight win each turn and wins all fights against CORPO Units, the first effect-decided fight winner](api-admission-batch-v52.md); coverage 101/151 |
| V53 (2026-11-20) | Viktor Vektor: Drop Your Illusions | [Unit: your first CYBERWARE Gear each turn costs 3 less, the first cost reduction given to other cards](api-admission-batch-v53.md); coverage 102/151 |
| V54 (2026-11-20) | Towerfall | [Program: choose one, or both with less Street Cred; -5 power to all rival Units, bottom-deck all rival power-0 Units](api-admission-batch-v54.md); coverage 103/151 |
| V55 (2026-11-20) | Gilded Matón | [Unit: {Play} may defeat a friendly Gear, then a rival Unit with cost 3 or less, the first "if you do" second defeat](api-admission-batch-v55.md); coverage 104/151 |
| V56 (2026-11-20) | Riot Shield | [Gear: host {Blocker}; Rivals pay +2 €$ to use {Go Solo}, the first cost change for another player](api-admission-batch-v56.md); coverage 105/151 |
| V57 (2026-11-20) | Take Control | [Quick Program: a rival Unit steals 1 fewer Gig this turn, draw 1 if it is an AI, DRONE or VEHICLE](api-admission-batch-v57.md); coverage 106/151 |
| V58 (2026-11-20) | Synapse Burnout | [Quick Program: a friendly Unit has +1 power per friendly face-up Legend while fighting this turn, the first fight-only power](api-admission-batch-v58.md); coverage 107/151 |
| V59 (2026-11-20) | Hanako Arasaka: Daughter of the Emperor | [Legend: {Spend} swap a friendly Gig with a rival Gig; draw 1 per value-pair at the start of your turn, the first Legend {Spend} ability and start-of-turn effect](api-admission-batch-v59.md); coverage 108/151 |
| V60 (2026-11-21) | Wakako Okada: Peace and Harmony, Dexter DeShawn: Off the Grid | [Legends: {Call} choose one (power -2 or +2, or Draw 1); {Spend} decrease or increase a Gig by up to 2, the first modal Call](api-admission-batch-v60.md); coverage 110/151 |
| V61 (2026-11-21) | Muamar Reyes: El Capitán | [Legend: {Call} choose one (a friendly Unit can't be defeated in a fight this turn, or Draw 1); {Spend} adjust a Gig by 1](api-admission-batch-v61.md); coverage 111/151 |
| V62 (2026-11-21) | Padre: Man of the Cross | [Legend: {Call} choose one (spend a rival Unit, or Draw 1); {Spend} set a Gig to another player's Gig value](api-admission-batch-v62.md); coverage 112/151 |
| V63 (2026-11-21) | Evelyn Parker: Beautiful Enigma | [Legend: ready 1 Eddie when a friendly CORPO or GANGER Unit steals; 1 €$, {Spend} a rival Unit must attack next turn](api-admission-batch-v63.md); coverage 113/151 |
| V64 (2026-11-21) | Nadia: Fighting Through Grief | [Unit: can attack a Rival's Gig area the turn it's played if that Rival controls more Gigs](api-admission-batch-v64.md); coverage 114/151 |
| V65 (2026-11-21) | Valentino Guerrera | [Unit: can attack ready Blockers while its controller has more Street Cred than a Rival; an attacked Blocker cannot block itself](api-admission-batch-v65.md); coverage 115/151 |
| V66 (2026-11-21) | Panam Palmer: Strength Through Family | [Unit: free Calls in its controller's turn; {Attack} discard 1, then draw 1 per friendly face-up Legend](api-admission-batch-v66.md); coverage 116/151 |
| V67 (2026-11-21) | Gorilla Arms | [Gear: the host's first steal each turn also steals a rival Gig whose value no friendly Gig shares](api-admission-batch-v67.md); coverage 117/151 |
| V68 (2026-11-21) | Viktor Vektor: You Might Feel a Little Pinch | [{Play}: play a Cyberware Gear with cost 2 or less from trash for free onto another friendly Unit](api-admission-batch-v68.md); coverage 118/151 |
| V69 (2026-11-21) | NetWatch Netdriver | ["When spent" triggers at every spend (rules 3.7, 10.16.1.1 settle Q8); Gear: the host's spend draws 1](api-admission-batch-v69.md); coverage 119/151 |
| V70 (2026-11-21) | Tetratronic Rippler | [Gear: when the host is spent, privately look at the top card and may trash it](api-admission-batch-v70.md); coverage 120/151 |
| V71 (2026-11-21) | Zetatech Faceplate | [Gear: when the host is spent, adjust a Gig by up to 1, then draw 1 with 3 different friendly values](api-admission-batch-v71.md); coverage 121/151 |
| V72 (2026-11-21) | Rita Wheeler: No Stupid Questions | [Blocker Unit: her first spend each turn draws 1, then discards 1](api-admission-batch-v72.md); coverage 122/151 |
| V73 (2026-11-21) | V: Streetkid | [Go Solo Legend: {Call} trash 3, then add a BRAINDANCE Program from your trash](api-admission-batch-v73.md); coverage 123/151 |
| V74 (2026-11-21) | Goro Takemura: Vengeful Bodyguard | [Legend {Quick} Blocker grant (+1 with a value pair) and friendly Blocker-used may discard, then draw](api-admission-batch-v74.md); coverage 124/151 |
| V75 (2026-11-21) | Dum Dum: Maelstrom Triggerman | [Legend {Call} may defeat a friendly Gear (draw 2, else 1) and {Quick} +1 power per equipped Gear](api-admission-batch-v75.md); coverage 125/151 |
| V76 (2026-11-25) | Judy Álvarez: Braindance Maestro | [Legend trigger on playing a BRAINDANCE Program (+1 power) and {Spend} trash the top card, may add a Program](api-admission-batch-v76.md); coverage 126/151 |
| V77 (2026-11-25) | Fool on the Hill | [Program revealing the top 2; a Rival chooses hand, or trash and draw 2](api-admission-batch-v77.md); coverage 127/151 |
| V78 (2026-11-25) | Shattered Memories | [Program discarding both hands; each player may draw 5, and a total matching a friendly Gig draws 2](api-admission-batch-v78.md); coverage 128/151 |
| V79 (2026-11-25) | Gunpoint Diplomacy | [Program giving a friendly Unit +3 power and a next attack on ready Units; with less Street Cred a Rival picks one](api-admission-batch-v79.md); coverage 129/151 |
| V80 (2026-11-25) | Johnny Silverhand: Rocking Renegade | [Legend {Spend}: a friendly Unit may attack spent rival Units the turn it's played, +2 power if ROCKER; cost -1 per friendly 8+ Gig](api-admission-batch-v80.md); coverage 130/151 |
| V81 (2026-11-25) | Kerry Eurodyne: Axe, Attitude, Audience | [Legend roll riders: may reroll the rolled-in Gig once; a kept min or max draws 1 (3 on a d20)](api-admission-batch-v81.md); coverage 131/151 |
| V82 (2026-11-25) | Panam Palmer: Nomad Cavalry | [Legend {Spend}: move its Gear to an unequipped friendly Unit and ready it; at turn end ready all equipped if 5 or more](api-admission-batch-v82.md); coverage 132/151 |
| V83 (2026-11-25) | Nocturne Op55 N1 | [Modal Program: 1 €$ with an empty fixer area; draw 2, a Unit can't attack until your next turn, or a friendly Go Solo -2 this turn](api-admission-batch-v83.md); coverage 133/151 |
| V84 (2026-11-25) | Tyger's Whisper | [Free Call from a {Play}; the Legend's {Call} resolves after the action](api-admission-batch-v84.md); coverage 134/151 |
| V85 (2026-11-25) | Chrome Reverie | [Program: a rival Unit can't attack until your next turn, then a free Call with a min Gig](api-admission-batch-v85.md); coverage 135/151 |
| V86 (2026-11-25) | T-Bug: Amateur Philosopher | [{Defeated}: look at all face-down Legends, then a free Call, in either player's turn](api-admission-batch-v86.md); coverage 136/151 |
| V87 (2026-11-25) | Arasaka Emergency Radioport | [When spent: look at a face-down Legend, Call it free if ARASAKA or Go Solo](api-admission-batch-v87.md); coverage 137/151 |
| V88 (2026-11-25) | Meredith Stout: Stone Cold Corpo | [+2 power fighting a Legend; a trash card back when a Rival adjusts or swaps your Gigs](api-admission-batch-v88.md); coverage 138/151 |
| V89 (2026-11-25) | Deadman Transmitter | [Defeat replacement: the Gear is defeated instead of its host](api-admission-batch-v89.md); coverage 139/151 |
| V90 (2026-11-25) | Cyberpsychosis | [End-of-turn defeat of an equipped Unit that steals or fights](api-admission-batch-v90.md); coverage 140/151 |
| V91 (2026-11-25) | El Sombrerón: La Venganza Lenta | [Paying 2 €$ inside an attack trigger for a max Gig's power](api-admission-batch-v91.md); coverage 141/151 |
| V92 (2026-11-25) | River Ward: Detective on the Hunt | [A {Quick} free hand-Gear play and a friendly equipped-defeat search](api-admission-batch-v92.md); coverage 142/151 |
| V93 (2026-11-25) | The Heist | [Trash 4, add a Gear, or play it free from the trash when its cost matches a Gig](api-admission-batch-v93.md); coverage 143/151 |
| V94 (2026-11-25) | Alt Cunningham: Soulkiller Architect | [A paid {Spend} that plays a Program from the trash, then bottom-decks it](api-admission-batch-v94.md); coverage 144/151 |
| V95 (2026-11-25) | Judy Álvarez: Nothing to Doubt | [A paid {Spend} that reveals the top card to play for free or add to hand](api-admission-batch-v95.md); coverage 145/151 |
| V96 (2026-11-26) | We Gotta Live Together | [A conditional 3 €$ cost, then up to 2 Units with cost 3 or less played free from the trash](api-admission-batch-v96.md); coverage 146/151 |
| V97 (2026-11-26) | Lizzy Wizzy: Delicate Weapon | [A {Play} that queues a cheap hand or trash Program, played free after the batch and bottom-decked](api-admission-batch-v97.md); coverage 147/151 |
| V98 (2026-11-26) | Overwatch: Panam's Gift | [A Gear whose host inherits a paid {Quick} discard, then a defeat bounded by the discarded card's cost](api-admission-batch-v98.md); coverage 148/151 |
| V99 (2026-11-26) | Alt Cunningham: Mother of Daemons | [A draw when a friendly equipped Unit or Legend is spent, and a discard that stops a rival Unit's steal](api-admission-batch-v99.md); coverage 149/151 |
| V100 (2026-11-26) | Jackie Welles: Mama's Favorite | [An optional paid replacement of a friendly Unit's defeat by a Legend's](api-admission-batch-v100.md); coverage 150/151 |
| V7 (2026-11-15) | Royce: Don't Call Me Simon, Wild in the Streets, Delamain: Rideshare AI | [shared defeat filter and exact pin table](api-admission-batch-v7.md); coverage 42/151 |
| V6 (2026-09-22) | Trust No One | [contract and executable slice](api-admission-batch-v6.md), [baseline verification](api-admission-batch-v6-verification.md) |

## Engine card audit

| Date | Document |
| --- | --- |
| 2026-11-26 | [Engine card audit and fixes: scopes 1 and 2](engine-card-audit-2026-11.md) |

## Demo format and self-play

| Date | Document |
| --- | --- |
| 2026-09-08 | [First demo match: execution coverage roadmap](demo-deck-coverage-roadmap.md) |
| 2026-09-10 | [DEMO_STARTER_V1: fixed-pair format and deterministic setup](demo-starter-report.md) |
| 2026-09-10 | [Demo product format review](demo-format-report.md) |
| 2026-09-10 | [Demo setup clarification follow-up](demo-setup-review-report.md) |
| 2026-09-12 | [First exact Arasaka vs Merc Demo match](exact-demo-match-report.md) |
| 2026-09-12 | [Demo match matrix and self-play readiness](demo-match-matrix-report.md) |
| 2026-09-12 | [Reboot Optics multiplicity source review](reboot-multiplicity-report.md) |
| 2026-09-12 | [Reboot Optics multiplicity implementation and resumed matrix](reboot-multiplicity-implementation-report.md) |
| 2026-09-12 | [Standard overtime execution](overtime-report.md) |

## Engine milestone reports

In the order they were written.

| Date | Document |
| --- | --- |
| 2026-09-07 | [Phase 1 implementation report](phase1-report.md) |
| 2026-09-08 | [Pre-gameplay implementation report](pre-gameplay-report.md) |
| 2026-09-08 | [Pre-gameplay contracts](pre-gameplay-contracts.md) |
| 2026-09-08 | [First deterministic turn slice](turn-slice-report.md) |
| 2026-09-08 | [Engine-owned setup and reviewed noncombat mechanics](setup-mechanics-report.md) |
| 2026-09-08 | [Reviewed noncombat card play and Spend activation](noncombat-play-report.md) |
| 2026-09-08 | [Reviewed Gear play, equip and attachment lifecycle](gear-equip-report.md) |
| 2026-09-08 | [Inherited Gear capabilities](gear-capabilities-report.md) |
| 2026-09-08 | [Reviewed attack initiation](combat-attack-report.md) |
| 2026-09-08 | [Defender React](combat-react-report.md) |
| 2026-09-08 | [Combat resolution](combat-resolution-report.md) |
| 2026-09-08 | [Combat triggers](combat-triggers-report.md) |
| 2026-09-08 | [Combat restrictions and prevention](combat-restrictions-report.md) |
| 2026-09-08 | [Kiroshi Optics: private information](private-information-report.md) |
| 2026-09-08 | [Executable card coverage](executable-card-coverage.md) (last updated 2026-09-12; excludes the V4–V6 admissions) |
| 2026-09-09 | [Field Legends / Go Solo](field-legends-report.md) |
| 2026-09-09 | [Goro Takemura, Hands Unclean: field-Legend admission](goro-field-legends-report.md) |
| 2026-09-09 | [Losing His Way attack-condition power](attack-condition-power-report.md) |
| 2026-09-09 | [Evelyn Parker, Scheming Siren: ordered ATTACK review](attack-ordered-effects-report.md) |
| 2026-09-09 | [Dying Night: ATTACK-created end-turn effects](delayed-effects-report.md) |
| 2026-09-09 | [Delamain Cab and Dying Night: end-turn history](end-turn-history-report.md) |
| 2026-09-09 | [Saburo Arasaka, Stubborn Patriarch: continuous attacking aura](saburo-attacking-aura-report.md) |
| 2026-09-09 | [Minotaur + Over the Edge: targeted defeat](targeted-defeat-report.md) |
| 2026-09-09 | [Corporate Surveillance targeted spend](targeted-spend-report.md) |
| 2026-09-09 | [Industrial Assembly + Field Operator: current value conditions](value-conditions-report.md) |
| 2026-09-09 | [Yorinobu: first qualifying attack history](yorinobu-first-attack-report.md) |

## AI harness (imported)

Documents carried over from the former `cyberpunk_tcg_ai` repository. Their paths and
setup refer to that repository; the working rules they contain are summarized in
[../CLAUDE.md](../CLAUDE.md).

| Document | Purpose |
| --- | --- |
| [ai-source/README.legacy.md](ai-source/README.legacy.md) | Original harness README: setup, data pipeline, deckbuilding, archetypes and conventions |
| [ai-source/CLAUDE.legacy.md](ai-source/CLAUDE.legacy.md) | Original working guidance, including the full list of traps already found |
| [ai-source/engine-interop.md](ai-source/engine-interop.md) | Python-to-engine JSONL boundary |
| [ai-source/api-content-bridge.md](ai-source/api-content-bridge.md) | API Content Bridge V1, the source of engine candidates |

## Historical evidence verifiers

Each admission pinned its source evidence. The verifiers are read-only and still run:

```bash
node --import tsx scripts/verify-api-admission-batch-v4-source.ts --ai-root .
node --import tsx scripts/verify-api-admission-batch-v6-source.ts --repo-root .
```

The V5 verifier additionally requires the AI checkout's HEAD to be the imported
source commit, which is an ancestor of this repository:

```bash
git worktree add /tmp/ai-source af9e0e1dd93b7eb77db5883bdd18809c8446d856
node --import tsx scripts/verify-api-admission-batch-v5-source.ts --ai-root /tmp/ai-source
git worktree remove /tmp/ai-source
```
