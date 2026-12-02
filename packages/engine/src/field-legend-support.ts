import { hasFightWinMetadata } from "./fight-win-support";
import { hasCallTrashProgram, supportsCallTrashProgram } from "./call-trash-program-support";
import { turnSliceAllows, canonicalSerialize, failure, success, type CardRevisionSnapshot, type DeepReadonly, type GameState } from "@tcg/domain";
import type { EngineContext } from "./state";
import { hasModalChoice } from "./modal-program-support";
import { hasSellTopEffect } from "./program-sell-support";
import { hasRivalRevealEffect } from "./rival-reveal";
import { hasHandResetEffect } from "./hand-reset";
import { hasUnitGrantEffect } from "./ready-attack-grant";
import { hasFightStealEffect } from "./fight-steal-support";
import { hasFreePlayEffect } from "./free-play-support";
import { hasQuickActivation } from "./quick-activation-support";
import { supportsTargetedDefeatCard } from "./targeted-defeat-support";
import { hasLegendStealTrigger, supportsLegendStealTrigger } from "./legend-steal-support";
import { hasLegendRevealEffect, supportsLegendReveal } from "./legend-reveal-support";
import { hasLegendDefeatReplacement, supportsDefeatReplacementLegend } from "./defeat-replacement-support";
export function fieldLegendsEnabled(context: EngineContext) { return turnSliceAllows(context.content.ruleset.gameplay?.turnSlice, "fieldLegends"); }
/** Complete reviewed variants share one lifecycle. A keyword alone never admits additional Legend text.
 * Shape matching is admission metadata; movement/payment/combat do not branch on a card identity. */
const reviewedShapes = [
    { colors: ["BLUE"], ram: { BLUE: 2 }, tags: ["Corpo", "Merc"], power: 8, keywords: ["GO_SOLO"] },
    { colors: ["GREEN"], ram: { GREEN: 2 }, tags: ["Arasaka", "Corpo"], power: 7, keywords: ["GO_SOLO", "BLOCKER"] }
];
const ROYCE_SHAPE = canonicalSerialize({ colors: ["RED"], ram: { RED: 2 }, tags: ["Maelstrom", "Ganger"], cost: { kind: "EDDIES", amount: 6 }, power: 6, sell: true,
    mechanics: { keywords: ["GO_SOLO"], abilities: [], modifiers: [{ kind: "POWER_PER_EQUIPPED_GEAR_DURING_OWN_TURN", amount: 2 }] } });
