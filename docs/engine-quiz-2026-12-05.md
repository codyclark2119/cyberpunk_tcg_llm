# Engine quiz v1 (2026-12-05)

Dated record of scope 4 in [plan-engine-first-2026-12-05.md](plan-engine-first-2026-12-05.md). It is a held-out
set of 396 Yes/No questions whose answer key is the engine. It sits beside the gold sets and never counts as gold.

**Status:** built and checked on the engine. It does not count in any measurement until Cody accepts the review
sample below. No model has answered it yet.

## What it is

- **Files:** `data/engine_quiz/engine-quiz-v1.jsonl` and its manifest, written by `scripts/build_engine_quiz.py`.
  The eval reads it as it does any multiple-choice set:
  ```bash
  python scripts/eval_assistant.py --set data/engine_quiz/engine-quiz-v1.jsonl --model models/qwen3-8b-4bit --name eq-8b --max-tokens 4096
  ```
- **Positions:** 12 seeded games on the Demo decks, played by the baseline policy on the engine worker, under the
  seed prefix `engine-quiz-v1`. The builder refuses the training and oracle prefixes. A test checks that nothing
  under `games/` and neither training builder mentions the quiz.
- **Questions:** the five classes of the engine-verified legality items (`build_engine_tf_items.py`), always worded
  as a question and answered Yes (A) or No (B).
  - A Yes question asks about an action the engine offers.
  - A No question asks about a plausible action in the same position that the engine does not offer.
- **Guards:**
  - **The consistency audit** drops any question whose stated facts carry both labels.
  - **The gold leak guard** dropped 0.
  - **A new filter** drops questions that name the Unit under attack and another of your cards by the same name.
    The first review found one ("attacking your Corpo Security ... your Corpo Security is ready"), and the filter
    dropped 5.
  - **Balance:** each class keeps at most 60 per label, with Yes and No equal.
- **Eval tab:** the page lists the set after the gold sets, marked "engine-labelled, not gold". Notes on its
  questions go to `eval/notes/` as for any set. `eval_store.py` is the only file under `games/` that names its
  folder, and only the Eval tab imports it, so the set cannot reach a prompt. `test_engine_quiz.py` checks both.
- **Checks:** 40 rows replayed on the engine matched their labels, and `--check` rebuilds the set byte for byte.
- **Engine and cards:** `0.4.105-effect-sell-not-action`, 605 positions and 25 distinct cards.

| Class | Questions | Reasons a No question is No |
|---|---|---|
| Declare an attack | 120 | spent 22, lagging 19, not your Main phase 19 |
| Attack a target | 110 | the target is ready 55 |
| Play from hand | 120 | can't pay 42, not your Main phase without [QUICK] 14, no Unit to equip 4 |
| Block | 22 | no [BLOCKER] 10, spent 1 |
| Sell | 24 | no Sell Tag 8, not your Main phase 4 |

## Limits

- **It measures engine-checkable legality only.** It covers whether a Unit can attack, a card can be played or sold,
  and a Unit can block. It does not cover rule timing or effect wording, so it complements the mixed quiz and does
  not replace it.
- **Coverage is narrow:**
  - only the Demo card pool, with 25 cards appearing;
  - only positions the baseline policy reaches;
  - few block and sell questions;
  - no Legend calls, Gig rolls or React-step plays. Composed scenarios for those are a later step.
- **Labels hold for this engine version.** Each row records the engine version, seed, decision index and state
  hash.
- **Cost:** at the greedy 8B's pace of about 25 seconds a question, the whole set takes about 2.75 hours per arm.

## Review sample (for Cody)

This is 20 questions: 2 Yes and 2 No from each class, picked by a hash of the id. "Why" is the fact the builder
says decides the answer.

Please mark each one valid or not within the established rules, here or as a note on the question in the Eval
tab. An invalid question points to a builder fault,
and that fault gets fixed for the whole class, never by editing a row.

