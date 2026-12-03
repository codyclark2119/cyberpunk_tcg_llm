import test from "node:test";
import assert from "node:assert/strict";
import { GameStateSchema, type GameState, type PlayerId } from "@tcg/domain";
import { createGameWithEvents, validateState } from "../packages/engine/src/index";
import { TurnMutation } from "../packages/engine/src/turn";
import { moveCardLocation } from "../packages/engine/src/card-movement";
import { batchV100Context, batchV100Input } from "./api-admission-batch-v100-fixture";
import { pick } from "./value-conditions-focused";
import { clearField, fund } from "./targeted-defeat-focused";
import { choose, take } from "./delayed-effects-focused";
import { unwrap } from "./turn-replay";

// Engine card audit T1 (2026-12-03): a Legend an effect Calls for free is a Called Legend (5.7.3), and its {Call} becomes pending at the
// reveal (11.22.2, 10.14), so its controller orders it among their pending effects (10.12), before the React Step (9.6).

const context = batchV100Context();
type Ctx = typeof context;
function opened(): GameState {
    let s = unwrap(createGameWithEvents(batchV100Input("audit-t1"), context)).state;
    while (s.setup) s = choose(s, context, s.setup.stage === "FIRST_PLAYER" && s.timing.actingPlayer !== s.match.playerOrder[0] ? 1 : 0).state;
    while (s.timing.step !== "MAIN") s = take(s, context, a => a.action.kind === "ROLL_GIG" || a.action.kind === "CHOOSE").state;
    return fund(clearField(s, context), context);
}
const base = opened(), actor = base.timing.activePlayer, rival = base.match.playerOrder.find(p => p !== actor)!;
function put(m: TurnMutation, ctx: Ctx, player: PlayerId, cardId: string) {
    const deck = m.state.players[player].zones.DECK, c = m.state.objects.cards[deck[deck.length - 1]], r = ctx.content.cards.find(x => x.id === cardId)!;
    c.cardId = r.id; c.revision = r.revision; moveCardLocation(m, c.id, "HAND"); moveCardLocation(m, c.id, "BATTLEFIELD"); c.statuses = []; c.readiness = "READY";
    return c;
}
/** The actor's Psycho Squad holds an Arasaka Emergency Radioport and a NetWatch Netdriver ("when spent, draw 1") and attacks a spent rival
 * Augmented Negotiators; the actor's face-down Legends are V: Streetkid ({Go Solo}; "{Call} Trash 3. Then, add 1 BRAINDANCE Program
 * from your trash to your hand") and two plain Legends. */
function arrange() {
    const m = new TurnMutation(base, context);
    const host = put(m, context, actor, "psycho-squad"), radioport = put(m, context, actor, "arasaka-emergency-radioport"), netdriver = put(m, context, actor, "netwatch-netdriver");
    const target = put(m, context, rival, "augmented-negotiators");
    host.attachments = [radioport.id, netdriver.id]; target.readiness = "SPENT";
    const d = GameStateSchema.parse(m.state);
    d.players[actor].zones.LEGENDS.forEach((id, i) => { const l = d.objects.cards[id], r = context.content.cards.find(x => x.id === ["v-streetkid", "dev-legend-red", "v-corporate-exile"][i])!; l.cardId = r.id; l.revision = r.revision; l.face = "DOWN"; });
    const s = unwrap(validateState(d, context));
    let r = take(s, context, x => x.action.kind === "DECLARE_ATTACK" && x.action.cardInstanceId === host.id).state;
    if (r.timing.step === "ATTACK_TARGET_SELECTION") r = pick(r, context, o => o.kind === "ATTACK_TARGET" && o.target.kind === "CARD" && o.target.cardInstanceId === target.id).state;
    return { state: r, radioport: radioport.id, netdriver: netdriver.id, streetkid: s.players[actor].zones.LEGENDS[0] };
}
const pendingFrom = (s: GameState, sourceId: string) => [...s.resolution.pending, ...(s.resolution.current ? [s.resolution.current] : [])].find(e => e.sourceId === sourceId);
const order = (s: GameState, sourceId: string) => pick(s, context, o => o.kind === "EFFECT" && o.effectId === pendingFrom(s, sourceId)?.id);
/** Resolves the Radioport first and Calls V: Streetkid, leaving the Netdriver's draw and V's {Call} pending together. */
function called() {
    const a = arrange();
    assert.equal(a.state.resolution.choice?.kind, "ORDER");
    let s = order(a.state, a.radioport).state;
    s = pick(s, context, o => o.kind === "LEGEND_SLOT" && o.slot === 0).state;
    s = pick(s, context, o => o.kind === "CONFIRM" && o.confirmed).state;
    return { ...a, state: s };
}
const deck = (s: GameState) => s.players[actor].zones.DECK.length, hand = (s: GameState) => s.players[actor].zones.HAND.length;

