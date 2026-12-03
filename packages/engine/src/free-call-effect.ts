import { canonicalSerialize, failure, success, TriggerBindingSchema, type CardInstanceId, type GameState, type PendingChoice, type PlayerId, type Result, type TriggerBinding } from "@tcg/domain";
import { appendTriggerBindings } from "./trigger-resolution";
import type { EngineContext } from "./state";
import type { TurnMutation } from "./turn";
import { cardRevision } from "./characteristics";
import { supportsCall } from "./effect-support";
import { testCondition } from "./conditions";
import { grantLegendKnowledge, privateLookTargets } from "./private-knowledge";

/** Batch V84: "You may Call a Legend for free. (You can only Call a Legend once per turn.)" The public slots of the controller's
 * face-down Legends they may Call now: none once the turn's Call limit is used. */
export function freeCallSlots(state: GameState, actor: PlayerId, context: EngineContext) {
    const limit = context.content.ruleset.gameplay?.turnSlice?.callLimitPerTurn ?? 0;
    if ((state.players[actor]?.economy.callsThisTurn ?? 0) >= limit) return [];
    return state.players[actor].zones.LEGENDS.flatMap((id, slot) => {
        const c = state.objects.cards[id];
        return c.face === "DOWN" && c.controllerId === actor && c.zone.zone === "LEGENDS" && supportsCall(cardRevision(state, id, context), context).ok ? [slot] : [];
    });
}
/** Batch V85: a Program's free Call, after its condition ("If you control a min Gig") is checked as it resolves; with no Legend to
 * Call it does nothing. */
export function beginProgramFreeCall(m: TurnMutation, offer: (m: TurnMutation) => Result<null>): Result<null> {
    const current = m.state.resolution.current!, condition = current.effect.kind === "MAY_CALL_LEGEND_FREE" ? current.effect.condition : undefined;
    if (condition) {
        const met = testCondition(m.state, current.controllerId, condition, m.context, current.sourceId);
        m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
        if (!met) return success(null);
    }
    return freeCallSlots(m.state, current.controllerId, m.context).length ? offer(m) : success(null);
}
/** Batch V84, V86: a trigger's free Call, after "Look at all friendly face-down Legends" when printed; with no Legend to Call it
 * completes. */
export function beginTriggerFreeCall(m: TurnMutation): Result<boolean> {
    const current = m.state.resolution.current!, actor = current.controllerId;
    if (current.effect.kind === "MAY_CALL_LEGEND_FREE" && current.effect.lookAtAll)
        for (const slot of privateLookTargets(m.state, actor, m.context)) { const looked = grantLegendKnowledge(m, actor, slot); if (!looked.ok) return looked; }
    if (current.effect.kind === "MAY_CALL_LEGEND_FREE" && current.effect.lookAtOne) return success(privateLookTargets(m.state, actor, m.context).length > 0); // Batch V87: the look is offered even without a Call left.
    return success(freeCallSlots(m.state, actor, m.context).length > 0);
}
/** Batch V87: whether a looked-at Legend may be Called by "If that Legend is ARASAKA or has {Go Solo}, you may Call it for free": it
 * qualifies and is still a face-down Legend its controller may Call this turn. */
