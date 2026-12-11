"""One chat turn: the model chooses tools, code supplies every fact, and the turn leaves a trace.

``run_turn`` renders the system prompt, the kept history and the user's message,
asks the model, and parses its ``<tool_call>`` blocks strictly. Each block is
read in one of two forms, chosen per block from its own text and never by model
name: Qwen3's JSON ``{"name": ..., "arguments": {...}}``, or the XML form the
Qwen3.5-family chat template asks for, ``<function=NAME>`` holding one
``<parameter=KEY>value</parameter>`` per argument (see ``_parse_xml_block``). A
block that does not parse, an unknown tool or bad arguments go back to the model
as a tool error and never run (the registry's ``call_tool`` validates before
running). At most ``MAX_TOOL_CALLS``
calls run per turn, malformed ones included. A reply asking for more calls than
remain runs the ones that fit, in order, and each one past the cap goes back to
the model as a ``cap_exceeded`` tool error, so it can answer from what it has
(until 2026-11-13 the whole reply was refused: a 27B model asking for two calls
with one left lost both and the answer). A reply asking for any call once none
remain ends the turn with a clear message (``tool_cap``).

Before each model step a ``PromptGuard`` keeps the prompt under the worker's
token cap (the model's ``prompt_token_limit``): when the estimate is over, the
oldest tool results are replaced by a short note, oldest first, never the
system prompt, the question or the latest results, and a ``kind: "context"``
trace step names what was dropped. The estimate is pessimistic, so a prompt
still over it with nothing left to drop goes to the worker anyway. A worker
refusal (``prompt_too_large``, with the real token count) recalibrates the
estimate and drops more. When a refused prompt has nothing more to drop, the
turn ends with ``context_full`` and a clear message
instead of a model error (a 27B quiz run lost a question to that on
2026-11-13, after four searches that returned long Tournament Rules rows).
``<think>`` blocks are stripped from the answer and kept in the trace; a tool
call written inside thinking is not a call.

The model is anything with ``async generate(messages, tools, *, max_tokens,
enable_thinking) -> dict`` returning the chat worker's reply fields (``ok``,
``text``, ``finishReason``, token counts, ``elapsedMs``), so tests drive the
loop with a scripted fake. Nothing here branches on the question's text.

Before the first model step, unless ``preload=False``, the loop runs the
automatic context step (``preload.py``): ``search_rules`` on the question and
``get_card`` / ``find_card`` for each card name in it, added to the
conversation as one assistant tool-call message and its tool messages, within a
character budget. Those steps open the trace with ``auto: true``; they do not
count against ``MAX_TOOL_CALLS``. The question text reaches only that step (the
search query and the card-name linker); ``preload_text`` replaces it there, so
the scorer can link and search the question and its choices without its
answer-format instructions.

Then, when ``engine_probe`` is on (the default), engine_scenario is offered and
the preload looked up at least one card, the loop runs the engine probe
(``_engine_probe``): one extra model step with thinking off, only the probe's
``engine_try`` offered and ``PROBE_PROMPT`` appended, asking the model to name
the play the question is about (code lays out the board, ``engine_template.py``)
or reply NONE. A call it writes runs like any
tool call (a rejected one goes back once with its error); a successful report
joins the conversation as that model's own call and result, so the answering
step sees it. The probe prompt itself never joins the conversation. Probe steps
are marked ``probe: true`` in the trace and do not count against
``MAX_TOOL_CALLS``. In every v8-v11 quiz run the model never called an engine
tool on its own: the preload reads as a finished lookup phase and greedy
decoding goes straight to the answer.

After an answer, when ``verify_restrictions`` is on (the default) and the answer
states a restriction (``RESTRICTION_RE``: cannot, may not, must not, never, or a
line opening with No), the loop runs the restriction check (``_verify_answer``):
one more model step, no tools offered, with the answer and ``VERIFY_PROMPT``
appended, asking the model to back each restriction with a sentence from the
tool results that applies to the exact situation, and to repeat or correct the
answer. Its reply replaces the answer unless it is empty, cut off or failed; the
first answer stays in the trace (``draft``). In the v9-v11 quiz runs 9 of 12
persistent yes/no misses answered No where the key is Yes, each by applying a
retrieved rule to a case it does not cover.

Thinking is on by default (``DEFAULT_THINKING``) with a larger generation limit
(``DEFAULT_THINKING_MAX_TOKENS``, 8192 since v24) than without (1024). A step cut off
inside ``<think>`` has no answer at all, and a thought over several retrieved
rules plus the answer can plausibly pass 1024 tokens; 2048 doubles the room.
That is an estimate, not a measurement: the scorer's ``hit_length`` flag on the
Mac runs will show whether it is enough.

``MAX_TOKENS_LIMIT`` (16384) is the ceiling a caller may ask for per step, the
same number as the chat worker's own ``MAX_TOKENS_LIMIT``. It was 4096 until
2026-11-12, when larger models (Qwen3-Next-80B, Qwen3.8-27B) thought past 4096
tokens on quiz questions and an 8192 run was refused. 16384 leaves room to try
8192 and one doubling past it on the Mac's memory; it is a ceiling, not a
default, so the defaults above (and every run measured with them) are unchanged.

``max_tool_calls`` (default ``MAX_TOOL_CALLS``) is stated to the model in the
system prompt and in the cap message, so a run with another cap tells the model
the cap it actually has. At the default the rendered prompt is exactly
``SYSTEM_PROMPT``; ``system_prompt(n)`` renders it for another cap.

A deck the user loaded in the page's deck panel reaches the model as data, not
as a question: ``build_messages`` appends a labelled ``<loaded_deck>`` block to
the system message holding the deck dict exactly as ``parse_deck`` returned it,
so the model can pass it unchanged as the ``deck`` argument of any deck tool.
With no deck loaded the system message is the bare prompt.
"""

from __future__ import annotations

import collections
import hashlib
import json
import math
import re
import time
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any, Protocol

from games.cyberpunk.assistant import golden_rules
from games.cyberpunk.assistant.preload import DEFAULT_PRELOAD_CHARS, DEFAULT_PRELOAD_K
from games.cyberpunk.assistant.preload import preload as run_preload
from games.cyberpunk.assistant.tools import TOOLS, call_tool, tool_specs, validate_args
from games.cyberpunk.prompts import RULES_VERSION, TOURNAMENT_RULES_VERSION

