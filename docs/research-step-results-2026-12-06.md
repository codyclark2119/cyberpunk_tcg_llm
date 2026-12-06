# Research step results, v22 (2026-12-06)

The results of the batch planned in [research-step-2026-12-06.md](research-step-2026-12-06.md). **The research step
gained 2 questions and lost 3, so it is off by default from prompt v23.** `--research` turns it back on.

## The batch

- **Commit:** `832fcbd` (stamp `assistant-chat-v22`), run from its own worktree under `caffeinate`, on AC power.
- **Settings:** the Qwen3-8B 4-bit, greedy, `--max-tokens 4096`.
- **Arms:** `--no-research` against the default, each on the full mixed quiz (`--pass-mark 53`) and the official
  test.
- **When:** 15:35 to 17:11 on 2026-12-06, about 1.6 hours.
- **Records:** `eval/runs/v22-2026-12-06/` (`qf-off`, `qf-res`, `off-off`, `off-res`, plus the status file). Like
  the other run folders there, they are not committed.

## Scores

| Arm | Mixed quiz (of 60) | Official (of 37) | Total (of 97) | Seconds per question |
|---|---|---|---|---|
| No research | 45 | 31 | 76 | 24.6 |
| Research | 45 | 30 | 75 | 30.4 |

The research arm lost 1 point net and took about 6 seconds longer per question.

**The baseline is lower than in the last batch.** The no-research arm scored 76. The 8B scored 80 on v21 in the
larger-models batch, with `--max-tokens 8192` ([larger-models-2026-12-05.md](larger-models-2026-12-05.md)).
That is a different day, stamp and token limit. Between batches, differences of up to about 7 of 97 have been seen,
so only the arms of this batch are compared.

## What the step did

| | Mixed quiz (64) | Official (40) | Total (104) |
|---|---|---|---|
| Replied NONE, no call | 23 | 16 | 39 |
| Called, nothing new, nothing injected | 16 | 10 | 26 |
| Injected new rules | 25 | 14 | 39 |

- **Every `get_rule` call found nothing new.** There were 20 of them (13 and 7), and each asked for a rule the
  turn had already sent.
- **Only `search_rules` injected rules.** Of its 45 calls, 39 found new rules and 6 did not.
- **The design held.** On all 65 questions where the step injected nothing, the answer text was identical in both
  arms. Every flip is therefore on a question where the step added rules.
- **Most injections changed nothing.** Of the 39, 33 kept the same choice: 12 with identical text and 21 with
  different wording.

## Every flip

Five scored questions flipped, plus one unscored question.

| Question | No research | Research | The step's search | Rules it added |
|---|---|---|---|---|
| cody-quiz-28 | wrong (B) | **correct (A)** | "Steal Step, choose Gigs to steal" | 11.5.1.4.2, 11.5.1.4.1 |
| official-74bedc21 | wrong (B) | **correct (A)** | "resolve order of pending effects" | 10.12, 10.13, 10.11.3 |
| cody-quiz-39 | correct (A) | wrong (B) | "draw 1 from your deck" | 11.8.2.3, 5.5.8, 11.8.2.1 |
| official-5fc12824 | correct (A) | wrong (B) | "[GO SOLO] keyword effect" | 11.26, 9.10, 11.29 |
| official-70586605 | correct (A) | wrong (B) | "Play a card during Rival's turn" | 8.2, 8.13, 8.1.1 |
| official-798ace59 (unscored) | C | D | "[BLOCKER]" | 9.9 |

Two gained against three lost is well within the spread of the step's own flips, so it reads as noise, not as a
gain. Under the plan's keep rule, the step goes off by default.

## The five target questions

These are the questions the 27B gained through its own searches.

| Question | No research | Research | What the step did |
|---|---|---|---|
| cody-quiz2-22 | wrong | wrong | searched "Call a Legend"; added 11.14.1.2, 11.22.1, 9.8 |
| official-46f2758e | wrong | wrong | the same search and rules (the two questions are near-copies) |
| cody-quiz2-36 | wrong | wrong | replied NONE |
| official-74bedc21 | wrong | **correct** | found 10.12 and 10.13, which the preload had missed |
| official-70586605 | correct | wrong | found the rules the 27B found, then answered wrong |

**The 27B researched differently.**

- **It made more calls, with larger results.** It made 2 to 4 lookups per question, with k of 6 to 8, and followed
  them with a `get_rule`.
- **The Call a Legend near-copies show the difference.** The 27B reached 5.7.2 (Legends may be spent as 1 €$ each,
  face-up or face-down) on its third search and then read it with `get_rule`. The step's single search never got
  there.

A single call that keeps 3 rules is too narrow to reach rules like that. Widening it would bring back what hurt v19,
which sent more rule text.

**The rules the preload had missed:**

- The step found 10.12 and 10.13 once, on official-74bedc21, which it gained.
- It found 11.24.2 on cody-quiz2-27 and official-56410a33, which both arms already had right.
- It never found 5.7.2 or 11.27.2.

## The change in this PR (prompt v23)

- **The default:** `loop.DEFAULT_RESEARCH = False`, which `run_turn`, `ChatService` and `scripts/eval_assistant.py`
  use.
- **Command lines:** `scripts/assistant_local.py` defaults to off. Both scripts keep `--research/--no-research`.
- **The eval header:** records `research: true` when the step is on, and nothing by default.
- **The Eval tab:** its flag is now "Research step (on)" (`--research`).
- **The stamp:** `assistant-chat-v23`, with a dated comment. The default turn otherwise sends what v21 sent. The
  stamp sits in the system prompt, so the next baseline batch carries its own noise.
- **Tests:**
  - The stamp assertions move to v23.
  - The eval suite's `--research` test replaces the `--no-research` one, and its default fake run has no research
    step.
  - The loop suite asserts the default is off.
  - The counts are unchanged.

## Open

- **This step is now one of the things tried and dropped**, alongside LoRA, the game-flow outline, preload card
  demos and engine_check. Retrying it needs a new reason.
- **The other open questions stand:**
  - more measurement of the 27B (a 4-bit download or a higher tool limit);
  - scope 3, the engine answering more.
