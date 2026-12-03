import test from "node:test";
import assert from "node:assert/strict";
import { GameStateSchema, type GameState, type PlayerId } from "@tcg/domain";
import { createGameWithEvents, validateState } from "../packages/engine/src/index";
import { TurnMutation } from "../packages/engine/src/turn";
import { moveCardLocation } from "../packages/engine/src/card-movement";
import { nextTriggerGroup, triggerId } from "../packages/engine/src/trigger-queries";
import { batchV100Context, batchV100Input } from "./api-admission-batch-v100-fixture";
import { pick } from "./value-conditions-focused";
import { clearField, fund } from "./targeted-defeat-focused";
import { choose, take } from "./delayed-effects-focused";
import { unwrap } from "./turn-replay";

// Engine card audit (2026-11-26), fix scope 3 part 1: trigger order per rules 10.13, 10.14.1, 11.4.2.2.1 and 11.4.3.

type Ctx = ReturnType<typeof batchV100Context>;
function opened(context: Ctx, input: ReturnType<typeof batchV100Input>) {
    let s = unwrap(createGameWithEvents(input, context)).state;
    while (s.setup) s = choose(s, context, s.setup.stage === "FIRST_PLAYER" && s.timing.actingPlayer !== s.match.playerOrder[0] ? 1 : 0).state;
    while (s.timing.step !== "MAIN") s = take(s, context, a => a.action.kind === "ROLL_GIG" || a.action.kind === "CHOOSE").state;
    return fund(clearField(s, context), context);
}
function put(m: TurnMutation, context: Ctx, player: PlayerId, cardId: string) {
    const deck = m.state.players[player].zones.DECK, c = m.state.objects.cards[deck[deck.length - 1]], r = context.content.cards.find(x => x.id === cardId)!;
    c.cardId = r.id; c.revision = r.revision; moveCardLocation(m, c.id, "HAND"); moveCardLocation(m, c.id, "BATTLEFIELD");
    c.statuses = []; c.readiness = "READY";
    return c;
}

test("T2: Satori's 'wins a fight' draw resolves after the fight's defeat, not before it", () => {
    const context = batchV100Context(), base = opened(context, batchV100Input("audit-t2"));
    const actor = base.timing.activePlayer, rival = base.match.playerOrder.find(p => p !== actor)!;
    const m = new TurnMutation(base, context);
    const attacker = put(m, context, actor, "emergency-atlus"), satori = put(m, context, actor, "satori-sword-of-saburo"), defender = put(m, context, rival, "secondhand-bombus");
    attacker.attachments.push(satori.id); defender.readiness = "SPENT";
    const v = validateState(GameStateSchema.parse(m.state), context); assert.ok(v.ok, JSON.stringify(v)); let s: GameState = unwrap(v);
    const hand = s.players[actor].zones.HAND.length;
    const events: string[] = [];
    let r = take(s, context, a => a.action.kind === "DECLARE_ATTACK" && a.action.cardInstanceId === attacker.id);
    events.push(...r.events.map(e => e.payload.kind)); s = r.state;
    if (s.timing.step === "ATTACK_TARGET_SELECTION") { r = pick(s, context, o => o.kind === "ATTACK_TARGET" && o.target.kind === "CARD" && o.target.cardInstanceId === defender.id); events.push(...r.events.map(e => e.payload.kind)); s = r.state; }
    for (let n = 0; n < 40 && !(s.timing.step === "MAIN" && s.timing.combat.stage === "NONE" && !s.resolution.choice); n++) {
        r = s.timing.step === "RIVAL_REACT" && !s.resolution.choice ? take(s, context, a => a.action.kind === "PASS_REACT") : choose(s, context, 0);
        events.push(...r.events.map(e => e.payload.kind)); s = r.state;
    }
    assert.equal(s.objects.cards[defender.id].zone.zone, "TRASH");
    assert.equal(s.players[actor].zones.HAND.length, hand + 1, "Satori drew 1");
    const defeated = events.indexOf("CARD_DEFEATED"), pending = events.indexOf("EFFECT_PENDING");
    assert.ok(defeated >= 0 && pending > defeated, `the draw became pending after the defeat: ${events.join(",")}`);
});

test("T3: a player who has started resolving keeps resolving their new pending effects (10.13, 10.14.1)", () => {
    const context = batchV100Context(), base = opened(context, batchV100Input("audit-t3"));
    const actor = base.timing.activePlayer, rival = base.match.playerOrder.find(p => p !== actor)!;
    const binding = (controllerId: PlayerId, n: number) => ({ sourceId: `src-${n}`, subjectId: `src-${n}`, controllerId, abilityId: `ability-${n}`, source: { cardId: "x", revision: 1 }, kind: "WHEN_DEFEATED" }) as never;
    const pendingOf = (controllerId: PlayerId, n: number) => ({ id: String(n).repeat(64), sourceId: `src-${n}`, controllerId }) as never;
    const s = GameStateSchema.parse(base), rivalDone = binding(rival, 1);
    s.resolution.pending = [pendingOf(rival, 2), pendingOf(actor, 3)];
    const batch = { origin: { kind: "DEFEAT", defeated: [] }, ordinal: 1, bindings: [rivalDone], resolvedIds: [] as string[], phase: "SELECT" };
    s.resolution.triggerContinuation = batch as never;
    // Nothing resolved yet: the turn player goes first (10.13).
    assert.deepEqual(nextTriggerGroup(s).map(e => e.controllerId), [actor]);
    // The rival has resolved an effect and still has one pending: the rival finishes theirs first (10.14.1).
    batch.resolvedIds.push(triggerId(s, rivalDone, 1));
    assert.deepEqual(nextTriggerGroup(s).map(e => e.controllerId), [rival]);
    // Once the rival has nothing pending, the turn player resolves their new one.
    s.resolution.pending = [pendingOf(actor, 3)];
    assert.deepEqual(nextTriggerGroup(s).map(e => e.controllerId), [actor]);
});