export function supportsFieldLegend(card: DeepReadonly<CardRevisionSnapshot> | undefined, context: EngineContext) {
    const m = card?.mechanics, policy = context.content.ruleset.gameplay?.turnSlice;
    if (hasCallTrashProgram(card)) return supportsCallTrashProgram(card, context); // Batch V73: its {Go Solo} shares the field-Legend lifecycle.
    if (hasLegendDefeatReplacement(card)) return supportsDefeatReplacementLegend(card, context); // Batch V100: likewise.
    if (hasModalChoice(card)) return failure("UNSUPPORTED_MODAL_CHOICE", "A modal ability is admitted only by its exact Program pin"); // Batch V44.
    if (hasRivalRevealEffect(card)) return failure("UNSUPPORTED_RIVAL_REVEAL", "A Rival-choice reveal is admitted only by its exact Program pin"); // Batch V77.
    if (hasHandResetEffect(card)) return failure("UNSUPPORTED_HAND_RESET", "A hand reset is admitted only by its exact Program pin"); // Batch V78.
    if (hasUnitGrantEffect(card)) return failure("UNSUPPORTED_UNIT_GRANT", "A friendly-Unit grant is admitted only by its exact Program pin"); // Batch V79.
    if (hasSellTopEffect(card)) return failure("UNSUPPORTED_EFFECT_SELL", "An effect sell is admitted only by its exact Program pin"); // Batch V45.
    if (hasFightStealEffect(card)) return failure("UNSUPPORTED_FIGHT_STEAL", "A next-fight steal is admitted only by its exact Program pin"); // Batch V47.
    if (hasFreePlayEffect(card)) return failure("UNSUPPORTED_FREE_PLAY", "A free Unit play is admitted only by its exact pin"); // Batch V48.
    if (hasQuickActivation(card)) return failure("UNSUPPORTED_QUICK_ACTIVATION", "A Quick activation is admitted only by its exact Unit pin"); // Batch V49.
    if (hasFightWinMetadata(card)) return failure("UNSUPPORTED_FIGHT_WIN", "A fight-win override is admitted only by its exact Unit pin"); // Batch V52.
    // Batch V18: a Go Solo Legend with a {Play} ability is admitted only through its exact targeted-defeat pin.
    if (card?.type === "LEGEND" && card.execution?.scope === "TARGETED_DEFEAT_V1") {
        if (!fieldLegendsEnabled(context) || !turnSliceAllows(policy, "gear") || !turnSliceAllows(policy, "combat") || !turnSliceAllows(policy, "react") || canonicalSerialize(card.mechanics.keywords) !== canonicalSerialize(["GO_SOLO"]))
            return failure("UNSUPPORTED_FIELD_LEGEND", "Reviewed Go Solo Legend with a Play defeat requires the field-Legend policy");
        return supportsTargetedDefeatCard(card, context);
    }
    // Batch V40: a Go Solo Legend with a friendly-Legend steal trigger is admitted only through its exact pin.
    if (card?.type === "LEGEND" && card.execution?.scope === "COMBAT_TRIGGERS_V1" && hasLegendStealTrigger(card)) return supportsLegendStealTrigger(card, context);
    // Batch V41: likewise the Go Solo Legend with an {Attack} reveal for power.
    if (card?.type === "LEGEND" && card.execution?.scope === "COMBAT_TRIGGERS_V1" && hasLegendRevealEffect(card)) return supportsLegendReveal(card, context);
    // Audit fix (2026-11-26): Royce: Psycho on the Edge, a Demo-admitted Go Solo Legend whose printed {Go Solo} was never offered. His
    // complete shape is pinned literally; his "+2 power per equipped Gear during your turn" keeps applying on the field (characteristics.ts).
    if (card?.type === "LEGEND" && card.execution?.scope === "NONCOMBAT_SLICE_V1" && card.execution.status === "SUPPORTED" && canonicalSerialize({ colors: card.colors, ram: card.ram, tags: card.tags, cost: card.printedCost, power: card.power ?? null, sell: card.sellProfile.allowed, mechanics: card.mechanics }) === ROYCE_SHAPE) {
        if (!fieldLegendsEnabled(context) || !turnSliceAllows(policy, "cardPlay") || !turnSliceAllows(policy, "gear") || !turnSliceAllows(policy, "combat") || !turnSliceAllows(policy, "react") || !turnSliceAllows(policy, "combatResolution") || !card.provenance.reviewed)
            return failure("UNSUPPORTED_FIELD_LEGEND", "The pinned per-Gear Go Solo Legend requires the field-Legend policy");
        return success(null);
    }
    if (!fieldLegendsEnabled(context) || !turnSliceAllows(policy, "cardPlay") || !turnSliceAllows(policy, "gear") || !turnSliceAllows(policy, "combat") || !turnSliceAllows(policy, "react") || !turnSliceAllows(policy, "combatResolution") || !card?.provenance.reviewed || card.execution?.scope !== "FIELD_LEGENDS_V1" || card.execution.status !== "SUPPORTED" || card.type !== "LEGEND" || card.printedCost.kind !== "EDDIES" || card.printedCost.amount !== 5 || card.power === undefined || !card.sellProfile.allowed || card.keywords.length || !m || m.equip || m.abilities.length || m.modifiers.length || m.restrictions?.length || !reviewedShapes.some(shape => canonicalSerialize(shape) === canonicalSerialize({ colors: card.colors, ram: card.ram, tags: card.tags, power: card.power, keywords: m.keywords })))
        return failure("UNSUPPORTED_FIELD_LEGEND", "Complete reviewed cost5 Go Solo Legend variant (Blue RAM2 Corpo/Merc power8, or Green RAM2 Arasaka/Corpo power7 with printed Blocker) and explicit field-Legend policy required");
    return success(null);
}
export function validateFieldLegendMetadata(state: GameState, context: EngineContext) {
    for (const c of Object.values(state.objects.cards)) {
        const r = context.content.cards.find(r => r.id === c.cardId && r.revision === c.revision);
        if (r?.execution?.scope === "FIELD_LEGENDS_V1" || r?.type === "LEGEND" && c.zone.zone === "BATTLEFIELD" && context.content.ruleset.gameplay?.turnSlice) {
            const valid = supportsFieldLegend(r, context); if (!valid.ok) return valid;
            if (c.zone.zone === "BATTLEFIELD" && (c.face !== "UP" || c.zone.playerId !== c.controllerId || c.ownerId !== c.controllerId || new Set(c.statuses).size !== c.statuses.length)) return failure("INVALID_FIELD_LEGEND", "Reviewed field Legends are public, retain owner/controller and occur in that controller's field");
        }
    }
    return success(null);
}
