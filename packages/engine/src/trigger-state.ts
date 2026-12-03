import { freeProgramTargets } from "./queued-program-play";
import { supportsQuickActivationCard } from "./quick-activation-support";
import { validFreePlaySource } from "./trash-units-play";
import { handGearPlayEnabled, isEquippedDefeatBinding, validEquippedDefeatBinding } from "./hand-gear-play";
import { validatePaidPowerContinuation } from "./paid-attack-power";
import { validEndTurnDefeatBinding } from "./end-turn-defeat";
import { supportsGigChangeTriggerCard } from "./gig-change-trigger-support";
import { validGigChangeBinding } from "./gig-change-triggers";
import { supportsSpendTriggerCard } from "./spend-trigger-support";
import { supportsLegendSpendCard } from "./legend-spend-support";
import { isBraindanceProgram, programPlayAbility } from "./braindance-legend";
import { friendlyFieldUnits } from "./fight-power-grant";
import { freeGearHosts, freeGearTargets } from "./free-play";
import { attachedGear } from "./attachments";
import { isFirstHostSteal, supportsGearStealCard } from "./gear-steal-support";
import { getDiscardableCards } from "./discard";
import { supportsFreeCallUnit } from "./free-call-support";
import { freeCallSlots, lookedLegendCallable, validCallBinding } from "./free-call-effect";
import { privateLookTargets } from "./private-knowledge";
import { fightWinGuardAllows } from "./fight-win-support";
import { belowPowerStealFires } from "./below-power-steal";
import { isSearchEffect } from "./search-state";
import { supportsFreePlayCard } from "./free-play-support";
import { freePlayTargets } from "./free-play";
import { isPlayedInBatch } from "./effect-play";
import { supportsMustAttackUnit } from "./must-attack-support";
import { supportsTypeRevealUnit } from "./type-reveal-support";
import { supportsGigSearchUnit } from "./gig-search-support";
import { validateProgramDiscard } from "./program-discard";
import { programPlayHistoryEnabled } from "./restriction-support";
import { supportsEndTurnCard } from "./end-turn-support";
import { attackConditionPowerEnabled } from "./attack-condition-power-support";
import { validateEffectDefeatFacts } from "./targeted-defeat-state";
import { effectiveCardTypes } from "./characteristics";
import { delayedEffectsEnabled, supportsDelayedAttackGear } from "./delayed-effect-support";
import { delayedBinding } from "./delayed-effects";
import { delayedSubjectTypes } from "./delayed-effects";
import { readyableEddieSlots } from "./eddie-ready";
import { endTurnEnabled } from "./end-turn-support";
import { firstAttackHistoryEnabled, supportsFirstAttackLegend } from "./first-attack-support";
import { isFirstArasakaAttack } from "./first-attack-history";
import { supportsOrderedTriggerSource } from "./ordered-effects-support";
import { supportsFriendlyPlayPowerUnit } from "./friendly-play-power-support";
import { friendlyValuePairCount, testCondition } from "./conditions";
import { friendlyUnitReadyTargets, stolenGigReadyTargets, taggedLegendReadyTargets } from "./ready-unit";
import { supportsAttackingReadyUnit } from "./attacking-ready-support";
import { canonicalSerialize, failure, success, type GameState, type FightResult, type Result, type TriggerBinding } from "@tcg/domain";
import { supportsAttackSearchUnit } from "./attack-search-support";
import type { EngineContext } from "./state";
import { cardRevision } from "./characteristics";
import { keywordGrantTargets, validateTrashProgramPause } from "./play-pin-effects";
import { supportsPinnedPlayUnit } from "./play-pin-support";
import { listSpendUnitTargets } from "./targeted-spend-queries";
import { supportsEffectiveTriggerSource, supportsTriggerCard, triggersEnabled } from "./trigger-support";
import { supportsLegendStealTrigger } from "./legend-steal-support";
import { supportsLegendReveal } from "./legend-reveal-support";
import { discardingPlayer, discoverTriggers, nextTriggerGroup, pendingTrigger, resolvingPlayer, stealerIsLegend, stealerIsCorpoOrGangerUnit, stolenGigParity, swapSidesAvailable, trashCardTargets, triggerChoice, triggerGigTargets, triggerId } from "./trigger-queries";
import { discardedCostMatchesFriendlyGig } from "./discard";
import { fightOutcomeBinding, registration, validFightOutcomes } from "./fight-outcome";
import { effectStealTargets } from "./fight-steal";
import { nextPreventableGig } from "./steal-prevention";
import { supportsTargetedDefeatCard } from "./targeted-defeat-support";

