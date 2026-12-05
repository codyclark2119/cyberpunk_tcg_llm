# Full-quiz measurement and the stamp noise floor (2026-12-04)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, engine probe and
restriction check on in both arms. Engine 0.4.105-effect-sell-not-action. Rules snapshot 2026-11-17, Tournament Rules
2026-12-03. Runs started 22:05 CST on 2026-12-04 and finished 08:46 CST on 2026-12-05 (see "Power" below). Follows
[preload-sibling-quiz-2026-12-04.md](preload-sibling-quiz-2026-12-04.md).

## Why

The mixed quiz has been measured as three 40-question samples (seeds 1 to 3). That gives less than it seems:

- **Answers do not depend on the sample.** An item gets the same answer in every seed it is drawn in (44 of 44
  checked), so the three seeds are overlapping views of one set of answers.
- **Together they cover 58 of the 60 keyed questions**, and count many of them two or three times.
- **Same-day repeats are identical.** A commit run twice gave the same answer text on all 160 item-runs, three times.
- **The version stamp alone moves answers.** `ASSISTANT_PROMPT_VERSION` is in the system prompt, so every behaviour
  change also perturbs items it does not touch. The earlier stamp-only arm v9b moved the seeds by 3, 3 and 1 points.

This batch scores every question once, and adds an arm that differs from the baseline only in its stamp, to measure
that perturbation directly.

| Arm | Commit | What it is |
|---|---|---|
| v20 | ad78205 | master |
| v20b | ad78205 | the same commit with the stamp changed locally to `assistant-chat-v20b` (not committed) |

Each arm ran the whole mixed quiz (`data/gold/quiz_mc_2026-11-13.jsonl`, 64 questions, 60 keyed) and the official
test (`data/gold/official_basic_test.jsonl`, 40 questions, 37 keyed): 97 keyed questions per arm.

## Scores

| Arm | Mixed quiz (keyed) | Official (keyed) | Total |
|---|---|---|---|
| v20 | 51/60 | 30/37 | 81/97 |
| v20b | 52/60 | 32/37 | 84/97 |

Scored on the seed samples, for comparison with earlier records:

| Arm | Seed 1 | Seed 2 | Seed 3 |
|---|---|---|---|
| v18 (preload-sibling batch) | 34 | 35 | 36 |
| v20 | 33 | 35 | 35 |
| v20b | 34 | 35 | 35 |

**The pass bar on the full quiz is 53 of 60.** The sampler draws only keyed questions, so 35 of 40 is 87.5% of keyed
questions, and 87.5% of 60 is 52.5. The run logs say `FAIL (56/64 needed)` because the batch passed `--pass-mark 56`,
which wrongly counted the 4 unkeyed questions. Neither arm reaches 53.

## The noise floor

v20 and v20b send the same preload, tools and question text; only the stamp differs.

| | Mixed quiz | Official | Both |
|---|---|---|---|
| Same answer text | 15/64 | 7/40 | 22/104 |
| Keyed outcome flips | 5/60 (3 to right, 2 to wrong) | 8/37 (5 to right, 3 to wrong) | 13/97 (net +3) |

**A stamp change rewrites most answers and flips about 1 keyed question in 7.** In this pair the net was 3 points.
If those 13 flips fall either way at random, the net has a spread of about ±3.6 (the square root of 13). So on one
pair of runs, a total difference under about 7 of 97 cannot be told from the stamp by itself.

v18 against v20 is a second stamp-only pair: the v20 PR showed byte-identical content on all 97 items. It flipped 5
official outcomes (2 to right, 3 to wrong) and 3 of 58 quiz outcomes (1 to right, 2 to wrong).

## Which questions move

Across v18, v20 and v20b:

- **74 of 97 keyed questions were right every time.**
- **8 were wrong every time:**
  - cody-quiz-11, cody-quiz-22, cody-quiz2-03, cody-quiz2-13, cody-quiz2-22, cody-quiz2-36;
  - official-a9898c53, official-46f2758e.
- **15 changed with the stamp:**
  - Mixed quiz: cody-quiz-05, cody-quiz-37, cody-quiz2-05, cody-quiz2-12, cody-quiz2-19, cody-quiz2-37.
  - Official: b99cdb18, a7a5ef6e, 52a67afb, 8883bc4e, 944beeff, 74bedc21, 5fc12824, 70586605, 7b94dbe7.

The 8 always-wrong questions are where a fix shows clearly. Two of the "never answered right" targets in the
preload-sibling record, official-74bedc21 and official-52a67afb, were right under one stamp each here. They are
unstable rather than out of reach, so a change that turns them right is weak evidence on its own.

## Tool errors

The only tool errors are the model's own invalid `engine_try` requests, the same in both arms:

- cody-quiz-05: a Gig named as a card;
- cody-quiz-15 and official-4a61b648 (v20): a play outside the list;
- cody-quiz-26 and cody-quiz-39: no filler Legends fit the colours.

In v20b, official-4a61b648 hit the 4096-token limit with no answer. That question has no key.

## Power

The Mac ran on battery. At 00:09 the charge reached 1% and it slept until 08:28, during the last run (official, v20b).
That run resumed and finished at 08:46. The records show no worker timeouts.

The runs took longer than the preload-sibling batch: about 35 seconds per question, against 25. This batch had no
same-stamp repeat, so it does not show by itself that battery power left the answers unchanged.

## Proposed protocol

1. **Score every keyed question once per arm**, on the full mixed quiz and the official test (97 questions, about 45
   to 60 minutes per arm). This replaces the three 40-question seeds.
2. **Judge a change by where its flips land.** Name the target questions before the run. Split the flips into
   questions whose input the change touched and questions where only the stamp differs, as the preload-sibling record
   did.
3. **Treat a total difference under about 7 of 97 as noise**, unless step 2 supports it.
4. **Add a stamp-control arm** (the baseline with a changed stamp) when a change touches nearly every question, such
   as prompt text, so step 2 cannot separate them. Compare the candidate with both baseline runs.
5. **Pass bar: 53 of 60 on the full mixed quiz**, the same 87.5% as 35 of 40. Moving CLAUDE.md's measurement section
   to this is Cody's decision and is not part of this record.
6. **Run on AC power**, and keep the batch's status file ending in `ALL DONE`.

## Runs

`eval/runs/full-2026-12-04/` on the Mac: `qf-v20-8b`, `off-v20-8b`, `qf-v20b-8b`, `off-v20b-8b`, with
`full-status.txt` ending in `ALL DONE`. They are not committed. Worktrees: `../cyberpunk-tcg-quiz-v20` at ad78205
and `../cyberpunk-tcg-quiz-v20b` (ad78205 with the local stamp change).
