# Larger models (2026-12-05)

Dated record of step 2 of [plan-engine-first-2026-12-05.md](plan-engine-first-2026-12-05.md): the 8B and the three
larger models, all greedy with `--max-tokens 8192`, on prompt v21.

## The batch

- **Setup:**
  - commit `4fbd1c7`, stamp `assistant-chat-v21`;
  - at most 6 tool calls per question, and a worker step timeout of 1,349 s;
  - run from the worktree `../cyberpunk-tcg-quiz-v21`.
- **Sets:** the full mixed quiz (64 questions, 60 keyed) and the official test (40 questions, 37 keyed).
- **When:** the Mac was on AC power from start to end, 16:36 on 2026-12-05 to 02:26 on 2026-12-06.
- **Smoke check first:** 3 quiz questions per larger model, in `smoke/`. All three models answered all three
  correctly.
- **Runs** are in `eval/runs/large-2026-12-05/`, untracked like the other runs.
- **One overlap:** `scripts/run_tests.sh --quick` (no model calls) ran from about 00:45 to 01:00, during the 27B's
  official test. A few of its times per question read high.

| Model | Kind | Size |
|---|---|---|
| `Qwen3-8B-4bit` | dense, the default | |
| `Qwen3.6-35B-A3B-4bit` | mixture of experts, about 3B active | 20.4 GB |
| `Qwen3-Next-80B-A3B-Thinking-4bit` | mixture of experts, thinking only | 44.8 GB |
| `Qwen3.8-27B-8bit` | dense | 29.5 GB |

## Scores

| Model | Mixed quiz (of 60) | Official (of 37) | Total (of 97) | Unanswered | Seconds per question |
|---|---|---|---|---|---|
| 8B | 50 | 30 | 80 | 0 | 25 |
| 35B-A3B | 52 | 30 | 82 | 4 | 26 |
| 80B thinking | 51 | 30 | 81 | 1 | 44 |
| 27B | **54** | **33** | **87** | 4 | 246 |

- **Only the 27B reaches 53 of 60,** with 54. The bar is Cody's for the 8B, so this shows how much room is left, not
  a pass for the default.
- **The 8B's 80 matches the greedy arm of the voting batch,** which ran at 4,096 tokens
  ([answer-voting-results-2026-12-05.md](answer-voting-results-2026-12-05.md)). Doubling the token limit changed
  nothing for the 8B.

## Flips against the 8B

Keyed questions that one model got right and the 8B got wrong (gained), or the reverse (lost). Both sets together:

| Model | Gained | Lost | Net | Chance spread (±√flips) |
|---|---|---|---|---|
| 35B-A3B | 10 | 8 | +2 | ±4.2 |
| 80B thinking | 5 | 4 | +1 | ±3.0 |
| 27B | 10 | 3 | **+7** | ±3.6 |

- **Only the 27B's flips are clearly one-sided,** at 10 to 3. A sign test gives p ≈ 0.09, which suggests a real gain
  without proving one.
- **The 35B and 80B are within noise.**
- **Wrong in all four models:**
  - cody-quiz-11, on Rogue Amendiares with The Relic during a sealed event;
  - the Safety Override question, which is in both sets (cody-quiz2-12 and official-b99cdb18). It asks what a card
    chooses, which makes it a candidate for the engine answering more (scope 3 of the plan).

## How the models used tools

These are calls the model chose itself, not the preload. Each cell counts questions with at least one call of the
kind; for rules and card lookups, it is the most-used tool of that kind.

| Model | Probe (`engine_try`) | Rules lookups | Card lookups | `engine_scenario` | `engine_check` |
|---|---|---|---|---|---|
| 8B | 45 questions | none | none | none | none |
| 35B-A3B | 37 | 6 | 2 | none | none |
| 80B thinking | none | none | none | none | none |
| 27B | 44 | 29 | 5 | 12 | 3 |

- **The 8B calls no tool in the answer step.** Its only calls are the probe's. It answers from the preloaded rules
  and cards.
- **The 27B researches.**
  - It searches and reads rules on about a third of the questions, and lays out engine scenarios on 12.
  - On 3 it calls `engine_check`, which CLAUDE.md records the 8B never calls on its own.
- **The 80B calls nothing.**
  - It is thinking-only, so the no-thinking probe step spends its 1,024-token limit thinking and never calls
    `engine_try`. The length flag is set on 27 quiz and 17 official questions; one quiz answer stopped at the
    limit, and the rest are the probe step.
  - In the answer step it never calls a tool either.
  - So its arm measures the 80B without the probe or any tools.

## Unanswered questions

- **35B-A3B:** 4 answers cut off at 8,192 tokens: cody-quiz-11, cody-quiz-14, official-52a67afb and
  official-944beeff.
- **80B:** 1 cut off at the limit: cody-quiz-30.
- **27B:**
  - 3 used all 6 tool calls without answering: cody-quiz2-13, official-732de81d and official-8ce0c702;
  - 1 was cut off at the limit: cody-quiz-22.
  - It scored highest even so. A higher tool limit might recover some of these, but that is untested.

## Speed

- **The 35B-A3B runs at the 8B's speed,** about 25 s per question, since only about 3B parameters are active per
  token.
- **The 80B takes about 45 s.**
- **The 27B takes about 4 minutes,** ten times the 8B. That is fine for batch measurement and too slow for the chat
  page as it stands. A 4-bit 27B would be roughly twice as fast, but it is not downloaded.

## What this means

- **The one model that gains clearly is also the one that researches.** The 8B's gap looks less like missing
  knowledge than like not looking things up: it answers straight from the preload.
- **The gains made on the 8B carry to the larger model,** as CLAUDE.md expects: the 27B on prompt v21 passes the
  mixed quiz.
- **Nothing changes by default.** The bar stays with the 8B.

## Open for Cody

- **Getting the 8B to research the way the 27B does.** This would be an assistant-area scope: a prompt or turn
  change with a new stamp.
- **More measurement of the 27B.** Either a 4-bit 27B (a download) or a higher tool limit (a code change and a run).
  Each needs approval.
- **The 80B.** Using the engine would need a probe step that allows thinking.
  - **Decision (Cody, 2026-12-06): dropped.** No further runs of the 80B. Its model files stay on disk unless
    Cody asks for them to be deleted.
