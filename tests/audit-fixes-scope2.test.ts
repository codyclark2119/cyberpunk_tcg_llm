import test from "node:test";
import assert from "node:assert/strict";
import { GameStateSchema, type CardInstanceId, type GameState, type PlayerId } from "@tcg/domain";
import { createGameWithEvents, validateState } from "../packages/engine/src/index";
import { TurnMutation } from "../packages/engine/src/turn";
import { moveCardLocation } from "../packages/engine/src/card-movement";
import { fireFightOutcomes } from "../packages/engine/src/fight-outcome";
import { bottomDeckTargets } from "../packages/engine/src/bottom-deck";
import { effectStealTargets } from "../packages/engine/src/fight-steal";
import { effectivePower } from "../packages/engine/src/characteristics";
import { supportsPlay } from "../packages/engine/src/play-support";
import { batchV52Context, batchV52Input } from "./api-admission-batch-v52-fixture";
import { batchV15Context, batchV15Input } from "./api-admission-batch-v15-fixture";
import { playCard } from "./value-conditions-focused";
import { clearField, fund } from "./targeted-defeat-focused";
import { choose, take } from "./delayed-effects-focused";
import { unwrap } from "./turn-replay";

// Engine card audit (2026-11-26), fix scope 2: card-text bugs found by the audit's probes.

type Ctx = ReturnType<typeof batchV52Context>;
function opened(context: Ctx, input: ReturnType<typeof batchV52Input>) {
    let s = unwrap(createGameWithEvents(input, context)).state;
    while (s.setup) s = choose(s, context, s.setup.stage === "FIRST_PLAYER" && s.timing.actingPlayer !== s.match.playerOrder[0] ? 1 : 0).state;
    while (s.timing.step !== "MAIN") s = take(s, context, a => a.action.kind === "ROLL_GIG" || a.action.kind === "CHOOSE").state;
    return fund(clearField(s, context), context);
}
function put(m: TurnMutation, context: Ctx, player: PlayerId, cardId: string, zone: "HAND" | "BATTLEFIELD") {
    const deck = m.state.players[player].zones.DECK, c = m.state.objects.cards[deck[deck.length - 1]], r = context.content.cards.find(x => x.id === cardId)!;
    c.cardId = r.id; c.revision = r.revision; moveCardLocation(m, c.id, "HAND");
    if (zone === "BATTLEFIELD") { moveCardLocation(m, c.id, "BATTLEFIELD"); c.statuses = []; c.readiness = "READY"; }
    return c;
}
function appetiteArmed(seed: string) {
    const context = batchV52Context(), base = opened(context, batchV52Input(seed));
    const actor = base.timing.activePlayer, rival = base.match.playerOrder.find(p => p !== actor)!, m = new TurnMutation(base, context);
    put(m, context, actor, "appetite-for-destruction", "HAND");
    const j = put(m, context, actor, "johnny-silverhand-never-stop-fighting", "BATTLEFIELD"), d = put(m, context, rival, "sandayu-oda-hanako-s-guardian", "BATTLEFIELD");
    d.readiness = "SPENT";
    const s = playCard(unwrap(validateState(GameStateSchema.parse(m.state), context)), context, "appetite-for-destruction").state;
    return { context, s, attacker: j.id, defender: d.id, actor, rival };
}
const fight = (attackerId: CardInstanceId, defenderId: CardInstanceId, a: number, d: number, winnerId: CardInstanceId) =>
    ({ kind: "FIGHT_RESULT", attackerId, defenderId, attackerPower: a, defenderPower: d, attackerComparisonPower: a, defenderComparisonPower: d, winnerId, loserIds: [winnerId === attackerId ? defenderId : attackerId], ...(a > d === (winnerId === attackerId) ? {} : { forcedWinnerId: winnerId }) }) as never;

test("B4: Appetite for Destruction does not fire on a lower-power forced win", () => {
    const { context, s, attacker, defender } = appetiteArmed("audit-b4");
    assert.equal(s.fightOutcomeEffects?.length, 1);
    assert.equal(fireFightOutcomes(new TurnMutation(s, context), fight(attacker, defender, 4, 8, attacker)).length, 0);
});

