import { chooseFreeProgram, freeProgramTargets } from "./queued-program-play";
import { beginPaidPower, continuePaidPower } from "./paid-attack-power";
import { spentSubjects, takeQueuedSpends } from "./spend-triggers";
import { gigChangeSubjects, noteRivalGigChange, takeQueuedGigChanges } from "./gig-change-triggers";
import { readyEquippedFriendly } from "./gear-move";
import { friendlyFaceUpLegends, friendlyFieldUnits } from "./fight-power-grant";
import { processDeparture } from "./card-movement";
import { isPlayedInBatch } from "./effect-play";
import { applyMustAttack, mustAttackTargets } from "./must-attack";
import { REVEAL_TYPES } from "./type-reveal-support";
import { beginTargetedDefeat } from "./targeted-defeat";
import { effectStealTargets, resolveEffectSteal } from "./fight-steal";
import { resolveSpendTarget } from "./targeted-spend";
import { listSpendUnitTargets } from "./targeted-spend-queries";
import { isUnitSpendSubject, spendUnitForEffect } from "./unit-spend";
import { friendlyUnitReadyTargets, readyCardForEffect, readyLegendTargets, stolenGigReadyTargets, taggedLegendReadyTargets } from "./ready-unit";
import type { PendingEffect, DefeatInstruction, GigInstanceId } from "@tcg/domain";
import { registerEndTurnEffect } from "./delayed-effects";
import { delayedSubjectTypes } from "./delayed-effects";
import { supportsDelayedAttackGear } from "./delayed-effect-support";
import { finishEndTurn } from "./end-turn";
import { readyableEddieSlots, readyEddie } from "./eddie-ready";
import { discardCard, discardedCostMatchesFriendlyGig, getDiscardableCards } from "./discard";
import { friendlyValuePairCount, testCondition } from "./conditions";
import { supportsOrderedTriggerSource } from "./ordered-effects-support";
import { grantLegendKnowledge, privateLookTargets } from "./private-knowledge";
import { friendlyPowerTargets } from "./friendly-play-power-queries";
import { supportsFriendlyPlayPowerUnit } from "./friendly-play-power-support";
import { applyTemporaryPower } from "./temporary-power";
import { PendingEffectSchema, TriggerBindingSchema, TriggerOriginSchema, failure, success, type CardInstanceId, type Result, type TriggerBinding, type TriggerOrigin } from "@tcg/domain";
import type { TurnMutation } from "./turn";
import { cardRevision } from "./characteristics";
import { finishAction } from "./action-return";
import { beginTriggerFreeCall, chooseFreeCall, chooseLookThenCall, takeQueuedCalls } from "./free-call-effect";
import { finishAttackEffects } from "./combat";
import { applyProgramPlayPower } from "./braindance-legend";
import { finishCombat, completeFightResult } from "./combat-resolution";
import { HandlerRegistry, finishSearch } from "./effects";
import { isSearchEffect, searchMaxTake, searchTargets } from "./search-state";
import { applyKeywordGrant, applyStealRestriction, beginTrashProgram, chooseTrashedProgram, keywordGrantTargets } from "./play-pin-effects";
import { changeGigValue, gigAdjustmentDelta } from "./gig-value";
import { applyReadyLock } from "./ready-lock";
import { swapGigs } from "./gig-transfer";
import { triggersEnabled } from "./trigger-support";
import { discardingPlayer, discoverTriggers, pendingTrigger, stolenGigParity, swapSidesAvailable, trashCardTargets, trashUnitTargets, triggerChoice, triggerGigTargets } from "./trigger-queries";
import { moveCardLocation } from "./card-movement";
import { discardProgram, handPrograms, programBottomDeckTargets } from "./program-discard";
import { bottomDeck } from "./bottom-deck";
import { answerStealPrevention, nextPreventableGig, offerStealPrevention } from "./steal-prevention";
import { bottomDeckSubject, freeGearHosts, freeGearTargets, freePlayTargets, recordQualifyingPlay, resolveFreeGearPlay, resolveFreePlay } from "./free-play";

export function recordPlayedCard(m: TurnMutation, sourceId: CardInstanceId) {
    recordQualifyingPlay(m, sourceId);
    return beginTriggers(m, { kind: "PLAY", subjectId: sourceId });
}
function resume(m: TurnMutation, origin: TriggerOrigin): Result<null> {
    const suspended = m.state.resolution.suspendedBatch;
    m.state.resolution = { stage: "STATE_BASED_CHECKS", current: null, pending: [], discovered: [], choice: null, ...(suspended ? { suspendedBatch: suspended } : {}) };
    // Engine card audit T1: a batch begun inside a suspended {Call} returns to that {Call}'s batch.
    if (suspended) return resumeAfterCall(m);
    m.state.timing.actingPlayer = m.state.timing.activePlayer;
    const combat = m.state.timing.combat;
    if (origin.kind === "END_TURN") return finishEndTurn(m);
    if (origin.kind === "PLAY") { // Batch V92: a hand Gear a {Quick} Legend ability played in the React Step returns to it.
        if ("target" in combat && combat.target) { m.state.timing.combat = { ...combat, stage: "RIVAL_REACT" }; return finishAttackEffects(m); }
        return finishAction(m);
    }
    if (origin.kind === "ATTACK" && "target" in combat && combat.target) { m.state.timing.combat = { ...combat, stage: "ATTACK_EFFECTS" }; return finishAttackEffects(m); }
    // Batch V17 (9.11): Blocker-used effects resolve, then the defending player's React Step reopens.
    if (origin.kind === "BLOCK" && "target" in combat && combat.target) { m.state.timing.combat = { ...combat, stage: "RIVAL_REACT" }; return finishAttackEffects(m); }
    if (origin.kind === "FIGHT") return completeFightResult(m, origin.result);
    if (origin.kind === "DEFEAT") { // Batch V98: an effect DEFEAT batch inside an attack (a React Step activation) returns to that React Step.
        if (origin.effectSource && "target" in combat && combat.target) { m.state.timing.combat = { ...combat, stage: "RIVAL_REACT" }; return finishAttackEffects(m); }
        return origin.effectSource ? finishAction(m) : finishCombat(m);
    }
    // Batch V24 (9.20.2): after the steal triggers resolve, the Steal Step and the attack end.
    if (origin.kind === "STEAL") return finishCombat(m);
    // Batch V69: a SPEND batch returns where its action would have: to an open React Step, or to the Main Phase.
    if (origin.kind === "SPEND" || origin.kind === "GIG_CHANGE" || origin.kind === "CALL") { // Batch V88: a GIG_CHANGE batch returns as a SPEND batch does (engine card audit T1: so does a CALL batch).
        if ("target" in combat && combat.target) { m.state.timing.combat = { ...combat, stage: "RIVAL_REACT" }; return finishAttackEffects(m); }
        return finishAction(m);
    }
    return failure("INVALID_TRIGGER_RETURN", "Trigger batch must return to its original reviewed stage");
}
export type PreparedTriggerBatch = { origin: TriggerOrigin; ordinal: number; bindings: TriggerBinding[]; pending: PendingEffect[]; effectSpends?: CardInstanceId[]; effectGigChanges?: CardInstanceId[]; programPlay?: CardInstanceId;
    effectPlays?: { subjectId: CardInstanceId; qualifyingOrdinal?: number }[]; freePlaySource?: CardInstanceId; effectCalls?: CardInstanceId[] }; // Batch V96: a trash-Unit Program's two plays.
