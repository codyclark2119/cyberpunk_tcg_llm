# Plan: engine first, a larger model, a held-out engine quiz, and a search opponent (2026-12-05)

Dated plan. On 2026-12-05 Cody approved four scopes from a step-back review of the project:

- a larger-model test;
- moving rules-chat work toward the engine answering;
- a held-out question set built from the engine;
- a search-based opponent bot.

This records what four read-only surveys found, and the steps proposed for each scope. Each step is its own PR. Its
coder prompts are shown to Cody before they run.

## The review in short

- **Rules chat.** The design is right for a game in open beta:
  - rules and card text are looked up each time, not trained in;
  - the engine is the answer key;
  - a local model writes the answer.

  Three things hold it back:
  - The 8B misreads rules it was given ([answer-voting-2026-12-05.md](answer-voting-2026-12-05.md)).
  - The engine probe sets up only one action on a fixed board.
  - The quiz is too small to steer by: 97 keyed questions, about 14 of them near-copies, and noise of about ±3.6.
- **Opponent bot.** A language model is the wrong tool for choosing moves: 1.4 s per move, weak tactics. The engine
  already enumerates every legal action, so the standard method is search with the engine as the simulator.

## What the surveys found

### Models on the Mac

- **Only the 4B and 8B can run.** `models/` has full weights only for `qwen3-4b-4bit` and `qwen3-8b-4bit`.
- **The larger folders hold only configs and tokenizers.** These are `qwen3.8-27b-8bit` (dense, 64 layers) and
  `qwen3-next-80b-a3b-thinking-4bit` (512 experts, 10 per token). Their weight files are gone, so any larger-model
  run needs a download first.
- **Old runs on the 2026-11-12 quiz:**
  - The 27B wrote a median of 580 to 829 tokens per question at 10 to 12 tokens/s. That would be slow on 104
    questions.
  - The 80B MoE wrote a median of 1,587 and lost 2 to 7 questions to the length limit.
- **The worker allows up to 16,384 tokens per step and a 32,768-token prompt.** The eval takes `--max-tokens` up to
  16,384.

### What `composeScenario` already supports (engine side, no change needed)

**At compose time:**

- per seat: field Units (ready or spent, with Gear), three Legends (up or down), hand, trash, deck order and Eddies;
- Gigs: one per die type, D4 to D12, so up to five a seat;
- the turn number and the active seat.

**Steps after composing:** `PLAY_CARD`, `SELL_CARD`, `GO_SOLO`, `DECLARE_ATTACK`, `DECLARE_BLOCKER`,
`ACTIVATE_ABILITY`, `CALL_LEGEND`, `ROLL_GIG`, `CHOOSE`, `PASS_REACT` and `END_TURN`, up to 8.

- A play in the React step is reachable after `DECLARE_ATTACK`.
- A choice between pending effects is a `CHOOSE` step matched by label.

**What `engine_template.py` (assistant side) uses today:**

- one play;
- a rival attack first on the rival's turn;
- one D6 Gig showing 3;
- 10 Eddies;
- up to six extra cards.

So most of the probe's limits are in the template, not in the engine. What composing cannot express is history:

- a pending trigger with no step before it;
- combat already in progress;
- "this turn" facts such as cards already played or sold.

### Engine-verified items that already exist

- **Yes/No legality items:** `scripts/build_engine_tf_items.py` built 744 of them from baseline self-play on the
  Demo decks:
  - classes: attack-declare, attack-target, play-from-hand, sell and block;
  - each label is checked by replaying the seed on the engine.
- **They are not held out.** They fed the LoRA training set (`build_tf_dataset.py --scenarios`).
- **The held-out positions** (`engine-oracle-eval-v1`, 309 positions) are the `engine_check` eval.
- **A leak guard** compares items against every gold question.
- **Coverage gaps:**
  - Only the 29 Demo cards appear.
  - Legends, Gigs and effect timing are mostly not covered.
  - Self-play with the baseline policy reaches a narrow set of positions.

### The engine as a simulator for search

- **The engine is a set of pure functions over a full game state** (`@tcg/engine`): `createGameWithEvents`,
  `listLegalActions`, `applyAction`, `observe`, `composeScenario`.
- **Random draws are reproducible.** The random-number state (seed and counter) is part of the game state.
- **Python reaches the engine only through the worker.** Each call resends the full state and validates it. Recorded
  speed is 17 to 19 actions per second, which is too slow for tree search. Search should run in-process in
  TypeScript.
