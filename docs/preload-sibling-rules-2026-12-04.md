# Preload sibling rules (2026-12-04)

Dated record of two things:

- why the rules questions missed in the 2026-12-04 Mac runs failed;
- what prompt v19 changes in the preload.

For present behaviour, read the code and tests.

## The rules-question misses

[engine-probe-quiz-v18-2026-12-04.md](engine-probe-quiz-v18-2026-12-04.md) found that most remaining misses are
rules questions with no probe call. The v18 arm has 11 such item misses over 8 distinct questions, because three
questions appear in both the mixed quiz and the official test. "Right" below counts every run of that question in
today's two batches (four arms: v16, v17 twice, v18).

| Question | Items | Key | Right | Cause |
|---|---|---|---|---|
| Call a Legend by spending that Legend to pay | cody-quiz2-22, official-46f2758e | Yes | 0 of 8 | **rule not retrieved** (5.7.2) |
| Your own pending effects in any order | official-74bedc21 | Yes | 0 of 4 | **rule not retrieved** (10.12) |
| [Adrenaline] and a [Spend Icon] the turn it is played | official-52a67afb | No | 0 of 4 | **rule not retrieved** (11.3.1.2, 11.27.2) |
| Blocker against an attack on the Gig area | cody-quiz2-13 | Yes | 0 of 12 | misreading: the deciding rule 11.28.1 was retrieved |
| Blocker again on an attack already redirected | cody-quiz-22 | Yes | 2 of 8 | unstable |
| Bottom-decked equipped Unit, cards in random order | cody-quiz2-03, official-a9898c53 | Yes | 6 of 12 | unstable |
| d6s of a different make as counters | cody-quiz2-19, official-8883bc4e | No | 12 of 16 | unstable |
| Sideboard lower than 7 after sideboarding | official-7b94dbe7 | No | 2 of 4 | unstable; TR 3.4.4 wording ([tournament-rules-refresh-2026-12-04.md](tournament-rules-refresh-2026-12-04.md)) |

The four questions never answered right are the target here. In three of them, the rule that settles the question
exists but was not among the rules sent. In two of those, the search found the rule right next to it:

| Deciding rule | Text | Sent instead |
|---|---|---|
| 5.7.2 | "You can spend any number of Legends in this area as 1 €$ each, whether face-up or face-down." | 5.7.3 (Call a Legend once per turn) |
| 10.12 | "If you have multiple pending effects, you may resolve them in any order." | 10.13 (both players' pending effects); the model reasoned from it |
| 11.3.1.2 | "Lagging Units can't activate [Spend Icon] effects." | 11.27.1 ([ADRENALINE] lets the Unit attack the turn it's played), but not 11.27.2 ("may attack even if they're lagging") |

Ranked by the lexical search alone, the deciding rules come 24th (5.7.2), 6th (11.27.2), 8th (11.3.1.2) and 7th
(10.12). The preload sends the top 5.

The Blocker question is a different case. 11.28.1 reads "When a rival Unit attacks, you may spend this Unit to redirect
the attack to it instead", and the model answers that Blocker "applies only when a rival Unit attacks, not when
attacking the Gig area". Fixing that would mean a rule-specific hint in the prompt, so it is left alone.

## Measurement

This ran the preload exactly as the eval calls it (`preload_text`, the item's linked cards), on the 97 keyed items of
the mixed quiz and the official test. The search was hybrid, with the 2026-12-04 `corpus_index.npz`. Coverage is the
`eval_retrieval.py --preload` measure on the expected-rules draft (35 scored items). No report file was written.

| Variant | Deciding rules sent | Mean chars sent | Mean rule ids | Coverage |
|---|---|---|---|---|
| v18 preload (top 5, at most 3 implied rules) | none of the three | 5,814 | 9.0 | 0.762 |
| Top 8 instead of 5 | 11.3.1.2, 11.27.2, 10.12 | 6,724 | 11.0 | 0.733 |
| Siblings within the same limit of 3 (prototype) | 11.27.2, 10.12 | 6,362 | 10.0 | 0.748 |
| **Siblings with their own limit of 3 (v19)** | 5.7.2 (both items), 11.27.2, 10.12 | 7,136 | 11.6 | 0.762 |

**Top 8 crowds out other context.** The 8,000-character budget then has no room for:

- 15 more "See" rules;
- 16 more sub-rules;
- 11 more card-type rules;
- 2 more card lookups.

That is why coverage falls.

**Siblings with their own limit come last.** Only sibling rules that don't fit go unsent (98 of them). On all 97
items, everything else the preload sends is byte-identical to v18.

## The change (prompt v19)

- **`preload.implied_rules`** gains the kind `sibling`.
  - For each search hit in order, it adds the rule just before and just after it under the same parent, when that
    rule is 300 characters or shorter (`CHILD_MAX_CHARS`).
  - It has its own limit, `MAX_SIBLINGS = 3`, and runs after sub-rules, "See" links and card types.
  - Like them, it reads only the rules data, never the question.
- **`scripts/eval_retrieval.py --preload`** reports a sibling-only variant and `max_siblings`. The previous default
  stays as the variant `children+see+card_type`.
- **`ASSISTANT_PROMPT_VERSION`** moves to `assistant-chat-v19`. There is no prompt text change.

## Caveats

- **This change was chosen by reading quiz misses.** It is a general mechanism, but the gain measured on these
  questions will be larger than the gain in general.
- **11.3.1.2 is still not sent.** The Adrenaline question gets only 11.27.2, and the Blocker misreading stays.
- **The version stamp alone moves single runs by up to 3 points**
  ([engine-scenario-quiz-noise-2026-11-25.md](engine-scenario-quiz-noise-2026-11-25.md)). So a v18 against v19
  batch should be judged on cody-quiz2-22, official-46f2758e, official-74bedc21 and official-52a67afb, and on whether
  the other flips net out.
