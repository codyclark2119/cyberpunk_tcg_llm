# Search opponent bot: engine speed and design (2026-12-05)

Dated record of step 5 in [plan-engine-first-2026-12-05.md](plan-engine-first-2026-12-05.md): how fast the engine
runs in-process, and a design for a bot that picks moves by searching with the engine. The bot lives outside
`packages/engine` and calls only the engine's own functions (Cody, 2026-12-05).

## Engine speed

`scripts/bench-engine-playouts.ts` plays seeded random games on the Demo decks in one Node process.

- It calls `listLegalActions` and `applyAction` in a loop.
- It picks uniformly among the offers, sorted by `actionId` so that the pick depends only on the seed.
- It sits outside the engine identity, so it needs no baseline regeneration.

Run on an idle Mac on AC power, `--games 20 --seed bench-v1 --max-actions 1500`:

| Measure | Result |
|---|---|
| Actions per second | 41 (29 on 2026-12-05 while a model batch ran) |
| Time per action | 8.7 ms to list the offers, 15.5 ms to apply one |
| Actions per game | median 122, range 76 to 172; median 13 turns; no game hit the cap |
| Time per game | 2.9 s |
| How games ended | 16 by Gigs at the start of a turn, 4 by Gigs in overtime |
| Winner | the first seat's player 13 times, the second's 7 |

A second run under the CPU profiler gave the same rate (40.8 actions per second). **The rules themselves are a small
part of the cost.**

- About 80% of the time is spent inside `validateState`, which both `listLegalActions` and `applyAction` run on
  the whole state each time.
- By self time, the biggest costs are:
  - canonical encoding in `packages/domain/src/canonical.ts`: about 37%;
  - zod schema checks: about 15%;
  - `structuredClone`: 7%;
  - garbage collection: 4%;
  - hashing: 3%.

### What this means for search

- **Search with full random play-outs is out at this speed.** One random game takes about 3 s, so a 2-second move
  would not finish even one.
- **What does fit today:** a short look-ahead that scores positions with an evaluation function. A 2-second move
  allows about 80 engine calls, which is enough for the bot's own turn of about 9 actions.
- **An engine fast path would help most.** It would skip re-validating a state the engine itself produced in the
  same process, and keep full validation wherever a state enters from outside: worker requests, stored records and
  composed scenarios. Since validation takes 80% of the time, the gain would be at most about 5×.
  - This is an engine-area change, so it is a request to the engine's owner.
  - It needs an identity bump and a baseline regeneration (40 to 60 minutes on the Mac).
  - It should not change any replay, since only the checks are skipped.

## Design

### Hidden information

The bot must choose only from what its seat can see.

- It searches over **determinisations**: full states that match its view, with everything it cannot see filled in
  at random.
- What it can see is defined by `observe(state, seat)`, not by rules written into the bot:
  - every field that `observe` shows the bot is kept;
  - every other card slot (the rival's hand, both decks' order, anything face down that the seat cannot see) is
    refilled by shuffling the unseen cards. The unseen cards are each known deck list minus the cards the seat has
    seen.
- **The random seed and counter are replaced in every sampled state.** Otherwise the bot would know future dice
  rolls and draws.
- **The guard is a test:** two true states with the same `observe(state, seat)` must give the same choice under the
  same bot seed. Hidden cards are permuted and the seed is changed between them.

### The determiniser as built (step 6a, 2026-12-05)

`scripts/search-bot/determinize.ts`, tested by `tests/search-bot-determinize.test.ts`. Demo format only.

- **What counts as seen:**
  - every card id the seat's observation names;
  - every face-down card the seat remembers (its own `privateKnowledge`).
  - Anything else must sit in a deck, hand, Eddies or Legends zone of its owner, or the call fails.
- **Content:** the unseen cards' contents are dealt back at random, Legends slots first, then Eddies, deck and hand.
  Each slot gets only content it may legally hold.
