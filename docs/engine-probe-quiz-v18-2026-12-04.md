# Engine probe v18 (Legend readings): Mac runs (2026-12-04)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, engine probe and
restriction check on in both arms. Engine 0.4.105-effect-sell-not-action. Rules snapshot 2026-11-17, Tournament Rules
2026-12-03. Runs started 14:26 CST and finished 16:28 CST, one batch of 8 runs. Follows
[engine-probe-quiz-v17-2026-12-04.md](engine-probe-quiz-v17-2026-12-04.md).

| Arm | Commit | What it is |
|---|---|---|
| v17 | 501e774 | master after #128; the same code as f7a22e6, before #130 |
| v18 | 84314fb | master after #130: `engine_try` runs PLAY of a Legend as CALL and, with Go Solo, as GO_SOLO, and reports both under `read_as` |

## Scores

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v17 | 32 | 33 | 35 | 30/37 |
| v18 | 34 | 35 | 36 | 31/37 |

Pass bar: 35 of 40 on the mixed quiz. v18 passes on seeds 2 and 3 and scores 34 on seed 1. v17 passes on seed 3 only.
v18 is ahead by 5 mixed points over the three seeds and 1 official point.

## The v17 arm repeated exactly

The morning batch ran v17 at the same commit. All 160 item-runs gave the same answer text, word for word, in both
batches. So two batches of one commit on one day agree exactly. The day-to-day differences in CLAUDE.md did not show up
within the day.

## The Legend questions

These are the five questions on which the model asked to PLAY a Legend. In v17 the template rejected those calls
("use CALL or GO_SOLO").

| Item | The question means | v17 | v18 |
|---|---|---|---|
| cody-quiz-32, seeds 1 to 3 | Call | A, A, A: wrong, call rejected | B, B, B: right, both readings |
| cody-quiz-30, seeds 1 and 2 | Go Solo | B, B: wrong, call rejected | C, C: right, both readings |
| official-732de81d | Go Solo | B: wrong, call rejected | C: right, both readings |
| cody-quiz2-29, seed 2 | Go Solo | A: right, call rejected | A: right, both readings |
| official-8ce0c702 | Go Solo | A: right, call rejected | A: right, the model asked for ATTACK this time |

v17 got 2 of the 8 item-runs right, and v18 got 8 of 8.

- **cody-quiz-32 uses the readings.** All three v18 answers end: "In the engine scenario, the card was played via Go
  Solo, which activated the Play effect. However, Calling a Legend alone does not play the card—it only flips it.
  Thus, the Play effect does not activate when flipping via Call." This matches the rule as Cody stated it
  (2026-12-04): Play effects fire only when a card is played to the field, and Call effects fire on the flip.
- **cody-quiz-30 and official-732de81d gain without citing the engine.** They ask how Les Élémens resolves against V,
  Corporate Exile with Gear equipped, which neither reading plays. The final reasoning on both never mentions the
  engine. The right answers come only in the arm where the call succeeded, but how the result helped is not visible.

## Other flips

Outside the Legend questions there are 16 flips: 8 to right and 8 to wrong, net 0. Each had either no probe call or
the same call in both arms, so they come from the version stamp
([engine-scenario-quiz-noise-2026-11-25.md](engine-scenario-quiz-noise-2026-11-25.md)).

| Run | Flipped to right in v18 | Flipped to wrong in v18 |
|---|---|---|
| seed 1 | cody-quiz-37, cody-quiz2-12 | cody-quiz2-03, cody-quiz2-19 |
| seed 2 | cody-quiz-37 | cody-quiz2-19 |
| seed 3 | cody-quiz-37, cody-quiz2-12 | cody-quiz2-03, cody-quiz2-19 |
| official | official-b99cdb18, official-5fc12824, official-70586605 | official-a9898c53, official-8883bc4e, official-7b94dbe7 |

The whole gain is therefore the 6 Legend item-runs. cody-quiz-37 had been missed in every seed since v16, and it is
right in all three v18 seeds with the same Go Solo call and the same engine report. That is the stamp too, and it
shows how far stamp noise can reach on one item.

## Probe calls (v18 arm)

The probe ran on 68 of 160 item-runs and made 70 calls:

| Outcome | Calls |
|---|---|
| Played every step ("complete") | 39 |
| Stopped at an unoffered step | 18 |
| Both Legend readings (`read_as`) | 7 |
| Rejected before the engine | 6 |

The rejections: 4 had `{"card": "gig"}` in `also` (cody-quiz-05, answered right), and 2 found no filler Legends
(cody-quiz-26). No Legend PLAY rejection remains. The v17 arm had 15 rejections, including 8 Legend PLAY calls.

## Misses (v18 arm)

The mixed seeds have 15 misses over 7 distinct items:

| Item | Seeds missed | Probe |
|---|---|---|
| cody-quiz-11 | 1, 2 | stopped: the play is not offered in the rival's turn |
| cody-quiz2-36 | 1, 2 | stopped: the play is not offered in the rival's turn |
| cody-quiz-22 | 1, 3 | none |
| cody-quiz2-03 | 1, 3 | none |
| cody-quiz2-13 | 1, 2, 3 | none |
| cody-quiz2-19 | 1, 2, 3 | none |
| cody-quiz2-22 | 2 | none |

The six official misses all had no probe call: official-46f2758e, official-52a67afb, official-74bedc21,
official-7b94dbe7, official-8883bc4e and official-a9898c53.

**Most misses are now rule questions with no probe call.** That covers 11 of the 15 mixed misses and all 6 official
misses. The rest are the two rival-turn plays.

## Runs

`eval/runs/v18-2026-12-04/` on the Mac: `q2-v17-8b-s{1,2,3}`, `off-v17-8b`, `q2-v18-8b-s{1,2,3}`, `off-v18-8b`, with
`v18-status.txt` ending in `ALL DONE`. They are not committed. Worktrees: `../cyberpunk-tcg-quiz-v17` at 501e774 and
`../cyberpunk-tcg-quiz-v18` at 84314fb.
