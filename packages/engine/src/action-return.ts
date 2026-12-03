import { startQueuedProgramPlay } from "./queued-program-play";
import { otherPlayerMayChoose } from "./rival-reveal";
import { failure, success, type ActionReturnContext, type GameState } from "@tcg/domain";
import type { EngineContext } from "./state";
import type { TurnMutation } from "./turn";
import { finishAttackEffects } from "./combat";
import { reactEnabled } from "./react-support";
import { beginTriggers, resumeAfterCall } from "./trigger-resolution";
import { spentSubjects } from "./spend-triggers";
import { gigChangeSubjects } from "./gig-change-triggers";
import { suspendedCall } from "./free-call-effect";

export function actionReturnContext(state: GameState): ActionReturnContext {
    return state.resolution.returnTo ?? { kind: state.timing.combat.stage === "RIVAL_REACT" ? "RIVAL_REACT" : "MAIN" };
}
export function validateActionReturn(state: GameState, context: EngineContext) {
    const r = state.resolution, destination = r.returnTo;
    // Batch V19: an attack-trigger search belongs to its trigger batch, which trigger-state validates.
    const continuation = r.legendEntryContinuation || r.playContinuation || r.callContinuation || (!r.triggerContinuation && r.searchContinuation);
    if (!continuation) return destination ? failure("INVALID_RETURN_CONTEXT", "Return context requires an unfinished action") : success(null);
    // Engine card audit T1: a suspended batch's {Call} returns to that batch, not to an action's destination.
    if (r.suspendedBatch) return destination ? failure("INVALID_RETURN_CONTEXT", "A suspended {Call} returns to its batch") : success(null);
    if (state.timing.combat.stage === "RIVAL_REACT") {
        // Batch V98: a defender's activation that defeats an attacking Unit hands only its owner-order choice to the attacking player.
        if (!reactEnabled(context) || destination?.kind !== "RIVAL_REACT" || state.timing.actingPlayer === state.timing.activePlayer && r.targetedDefeatContinuation?.phase !== "ORDER") return failure("INVALID_RETURN_CONTEXT", "Defender continuation must explicitly return to React");
    // Batch V77: a Rival-choice reveal hands only its choice to the Rival (play-state checks the exact pause).
    } else if (state.timing.combat.stage !== "NONE" || (destination && destination.kind !== "MAIN") || (state.timing.actingPlayer !== state.timing.activePlayer && !otherPlayerMayChoose(state) && state.resolution.targetedDefeatContinuation?.phase !== "ORDER" && state.resolution.targetedDefeatContinuation?.phase !== "EACH")) return failure("INVALID_RETURN_CONTEXT", "Noncombat continuation must return to active-player MAIN");
    return success(null);
}
export function finishAction(m: TurnMutation) {
    // Engine card audit T1: a free-Called Legend's {Call} has resolved; its batch resumes.
    if (m.state.resolution.suspendedBatch) return resumeAfterCall(m);
    const destination = actionReturnContext(m.state);
    m.state.resolution = { stage: "STATE_BASED_CHECKS", current: null, pending: [], discovered: [], choice: null };
    // Batch V69: "when spent" bindings no batch of this action took resolve now, before it returns.
    const queued = m.state.turnHistory?.spendTriggers;
    if (queued?.length && !m.state.match.outcome) {
        const c = m.state.timing.combat;
        if (destination.kind === "RIVAL_REACT" && "target" in c && c.target) m.state.timing.combat = { ...c, stage: "RIVAL_REACT" };
        return beginTriggers(m, { kind: "SPEND", spentIds: spentSubjects(queued) });
    }
    // Batch V88: so do Rival-change bindings (a SPEND batch above takes them too).
    const changes = m.state.turnHistory?.gigChangeTriggers;
    if (changes?.length && !m.state.match.outcome) {
        const c = m.state.timing.combat;
        if (destination.kind === "RIVAL_REACT" && "target" in c && c.target) m.state.timing.combat = { ...c, stage: "RIVAL_REACT" };
        return beginTriggers(m, { kind: "GIG_CHANGE", subjectIds: gigChangeSubjects(changes) });
    }
    // Engine card audit T1: so do free-Called {Call} bindings (a Program's free Call) no batch of this action took.
    const calls = m.state.turnHistory?.callTriggers;
    if (calls?.length && !m.state.match.outcome) {
        const c = m.state.timing.combat;
        if (destination.kind === "RIVAL_REACT" && "target" in c && c.target) m.state.timing.combat = { ...c, stage: "RIVAL_REACT" };
        return beginTriggers(m, { kind: "CALL", calledIds: calls.map(b => b.subjectId) });
    }
    if (destination.kind === "RIVAL_REACT") return finishAttackEffects(m);
    // Batch V97: a Program a {Play} trigger chose is played once the action's batches are done.
    const program = startQueuedProgramPlay(m);
    if (program) return program;
    m.phase("MAIN");
    return success(null);
}