# v5 (2026-11-13): the preload adds implied-rule get_rule steps, search_rules cuts passages at 1,500
# characters, and get_rule takes an ``offset``; the system prompt's wording is unchanged.
# v6 was a 1.5k-token game-flow outline, measured worse and slower, and reverted; the name stays retired.
# v7 (2026-11-13): the system prompt adds the gameplay Golden Rules 2.1-2.10.2 (``golden_rules.py``, read from
# the snapshot) and ``ANSWERING_GUIDANCE``, general answering rules aimed at the 8B model's repeated misses:
# a lean toward No when nothing "explicitly permits" it, polarity slips on negated statements, effect text
# read as a cost, the first retrieved rule taken over a more specific one, and never searching past the preload.
# v8 (2026-11-14): adds the ``engine_check`` tool (``engine_oracle.py``: what the game engine offered in recorded
# Demo positions) and ``ENGINE_GUIDANCE``, one line on reporting its verdict; v7's wording is unchanged.
# v9 (2026-11-24): adds the ``engine_scenario`` tool (``engine_scenario.py``: the engine builds a described board and
# plays the steps) and ``SCENARIO_GUIDANCE``, one line on when to use it; v8's wording is unchanged.
# v10 (2026-11-25): no prompt text change; the preload adds card demos (``preload.card_demos``): the engine plays
# each linked card once on a fixed board. The model made 0 engine tool calls in the v8 and v9 quiz runs.
# v11 (2026-11-25): no prompt text change; card demos are off by default (``preload_demos=False``). On the Mac they
# cost about 3 points per quiz seed (docs/preload-card-demos-quiz-2026-11-25.md).
# v12 (2026-11-26): no prompt text change beyond this stamp; adds the engine probe (``_engine_probe``, on by
# default, ``engine_probe=False`` / ``--no-engine-probe`` turns it off) for questions whose preload looked up a card.
# v13 (2026-11-26): no prompt text change beyond this stamp; adds the restriction check (``_verify_answer``, on by
# default, ``verify_restrictions=False`` / ``--no-verify-restrictions`` turns it off).
# v14 (2026-12-02): the probe prompt gains placement rules and one worked example, and engine_scenario normalizes
# single-reading slips (``engine_scenario.normalize``): in the v13 Mac runs all 68 probe scenarios were rejected.
# v15 (2026-12-02): no prompt text change; the probe reads made-up card slugs as the card the preload looked up, or
# an unnamed field Unit as a plain stand-in Unit (``engine_scenario.snap_slugs``), and a player whose play needs
# paying gets 10 eddies when the setup gives none. Replaying the 216 recorded v13/v14 probe calls: see the PR.
# v16 (2026-12-03): the probe offers ``engine_try`` (``engine_template.py``) instead of engine_scenario: the model
# names the play, the acting card and its target, and code lays out the board. The probe prompt is rewritten for it.
# v17 (2026-12-03): no prompt text change beyond this stamp; ``engine_template.build`` no longer adds the same Gig die
# twice on a rival-turn request that targets "gig" (4 of 14 rejected probe calls in the v16 Mac runs).
# v18 (2026-12-04): no prompt text change beyond this stamp; ``engine_try`` runs PLAY of a Legend as CALL and, with Go
# Solo, as GO_SOLO, and reports both under ``read_as`` (8 rejected calls per arm in the 2026-12-04 runs, 5 questions).
# v19 (2026-12-04): no prompt text change beyond this stamp; the preload also sends up to three short rules beside a
# search hit (``preload.implied_rules`` kind ``sibling``): three never-answered rules questions missed their rule
# while the search found its neighbour (docs/preload-sibling-rules-2026-12-04.md).
# v20 (2026-12-04): no prompt text change beyond this stamp; sibling rules are off by default again, so the preload
# sends what v18 sent. In the v18 against v19 runs they cost 7 mixed points and 1 official point
# (docs/preload-sibling-quiz-2026-12-04.md).
# v21 (2026-12-05): optional seeded sampling for the answer stage, and run_voted_turn (the majority of several
# seeded answers). Qwen3's model card advises against greedy decoding in thinking mode. Default runs stay greedy
# and unchanged apart from this stamp. See docs/answer-voting-2026-12-05.md.
# v22 (2026-12-06): a no-thinking research step after the engine probe offers search_rules or get_rule once and
# injects only rules not already sent (at most 3); --no-research turns it off. Cody asked for the 8B to research
# like the 27B (docs/larger-models-2026-12-05.md).
# v23 (2026-12-06): no prompt text change beyond this stamp; the research step is off by default
# (DEFAULT_RESEARCH), so a default turn sends what v21 sent. In the v22 batch it gained 2 questions and lost 3
# (docs/research-step-results-2026-12-06.md). --research turns it on.
# v24 (2026-12-11): default model is the Qwen3.8-27B 8-bit and thinking steps get 8192 tokens. Cody: maximum correct answers matter more than speed; the 27B 8-bit scored 54/60 and 33/37 on v21 (docs/larger-models-2026-12-05.md).
ASSISTANT_PROMPT_VERSION = "assistant-chat-v24"
MAX_TOOL_CALLS = 6
MAX_TOOL_CALLS_LIMIT = 16           # the most a run may allow (scripts/eval_assistant.py --max-tool-calls)
MAX_TOKENS_LIMIT = 16384            # per model step; same as scripts/mlx_chat_worker.py (see the docstring)
DEFAULT_MAX_TOKENS = 1024           # per model step, thinking off
DEFAULT_THINKING_MAX_TOKENS = 8192  # per model step, thinking on (see the module docstring)
DEFAULT_THINKING = True
DEFAULT_PRELOAD = True
DEFAULT_ENGINE_PROBE = True
DEFAULT_RESEARCH = False  # v23: off; see docs/research-step-results-2026-12-06.md
PROBE_MAX_TOKENS = 1024  # the probe step runs with thinking off
PROBE_ATTEMPTS = 2       # a rejected scenario goes back to the model once with its error
PROBE_TOOL = "engine_try"
PROBE_PROMPT = ("Before you answer, test this on the game engine. Call engine_try once with the play the question is "
                "about: play (ATTACK, PLAY, CALL, GO_SOLO, BLOCK, ACTIVATE or SELL), card (the slug of your card that "
                "does it, from the card lookups above), and target (the slug of the card it acts on, or \"gig\"). Add "
                "turn \"rival\" if it happens on the rival's turn, spent for cards that start spent, and also for other "
                "cards the situation needs. Example: {\"play\": \"ATTACK\", \"card\": \"<your-unit>\", \"target\": "
                "\"<rival-unit>\"}. If the question is not about what a card or a play does in a situation, reply with "
                "the single word NONE.")
RESEARCH_TOOLS = ("search_rules", "get_rule")
RESEARCH_MAX_TOKENS = 512
RESEARCH_K = 5
RESEARCH_KEEP = 3
RESEARCH_PROMPT = (
    "Before you answer, check whether the rules above decide this question. They were found by searching with "
    "the question's own words, so a rule written in other terms may be missing. If one may be missing, make one "
    "call: search_rules with a short query in rules terms (the game action, step, zone or keyword the answer "
    "turns on, not the question's wording), or get_rule for a rule id that a rule above refers to. If the rules "
    "above already decide it, reply NONE.")
DEFAULT_VERIFY_RESTRICTIONS = True
RESTRICTION_RE = re.compile(r"\b(?:cannot|can't|can not|may not|must not|not allowed|isn't allowed|is not able|"
                            r"isn't able|unable|never)\b|^\W*no\b", re.I | re.M)
VERIFY_PROMPT = ("Check your answer before it is final. It says something cannot or must not happen. For each such "
                 "restriction, find the exact rule or card sentence in the tool results above that states it, and "
                 "check that the sentence applies to this exact situation: the same card type, area, player, timing "
                 "and state the question describes. A rule about a different case does not apply, and a sentence "
                 "that only says what a card can do is not a restriction. If every restriction is backed by a "
                 "sentence that applies, repeat your answer. If not, correct it. Reply with your final answer only, "
                 "in the same format as before.")
SOURCE_KEYS = ("card_slugs", "rule_ids", "errata_ids", "deck_ids", "chunk_ids")