/** Creation of pending work is separate from resolution, so a Program can finish before it starts. */
export function prepareTriggerBatch(m: TurnMutation, origin: TriggerOrigin, captured?: readonly TriggerBinding[]): PreparedTriggerBatch | null {
    // Batch V69: "when spent" bindings waiting from a spend earlier in this action join this batch, after its own.
    const queued = takeQueuedSpends(m), gigChanges = takeQueuedGigChanges(m), calls = takeQueuedCalls(m); // Batch V88: and Rival-change bindings, after those (engine card audit T1: then free-Called {Call} bindings).
    const bindings = [...(captured ?? discoverTriggers(m.state, origin, m.context))].sort((a, b) => a.sourceId < b.sourceId ? -1 : a.sourceId > b.sourceId ? 1 : a.abilityId < b.abilityId ? -1 : a.abilityId > b.abilityId ? 1 : (a.gigInstanceId ?? "") < (b.gigInstanceId ?? "") ? -1 : 1);
    bindings.push(...queued, ...gigChanges, ...calls);
    if (!bindings.length) return null;
    const ordinal = ++m.state.turnHistory!.triggeredBatches, sequence = m.state.match.eventSequence;
    const pending = bindings.map(b => PendingEffectSchema.parse(pendingTrigger(m.state, b, ordinal, sequence, m.context)));
    return { origin, ordinal, bindings, pending, ...(queued.length ? { effectSpends: spentSubjects(queued) } : {}), ...(gigChanges.length ? { effectGigChanges: gigChangeSubjects(gigChanges) } : {}), ...(calls.length ? { effectCalls: calls.map(b => b.subjectId) } : {}) };
}
export function activateTriggerBatch(m: TurnMutation, batch: PreparedTriggerBatch, alreadyAnnounced = false): Result<null> {
    const { origin, ordinal, bindings, pending, effectSpends, effectGigChanges, programPlay, effectPlays, freePlaySource, effectCalls } = batch, suspended = m.state.resolution.suspendedBatch;
    m.state.resolution = { ...(suspended ? { suspendedBatch: suspended } : {}), stage: "DISCOVER_TRIGGERS", current: null, pending: pending.map(e => PendingEffectSchema.parse(e)), discovered: [], choice: null, triggerContinuation: { origin: TriggerOriginSchema.parse(origin), ordinal, bindings: bindings.map(b => TriggerBindingSchema.parse(b)), resolvedIds: [], phase: "SELECT", ...(effectSpends ? { effectSpends } : {}), ...(effectGigChanges ? { effectGigChanges } : {}), ...(programPlay ? { programPlay } : {}), ...(effectPlays ? { effectPlays } : {}), ...(freePlaySource ? { freePlaySource } : {}), ...(effectCalls ? { effectCalls } : {}) } };
    const combat = m.state.timing.combat;
    if (origin.kind !== "END_TURN" && "target" in combat && combat.target) m.state.timing.combat = { ...combat, stage: "TRIGGER_RESOLUTION" }; // Batch V92: a PLAY batch too.
    if (!alreadyAnnounced) for (const e of pending) m.emit({ kind: "EFFECT_PENDING", effectId: e.id, sourceId: e.sourceId! });
    return advanceTriggers(m);
}
/** Batch V76: a played BRAINDANCE Program's "When you play" bindings join the DEFEAT batch its own effect prepared, so they wait
 * together and resolve in one ordered batch (they were pending since the Program was played). */
export function joinProgramPlayBindings(m: TurnMutation, batch: PreparedTriggerBatch, programId: CardInstanceId, bindings: readonly TriggerBinding[]) {
    const sequence = m.state.match.eventSequence;
    for (const b of bindings) {
        const e = PendingEffectSchema.parse(pendingTrigger(m.state, b, batch.ordinal, sequence, m.context));
        batch.bindings.push(TriggerBindingSchema.parse(b)); batch.pending.push(e);
        m.emit({ kind: "EFFECT_PENDING", effectId: e.id, sourceId: e.sourceId! });
    }
    batch.programPlay = programId;
}
export function beginTriggers(m: TurnMutation, origin: TriggerOrigin, captured?: readonly TriggerBinding[]): Result<null> {
    if (!triggersEnabled(m.context)) return failure("UNSUPPORTED_TRIGGERS", "Trigger policy required");
    if (m.state.resolution.triggerContinuation) return failure("UNSUPPORTED_NESTED_TRIGGERS", "Begin a batch only after the current batch; targeted defeat appends pending work without a stack");
    const batch = prepareTriggerBatch(m, origin, captured);
    return batch ? activateTriggerBatch(m, batch) : resume(m, origin);
}
/** 10.14: append newly pending DEFEATED bindings to this batch; finish its current ability first. */
export function appendDefeatedTriggers(m: TurnMutation, defeats: readonly DefeatInstruction[], captured: readonly TriggerBinding[]) {
    const c = m.state.resolution.triggerContinuation!;
    c.effectDefeats = [...(c.effectDefeats ?? []), ...defeats];
    appendTriggerBindings(m, captured);
}
/** 10.14: newly pending bindings join the running batch, after its current ability. */
export function appendTriggerBindings(m: TurnMutation, captured: readonly TriggerBinding[]) {
    const c = m.state.resolution.triggerContinuation!, sequence = m.state.match.eventSequence;
    for (const b of captured) {
        c.bindings.push(TriggerBindingSchema.parse(b));
        const e = PendingEffectSchema.parse(pendingTrigger(m.state, b, c.ordinal, sequence, m.context));
        m.state.resolution.pending.push(e); m.emit({ kind: "EFFECT_PENDING", effectId: e.id, sourceId: e.sourceId! });
    }
}
/** Engine card audit T1 (10.12, 11.22.2): a free-Called Legend's {Call}, chosen from the pending effects, resolves through the same Legend
 * activation a paid Call uses. The batch is set aside (phase CALL) meanwhile and resumes when the ability has resolved. */
