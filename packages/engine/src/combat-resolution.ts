import { startQueuedProgramPlay } from "./queued-program-play";
import { armEndTurnDefeats } from "./end-turn-defeat";
import { endReadyUnitAttack } from "./ready-attack-grant";
import { recordFightWin } from "./fight-win-support";
import { endTurnEnabled } from "./end-turn-support";
import { beginTriggers } from "./trigger-resolution";
import { triggersEnabled } from "./trigger-support";
import { discoverTriggers } from "./trigger-queries";
import { FightResultSchema, type FightResult } from "@tcg/domain";
import { applyFightPreventions } from "./fight-prevention";
import { failure, success } from "@tcg/domain";
import type { TurnMutation } from "./turn";
import { RulesView } from "./view";
import { defeatCards, defeatSupport } from "./defeat";
import { transferGigs } from "./gig-transfer";
import { answerStealPrevention, nextPreventableGig, offerStealPrevention } from "./steal-prevention";
import { answerLegendReplacement, LEGEND_REPLACEMENT_PROTOCOL, nextLegendReplacement, offerLegendReplacement } from "./legend-defeat-replacement";
import { defeatOrderChoice, defeatsFromFightResult, evaluateFight, gigStealChoice, stealableGigsFor, unfinishedDefeatOrder } from "./combat-outcome-queries";
import { fightLostBindings, fightOutcomeBinding, fireFightOutcomes } from "./fight-outcome";
import { belowPowerStealerPower, recordBelowPowerSteal } from "./below-power-steal";
import { startQueuedCall } from "./free-call-effect";