| # | Id | Class | Question | Engine | Why | Valid? |
|---|---|---|---|---|---|---|
| 1 | `eq-92ef1e9a6b27e4` | attack-declare | It is your turn, in your Main phase. Your Dexter DeShawn: One Last Chance is a ready Unit on your field, and it is not lagging. The rival has 1 spent Unit on their field and 5 Gig dice in their Gig area. Can your Dexter DeShawn: One Last Chance attack now? | Yes | Your Dexter DeShawn: One Last Chance is ready and not lagging, it is your Main phase, and the rival has a spent Unit to attack. | |
| 2 | `eq-804100f603bb96` | attack-declare | It is your turn, in your Main phase. Your Psycho Squad is a ready Unit on your field, and it is not lagging. The rival has 0 spent Units on their field and 2 Gig dice in their Gig area. Can your Psycho Squad attack now? | Yes | Your Psycho Squad is ready and not lagging, it is your Main phase, and the rival has Gig dice to attack. | |
| 3 | `eq-28874ca24c1f68` | attack-declare | It is your turn, in your Main phase. Your Secondhand Bombus is a spent Unit on your field. The rival has 0 spent Units on their field and 2 Gig dice in their Gig area. Can your Secondhand Bombus attack now? | No | Your Secondhand Bombus is spent. | |
| 4 | `eq-3cf1186002977e` | attack-declare | It is your rival's turn. Their Delamain Cab is attacking your Corpo Security, and you are in the React Step of that attack. Your Goro Takemura: Hands Unclean is a ready Unit on your field, and it is not lagging. It is a Legend that went solo. The rival has 1 spent Unit on their field and 6 Gig dice in their Gig area. Can your Goro Takemura: Hands Unclean attack now? | No | It is your rival's turn, so it is not your Main phase. | |
| 5 | `eq-416c4513cff2d6` | attack-target | It is your turn, in your Main phase. Your Field Operator is ready and not lagging, and you may declare an attack with it now. The rival's Delamain Cab is a spent Unit on their field. The rival has 1 spent Unit in all. Can your Field Operator attack the rival's Delamain Cab? | Yes | The rival's Delamain Cab is spent. | |
| 6 | `eq-31056fa644ee65` | attack-target | It is your turn, in your Main phase. Your Field Operator is ready and not lagging, and you may declare an attack with it now. The rival's Evelyn Parker: Scheming Siren is a spent Unit on their field. The rival has 1 spent Unit in all. Can your Field Operator attack the rival's Evelyn Parker: Scheming Siren? | Yes | The rival's Evelyn Parker: Scheming Siren is spent. | |
| 7 | `eq-634f0edecfac76` | attack-target | It is your turn, in your Main phase. Your Delamain Cab is ready and not lagging, and you may declare an attack with it now. The rival's Field Operator is a ready Unit on their field. The rival has 1 spent Unit in all. Can your Delamain Cab attack the rival's Field Operator? | No | The rival's Field Operator is ready. | |
| 8 | `eq-13a7a0bfa35faf` | attack-target | It is your turn, in your Main phase. Your Dexter DeShawn: One Last Chance is ready and not lagging, and you may declare an attack with it now. The rival's Goro Takemura: Hands Unclean is a ready Unit on their field. It has [BLOCKER] and [GO SOLO]. The rival has 1 spent Unit in all. Can your Dexter DeShawn: One Last Chance attack the rival's Goro Takemura: Hands Unclean? | No | The rival's Goro Takemura: Hands Unclean is ready. | |
| 9 | `eq-1ac580a143b97d` | block | It is your rival's turn. Their Delamain Cab is attacking your Corpo Security, and you are in the React Step of that attack. Your Goro Takemura: Hands Unclean is on your field; it is ready and not lagging, and it has [BLOCKER]. Can your Goro Takemura: Hands Unclean use [BLOCKER] to block this attack? | Yes | Your Goro Takemura: Hands Unclean is ready and has [BLOCKER], and this is the React Step of your rival's attack. | |
| 10 | `eq-f839ed8d741e19` | block | It is your rival's turn. Their Dexter DeShawn: One Last Chance is attacking your Gig area, and you are in the React Step of that attack. Your Corpo Security is on your field; it is ready and not lagging, and it has [BLOCKER]. Can your Corpo Security use [BLOCKER] to block this attack? | Yes | Your Corpo Security is ready and has [BLOCKER], and this is the React Step of your rival's attack. | |
| 11 | `eq-8b2cca3096fc25` | block | It is your rival's turn. Their Delamain Cab is attacking your Gig area, and you are in the React Step of that attack. Your Swordwise Huscle is on your field; it is ready and not lagging, and it lacks [BLOCKER]. Can your Swordwise Huscle use [BLOCKER] to block this attack? | No | Your Swordwise Huscle lacks [BLOCKER]. | |
| 12 | `eq-1cefd79e02cb08` | block | It is your rival's turn. Their Secondhand Bombus is attacking your Gig area, and you are in the React Step of that attack. Your Emergency Atlus is on your field; it is ready and not lagging, and it lacks [BLOCKER]. Can your Emergency Atlus use [BLOCKER] to block this attack? | No | Your Emergency Atlus lacks [BLOCKER]. | |
| 13 | `eq-62982a48aa293e` | play-from-hand | It is your turn, in your Main phase. You have Emergency Atlus in your hand, a Unit; it costs 3 €$. To pay costs, you have 1 Eddie ready in your Eddies area and 2 face-down Legends ready in your Legends area. Can you pay for Emergency Atlus and play it from your hand now? | Yes | It is your Main phase, and your ready Eddies and Legends cover its cost of 3 €$. | |
| 14 | `eq-3e2cc6f4073bbd` | play-from-hand | It is your turn, in your Main phase. You have Kiroshi Optics in your hand, a Gear; it costs 1 €$. To pay costs, you have 0 Eddies ready in your Eddies area and 1 face-down Legend and 1 face-up Legend with a Sell Tag ready in your Legends area. You have 0 Units on your field and 1 face-up Legend in your Legends area. Can you pay for Kiroshi Optics and play it from your hand now? | Yes | It is your Main phase, and your ready Eddies and Legends cover its cost of 1 €$. | |
| 15 | `eq-0dfbbb6ec2b546` | play-from-hand | It is your turn, in your Main phase. You have Corpo Security in your hand, a Unit; it costs 2 €$. To pay costs, you have 0 Eddies ready in your Eddies area and 1 face-down Legend ready in your Legends area. Can you pay for Corpo Security and play it from your hand now? | No | Its cost is 2 €$, more than your ready Eddies and Legends can pay. | |
| 16 | `eq-51f8a2913ee146` | play-from-hand | It is your rival's turn. Their Psycho Squad is attacking your Gig area, and you are in the React Step of that attack. You have Mantis Blades in your hand, a Gear that lacks [QUICK]; it costs 1 €$. To pay costs, you have 1 Eddie ready in your Eddies area and 1 face-up Legend with a Sell Tag ready in your Legends area. You have 0 Units on your field and 3 face-up Legends in your Legends area. Can you pay for Mantis Blades and play it from your hand now? | No | It is your rival's turn, and Mantis Blades lacks [QUICK]. | |
| 17 | `eq-b5e40544a552fc` | sell | It is your turn, in your Main phase. You have Mandibular Upgrade in your hand; its card has a Sell Tag. You have sold 0 cards this turn. Can you sell Mandibular Upgrade now? | Yes | Mandibular Upgrade has a Sell Tag, it is your Main phase, and you have not sold a card this turn. | |
| 18 | `eq-4dc753f0d472b0` | sell | It is your turn, in your Main phase. You have Afterparty at Lizzie's in your hand; its card has a Sell Tag. You have sold 0 cards this turn. Can you sell Afterparty at Lizzie's now? | Yes | Afterparty at Lizzie's has a Sell Tag, it is your Main phase, and you have not sold a card this turn. | |
| 19 | `eq-cbd838a11ee253` | sell | It is your rival's turn. Their Field Operator is attacking your Gig area, and you are in the React Step of that attack. You have MT0D12 Flathead in your hand; its card has a Sell Tag. Can you sell MT0D12 Flathead now? | No | It is your rival's turn, so it is not your Main phase. | |
| 20 | `eq-332072d819d8a9` | sell | It is your turn, in your Main phase. You have Field Operator in your hand; its card lacks a Sell Tag. You have sold 0 cards this turn. Can you sell Field Operator now? | No | Field Operator lacks a Sell Tag. | |
