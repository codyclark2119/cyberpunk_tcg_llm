# Seeded sampling and answer voting (2026-12-05)

Dated record: the step-back analysis behind this change, the change (prompt v21), and the plan for measuring it.
Follows [full-quiz-measure-2026-12-04.md](full-quiz-measure-2026-12-04.md).

## Why

After v20 the 8B still sat at 81 to 84 of the 97 keyed questions, and every prompt or preload change since v10 moved
the score by about the version stamp's own noise, or lowered it. A read of the repository and the 2026-12-04 run
traces found the following.

**The misses are mostly reasoning, not missing knowledge.** 21 questions were wrong in v20 or v20b, and they cover 14
distinct situations, because 7 of them are near-copies across the mixed quiz and the official test. Read one by one:

| What went wrong | Questions |
|---|---|
| The deciding rule was sent, and the answer misread it | 10 |
| The deciding rule was not sent | 3 |
| The engine probe ran and the answer ignored it | 3 |
| The engine probe failed | 1 |
| The question is ambiguous | 2 |
| The key is doubtful | 2 |

This is one reader's judgment of each trace, not a measurement.

**Right and wrong runs saw the same input.** On every miss, v20 and v20b sent the same rules, made the same tool calls
and got the same tool results. The one exception is cody-quiz-05, where both runs' probes failed with the same error.
Only the reasoning differed. About 15 questions sit near a decision boundary, where one changed token in the system
prompt tips the answer.

**The assistant decodes the way the model card advises against.** The worker always uses temperature 0
(`make_sampler(temp=0)` in `scripts/mlx_chat_worker.py`). Qwen3-8B's model card says, for thinking mode: "use
Temperature=0.6, TopP=0.95, TopK=20, and MinP=0" and "DO NOT use greedy decoding, as it can lead to performance
degradation and endless repetitions". It recommends an output length of 32,768 tokens. The eval gives the answer step
4,096 and chat 2,048. In v20b, official-4a61b648 used all 4,096 tokens and gave no answer.

**A majority vote looks promising.** Over the three stamp-only runs (v18, v20, v20b), the majority answer would score
85/97, against 81 to 84 for single runs. 89 of the 97 were right in at least one of the three runs, so that is the
ceiling for a vote over those answers.

**Other findings:**

- **No record measured a larger model.** Untracked older runs on the 2026-11-12 quiz with prompt v5 have the 27B at 33
  right, 2 wrong and 3 cut off at the length limit, against the 8B's 33 right and 5 wrong.
- **What the engine probe cannot set up:**
  - a card played in the React step;
  - a choice between pending effects;
  - more than one Gig.

  A bad `engine_try` request is not retried with a fix: on cody-quiz-05 both attempts named a Gig as a card.
- **Two question pairs disagree with the engine:**
  - **Safety Override** (cody-quiz2-12 and official-b99cdb18). The engine says no target is chosen when the card is
    played, and the key says otherwise. The official key comes from the site's own grading, so this is for the engine
    owner to check. It is not a reason to edit gold data.
  - **Adam Smasher in the rival's turn** (cody-quiz2-36 and official-70586605). It asks a hypothetical that the probe
    cannot set up.

## The change (prompt v21)

Default runs are unchanged apart from the stamp. Sampling and voting are opt-in.

- **Worker:** `scripts/mlx_chat_worker.py` accepts an optional `sampling` object in a request:
  - It has `temperature`, `top_p`, `top_k`, `min_p` and `seed`, all required, and they are checked by
    `check_sampling`.
  - With it, the worker seeds `mx.random` and builds a sampler for that request (`sampler_for`).
  - Without it, the worker uses the greedy sampler, as before.
- **Model wrapper:** `WorkerChatModel.generate` sends `sampling` only when it is given.
- **`run_turn`:**
  - A new `sampling` argument samples the answer stage and the restriction check.
  - The engine probe always stays greedy.
- **`run_voted_turn`** runs the turn once for each seed from 1 to K and keeps the majority verdict.
  - A tie goes to the verdict given first.
  - The preload is code and the probe is greedy, so every vote starts from the same messages.
  - The kept turn is the first vote whose verdict won.
- **`QWEN3_THINKING_SAMPLING`** holds the model card's settings: temperature 0.6, top_p 0.95, top_k 20, min_p 0.
- **The eval and the Eval form** take a sampler and a number of votes. The header records them only when they are
  given, and each question's record lists every vote's letter.

Voting multiplies the answer time by K. It is not wired into the chat page yet: this change measures it first.

## Measurement plan

One batch at one commit, on AC power:

| Arm | Flags | Runs |
|---|---|---|
| Greedy | none (today's default) | full mixed quiz, official test |
| Voted | `--sampler qwen3-thinking --votes 3` | full mixed quiz, official test |

- **No stamp noise between the arms.** Both run the same commit with the same stamp.
- **Single-sample scores come for free.** The voted arm records each vote's letter, so it also gives three
  single-sample scores, for seeds 1, 2 and 3. A `--votes 1` run is the same as its seed-1 vote.
- **Targets named before the run:**
  - the 15 questions that moved with the stamp, where a vote should settle most of them on their majority;
  - the 8 questions that were always wrong, where little movement is expected.
- **Decision rule**, as in CLAUDE.md: a total difference under about 7 of 97 is noise, unless the flips land on the
  targets.
- **Time:** the greedy arm takes about 45 to 60 minutes and the voted arm about three times that, so the batch is
  about 3.5 to 4 hours.
