// Why this exists: engine speed decides whether tree search can run in-process. This measures
// listLegalActions, applyAction and whole games on the fixed Demo decks with a seeded random
// policy. It only times the engine; it decides nothing.
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { performance } from "node:perf_hooks";
import type { GameState } from "@tcg/domain";
import { createGameWithEvents, applyAction, listLegalActions } from "@tcg/engine";
import { demoStarterContext, demoStarterInput } from "../tests/demo-starter-fixture";
import { unwrap } from "../tests/turn-replay";

export interface PlayoutOptions { games: number; seed: string; maxActions: number }
export interface GameResult { seed: string; actions: number; turns: number; winner: string | null; reason: string | null; capped: boolean; listMs: number; applyMs: number; totalMs: number }
export interface PlayoutSummary { games: number; seed: string; results: GameResult[]; actionsPerSecond: number; gamesPerSecond: number; meanActions: number; meanListMs: number; meanApplyMs: number }

export function seededRandom(seed: string): () => number {
    let a = createHash("sha256").update(seed).digest().readUInt32BE(0);
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export function pickAction<T extends { actionId: string }>(actions: readonly T[], rng: () => number): T {
    if (!actions.length) throw new Error("pickAction: empty action list");
    const sorted = [...actions].sort((x, y) => (x.actionId < y.actionId ? -1 : x.actionId > y.actionId ? 1 : 0));
    return sorted[Math.floor(rng() * sorted.length)];
}

export function runPlayouts(options: PlayoutOptions): PlayoutSummary {
    const context = demoStarterContext();
    const results: GameResult[] = [];
    for (let i = 0; i < options.games; i++) {
        const gameSeed = `${options.seed}-${i}`;
        const rng = seededRandom(gameSeed);
        const start = performance.now();
        let state: GameState = unwrap(createGameWithEvents(demoStarterInput(gameSeed), context)).state;
        let actions = 0, listMs = 0, applyMs = 0, capped = false;
        while (!state.match.outcome) {
            if (actions >= options.maxActions) { capped = true; break; }
            const actorId = state.timing.actingPlayer;
            const t0 = performance.now();
            const legal = unwrap(listLegalActions(state, actorId, context));
            listMs += performance.now() - t0;
            const chosen = pickAction(legal, rng);
            const t1 = performance.now();
            state = unwrap(applyAction(state, { actorId, action: chosen.action }, context)).state;
            applyMs += performance.now() - t1;
            actions++;
        }
        const outcome = state.match.outcome;
        results.push({ seed: gameSeed, actions, turns: state.timing.turn, winner: outcome ? outcome.winnerId : null, reason: outcome ? outcome.reason : null, capped, listMs, applyMs, totalMs: performance.now() - start });
    }
    const totalMs = results.reduce((s, r) => s + r.totalMs, 0);
    const totalActions = results.reduce((s, r) => s + r.actions, 0);
    const n = results.length || 1;
    return {
        games: options.games, seed: options.seed, results,
        actionsPerSecond: totalMs ? totalActions / (totalMs / 1000) : 0,
        gamesPerSecond: totalMs ? results.length / (totalMs / 1000) : 0,
        meanActions: totalActions / n,
        meanListMs: results.reduce((s, r) => s + r.listMs, 0) / n,
        meanApplyMs: results.reduce((s, r) => s + r.applyMs, 0) / n,
    };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const { values } = parseArgs({ options: { games: { type: "string", default: "20" }, seed: { type: "string", default: "bench-v1" }, "max-actions": { type: "string", default: "1500" } } });
    const summary = runPlayouts({ games: Number(values.games), seed: values.seed as string, maxActions: Number(values["max-actions"]) });
    console.log(JSON.stringify(summary, null, 1));
}
