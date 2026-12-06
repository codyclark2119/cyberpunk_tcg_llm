// What this is: the search bot's determiniser, step 6a of docs/search-bot-design-2026-12-05.md.
// Why: the bot may search only over states consistent with what its seat sees. Route 1: the runner
// hands the bot the true state, so this resamples every card the viewer cannot see (deck orders, the
// rival's hand, face-down cards the viewer does not remember) and replaces the random-number state,
// so the result depends only on the viewer's observation and the bot seed.
// Only the Demo format (DEMO_STARTER_V1) is supported.
import type { GameState, PlayerId } from "@tcg/domain";
import { canonicalSerialize } from "@tcg/domain";
import { observe, hashObservation, validateState, type EngineContext, type listLegalActions } from "@tcg/engine";
import { drawDeterministicInteger } from "../../packages/engine/src/rng";
import { selectOpposedD20 } from "../../packages/engine/src/first-player";
import { unwrap } from "../../tests/turn-replay";

export class DeterminizeError extends Error {}
export interface DeterminizeOptions { botSeed: string; sample: number }

type Zone = "DECK" | "HAND" | "EDDIES" | "LEGENDS" | "BATTLEFIELD" | "TRASH" | "REMOVED" | "RESOLVING_PROGRAM";
const ZONES: Zone[] = ["DECK", "HAND", "EDDIES", "LEGENDS", "BATTLEFIELD", "TRASH", "REMOVED", "RESOLVING_PROGRAM"];
interface Slot { ownerId: PlayerId; zone: Zone; index: number; id: string }
interface Content { cardId: string; revision: number }
interface DraftJson {
    objects: { cards: Record<string, Record<string, unknown>>; [k: string]: unknown };
    players: Record<string, { zones: Record<string, string[]>; [k: string]: unknown }>;
    privateKnowledge?: Array<{ cardInstanceId: string; content: { cardId: string; revision: number }; [k: string]: unknown }>;
    rng: { algorithm: string; seed: string; counter: number; [k: string]: unknown };
    [k: string]: unknown;
}
type Offer = ReturnType<typeof listLegalActions> extends infer R ? R extends { ok: true; value: Array<infer E> } ? E : never : never;

const seedCache = new Map<string, { seed: string; counter: number }>();
const byId = (a: string, b: string) => a.localeCompare(b, "en", { numeric: true });
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function strings(value: unknown, visit: (s: string) => void): void {
    if (typeof value === "string") visit(value);
    else if (Array.isArray(value)) value.forEach(v => strings(v, visit));
    else if (value && typeof value === "object") for (const v of Object.values(value)) strings(v, visit);
}

/** The bot maps the action it picks in a determinised state back to the real offer by this key (step 6b).
 * Card ids become slot names, and choice option indices become the options they pick (sorted, so the
 * key ignores id order), because id order differs between a state and its determinisation. */
export function offerKey(state: GameState, offer: Offer): string {
    const cards = state.objects.cards as Record<string, { zone: { playerId: string; zone: string } }>;
    const zones = (pid: string) => state.players[pid as PlayerId].zones as unknown as Record<string, string[]>;
    const options = (state.resolution as unknown as { choice?: { options?: unknown[] } }).choice?.options;
    const optionAt = (i: unknown): unknown => {
        if (!options || typeof i !== "number" || !Object.hasOwn(options, i)) throw new DeterminizeError(`option index ${String(i)} has no option`);
        return options[i];
    };
    const slots = (v: unknown): unknown => {
        if (typeof v === "string") {
            if (!Object.hasOwn(cards, v)) return v;
            const z = cards[v].zone, index = (zones(z.playerId)[z.zone] ?? []).indexOf(v);
            if (index < 0) throw new DeterminizeError(`card ${v} is not in its zone array`);
            return `slot:${z.playerId}:${z.zone}:${index}`;
        }
        if (Array.isArray(v)) return v.map(slots);
        if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, slots(x)]));
        return v;
    };
    const resolve = (v: unknown): unknown => {
        if (Array.isArray(v)) return v.map(resolve);
        if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => {
            if (k === "optionIndex") return [k, slots(optionAt(x))];
            if (k === "optionIndices" && Array.isArray(x)) return [k, x.map(i => slots(optionAt(i))).sort((p, q) => cmp(canonicalSerialize(p), canonicalSerialize(q)))];
            return [k, resolve(x)];
        }));
        return v;
    };
    const { actorId, action, descriptor } = offer;
    return canonicalSerialize(slots(resolve({ actorId, action, descriptor })));
}

