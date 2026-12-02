# Engine probe v14: Mac runs (2026-12-02)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, restriction check on in
both arms. Prompt assistant-chat-v14 (master f394ec6, PR #113: `engine_scenario.normalize`, partial Legend filler,
probe example). Runs started 09:13 CST and finished 11:05 CST. Follows
[engine-probe-quiz-2026-12-02.md](engine-probe-quiz-2026-12-02.md).

## Scores

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v14, probe on | 33 | 35 | 35 | 31/37 |
| v14, `--no-engine-probe` | 34 | 36 | 35 | 29/37 |
| v13, both on (2026-12-01) | 29 | 32 | 32 | 29/37 |

Pass bar: 35 of 40 on the mixed quiz. Probe on passes on seeds 2 and 3, probe off on seeds 2 and 3.

## Engine probe

- The probe ran on 68 of 160 items and made 93 calls with retries. 33 calls reached the engine (v13: 0 of 68).
- Of those 33, 3 played every step. 30 stopped at the first step with no matching offer:
  - 13 attacks, where the engine offered no attack at all, even with a ready attacker and a spent rival Unit;
  - 9 PLAY_CARD, 4 GO_SOLO and 4 ROLL_GIG steps, on boards where the model gave no eddies or dice.
- The 60 rejected calls were mostly invented slugs: `v-ace` (26), `v-syndicate-merc` (6), `v-arms-dealer` (4),
  `v-ace600` (4), `v-pacifica-netrunner` (3) and `rival-unit` (3). The rest were 4 unknown step kinds, 3 calls that
  were not valid JSON, and 7 setups with keys the scenario schema does not know.
- Item flips against the probe-off arm: on the mixed seeds, cody-quiz2-36 went from right to wrong (seeds 1 and 2);
  on the official set, two items went from wrong to right. Each flipped item had a probe call that reached the
  engine. Net effect: -2 mixed, +2 official, which is within noise.

## Restriction check

It ran on 23 answers on the probe-on arm and kept every letter.

## Run-to-run variation between batches

The probe-off arm runs the same code path in v13 and v14 (only the version stamp differs), and every item's first
model step had the same prompt token count in both batches. Yet only 5, 5 and 7 of 40 answers were identical across
the two batches, and the score moved from 29/32/32 to 34/36/35. Within the v14 batch, the 70 items with no probe
call gave identical answers in both arms, so decoding is deterministic inside a batch.

The cause is not known. Something on the Mac changed between 2026-12-01 and 2026-12-02 (runtime, library or worker
state), and the eval header does not record the MLX or Python version. Until it does, compare arms only within one
batch, and treat a cross-day change of 3 to 4 points as possible noise. That includes the drop from v9 to v13.

## Runs

`eval/runs/v14-2026-12-02/` on the Mac: `q2-v14-8b-s{1,2,3}`, `off-v14-8b`, `q2-v14-noprobe-8b-s{1,2,3}`,
`off-v14-noprobe-8b`. They are not committed.