test("B4: Appetite for Destruction still fires on a win by 3+ power", () => {
    const { context, s, attacker, defender } = appetiteArmed("audit-b4b");
    assert.equal(fireFightOutcomes(new TurnMutation(s, context), fight(attacker, defender, 11, 8, attacker)).length, 1);
});

test("B5: Les Elemens' lowest-power choice ties a negative-power Unit with a 0-power Unit", () => {
    const context = batchV15Context(), base = opened(context as unknown as Ctx, batchV15Input("audit-b5") as never);
    const actor = base.timing.activePlayer, rival = base.match.playerOrder.find(p => p !== actor)!;
    const unit = context.content.cards.find(c => c.schemaVersion === 2 && c.type === "UNIT" && supportsPlay(c, context).ok && !c.mechanics.abilities.length && !c.mechanics.modifiers.length && !c.mechanics.keywords.length)!;
    const m = new TurnMutation(base, context), ids: CardInstanceId[] = [];
    for (let i = 0; i < 2; i++) { const id = [...m.state.players[rival].zones.DECK].reverse()[i]; m.state.objects.cards[id].cardId = unit.id; m.state.objects.cards[id].revision = unit.revision; moveCardLocation(m, id, "BATTLEFIELD"); ids.push(id); }
    m.state.temporaryModifiers = [
        { kind: "POWER", sourceId: ids[0], targetId: ids[0], amount: -(unit.power! + 1), expires: { kind: "END_OF_TURN", turn: m.state.timing.turn } },
        { kind: "POWER", sourceId: ids[1], targetId: ids[1], amount: -unit.power!, expires: { kind: "END_OF_TURN", turn: m.state.timing.turn } }] as never;
    assert.deepEqual(ids.map(id => effectivePower(m.state, id, context)), [-1, 0]);
    assert.deepEqual(bottomDeckTargets(m.state, actor, { relation: "RIVAL", lowestPower: true }, context), [...ids].sort());
});

test("M1: a steal reduction of 1 cancels an effect steal even for a high-power stealer", () => {
    const { context, s, attacker, defender, actor, rival } = appetiteArmed("audit-m1");
    const fired = fireFightOutcomes(new TurnMutation(s, context), fight(attacker, defender, 12, 8, attacker));
    assert.equal(fired.length, 1);
    const m = new TurnMutation(s, context);
    const effect = { kind: "STEAL_GIG" as const, actor: "TRIGGER_SUBJECT" as const, count: 1 as const };
    m.state.resolution.current = { id: "a".repeat(64), controllerId: actor, sourceId: attacker, effect, trigger: { kind: "DELAYED_FIGHT_OUTCOME", subjectId: attacker } } as never;
    // The rival has not rolled yet: give it one rolled Gig, copying the shape of the actor's rolled roll.
    const rolled = Object.values(m.state.objects.gigs).find(g => g.controllerId === actor && g.roll.kind === "ROLLED")!, spare = Object.values(m.state.objects.gigs).find(g => g.controllerId === rival && g.location.zone === "FIXER")!;
    m.state.objects.gigs[spare.id] = { ...spare, location: { playerId: rival, zone: "GIGS" }, roll: rolled.roll } as never;
    const pg = m.state.players[rival].gigs; pg.FIXER = pg.FIXER.filter(id => id !== spare.id); pg.GIGS = [...pg.GIGS, spare.id];
    const gigs = Object.values(m.state.objects.gigs).filter(g => g.controllerId === rival && g.location.zone === "GIGS");
    assert.ok(gigs.length > 0, "the rival has a Gig to steal");
    m.state.temporaryModifiers = [{ kind: "POWER", sourceId: attacker, targetId: attacker, amount: 20, expires: { kind: "END_OF_TURN", turn: m.state.timing.turn } }] as never;
    assert.ok(effectStealTargets(m.state, context).length > 0, "control: a power 20+ subject may steal");
    m.state.stealReductions = [{ kind: "STEAL_REDUCTION", targetId: attacker, sourceId: defender, controllerId: rival, amount: 1, createdTurn: m.state.timing.turn, origin: { effectId: "b".repeat(64) } }] as never;
    assert.deepEqual(effectStealTargets(m.state, context), []);
});