# General on purpose: it names no card and no quiz question (scripts/test_assistant_prompt.py checks both).
ANSWERING_GUIDANCE = """How to answer:
- The rules are permissive: something is allowed unless a rule or card text forbids it or a cost can't be paid. "No rule explicitly permits it" is not a reason to answer No.
- To judge a statement true or false, first decide whether the statement as written, including any "not" or "may not", is true; pick Yes only if it is true. State that conclusion in one line just before your final answer line.
- Only a cost (text before a colon, or "pay ...") can stop an effect from being used. Effect text that can't fully happen resolves as much as possible (2.4, 10.10). "You may" parts are optional.
- Numbered sub-steps of a rule happen in their numbered order.
- When two retrieved rules seem to conflict, the more specific one wins, and card text beats the rules (2.5). Check every preloaded rule before answering, not only the first.
- If the preloaded rules don't settle it, call search_rules or get_rule before answering."""

# v8: general on purpose, like the guidance above (scripts/test_assistant_prompt.py checks it names no card).
ENGINE_GUIDANCE = ("- For whether a play can be made, engine_check shows what the game engine offered in real positions. "
                   "Give its verdict and a position id; never call a play legal that it did not offer. "
                   "Its facts_that_split are hints, not rules.")


# v9: general on purpose too (it names no card).
SCENARIO_GUIDANCE = ("- For what a card's effect does in a specific situation, build that situation with engine_scenario "
                     "and play the steps; answer from its changes and offers and say the engine showed it. "
                     "If it stops, fix the setup or steps from its message.")


def system_prompt(max_tool_calls: int = MAX_TOOL_CALLS, engine_check: bool = True,
                  engine_scenario: bool = True) -> str:
    """The system prompt stating ``max_tool_calls``; at the defaults it is exactly ``SYSTEM_PROMPT``.

    ``engine_check=False`` leaves out ENGINE_GUIDANCE and ``engine_scenario=False`` SCENARIO_GUIDANCE, for runs
    without those tools (``run_turn``)."""
    engine_line = (f"\n{ENGINE_GUIDANCE}" if engine_check else "") + (f"\n{SCENARIO_GUIDANCE}" if engine_scenario else "")
    return f"""You answer questions about Cyberpunk TCG, a card game that launched in 2026 and is in open beta. You know nothing true about it: anything you seem to remember is wrong or invented.
Warning: some terms here are the reverse of other card games. In these rules an attack spends a friendly ready Unit (rule 9.1), and a spent rival Unit is a valid attack target (rule 9.3.2.1). Where the rules text and your expectations differ, the rules text is right.

- Answer only from tool results in this conversation, including the ones looked up before you were asked.
- If no tool result is relevant, say the snapshot does not cover it. Do not guess.
- Tournament procedure, penalties, deck registration, event policy: use the Tournament Rules (TR 3.4.2), cite them. Anything in neither is not covered.
- Cite rule numbers (rule 9.3.2.1) and card slugs in backticks (`v-streetkid`).
- A card's identity is its slug; several cards share a name. If find_card says ambiguous, ask which card or answer for each.
- Errata override printed card text.
- Give a pasted deck list to parse_deck first. Label strategy as judgment.
- At most {max_tool_calls} tool calls per question. Keep the answer short.

{golden_rules.snapshot_block()}

{ANSWERING_GUIDANCE}{engine_line}

Snapshot {RULES_VERSION}, TR {TOURNAMENT_RULES_VERSION}. Prompt {ASSISTANT_PROMPT_VERSION}."""


SYSTEM_PROMPT = system_prompt(MAX_TOOL_CALLS)


def default_max_tokens(enable_thinking: bool) -> int:
    return DEFAULT_THINKING_MAX_TOKENS if enable_thinking else DEFAULT_MAX_TOKENS


def disabled_tools(engine_check: bool = True, engine_scenario: bool = True) -> set[str]:
    return {name for name, on in (("engine_check", engine_check), ("engine_scenario", engine_scenario)) if not on}


def active_tool_specs(engine_check: bool = True, engine_scenario: bool = True) -> list[dict]:
    """The tool specs a turn offers: all of them, or all but the engine tools switched off."""
    off = disabled_tools(engine_check, engine_scenario)
    return [s for s in tool_specs() if s["function"]["name"] not in off]