test("T1: a free-Called Legend's {Call} joins the pending effects, and its controller orders it (10.12)", () => {
    const a = called(), s = a.state;
    assert.ok(validateState(s, context).ok);
    assert.equal(s.objects.cards[a.streetkid].face, "UP");
    assert.equal(s.resolution.choice?.kind, "ORDER", "the Netdriver's draw and V's {Call} are both pending");
    assert.deepEqual(s.resolution.choice?.options.map(o => o.kind === "EFFECT" && s.resolution.pending.find(e => e.id === o.effectId)?.sourceId).sort(), [a.netdriver, a.streetkid].sort());
    assert.equal(s.resolution.pending.find(e => e.sourceId === a.streetkid)?.trigger?.kind, "WHEN_CALLED");
    // Either order is legal; both resolve before the React Step opens (9.6).
    for (const first of [a.streetkid, a.netdriver]) {
        let r = order(s, first).state;
        for (let n = 0; !(r.timing.step === "RIVAL_REACT" && !r.resolution.choice); n++) { assert.ok(n < 20 && r.timing.combat.stage !== "NONE"); r = choose(r, context, 0).state; }
        assert.equal(deck(s) - deck(r), 3 + 1, `V's {Call} trashed 3 and the Netdriver drew 1 (${first === a.streetkid ? "{Call} first" : "draw first"})`);
        assert.equal(r.resolution.suspendedBatch, undefined);
    }
});

test("T1: while the {Call} resolves, its batch is set aside and validated", () => {
    const a = called();
    // Choosing the {Call} with a BRAINDANCE Program in the trash pauses its add choice with the batch suspended.
    const m = new TurnMutation(a.state, context), program = context.content.cards.find(x => x.type === "PROGRAM" && x.tags.includes("Braindance"))!;
    for (const id of m.state.players[actor].zones.DECK.slice(-2)) { const c = m.state.objects.cards[id]; c.cardId = program.id; c.revision = program.revision; moveCardLocation(m, c.id, "TRASH"); }
    const s = unwrap(validateState(GameStateSchema.parse(m.state), context)), paused = order(s, a.streetkid).state;
    assert.equal(paused.resolution.suspendedBatch?.continuation.phase, "CALL");
    assert.equal(paused.resolution.suspendedBatch?.current.sourceId, a.streetkid);
    assert.deepEqual(paused.resolution.suspendedBatch?.pending.map(e => e.sourceId), [a.netdriver]);
    assert.ok(paused.resolution.playContinuation, "V's {Call} resolves through its Legend activation");
    const tamper = (edit: (d: ReturnType<typeof GameStateSchema.parse>) => void) => { const d = GameStateSchema.parse(paused); edit(d); return validateState(d, context).ok; };
    assert.ok(tamper(() => undefined));
    assert.equal(tamper(d => { d.resolution.suspendedBatch!.pending = []; }), false, "the set-aside batch keeps every pending effect");
    assert.equal(tamper(d => { d.resolution.suspendedBatch!.continuation.effectCalls = undefined; }), false, "the {Call} binding needs its recorded Call");
    assert.equal(tamper(d => { d.resolution.returnTo = { kind: "MAIN" }; }), false, "a suspended {Call} returns to its batch");
    let r = paused;
    for (let n = 0; !(r.timing.step === "RIVAL_REACT" && !r.resolution.choice); n++) { assert.ok(n < 20); r = choose(r, context, 0).state; }
    assert.equal(hand(r) - hand(s), 1 + 1, "V's {Call} added a BRAINDANCE Program and the Netdriver drew 1");
});