- **Ids:**
  - Instance ids follow deck-list order, so an id would reveal which card it is. Unseen cards therefore get the
    unseen ids in a fixed order.
  - Every reference to an unseen id elsewhere in the state follows its slot to the new id. Examples are a pending
    Legend call, payment sources and other seats' memories.
  - A card id used as an object key fails the call.
  - Payment options are re-sorted, because the engine orders them by card id.
- **The seed:** a bot-derived seed that reproduces the recorded first-player rolls, plus a random counter offset.
  It is found once per bot seed and cached.
- **Checks on every call:** the engine's `validateState`, and an unchanged observation hash for the seat.
- **Matching moves back:** `offerKey` names an offer by slots, and a choice by the options it picks. The bot maps
  the move it chose in a sampled state back to the real offer this way.
- **The tests:**
  - observation and validation on about 50 seat-positions;
  - invariance: the output is byte-identical from two different true states with the same view;
  - hidden hands and the seed vary between samples;
  - the acting seat's offers match by `offerKey`, with each key unique.
- **Speed:** about 14 ms per call, and 25 ms for the first, which includes the seed search. This was measured while
  a model batch ran.
- **Residual risk:** any id-ordered list that `validateState` does not check would keep its old order. Payment
  options were the only such list in the test positions, and the offer test would catch one that changes what the
  seat may do.

### How the bot gets a state (decided: route 1)

Today a bot in `play_match` (`games/cyberpunk/local_match.py`) sees only its public observation and the offered
actions. Search needs a full state to simulate, so there are two routes:

1. **The runner hands the bot the true state.** The first thing the bot does is run its determiniser, and the
   invariance test above guards the boundary. This needs no engine change and is quicker to build.
2. **The engine gains a determinise operation** (engine area). It returns a sampled state for a seat with a new seed,
   and the bot only ever sees that output. This is the cleaner boundary.

**Decision (Cody, 2026-12-05): route 1.** The runner hands the bot the true state, and the invariance test is a
hard gate. Route 2 stays open if the bot is kept.

### Search

The budget counts engine calls, not wall-clock time, so a match replays the same way and survives a reversed list of
offers. Offers are sorted by `actionId` before any choice.

- **Prototype, on today's engine: flat Monte Carlo over determinisations.** For each offered action, and for each
  of a few sampled states:
  1. Apply the action.
  2. Finish the bot's turn with the baseline policy (`baseline_action_id`).
  3. Score the position.

  The bot plays the action with the best mean score.
- **The evaluation** uses only public state features: Gigs and their values for each seat, the power of ready and
  spent Units, cards in hand, Eddies and Legends. It never uses card names. The weights are set by hand first and
  tuned later by self-play.
- **With the fast path: information-set Monte Carlo tree search.** It searches across both players' turns, with short
  play-outs that end in the same evaluation.

### Measuring strength

- **Opponents:** win rate against `baseline_action_id` and against uniform random play, over seeded matches on the
  Demo decks.
- **Seats alternate.** In random play the first seat won 13 of 20, so seat order matters.
- **Sample size:** 200 matches give a 95% interval of about ±7 points on a win rate.
- **A match record per game**, so `audit_match_records.py` can replay it.

### Integration

- **A long-lived Node bot process,** like `scripts/engine-worker.ts`, speaking JSON lines: a state and a seat in, an
  offered `actionId` out. Inside a simulator match the simulator's offers are the authority, and this bot simulates
  this engine's rules, so the two can disagree.
- **A new policy kind in `play_match`.** The play UI ([local-play-ui.md](local-play-ui.md)) offers it as an
  opponent and in bot-against-bot jobs, so the bot has a UI from its first PR.

## Next steps

- **Step 6a:** the determiniser and its invariance tests.
- **Step 6b:** the flat Monte Carlo bot, its Node process, the `play_match` policy kind and the play UI option.
- **Step 6c:** the strength measurement, recorded as a dated doc.
- **Separately, a request to the engine's owner** for the validated-state fast path, and later for a determinise
  operation if route 2 is chosen.

**Open questions for Cody:**

- The move budget, counted in engine calls.
- Whether the benchmark should be added to the validation console, or stay a one-off measuring script.
