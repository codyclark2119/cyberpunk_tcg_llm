import { test } from "node:test";
import assert from "node:assert/strict";
import type { GameState, PlayerId } from "@tcg/domain";
import { canonicalSerialize } from "@tcg/domain";
import { createGameWithEvents, applyAction, listLegalActions, observe, hashObservation, validateState } from "@tcg/engine";
import { demoStarterContext, demoStarterInput } from "./demo-starter-fixture";
import { unwrap } from "./turn-replay";
import { pickAction, seededRandom } from "../scripts/bench-engine-playouts";
import { determinize, DeterminizeError, offerKey } from "../scripts/search-bot/determinize";

const ctx = demoStarterContext();
interface Pos { seed: string; decision: number; state: GameState }

function positions(seed: string): Pos[] {
    const rng = seededRandom(seed), out: Pos[] = [];
    let state: GameState = unwrap(createGameWithEvents(demoStarterInput(seed), ctx)).state;
    for (let d = 0; d < 100 && !state.match.outcome; d++) {
        if (d % 8 === 0) out.push({ seed, decision: d, state });
        const actorId = state.timing.actingPlayer;
        const legal = unwrap(listLegalActions(state, actorId, ctx));
        state = unwrap(applyAction(state, { actorId, action: pickAction(legal, rng).action }, ctx)).state;
    }
    return out;
}
let cache: Pos[] | null = null;
const all = () => (cache ??= [...positions("det-1"), ...positions("det-2")]);
const obsHash = (s: GameState, v: PlayerId) => hashObservation(unwrap(observe(s, v, ctx)));
const det = (p: Pos, v: PlayerId, botSeed: string, sample: number) => {
    try { return determinize(p.state, v, ctx, { botSeed, sample }); }
    catch (e) { throw new Error(`seed ${p.seed} decision ${p.decision} viewer ${v}: ${(e as Error).message}`); }
};

test("determinize keeps the viewer's observation and passes validation", () => {
    let n = 0;
    for (const p of all()) for (const v of p.state.match.playerOrder) {
        const out = det(p, v, "t", 0);
        assert.ok(validateState(out, ctx).ok);
        assert.equal(obsHash(out, v), obsHash(p.state, v));
        n++;
    }
    assert.ok(n >= 30, `only ${n} pairs`);
});

test("the output depends only on the observation and the bot seed", () => {
    all().forEach((p, i) => {
        if (i % 2) return;
        for (const v of p.state.match.playerOrder) {
            const s2 = det(p, v, "other", 7);
            for (const sample of [0, 1, 2]) {
                const a = canonicalSerialize(det(p, v, "b", sample));
                assert.equal(a, canonicalSerialize(determinize(s2, v, ctx, { botSeed: "b", sample })), `${p.seed}@${p.decision} ${v} sample ${sample}`);
                assert.equal(a, canonicalSerialize(det(p, v, "b", sample)));
            }
        }
    });
});

test("hidden cards and the seed are resampled", () => {
    let varied = false;
    for (const p of all()) for (const v of p.state.match.playerOrder) {
        assert.notEqual(det(p, v, "t", 0).rng.seed, p.state.rng.seed);
        const rival = p.state.match.playerOrder.find(x => x !== v)!;
        const lists = new Set<string>();
        for (let s = 0; s < 5; s++) {
            const o = det(p, v, "t", s);
            lists.add(o.players[rival].zones.HAND.map(id => `${o.objects.cards[id].cardId}:${o.objects.cards[id].revision}`).join(","));
        }
        if (lists.size >= 2) varied = true;
    }
    assert.ok(varied);
});

test("the acting seat keeps the same offers", () => {
    const keys = (s: GameState, v: PlayerId) => {
        const ks = unwrap(listLegalActions(s, v, ctx)).map(o => offerKey(s, o)).sort();
        assert.equal(new Set(ks).size, ks.length, "two offers share an offerKey");
        return ks;
    };
    const fails: string[] = [];
    for (const p of all()) {
        const v = p.state.timing.actingPlayer, a = keys(p.state, v), b = keys(det(p, v, "t", 0), v);
        const onlyA = a.filter(k => !b.includes(k)), onlyB = b.filter(k => !a.includes(k));
        if (onlyA.length || onlyB.length) fails.push(`${p.seed}@${p.decision} ${v}: only S ${JSON.stringify(onlyA.slice(0, 2))} only S' ${JSON.stringify(onlyB.slice(0, 2))}`);
    }
    assert.equal(fails.length, 0, `${fails.length} positions differ:\n${fails.slice(0, 3).join("\n")}`);
});

test("refuses a non-Demo state", () => {
    const p = all()[0], bad = structuredClone(p.state) as { match: { format?: string } };
    bad.match.format = undefined;
    assert.throws(() => determinize(bad as unknown as GameState, p.state.match.playerOrder[0], ctx, { botSeed: "t", sample: 0 }), DeterminizeError);
});