- **Two operations are missing:**
  - a state-copy operation;
  - an operation that samples hidden cards to fit one seat's view (determinisation).

## Proposed steps

**Assistant area**, one open PR at a time:

1. **Voting results.** Record the v21 batch (greedy against `--sampler qwen3-thinking --votes 3`) and this plan.
2. **Larger-model test (scope 2).**
   - The three larger models listed under Decisions below are downloaded.
   - Run one batch on the full quiz and the official test: the 8B and each larger model, all greedy with
     `--max-tokens 8192`. Step 1 found voting within noise
     ([answer-voting-results-2026-12-05.md](answer-voting-results-2026-12-05.md)).
   - Record it as a dated doc.
   - No code change.
3. **Engine quiz (scope 4).** A new builder writes quiz-format questions to `data/engine_quiz/`, not `data/gold/`.
   - **Labels:** set by the engine.
   - **Positions** come from two sources:
     - self-play, under a new reserved seed prefix that never feeds training;
     - composed scenarios for Legends, Gigs and React-step plays.
   - **Questions** are Yes/No, plus "which of these" questions built from the engine's offers.
   - **Guards:** the gold leak guard, and a test that the set never reaches a prompt or a training file.
   - **Review:** Cody reviews a sample before it counts in a measurement.
   - **Target size:** 200 to 400 questions.
   - **What it can't cover:** it measures engine-checkable legality only, not rule misreadings about timing. It
     complements the mixed quiz and does not replace it.
4. **The engine answers more (scope 3).** All of this is in `engine_template.py` and the probe, with no engine change:
   - `engine_try` takes a short sequence of steps, for example: the rival attacks, you play a card in the React
     step, then you choose a target.
   - It takes board options: Gigs with dice and values, Eddies, and the trash.
   - A rejected request is retried once with the error text, and "a Gig" is accepted as an extra Gig.
   - When a probe ran and the answer disagrees with it, the check step shows the engine result next to the answer.
   - Measured on the full quiz, the official test and the engine quiz.

**Opponent bot**, a new area with its own PRs:

- **Step 5: speed and design (scope 5, first step).**
  - A TypeScript script outside the engine identity (no baseline regeneration) times in-process `applyAction` and
    random play-outs on the Demo decks.
  - A dated design doc covers:
    - **information-set Monte Carlo tree search**, which samples the hidden cards consistently with the bot's own
      view;
    - **how it is evaluated:** win rate against `baseline_action_id` over seeded matches;
    - **how it reaches `play_match`:** through a long-lived Node bot process that returns an offered `actionId`.
- **Step 6: prototype.** Search over the engine with a bot-side determiniser:
  - It keeps everything `observe` shows the bot.
  - It shuffles the cards the bot cannot see among the hidden slots, using the known deck lists.
  - **It replaces the random seed in every sampled state.** Otherwise the bot would know future dice rolls.
  - Tests check that the bot's choice does not change when hidden cards are permuted.

## Decisions (Cody, 2026-12-05)

1. **Download all three larger models.** All are from mlx-community and run on the pinned `mlx_lm` 0.31.3:
   - `Qwen3.6-35B-A3B-4bit`: a mixture-of-experts model (`qwen3_5_moe`), 256 experts with 8 per token, about 3B
     active parameters, 20.4 GB;
   - `Qwen3.8-27B-8bit`: dense (`qwen3_5`), 29.5 GB, the model of the older 27B runs;
   - `Qwen3-Next-80B-A3B-Thinking-4bit`: a mixture-of-experts model (`qwen3_next`), 44.8 GB.

   All three finished downloading on 2026-12-05, taking 19, 28 and 42 GB on disk.

   The newest similar model, `Qwen4-35B-A3B` (published 2026-12-04, `qwen4_moe`), needs an `mlx_lm` that the pinned
   environment lacks, so it is not used.
2. **The engine quiz may serve as a held-out measurement,** as long as each question is valid within the established
   rules. The engine sets the label, and Cody reviews a sample. It sits beside the gold sets and never counts as gold.
3. **The opponent bot may live outside `packages/engine`,** as TypeScript that calls only the engine's own functions.

**A note for the simulator bridge:** a search bot simulates this engine's rules. Inside a sim match the sim's offered
actions are the authority, so where the two sets of rules differ, the search would plan with the wrong rules.
