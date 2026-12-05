import { test } from "node:test";
import assert from "node:assert/strict";
import { pickAction, runPlayouts, seededRandom } from "../scripts/bench-engine-playouts";

test("seededRandom is deterministic per seed and in [0, 1)", () => {
    const a = seededRandom("s"), b = seededRandom("s"), c = seededRandom("t");
    const xs = Array.from({ length: 50 }, () => a()), ys = Array.from({ length: 50 }, () => b());
    assert.deepEqual(xs, ys);
    assert.notEqual(xs[0], c());
    assert.ok(xs.every(x => x >= 0 && x < 1));
});

test("pickAction ignores list order and rejects an empty list", () => {
    const list = ["d", "a", "c", "b", "e"].map(actionId => ({ actionId }));
    const r1 = seededRandom("p"), r2 = seededRandom("p");
    for (let i = 0; i < 20; i++) assert.equal(pickAction(list, r1).actionId, pickAction([...list].reverse(), r2).actionId);
    assert.throws(() => pickAction([], seededRandom("p")));
});

test("runPlayouts is reproducible and games finish or are capped", () => {
    const strip = (s: ReturnType<typeof runPlayouts>) => s.results.map(({ seed, actions, turns, winner, reason, capped }) => ({ seed, actions, turns, winner, reason, capped }));
    const a = runPlayouts({ games: 2, seed: "bench-test", maxActions: 40 });
    const b = runPlayouts({ games: 2, seed: "bench-test", maxActions: 40 });
    assert.equal(a.results.length, 2);
    for (const r of a.results) assert.ok(r.capped || (r.winner !== null && r.reason !== null));
    assert.deepEqual(strip(a), strip(b));
});
