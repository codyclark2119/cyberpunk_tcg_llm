# Engine probe v17 (double-Gig fix): Mac runs (2026-12-04)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, engine probe and
restriction check on in both arms. Engine 0.4.105-effect-sell-not-action. Rules snapshot 2026-11-17, Tournament Rules
2026-12-03, in both arms. Runs started 10:42 CST and finished 12:45 CST, one batch of 8 runs. Follows
[engine-probe-quiz-v16-2026-12-03.md](engine-probe-quiz-v16-2026-12-03.md).

| Arm | Commit | What it is |
|---|---|---|
| v16 | 31c0cfa | master after both rules refreshes (#126, #127), before #128 |
| v17 | 501e774 | master after #128: `engine_try` adds one Gig die, not two, on a rival-turn Gig target |

The two arms differ in that one line of `engine_template.py` and in the version stamp at the end of the system prompt.
`data/processed/corpus_index.npz` was rebuilt on 2026-12-04 for both refreshes (`all-MiniLM-L6-v2-4bit`, 823
documents), and the same file was copied into both worktrees.

## Scores

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v16 | 31 | 33 | 34 | 29/37 |
| v17 | 32 | 33 | 35 | 30/37 |

Pass bar: 35 of 40 on the mixed quiz. v17 passes on seed 3 only, and v16 on none. v17 is ahead by 2 mixed points over
the three seeds and 1 official point. **That gain comes from the version stamp, not the fix**, as shown below.

## What the fix changed

- **INVALID_GIG rejections:** 2 in the v16 arm, both on cody-quiz-11 (seeds 1 and 2). v17 made the same two calls
  with the same arguments, and the engine ran the board. It then stopped at the play, which the engine does not offer
  in the rival's turn. cody-quiz-11 is answered A (key B) in both arms.
- **cody-quiz2-36, v17 seed 1,** made a rival-turn call with target `gig` that the bug would have rejected. It ran and
  stopped the same way. The answer is B (key A) in both arms.

So the fix did what it was for, and it changed no answer in this batch.

## Probe calls

The probe ran on 68 of 160 item-runs in each arm.

| Outcome | v16 | v17 |
|---|---|---|
| Calls | 71 | 70 |
| Played every step ("complete") | 38 | 37 |
| Stopped at an unoffered step | 16 | 18 |
| Rejected before the engine | 17 | 15 |

Rejections (v16, then v17):

- 8 and 8: a Legend named as PLAY, which needs CALL or GO_SOLO. 5 were `adam-smasher-ender-of-legends`
  (cody-quiz-32) and 3 were `v-corporate-exile` (cody-quiz-30, official-732de81d).
- 4 and 4: `{"card": "gig"}` in `also`, all on cody-quiz-05, which is answered right anyway.
- 2 and 0: INVALID_GIG (above).
- 2 and 2: no filler Legends fit (cody-quiz-26, Animals Wrecker with Adrenaline Converter), as in v16.
- 1 and 1: an unknown play name.

## The version stamp moves answers

The system prompt ends with the prompt version. That stamp is the only input that differs between the arms, except
where a probe call meets the bug (cody-quiz-11 in seeds 1 and 2, and cody-quiz2-36 in seed 1). Even so:

- The final answer text is identical in only 33 of 160 item-runs (8, 7, 9 and 9 per run).
- The chosen letter differs in 19 of 160 item-runs (7, 2, 5 and 5). All 19 are flips between right and wrong: 11 to
  right and 8 to wrong, net +3 for v17.
- Each of the 19 flips had either no probe call, or the same call with the same engine result, in both arms. None
  involves the double-Gig board.
- The model wrote a different probe call on 6 item-runs (cody-quiz-06 in seeds 1 and 3, cody-quiz2-36 in seeds 1
  and 2, official-4a61b648, official-43f712c9). None of those flipped.

| Run | Flipped to right in v17 | Flipped to wrong in v17 |
|---|---|---|
| seed 1 | cody-quiz-14, cody-quiz-26, cody-quiz2-03, cody-quiz2-38 | cody-quiz-22, cody-quiz-30, cody-quiz2-12 |
| seed 2 | cody-quiz2-38 | cody-quiz-30 |
| seed 3 | cody-quiz-26, cody-quiz2-03, cody-quiz2-38 | cody-quiz-22, cody-quiz2-12 |
| official | official-a9898c53, official-7b94dbe7, official-064b07dd | official-b99cdb18, official-70586605 |

[engine-scenario-quiz-noise-2026-11-25.md](engine-scenario-quiz-noise-2026-11-25.md) measured the same effect on v9:
changing only the stamp moved 3, 3 and 1 points. Here it moved 1, 0, 1 and 1. A score change between two prompt
versions that is no larger than this is not evidence for the change.

The same applies across a rules refresh: every tool result and the system prompt carry the snapshot dates. On
2026-12-03 (old snapshot), cody-quiz-32 was answered B (right) in all three seeds. Today both arms answer A (wrong) in
all three seeds, with the same tool calls and the same rule ids. The rules those tools return did not change (only
11.12.2.2 did). Scores from other dates are not compared here.

### The sideboard item

official-7b94dbe7 ("After sideboarding, the sideboard may be lower than 7 cards", key B, No) was right on 2026-12-03.
Today the v16 arm answers A, citing TR 3.4.4: "the rules only cap the sideboard at 7 cards but do not mandate a
minimum". The v17 arm answers B. This is the reading noted in
[tournament-rules-refresh-2026-12-04.md](tournament-rules-refresh-2026-12-04.md); the key stays B (Cody, 2026-12-04).
cody-quiz2-37, the other sideboard item, is not in the seed 1 to 3 samples.

## Misses (v17 arm)

The mixed seeds have 20 misses over 9 distinct items:

| Item | Seeds missed | Probe | What happened |
|---|---|---|---|
| cody-quiz-11 | 1, 2 | stopped | the board now runs; the play is not offered in the rival's turn |
| cody-quiz-22 | 1, 3 | none | rule only |
| cody-quiz-30 | 1, 2 | rejected | Legend named as PLAY; right in the v16 arm with the same rejected call |
| cody-quiz-32 | 1, 2, 3 | rejected | Legend named as PLAY; right on 2026-12-03 |
| cody-quiz-37 | 1, 2, 3 | complete | as in v16: the engine plays Go Solo and the model answers the opposite |
| cody-quiz2-12 | 1, 3 | complete | right in the v16 arm with the same call |
| cody-quiz2-13 | 1, 2, 3 | none | rule only |
| cody-quiz2-22 | 2 | none | rule only |
| cody-quiz2-36 | 1, 2 | stopped | Adam Smasher, Metal Over Meat in the rival's turn: no play offered |

Official misses: official-46f2758e, official-52a67afb and official-74bedc21 (no probe call), official-5fc12824 and
official-b99cdb18 (complete), official-70586605 (stopped, same question as cody-quiz2-36), official-732de81d
(rejected, Legend named as PLAY).

## Leads

- **A Legend named as PLAY.** These calls are rejected on 3 of the missed items above (cody-quiz-30, cody-quiz-32,
  official-732de81d; 6 item-runs). The template knows each card's type, so it could read PLAY of a Legend as CALL and
  say so in its notes, instead of rejecting the call.
- **Plays in the rival's turn.** The questions assume the card was played. The engine offers no play in the rival's
  React window, and the model reads that as "cannot be played". This affects cody-quiz-11, cody-quiz2-36 and
  official-70586605 (5 item-runs missed).
- **`gig` in `also`.** This is harmless here (cody-quiz-05 is answered right), and the template could ignore it.

## Runs

`eval/runs/v17-2026-12-04/` on the Mac: `q2-v16-8b-s{1,2,3}`, `off-v16-8b`, `q2-v17-8b-s{1,2,3}`, `off-v17-8b`, with
`v17-status.txt` ending in `ALL DONE`. They are not committed. Worktrees: `../cyberpunk-tcg-quiz-v16r` at 31c0cfa and
`../cyberpunk-tcg-quiz-v17` at 501e774.