def tool_specs_sha256(engine_check: bool = True, engine_scenario: bool = True) -> str:
    """Hash of the tool specs exactly as the model receives them, for run headers."""
    canonical = json.dumps(active_tool_specs(engine_check, engine_scenario), ensure_ascii=False, sort_keys=True,
                           separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


THINK_RE = re.compile(r"<think>(.*?)</think>", re.S)
TOOL_CALL_RE = re.compile(r"<tool_call>(.*?)</tool_call>", re.S)
XML_FUNCTION_OPEN_RE = re.compile(r"<function=([^<>\n]*)>")
XML_PARAMETER_OPEN_RE = re.compile(r"<parameter=([^<>\n]*)>")
XML_FUNCTION_CLOSE, XML_PARAMETER_CLOSE = "</function>", "</parameter>"
JSON_CALL_HINT = "<tool_call>{\"name\": <tool>, \"arguments\": {...}}</tool_call>"
XML_CALL_HINT = "<tool_call>\n<function=<tool>>\n<parameter=<name>>\n<value>\n</parameter>\n</function>\n</tool_call>"


def cap_message(max_tool_calls: int = MAX_TOOL_CALLS) -> str:
    return (f"Stopped: the model asked for more than {max_tool_calls} tool calls for one question, so this turn "
            "has no answer. The tool results so far are in the trace. Try a narrower question.")


CAP_MESSAGE = cap_message(MAX_TOOL_CALLS)
EMPTY_MESSAGE = "The model returned no answer text."


class ChatModel(Protocol):
    async def generate(self, messages: list[dict], tools: list[dict], *, max_tokens: int,
                       enable_thinking: bool, sampling: dict | None = None) -> dict: ...


def _sampling_kwargs(sampling: dict | None) -> dict:
    """Pass `sampling` to a model only when it is set, so models without the keyword keep working."""
    return {} if sampling is None else {"sampling": sampling}


@dataclass
class ToolCall:
    """One parsed ``<tool_call>`` block; ``error`` is set when it must not run.

    ``format`` is the form the block was written in: ``"json"`` or ``"xml"``.
    """
    name: str | None
    arguments: Any
    raw: str
    error: str | None = None
    format: str = "json"


@dataclass
class TurnResult:
    ok: bool
    answer: str
    stop_reason: str
    trace: list[dict] = field(default_factory=list)
    tool_calls: int = 0
    sources: dict = field(default_factory=lambda: {k: [] for k in SOURCE_KEYS})
    elapsed_ms: float = 0.0
    error: str | None = None
    preload: bool = False
    auto_calls: int = 0
    probe_calls: int = 0
    research_calls: int = 0
    revised: bool = False  # the restriction check changed the answer text
    max_tokens: int = DEFAULT_MAX_TOKENS

    def to_dict(self) -> dict:
        return {"ok": self.ok, "answer": self.answer, "stopReason": self.stop_reason, "error": self.error,
                "toolCalls": self.tool_calls, "autoToolCalls": self.auto_calls, "probeCalls": self.probe_calls,
                "researchCalls": self.research_calls,
                "revised": self.revised,
                "preload": self.preload,
                "maxTokens": self.max_tokens, "sources": self.sources, "trace": self.trace,
                "elapsedMs": self.elapsed_ms, "promptVersion": ASSISTANT_PROMPT_VERSION,
                "rulesVersion": RULES_VERSION, "tournamentRulesVersion": TOURNAMENT_RULES_VERSION}


def split_thinking(text: str) -> tuple[str | None, str]:
    """(thinking, the rest). Handles a closed block, a bare ``</think>`` and an unclosed ``<think>``."""
    thoughts = [m.strip() for m in THINK_RE.findall(text)]
    rest = THINK_RE.sub("", text)
    if "</think>" in rest:  # The template opened <think> in the prompt; only the close was generated.
        before, _, rest = rest.partition("</think>")
        thoughts.insert(0, before.replace("<think>", "").strip())
    if "<think>" in rest:  # Cut off mid-thought: everything after the open is thinking.
        rest, _, tail = rest.partition("<think>")
        thoughts.append(tail.strip())
    thinking = "\n\n".join(t for t in thoughts if t)
    return (thinking or None), rest


def parse_tool_calls(text: str) -> tuple[list[ToolCall], str]:
    """Tool calls in ``text`` (thinking already removed) and the text outside them.

    Strict: each block must be one JSON object with a string ``name`` and an
    object ``arguments``, and nothing else, or one XML ``<function=NAME>``
    element (``_parse_xml_block``); the form is read per block, so one reply
    may mix them. An unclosed ``<tool_call>`` is a
    malformed call too, so a truncated call is reported, never half-run.
    """
    calls = []
    for match in TOOL_CALL_RE.finditer(text):
        calls.append(_parse_block(match.group(1)))
    rest = TOOL_CALL_RE.sub("", text)
    if "<tool_call>" in rest:
        rest, _, tail = rest.partition("<tool_call>")
        tail = tail.strip()
        form = "xml" if not tail.startswith("{") and XML_FUNCTION_OPEN_RE.search(tail) else "json"
        calls.append(ToolCall(None, None, tail, "unclosed <tool_call> block (output cut off?)", form))
    return calls, rest.replace("</tool_call>", "").strip()


def _parse_block(raw: str) -> ToolCall:
    raw = raw.strip()
    if not raw.startswith("{") and XML_FUNCTION_OPEN_RE.search(raw):
        return _parse_xml_block(raw)
    return _parse_json_block(raw)


def _parse_json_block(raw: str) -> ToolCall:
    try:
        value = json.loads(raw)
    except (ValueError, RecursionError) as exc:
        return ToolCall(None, None, raw, f"tool call is not valid JSON: {exc}")
    if not isinstance(value, dict):
        return ToolCall(None, None, raw, "tool call must be a JSON object")
    name, arguments = value.get("name"), value.get("arguments", {})
    extra = sorted(set(value) - {"name", "arguments"})
    if not isinstance(name, str) or not name:
        return ToolCall(None, arguments, raw, "tool call needs a string 'name'")
    if not isinstance(arguments, dict):
        return ToolCall(name, arguments, raw, "tool call 'arguments' must be a JSON object")
    if extra:
        return ToolCall(name, arguments, raw, f"tool call has unexpected keys: {', '.join(extra)}")
    return ToolCall(name, arguments, raw)


def _xml_error(raw: str, message: str, name: str | None = None, arguments: Any = None) -> ToolCall:
    return ToolCall(name, arguments, raw, message, "xml")


def _strip_template_newlines(text: str) -> str:
    """Drop the one newline the template writes after ``<parameter=K>`` and the one before ``</parameter>``."""
    if text.startswith("\n"):
        text = text[1:]
    if text.endswith("\n"):
        text = text[:-1]
    return text


def _parse_xml_block(raw: str) -> ToolCall:
    """One XML-form block (``raw`` already stripped): exactly one ``<function=NAME>`` element, nothing around it.

    Parameters are converted with the tool's own schema from ``TOOLS``, the way
    the chat template rendered them: a string-typed parameter is its raw text
    (less the template's one leading and one trailing newline); any other type
    is JSON. A value that does not parse, or parses to the wrong type, an
    unknown function or parameter, a repeated parameter and any text outside
    the elements are errors. Range, length, pattern and required-argument
    checks stay with ``call_tool``, exactly as for a JSON call.
    """
    opened = XML_FUNCTION_OPEN_RE.match(raw)
    if opened is None:
        return _xml_error(raw, "tool call has text before <function=...>")
    if not raw.endswith(XML_FUNCTION_CLOSE):
        return _xml_error(raw, "tool call must end with </function> and have nothing after it")
    name = opened.group(1)
    tool = TOOLS.get(name)
    if tool is None:
        return _xml_error(raw, f"unknown function {name!r}", name)
    props = tool.parameters.get("properties", {})
    body = raw[opened.end():len(raw) - len(XML_FUNCTION_CLOSE)]
    texts: dict[str, str] = {}
    pos = 0
    while True:
        while pos < len(body) and body[pos].isspace():
            pos += 1
        if pos == len(body):
            break
        param = XML_PARAMETER_OPEN_RE.match(body, pos)
        if param is None:
            return _xml_error(raw, f"unexpected text inside <function={name}>: {body[pos:pos + 40]!r}", name)
        key = param.group(1)
        end = body.find(XML_PARAMETER_CLOSE, param.end())
        if end < 0:
            return _xml_error(raw, f"<parameter={key}> is not closed", name)
        if key in texts:
            return _xml_error(raw, f"parameter {key!r} given twice", name)
        texts[key] = _strip_template_newlines(body[param.end():end])
        pos = end + len(XML_PARAMETER_CLOSE)
    arguments: dict[str, Any] = {}
    for key, text in texts.items():
        spec = props.get(key)
        if spec is None:
            allowed = ", ".join(props) or "none"
            return _xml_error(raw, f"unknown parameter {key!r} for {name} (allowed: {allowed})", name, texts)
        if spec.get("type") == "string":
            arguments[key] = text
            continue
        try:
            value = json.loads(text)
        except (ValueError, RecursionError) as exc:
            return _xml_error(raw, f"parameter {key!r} is not valid JSON for type {spec.get('type')}: {exc}",
                              name, texts)
        if validate_args({"properties": {key: {"type": spec["type"]}}}, {key: value}):
            return _xml_error(raw, f"parameter {key!r} must be of type {spec['type']}", name, texts)
        arguments[key] = value
    return ToolCall(name, arguments, raw, None, "xml")


def summarize_result(result: dict, limit: int = 160) -> str:
    """A one-line, tool-agnostic summary for the trace."""
    if not result.get("ok"):
        text = f"{result.get('error_kind', 'error')}: {result.get('error', '')}"
    else:
        parts = []
        body = result.get("result") or {}
        if isinstance(body, dict) and isinstance(body.get("count"), int):
            parts.append(f"{body['count']} found")
        if isinstance(body, dict) and body.get("ambiguous") is True:
            parts.append("ambiguous")
        sources = result.get("sources") or {}
        for key, label in (("card_slugs", "cards"), ("rule_ids", "rules"), ("errata_ids", "errata"),
                           ("deck_ids", "decks")):
            values = sources.get(key) or []
            if values:
                shown = ", ".join(values[:4]) + (f" (+{len(values) - 4})" if len(values) > 4 else "")
                parts.append(f"{label}: {shown}")
        text = "; ".join(parts) or "ok"
    return text if len(text) <= limit else text[:limit - 1] + "…"


def _tool_error(name: str | None, kind: str, message: str) -> dict:
    return {"ok": False, "tool": name, "error": message, "error_kind": kind, "rules_version": RULES_VERSION,
            "tournament_rules_version": TOURNAMENT_RULES_VERSION, "sources": {k: [] for k in SOURCE_KEYS}}


def _assistant_message(content: str, calls: list[ToolCall]) -> dict:
    """The assistant step as the chat template expects it: well-formed calls as ``tool_calls``.

    A malformed block cannot be a structured call, so its raw text stays in the
    content where the model can see what it wrote next to the error.
    """
    good = [c for c in calls if c.error is None]
    bad = [c for c in calls if c.error is not None]
    text = "\n".join([content] + [f"<tool_call>\n{c.raw}\n</tool_call>" for c in bad]).strip()
    message = {"role": "assistant", "content": text}
    if good:
        message["tool_calls"] = [{"type": "function", "function": {"name": c.name, "arguments": c.arguments}}
                                 for c in good]
    return message


def refused_message(max_tool_calls: int = MAX_TOOL_CALLS) -> str:
    return (f"Not run: this question has used all {max_tool_calls} tool calls. Answer from the tool results you "
            "already have.")


def _refused_step(call: ToolCall) -> dict:
    return {"kind": "tool", "tool": call.name, "arguments": call.arguments, "ok": False,
            "errorKind": "cap_exceeded", "summary": "not run: tool-call cap reached",
            "sources": {k: [] for k in SOURCE_KEYS}, "elapsedMs": 0.0}


# The prompt guard ---------------------------------------------------------------------------

CHARS_PER_TOKEN = 3.0  # a conservative estimate until the worker reports a real count (see PromptGuard)
DROPPED_NOTE = ("This earlier tool result ({chars} characters) was removed so the conversation fits the model's "
                "context. Call the tool again if you need it.")


def _message_chars(messages: list[dict], specs: list[dict]) -> int:
    """Characters of what the template renders: every message's content and tool calls, and the specs."""
    total = len(json.dumps(specs, ensure_ascii=False))
    for message in messages:
        total += len(message.get("content") or "") + 16  # role markers
        for call in message.get("tool_calls") or ():
            total += len(json.dumps(call, ensure_ascii=False))
    return total


class PromptGuard:
    """Keeps each model step's prompt under the worker's token cap by dropping the oldest tool results.

    ``limit`` is the cap (None: unknown, so only a worker refusal triggers
    dropping). The estimate is characters divided by a characters-per-token
    ratio: ``CHARS_PER_TOKEN`` (3.0, below what English prose and JSON
    tokenise to) until a model step reports ``promptTokens`` for a prompt of
    known size, then the smaller of the two. A refusal (``prompt_too_large``
    with the real ``promptTokens``) recalibrates the ratio from that exact
    count, takes the worker's ``maxPromptTokens`` as the limit when it gives
    one, and drops at least one more result.

    Only ``role: tool`` messages before the last assistant message are
    dropped, oldest first (the preload's results are the oldest); each keeps
    its place with a short note in place of its content, so the call it
    answers still has a result. The system prompt, the history, the question,
    the model's own messages and the latest tool results are never touched.
    """

    def __init__(self, limit: int | None, specs: list[dict]):
        self.limit = limit
        self.specs = specs
        self.ratio = CHARS_PER_TOKEN
        self.dropped: set[int] = set()  # message indices already replaced by a note (messages only grow)

    def estimate(self, messages: list[dict]) -> int:
        return math.ceil(_message_chars(messages, self.specs) / self.ratio)

    def observe(self, messages: list[dict], reply: dict) -> None:
        tokens = reply.get("promptTokens")
        if isinstance(tokens, int) and not isinstance(tokens, bool) and tokens > 0:
            self.ratio = min(self.ratio, _message_chars(messages, self.specs) / tokens)

    def _droppable(self, messages: list[dict]) -> list[int]:
        last_assistant = max((i for i, m in enumerate(messages) if m["role"] == "assistant"), default=-1)
        return [i for i, m in enumerate(messages[:last_assistant]) if m["role"] == "tool" and i not in self.dropped]

    def _drop(self, messages: list[dict], index: int) -> dict:
        message = messages[index]
        content = message["content"]
        try:
            tool = json.loads(content).get("tool")
        except (ValueError, AttributeError):
            tool = None
        self.dropped.add(index)
        messages[index] = {"role": "tool", "content": json.dumps(
            {"ok": False, "tool": tool, "error_kind": "dropped_for_context",
             "error": DROPPED_NOTE.format(chars=len(content))}, ensure_ascii=False, separators=(",", ":"))}
        return {"message": index, "tool": tool, "chars": len(content)}

    def _shrink(self, messages: list[dict], reason: str, at_least_one: bool) -> dict:
        before = self.estimate(messages)
        dropped = []
        for index in self._droppable(messages):
            over = self.limit is not None and self.estimate(messages) > self.limit
            if not over and (dropped or not at_least_one):
                break
            dropped.append(self._drop(messages, index))
        after = self.estimate(messages)
        fits = (self.limit is None or after <= self.limit) and (dropped or not at_least_one)
        return {"kind": "context", "ok": bool(fits), "action": "dropped" if dropped else "full", "reason": reason,
                "dropped": dropped, "estimatedTokens": before, "estimatedTokensAfter": after, "limit": self.limit}

    def fit(self, messages: list[dict]) -> dict | None:
        """A trace step when the estimate was over the cap (what was dropped), else None.

        The step is always ``ok``: the estimate is deliberately pessimistic, so
        a prompt still estimated over the cap with nothing left to drop
        (``action: "kept"``) goes to the worker anyway, whose exact count
        decides; only its refusal with nothing left to drop ends the turn.
        """
        if self.limit is None or self.estimate(messages) <= self.limit:
            return None
        step = self._shrink(messages, "estimate", at_least_one=False)
        return {**step, "ok": True, "action": "dropped" if step["dropped"] else "kept"}

    def refused(self, messages: list[dict], reply: dict) -> dict:
        tokens, limit = reply.get("promptTokens"), reply.get("maxPromptTokens")
        if isinstance(limit, int) and not isinstance(limit, bool) and limit > 0:
            self.limit = limit
        if isinstance(tokens, int) and not isinstance(tokens, bool) and tokens > 0:
            self.ratio = min(self.ratio, _message_chars(messages, self.specs) / tokens)
        return self._shrink(messages, "worker_refused", at_least_one=True)


DECK_CONTEXT_OPEN, DECK_CONTEXT_CLOSE = "<loaded_deck>", "</loaded_deck>"


def deck_context(deck: dict) -> str:
    """The loaded deck as a labelled block: one JSON object whose ``deck`` value goes straight into deck tools."""
    payload = json.dumps({"deck": deck}, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    return ("Loaded deck: the user loaded this deck in the deck panel for this chat. It may or may not be what "
            "the question is about.\n"
            f"{DECK_CONTEXT_OPEN}\n{payload}\n{DECK_CONTEXT_CLOSE}\n"
            "To use it, pass the value of \"deck\" above unchanged as the deck argument of check_deck, "
            "deck_profile, similar_decks or archetype_of. It holds card slugs and quantities only; card facts "
            "still come from get_card.")


def build_messages(history: list[dict], user_message: str, deck: dict | None = None, *,
                   max_tool_calls: int = MAX_TOOL_CALLS, engine_check: bool = True,
                   engine_scenario: bool = True) -> list[dict]:
    prompt = system_prompt(max_tool_calls, engine_check, engine_scenario)
    system = prompt if deck is None else f"{prompt}\n\n{deck_context(deck)}"
    return [{"role": "system", "content": system}, *history, {"role": "user", "content": user_message}]


async def _engine_probe(messages: list[dict], model: ChatModel, add, collect, turn: TurnResult,
                        prefer: list[str] | None = None) -> None:
    """The engine probe (see the module docstring); appends to ``messages`` only a successful report. ``prefer``:
    the cards the preload looked up, which an unknown slug in the call is read as (``engine_scenario.snap_slugs``)."""
    from games.cyberpunk.assistant.tools import PROBE_TOOLS

    specs = [PROBE_TOOLS[PROBE_TOOL].spec()]
    probe = list(messages) + [{"role": "user", "content": PROBE_PROMPT}]
    for _ in range(PROBE_ATTEMPTS):
        reply = await model.generate(probe, specs, max_tokens=PROBE_MAX_TOKENS, enable_thinking=False)
        if not isinstance(reply, dict) or reply.get("ok") is not True or not isinstance(reply.get("text"), str):
            error = reply.get("error", "model_error") if isinstance(reply, dict) else "model_error"
            add({"kind": "model", "probe": True, "ok": False, "error": error})
            return
        _, body = split_thinking(reply["text"])
        calls, content = parse_tool_calls(body)
        add({"kind": "model", "probe": True, "ok": True, "toolCallsRequested": len(calls),
             "finishReason": reply.get("finishReason"), "promptTokens": reply.get("promptTokens"),
             "generationTokens": reply.get("generationTokens"), "elapsedMs": reply.get("elapsedMs")})
        call = next((c for c in calls if c.error is not None or c.name == PROBE_TOOL), None)
        if call is None:  # NONE, prose or another tool: nothing joins the conversation
            return
        turn.probe_calls += 1
        tool_started = time.monotonic()
        if call.error is not None:
            hint = XML_CALL_HINT if call.format == "xml" else JSON_CALL_HINT
            result = _tool_error(call.name, "malformed_tool_call", f"{call.error}. Write {hint} with {PROBE_TOOL}.")
        else:
            arguments, snaps = _snapped(call.arguments, prefer or [])
            result = call_tool(call.name, arguments)  # validates; bad args never run
            if snaps and result.get("ok") and isinstance(result.get("result"), dict):
                result["result"]["adjusted"] = snaps + list(result["result"].get("adjusted") or [])
            elif snaps and not result.get("ok"):
                result["error"] = f"{result.get('error')} (after reading {'; '.join(snaps)})"
        sources = result.get("sources") or {}
        entry = {"kind": "tool", "probe": True, "tool": call.name, "arguments": call.arguments,
                 "ok": bool(result.get("ok")), "errorKind": result.get("error_kind"), "error": result.get("error"),
                 "summary": summarize_result(result),
                 "sources": {k: list(sources.get(k) or []) for k in SOURCE_KEYS},
                 "result": result.get("result") if result.get("ok") else None,
                 "elapsedMs": round((time.monotonic() - tool_started) * 1000, 2)}
        if call.format != "json":
            entry["callFormat"] = call.format
        add(entry)
        payload = {"role": "tool", "content": json.dumps(result, ensure_ascii=False, separators=(",", ":"))}
        if result.get("ok"):
            collect(sources)
            messages.extend([_assistant_message("", [call]), payload])
            return
        probe = probe + [_assistant_message(content, [call]), payload]


async def _research(messages: list[dict], model: ChatModel, add, collect, turn: TurnResult) -> None:
    """The research step (see ``RESEARCH_PROMPT``); appends to ``messages`` only rules not already sent."""
    from games.cyberpunk.assistant.preload import fit_result
    from games.cyberpunk.assistant.tools import tool_specs as _specs

    specs = [s for s in _specs() if s["function"]["name"] in RESEARCH_TOOLS]
    probe = list(messages) + [{"role": "user", "content": RESEARCH_PROMPT}]
    reply = await model.generate(probe, specs, max_tokens=RESEARCH_MAX_TOKENS, enable_thinking=False)
    if not isinstance(reply, dict) or reply.get("ok") is not True or not isinstance(reply.get("text"), str):
        error = reply.get("error", "model_error") if isinstance(reply, dict) else "model_error"
        add({"kind": "model", "research": True, "ok": False, "error": error})
        return
    _, body = split_thinking(reply["text"])
    calls, _content = parse_tool_calls(body)
    add({"kind": "model", "research": True, "ok": True, "toolCallsRequested": len(calls),
         "finishReason": reply.get("finishReason"), "promptTokens": reply.get("promptTokens"),
         "generationTokens": reply.get("generationTokens"), "elapsedMs": reply.get("elapsedMs")})
    if not calls:  # NONE or prose: nothing joins the conversation
        return
    call = calls[0]
    turn.research_calls += 1
    tool_started = time.monotonic()
    if call.error is not None:
        hint = XML_CALL_HINT if call.format == "xml" else JSON_CALL_HINT
        result = _tool_error(call.name, "malformed_tool_call",
                             f"{call.error}. Write {hint} with one of: {', '.join(RESEARCH_TOOLS)}.")
    elif call.name not in RESEARCH_TOOLS:
        result = _tool_error(call.name, "unknown_tool",
                             f"No tool named {call.name!r}. Tools: {', '.join(RESEARCH_TOOLS)}.")
    else:
        arguments = dict(call.arguments) if isinstance(call.arguments, dict) else call.arguments
        if call.name == "search_rules" and isinstance(arguments, dict):
            arguments["k"] = RESEARCH_K
        result = call_tool(call.name, arguments)
    sent_ids = {i for s in turn.trace if s.get("kind") == "tool" and s.get("sent", s.get("ok"))
                for i in (s.get("sources") or {}).get("rule_ids", [])}
    sent_chunks = {i for s in turn.trace if s.get("kind") == "tool" and s.get("sent", s.get("ok"))
                   for i in (s.get("sources") or {}).get("chunk_ids", [])}
    note = None
    if result.get("ok") and isinstance(result.get("result"), dict):
        body_result = result["result"]
        if call.name == "search_rules":
            fresh = [r for r in body_result.get("results") or []
                     if not (r.get("rule_ids") and all(i in sent_ids for i in r["rule_ids"]))
                     and r.get("chunk_id") not in sent_chunks][:RESEARCH_KEEP]
            body_result["results"] = fresh
            body_result["k"] = len(fresh)
            result["sources"] = {
                "card_slugs": list(dict.fromkeys(r["card_slug"] for r in fresh if r.get("card_slug"))),
                "rule_ids": list(dict.fromkeys(i for r in fresh for i in r.get("rule_ids") or [])),
                "errata_ids": [r["chunk_id"] for r in fresh if str(r.get("chunk_id")).startswith("errata:")],
                "deck_ids": [], "chunk_ids": [r["chunk_id"] for r in fresh]}
            empty = not fresh
        else:
            empty = str((body_result.get("rule") or {}).get("id")) in sent_ids
        if empty:
            note = "research: nothing new"
    sources = result.get("sources") or {}
    entry = {"kind": "tool", "research": True, "tool": call.name, "arguments": call.arguments,
             "ok": bool(result.get("ok")), "errorKind": result.get("error_kind"), "error": result.get("error"),
             "summary": note or summarize_result(result),
             "sources": {k: list(sources.get(k) or []) for k in SOURCE_KEYS},
             "result": result.get("result") if result.get("ok") and not note else None,
             "elapsedMs": round((time.monotonic() - tool_started) * 1000, 2)}
    if call.format != "json":
        entry["callFormat"] = call.format
    if not result.get("ok"):
        add(entry)
        return
    content = None
    if note is None:
        content, fit_note, fitted = fit_result(result, DEFAULT_PRELOAD_CHARS)
        entry["sources"] = fitted
        if fit_note:
            entry["contextNote"] = fit_note
    entry["sent"] = content is not None
    if note is not None:
        entry["sources"] = {k: [] for k in SOURCE_KEYS}
    add(entry)
    if content is None:
        return
    collect(entry["sources"])
    messages.extend([_assistant_message("", [call]), {"role": "tool", "content": content}])


def _snapped(arguments: Any, prefer: list[str]) -> tuple[Any, list[str]]:
    """The probe's call with unknown card slugs read as the looked-up cards, and a note per slug read."""
    from games.cyberpunk.assistant import engine_template as et
    from games.cyberpunk.assistant.tools import cards_by_slug

    return et.snap(arguments, cards_by_slug(), prefer)


async def _verify_answer(messages: list[dict], model: ChatModel, add, turn: TurnResult, *, max_tokens: int,
                         enable_thinking: bool, sampling: dict | None = None) -> None:
    """The restriction check (see the module docstring); replaces ``turn.answer`` only with a usable reply."""
    draft = turn.answer
    check = list(messages) + [{"role": "assistant", "content": draft}, {"role": "user", "content": VERIFY_PROMPT}]
    reply = await model.generate(check, [], max_tokens=max_tokens, enable_thinking=enable_thinking,
                                 **_sampling_kwargs(sampling))
    if not isinstance(reply, dict) or reply.get("ok") is not True or not isinstance(reply.get("text"), str):
        error = reply.get("error", "model_error") if isinstance(reply, dict) else "model_error"
        add({"kind": "model", "verify": True, "ok": False, "error": error, "kept": "draft"})
        return
    thinking, body = split_thinking(reply["text"])
    calls, content = parse_tool_calls(body)
    usable = bool(content) and not calls and reply.get("finishReason") != "length"
    add({"kind": "model", "verify": True, "ok": True, "thinking": thinking, "draft": draft,
         "kept": "revision" if usable else "draft", "finishReason": reply.get("finishReason"),
         "promptTokens": reply.get("promptTokens"), "generationTokens": reply.get("generationTokens"),
         "elapsedMs": reply.get("elapsedMs")})
    if usable:
        turn.revised = content != draft
        turn.answer = content


async def run_turn(history: list[dict], user_message: str, model: ChatModel, *,
                   max_tool_calls: int = MAX_TOOL_CALLS, max_tokens: int | None = None,
                   enable_thinking: bool = DEFAULT_THINKING, deck: dict | None = None,
                   preload: bool = DEFAULT_PRELOAD, preload_text: str | None = None,
                   preload_k: int = DEFAULT_PRELOAD_K, preload_chars: int = DEFAULT_PRELOAD_CHARS,
                   preload_cards: list[str] | None = None, max_prompt_tokens: int | None = None,
                   engine_check: bool = True, engine_scenario: bool = True,
                   preload_demos: bool = False, engine_probe: bool = DEFAULT_ENGINE_PROBE,
                   verify_restrictions: bool = DEFAULT_VERIFY_RESTRICTIONS,
                   sampling: dict | None = None, research: bool = DEFAULT_RESEARCH) -> TurnResult:
    """Run one user turn to an answer, an error or the tool-call cap. ``history`` is not modified.

    ``deck`` is the session's loaded deck (see ``deck_context``), or None.
    ``max_tokens`` defaults by thinking (``default_max_tokens``). ``preload``
    runs the automatic context step on ``preload_text`` (default: the message);
    ``preload_cards`` (slugs), when not None, replaces its card-name linking with
    ``get_card`` on exactly those cards (the scorer's linked cards; never set by chat).
    ``max_prompt_tokens`` is the prompt cap the guard keeps to (default: the
    model's ``prompt_token_limit(max_tokens)`` when it has one; see ``PromptGuard``).
    ``engine_check=False`` offers every tool but engine_check, drops its prompt line, and refuses a call
    to it as an unknown tool (the eval's ``--no-engine-check`` arm); ``engine_scenario=False`` does the same for
    engine_scenario (``--no-engine-scenario``). ``preload_demos=True`` adds the preload's card demos
    (``--preload-demos``; off by default since v11). ``engine_probe=False`` skips the engine probe
    (``--no-engine-probe``); it runs only with engine_scenario offered and a card looked up by the preload.
    ``verify_restrictions=False`` skips the restriction check (``--no-verify-restrictions``).
    ``research=True`` runs the research step (``--research``; off by default); it runs only after the preload.
    ``sampling``: sampler settings with a seed (temperature, top_p, top_k, min_p, seed) for the answer stage and the
    restriction check; None keeps greedy decoding. The engine probe and research step always stay greedy.
    """
    started = time.monotonic()
    max_tokens = default_max_tokens(enable_thinking) if max_tokens is None else max_tokens
    messages = build_messages(history, user_message, deck, max_tool_calls=max_tool_calls, engine_check=engine_check,
                              engine_scenario=engine_scenario)
    specs = active_tool_specs(engine_check, engine_scenario)
    off = disabled_tools(engine_check, engine_scenario)
    turn = TurnResult(ok=False, answer="", stop_reason="", preload=preload, max_tokens=max_tokens)
    step = 0

    def add(entry: dict):
        nonlocal step
        step += 1
        turn.trace.append({"step": step, **entry})

    def collect(sources: dict):
        for key in SOURCE_KEYS:
            for value in sources.get(key) or []:
                if value not in turn.sources[key]:
                    turn.sources[key].append(value)

    if preload:
        auto = run_preload(user_message if preload_text is None else preload_text, k=preload_k,
                           budget=preload_chars, cards=preload_cards, demos=preload_demos)
        sent = [a for a in auto if a.sent]
        if sent:
            messages.append({"role": "assistant", "content": "", "tool_calls": [
                {"type": "function", "function": {"name": a.tool, "arguments": a.arguments}} for a in sent]})
            messages.extend({"role": "tool", "content": a.content} for a in sent)
        for a in auto:
            turn.auto_calls += 1
            collect(a.sources)
            result = a.result
            entry = {"kind": "tool", "auto": True, "tool": a.tool, "arguments": a.arguments,
                     "ok": bool(result.get("ok")), "errorKind": result.get("error_kind"), "error": result.get("error"),
                     "summary": summarize_result(result), "sources": a.sources, "link": a.link, "sent": a.sent,
                     "contextChars": len(a.content or ""), "contextNote": a.note,
                     "result": result.get("result") if result.get("ok") else None, "elapsedMs": a.elapsed_ms}
            if a.implied is not None:  # an implied-rule step: what in the data connects it
                entry["implied"] = a.implied
            if a.demo is not None:  # a card demo: the card and the fixed board it was played on
                entry["demo"] = a.demo
            add(entry)

    if engine_probe and engine_scenario and any(
            s.get("kind") == "tool" and s.get("auto") and s.get("tool") == "get_card" and s.get("ok")
            for s in turn.trace):
        looked = [slug for s in turn.trace if s.get("kind") == "tool" and s.get("auto") and s.get("tool") == "get_card"
                  and s.get("ok") for slug in (s.get("sources") or {}).get("card_slugs", [])]
        await _engine_probe(messages, model, add, collect, turn, looked)

    if research and preload:
        await _research(messages, model, add, collect, turn)

    if max_prompt_tokens is None:
        limit_of = getattr(model, "prompt_token_limit", None)
        max_prompt_tokens = limit_of(max_tokens) if callable(limit_of) else None
    guard = PromptGuard(max_prompt_tokens, specs)

    def context_full(estimate: int | None):
        known = f"about {estimate} tokens" if estimate else "the prompt"
        limit = f" of a {guard.limit}-token limit" if guard.limit else ""
        turn.stop_reason = "context_full"
        turn.answer = (f"Stopped: the conversation no longer fits the model's context ({known}{limit}) even with "
                       "every earlier tool result removed, so this turn has no answer. The tool results so far are "
                       "in the trace. Try a narrower question.")

    while True:
        fitted = guard.fit(messages)
        if fitted is not None:
            add(fitted)
        reply = await model.generate(messages, specs, max_tokens=max_tokens, enable_thinking=enable_thinking,
                                     **_sampling_kwargs(sampling))
        if isinstance(reply, dict) and reply.get("error") == "prompt_too_large":
            # The worker counted the real prompt and refused it: learn its size, drop more, ask again.
            add({"kind": "model", "ok": False, "error": "prompt_too_large", "promptTokens": reply.get("promptTokens"),
                 "maxPromptTokens": reply.get("maxPromptTokens")})
            refit = guard.refused(messages, reply)
            add(refit)
            if not refit["ok"]:
                context_full(reply.get("promptTokens") if isinstance(reply.get("promptTokens"), int) else None)
                break
            continue
        if not isinstance(reply, dict) or reply.get("ok") is not True or not isinstance(reply.get("text"), str):
            error = reply.get("error", "model_error") if isinstance(reply, dict) else "model_error"
            add({"kind": "model", "ok": False, "error": error})
            turn.stop_reason, turn.error = "model_error", str(error)
            turn.answer = f"The local model failed ({error}); no answer."
            break
        guard.observe(messages, reply)
        thinking, body = split_thinking(reply["text"])
        calls, content = parse_tool_calls(body)
        add({"kind": "model", "ok": True, "thinking": thinking, "toolCallsRequested": len(calls),
             "finishReason": reply.get("finishReason"), "promptTokens": reply.get("promptTokens"),
             "generationTokens": reply.get("generationTokens"), "elapsedMs": reply.get("elapsedMs")})
        if not calls:
            turn.ok = bool(content)
            turn.answer = content or EMPTY_MESSAGE
            turn.stop_reason = "answer" if content else "empty"
            if content and reply.get("finishReason") == "length":
                turn.answer += "\n\n(The answer was cut off at the token limit.)"
                turn.stop_reason = "length"
            break
        remaining = max_tool_calls - turn.tool_calls
        if remaining <= 0:
            for call in calls:
                add(_refused_step(call))
            turn.stop_reason, turn.answer = "tool_cap", cap_message(max_tool_calls)
            break
        messages.append(_assistant_message(content, calls))
        for position, call in enumerate(calls):
            if position >= remaining:
                # Past the cap: the calls that fit ran, in order; this one is refused and the model told so.
                add(_refused_step(call))
                messages.append({"role": "tool", "content": json.dumps(
                    _tool_error(call.name, "cap_exceeded", refused_message(max_tool_calls)),
                    ensure_ascii=False, separators=(",", ":"))})
                continue
            turn.tool_calls += 1
            tool_started = time.monotonic()
            if call.error is not None:
                hint = XML_CALL_HINT if call.format == "xml" else JSON_CALL_HINT
                result = _tool_error(call.name, "malformed_tool_call",
                                     f"{call.error}. Write {hint} with one of: {', '.join(TOOLS)}.")
            elif call.name in off:
                offered = ", ".join(s["function"]["name"] for s in specs)
                result = _tool_error(call.name, "unknown_tool", f"No tool named {call.name!r}. Tools: {offered}.")
            else:
                result = call_tool(call.name, call.arguments)  # validates; unknown or bad args never run
            elapsed = round((time.monotonic() - tool_started) * 1000, 2)
            sources = result.get("sources") or {}
            if result.get("ok"):
                collect(sources)
            entry = {"kind": "tool", "tool": call.name, "arguments": call.arguments, "ok": bool(result.get("ok")),
                     "errorKind": result.get("error_kind"), "error": result.get("error"),
                     "summary": summarize_result(result),
                     "sources": {k: list(sources.get(k) or []) for k in SOURCE_KEYS},
                     "result": result.get("result") if result.get("ok") else None, "elapsedMs": elapsed}
            if call.format != "json":  # optional: absent for JSON calls, so their traces are unchanged
                entry["callFormat"] = call.format
            add(entry)
            messages.append({"role": "tool", "content": json.dumps(result, ensure_ascii=False,
                                                                   separators=(",", ":"))})
    if verify_restrictions and turn.stop_reason == "answer" and RESTRICTION_RE.search(turn.answer):
        await _verify_answer(messages, model, add, turn, max_tokens=max_tokens, enable_thinking=enable_thinking,
                             sampling=sampling)
    turn.elapsed_ms = round((time.monotonic() - started) * 1000, 2)
    return turn


# Qwen3 model card, thinking mode: "use Temperature=0.6, TopP=0.95, TopK=20, and MinP=0" and "DO NOT use greedy
# decoding". run_voted_turn adds the seed for each vote.
QWEN3_THINKING_SAMPLING = {"temperature": 0.6, "top_p": 0.95, "top_k": 20, "min_p": 0.0}


@dataclass
class VotedTurn:
    """The answer kept by majority over several seeded turns, and what each vote said."""

    turn: TurnResult
    verdict: str | None
    votes: list[dict]


def majority_verdict(verdicts: list[str | None]) -> str | None:
    """The most common verdict that is not None. A tie goes to the verdict given first; None if no vote gave one."""
    counts = collections.Counter(v for v in verdicts if v is not None)
    if not counts:
        return None
    best = max(counts.values())
    return next(v for v in verdicts if v is not None and counts[v] == best)


async def run_voted_turn(history: list[dict], user_message: str, model: ChatModel, *, votes: int, sampling: dict,
                         verdict: Callable[[str], str | None], **turn_kwargs) -> VotedTurn:
    """Run the turn once for each seed 1..votes with the given sampler settings, and keep the majority verdict.

    The preload is code and the engine probe decodes greedily, so every vote starts from the same messages; only the
    answer stage and the restriction check are sampled. The kept turn is the first vote whose verdict won, or vote 1
    when no vote gave a verdict.
    """
    if isinstance(votes, bool) or not isinstance(votes, int) or votes < 1:
        raise ValueError("votes must be a whole number of at least 1")
    if not isinstance(sampling, dict) or "seed" in sampling:
        raise ValueError("sampling must be the sampler settings without a seed; the votes use seeds 1..votes")
    turns = []
    for seed in range(1, votes + 1):
        turns.append(await run_turn(history, user_message, model, sampling={**sampling, "seed": seed}, **turn_kwargs))
    verdicts = [verdict(turn.answer) for turn in turns]
    winner = majority_verdict(verdicts)
    kept = turns[verdicts.index(winner)] if winner is not None else turns[0]
    return VotedTurn(
        turn=kept,
        verdict=winner,
        votes=[
            {"seed": seed, "verdict": v, "stop_reason": t.stop_reason, "elapsed_ms": t.elapsed_ms}
            for seed, (t, v) in enumerate(zip(turns, verdicts), start=1)
        ],
    )