export function finishCombat(m: TurnMutation) {
    const c = m.state.timing.combat;
    if (c.stage === "NONE") return failure("INVALID_COMBAT_CLEANUP", "A current attack is required");
    m.emit({ kind: "ATTACK_ENDED", attackerId: c.attackerId, reason: "COMPLETED" });
    endReadyUnitAttack(m); // Batch V79.
    m.state.timing.combat = { stage: "NONE" };
    m.state.timing.actingPlayer = m.state.timing.activePlayer;
    m.state.resolution = { stage: "DECISION", current: null, pending: [], discovered: [], choice: null };
    // Batch V97: a Program a {Play} trigger chose during the attack is played once the attack has ended.
    const program = startQueuedProgramPlay(m);
    if (program) return program;
    // Batch V86: a Legend an effect Called for free during the attack resolves its {Call} ability once the attack has ended.
    const call = startQueuedCall(m);
    if (call) return call;
    // 9.29 does not ready participants or expire Floor It's END_OF_TURN modifier.
    m.phase("MAIN");
    return success(null);
}
function advanceDefeats(m: TurnMutation) {
    const continuation = m.state.resolution.defeatContinuation!;
    // Batch V100: each replaceable friendly defeat is offered to its controller before any owner order.
    const offer = nextLegendReplacement(m.state, m.context);
    if (offer) {
        const c = m.state.timing.combat;
        if (!("target" in c) || !c.target) return failure("INVALID_FIGHT", "Locked target required");
        m.state.timing.combat = { ...c, stage: "DEFEAT_ORDER_SELECTION" };
        offerLegendReplacement(m, offer);
        return success(null);
    }
    while (unfinishedDefeatOrder(m.state, m.context)) {
        const choice = defeatOrderChoice(m.state, m.context), order = unfinishedDefeatOrder(m.state, m.context)!;
        if (choice.options.length > 1) {
            const c = m.state.timing.combat;
            if (!("target" in c) || !c.target) return failure("INVALID_FIGHT", "Locked target required");
            m.state.timing.combat = { ...c, stage: "DEFEAT_ORDER_SELECTION" };
            m.state.timing.step = "DEFEAT_ORDER_SELECTION"; m.state.timing.window = "DEFEAT_ORDER_SELECTION";
            m.state.timing.actingPlayer = choice.actorId;
            m.state.resolution.stage = "CHOICE"; m.state.resolution.choice = choice;
            return success(null);
        }
        const option = choice.options[0];
        if (option.kind !== "CARD") return failure("INVALID_DEFEAT_ORDER", "Expected card order");
        m.state.resolution.defeatContinuation!.orders.find(o => o.targetId === order.targetId)!.cardIds.push(option.cardInstanceId);
        m.emit({ kind: "DEFEAT_TRASH_ORDER_SELECTED", targetId: order.targetId, cardInstanceId: option.cardInstanceId, ownerId: choice.actorId, forced: true });
    }
    m.state.resolution.choice = null;
    // Batch V51: a loser's "loses a fight" binding is captured before the defeats move it.
    const lost = continuation.fightResult ? fightLostBindings(m.state, continuation.fightResult, m.context) : [];
    // Engine card audit T2 (11.4.2.2.1, 11.4.3): so are the winner's "wins a fight" bindings; they resolve with the DEFEATED triggers.
    const won = continuation.fightResult ? discoverTriggers(m.state, { kind: "FIGHT", result: continuation.fightResult }, m.context) : [];
    const result = defeatCards(m, continuation.defeats, continuation.orders), outcomes = continuation.fightOutcomes;
    if (!result.ok) return result;
    // Batch V46: fired next-fight-outcome effects resolve after the fight ends, together with its DEFEATED triggers.
    if ((outcomes || lost.length || won.length) && continuation.fightResult) return beginTriggers(m, { kind: "DEFEAT", defeated: result.value.defeated, fight: { result: continuation.fightResult, outcomes: outcomes ?? [] } }, [...result.value.triggered, ...won, ...(outcomes ?? []).map(fightOutcomeBinding), ...lost]);
    return triggersEnabled(m.context) ? beginTriggers(m, { kind: "DEFEAT", defeated: result.value.defeated }, result.value.triggered) : finishCombat(m);
}
export function continueDefeatOrder(m: TurnMutation, index: number) {
    const choice = m.state.resolution.choice, option = choice?.options[index], order = unfinishedDefeatOrder(m.state, m.context);
    if (choice?.continuationId === LEGEND_REPLACEMENT_PROTOCOL) { // Batch V100.
        const answered = answerLegendReplacement(m, option);
        return answered.ok ? advanceDefeats(m) : answered;
    }
    if (!order || option?.kind !== "CARD") return failure("INVALID_DEFEAT_ORDER", "Choose the next card in its owner's Trash order");
    m.state.resolution.defeatContinuation!.orders.find(o => o.targetId === order.targetId)!.cardIds.push(option.cardInstanceId);
    m.emit({ kind: "DEFEAT_TRASH_ORDER_SELECTED", targetId: order.targetId, cardInstanceId: option.cardInstanceId, ownerId: choice!.actorId, forced: false });
    return advanceDefeats(m);
}
function advanceGigSteal(m: TurnMutation) {
    const c = m.state.timing.combat, continuation = m.state.resolution.gigStealContinuation!;
    if (!("target" in c) || c.target?.kind !== "GIG_AREA") return failure("INVALID_GIG_STEAL", "Current target must be a Gig area");
    const available = stealableGigsFor(m.state, m.context, c.target.playerId, c.attackerId).filter(g => !continuation.selected.includes(g.id));
    if (continuation.remaining > 0 && continuation.remaining < available.length) {
        m.state.timing.combat = { ...c, target: c.target, stage: "GIG_STEAL_SELECTION" };
        m.state.timing.step = "GIG_STEAL_SELECTION"; m.state.timing.window = "GIG_STEAL_SELECTION";
        m.state.timing.actingPlayer = c.attackingPlayerId;
        m.state.resolution.stage = "CHOICE"; m.state.resolution.choice = gigStealChoice(m.state, m.context);
        return success(null);
    }
    for (const g of available.slice(0, continuation.remaining)) {
        continuation.selected.push(g.id);
        m.emit({ kind: "GIG_STEAL_SELECTED", gigInstanceId: g.id, attackerId: c.attackerId, forced: true });
    }
    // Batch V99: before any Gig moves, its controller may discard to prevent each preventable Gig's steal, one Gig at a time.
    const prevention = continuation.prevention ?? { answered: [], prevented: [] };
    const preventable = nextPreventableGig(m.state, c.attackerId, continuation.selected, prevention.answered, m.context);
    if (preventable) {
        continuation.remaining = 0; continuation.prevention = prevention;
        m.state.timing.combat = { ...c, target: c.target, stage: "GIG_STEAL_SELECTION" };
        m.state.timing.step = "GIG_STEAL_SELECTION"; m.state.timing.window = "GIG_STEAL_SELECTION";
        return offerStealPrevention(m, preventable, c.attackerId, "GIG_STEAL_SELECTION");
    }
    const stolenIds = continuation.selected.filter(id => !prevention.prevented.includes(id));
    if (!stolenIds.length) return finishCombat(m);
    const defendingPlayer = c.target.playerId, power = belowPowerStealerPower(m.state, c.attackerId, m.context);
    const transferred = transferGigs(m, stolenIds, c.attackingPlayerId, () => {
        // 9.23.5 all moves precede each stolen fact / future 9.23.6 trigger discovery.
        for (const id of [...stolenIds].sort()) {
            const g = m.state.objects.gigs[id];
            if (g.roll.kind !== "ROLLED") throw new Error("Validated transfer must contain rolled Gigs");
            m.emit({ kind: "GIG_STOLEN", gigInstanceId: id, fromPlayer: defendingPlayer, toPlayer: c.attackingPlayerId, currentValue: g.roll.currentValue, attackerId: c.attackerId });
            armEndTurnDefeats(m, [c.attackerId], "STEAL"); // Batch V90.
            if (endTurnEnabled(m.context)) {
                const steals = m.state.turnHistory!.gigsStolenByUnit ??= {};
                steals[c.attackerId] = (steals[c.attackerId] ?? 0) + 1;
            }
        }
    });
    if (!transferred.ok) return transferred;
    recordBelowPowerSteal(m, c.attackerId, stolenIds, power); // Batch V49.
    if (m.state.match.outcome) return success(null);
    // Batch V24 (11.5.1.7, 9.20.2): "When this Unit steals a Gig" becomes pending after the move, then resolves before the attack ends.
    const stolen = { kind: "STEAL" as const, subjectId: c.attackerId, gigInstanceIds: [...stolenIds].sort() };
    if (triggersEnabled(m.context) && discoverTriggers(m.state, stolen, m.context).length) return beginTriggers(m, stolen);
    return finishCombat(m);
}
export function continueGigSteal(m: TurnMutation, index: number) {
    const option = m.state.resolution.choice?.options[index], c = m.state.timing.combat, continuation = m.state.resolution.gigStealContinuation;
    if (continuation?.prevention && c.stage === "GIG_STEAL_SELECTION") { // Batch V99: the defending player's answer for the next Gig.
        const gigId = nextPreventableGig(m.state, c.attackerId, continuation.selected, continuation.prevention.answered, m.context);
        if (!gigId) return failure("INVALID_STEAL_PREVENTION", "No Gig awaits its prevention answer");
        const answered = answerStealPrevention(m, gigId, c.attackerId, option);
        if (!answered.ok) return answered;
        continuation.prevention.answered.push(gigId);
        if (answered.value) continuation.prevention.prevented.push(gigId);
        m.state.timing.actingPlayer = c.attackingPlayerId;
        return advanceGigSteal(m);
    }
    if (c.stage !== "GIG_STEAL_SELECTION" || !continuation || option?.kind !== "GIG" || continuation.selected.includes(option.gigInstanceId)) return failure("INVALID_GIG_SELECTION", "Choose an unselected rival Gig");
    continuation.selected.push(option.gigInstanceId);
    continuation.remaining--;
    m.emit({ kind: "GIG_STEAL_SELECTED", gigInstanceId: option.gigInstanceId, attackerId: c.attackerId, forced: false });
    return advanceGigSteal(m);
}
/** Called synchronously by explicit PASS_REACT; stops only at a reviewed player choice. */
export function resolveCombat(m: TurnMutation) {
    const c = m.state.timing.combat;
    if (c.stage !== "COMBAT_RESOLUTION_PENDING") return failure("INVALID_COMBAT_RESOLUTION", "React must close first");
    const view = new RulesView(m.state, m.context);
    if (c.target.kind === "CARD") {
        for (const id of [c.attackerId, c.target.cardInstanceId]) {
            const supported = defeatSupport(m.state, id, m.context);
            if (!supported.ok) return supported;
            if (view.getEffectivePower(id) === null) return failure("UNSUPPORTED_NULL_FIGHT_POWER", "Null is not a numeric power");
        }
        m.emit({ kind: "FIGHT_STARTED", attackerId: c.attackerId, defenderId: c.target.cardInstanceId });
        armEndTurnDefeats(m, [c.attackerId, c.target.cardInstanceId], "FIGHT"); // Batch V90.
        const result = evaluateFight(m.state, m.context, id => view.getEffectivePower(id));
        m.emit(result.event);
        recordFightWin(m, result.event.winnerId); // Batch V52.
        // Engine card audit T2: "wins a fight" triggers no longer resolve before the defeats; completeFightResult captures them for the DEFEAT batch.
        return completeFightResult(m, result.event);
    }
    const power = view.getEffectivePower(c.attackerId);
    if (power === null) return failure("UNSUPPORTED_NULL_STEAL_POWER", "Null is not a numeric power");
    const allowance = view.getGigStealAllowance(c.attackerId), available = stealableGigsFor(m.state, m.context, c.target.playerId, c.attackerId);
    const count = Math.min(allowance!, available.length);
    m.emit({ kind: "GIG_STEAL_STARTED", attackerId: c.attackerId, defendingPlayerId: c.target.playerId, power, allowance: allowance!, count });
    if (!count) return finishCombat(m);
    m.state.resolution.gigStealContinuation = { selected: [], remaining: count };
    return advanceGigSteal(m);
}

