# An effect's sell is not the turn's Sell a Card action (2026-12-03)

Dated record. Engine `0.4.104-audit-call-pending` -> `0.4.105-effect-sell-not-action`.

## Rule

The Comprehensive Rules of 2026-11-17 reverse 11.12.2.2:

| | 11.12.2.2 |
|---|---|
| Snapshot 2026-10-29 | An effect that says to "Sell" **does** count as a player's "Sell A Card" Main phase action. |
| Official, 2026-11-17 | An effect that says to "Sell" **does not** count as a player's "Sell A Card" Main phase action. |

Batch V45 ([api-admission-batch-v45.md](api-admission-batch-v45.md)) read the old text as using up the turn's sell, and
noted that reading as open. The new text settles it the other way. The committed rules snapshot still holds the
2026-10-29 text until the Comprehensive Rules refresh lands as its own change.

## Change

- `packages/engine/src/program-sell.ts`: `SELL_TOP_OF_DECK` (Bootleg Black Sapphire Show, the one admitted effect-sell
  Program) no longer sets the turn's `sellsThisTurn` to the limit. The card still goes face-down and ready to the Eddies
  area with no Sell tag and no reveal (11.12.2.1).
- `tests/api-admission-batch-v45.test.ts`: after Bootleg resolves, `sellsThisTurn` is 0 and selling from hand is still
  offered. The test failed on the old engine before the change.

## Baselines

`npm run baseline:regenerate -- --preserved fc088dd`, committed separately: 37 replay families and 2,400 original
decisions preserved. Of 44 changed fixtures, 42 differ only in pins, action ids and legal-action order. The two matrix
summaries also record each trusted position 12 bytes longer, from the longer version string. No chosen action, event or
final state changed, so no baseline game exercised an effect sell followed by a sell from hand; the V45 test covers it.

The engine-derived data was regenerated in its own commit: `build_oracle_positions.py`,
`build_oracle_positions.py --eval --seeds 6`, `build_engine_tf_items.py` and `eval_engine_check.py`. Every row matches
its old content apart from pins and ids, and the held-out `engine_check` result is unchanged (5,743 questions, 5,227
correct, 0 wrong). `eval_engine_scenarios.py --check` was up to date.