/** Validate the historical comparison, not a new comparison using post-trigger power. */
export function validFightFact(state: GameState, f: FightResult) {
    const c = state.timing.combat, a = Math.max(0, f.attackerPower), d = Math.max(0, f.defenderPower);
    // Batch V52: an effect-decided winner is still the attacker or the defender, and the other Unit is the only loser.
    if (f.forcedWinnerId !== undefined) return "target" in c && c.target?.kind === "CARD" && f.attackerId === c.attackerId && f.defenderId === c.target.cardInstanceId && f.attackerComparisonPower === a && f.defenderComparisonPower === d
        && [f.attackerId, f.defenderId].includes(f.forcedWinnerId) && f.winnerId === f.forcedWinnerId && canonicalSerialize(f.loserIds) === canonicalSerialize([f.forcedWinnerId === f.attackerId ? f.defenderId : f.attackerId]);
    return "target" in c && c.target?.kind === "CARD" && f.attackerId === c.attackerId && f.defenderId === c.target.cardInstanceId && f.attackerComparisonPower === a && f.defenderComparisonPower === d && f.winnerId === (a === d ? null : a > d ? f.attackerId : f.defenderId) && canonicalSerialize(f.loserIds) === canonicalSerialize([...(a <= d ? [f.attackerId] : []), ...(d <= a ? [f.defenderId] : [])]);
}
function validBinding(state: GameState, b: TriggerBinding, context: EngineContext) {
    const c = state.resolution.triggerContinuation!, source = state.objects.cards[b.sourceId], subject = state.objects.cards[b.subjectId], r = cardRevision(state, b.sourceId, context);
    const ability = r?.mechanics.abilities.find(a => a.id === b.abilityId);
    // Engine card audit T1: a free-Called Legend's {Call} binding, recorded when its Legend was Called.
    if (b.kind === "WHEN_CALLED") return Boolean(c.effectCalls?.includes(b.subjectId)) && validCallBinding(state, b, context);
    // Batch V46: a fired next-fight-outcome binding is exactly one outcome its DEFEAT origin's fight carries (checked there).
    if (b.kind === "DELAYED_FIGHT_OUTCOME") return c.origin.kind === "DEFEAT" && Boolean(c.origin.fight?.outcomes.some(o => canonicalSerialize(fightOutcomeBinding(o)) === canonicalSerialize(b)));
    // Batch V90: an armed end-of-turn defeat binding is exactly its record's, in the END_TURN batch.
    if (b.kind === "DELAYED_END_TURN_DEFEAT") return c.origin.kind === "END_TURN" && validEndTurnDefeatBinding(state, b, context); // Batch V90.
    // Batch V51: a losing Unit's own "loses a fight" binding names the fight's opposing Unit.
    if (b.kind === "WHEN_FIGHT_LOST") {
        const f = c.origin.kind === "DEFEAT" ? c.origin.fight?.result : undefined, a = r?.mechanics.abilities.find(a => a.id === b.abilityId);
        return Boolean(f && source && subject && a?.trigger === "WHEN_FIGHT_LOST" && b.sourceId === b.subjectId && f.loserIds.includes(b.subjectId) && b.opposingId === (b.subjectId === f.attackerId ? f.defenderId : f.attackerId)
            && b.controllerId === source.controllerId && source.cardId === b.source.cardId && source.revision === b.source.revision && b.gigInstanceId === undefined && !b.delayedId && supportsTargetedDefeatCard(r, context).ok);
    }
    if (b.opposingId !== undefined) return false;
    // Batch V92: a Legend observing a friendly equipped Unit's defeat, bound to that Unit; the defeat was this batch's origin or an effect in it.
    if (isEquippedDefeatBinding(state, b, context)) return validEquippedDefeatBinding(state, b, [...(c.origin.kind === "DEFEAT" ? c.origin.defeated : []), ...(c.effectDefeats ?? [])].map(d => d.targetId), context);
    // Batch V88: a Rival-change binding names an observer this batch's origin or an effect in it recorded; it was captured at the change.
    if (b.kind === "WHEN_RIVAL_CHANGES_FRIENDLY_GIGS") return [...(c.origin.kind === "GIG_CHANGE" ? c.origin.subjectIds : []), ...(c.effectGigChanges ?? [])].includes(b.subjectId)
        && Boolean(subject) && b.controllerId === subject.controllerId && state.players[b.controllerId] !== undefined && validGigChangeBinding(state, b, supportsGigChangeTriggerCard(r, context).ok, context);
    if (b.changeEffectId !== undefined) return false;
    if (!source || !subject || !state.players[b.controllerId] || b.controllerId !== subject.controllerId || b.controllerId !== source.controllerId || !supportsEffectiveTriggerSource(r, context) || source.cardId !== b.source.cardId || source.revision !== b.source.revision || !ability || (b.delayedId ? ability.trigger !== "WHEN_ATTACKING" : ability.trigger !== b.kind) || ability.guard !== "FRIENDLY_EQUIPPED_UNIT_OR_LEGEND_SPENT" && (b.sourceId !== b.subjectId) !== (ability.inherited === "EQUIPPED_HOST")) return false;
    const origin = c.origin;
    // Batch V69: a "when spent" binding names a card this batch's origin or an effect in it spent. It is captured as the card is spent,
    // so its source is the spent card or a Gear on it, unless the source has since left the field.
    if (b.kind === "WHEN_SPENT") return [...(origin.kind === "SPEND" ? origin.spentIds : []), ...(c.effectSpends ?? [])].includes(b.subjectId) && b.gigInstanceId === undefined && !b.delayedId && supportsSpendTriggerCard(r, context).ok
        && (ability.guard !== "FIRST_SPEND_PER_TURN" || Boolean(state.turnHistory?.firstSpends?.includes(b.subjectId)))
        // Batch V99: an equipped-spend observer is any friendly field card, the spent card included, of a recorded equipped spend.
        && (ability.guard === "FRIENDLY_EQUIPPED_UNIT_OR_LEGEND_SPENT" ? Boolean(state.turnHistory?.equippedSpends?.includes(b.subjectId)) && source.controllerId === subject.controllerId
            : b.sourceId === b.subjectId || attachedGear(state, b.subjectId, context).some(g => g.id === b.sourceId) || !["BATTLEFIELD", "LEGENDS"].includes(source.zone.zone));
    // Batch V50: an observer of the turn's first ARASAKA Unit defeat, defeated by this batch's origin or an effect in it. The observer
    // is on the field, or was defeated with it (bindings are captured before movement).
    if (b.kind === "WHEN_UNIT_DEFEATED") {
        const first = state.turnHistory?.firstArasakaDefeat, defeated = [...(origin.kind === "DEFEAT" ? origin.defeated : []), ...(c.effectDefeats ?? [])].map(d => d.targetId);
        return ability.guard === "FIRST_ARASAKA_UNIT_DEFEAT_PER_TURN" && b.sourceId === b.subjectId && b.gigInstanceId === undefined && supportsFreePlayCard(r, context).ok && first !== undefined && defeated.includes(first)
            && (source.zone.zone === "BATTLEFIELD" && source.face === "UP" || defeated.includes(source.id) && !["BATTLEFIELD", "LEGENDS"].includes(source.zone.zone));
    }
    // Batch V48: a Unit an effect played in this batch brings its {Play} bindings, and the first-blue-play observer of that play.
    if (b.kind === "WHEN_PLAYED" && c.effectPlays?.some(p => p.subjectId === b.subjectId)) return true;
    if (b.kind === "WHEN_CARD_PLAYED" && c.effectPlays?.some(p => p.qualifyingOrdinal === 1 && state.objects.cards[p.subjectId]?.ownerId === b.controllerId))
        return ability.guard === "FIRST_BLUE_UNIT_OR_GEAR_PLAY_PER_TURN" && r?.type === "LEGEND" && b.sourceId === b.subjectId;
    // Batch V76: a played BRAINDANCE Program's bindings that joined the DEFEAT batch its own effect prepared.
    if (b.kind === "WHEN_CARD_PLAYED" && c.programPlay) return c.origin.kind === "DEFEAT" && c.origin.effectSource === c.programPlay && isBraindanceProgram(state, c.programPlay, context)
        && ability.guard === "FRIENDLY_BRAINDANCE_PROGRAM_PLAYED" && b.sourceId === b.subjectId && source.face === "UP" && source.zone.zone === "LEGENDS"
        && state.objects.cards[c.programPlay]?.controllerId === b.controllerId && supportsLegendSpendCard(r, context).ok;
    if (b.kind === "WHEN_DEFEATED" && c.effectDefeats?.some(d => d.targetId === b.subjectId)) return !["BATTLEFIELD", "LEGENDS"].includes(subject.zone.zone);
    // Batch V46: an effect defeat inside a post-fight batch keeps the fight's own DEFEATED bindings valid.
    // Batch V48: so does any later effect defeat inside a DEFEAT batch; the origin's own defeats are checked below.
    if (b.kind === "WHEN_DEFEATED" && c.effectDefeats && origin.kind !== "DEFEAT") return false;
    if (b.delayedId || b.kind === "DELAYED_END_TURN") {
        const d = origin.kind === "END_TURN" && origin.delayedEffects?.find(d => d.id === b.delayedId);
        return Boolean(d && supportsDelayedAttackGear(r, context).ok && canonicalSerialize(b) === canonicalSerialize(delayedBinding(d)));
    }
    if (origin.kind === "END_TURN") return b.kind === "WHEN_OWN_TURN_ENDS" && (b.sourceId === b.subjectId || r?.type === "GEAR" && ability.inherited === "EQUIPPED_HOST" && supportsEndTurnCard(r, context).ok) && b.controllerId === origin.playerId && ability.conditions.every(c => testCondition(state, b.controllerId, c, context, b.subjectId));
    // Engine card audit T2 (11.4.2.2.1, 11.4.3): a "wins a fight" binding is captured before the fight's defeats and resolves with its DEFEATED triggers.
    if (b.kind === "WHEN_FIGHT_WON" && origin.kind === "DEFEAT") return Boolean(origin.fight) && !origin.effectSource && b.gigInstanceId === undefined && b.subjectId === origin.fight!.result.winnerId && validFightFact(state, origin.fight!.result) && fightWinGuardAllows(state, b.sourceId, b.subjectId, b.abilityId, context);
    if (origin.kind === "FIGHT") return b.kind === "WHEN_FIGHT_WON" && b.subjectId === origin.result.winnerId && validFightFact(state, origin.result) && fightWinGuardAllows(state, b.sourceId, b.subjectId, b.abilityId, context);
    if (origin.kind === "DEFEAT" && (b.gigInstanceId === undefined || !origin.fight)) return b.kind === "WHEN_DEFEATED" && origin.defeated.some(d => d.targetId === b.subjectId) && !["BATTLEFIELD", "LEGENDS"].includes(subject.zone.zone);
    if (origin.kind === "BLOCK") return (b.kind === "WHEN_BLOCKER_USED" && b.subjectId === origin.subjectId
        // Batch V74: a face-up friendly observer of the blocking Unit's controller.
        || b.kind === "WHEN_FRIENDLY_UNIT_USES_BLOCKER" && subject.face === "UP" && ["BATTLEFIELD", "LEGENDS"].includes(subject.zone.zone) && subject.controllerId === state.objects.cards[origin.subjectId]?.controllerId && supportsLegendSpendCard(r, context).ok)
        && b.sourceId === b.subjectId && supportsTriggerCard(r, context).ok;
    // Batch V24: a steal trigger binding names one Gig its subject stole in this Steal Step; no other binding names a Gig.
    // Batch V47: an effect steal in a post-fight batch appends its steal bindings exactly as a Steal Step would.
    // Batch V67: and a first-steal Gear's extra steal inside the Steal Step batch.
    const steal = origin.kind === "STEAL" && (b.gigInstanceId === undefined || origin.gigInstanceIds.includes(b.gigInstanceId)) ? origin : b.gigInstanceId !== undefined && (origin.kind === "DEFEAT" && origin.fight || origin.kind === "STEAL") ? c.effectSteals?.find(e => e.gigInstanceIds.includes(b.gigInstanceId!)) : undefined;
    if (Boolean(steal) !== (b.gigInstanceId !== undefined)) return false;
    // Batch V67: the stealer's equipped first-steal Gear, once, on the first Gig of the Unit's first steal this turn.
    if (steal && b.sourceId !== b.subjectId) return b.kind === "WHEN_GIG_STOLEN" && ability.inherited === "EQUIPPED_HOST" && ability.guard === "FIRST_HOST_STEAL_PER_TURN" && supportsGearStealCard(r, context).ok
        && b.subjectId === steal.subjectId && b.gigInstanceId === [...steal.gigInstanceIds].sort()[0] && isFirstHostSteal(state, steal.subjectId, steal.gigInstanceIds) && attachedGear(state, steal.subjectId, context).some(g => g.id === b.sourceId);
    if (steal) return b.sourceId === b.subjectId && steal.gigInstanceIds.includes(b.gigInstanceId!) && supportsTriggerCard(r, context).ok
        && (b.kind === "WHEN_GIG_STOLEN" ? b.subjectId === steal.subjectId
            // Batch V26: a friendly field Unit observing a stolen d6.
            : b.kind === "WHEN_FRIENDLY_UNIT_STEALS_GIG" && ability.guard === "STOLEN_GIG_IS_D6" && state.objects.gigs[b.gigInstanceId!]?.dieType === "D6" && subject.zone.zone === "BATTLEFIELD" && b.controllerId === state.objects.cards[steal.subjectId]?.controllerId
            // Batch V40: a face-up friendly field or Legends-area source observing a stealing friendly Legend.
            || b.kind === "WHEN_FRIENDLY_UNIT_STEALS_GIG" && ability.guard === "STEALER_IS_LEGEND" && stealerIsLegend(state, steal.subjectId, context) && ["BATTLEFIELD", "LEGENDS"].includes(subject.zone.zone) && b.controllerId === state.objects.cards[steal.subjectId]?.controllerId
            // Batch V49: a friendly field Unit observing the turn's first below-power steal by another friendly Unit.
            || b.kind === "WHEN_FRIENDLY_UNIT_STEALS_GIG" && ability.guard === "FIRST_OTHER_FRIENDLY_STEAL_BELOW_POWER_PER_TURN" && belowPowerStealFires(state, b.sourceId, steal.subjectId, b.gigInstanceId!) && subject.zone.zone === "BATTLEFIELD" && b.controllerId === state.objects.cards[steal.subjectId]?.controllerId
            // Batch V63: a face-up friendly Legend observing a CORPO or GANGER Unit's steal, once, on its first stolen Gig.
            || b.kind === "WHEN_FRIENDLY_UNIT_STEALS_GIG" && ability.guard === "FRIENDLY_CORPO_OR_GANGER_UNIT_STEALS" && b.gigInstanceId === [...steal.gigInstanceIds].sort()[0] && stealerIsCorpoOrGangerUnit(state, steal.subjectId, context) && subject.zone.zone === "LEGENDS" && b.controllerId === state.objects.cards[steal.subjectId]?.controllerId);
    if (origin.kind === "DEFEAT" || origin.kind === "SPEND" || origin.kind === "GIG_CHANGE" || origin.kind === "CALL") return false;
    if (origin.kind === "ATTACK") {
        if (b.kind === "WHEN_UNIT_ATTACKS") return b.sourceId === b.subjectId && source.face === "UP" && source.zone.zone === "LEGENDS" && supportsFirstAttackLegend(r, context).ok && state.objects.cards[origin.subjectId]?.controllerId === b.controllerId && isFirstArasakaAttack(state, origin.subjectId, context);
        return b.kind === "WHEN_ATTACKING" && b.subjectId === origin.subjectId;
    }
    if (b.kind === "WHEN_PLAYED") return b.subjectId === origin.subjectId;
    const played = state.objects.cards[origin.subjectId], revision = cardRevision(state, origin.subjectId, context);
    // Batch V76: a face-up Legend of a played BRAINDANCE Program's controller.
    if (isBraindanceProgram(state, origin.subjectId, context)) return b.kind === "WHEN_CARD_PLAYED" && ability.guard === "FRIENDLY_BRAINDANCE_PROGRAM_PLAYED" && b.sourceId === b.subjectId
        && source.face === "UP" && source.zone.zone === "LEGENDS" && played?.controllerId === b.controllerId && supportsLegendSpendCard(r, context).ok;
    return b.kind === "WHEN_CARD_PLAYED" && ability.guard === "FIRST_BLUE_UNIT_OR_GEAR_PLAY_PER_TURN" && r?.type === "LEGEND" && played?.controllerId === b.controllerId && revision?.colors.includes("BLUE") && effectiveCardTypes(state, played.id, context).some(t => t === "UNIT" || t === "GEAR") && state.turnHistory!.blueUnitOrGearPlays[b.controllerId] === 1;
}
export function validateTriggerState(state: GameState, context: EngineContext, suspended = false): Result<null> {
    const r = state.resolution, c = r.triggerContinuation, history = state.turnHistory, enabled = triggersEnabled(context);
    // Engine card audit T1: a batch set aside while its current {Call} resolves is validated as it stands, apart from the Legend activation.
    if (r.suspendedBatch && !suspended) {
        const b = r.suspendedBatch;
        if (!enabled || b.continuation.phase !== "CALL" || b.current.trigger?.kind !== "WHEN_CALLED" || r.returnTo) return failure("INVALID_SUSPENDED_BATCH", "Only a batch whose current effect is a {Call} is set aside, and it returns to that batch");
        const outer = validateTriggerState({ ...state, resolution: { stage: "RESOLVE_EFFECT", current: b.current, pending: b.pending, discovered: [], choice: null, triggerContinuation: b.continuation } } as GameState, context, true);
        if (!outer.ok) return outer;
    }
    if (c?.phase === "CALL" && !suspended) return failure("INVALID_TRIGGER_PHASE", "A {Call} phase exists only in a suspended batch");
    const all = [...r.pending, ...(r.current ? [r.current] : []), ...r.discovered];
    if (!enabled && (c || history || all.some(e => e.trigger))) return failure("UNSUPPORTED_TRIGGER_POLICY", "Trigger/history data require the bounded policy");
    if (enabled && (!context.content.ruleset.gameplay?.turnSlice?.combatRestrictions || (!state.setup && (!history || history.turn !== state.timing.turn || canonicalSerialize(Object.keys(history.blueUnitOrGearPlays).sort()) !== canonicalSerialize([...state.match.playerOrder].sort()))))) return failure("INVALID_TURN_HISTORY", "Current turn, exact player counters and prior combat policy required");
    if (state.setup && history) return failure("INVALID_TURN_HISTORY", "Turn history starts with the first actual turn");
    // Batch V69: queued "when spent" bindings wait only inside an unfinished action, each a valid captured binding of a pinned card.
    if (!suspended && history?.spendTriggers && (!(r.playContinuation || r.callContinuation || r.legendEntryContinuation || r.searchContinuation || r.current || r.choice) || c
        || history.spendTriggers.some(b => { const source = state.objects.cards[b.sourceId], rev = cardRevision(state, b.sourceId, context), a = rev?.mechanics.abilities.find(a => a.id === b.abilityId);
            return b.kind !== "WHEN_SPENT" || !source || !state.objects.cards[b.subjectId] || source.cardId !== b.source.cardId || source.revision !== b.source.revision || a?.trigger !== "WHEN_SPENT" || (a.guard === "FRIENDLY_EQUIPPED_UNIT_OR_LEGEND_SPENT" ? !state.turnHistory?.equippedSpends?.includes(b.subjectId) : (b.sourceId !== b.subjectId) !== (a.inherited === "EQUIPPED_HOST"))
                || b.gigInstanceId !== undefined || b.delayedId !== undefined || b.opposingId !== undefined || b.changeEffectId !== undefined || !supportsSpendTriggerCard(rev, context).ok; })))
        return failure("INVALID_SPEND_QUEUE", "Queued spend bindings belong to an unfinished action outside any batch");
    // Batch V88: queued Rival-change bindings likewise, each a valid captured binding of a pinned card, once per observer and effect.
    if (!suspended && history?.gigChangeTriggers && (!(r.playContinuation || r.callContinuation || r.legendEntryContinuation || r.searchContinuation || r.current || r.choice) || c
        || new Set(history.gigChangeTriggers.map(b => `${b.subjectId} ${b.abilityId} ${b.changeEffectId}`)).size !== history.gigChangeTriggers.length
        || history.gigChangeTriggers.some(b => b.kind !== "WHEN_RIVAL_CHANGES_FRIENDLY_GIGS" || b.controllerId !== state.objects.cards[b.subjectId]?.controllerId
            || !validGigChangeBinding(state, b, supportsGigChangeTriggerCard(cardRevision(state, b.sourceId, context), context).ok, context))))
        return failure("INVALID_GIG_CHANGE_QUEUE", "Queued Rival-change bindings belong to an unfinished action outside any batch");
    // Engine card audit T1: queued free-Called {Call} bindings likewise wait only inside an unfinished action outside any batch.
    if (!suspended && history?.callTriggers && (!(r.playContinuation || r.searchContinuation || r.current || r.choice) || c
        || new Set(history.callTriggers.map(b => b.subjectId)).size !== history.callTriggers.length || history.callTriggers.some(b => b.kind !== "WHEN_CALLED" || !validCallBinding(state, b, context))))
        return failure("INVALID_CALL_QUEUE", "Queued {Call} bindings belong to an unfinished action outside any batch");
    if (history?.equippedSpends && (new Set(history.equippedSpends).size !== history.equippedSpends.length || history.equippedSpends.some(id => !state.objects.cards[id]))) return failure("INVALID_TURN_HISTORY", "Recorded equipped spends name distinct cards"); // Batch V99.
    if (history?.firstSpends && (new Set(history.firstSpends).size !== history.firstSpends.length || history.firstSpends.some(id => !state.objects.cards[id])))
        return failure("INVALID_TURN_HISTORY", "First spends name distinct cards");
    if (history && (programPlayHistoryEnabled(context) ? !history.programPlays || canonicalSerialize(Object.keys(history.programPlays).sort()) !== canonicalSerialize([...state.match.playerOrder].sort()) : history.programPlays)) return failure("INVALID_TURN_HISTORY", "Program-play counters exist exactly for each player under the reviewed policy");
    if (!c) return all.some(e => e.trigger || e.primitiveIndex !== undefined) || state.timing.combat.stage === "TRIGGER_RESOLUTION" && !r.suspendedBatch || ["EDDIE_READY_SELECTION", "DISCARD_SELECTION", "TRIGGER_ORDER_SELECTION", "OPTIONAL_TRIGGER_SELECTION"].includes(state.timing.step ?? "") ? failure("ORPHAN_TRIGGER", "Pending trigger metadata requires its continuation") : success(null);
    if (!enabled || state.setup || state.match.outcome || r.returnTo || r.legendEntryContinuation || r.playContinuation || r.callContinuation || (r.searchContinuation && !isSearchEffect(r.current?.effect) && r.current?.effect.kind !== "SEARCH_TOP_MAY_TRASH" && r.current?.effect.kind !== "SEARCH_TOP_TRASH_ONE") || r.gigStealContinuation || (r.defeatContinuation && !r.targetedDefeatContinuation) || r.discovered.length || (suspended ? c.ordinal > (history?.triggeredBatches ?? 0) : r.stage !== "CHOICE" || !r.choice || c.ordinal !== history?.triggeredBatches) || Object.values(state.objects.cards).some(c => c.zone.zone === "RESOLVING_PROGRAM")) return failure("INVALID_TRIGGER_CONTINUATION", "Exclusive player-choice trigger batch required");
    const combat = state.timing.combat;
    if (c.origin.kind === "END_TURN" && (!(endTurnEnabled(context) || delayedEffectsEnabled(context)) || c.origin.playerId !== state.timing.activePlayer || c.origin.turn !== state.timing.turn)) return failure("INVALID_END_TURN_RETURN", "Current active player/global turn and supported end-turn policy required");
    // Batch V69: a SPEND batch pauses the Main Phase, or an open React Step's attack.
    if (c.origin.kind === "SPEND" && (new Set(c.origin.spentIds).size !== c.origin.spentIds.length || c.origin.spentIds.some(id => !c.bindings.some(b => b.kind === "WHEN_SPENT" && b.subjectId === id))))
        return failure("INVALID_SPEND_BATCH", "A SPEND batch names each spent card once, with its captured bindings");
    if (c.origin.kind === "GIG_CHANGE" && (new Set(c.origin.subjectIds).size !== c.origin.subjectIds.length || c.origin.subjectIds.some(id => !c.bindings.some(b => b.kind === "WHEN_RIVAL_CHANGES_FRIENDLY_GIGS" && b.subjectId === id))))
        return failure("INVALID_GIG_CHANGE_BATCH", "A GIG_CHANGE batch names each observer once, with its captured bindings"); // Batch V88.
    if (c.effectGigChanges && (new Set(c.effectGigChanges).size !== c.effectGigChanges.length || c.effectGigChanges.some(id => !c.bindings.some(b => b.kind === "WHEN_RIVAL_CHANGES_FRIENDLY_GIGS" && b.subjectId === id))))
        return failure("INVALID_GIG_CHANGE_BATCH", "Each recorded observer names a distinct card with its captured bindings");
    if (c.effectSpends && (new Set(c.effectSpends).size !== c.effectSpends.length || c.effectSpends.some(id => !c.bindings.some(b => b.kind === "WHEN_SPENT" && b.subjectId === id))))
        return failure("INVALID_SPEND_BATCH", "Each recorded spend names a distinct card with its captured bindings");
    // Batch V92: a hand Gear's PLAY batch may also pause a React Step's attack, as a SPEND batch does.
    const reactGearPlay = c.origin.kind === "PLAY" && combat.stage === "TRIGGER_RESOLUTION" && handGearPlayEnabled(context) && cardRevision(state, c.origin.subjectId, context)?.type === "GEAR";
    // Batch V98: so may the DEFEAT batch of an inherited Gear activation used in the React Step.
    const reactGearDefeat = c.origin.kind === "DEFEAT" && c.origin.effectSource !== undefined && combat.stage === "TRIGGER_RESOLUTION" && cardRevision(state, c.origin.effectSource, context)?.type === "GEAR" && supportsQuickActivationCard(cardRevision(state, c.origin.effectSource, context), context).ok;
    if (c.origin.kind === "CALL" && (new Set(c.origin.calledIds).size !== c.origin.calledIds.length || canonicalSerialize(c.origin.calledIds) !== canonicalSerialize((c.effectCalls ?? []).slice(0, c.origin.calledIds.length))))
        return failure("INVALID_CALL_BATCH", "A CALL batch names each free-Called Legend once, with its recorded {Call} binding"); // Engine card audit T1.
    if (c.effectCalls && (new Set(c.effectCalls).size !== c.effectCalls.length || c.effectCalls.some(id => !c.bindings.some(b => b.kind === "WHEN_CALLED" && b.subjectId === id))))
        return failure("INVALID_CALL_BATCH", "Each recorded free Call names a distinct Legend with its {Call} binding");
    if (c.origin.kind === "SPEND" || c.origin.kind === "GIG_CHANGE" || c.origin.kind === "CALL" || reactGearPlay || reactGearDefeat ? combat.stage !== "NONE" && (combat.stage !== "TRIGGER_RESOLUTION" || combat.attackingPlayerId !== state.timing.activePlayer) : c.origin.kind === "PLAY" || c.origin.kind === "END_TURN" || c.origin.kind === "DEFEAT" && c.origin.effectSource ? combat.stage !== "NONE" : combat.stage !== "TRIGGER_RESOLUTION" || combat.attackingPlayerId !== state.timing.activePlayer) return failure("INVALID_TRIGGER_COMBAT", "Trigger batch must pause its original combat stage");
    if (combat.stage === "TRIGGER_RESOLUTION") {
        const attacker = state.objects.cards[combat.attackerId];
        const targetValid = combat.target.kind === "CARD" ? state.objects.cards[combat.target.cardInstanceId]?.controllerId !== combat.attackingPlayerId && Boolean(state.objects.cards[combat.target.cardInstanceId]) : Boolean(state.players[combat.target.playerId]) && combat.target.playerId !== combat.attackingPlayerId;
        if (!attacker || attacker.controllerId !== combat.attackingPlayerId || !targetValid) return failure("INVALID_TRIGGER_COMBAT", "Historical participants must retain valid identity/controller references");
        if (c.origin.kind !== "DEFEAT" && (attacker.zone.zone !== "BATTLEFIELD" || (combat.target.kind === "CARD" && state.objects.cards[combat.target.cardInstanceId].zone.zone !== "BATTLEFIELD"))) return failure("UNSUPPORTED_TRIGGER_DEPARTURE", "Admitted pending primitives cannot move combat participants");
    }
    if (c.origin.kind === "ATTACK" && (combat.stage !== "TRIGGER_RESOLUTION" || combat.attackerId !== c.origin.subjectId || state.objects.cards[combat.attackerId].readiness !== "SPENT")) return failure("INVALID_ATTACK_TRIGGER", "Committed attacking subject required");
    // Batch V17: the blocking Unit is the spent defending Unit of the paused attack, and every Blocker-used
    // binding it had at declaration is captured once (its primitives cannot move or reveal sources).
    if (c.origin.kind === "BLOCK") {
        const subject = state.objects.cards[c.origin.subjectId];
        if (combat.stage !== "TRIGGER_RESOLUTION" || combat.target.kind !== "CARD" || combat.target.cardInstanceId !== c.origin.subjectId || !subject || subject.zone.zone !== "BATTLEFIELD" || subject.readiness !== "SPENT" || subject.controllerId === combat.attackingPlayerId)
            return failure("INVALID_BLOCK_TRIGGER", "The spent blocking Unit must be the current defending Unit");
        // Batch V69: the Blocker's own "when spent" bindings are checked as recorded spends.
        if (canonicalSerialize(discoverTriggers(state, c.origin, context).map(b => canonicalSerialize(b)).sort()) !== canonicalSerialize(c.bindings.filter(b => b.kind !== "WHEN_SPENT" && b.kind !== "WHEN_CALLED").map(b => canonicalSerialize(b)).sort()))
            return failure("INVALID_TRIGGER_BATCH", "Every Blocker-used ability must be captured once");
    }
    // Batch V24: the stolen Gigs are distinct, rolled and now in the attacking player's Gig area; the steal
    // subject is the attacker of the paused Gig-area attack, and every steal binding is captured once.
    if (c.origin.kind === "STEAL") {
        const ids = c.origin.gigInstanceIds, subject = state.objects.cards[c.origin.subjectId];
        if (combat.stage !== "TRIGGER_RESOLUTION" || combat.target.kind !== "GIG_AREA" || combat.attackerId !== c.origin.subjectId || !subject || subject.zone.zone !== "BATTLEFIELD"
            || new Set(ids).size !== ids.length || canonicalSerialize([...ids].sort()) !== canonicalSerialize(ids)
            || ids.some(id => { const g = state.objects.gigs[id]; return !g || g.controllerId !== combat.attackingPlayerId || g.location.zone !== "GIGS" || g.roll.kind !== "ROLLED"; }))
            return failure("INVALID_STEAL_TRIGGER", "Steal triggers need the current Gig-area attacker and the distinct Gigs it stole");
        const origin = c.origin, captured = [origin, ...(c.effectSteals ?? []).map(e => ({ kind: "STEAL" as const, subjectId: e.subjectId, gigInstanceIds: [...e.gigInstanceIds] }))]; // Batch V67.
        if (canonicalSerialize(captured.flatMap(o => discoverTriggers(state, o, context)).map(b => canonicalSerialize(b)).sort()) !== canonicalSerialize(c.bindings.filter(b => b.kind !== "WHEN_SPENT" && b.kind !== "WHEN_CALLED").map(b => canonicalSerialize(b)).sort()))
            return failure("INVALID_TRIGGER_BATCH", "Every steal trigger must be captured once per stolen Gig");
    }
    // Batch V46: a post-fight batch carries the historical fight and exactly the registrations it fired; only then may it hold no defeat.
    if (c.origin.kind === "DEFEAT" && (c.origin.fight ? c.origin.effectSource || !validFightFact(state, c.origin.fight.result) || !validFightOutcomes(state, c.origin.fight.result, c.origin.fight.outcomes, context) || c.origin.fight.outcomes.some(o => !c.bindings.some(b => canonicalSerialize(b) === canonicalSerialize(fightOutcomeBinding(o)))) || !c.origin.fight.outcomes.length && !c.bindings.some(b => b.kind === "WHEN_FIGHT_LOST" || b.kind === "WHEN_FIGHT_WON") : !c.origin.defeated.length)) return failure("INVALID_FIGHT_OUTCOME", "A post-fight batch needs its historical fight and exactly the next-fight-outcome effects it fired");
    if (c.origin.kind === "DEFEAT" && (new Set(c.origin.defeated.map(d => d.targetId)).size !== c.origin.defeated.length || c.origin.defeated.some(d => !state.objects.cards[d.defeatedBy] || !state.objects.cards[d.targetId] || ["BATTLEFIELD", "LEGENDS"].includes(state.objects.cards[d.targetId].zone.zone)))) return failure("INVALID_DEFEATED_TRIGGER", "Defeat declaration and movement must precede the pending batch");
    // Batch V47: an effect steal names the subject of a fired steal registration and one Gig it now controls; every steal
    // binding of that Gig is captured once, as in a Steal Step.
    if (c.effectSteals) {
        const steals = c.effectSteals, gigIds = steals.map(e => e.gigInstanceIds[0]), origin = c.origin;
        // Batch V67: in a Steal Step batch, at most one extra steal per first-steal Gear binding of the origin's stealer.
        const gearSteals = origin.kind === "STEAL" ? c.bindings.filter(b => b.sourceId !== b.subjectId && b.subjectId === origin.subjectId && b.kind === "WHEN_GIG_STOLEN" && origin.gigInstanceIds.includes(b.gigInstanceId!)).length : 0;
        if (origin.kind !== "DEFEAT" && origin.kind !== "STEAL" || new Set(gigIds).size !== gigIds.length || steals.length > (origin.kind === "STEAL" ? gearSteals : origin.fight?.outcomes.filter(o => registration(state, o.effect, context)?.effect.kind === "STEAL_GIG").length ?? 0)
            || steals.some(e => { const subject = state.objects.cards[e.subjectId], g = state.objects.gigs[e.gigInstanceIds[0]];
                return !(origin.kind === "STEAL" ? e.subjectId === origin.subjectId : origin.fight?.outcomes.some(o => o.subjectId === e.subjectId && registration(state, o.effect, context)?.effect.kind === "STEAL_GIG")) || !subject || !g || g.controllerId !== subject.controllerId || g.location.zone !== "GIGS" || g.roll.kind !== "ROLLED"; })
            || origin.kind === "DEFEAT" && canonicalSerialize(steals.flatMap(e => discoverTriggers(state, { kind: "STEAL", subjectId: e.subjectId, gigInstanceIds: [...e.gigInstanceIds] }, context)).map(b => canonicalSerialize(b)).sort()) !== canonicalSerialize(c.bindings.filter(b => b.gigInstanceId !== undefined).map(b => canonicalSerialize(b)).sort()))
            return failure("INVALID_EFFECT_STEAL", "Each effect steal needs its fired registration, a distinct Gig its subject's controller now controls and every steal binding once");
    }
    // Batch V96: a trash-Unit Program's batch names exactly its origin Unit and its one effect play.
    if (c?.freePlaySource && !validFreePlaySource(state, context)) return failure("INVALID_EFFECT_PLAY", "A free-play source needs its resolved trash-Unit Program and its two played Units");
    // Batch V48: each effect play names a distinct Unit, played by an admitted free-play ability of this batch; a recorded
    // first-blue-play ordinal is within its controller's count.
    if (c.effectPlays) {
        const ids = c.effectPlays.map(p => p.subjectId), plays = c.bindings.filter(b => cardRevision(state, b.sourceId, context)?.mechanics.abilities.find(a => a.id === b.abilityId)?.effects.some(e => e.kind === "PLAY_UNIT_FREE" || e.kind === "PLAY_GEAR_FREE") && supportsFreePlayCard(cardRevision(state, b.sourceId, context), context).ok);
        // Batch V68: a free Gear play is recorded too.
        if (new Set(ids).size !== ids.length || ids.length > plays.length + (c.freePlaySource ? 1 : 0) || ids.some(id => !["UNIT", "GEAR"].includes(cardRevision(state, id, context)?.type ?? ""))
            || c.effectPlays.some(p => p.qualifyingOrdinal !== undefined && (!cardRevision(state, p.subjectId, context)?.colors.includes("BLUE") || p.qualifyingOrdinal > (history?.blueUnitOrGearPlays[state.objects.cards[p.subjectId].ownerId] ?? 0))))
            return failure("INVALID_EFFECT_PLAY", "Each effect play needs a distinct Unit and an admitted free-play ability in this batch");
    }
    const effectDefeats = validateEffectDefeatFacts(state, context); if (!effectDefeats.ok) return effectDefeats;
    if (c.bindings.some(b => !validBinding(state, b, context))) return failure("INVALID_TRIGGER_SOURCE", "Immutable source, inherited subject, trigger-time controller and origin must match reviewed text");
    if (c.origin.kind === "ATTACK" && (firstAttackHistoryEnabled(context) || attackConditionPowerEnabled(context))) {
        // Batch V69: recorded "when spent" bindings are checked on their own. These admitted attack primitives cannot remove/reveal sources. The complete captured
        // batch must therefore match declaration-time discovery, including already resolved bindings.
        const expected = discoverTriggers(state, c.origin, context).map(b => canonicalSerialize(b)).sort();
        if (canonicalSerialize(expected) !== canonicalSerialize(c.bindings.filter(b => b.kind !== "WHEN_SPENT" && b.kind !== "WHEN_CALLED").map(b => canonicalSerialize(b)).sort()))
            return failure("INVALID_TRIGGER_BATCH", "Every eligible attack source must be captured once");
    }
    const ids = c.bindings.map(b => triggerId(state, b, c.ordinal)), remaining = all.map(e => e.id), partition = [...remaining, ...c.resolvedIds];
    if (new Set(ids).size !== ids.length || new Set(partition).size !== partition.length || canonicalSerialize([...partition].sort()) !== canonicalSerialize([...ids].sort())) return failure("INVALID_TRIGGER_BATCH", "Every captured independent trigger must be exactly pending, current or resolved");
    for (const e of all) {
        if (e.primitiveIndex !== undefined && (e !== r.current || e.primitiveIndex !== 1 || !(supportsOrderedTriggerSource(cardRevision(state, e.sourceId!, context), context) || e.trigger?.kind === "WHEN_ATTACKING" && supportsDelayedAttackGear(cardRevision(state, e.sourceId!, context), context).ok))) return failure("INVALID_PRIMITIVE_INDEX", "Only the current reviewed ordered ability may advance to its second primitive");
        const binding = c.bindings.find(b => triggerId(state, b, c.ordinal) === e.id);
        if (!binding || canonicalSerialize(e) !== canonicalSerialize(pendingTrigger(state, binding, c.ordinal, e.causedBySequence, context, e.primitiveIndex ?? 0))) return failure("INVALID_PENDING_TRIGGER", "Pending effect must equal its immutable ability and semantic origin");
    }
    // 10.13 and 10.14.1 (engine card audit T3): the turn player starts; the current effect changes hands only once its resolver has nothing pending.
    const resolving = resolvingPlayer(state), lead = resolving ?? state.timing.activePlayer;
    if (r.current && r.current.controllerId !== lead && r.pending.some(e => e.controllerId === lead)) return failure("INVALID_TRIGGER_PRIORITY", "The resolving player's pending effects precede the other player's");
    // Engine card audit T1: a suspended batch's current {Call} pauses for nothing of its own; its Legend activation is validated apart.
    if (c.phase === "CALL") return suspended && r.current?.trigger?.kind === "WHEN_CALLED" ? success(null) : failure("INVALID_TRIGGER_PHASE", "A {Call} phase holds its current {Call}");
    if (c.phase === "SELECT" ? Boolean(r.current) || nextTriggerGroup(state).length < 2 : !r.current) return failure("INVALID_TRIGGER_PHASE", "Ordering is strategic only with multiple eligible effects; effect choices require a current effect");
    if (c.phase !== "SELECT" && (!r.current || !["DEFEAT_UNIT", "READY_EDDIES", "DISCARD_CARDS", "DECREASE_GIG_UP_TO", "ADJUST_GIG_UP_TO", "OPTIONAL_DECREASE_FRIENDLY_GIG_THEN_DRAW_IF_MIN", "LOOK_AT_FRIENDLY_FACE_DOWN_LEGEND", "POWER_UNTIL_END_OF_TURN", "SPEND_UNIT", "READY_UNIT", "RETURN_TRASH_UNIT_TO_HAND", "PLAY_UNIT_FREE", "MAY_PLAY_PROGRAM_FREE_FROM_HAND_OR_TRASH_THEN_BOTTOM_DECK", "SEARCH_GEAR", "SEARCH_COST_MATCHING_GIGS", "SEARCH_TOP_MAY_TRASH", "TRASH_THEN_RETURN_PROGRAM", "GRANT_KEYWORD_UNTIL_END_OF_TURN", "PREVENT_UNIT_READY", "SWAP_GIGS", "READY_LEGENDS_UP_TO", "READY_UNITS_UP_TO", "SPEND_UNITS_PER_VALUE_PAIR", "DISCARD_PROGRAMS_THEN_BOTTOM_DECK", "STOLEN_GIG_PARITY_DRAW_OR_RIVAL_DISCARD", "CHOOSE_TYPE_REVEAL_TOP_ADD_AND_READY_EDDIE", "FORCE_RIVAL_UNIT_ATTACK", "STEAL_GIG", "PLAY_GEAR_FREE", "PROGRAM_PLAY_FRIENDLY_POWER_THIS_TURN", "MAY_CALL_LEGEND_FREE", "MAY_RETURN_TRASH_CARD_TO_HAND", "MAY_PAY_FOR_POWER_EQUAL_TO_FRIENDLY_MAX_GIG", "SEARCH_TOP_TRASH_ONE"].includes(r.current.effect.kind))) return failure("INVALID_TRIGGER_PHASE", "Only reviewed adjustment/look/discard/ready/power/spend/trash-return primitives pause for choices");
    // Batch V47: an effect steal pauses only for a Gig choice between at least two rival Gigs its fired subject may steal (Batch V67: or its first-steal Gear host).
    // Batch V99: a chosen or forced effect steal pauses for its Gig's controller to answer the prevention offer.
    if (c.stealPrevention) {
        const gigId = c.stealPrevention.gigInstanceId, e = r.current;
        if (e?.effect.kind !== "STEAL_GIG" || c.phase !== "TARGET" || !e.trigger || !effectStealTargets(state, context).includes(gigId) || nextPreventableGig(state, e.trigger.subjectId, [gigId], [], context) !== gigId || state.timing.actingPlayer !== state.objects.gigs[gigId].controllerId)
            return failure("INVALID_STEAL_PREVENTION", "A prevention offer needs its current effect steal, its still-stealable Gig and its controller to answer");
    } else if (r.current?.effect.kind === "STEAL_GIG" && (c.phase !== "TARGET" || !(r.current.trigger?.kind === "DELAYED_FIGHT_OUTCOME" || r.current.trigger?.kind === "WHEN_GIG_STOLEN" && r.current.effect.valueNotSharedByFriendly) || effectStealTargets(state, context).length < 2)) return failure("INVALID_EFFECT_STEAL", "An effect steal pauses only to choose among two or more stealable rival Gigs");
    // Batch V19: the reviewed [Attack] Gear search pauses only for its own looked-at cards (search-state owns the details).
    // Batch V70: the top-card search pauses only on its controller's deck top, a strategic keep-or-trash choice.
    if (r.current?.effect.kind === "SEARCH_TOP_MAY_TRASH" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_SPENT" || !r.searchContinuation || r.searchContinuation.selected.length
        || canonicalSerialize(r.searchContinuation.looked) !== canonicalSerialize(state.players[r.current.controllerId].zones.DECK.slice(0, 1)) || !r.searchContinuation.looked.length || state.timing.actingPlayer !== r.current.controllerId))
        return failure("INVALID_SEARCH_CONTINUATION", "A top-card search pauses on its controller's current top card");
    // Batch V92: the search-two-trash-one pauses only on its controller's current top 2 cards.
    if (r.current?.effect.kind === "SEARCH_TOP_TRASH_ONE" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_UNIT_DEFEATED" || !r.searchContinuation || r.searchContinuation.selected.length || r.searchContinuation.looked.length !== 2
        || canonicalSerialize(r.searchContinuation.looked) !== canonicalSerialize(state.players[r.current.controllerId].zones.DECK.slice(0, 2)) || state.timing.actingPlayer !== r.current.controllerId))
        return failure("INVALID_SEARCH_CONTINUATION", "A search-and-trash pauses on its controller's current top 2 cards");
    if ((isSearchEffect(r.current?.effect) || r.current?.effect.kind === "SEARCH_TOP_MAY_TRASH" || r.current?.effect.kind === "SEARCH_TOP_TRASH_ONE") !== Boolean(r.searchContinuation) || r.current?.effect.kind === "SEARCH_GEAR" && (c.phase !== "TARGET" || c.origin.kind !== "ATTACK" || r.current.trigger?.kind !== "WHEN_ATTACKING" || !supportsAttackSearchUnit(cardRevision(state, r.current.sourceId!, context), context).ok)) return failure("INVALID_SEARCH_CONTINUATION", "Only the reviewed attack search pauses for its looked-at cards");
    // Batch V35: the pinned {Play} cost-matching search pauses only in its own PLAY batch.
    if (r.current?.effect.kind === "SEARCH_COST_MATCHING_GIGS" && (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || !supportsGigSearchUnit(cardRevision(state, r.current.sourceId!, context), context).ok)) return failure("INVALID_SEARCH_CONTINUATION", "Only the reviewed {Play} cost-matching search pauses for its looked-at cards");
    // Batch V20: the pinned {Play} trash-3 Program pick and Adrenaline grant pause only for their own strategic targets.
    const trashed = validateTrashProgramPause(state, context); if (!trashed.ok) return trashed;
    if (r.current?.effect.kind === "GRANT_KEYWORD_UNTIL_END_OF_TURN") {
        const source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined;
        if (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined || !source || source.face !== "UP" || source.zone.zone !== "BATTLEFIELD"
            || r.current.trigger.subjectId !== source.id || !supportsPinnedPlayUnit(cardRevision(state, source.id, context), context).ok || keywordGrantTargets(state, r.current, context).length < 2)
            return failure("INVALID_KEYWORD_GRANT_CONTINUATION", "Only the reviewed {Play} Adrenaline grant pauses, for 2+ eligible friendly Units");
    }
    // Batch V22: the pinned {Play} ready lock pauses only after its condition held, for 2+ current rival Units.
    if (r.current?.effect.kind === "PREVENT_UNIT_READY") {
        const e = r.current.effect, source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined;
        if (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined || !source
            || r.current.trigger.subjectId !== source.id || !supportsPinnedPlayUnit(cardRevision(state, source.id, context), context).ok
            || e.when && !testCondition(state, r.current.controllerId, e.when.condition, context, source.id) || listSpendUnitTargets(state, r.current.controllerId, e.target, context).length < 2)
            return failure("INVALID_READY_LOCK_CONTINUATION", "Only the reviewed {Play} ready lock pauses, after its condition, for 2+ rival Units");
    }
    // Batch V13: the reviewed Unit DEFEATED trash return pauses only for its own target.
    // Batch V48: a free play pauses only for a strategic choice among 2+ trash Units, inside its {Defeated} trigger.
    // Batch V50: the optional {Play} free play pauses whenever it has a Unit to play, since declining is always a choice.
    // Batch V68: a free Gear play pauses for a choice among 2 or more Gear, then among 2 or more hosts for the chosen Gear.
    if (c.selectedGearId && (r.current?.effect.kind !== "PLAY_GEAR_FREE" || !freeGearTargets(state, context).includes(c.selectedGearId))) return failure("INVALID_FREE_GEAR_PLAY", "A chosen Gear belongs to its current free Gear play");
    if (r.current?.effect.kind === "PLAY_GEAR_FREE" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined || !supportsFreePlayCard(cardRevision(state, r.current.sourceId!, context), context).ok
        || (c.selectedGearId ? freeGearHosts(state, c.selectedGearId, context).length : freeGearTargets(state, context).length) < 2))
        return failure("INVALID_FREE_GEAR_PLAY", "A free Gear play pauses only for a strategic Gear or host choice");
    // Batch V97: the optional free Program play pauses in its {Play} trigger whenever it has a Program to play.
    if (r.current?.effect.kind === "MAY_PLAY_PROGRAM_FREE_FROM_HAND_OR_TRASH_THEN_BOTTOM_DECK" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined
        || !supportsFreePlayCard(cardRevision(state, r.current.sourceId!, context), context).ok || !freeProgramTargets(state, context).length))
        return failure("INVALID_FREE_PROGRAM_PLAY", "A free Program play pauses only in its {Play} trigger, with a Program to play");
    if (r.current?.effect.kind === "PLAY_UNIT_FREE" && (c.phase !== "TARGET" || r.current.trigger?.kind !== (r.current.effect.optional ? "WHEN_PLAYED" : "WHEN_DEFEATED") || r.current.primitiveIndex !== undefined || !supportsFreePlayCard(cardRevision(state, r.current.sourceId!, context), context).ok || freePlayTargets(state, context).length < (r.current.effect.optional ? 1 : 2)))
        return failure("INVALID_FREE_PLAY_CONTINUATION", "Only a reviewed free play may pause, for a real choice among its Units");
    // Batch V88: the Rival-change trash return pauses only in its own trigger, for a non-empty trash.
    if (r.current?.effect.kind === "MAY_RETURN_TRASH_CARD_TO_HAND" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_RIVAL_CHANGES_FRIENDLY_GIGS" || r.current.primitiveIndex !== undefined
        || !supportsGigChangeTriggerCard(cardRevision(state, r.current.sourceId!, context), context).ok || !trashCardTargets(state, r.current.controllerId).length))
        return failure("INVALID_TRASH_RETURN_CONTINUATION", "Only the reviewed Rival-change trash return may pause for a trash card");
    if (r.current?.effect.kind === "RETURN_TRASH_UNIT_TO_HAND" && (c.phase !== "TARGET" || c.origin.kind !== "DEFEAT" || r.current.trigger?.kind !== "WHEN_DEFEATED" || r.current.primitiveIndex !== undefined || !supportsTriggerCard(cardRevision(state, r.current.sourceId!, context), context).ok)) return failure("INVALID_TRASH_RETURN_CONTINUATION", "Only the reviewed DEFEATED trash return may pause for a trash Unit");
    // Batch V8: the Unit PLAY rival spend pauses only as its ordered second primitive; the
    // Legend ready pauses only in its own-turn end batch.
    if (r.current?.effect.kind === "SPEND_UNIT" && (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== 1)) return failure("INVALID_SPEND_CONTINUATION", "Only the reviewed ordered PLAY spend may pause for a rival Unit");
    // Batch V29: the value-pair Legend ready pauses only in its own attack batch, while its condition holds, holding at most one
    // already-readied Legend, with another eligible Legend still to choose.
    if (c.readiedLegends && r.current?.effect.kind !== "READY_LEGENDS_UP_TO") return failure("INVALID_READY_SELECTION", "Readied Legends belong only to the current tagged Legend ready");
    if (r.current?.effect.kind === "READY_LEGENDS_UP_TO") {
        const e = r.current.effect, source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined, all = taggedLegendReadyTargets(state, r.current.controllerId, e.tag, context);
        if (c.phase !== "TARGET" || c.origin.kind !== "ATTACK" || r.current.trigger?.kind !== "WHEN_ATTACKING" || r.current.primitiveIndex !== undefined || !source
            || r.current.trigger.subjectId !== source.id || !supportsTriggerCard(cardRevision(state, source.id, context), context).ok
            || !testCondition(state, r.current.controllerId, e.when.condition, context, source.id)
            || (c.readiedLegends ?? []).some(id => !all.includes(id)) || (c.readiedLegends?.length ?? 0) >= e.maximum || !all.some(id => !c.readiedLegends?.includes(id)))
            return failure("INVALID_READY_LEGENDS_CONTINUATION", "Only the reviewed value-pair Legend ready pauses, with an eligible Legend left to choose");
    }
    // Batch V38: the own-turn end Unit ready pauses only in its own END_TURN batch, holding at most 2 already-readied Units, with
    // another friendly Unit still to choose.
    if (c.readiedUnits && r.current?.effect.kind !== "READY_UNITS_UP_TO") return failure("INVALID_READY_SELECTION", "Readied Units belong only to the current friendly Unit ready");
    if (r.current?.effect.kind === "READY_UNITS_UP_TO") {
        const e = r.current.effect, source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined, all = friendlyUnitReadyTargets(state, r.current.controllerId, context);
        if (c.phase !== "TARGET" || c.origin.kind !== "END_TURN" || r.current.trigger?.kind !== "WHEN_OWN_TURN_ENDS" || r.current.primitiveIndex !== undefined || !source
            || r.current.trigger.subjectId !== source.id || source.controllerId !== r.current.controllerId || !supportsAttackingReadyUnit(cardRevision(state, source.id, context), context).ok
            || (c.readiedUnits ?? []).some(id => !all.includes(id)) || (c.readiedUnits?.length ?? 0) >= e.maximum || !all.some(id => !c.readiedUnits?.includes(id)))
            return failure("INVALID_READY_UNITS_CONTINUATION", "Only the reviewed own-turn end Unit ready pauses, with a friendly Unit left to choose");
    }
    // Batch V30: the per-value-pair rival spend pauses only in its own PLAY batch, with 1 to (pairs) spends left and 2+ rival Units.
    if (c.discardedCardId && (c.phase !== "DISCARD" || r.current?.effect.kind !== "DISCARD_CARDS" || !r.current.effect.more)) return failure("INVALID_DISCARD_CONTINUATION", "A held discarded card belongs only to the current \"discards 1 more\"");
    if (c.spendsRemaining !== undefined && r.current?.effect.kind !== "SPEND_UNITS_PER_VALUE_PAIR") return failure("INVALID_SPEND_COUNT", "Remaining spends belong only to the current per-value-pair spend");
    if (r.current?.effect.kind === "SPEND_UNITS_PER_VALUE_PAIR") {
        const source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined;
        if (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined || !source
            || r.current.trigger.subjectId !== source.id || !supportsTriggerCard(cardRevision(state, source.id, context), context).ok
            || !c.spendsRemaining || c.spendsRemaining > friendlyValuePairCount(state, r.current.controllerId) || listSpendUnitTargets(state, r.current.controllerId, r.current.effect.target, context).length < 2)
            return failure("INVALID_SPEND_CONTINUATION", "Only the reviewed per-value-pair PLAY spend pauses, with spends left, for 2+ rival Units");
    }
    // Batch V32: the pinned Program discard holds its discarded Programs only while it is current.
    if (c.discardedPrograms && r.current?.effect.kind !== "DISCARD_PROGRAMS_THEN_BOTTOM_DECK") return failure("INVALID_PROGRAM_DISCARD_CONTINUATION", "Discarded Programs belong only to the current Program discard");
    if (r.current?.effect.kind === "DISCARD_PROGRAMS_THEN_BOTTOM_DECK") { const v = validateProgramDiscard(state, context); if (!v.ok) return v; }
    // Batch V25: the steal-trigger ready of another friendly Unit pauses only in its steal batch, for its eligible Units.
    if (r.current?.effect.kind === "READY_UNIT" && (c.phase !== "TARGET" || (r.current.effect.target.kind === "ANOTHER_FRIENDLY_UNIT"
        ? c.origin.kind !== "STEAL" || r.current.trigger?.kind !== "WHEN_GIG_STOLEN" || !r.current.trigger.gigInstanceId || !stolenGigReadyTargets(state, r.current, context).length || !supportsTriggerCard(cardRevision(state, r.current.sourceId!, context), context).ok
        : c.origin.kind !== "END_TURN" || r.current.effect.target.kind !== "FRIENDLY_FACE_UP_LEGEND"))) return failure("INVALID_READY_UNIT_CONTINUATION", "Only the reviewed own-turn end Legend ready and steal-trigger Unit ready may pause for a target");
    // Batch V76: the BRAINDANCE play power pauses only for a strategic friendly-Unit choice in its PLAY batch.
    if (r.current?.effect.kind === "PROGRAM_PLAY_FRIENDLY_POWER_THIS_TURN" && (c.phase !== "TARGET" || r.current.trigger?.kind !== "WHEN_CARD_PLAYED" || !((c.origin.kind === "PLAY" ? c.origin.subjectId : c.programPlay) && isBraindanceProgram(state, (c.origin.kind === "PLAY" ? c.origin.subjectId : c.programPlay)!, context))
        || !r.current.sourceId || !programPlayAbility(state, r.current.sourceId, r.current.trigger.abilityId, context) || friendlyFieldUnits(state, r.current.controllerId, context).length < 2))
        return failure("INVALID_POWER_CONTINUATION", "A BRAINDANCE play power pauses only for a strategic friendly-Unit choice");
    if (r.current?.effect.kind === "POWER_UNTIL_END_OF_TURN") {
        const source = r.current.sourceId && state.objects.cards[r.current.sourceId];
        if (c.phase !== "TARGET" || r.current.effect.target.kind !== "FRIENDLY_UNIT" || r.current.effect.amount !== 2
            || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED"
            || !source || source.face !== "UP" || source.zone.zone !== "BATTLEFIELD"
            || r.current.trigger.subjectId !== source.id
            || !supportsFriendlyPlayPowerUnit(cardRevision(state, source.id, context), context).ok)
            return failure("INVALID_POWER_CONTINUATION", "Only the reviewed friendly+2 PLAY trigger may pause for a Unit target");
    }
    // Batch V43: the {Play} must-attack obligation pauses only for its rival Unit, in its own PLAY batch.
    if (r.current?.effect.kind === "FORCE_RIVAL_UNIT_ATTACK" && (c.phase !== "TARGET" || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined
        || !supportsMustAttackUnit(cardRevision(state, r.current.sourceId!, context), context).ok))
        return failure("INVALID_MUST_ATTACK_CONTINUATION", "Only the reviewed {Play} must-attack obligation pauses for a rival Unit");
    // Batch V42: the own-turn end type reveal pauses to name a type (with a card to reveal), then, once a matching card went to hand,
    // to pick which of 2 or more spent Eddies to ready.
    const typeReveal = r.current?.effect.kind === "CHOOSE_TYPE_REVEAL_TOP_ADD_AND_READY_EDDIE";
    if (typeReveal && (c.origin.kind !== "END_TURN" || r.current!.trigger?.kind !== "WHEN_OWN_TURN_ENDS" || r.current!.primitiveIndex !== undefined || !supportsTypeRevealUnit(cardRevision(state, r.current!.sourceId!, context), context).ok
        || (c.phase === "TARGET" ? c.conditionMet !== undefined || !state.players[r.current!.controllerId].zones.DECK.length : c.phase !== "READY" || c.conditionMet !== true || readyableEddieSlots(state, r.current!.controllerId).length < 2)))
        return failure("INVALID_TYPE_REVEAL_CONTINUATION", "The reviewed type reveal pauses only to name a type, then to ready one of several spent Eddies after a match");
    if (!typeReveal && (c.phase === "READY" || r.current?.effect.kind === "READY_EDDIES") && (c.phase !== "READY" || r.current?.effect.kind !== "READY_EDDIES" || c.origin.kind !== "END_TURN" && r.current.trigger?.kind !== "WHEN_FRIENDLY_UNIT_STEALS_GIG")) return failure("INVALID_READY_CONTINUATION", "Ready choices require their pending end-turn or (Batch V49) friendly-steal ability");
    if (c.selectedEddieSlots && (c.phase !== "READY" || r.current?.effect.kind !== "READY_EDDIES" || r.current.effect.count !== 2 || c.selectedEddieSlots.some(slot => !readyableEddieSlots(state, r.current!.controllerId).includes(slot))))
        return failure("INVALID_READY_SELECTION", "Only a count2 ready choice may hold one still-spent public slot");
    if (c.phase === "READY" && r.current?.effect.kind === "READY_EDDIES") {
        const e = r.current.effect, selected = c.selectedEddieSlots ?? [], available = readyableEddieSlots(state, r.current.controllerId).filter(slot => !selected.includes(slot));
        if (available.length <= e.count - selected.length || e.when && !testCondition(state, r.current.controllerId, e.when.condition, context, r.current.trigger!.subjectId, delayedSubjectTypes(state)))
            return failure("INVALID_READY_CONTINUATION", "Only a true-condition strategic selection may remain pending; forced cases resolve automatically");
    }
    if (r.current?.effect.kind === "DISCARD_CARDS" && r.current.effect.player === "RIVAL") {
        // Batch V17: the unconditional rival discard pauses only for the rival's own hand card.
        const e = r.current, when = e.effect.kind === "DISCARD_CARDS" ? e.effect.when : undefined;
        const blocker = c.conditionMet === undefined && !when && c.origin.kind === "BLOCK" && e.trigger?.kind === "WHEN_BLOCKER_USED";
        // Batch V24: the steal-trigger rival discard pauses only after its resolution-time "if it's equipped" held.
        const steal = c.conditionMet === true && when?.condition.kind === "SUBJECT_IS_EQUIPPED" && c.origin.kind === "STEAL" && e.trigger?.kind === "WHEN_GIG_STOLEN" && testCondition(state, e.controllerId, when.condition, context, e.sourceId);
        // Batch V31: the defeated rival discard, and its "1 more" only after a discarded card whose cost matched a friendly Gig.
        const more = e.effect.kind === "DISCARD_CARDS" ? e.effect.more : undefined, first = c.discardedCardId ? state.objects.cards[c.discardedCardId] : undefined;
        const defeated = c.conditionMet === undefined && !when && Boolean(more) && c.origin.kind === "DEFEAT" && e.trigger?.kind === "WHEN_DEFEATED" && supportsTargetedDefeatCard(cardRevision(state, e.sourceId!, context), context).ok
            && (!c.discardedCardId || Boolean(first) && first!.zone.zone === "TRASH" && first!.ownerId === discardingPlayer(state, e) && discardedCostMatchesFriendlyGig(state, e.controllerId, first!.id, context));
        // Batch V41: the Go Solo Legend's plain {Defeated} rival discard.
        const legend = c.conditionMet === undefined && !when && !more && c.origin.kind === "DEFEAT" && e.trigger?.kind === "WHEN_DEFEATED" && supportsLegendReveal(cardRevision(state, e.sourceId!, context), context).ok;
        if (c.phase !== "DISCARD" || e.effect.kind !== "DISCARD_CARDS" || e.primitiveIndex !== undefined || !(blocker || steal || defeated || legend) || !(defeated || supportsTriggerCard(cardRevision(state, e.sourceId!, context), context).ok))
            return failure("INVALID_DISCARD_CONTINUATION", "Only the reviewed Blocker-used, steal-trigger and defeated rival discards pause");
    }
    // Batch V40: the parity branch pauses only for the rival's discard, in its friendly-Legend STEAL batch, while the stolen Gig is odd.
    else if (r.current?.effect.kind === "STOLEN_GIG_PARITY_DRAW_OR_RIVAL_DISCARD") {
        const e = r.current;
        if (c.phase !== "DISCARD" || c.conditionMet !== undefined || e.primitiveIndex !== undefined || c.origin.kind !== "STEAL" || e.trigger?.kind !== "WHEN_FRIENDLY_UNIT_STEALS_GIG" || stolenGigParity(state, e) !== "ODD"
            || !supportsLegendStealTrigger(cardRevision(state, e.sourceId!, context), context).ok)
            return failure("INVALID_DISCARD_CONTINUATION", "Only the reviewed friendly-Legend steal parity branch pauses for an odd Gig's rival discard");
    }
    else if (typeReveal) { /* Batch V42: validated above. */ }
    // Batch V66: Panam's {Attack} own discard pauses only for the controller's strategic hand choice; its draw follows the discard.
    else if (r.current?.effect.kind === "DISCARD_CARDS" && r.current.effect.thenDraw) {
        const e = r.current;
        if (c.phase !== "DISCARD" || c.conditionMet !== undefined || e.primitiveIndex !== undefined || c.discardedCardId || c.origin.kind !== "ATTACK" || e.trigger?.kind !== "WHEN_ATTACKING"
            || !supportsFreeCallUnit(cardRevision(state, e.sourceId!, context), context).ok || getDiscardableCards(state, e.controllerId).length < 2)
            return failure("INVALID_DISCARD_CONTINUATION", "Only the reviewed {Attack} own discard pauses, for a choice among 2 or more hand cards");
    }
    // Batch V74: Goro's "you may discard 1. If you do, draw 1." pauses for the controller's discard or decline, with 1 or more hand cards.
    else if (r.current?.effect.kind === "DISCARD_CARDS" && r.current.effect.optional) {
        const e = r.current;
        if (c.phase !== "DISCARD" || c.conditionMet !== undefined || e.primitiveIndex !== undefined || c.discardedCardId || c.origin.kind !== "BLOCK" || e.trigger?.kind !== "WHEN_FRIENDLY_UNIT_USES_BLOCKER"
            || !supportsLegendSpendCard(cardRevision(state, e.sourceId!, context), context).ok || !getDiscardableCards(state, e.controllerId).length)
            return failure("INVALID_DISCARD_CONTINUATION", "Only the reviewed Blocker-used may discard pauses, for a discard or a decline");
    }
    // Batch V72: Rita's first-spend own discard pauses after its draw, for the controller's choice among 2 or more hand cards.
    else if (r.current?.effect.kind === "DISCARD_CARDS" && r.current.effect.drawFirst) {
        const e = r.current;
        if (c.phase !== "DISCARD" || c.conditionMet !== undefined || e.primitiveIndex !== undefined || c.discardedCardId || e.trigger?.kind !== "WHEN_SPENT"
            || !supportsSpendTriggerCard(cardRevision(state, e.sourceId!, context), context).ok || getDiscardableCards(state, e.controllerId).length < 2)
            return failure("INVALID_DISCARD_CONTINUATION", "Only the reviewed first-spend own discard pauses, for a choice among 2 or more hand cards");
    }
    else if (c.phase === "DISCARD" && r.current?.effect.kind !== "DISCARD_PROGRAMS_THEN_BOTTOM_DECK" || r.current?.effect.kind === "DISCARD_CARDS" || c.conditionMet !== undefined) {
        const e = r.current;
        // No admitted primitive can change Gigs while paused here. Historical true and current
        // true must agree; advancing an index cannot manufacture a false-condition discard.
        if (c.phase !== "DISCARD" || e?.effect.kind !== "DISCARD_CARDS" || e.primitiveIndex !== 1 || c.conditionMet !== true || !e.effect.when || !testCondition(state, e.controllerId, e.effect.when.condition, context, e.sourceId)) return failure("INVALID_DISCARD_CONTINUATION", "Post-draw true condition and exact current second primitive required");
    }
    // Batch V84: a free Call pauses only for its Legend slot (or declining), with a face-down Legend it may Call, from its pinned Unit's {Play}
    // (Batch V86: or, after its look, {Defeated}).
    // Batch V87: a look-then-Call from a pinned "when spent" Gear pauses for the look (a face-down Legend to look at), then, holding the
    // looked-at Legend, for its Call while that Legend qualifies and may be Called.
    if (r.current?.effect.kind === "MAY_CALL_LEGEND_FREE" && r.current.effect.lookAtOne) {
        const e = r.current, held = c.lookedLegendId;
        if (e.trigger?.kind !== "WHEN_SPENT" || e.primitiveIndex !== undefined || !supportsSpendTriggerCard(cardRevision(state, e.sourceId!, context), context).ok
            || (held ? c.phase !== "OPTIONAL" || !lookedLegendCallable(state, e.controllerId, held, context) || !state.privateKnowledge?.some(k => k.viewerId === e.controllerId && k.cardInstanceId === held)
                : c.phase !== "TARGET" || !privateLookTargets(state, e.controllerId, context).length))
            return failure("INVALID_FREE_CALL", "A look-then-Call pauses for the look, then for a qualifying looked-at Legend's Call");
    } else if (r.current?.effect.kind === "MAY_CALL_LEGEND_FREE" && (c.phase !== "TARGET" || r.current.trigger?.kind !== (r.current.effect.lookAtAll ? "WHEN_DEFEATED" : "WHEN_PLAYED") || r.current.primitiveIndex !== undefined
        || !supportsFreeCallUnit(cardRevision(state, r.current.sourceId!, context), context).ok || !freeCallSlots(state, r.current.controllerId, context).length))
        return failure("INVALID_FREE_CALL", "A free Call pauses only for a Legend its pinned {Play} may Call");
    if (c.lookedLegendId && !(r.current?.effect.kind === "MAY_CALL_LEGEND_FREE" && r.current.effect.lookAtOne)) return failure("INVALID_FREE_CALL", "A held looked-at Legend belongs to its look-then-Call");
    if (r.current?.effect.kind === "LOOK_AT_FRIENDLY_FACE_DOWN_LEGEND" && c.phase !== "TARGET") return failure("INVALID_TRIGGER_PHASE", "Private look pauses only for a target");
    if (c.phase === "OPTIONAL" && r.current?.effect.kind !== "OPTIONAL_DECREASE_FRIENDLY_GIG_THEN_DRAW_IF_MIN" && r.current?.effect.kind !== "SWAP_GIGS" && r.current?.effect.kind !== "MAY_CALL_LEGEND_FREE" && r.current?.effect.kind !== "MAY_PAY_FOR_POWER_EQUAL_TO_FRIENDLY_MAX_GIG") return failure("INVALID_OPTIONAL_TRIGGER", "Only the printed may effect offers acceptance");
    // Batch V23: the pinned {Play} swap pauses to accept, then for its friendly Gig, then (holding that Gig) for the rival Gig.
    if (r.current?.effect.kind === "SWAP_GIGS") {
        const source = r.current.sourceId ? state.objects.cards[r.current.sourceId] : undefined, held = c.targetGigId ? state.objects.gigs[c.targetGigId] : undefined;
        if (!(c.phase === "OPTIONAL" || c.phase === "TARGET") || !isPlayedInBatch(c, r.current.trigger?.subjectId) || r.current.trigger?.kind !== "WHEN_PLAYED" || r.current.primitiveIndex !== undefined || !source
            || r.current.trigger.subjectId !== source.id || !supportsPinnedPlayUnit(cardRevision(state, source.id, context), context).ok
            || !swapSidesAvailable(state, r.current.controllerId) || c.targetGigId && (c.phase !== "TARGET" || !held || held.controllerId !== r.current.controllerId || held.location.zone !== "GIGS" || held.roll.kind !== "ROLLED"))
            return failure("INVALID_GIG_SWAP_CONTINUATION", "Only the reviewed {Play} swap pauses, holding at most its chosen friendly Gig");
    }
    else if (c.phase === "AMOUNT" ? !c.targetGigId || !triggerGigTargets(state).includes(c.targetGigId) : Boolean(c.targetGigId)) return failure("INVALID_TRIGGER_TARGET", "Exact target required only during amount selection");
    if (r.targetedDefeatContinuation) return success(null); // Current target/owner order has its bounded validator.
    const paid = validatePaidPowerContinuation(state, context); if (!paid.ok) return paid; // Batch V91.
    const expectedStep = c.phase === "PAYMENT" ? "PAYMENT_SELECTION" : c.phase === "READY" ? "EDDIE_READY_SELECTION" : c.phase === "DISCARD" ? "DISCARD_SELECTION" : c.phase === "SELECT" ? "TRIGGER_ORDER_SELECTION" : c.phase === "OPTIONAL" ? "OPTIONAL_TRIGGER_SELECTION" : c.phase === "TARGET" ? "TARGET_SELECTION" : "AMOUNT_SELECTION";
    if (state.timing.step !== expectedStep || state.timing.window !== expectedStep || canonicalSerialize(r.choice) !== canonicalSerialize(triggerChoice(state, context)) || !r.choice || r.choice.options.length < 2) return failure("INVALID_TRIGGER_CHOICE", "Only exact strategic current options may pause automatic resolution");
    return success(null);
}