/** Resume after the reviewed fight-result trigger window, without recomputing who won. */
export function completeFightResult(m: TurnMutation, result: FightResult) {
    const outcome = applyFightPreventions(m, defeatsFromFightResult(m.state, m.context, result));
    // Batch V46 (11.4.2.2.1): next-fight-outcome effects fire on this fight; they resolve once the fight has ended.
    const fired = triggersEnabled(m.context) ? fireFightOutcomes(m, result) : [];
    if (!outcome.defeats.length) {
        const lost = fightLostBindings(m.state, result, m.context); // Batch V51: a loser that is not defeated still lost.
        const won = triggersEnabled(m.context) ? discoverTriggers(m.state, { kind: "FIGHT", result }, m.context) : []; // Engine card audit T2.
        return fired.length || lost.length || won.length ? beginTriggers(m, { kind: "DEFEAT", defeated: [], fight: { result: FightResultSchema.parse(result), outcomes: fired } }, [...won, ...fired.map(fightOutcomeBinding), ...lost]) : finishCombat(m);
    }
    m.state.resolution.defeatContinuation = { ...outcome, ...(triggersEnabled(m.context) ? { fightResult: FightResultSchema.parse(result) } : {}), ...(fired.length ? { fightOutcomes: fired } : {}), orders: outcome.defeats.map(d => ({ targetId: d.targetId, cardIds: [] })) };
    return advanceDefeats(m);
}