test("B6: Royce: Psycho on the Edge may Go Solo for 6 and keeps his per-Gear bonus on the field", async () => {
    const { composeScenario, listLegalActions, applyAction, SCENARIO_PLAYERS } = await import("../packages/engine/src/index");
    const { reviewedUnionContext } = await import("./reviewed-union-fixture");
    const context = reviewedUnionContext(), [A] = SCENARIO_PLAYERS;
    const down = (card: string) => ({ card, face: "DOWN" as const, readiness: "READY" as const });
    const player = (p: object) => ({ field: [], legends: [], hand: [], trash: [], deck: [], gigs: [], eddies: { ready: 0, spent: 0 }, ...p });
    let s = unwrap(composeScenario({ seed: "audit-b6", activeSeat: 0, players: [
        player({ legends: [{ card: "royce-psycho-on-the-edge", face: "UP", readiness: "READY", gear: ["mantis-blades"] }, down("v-corporate-exile"), down("viktor-vektor-sit-down-and-relax")],
            deck: ["floor-it", "floor-it", "reboot-optics"], gigs: [{ die: "D6", value: 3 }], eddies: { ready: 9, spent: 0 } }),
        player({ legends: ["goro-takemura-hands-unclean", "saburo-arasaka-stubborn-patriarch", "jackie-welles-pour-one-out-for-me"].map(down), deck: ["corpo-security"], gigs: [{ die: "D10", value: 10 }] })] } as never, context)) as GameState;
    const royce = s.players[A].zones.LEGENDS[0], inLegends = effectivePower(s, royce, context);
    const goSolo = unwrap(listLegalActions(s, A, context)).find(x => x.action.kind === "GO_SOLO" && x.action.cardInstanceId === royce);
    assert.ok(goSolo, "Go Solo is offered");
    s = unwrap(applyAction(s, { actorId: A, action: goSolo.action }, context)).state;
    let paid = 0;
    while (s.resolution.choice?.kind === "PAYMENT") {
        const i = s.resolution.choice.options.findIndex(o => o.kind === "PAYMENT" && o.source.kind === "EDDIE");
        s = unwrap(applyAction(s, { actorId: A, action: unwrap(listLegalActions(s, A, context)).find(x => x.action.kind === "CHOOSE" && x.action.optionIndices[0] === i)!.action }, context)).state; paid++;
    }
    assert.equal(paid, 6);
    assert.equal(s.objects.cards[royce].zone.zone, "BATTLEFIELD");
    assert.equal(s.objects.cards[royce].attachments.length, 1);
    assert.equal(effectivePower(s, royce, context), inLegends, "the +2 per equipped Gear still applies on the field");
});

test("B6: a face-up Legend with no printed power still lists its legal actions (Royce's pin does not throw)", async () => {
    const { composeScenario, listLegalActions, SCENARIO_PLAYERS } = await import("../packages/engine/src/index");
    const { reviewedUnionContext } = await import("./reviewed-union-fixture");
    const context = reviewedUnionContext(), [A] = SCENARIO_PLAYERS;
    const down = (card: string) => ({ card, face: "DOWN" as const, readiness: "READY" as const });
    const player = (p: object) => ({ field: [], legends: [], hand: [], trash: [], deck: [], gigs: [], eddies: { ready: 0, spent: 0 }, ...p });
    const s = unwrap(composeScenario({ seed: "audit-b6-viktor", activeSeat: 0, players: [
        player({ legends: [{ card: "viktor-vektor-sit-down-and-relax", face: "UP", readiness: "READY" }, down("v-corporate-exile"), down("royce-psycho-on-the-edge")], eddies: { ready: 9, spent: 0 } }),
        player({ legends: ["goro-takemura-hands-unclean", "saburo-arasaka-stubborn-patriarch", "jackie-welles-pour-one-out-for-me"].map(down) })] } as never, context)) as GameState;
    assert.ok(listLegalActions(s, A, context).ok);
});