export function lookedLegendCallable(state: GameState, actor: PlayerId, legendId: CardInstanceId, context: EngineContext) {
    const current = state.resolution.current, look = current?.effect.kind === "MAY_CALL_LEGEND_FREE" ? current.effect.lookAtOne : undefined, r = cardRevision(state, legendId, context);
    return Boolean(look && r && (r.tags.includes(look.tag) || r.keywords.includes(look.keyword) || r.mechanics.keywords.includes(look.keyword))
        && freeCallSlots(state, actor, context).includes(state.players[actor].zones.LEGENDS.indexOf(legendId)));
}
/** Batch V87: the look first ("Look at no Legend" or a public slot); then, for a Legend that qualifies, the Call ("Call it" or not). */
export function chooseLookThenCall(m: TurnMutation, option: PendingChoice["options"][number], offerCall: () => Result<null>, done: () => Result<null>): Result<null> {
    const current = m.state.resolution.current!, c = m.state.resolution.triggerContinuation!, actor = current.controllerId;
    if (c.lookedLegendId) {
        const legendId = c.lookedLegendId; delete c.lookedLegendId;
        if (option.kind !== "CONFIRM") return failure("INVALID_FREE_CALL", "Call the looked-at Legend, or not");
        if (!option.confirmed) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: actor }); return done(); }
        const called = callLegendFree(m, m.state.players[actor].zones.LEGENDS.indexOf(legendId)); return called.ok ? done() : called;
    }
    if (option.kind === "CONFIRM" && !option.confirmed) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: actor }); return done(); }
    if (option.kind !== "LEGEND_SLOT") return failure("INVALID_LOOK_TARGET", "Choose a public Legend slot or look at none");
    const looked = grantLegendKnowledge(m, actor, option.slot); if (!looked.ok) return looked;
    const legendId = m.state.players[actor].zones.LEGENDS[option.slot];
    if (!lookedLegendCallable(m.state, actor, legendId, m.context)) return done();
    c.lookedLegendId = legendId;
    return offerCall();
}
/** The decline, or a public Legend slot. */
export function chooseFreeCall(m: TurnMutation, option: PendingChoice["options"][number]): Result<null> {
    const current = m.state.resolution.current!;
    if (option.kind === "CONFIRM" && !option.confirmed) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId }); return success(null); }
    if (option.kind !== "LEGEND_SLOT") return failure("INVALID_FREE_CALL", "Choose a public Legend slot or decline");
    return callLegendFree(m, option.slot);
}
/** The Call happens now (5.7.3: a free Call is the turn's Call a Legend action, so the Legend is a Called Legend). Engine card audit T1
 * (11.22.2, 10.14): its {Call} ability becomes pending at once, joining the trigger batch resolving now, or, for a Program's effect
 * outside any batch, waiting for the action's next batch, where its controller orders it among their pending effects (10.12). */
export function callLegendFree(m: TurnMutation, slot: number): Result<null> {
    const current = m.state.resolution.current, actor = current?.controllerId;
    if (current?.effect.kind !== "MAY_CALL_LEGEND_FREE" || !actor || !freeCallSlots(m.state, actor, m.context).includes(slot)) return failure("INVALID_FREE_CALL", "Choose a friendly face-down Legend you may Call");
    const legendId = m.state.players[actor].zones.LEGENDS[slot];
    m.revealCalledLegend(actor, legendId);
    const binding = callBinding(m.state, actor, legendId, m.context);
    if (!binding) return success(null);
    if (m.state.resolution.triggerContinuation) { appendTriggerBindings(m, [binding]); m.state.resolution.triggerContinuation.effectCalls = [...(m.state.resolution.triggerContinuation.effectCalls ?? []), legendId]; }
    else { const h = m.state.turnHistory!; h.callTriggers = [...(h.callTriggers ?? []), binding]; }
    return success(null);
}
/** A Called Legend's {Call} binding: the Legend is its own source and subject, controlled by its Caller. */
export function callBinding(state: GameState, actor: PlayerId, legendId: CardInstanceId, context: EngineContext): TriggerBinding | undefined {
    const legend = state.objects.cards[legendId], revision = cardRevision(state, legendId, context), ability = revision?.mechanics.abilities.find(a => a.trigger === "WHEN_CALLED");
    if (!legend || !ability || !supportsCall(revision, context).ok) return undefined;
    return TriggerBindingSchema.parse({ sourceId: legendId, subjectId: legendId, controllerId: actor, source: { cardId: legend.cardId, revision: legend.revision }, abilityId: ability.id, kind: "WHEN_CALLED" });
}
/** Engine card audit T1: a {Call} binding is valid for a face-up Legend in its Caller's Legends area, Called this turn, with the supported
 * {Call} ability it names. */
export function validCallBinding(state: GameState, b: TriggerBinding, context: EngineContext) {
    const legend = state.objects.cards[b.subjectId], expected = callBinding(state, b.controllerId, b.subjectId, context);
    return Boolean(state.players[b.controllerId]) && Boolean(legend) && legend.face === "UP" && legend.zone.zone === "LEGENDS" && legend.zone.playerId === b.controllerId
        && legend.controllerId === b.controllerId && state.players[b.controllerId].economy.callsThisTurn! >= 1 && expected !== undefined && canonicalSerialize(expected) === canonicalSerialize(b);
}
/** Free-Called {Call} bindings waiting outside any batch, taken by the action's next batch. */
export function takeQueuedCalls(m: TurnMutation): TriggerBinding[] {
    const h = m.state.turnHistory, queued = h?.callTriggers ?? [];
    if (h) delete h.callTriggers;
    return queued;
}
/** The {Call} of a suspended batch, while it resolves through its Legend activation: its Legend and controller. */
export function suspendedCall(state: GameState) {
    const s = state.resolution.suspendedBatch;
    return s ? { legendId: s.current.sourceId!, playerId: s.current.controllerId } : undefined;
}
