# Answer voting results (2026-12-05)

Dated record of the batch planned in [answer-voting-2026-12-05.md](answer-voting-2026-12-05.md): greedy answers
against `--sampler qwen3-thinking --votes 3`, on prompt v21.

## The batch

- **Setup:** commit `4fbd1c7`, stamp `assistant-chat-v21`, Qwen3-8B 4-bit, `--max-tokens 4096`. The Mac was on AC
  power from start to end, 10:01 to 12:50.
- **Arms:** greedy (the default) and three votes with the model card's sampling, seeds 1 to 3. Each arm ran on the
  full mixed quiz (64 questions, 60 keyed) and the official test (40 questions, 37 keyed).
- **Runs** are in `eval/runs/vote-2026-12-05/`, untracked like the other runs.

## Scores

| Arm | Mixed quiz (of 60) | Official (of 37) | Total (of 97) | Time |
|---|---|---|---|---|
| Greedy | 50 | 30 | 80 | 43 min |
| Three votes | 51 | 31 | 82 | 126 min |
| Seed 1 alone | 50 | 29 | 79 | |
| Seed 2 alone | 51 | 31 | 82 | |
| Seed 3 alone | 47 | 30 | 77 | |

- **Neither arm reaches the bar** of 53 of 60.
- **Single samples average 79.3,** about the same as greedy's 80. So the model card's sampling, used once, neither
  helps nor hurts here.
- **No keyed answer hit the length limit,** in either arm or in any vote.

## Where the flips land

8 keyed outcomes differ between the arms: 5 turned right and 3 turned wrong, a net gain of 2. With 8 flips, chance
alone gives a spread of about ±2.8, so the gain is within noise.

| Targets named before the run | Flips |
|---|---|
| Always wrong (8) | 1 to right: cody-quiz2-13, on a 2-to-1 vote. The other 7 were wrong in all three votes and in greedy. |
| Moved with the stamp (15) | 2 to right (cody-quiz2-19, official-8883bc4e) and 2 to wrong (cody-quiz2-37, official-7b94dbe7) |
| Others | 2 to right (cody-quiz-12, official-732de81d) and 1 to wrong (cody-quiz-26) |

**On the 15 unstable questions, voting settled each one on the model's own majority.** That majority is wrong for
7 of them. Greedy and voting are both right on 8 of the 15, though not the same 8.

## How often the votes agree

- **All three votes agreed** on 77 of the 97 keyed questions, and 20 split 2 to 1.
- **At least one vote was right on 88 of 97.** That is the most a majority over these samples could score. The
  three stamp runs (v18, v20 and v20b) reached 89 the same way.
- **All three votes were wrong on 9 questions:** the 7 always-wrong questions above, plus cody-quiz2-12 and
  official-b99cdb18. That pair is about Safety Override, where the engine disagrees with the key
  ([answer-voting-2026-12-05.md](answer-voting-2026-12-05.md)).

## What this shows

- **Voting is within noise:** 2 more right out of 97, for about three times the time.
- **Most of the remaining misses are steady, not random.** On these 9 questions the model reads the deciding rule
  the same wrong way every time, or the key itself is in doubt. More samples will not fix them. What might is the
  engine answering more of these questions (scope 3 in
  [plan-engine-first-2026-12-05.md](plan-engine-first-2026-12-05.md)), a stronger model (scope 2), or the deciding
  rule being sent.

## Proposed (for Cody to decide)

- **Keep greedy as the default** and do not wire voting into the chat page. The opt-in code and its tests stay, so a
  later model can be measured with it.
- **Run the larger-model batch (scope 2) greedy**, with `--max-tokens 8192`.
