# Engine card audit and fixes (2026-11-26)

A read-only audit compared all 150 admitted cards (master 8a977c7) with their printed text, errata and the Comprehensive
Rules snapshot of 2026-10-29. Six reviewers covered the core rules (sections 8 to 11), the 78 rules readings stated in the
admission docs, and four card-fidelity groups. Every card's printed data matched its source, and real play ships all 150
revisions as reviewed. Card fidelity: 131 OK, 11 questionable readings, 7 suspected bugs, 1 snapshot mismatch. The full
findings are a project document ("Engine card audit findings"); this record lists what was fixed in the repository.

## Fix scope 1 (PR #112, engine 0.4.99-audit-fixes-scope1)

| Id | Cards | Fix |
| --- | --- | --- |
| B1 | Safety Override | A fired next-fight-outcome defeat paused for an owner-order choice (ordinary Gear on the defeated Unit) threw a TypeError; it is now compared with its registered effect. |
| B2 | Alt Cunningham: Soulkiller Architect, Lizzy Wizzy | A Program bottom-decked after a trash or queued free play kept failing its this-turn record validators (`INVALID_TEMPORARY_POWER`); `played-program.ts` accepts that zone (rules 4.14, 10.23, 11.15.3). |
| B3 | Lizzy Wizzy with Judy Álvarez: Braindance Maestro | A started queued Program play may run the trigger batch its own play starts. |
| B7 | Arasaka Emergency Radioport, T-Bug | A second free Call in one window queues in `turnHistory.queuedCallsNext` instead of overwriting the first. |

Regression tests: `tests/audit-fixes-scope1.test.ts`. Regeneration 0e52bdb: preserved replays unchanged; pins only.

## Fix scope 2 (engine 0.4.100-audit-fixes-scope2)

| Id | Cards | Fix |
| --- | --- | --- |
| B4 | Appetite for Destruction | "Wins a fight by 3+ power" is measured from the winner's side, so a lower-power win (Johnny Silverhand against a CORPO Unit) no longer qualifies. |
| B5 | Les Élémens | "Lowest-power" compares referenced power, so a negative value ties with 0 (2.10.1). |
| B6 | Royce: Psycho on the Edge | His complete Demo shape is pinned in the field-Legend support, so his printed {Go Solo} is offered (cost 6), and "this Legend has +2 power for each of its equipped Gear" applies on the field as well as in the Legends area. |
| M1 | Take Control | For an effect steal, "steals 1 fewer" comes off the effect's fixed count of 1, not off the stealer's power-based attack allowance. |

Regression tests: `tests/audit-fixes-scope2.test.ts` (each fails on the previous engine).

## Not changed

- Muamar Reyes ("Adjust a Gig by 1" offers keep) and Viktor Vektor: Sit Down and Relax (null cost stored as NONE, not
  DASH) need new card revisions, since reviewed revisions are never edited in place; pending a decision.
- Trigger timing (Called Legend {Call}, Satori's "wins a fight" order, rule 10.14.1 group order, Lizzy's in-effect play),
  hidden-information leaks (Mother of Daemons offer, V57/V58 observations) and the unruled readings are later scopes.

## Scenario field Legends (2026-12-02, engine 0.4.101-scenario-field-legends)

Cody's ruling: a Legend with {Go Solo} may legitimately be on the field as a Unit, because it could have been played there.
`composeScenario` (`packages/engine/src/scenario.ts`, described in [engine-scenario-2026-11-21.md](engine-scenario-2026-11-21.md))
now accepts such a Legend in a `field` entry, with the same `{card, readiness, gear?}` shape. The engine must support its
field entry (`supportsFieldLegend`). It is placed face up on the field with the `GO_SOLO` status and counts as one of the
player's three deck Legends, so `legends` lists only the other two; the unique-Legend and RAM rules apply across both lists.
A Legend without supported {Go Solo} in `field` is still `WRONG_CARD_TYPE`. Tests: `tests/engine-scenario.test.ts`.
