# Preload sibling rules (v19): Mac runs (2026-12-04)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, engine probe and
restriction check on in both arms. Engine 0.4.105-effect-sell-not-action. Rules snapshot 2026-11-17, Tournament Rules
2026-12-03. Runs started 17:48 CST and finished 19:59 CST, one batch of 8 runs. Follows
[preload-sibling-rules-2026-12-04.md](preload-sibling-rules-2026-12-04.md) and
[engine-probe-quiz-v18-2026-12-04.md](engine-probe-quiz-v18-2026-12-04.md).

| Arm | Commit | What it is |
|---|---|---|
| v18 | 84314fb | the same code as master before #132 |
| v19 | 6c6ac44 | master after #132: the preload also sends up to three short rules beside each search hit (`sibling`) |

## Scores

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v18 | 34 | 35 | 36 | 31/37 |
| v19 | 31 | 34 | 33 | 30/37 |

**v19 is 7 mixed points behind over the three seeds, and 1 official point.** v18 passes on seeds 2 and 3, and v19
passes on none.

## The v18 arm repeated exactly

All 160 v18 item-runs gave the same answer text, word for word, as the v18 arm of the afternoon batch. That makes three
same-day repeats of one commit with identical output.

## The target questions

These are the four questions that were never answered right, chosen in
[preload-sibling-rules-2026-12-04.md](preload-sibling-rules-2026-12-04.md).

| Item | v18 | v19 | Sibling rules sent in v19 |
|---|---|---|---|
| cody-quiz2-22 (seed 2) | B, wrong | **A, right** | 8.11, 8.13, **5.7.2** |
| official-46f2758e | B, wrong | **A, right** | 8.11, 8.13, **5.7.2** |
| official-74bedc21 | B, wrong | **A, right** | 11.25.1, **10.12** |
| official-52a67afb | A, wrong | A, wrong | 11.27.2 (11.3.1.2 not sent) |
| cody-quiz2-13 (seeds 1 to 3) | B, wrong | B, wrong | 9.3.2.1, 9.3.2.3, 9.4.4 (a misreading, not a retrieval gap) |

Where the deciding rule was sent, the answer used it. official-74bedc21 now reads: "The rules state that if you have
multiple pending effects, you may resolve them in any order (rule 10.12)."

## What it cost

- **Siblings were sent on 117 of 160 v19 item-runs.**
- **Flips:** 16 item-runs flipped, 12 to wrong and 4 to right.

| | To right | To wrong |
|---|---|---|
| Sibling rules sent | 3 (the three targets above) | 8 |
| No sibling sent (version stamp only) | 1 | 4 |

The 8 wrong flips with siblings sent:

| Item | Sibling rules sent | Reading |
|---|---|---|
| official-a7a5ef6e (Blocker against a Gig attack; right in v18) | 9.4.4, 11.28.3, 9.3.2.1 | 9.4.4 ("If your attack target is a Unit, it's called the defending Unit") feeds the same misreading as cody-quiz2-13 |
| cody-quiz2-12, seeds 1 and 3; official-b99cdb18 (Safety Override) | 9.3.2 | the answer cites the attack-target rules and says Safety Override chooses no Unit |
| cody-quiz-34, seeds 1 to 3 (Wild In The Streets) | 5.6.4, 4.4 | off topic (Lag, Legend areas); not cited |
| official-70586605 (Adam Smasher in the rival's turn) | 11.28.1 | off topic (Blocker); not cited |

**Without siblings, the flips split 1 to right and 4 to wrong.** All 4 wrong are earlier wins lost to the stamp:
cody-quiz-32 in all three seeds and official-5fc12824. cody-quiz-32 was the Legend question v18 got right with both
readings. Here it went back to wrong with the same probe result, so part of that v18 win was the stamp.

**Siblings found the missing rule where it was missing.** But they added mostly unrelated rules to three quarters of
the item-runs, and on this quiz that cost more than it gained. Outside the three targets, 12 flips went wrong and 1 went
right. Counted by distinct question, that is 6 wrong and 1 right, because a question repeats across seeds.

## Next step

The siblings should be off by default, with v20 back to v18's preload. The `sibling` kind would stay available for
measurement (`eval_retrieval.py --preload` reports it). A narrower version is possible, for example only for the top
hit, but none was found that keeps the three targets. Any such filter would be tuned further on these same quiz misses.

## Runs

`eval/runs/v19-2026-12-04/` on the Mac: `q2-v18-8b-s{1,2,3}`, `off-v18-8b`, `q2-v19-8b-s{1,2,3}`, `off-v19-8b`, with
`v19-status.txt` ending in `ALL DONE`. They are not committed. Worktrees: `../cyberpunk-tcg-quiz-v18` at 84314fb and
`../cyberpunk-tcg-quiz-v19` at 6c6ac44.
