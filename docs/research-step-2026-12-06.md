# Research step, v22 (2026-12-06)

Plan for prompt v22. Cody asked, on 2026-12-06, for the 8B to research the way the 27B does
([larger-models-2026-12-05.md](larger-models-2026-12-05.md)).

## Why

- **The 8B calls no tool in the answer step.** It answers from the preload, which searches the rules with the
  question's own words. Its only model-chosen calls are the engine probe's.
- **Half of the 27B's gains came from its own searches.** Of its 10 questions gained against the 8B:
  - 5 came after rules searches worded in rules terms, such as "multiple pending effects same player choose order"
    and "when can you play a Unit during your Rival's turn". Those searches found rules the preload missed: 5.7.2,
    10.13 and 11.24.
  - The other 5 had the same preload as the 8B and no extra lookups. No research step can buy those.
- **The limits come from earlier batches:**
  - Of the 8B's 13 misses in the voting batch, 10 had the deciding rule sent and misread it. Only 3 lacked it
    ([answer-voting-2026-12-05.md](answer-voting-2026-12-05.md)).
  - Sending more rule text has hurt before. v19's sibling rules turned 3 target questions right, but flipped 12
    others to wrong against 4 to right ([preload-sibling-quiz-2026-12-04.md](preload-sibling-quiz-2026-12-04.md)).

The gain is likely a few points at most, and the step could cost points. It is built narrow for that reason, and
measured so that every flip can be traced to it.

## The step

It mirrors the engine probe (`_engine_probe`), which the 8B does use, on 45 of 104 questions.

- **Where:** after the engine probe and before the answer, in `loop.run_turn`, whenever the preload ran.
- **The generation:** one generation with thinking off and 512 tokens, on a copy of the messages. Its prompt
  never joins the conversation.
- **The offer:** `search_rules` with a short query in rules terms, or `get_rule` for a rule id that a rule
  already sent refers to. The model may also reply NONE.
- **Code keeps it narrow:**
  - a search runs with k = 5;
  - rules already sent in the turn are removed, and at most 3 new ones are kept;
  - when nothing new is left, nothing is injected.
- **Injection:** a kept result is injected as an earlier tool call, as the probe's is, and does not count toward
  the 6-call limit.
- **Visibility:** the trace marks the step `research`. The eval switch is `--research/--no-research`, on by
  default.

## Measurement

- **The batch:** one batch of the v22 commit, with the 8B, greedy, and `--max-tokens 4096`.
- **Arms:** `--no-research` and the default. Each runs on the full mixed quiz (60 keyed) and the official test
  (37 keyed).
- **Why this design:** both arms send the same system prompt and stamp. Wherever the step injects nothing, the
  answer step's input is byte-identical, so its greedy output is too. Every flip is then on a question where the
  step added rules. This avoids the noise of a stamp change, which has reached about 7 of 97.
- **What to report:**
  - scores per arm;
  - how often the step searched, replied NONE or found nothing new;
  - every flip, with the rules the step added;
  - the five questions that the 27B's research gained: cody-quiz2-22, cody-quiz2-36, official-46f2758e,
    official-74bedc21 and official-70586605.
- **When:** about 1.6 hours on the Mac, from its own worktree under `caffeinate`, after Cody's okay.
- **Keep it only if** the flips it causes are net positive. A net change within the spread of its own flips gets
  reported as noise, and the step then stays off by default.
