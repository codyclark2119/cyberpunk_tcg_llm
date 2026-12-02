# Engine probe and restriction check: v13 Mac runs and the probe fix (2026-12-02)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on.
Prompt assistant-chat-v13 (master 5a6fa19: PR #110 engine probe, PR #111 restriction check).

## v13 runs (2026-12-01)

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v13, both on | 29 | 32 | 32 | 29/37 |
| v13, `--no-engine-probe` | 29 | 32 | 32 | 29/37 |
| v9 (reference, 2026-11-25) | 35 | 35 | 36 | 31/37 |
| v9b stamp-only rerun | 32 | 32 | 35 | 32/37 |
| v10 `--no-preload-demos` | 32 | 34 | 33 | 29/37 |

The `--no-verify-restrictions` arm stalled at its first run and is not reported here.

- Engine probe: the model wrote an engine_scenario call on all 68 card items (123 calls with retries), and the tool
  rejected every one. The causes were a `seat` key on each player, the acting card written as `target`, null
  fields, Programs, Gear and Legends placed on the field, only one player listed, and placeholder slugs. A rejected
  probe adds nothing to the conversation, so the probe-off arm matched item for item.
- Restriction check: it ran on 60 answers. 58 kept their letter, 2 went from wrong to right, and none went from
  right to wrong.

## Probe fix (prompt v14)

- `engine_scenario.normalize` rewrites the slips that have only one reading, and the report lists them under
  `adjusted`:
  - drops `seat` keys and null or empty fields;
  - adds an empty rival when only one player is listed;
  - moves a Program or Gear written on the field to the hand;
  - places a Legend written on the field face up in the Legends area, or face down when it was written in the hand;
  - drops placeholder and Legend slugs from decks;
  - reads eddies and gig values as numbers;
  - reads the acting card from `target` when a step lacks `card`.
- `complete_setup` fills Legends up to three when a player lists one or two.
- The probe prompt gains placement rules and one worked example.
- Replaying the 123 recorded v13 probe calls through the new tool (no model needed) gives these results:
  - 78 now reach the engine: 14 play every step, and 64 stop at a step the engine does not offer, with the offers
    listed.
  - Of the 35 still rejected, 10 calls were not valid JSON, 18 are attacks with no single reading of the attacker,
    and the rest use a D20 die, put players' fields at the top level, or repeat a die.
- Pending engine change (card-audit thread): a Legend with Go Solo may be placed on the field as a Unit.
