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

## Fix scope 3, part 1: trigger order (2026-12-02, engine 0.4.102-audit-trigger-order)

| # | Rules | Change |
|---|---|---|
| T3 | 10.13, 10.14.1 | The turn player still resolves first. Once a player has started resolving a batch, they finish all of their pending effects, new ones included, before the other player resolves theirs. Before, the turn player's new effect cut into the rival's remaining group, a state the trigger validator itself rejected. `nextTriggerGroup` and the `INVALID_TRIGGER_PRIORITY` check now share `resolvingPlayer` (`trigger-queries.ts`). |
| T2 | 11.4.2.2.1, 11.4.3, 10.13 | "Wins a fight" triggers (Satori, Sword of Saburo; Johnny Silverhand: Never Stop Fighting) no longer resolve in a batch of their own before the fight's defeats. They are captured before the defeats move anything, like "loses a fight" bindings, and resolve in the post-fight DEFEAT batch together with the DEFEATED triggers and fired next-fight outcomes. The old order was a documented approximation (combat-triggers-report.md, V46, V47, V51); the FIGHT trigger origin is no longer started. |

Tests that asserted the old order now assert the new one: `tests/combat-triggers.test.ts` (Satori ordering after the
defeat, Satori after Reboot's prevention) and `tests/private-information.test.ts` (Kiroshi and Satori). Regression tests:
`tests/audit-fixes-scope3.test.ts`. Replays with a fight won by a Unit with a "wins a fight" trigger change their event
order and, where that trigger now shares a batch with DEFEATED triggers, gain or lose ordering choices.

T1 (a Legend Called by an effect resolves its {Call} as a pending effect) and T4 (Lizzy Wizzy plays her Program inside her
effect) are later parts of this scope.

## Fix scope 4: public information (2026-12-03, engine 0.4.103-audit-public-info)

| # | Rules | Change |
|---|---|---|
| H1 | 5.3.2 | Mother of Daemons' steal-prevention offer no longer depends on the defending player's hand. Before, the offer appeared only when they held a card that could pay for it, so its presence revealed their hand. Now it is offered whenever a Gig could be prevented; with no matching card only the decline is legal (`nextPreventableGig`, `steal-prevention.ts`). |
| H2 | 5.3.2 | Four public lasting effects were in the state but missing from observations: attack locks, steal reductions (Take Control, V57), fight power grants and fight defeat immunities (V58). `observe()` now reports them for both seats, with the controlling player as a seat (`observation.ts`). |

Tests: `tests/api-admission-batch-v99.test.ts` (the decline-only offer) and `tests/api-admission-batch-v57.test.ts` (both
seats observe the steal reduction). Replays where Mother of Daemons faces a steal without a paying card gain a decline-only
choice, and observation hashes change where these effects exist.

## Fix scope 3, part 2: free-Called {Call} (2026-12-03, engine 0.4.104-audit-call-pending)

Cody asked for accuracy over ease, and the rules call for the {Call} to be an ordinary pending effect:

- 5.7.3: an effect that says "Call a Legend" uses the Call a Legend action, so a free Call makes a Called Legend and its {Call} triggers (11.22.1).
- 11.22.2 and 10.14: the {Call} becomes pending when the Legend is revealed, in the middle of the calling effect, and waits only for that effect to finish.
- 10.12, 10.13 and 10.14.1: its controller orders it among their own pending effects; the players' order is unchanged.
- 9.6 and 9.17: pending effects resolve before the React Step and before the attack ends.

| # | Change |
|---|---|
| T1 | A free Call (Tyger's Whisper, T-Bug, Arasaka Emergency Radioport) adds a `WHEN_CALLED` binding to the batch resolving now, recorded in `effectCalls`. Chrome Reverie's free Call, made by a Program outside any batch, waits in `turnHistory.callTriggers` and joins the action's next batch, or starts a `CALL` batch as the action ends. When the controller picks the {Call}, the batch is set aside (`resolution.suspendedBatch`, phase `CALL`) and the {Call} resolves through the same Legend activation a paid Call uses, so all seven {Call} shapes keep their reviewed handling. The batch then resumes, with any "when spent" or Rival-change bindings the {Call} caused joining it. `turnHistory.queuedCall` and `queuedCallsNext`, which resolved the {Call} only after the action or attack, are removed. |

Before, V: Streetkid Called by the Radioport trashed 3 only after the attack ended, and a {Call} could never be ordered before another pending effect. Tests: `tests/audit-fixes-t1.test.ts` (ordering in both directions, before the React Step; the set-aside batch's validation), and the V84, V86 and V87 tests and `tests/audit-fixes-scope1.test.ts` (B7), which now expect the {Call} inside its batch.

Not changed: the paid Call action still resolves its {Call} at once. When paying for it spends an equipped card, a "when spent" trigger can be pending with the {Call}, and 10.12 would let the player order them; that is a follow-up. T4 (Lizzy Wizzy plays her Program inside her effect) is not part of this change.