export function determinize(state: GameState, viewerId: PlayerId, context: EngineContext, options: DeterminizeOptions): GameState {
    const { botSeed, sample } = options;
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/.test(botSeed)) throw new DeterminizeError("invalid botSeed");
    if (!Number.isSafeInteger(sample) || sample < 0) throw new DeterminizeError("invalid sample");
    if (state.match.format !== "DEMO_STARTER_V1") throw new DeterminizeError("demo format only");
    const obs = unwrap(observe(state, viewerId, context));
    const obsHash = hashObservation(obs);
    const cards = state.objects.cards as unknown as Record<string, { ownerId: string; cardId: string; revision: number; statuses: string[] }>;
    const known = new Set<string>();
    strings(obs, s => { if (Object.hasOwn(cards, s)) known.add(s); });
    const pinned = new Set<string>();
    for (const k of state.privateKnowledge ?? []) if (k.viewerId === viewerId) pinned.add(k.cardInstanceId);

    const slots: Slot[] = [];
    for (const pid of state.match.playerOrder) {
        const zones = state.players[pid].zones as unknown as Partial<Record<Zone, string[]>>;
        for (const zone of ZONES) (zones[zone] ?? []).forEach((id, index) => {
            if (known.has(id) || pinned.has(id)) return;
            if (!["DECK", "HAND", "EDDIES", "LEGENDS"].includes(zone)) throw new DeterminizeError(`hidden card in ${zone}`);
            if (cards[id].ownerId !== pid) throw new DeterminizeError("hidden card owned by another seat");
            slots.push({ ownerId: pid, zone, index, id });
        });
    }
    const hiddenIds = new Set(slots.map(s => s.id));

    let rng = { ...state.rng, seed: `${botSeed}:det:${sample}`, counter: 0 };
    const pick = (n: number): number => {
        if (n === 1) return 0;
        const d = drawDeterministicInteger(rng, n);
        rng = d.rng;
        return d.rawValue - 1;
    };
    const contentOf = (c: Content) => context.content.cards.find(r => r.id === c.cardId && Number(r.revision) === c.revision);

    const newId = new Map<string, string>();
    const newContent = new Map<string, Content>();
    for (const pid of state.match.playerOrder) {
        const mine = slots.filter(s => s.ownerId === pid);
        const ids = mine.map(s => s.id).sort(byId);
        const pool: Content[] = mine.map(s => ({ cardId: cards[s.id].cardId, revision: cards[s.id].revision }))
            .sort((a, b) => cmp(a.cardId, b.cardId) || a.revision - b.revision);
        const bySlot = (zone: Zone) => mine.filter(s => s.zone === zone).sort((a, b) => a.index - b.index);
        for (const zone of ["LEGENDS", "EDDIES", "DECK", "HAND"] as Zone[]) for (const slot of bySlot(zone)) {
            const eligible = pool.filter(c => {
                const r = contentOf(c);
                if (!r) return false;
                if (zone === "LEGENDS") return r.type === "LEGEND";
                if (zone === "EDDIES") return r.type !== "LEGEND" && (r.sellProfile.allowed || cards[slot.id].statuses.includes("EFFECT_SOLD"));
                return r.type !== "LEGEND";
            });
            if (!eligible.length) throw new DeterminizeError(`no eligible card for ${zone}`);
            const chosen = eligible[pick(eligible.length)];
            pool.splice(pool.indexOf(chosen), 1);
            newContent.set(slot.id, chosen);
        }
        let i = 0;
        for (const zone of ["DECK", "HAND", "EDDIES", "LEGENDS"] as Zone[]) for (const slot of bySlot(zone)) newId.set(slot.id, ids[i++]);
    }

    // Ids follow deck-list order and so would reveal content, which is why hidden ids are reassigned
    // canonically and every reference follows its slot. The CALL cost (effectiveCallCost) does not
    // depend on which Legend is called, and validateState re-checks the rest.
    const rename = new Map<string, string>(slots.map(s => [s.id, newId.get(s.id)!]));
    const draft = structuredClone(state) as unknown as DraftJson;
    const order = Object.keys(draft.objects.cards);
    const renameIn = (value: unknown, path: string[]): unknown => {
        if (typeof value === "string") return rename.has(value) ? rename.get(value) : value;
        if (Array.isArray(value)) return value.map((v, i) => renameIn(v, [...path, String(i)]));
        if (value && typeof value === "object") {
            const out: Record<string, unknown> = {};
            for (const [k, v] of Object.entries(value)) {
                if (hiddenIds.has(k)) throw new DeterminizeError(`hidden card ${k} used as a key at ${path.join(".")}`);
                out[k] = renameIn(v, [...path, k]);
            }
            return out;
        }
        return value;
    };
    for (const [k, v] of Object.entries(draft)) {
        if (k === "rng" || k === "players") continue;
        if (k === "objects") {
            const o = v as DraftJson["objects"];
            for (const [ok, ov] of Object.entries(o)) {
                if (ok === "cards") for (const id of order) o.cards[id] = renameIn(o.cards[id], ["objects", "cards", id]) as Record<string, unknown>;
                else o[ok] = renameIn(ov, ["objects", ok]);
            }
            continue;
        }
        draft[k] = renameIn(v, [k]);
    }
    for (const [pid, p] of Object.entries(draft.players))
        for (const [k, v] of Object.entries(p)) if (k !== "zones") p[k] = renameIn(v, ["players", pid, k]);
    // The engine orders payment options by source.cardInstanceId and validateState checks that order,
    // so the renamed ids need the options re-sorted.
    const choice = (draft.resolution as { choice?: { kind?: string; options?: Array<{ source: { cardInstanceId: string } }> } } | undefined)?.choice;
    if (choice?.kind === "PAYMENT" && choice.options) choice.options.sort((a, b) => (a.source.cardInstanceId < b.source.cardInstanceId ? -1 : 1));
    const rekeyed: Record<string, Record<string, unknown>> = {};
    for (const id of order) rekeyed[id] = {};
    for (const id of order) {
        const nid = rename.get(id) ?? id, body = draft.objects.cards[id];
        const c = newContent.get(id);
        rekeyed[nid] = c ? { ...body, id: nid, cardId: c.cardId, revision: c.revision } : body;
    }
    draft.objects.cards = rekeyed;
    for (const s of slots) draft.players[s.ownerId].zones[s.zone][s.index] = newId.get(s.id)!;
    const contentByNewId = new Map(slots.map(s => [newId.get(s.id)!, newContent.get(s.id)!]));
    for (const k of draft.privateKnowledge ?? []) {
        const c = contentByNewId.get(k.cardInstanceId);
        if (c) k.content = { cardId: c.cardId, revision: c.revision };
    }

    const rolls = canonicalSerialize(state.firstPlayerRolls);
    const memoKey = `${state.rng.algorithm}|${botSeed}|${rolls}`;
    let found = seedCache.get(memoKey);
    if (!found) {
        for (let k = 0; k <= 5_000_000 && !found; k++) {
            const seed = `${botSeed}:rng:${k}`;
            const e = selectOpposedD20({ ...state.rng, seed, counter: 0 });
            if (canonicalSerialize(e.rounds) === rolls) found = { seed, counter: e.rng.counter };
        }
        if (!found) throw new DeterminizeError("no seed reproduces the first-player rolls");
        seedCache.set(memoKey, found);
    }
    const counter = state.setup?.stage === "FIRST_PLAYER" ? found.counter : found.counter + 1 + pick(1000000);
    draft.rng = { ...state.rng, seed: found.seed, counter };

    const valid = validateState(draft, context);
    if (!valid.ok) throw new DeterminizeError(`${valid.errors[0].code}: ${valid.errors[0].message}`);
    if (hashObservation(unwrap(observe(valid.value, viewerId, context))) !== obsHash) throw new DeterminizeError("observation changed");
    return valid.value;
}