function suspendForCall(m: TurnMutation): Result<null> {
    const r = m.state.resolution, c = r.triggerContinuation!, current = r.current!;
    c.phase = "CALL";
    m.state.resolution = { stage: "RESOLVE_EFFECT", current: null, pending: [], discovered: [], choice: null, suspendedBatch: { continuation: c, current, pending: r.pending } };
    m.state.timing.actingPlayer = current.controllerId;
    return m.startCallAbility(current.controllerId, current.sourceId!);
}
/** The {Call} has resolved: its batch resumes, with any "when spent" or Rival-change bindings the ability caused joining it (10.14). */
export function resumeAfterCall(m: TurnMutation): Result<null> {
    const s = m.state.resolution.suspendedBatch!;
    m.state.resolution = { stage: "RESOLVE_EFFECT", current: s.current, pending: s.pending, discovered: [], choice: null, triggerContinuation: s.continuation };
    const c = m.state.resolution.triggerContinuation!, spends = takeQueuedSpends(m), changes = takeQueuedGigChanges(m), calls = takeQueuedCalls(m);
    if (spends.length) c.effectSpends = [...new Set([...(c.effectSpends ?? []), ...spentSubjects(spends)])];
    if (changes.length) c.effectGigChanges = [...new Set([...(c.effectGigChanges ?? []), ...gigChangeSubjects(changes)])];
    if (calls.length) c.effectCalls = [...(c.effectCalls ?? []), ...calls.map(b => b.subjectId)];
    appendTriggerBindings(m, [...spends, ...changes, ...calls]);
    m.state.timing.actingPlayer = s.current.controllerId;
    return completed(m);
}
function offer(m: TurnMutation): Result<null> {
    const choice = triggerChoice(m.state, m.context), c = m.state.resolution.triggerContinuation!;
    if (choice.options.length === 1) { m.state.resolution.choice = choice; return continueTrigger(m, 0, true); }
    m.state.resolution.choice = choice; m.state.resolution.stage = "CHOICE"; m.state.timing.actingPlayer = choice.actorId;
    const step = c.phase === "PAYMENT" ? "PAYMENT_SELECTION" : c.phase === "READY" ? "EDDIE_READY_SELECTION" : c.phase === "DISCARD" ? "DISCARD_SELECTION" : c.phase === "SELECT" ? "TRIGGER_ORDER_SELECTION" : c.phase === "OPTIONAL" ? "OPTIONAL_TRIGGER_SELECTION" : c.phase === "TARGET" ? "TARGET_SELECTION" : "AMOUNT_SELECTION";
    m.state.timing.step = step; m.state.timing.window = step;
    m.emit({ kind: "PHASE_CHANGED", step });
    return success(null);
}
/** Batch V47: a steal that ends the game keeps the resolved fact, as a swap does. */
function finishEffectSteal(m: TurnMutation, gigId: GigInstanceId, answered = false): Result<null> {
    // Batch V99: before the Gig moves, its controller may discard to prevent the steal.
    const current = m.state.resolution.current!, c = m.state.resolution.triggerContinuation!;
    if (!answered && effectStealTargets(m.state, m.context).includes(gigId) && nextPreventableGig(m.state, current.trigger!.subjectId, [gigId], [], m.context)) {
        m.emit({ kind: "GIG_TARGET_SELECTED", effectId: current.id, gigInstanceId: gigId });
        c.phase = "TARGET"; c.stealPrevention = { gigInstanceId: gigId };
        return offerStealPrevention(m, gigId, current.trigger!.subjectId, "TARGET_SELECTION");
    }
    const effectId = m.state.resolution.current!.id, stolen = resolveEffectSteal(m, gigId, answered);
    if (!stolen.ok) return stolen;
    if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId }); return success(null); }
    return completed(m);
}
export function completed(m: TurnMutation): Result<null> {
    const current = m.state.resolution.current!, c = m.state.resolution.triggerContinuation!;
    if (!current.primitiveIndex && current.trigger?.kind === "WHEN_ATTACKING" && supportsDelayedAttackGear(cardRevision(m.state, current.sourceId!, m.context), m.context).ok) {
        const binding = c.bindings.find(b => b.sourceId === current.sourceId && b.abilityId === current.trigger?.abilityId)!;
        m.state.resolution.current = PendingEffectSchema.parse(pendingTrigger(m.state, binding, c.ordinal, current.causedBySequence, m.context, 1));
        return advanceTriggers(m);
    }
    m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id });
    if (m.state.match.outcome) return success(null);
    c.resolvedIds.push(current.id); c.phase = "SELECT"; delete c.targetGigId; delete c.lookedLegendId; delete c.conditionMet; delete c.selectedEddieSlots; delete c.paymentSelected; delete c.paid;
    m.state.resolution.current = null; m.state.resolution.choice = null;
    return advanceTriggers(m);
}
/** Selection is sequential UI, but readiness changes only after the complete unordered set is chosen. */
function advanceReady(m: TurnMutation): Result<null> {
    const current = m.state.resolution.current!, c = m.state.resolution.triggerContinuation!, selected = c.selectedEddieSlots ?? [];
    if (current.effect.kind !== "READY_EDDIES") return failure("INVALID_READY_EFFECT", "Ready instruction required");
    const eligible = readyableEddieSlots(m.state, current.controllerId).filter(slot => !selected.includes(slot));
    if (selected.length >= current.effect.count || selected.length + eligible.length <= current.effect.count) {
        const slots = [...selected, ...(selected.length < current.effect.count ? eligible : [])].sort((a, b) => a - b);
        for (const slot of slots) { const result = readyEddie(m, current.controllerId, slot); if (!result.ok) return result; }
        return completed(m);
    }
    c.phase = "READY"; return offer(m);
}
export function advanceTriggers(m: TurnMutation): Result<null> {
    const r = m.state.resolution, c = r.triggerContinuation!;
    if (!r.current) {
        if (!r.pending.length) return resume(m, c.origin);
        c.phase = "SELECT"; return offer(m);
    }
    m.state.timing.actingPlayer = r.current.controllerId;
    r.stage = "RESOLVE_EFFECT"; r.choice = null;
    if (r.current.trigger?.kind === "WHEN_CALLED") return suspendForCall(m);
    const e = r.current.effect;
    if (e.kind === "POWER_UNTIL_END_OF_TURN" && e.target.kind === "FRIENDLY_UNIT") {
        if (e.amount !== 2 || !r.current.sourceId || r.current.trigger?.kind !== "WHEN_PLAYED"
            || !isPlayedInBatch(c, r.current.trigger?.subjectId) || !supportsFriendlyPlayPowerUnit(cardRevision(m.state, r.current.sourceId, m.context), m.context).ok)
            return failure("INVALID_POWER_SOURCE", "Friendly power requires its reviewed PLAY trigger");
        if (!friendlyPowerTargets(m.state, r.current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "PROGRAM_PLAY_FRIENDLY_POWER_THIS_TURN") { // Batch V76: a lone friendly Unit is forced; none does nothing.
        if (!friendlyFieldUnits(m.state, r.current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "DEFEAT_UNIT") { c.phase = "TARGET"; return beginTargetedDefeat(m); }
    if (e.kind === "MAY_PAY_FOR_POWER_EQUAL_TO_FRIENDLY_MAX_GIG") return beginPaidPower(m, offer, completed); // Batch V91.
    // Batch V8: "Spend this Unit", then the ordered rival-Unit spend.
    if (e.kind === "SPEND_SOURCE") {
        const current = r.current;
        if (isUnitSpendSubject(m.state, current.sourceId!, m.context)) { const spent = spendUnitForEffect(m, current.sourceId!, current.sourceId!, current.id); if (!spent.ok) return spent; }
        return nextPrimitiveOrCompleted(m);
    }
    if (e.kind === "SPEND_UNIT") {
        if (!listSpendUnitTargets(m.state, r.current.controllerId, e.target, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V8: own-turn-end ready; the printed "if" is rechecked at resolution.
    // Batch V30: "Spend a rival Unit for each friendly value-pair of Gigs": the pairs are counted once, here (6.6.1), then each
    // spend is its own pick; a single rival Unit is forced. Readiness is not a selector filter.
    if (e.kind === "SPEND_UNITS_PER_VALUE_PAIR") {
        const pairs = friendlyValuePairCount(m.state, r.current.controllerId);
        if (!pairs || !listSpendUnitTargets(m.state, r.current.controllerId, e.target, m.context).length) return completed(m);
        c.spendsRemaining = pairs; c.phase = "TARGET"; return offer(m);
    }
    // Batch V29: "If you control a value-pair of Gigs, ready up to 2 MERC Legends": the condition is checked here (10.16.1.1),
    // then each pick readies one Legend until 2 are chosen, none remain, or the controller is done.
    if (e.kind === "READY_LEGENDS_UP_TO") {
        const met = testCondition(m.state, r.current.controllerId, e.when.condition, m.context, r.current.sourceId ?? undefined);
        m.emit({ kind: "CONDITION_EVALUATED", effectId: r.current.id, met });
        if (!met || !taggedLegendReadyTargets(m.state, r.current.controllerId, e.tag, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V82: "if 5 or more friendly Units and/or Legends are equipped, ready them", checked and applied here, with no choice.
    if (e.kind === "READY_EQUIPPED_FRIENDLY_IF_AT_LEAST") { readyEquippedFriendly(m, e.minimum); return completed(m); }
    // Batch V38: "ready up to 3 friendly Units": each pick readies one Unit until 3 are chosen, none remain, or the controller is done.
    if (e.kind === "READY_UNITS_UP_TO") {
        if (!friendlyUnitReadyTargets(m.state, r.current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "READY_UNIT") {
        const current = r.current, a = cardRevision(m.state, current.sourceId!, m.context)!.mechanics.abilities.find(a => a.id === current.trigger!.abilityId)!;
        const met = a.conditions.every(cond => testCondition(m.state, current.controllerId, cond, m.context, current.trigger!.subjectId));
        if (a.conditions.length) m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
        if (!met) return completed(m);
        if (e.target.kind === "SOURCE") { const s = m.state.objects.cards[current.trigger!.subjectId]; if ((s?.zone.zone === "BATTLEFIELD" || s?.zone.zone === "LEGENDS") && s.face === "UP") readyCardForEffect(m, s.id); return completed(m); }
        // Batch V25: with no Unit of matching power, the ready does nothing.
        if (e.target.kind === "ANOTHER_FRIENDLY_UNIT") { if (!stolenGigReadyTargets(m.state, current, m.context).length) return completed(m); c.phase = "TARGET"; return offer(m); }
        if (!readyLegendTargets(m.state, current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V9: own-turn-end "return this Unit to its owner's hand"; 4.12 equipped Gear moves with it.
    if (e.kind === "RETURN_TO_HAND") {
        const subject = m.state.objects.cards[r.current.trigger!.subjectId];
        if (subject?.zone.zone !== "BATTLEFIELD" || subject.face !== "UP") return completed(m);
        const stage = m.state.resolution.stage, moved = processDeparture(m, subject.id, "HAND");
        if (!moved.ok) return moved;
        m.state.resolution.stage = stage; return completed(m);
    }
    // Batch V13: "[Defeated] Add another Unit from your trash to your hand"; nothing happens with no other Unit.
    if (e.kind === "RETURN_TRASH_UNIT_TO_HAND") {
        if (!trashUnitTargets(m.state, r.current, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V88: "you may add a card from your trash to your hand"; nothing happens with an empty trash.
    if (e.kind === "MAY_RETURN_TRASH_CARD_TO_HAND") {
        if (!trashCardTargets(m.state, r.current.controllerId).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V68: "Play a CYBERWARE Gear ... from your trash for free. Equip it only to another friendly Unit." Mandatory: a lone Gear
    // and a lone host are taken without a choice; with no playable Gear it does nothing.
    if (e.kind === "PLAY_GEAR_FREE") {
        const gear = freeGearTargets(m.state, m.context);
        if (!gear.length) return completed(m);
        if (gear.length > 1) { c.phase = "TARGET"; return offer(m); }
        c.selectedGearId = gear[0]; return advanceFreeGear(m, true);
    }
    // Batch V97: "You may play a Program with cost 3 or less from your hand or trash for free": the decline is always offered.
    if (e.kind === "MAY_PLAY_PROGRAM_FREE_FROM_HAND_OR_TRASH_THEN_BOTTOM_DECK") { if (!freeProgramTargets(m.state, m.context).length) return completed(m); c.phase = "TARGET"; return offer(m); }
    // Batch V48: "Play another Unit with cost 9 or less from your trash for free. Then, bottom-deck this Unit."
    if (e.kind === "PLAY_UNIT_FREE") {
        if (freePlayTargets(m.state, m.context).length) { c.phase = "TARGET"; return offer(m); } // Batch V50: an optional play always offers its decline.
        const done = bottomDeckSubject(m); return done.ok ? completed(m) : done;
    }
    if (e.kind === "REGISTER_END_TURN_EFFECT") { const result = registerEndTurnEffect(m); return result.ok ? completed(m) : result; }
    if (e.kind === "READY_EDDIES") {
        const current = r.current, a = cardRevision(m.state, current.sourceId!, m.context)!.mechanics.abilities.find(a => a.id === current.trigger!.abilityId)!;
        const met = e.when ? testCondition(m.state, current.controllerId, e.when.condition, m.context, current.trigger!.subjectId, delayedSubjectTypes(m.state)) : a.conditions.every(c => testCondition(m.state, current.controllerId, c, m.context, current.trigger!.subjectId));
        m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
        if (!met) return completed(m);
        return advanceReady(m);
    }
    if (e.kind === "DISCARD_CARDS") {
        // Batch V72: "draw 1, then discard 1" draws before the discard is chosen.
        if (e.drawFirst) {
            const drawn = m.draw(r.current.controllerId, e.drawFirst); if (!drawn.ok) return drawn;
            if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: r.current.id }); return success(null); }
        }
        // Evaluated only after the preceding primitive has actually changed authoritative state.
        const met = !e.when || testCondition(m.state, r.current.controllerId, e.when.condition, m.context, r.current.sourceId);
        if (e.when) m.emit({ kind: "CONDITION_EVALUATED", effectId: r.current.id, met });
        if (!met || !getDiscardableCards(m.state, discardingPlayer(m.state, r.current)).length) return completed(m);
        if (e.when) c.conditionMet = true;
        c.phase = "DISCARD"; return offer(m);
    }
    // Batch V40: "if its value is even, draw 1. If its value is odd, a Rival discards 1." The stolen Gig's value is read once, here.
    if (e.kind === "STOLEN_GIG_PARITY_DRAW_OR_RIVAL_DISCARD") {
        const current = r.current, parity = stolenGigParity(m.state, current);
        m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met: parity === "EVEN" });
        if (parity === "EVEN") {
            const drawn = m.draw(current.controllerId, e.count); if (!drawn.ok) return drawn;
            if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id }); return success(null); }
            return completed(m);
        }
        if (parity !== "ODD" || !getDiscardableCards(m.state, discardingPlayer(m.state, current)).length) return completed(m);
        c.phase = "DISCARD"; return offer(m);
    }
    // Batch V43: "A rival Unit must attack next turn if it can." With no rival field Unit nothing happens.
    if (e.kind === "FORCE_RIVAL_UNIT_ATTACK") {
        if (!mustAttackTargets(m.state, r.current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V42: "choose a card type. Then, reveal the top card of your deck." With an empty deck there is nothing to reveal or choose for.
    if (e.kind === "CHOOSE_TYPE_REVEAL_TOP_ADD_AND_READY_EDDIE") {
        if (!m.state.players[r.current.controllerId].zones.DECK.length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V32: "You may discard 1 Program. If you do, bottom-deck a rival Unit." Offered only with enough own-hand Programs.
    if (e.kind === "DISCARD_PROGRAMS_THEN_BOTTOM_DECK") {
        if (handPrograms(m.state, r.current.controllerId, m.context).length < e.count) return completed(m);
        c.phase = "DISCARD"; return offer(m);
    }
    // Batch V19: "[Attack] Search the top N. Reveal a Gear and add it to your hand. Bottom-deck the rest."
    // Batch V35: "{Play} Search the top 4 ... any number of cards with cost equal to any friendly Gig values"; none bottom-decks all 4.
    if (e.kind === "SEARCH_GEAR" || e.kind === "SEARCH_COST_MATCHING_GIGS") {
        const actor = r.current.controllerId;
        r.searchContinuation = { looked: [...m.state.players[actor].zones.DECK.slice(0, e.count)], selected: [] };
        if (!searchTargets(m.state, m.context).length) { const done = finishSearch(m); return done.ok ? completed(m) : done; }
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V70: the controller privately looks at the top card, then trashes it or keeps it on top; an empty deck does nothing.
    if (e.kind === "SEARCH_TOP_MAY_TRASH") {
        const deck = m.state.players[r.current.controllerId].zones.DECK;
        if (!deck.length) return completed(m);
        r.searchContinuation = { looked: deck.slice(0, e.count), selected: [] };
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V92: the controller privately looks at the top 2 cards and trashes 1; a lone card is trashed without a choice; an empty deck does nothing.
    if (e.kind === "SEARCH_TOP_TRASH_ONE") {
        const deck = m.state.players[r.current.controllerId].zones.DECK;
        if (!deck.length) return completed(m);
        r.searchContinuation = { looked: deck.slice(0, e.count), selected: [] };
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V20: "[Play] Trash 3. Add a Program from among them"; "[Play] Give another friendly Unit ... [Adrenaline] this turn".
    if (e.kind === "TRASH_THEN_RETURN_PROGRAM") {
        if (!beginTrashProgram(m)) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "GRANT_KEYWORD_UNTIL_END_OF_TURN") {
        const targets = keywordGrantTargets(m.state, r.current, m.context);
        if (targets.length === 1) { const granted = applyKeywordGrant(m, targets[0], true); return granted.ok ? completed(m) : granted; }
        if (!targets.length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V21: "[Play] Until your next turn, rival Units/Legends can't steal friendly Gigs ..." has no choice.
    // Batch V22: "[Play] If your Street Cred is an even number, a rival Unit can't ready until your next turn" (10.16.1.1: checked on resolution).
    if (e.kind === "PREVENT_UNIT_READY") {
        const current = r.current;
        if (e.when) { const met = testCondition(m.state, current.controllerId, e.when.condition, m.context, current.sourceId); m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met }); if (!met) return completed(m); }
        if (!listSpendUnitTargets(m.state, current.controllerId, e.target, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V47: "it also steals a Gig": one rival Gig is forced; several are the controller's choice; none does nothing.
    if (e.kind === "STEAL_GIG") {
        const targets = effectStealTargets(m.state, m.context);
        if (targets.length === 1) return finishEffectSteal(m, targets[0]);
        if (!targets.length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    // Batch V23: "[Play] You may swap a friendly Gig with a rival Gig." Offered only when both sides have a Gig to swap (6.7).
    if (e.kind === "SWAP_GIGS") {
        if (!swapSidesAvailable(m.state, r.current.controllerId)) return completed(m);
        c.phase = "OPTIONAL"; return offer(m);
    }
    if (e.kind === "RESTRICT_RIVAL_GIG_STEAL") { const restricted = applyStealRestriction(m); return restricted.ok ? completed(m) : restricted; }
    // Batch V84: "You may Call a Legend for free": a choice only while a face-down Legend may be Called this turn (Batch V86: after a look).
    if (e.kind === "MAY_CALL_LEGEND_FREE") {
        const callable = beginTriggerFreeCall(m); if (!callable.ok) return callable;
        if (!callable.value) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "LOOK_AT_FRIENDLY_FACE_DOWN_LEGEND") {
        if (!privateLookTargets(m.state, r.current.controllerId, m.context).length) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (e.kind === "DECREASE_GIG_UP_TO" || e.kind === "ADJUST_GIG_UP_TO" || e.kind === "OPTIONAL_DECREASE_FRIENDLY_GIG_THEN_DRAW_IF_MIN") {
        if (!triggerGigTargets(m.state).length) return e.kind === "ADJUST_GIG_UP_TO" ? finishAdjustThen(m) : completed(m);
        c.phase = e.kind === "OPTIONAL_DECREASE_FRIENDLY_GIG_THEN_DRAW_IF_MIN" ? "OPTIONAL" : "TARGET";
        return offer(m);
    }
    const current = r.current, result = new HandlerRegistry().resolve(m, e);
    if (!result.ok) return result;
    // Empty draw ends the game and clears the continuation; still preserve the resolved fact.
    if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id }); return success(null); }
    if (!current.primitiveIndex && supportsOrderedTriggerSource(cardRevision(m.state, current.sourceId!, m.context), m.context)) {
        const binding = c.bindings.find(b => b.sourceId === current.sourceId && b.abilityId === current.trigger?.abilityId)!;
        r.current = PendingEffectSchema.parse(pendingTrigger(m.state, binding, c.ordinal, current.causedBySequence, m.context, 1));
        return advanceTriggers(m);
    }
    return completed(m);
}
/** Batch V42: reveal the top card. The chosen type goes to hand and readies 1 Eddie (a lone spent Eddie is forced); any other card is trashed. */
function revealChosenType(m: TurnMutation, cardType: typeof REVEAL_TYPES[number]): Result<null> {
    const current = m.state.resolution.current!, c = m.state.resolution.triggerContinuation!, top = m.state.players[current.controllerId].zones.DECK[0];
    m.emit({ kind: "CARD_TYPE_CHOSEN", effectId: current.id, playerId: current.controllerId, cardType });
    if (!top) return completed(m);
    m.emit({ kind: "CARD_REVEALED", cardInstanceId: top });
    const met = cardRevision(m.state, top, m.context)?.type === cardType;
    m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
    moveCardLocation(m, top, met ? "HAND" : "TRASH");
    const slots = met ? readyableEddieSlots(m.state, current.controllerId) : [];
    if (slots.length === 1) { const readied = readyEddie(m, current.controllerId, slots[0]); if (!readied.ok) return readied; }
    if (slots.length < 2) return completed(m);
    c.conditionMet = true; c.phase = "READY"; return offer(m);
}
/** Advance an admitted two-primitive ability to its second primitive, or finish it. */
function nextPrimitiveOrCompleted(m: TurnMutation): Result<null> {
    const r = m.state.resolution, c = r.triggerContinuation!, current = r.current!;
    if (!current.primitiveIndex && supportsOrderedTriggerSource(cardRevision(m.state, current.sourceId!, m.context), m.context)) {
        const binding = c.bindings.find(b => b.sourceId === current.sourceId && b.abilityId === current.trigger?.abilityId)!;
        r.current = PendingEffectSchema.parse(pendingTrigger(m.state, binding, c.ordinal, current.causedBySequence, m.context, 1));
        return advanceTriggers(m);
    }
    return completed(m);
}
export function continueTrigger(m: TurnMutation, index: number, forced = false): Result<null> {
    const r = m.state.resolution, c = r.triggerContinuation!, option = r.choice?.options[index];
    if (!option) return failure("INVALID_TRIGGER_CHOICE", "Choose an enumerated pending-effect option");
    r.choice = null;
    if (c.phase === "SELECT") {
        if (option.kind !== "EFFECT") return failure("INVALID_TRIGGER_ORDER", "Choose a pending effect controlled by the scheduled player");
        const i = r.pending.findIndex(e => e.id === option.effectId); if (i < 0) return failure("INVALID_TRIGGER_ORDER", "Unknown pending effect");
        r.current = r.pending.splice(i, 1)[0]; m.state.timing.actingPlayer = r.current.controllerId;
        m.emit({ kind: "TRIGGER_ORDER_SELECTED", effectId: r.current.id, controllerId: r.current.controllerId, forced });
        return advanceTriggers(m);
    }
    const current = r.current!;
    if (c.phase === "READY" && current.effect.kind === "CHOOSE_TYPE_REVEAL_TOP_ADD_AND_READY_EDDIE") {
        if (option.kind !== "EDDIE_SLOT" || !readyableEddieSlots(m.state, current.controllerId).includes(option.slot)) return failure("INVALID_EDDIE_READY", "Choose a currently eligible Eddie slot");
        const readied = readyEddie(m, current.controllerId, option.slot); return readied.ok ? completed(m) : readied;
    }
    if (c.phase === "READY") {
        if (current.effect.kind !== "READY_EDDIES" || option.kind !== "EDDIE_SLOT") return failure("INVALID_EDDIE_READY", "Choose a currently eligible Eddie slot");
        if (!readyableEddieSlots(m.state, current.controllerId).includes(option.slot) || c.selectedEddieSlots?.includes(option.slot)) return failure("INVALID_EDDIE_READY", "A spent Eddie can be selected only once");
        c.selectedEddieSlots = [...(c.selectedEddieSlots ?? []), option.slot].sort((a, b) => a - b);
        return advanceReady(m);
    }
    if (c.phase === "DISCARD" && current.effect.kind === "DISCARD_PROGRAMS_THEN_BOTTOM_DECK") {
        // Batch V32: declining is offered only before the first discard; then the bottom-deck follows the last one.
        if (option.kind === "MODE" && option.mode === "DONE" && !c.discardedPrograms) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId }); return completed(m); }
        if (option.kind !== "CARD") return failure("INVALID_DISCARD", "Choose a Program in your hand, or decline");
        const discarded = discardProgram(m, current, option.cardInstanceId, forced);
        if (!discarded.ok) return discarded;
        c.discardedPrograms = [...(c.discardedPrograms ?? []), option.cardInstanceId];
        if (c.discardedPrograms.length < current.effect.count) return offer(m);
        if (!programBottomDeckTargets(m.state, current, m.context).length) { delete c.discardedPrograms; return completed(m); }
        c.phase = "TARGET"; return offer(m);
    }
    if (c.phase === "DISCARD") {
        if (current.effect.kind === "STOLEN_GIG_PARITY_DRAW_OR_RIVAL_DISCARD") {
            if (option.kind !== "CARD") return failure("INVALID_DISCARD", "Choose one current own-hand card");
            const result = discardCard(m, { kind: "DISCARD_CARDS", player: "RIVAL", count: 1, selection: "CHOSEN_BY_AFFECTED_PLAYER" }, option.cardInstanceId, forced);
            return result.ok ? completed(m) : result;
        }
        // Batch V74: a "may" discard declined draws nothing.
        if (current.effect.kind === "DISCARD_CARDS" && current.effect.optional && option.kind === "MODE" && option.mode === "DONE") { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId }); return completed(m); }
        if (current.effect.kind !== "DISCARD_CARDS" || option.kind !== "CARD") return failure("INVALID_DISCARD", "Choose one current own-hand card");
        const result = discardCard(m, current.effect, option.cardInstanceId, forced);
        if (!result.ok) return result;
        // Batch V31: "If the card's cost equals the value of a friendly Gig, that Rival discards 1 more."
        if (current.effect.more && !c.discardedCardId) {
            const met = discardedCostMatchesFriendlyGig(m.state, current.controllerId, option.cardInstanceId, m.context);
            m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
            if (met && getDiscardableCards(m.state, discardingPlayer(m.state, current)).length) { c.discardedCardId = option.cardInstanceId; return offer(m); }
        }
        delete c.discardedCardId;
        if (current.effect.thenDraw) { // Batch V66: the draw follows only an actual discard, counted as it resolves.
            const n = friendlyFaceUpLegends(m.state, current.controllerId, m.context), drawn = n ? m.draw(current.controllerId, n) : success(null);
            if (!drawn.ok) return drawn;
        }
        if (current.effect.thenDrawOne) { const drawn = m.draw(current.controllerId, 1); if (!drawn.ok) return drawn; } // Batch V74: "If you do, draw 1."
        return completed(m);
    }
    if (current.effect.kind === "MAY_PAY_FOR_POWER_EQUAL_TO_FRIENDLY_MAX_GIG") return continuePaidPower(m, option, forced, offer, completed); // Batch V91.
    if (c.phase === "OPTIONAL" && current.effect.kind === "MAY_CALL_LEGEND_FREE") return chooseLookThenCall(m, option, () => offer(m), () => completed(m)); // Batch V87: Call the looked-at Legend, or not.
    if (c.phase === "OPTIONAL") {
        if (option.kind !== "CONFIRM") return failure("INVALID_OPTIONAL_TRIGGER", "Accept or decline explicitly");
        m.emit({ kind: option.confirmed ? "OPTIONAL_TRIGGER_ACCEPTED" : "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId });
        if (!option.confirmed) return completed(m);
        c.phase = "TARGET"; return offer(m);
    }
    if (c.phase === "TARGET" && current.effect.kind === "FORCE_RIVAL_UNIT_ATTACK") {
        if (option.kind !== "CARD") return failure("INVALID_MUST_ATTACK", "Choose a current rival field Unit");
        m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
        const bound = applyMustAttack(m, option.cardInstanceId); return bound.ok ? completed(m) : bound;
    }
    if (c.phase === "TARGET" && current.effect.kind === "CHOOSE_TYPE_REVEAL_TOP_ADD_AND_READY_EDDIE") {
        if (option.kind !== "MODE" || !(REVEAL_TYPES as readonly string[]).includes(option.mode)) return failure("INVALID_CARD_TYPE", "Choose Unit, Gear or Program");
        return revealChosenType(m, option.mode as typeof REVEAL_TYPES[number]);
    }
    if (c.phase === "TARGET") {
        if (current.effect.kind === "PROGRAM_PLAY_FRIENDLY_POWER_THIS_TURN") { // Batch V76.
            if (option.kind !== "CARD") return failure("INVALID_POWER_TARGET", "Choose a current friendly field Unit");
            const applied = applyProgramPlayPower(m, option.cardInstanceId, forced);
            return applied.ok ? completed(m) : applied;
        }
        if (current.effect.kind === "POWER_UNTIL_END_OF_TURN") {
            if (current.effect.target.kind !== "FRIENDLY_UNIT" || current.effect.amount !== 2 || option.kind !== "CARD")
                return failure("INVALID_POWER_TARGET", "Choose a friendly Unit for the reviewed PLAY power effect");
            const applied = applyTemporaryPower(m, option.cardInstanceId, forced);
            return applied.ok ? completed(m) : applied;
        }
        if (current.effect.kind === "SPEND_UNIT") {
            if (option.kind !== "CARD") return failure("INVALID_SPEND_TARGET", "Choose a current rival Unit");
            const spent = resolveSpendTarget(m, option.cardInstanceId, forced);
            return spent.ok ? completed(m) : spent;
        }
        if (current.effect.kind === "SPEND_UNITS_PER_VALUE_PAIR") {
            if (option.kind !== "CARD" || !c.spendsRemaining || !listSpendUnitTargets(m.state, current.controllerId, current.effect.target, m.context).includes(option.cardInstanceId)) return failure("INVALID_SPEND_TARGET", "Choose a current rival Unit");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            const spent = spendUnitForEffect(m, option.cardInstanceId, current.sourceId!, current.id);
            if (!spent.ok) return spent;
            if (c.spendsRemaining === 1) { delete c.spendsRemaining; return completed(m); }
            c.spendsRemaining--; return offer(m);
        }
        if (current.effect.kind === "DISCARD_PROGRAMS_THEN_BOTTOM_DECK") {
            if (option.kind !== "CARD" || c.discardedPrograms?.length !== current.effect.count || !programBottomDeckTargets(m.state, current, m.context).includes(option.cardInstanceId)) return failure("INVALID_BOTTOM_DECK_TARGET", "Choose a current rival Unit");
            delete c.discardedPrograms;
            const moved = bottomDeck(m, option.cardInstanceId, forced);
            return moved.ok ? completed(m) : moved;
        }
        if (current.effect.kind === "READY_LEGENDS_UP_TO") {
            if (option.kind === "MODE" && option.mode === "DONE") { delete c.readiedLegends; return completed(m); }
            const targets = taggedLegendReadyTargets(m.state, current.controllerId, current.effect.tag, m.context).filter(id => !c.readiedLegends?.includes(id));
            if (option.kind !== "CARD" || !targets.includes(option.cardInstanceId)) return failure("INVALID_READY_TARGET", "Choose a current eligible friendly Legend not already chosen, or finish");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            readyCardForEffect(m, option.cardInstanceId);
            const readied = [...(c.readiedLegends ?? []), option.cardInstanceId];
            if (readied.length >= current.effect.maximum || targets.length === 1) { delete c.readiedLegends; return completed(m); }
            c.readiedLegends = readied; return offer(m);
        }
        if (current.effect.kind === "READY_UNITS_UP_TO") {
            if (option.kind === "MODE" && option.mode === "DONE") { delete c.readiedUnits; return completed(m); }
            const targets = friendlyUnitReadyTargets(m.state, current.controllerId, m.context).filter(id => !c.readiedUnits?.includes(id));
            if (option.kind !== "CARD" || !targets.includes(option.cardInstanceId)) return failure("INVALID_READY_TARGET", "Choose a current friendly Unit not already chosen, or finish");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            readyCardForEffect(m, option.cardInstanceId);
            const readied = [...(c.readiedUnits ?? []), option.cardInstanceId];
            if (readied.length >= current.effect.maximum || targets.length === 1) { delete c.readiedUnits; return completed(m); }
            c.readiedUnits = readied; return offer(m);
        }
        if (current.effect.kind === "READY_UNIT") {
            const targets = current.effect.target.kind === "ANOTHER_FRIENDLY_UNIT" ? stolenGigReadyTargets(m.state, current, m.context) : readyLegendTargets(m.state, current.controllerId, m.context);
            if (option.kind !== "CARD" || !targets.includes(option.cardInstanceId)) return failure("INVALID_READY_TARGET", "Choose a current eligible friendly Legend or Unit");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            readyCardForEffect(m, option.cardInstanceId);
            return completed(m);
        }
        if (current.effect.kind === "MAY_RETURN_TRASH_CARD_TO_HAND") { // Batch V88.
            if (option.kind === "CONFIRM" && !option.confirmed) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId }); return completed(m); }
            if (option.kind !== "CARD" || !trashCardTargets(m.state, current.controllerId).includes(option.cardInstanceId)) return failure("INVALID_TRASH_TARGET", "Choose a card in your trash, or none");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            moveCardLocation(m, option.cardInstanceId, "HAND");
            return completed(m);
        }
        if (current.effect.kind === "RETURN_TRASH_UNIT_TO_HAND") {
            if (option.kind !== "CARD" || !trashUnitTargets(m.state, current, m.context).includes(option.cardInstanceId)) return failure("INVALID_TRASH_TARGET", "Choose another Unit in your trash");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            moveCardLocation(m, option.cardInstanceId, "HAND");
            return completed(m);
        }
        if (current.effect.kind === "PLAY_GEAR_FREE") { // Batch V68.
            if (option.kind !== "CARD") return failure("INVALID_FREE_GEAR_PLAY", "Choose an eligible Gear, then another friendly Unit");
            if (!c.selectedGearId) {
                if (!freeGearTargets(m.state, m.context).includes(option.cardInstanceId)) return failure("INVALID_FREE_GEAR_PLAY", "Choose an eligible Gear");
                m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
                c.selectedGearId = option.cardInstanceId; return advanceFreeGear(m, false);
            }
            const gearId = c.selectedGearId; delete c.selectedGearId;
            const played = resolveFreeGearPlay(m, gearId, option.cardInstanceId, forced); return played.ok ? completed(m) : played;
        }
        if (current.effect.kind === "MAY_PLAY_PROGRAM_FREE_FROM_HAND_OR_TRASH_THEN_BOTTOM_DECK") { const chosen = chooseFreeProgram(m, option); return chosen.ok ? completed(m) : chosen; } // Batch V97.
        if (current.effect.kind === "PLAY_UNIT_FREE") {
            if (option.kind === "CONFIRM" && !option.confirmed && current.effect.optional) { m.emit({ kind: "OPTIONAL_TRIGGER_DECLINED", effectId: current.id, controllerId: current.controllerId }); return completed(m); }
            if (option.kind !== "CARD") return failure("INVALID_FREE_PLAY", "Choose an eligible Unit");
            const played = resolveFreePlay(m, option.cardInstanceId, forced); if (!played.ok) return played;
            const done = bottomDeckSubject(m); return done.ok ? completed(m) : done;
        }
        if (current.effect.kind === "TRASH_THEN_RETURN_PROGRAM") {
            if (option.kind !== "CARD") return failure("INVALID_TRASH_TARGET", "Choose a Program among the trashed cards");
            const chosen = chooseTrashedProgram(m, option.cardInstanceId); return chosen.ok ? completed(m) : chosen;
        }
        if (current.effect.kind === "GRANT_KEYWORD_UNTIL_END_OF_TURN") {
            if (option.kind !== "CARD") return failure("INVALID_KEYWORD_TARGET", "Choose another friendly Unit");
            const granted = applyKeywordGrant(m, option.cardInstanceId, forced); return granted.ok ? completed(m) : granted;
        }
        if (current.effect.kind === "PREVENT_UNIT_READY") {
            if (option.kind !== "CARD" || !listSpendUnitTargets(m.state, current.controllerId, current.effect.target, m.context).includes(option.cardInstanceId)) return failure("INVALID_READY_LOCK_TARGET", "Choose a current rival Unit");
            m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: option.cardInstanceId, controllerId: current.controllerId, forced });
            const locked = applyReadyLock(m, option.cardInstanceId); return locked.ok ? completed(m) : locked;
        }
        if (current.effect.kind === "SEARCH_TOP_TRASH_ONE") { // Batch V92: the other card stays on top (11.17.2).
            const looked = r.searchContinuation?.looked ?? [];
            if (option.kind !== "CARD" || !looked.includes(option.cardInstanceId) || !m.state.players[current.controllerId].zones.DECK.slice(0, looked.length).includes(option.cardInstanceId)) return failure("INVALID_SEARCH_TARGET", "Trash one of the searched cards");
            moveCardLocation(m, option.cardInstanceId, "TRASH");
            delete r.searchContinuation; return completed(m);
        }
        if (current.effect.kind === "SEARCH_TOP_MAY_TRASH") { // Batch V70.
            const looked = r.searchContinuation?.looked ?? [];
            if (option.kind === "CARD" && looked.includes(option.cardInstanceId) && m.state.players[current.controllerId].zones.DECK[0] === option.cardInstanceId) moveCardLocation(m, option.cardInstanceId, "TRASH");
            else if (option.kind !== "MODE" || option.mode !== "DONE") return failure("INVALID_SEARCH_TARGET", "Trash the looked-at card or keep it on top");
            delete r.searchContinuation; return completed(m);
        }
        if (isSearchEffect(current.effect)) {
            // 11.17.4.1: a hidden search may purposely fail to find; the rest is bottom-decked either way.
            const search = r.searchContinuation!;
            if (option.kind === "CARD") {
                if (search.selected.includes(option.cardInstanceId) || !searchTargets(m.state, m.context).includes(option.cardInstanceId)) return failure("INVALID_SEARCH_TARGET", "Chosen Gear is no longer eligible");
                search.selected.push(option.cardInstanceId);
            } else if (option.kind !== "MODE" || option.mode !== "DONE") return failure("INVALID_SEARCH_TARGET", "Choose a looked-at Gear or take none");
            if (option.kind === "CARD" && search.selected.length < searchMaxTake(current.effect) && searchTargets(m.state, m.context).some(id => !search.selected.includes(id))) return offer(m);
            const done = finishSearch(m); return done.ok ? completed(m) : done;
        }
        if (current.effect.kind === "MAY_CALL_LEGEND_FREE") {
            if (current.effect.lookAtOne) return chooseLookThenCall(m, option, () => { m.state.resolution.triggerContinuation!.phase = "OPTIONAL"; return offer(m); }, () => completed(m)); // Batch V87.
            const called = chooseFreeCall(m, option); return called.ok ? completed(m) : called;
        }
        if (current.effect.kind === "LOOK_AT_FRIENDLY_FACE_DOWN_LEGEND") {
            if (option.kind !== "LEGEND_SLOT") return failure("INVALID_LOOK_TARGET", "Choose a public Legend slot");
            const learned = grantLegendKnowledge(m, current.controllerId, option.slot);
            return learned.ok ? completed(m) : learned;
        }
        if (current.effect.kind === "STEAL_GIG" && c.stealPrevention) { // Batch V99: the defending player's answer, then the steal unless prevented.
            const gigId = c.stealPrevention.gigInstanceId, answered = answerStealPrevention(m, gigId, current.trigger!.subjectId, option);
            if (!answered.ok) return answered;
            delete c.stealPrevention; m.state.timing.actingPlayer = current.controllerId;
            return answered.value ? completed(m) : finishEffectSteal(m, gigId, true);
        }
        if (current.effect.kind === "STEAL_GIG") return option.kind === "GIG" ? finishEffectSteal(m, option.gigInstanceId) : failure("INVALID_EFFECT_STEAL", "Choose a rival Gig");
        if (option.kind !== "GIG" || !triggerGigTargets(m.state).includes(option.gigInstanceId)) return failure("INVALID_TRIGGER_TARGET", "Choose a currently valid Gig");
        if (current.effect.kind === "SWAP_GIGS") {
            m.emit({ kind: "GIG_TARGET_SELECTED", effectId: current.id, gigInstanceId: option.gigInstanceId });
            if (!c.targetGigId) { c.targetGigId = option.gigInstanceId; return offer(m); }
            const swapped = swapGigs(m, current.id, c.targetGigId, option.gigInstanceId);
            if (!swapped.ok) return swapped;
            if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id }); return success(null); }
            return completed(m);
        }
        c.targetGigId = option.gigInstanceId; c.phase = "AMOUNT";
        m.emit({ kind: "GIG_TARGET_SELECTED", effectId: current.id, gigInstanceId: option.gigInstanceId });
        return offer(m);
    }
    const delta = current.effect.kind === "ADJUST_GIG_UP_TO" ? gigAdjustmentDelta(current.effect, option) : option.kind === "AMOUNT" ? -option.amount : null;
    if (delta === null) return failure("INVALID_TRIGGER_AMOUNT", "Choose a legal adjustment or decrease amount");
    if (!delta) m.emit({ kind: "GIG_ADJUSTMENT_DECLINED", gigInstanceId: c.targetGigId! });
    else {
        const result = changeGigValue(m.state, c.targetGigId!, delta, m.context); if (!result.ok) return result;
        m.emit(result.value); noteRivalGigChange(m, [m.state.objects.gigs[c.targetGigId!].controllerId]); // Batch V88.
    }
    if (current.effect.kind === "OPTIONAL_DECREASE_FRIENDLY_GIG_THEN_DRAW_IF_MIN") {
        const g = m.state.objects.gigs[c.targetGigId!], met = delta < 0 && g.roll.kind === "ROLLED" && g.roll.currentValue === 1;
        m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
        if (met) { const result = m.draw(current.controllerId, current.effect.draw); if (!result.ok) return result; }
        if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id }); return success(null); }
    }
    return current.effect.kind === "ADJUST_GIG_UP_TO" ? finishAdjustThen(m) : completed(m);
}
/** Batch V71: an adjustment's "Then, if you control 3 or more Gigs with different values, draw 1", checked after it (made or not). */
function finishAdjustThen(m: TurnMutation): Result<null> {
    const current = m.state.resolution.current!, e = current.effect;
    if (e.kind !== "ADJUST_GIG_UP_TO" || !e.then) return completed(m);
    const values = new Set(Object.values(m.state.objects.gigs).flatMap(g => g.controllerId === current.controllerId && g.location.zone === "GIGS" && g.roll.kind === "ROLLED" ? [g.roll.currentValue] : []));
    const met = values.size >= e.then.minimum;
    m.emit({ kind: "CONDITION_EVALUATED", effectId: current.id, met });
    if (met) { const drawn = m.draw(current.controllerId, e.then.count); if (!drawn.ok) return drawn; }
    if (m.state.match.outcome) { m.emit({ kind: "EFFECT_RESOLVED", effectId: current.id }); return success(null); }
    return completed(m);
}
/** Batch V68: with the Gear chosen, a lone host is taken without a choice; several are the controller's choice. */
function advanceFreeGear(m: TurnMutation, gearForced: boolean): Result<null> {
    const c = m.state.resolution.triggerContinuation!, current = m.state.resolution.current!, gearId = c.selectedGearId!, hosts = freeGearHosts(m.state, gearId, m.context);
    if (gearForced) m.emit({ kind: "CARD_TARGET_SELECTED", effectId: current.id, sourceId: current.sourceId!, targetId: gearId, controllerId: current.controllerId, forced: true });
    if (hosts.length > 1) { c.phase = "TARGET"; return offer(m); }
    delete c.selectedGearId;
    const played = resolveFreeGearPlay(m, gearId, hosts[0], true); return played.ok ? completed(m) : played;
}
