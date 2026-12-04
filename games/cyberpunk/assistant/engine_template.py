"""Board templates for the engine probe: the model names a play, code builds the board.

Why: in the v13 and v14 Mac runs the 8B wrote full ``engine_scenario`` setups for the probe, and most did not test
the question. Replaying the 216 recorded calls after v15 (PR #120), 168 reached the engine but only 65 played every
step: cards sat in the wrong seat's hand, attack targets were ready, and placeholders stood for unnamed Units. The
engine itself gives the keyed answer on every persistently missed quiz question (the card-audit thread's stage-1
checks), so the gap is the board. With ``engine_try`` the model says only what to try: the play, the card that does
it, its target, and whose turn it is. This module places each card by its type and the play, with the readiness the
play needs, and hands the board to ``engine_scenario.run_for_tool``. The engine still judges everything; this only
lays out the cards.

Seat 0 is always the asking player ("you"), seat 1 the rival.
"""

from __future__ import annotations

from collections.abc import Collection, Mapping
from typing import Any

PLAYS = ("ATTACK", "PLAY", "CALL", "GO_SOLO", "BLOCK", "ACTIVATE", "SELL")
TURNS = ("yours", "rival")
SIDES = ("yours", "rival")
STEP_KIND = {"ATTACK": "DECLARE_ATTACK", "PLAY": "PLAY_CARD", "CALL": "CALL_LEGEND", "GO_SOLO": "GO_SOLO",
             "BLOCK": "DECLARE_BLOCKER", "ACTIVATE": "ACTIVATE_ABILITY", "SELL": "SELL_CARD"}
EDDIES = 10
GIG = {"die": "D6", "value": 3}  # a Gig for an attack at the Gig area to aim at
MAX_ALSO = 6

DESCRIPTION = ("Try one play on the game engine and see what happens. Name the play, the card that does it, and "
               "its target; the engine builds a board with those cards (yours on your side, the target on the "
               "rival's), plays it, and reports what the engine allowed and what changed.")
PARAMETERS = {
    "type": "object",
    "properties": {
        "play": {"type": "string", "enum": list(PLAYS),
                 "description": "ATTACK with a Unit, PLAY a card from hand, CALL a Legend, GO_SOLO a Legend, BLOCK "
                                "an attack, ACTIVATE an ability, or SELL a card."},
        "card": {"type": "string", "description": "Slug of your card that does the play (from the card lookups)."},
        "target": {"type": "string", "description": "Slug of the card it acts on, or \"gig\" for the Gig area."},
        "turn": {"type": "string", "enum": list(TURNS),
                 "description": "Whose turn it is (default yours). On the rival's turn, a rival Unit attacks first."},
        "spent": {"type": "array", "items": {"type": "string"},
                  "description": "Slugs of cards that start spent instead of ready."},
        "also": {"type": "array", "items": {"type": "object", "properties": {
                     "card": {"type": "string"}, "side": {"type": "string", "enum": list(SIDES)}},
                     "required": ["card", "side"], "additionalProperties": False},
                 "description": "Other cards the situation needs, and whose they are."},
    },
    "required": ["play", "card"],
    "additionalProperties": False,
}


class TemplateError(ValueError):
    """A request the template cannot lay out; the message says why."""


def _empty() -> dict:
    return {"field": [], "hand": [], "legends": [], "gigs": []}


def build(args: Mapping[str, Any], types: Mapping[str, str], go_solo: Collection[str], stand_in: str
          ) -> tuple[dict, list[dict], list[str]]:
    """The ``engine_scenario`` setup and steps for one ``engine_try`` request, and notes on what was laid out.

    ``types``: card slug -> UNIT | PROGRAM | GEAR | LEGEND; ``go_solo``: Legends with Go Solo; ``stand_in``: a plain
    Unit used where the play needs one the request does not name (a rival attacker, a Gear's host)."""
    play, card = args.get("play"), args.get("card")
    if play not in PLAYS:
        raise TemplateError(f"play must be one of {list(PLAYS)}")
    if not isinstance(card, str) or card not in types:
        raise TemplateError(f"{card!r} is not a card slug; use a slug from the card lookups")
    target = args.get("target")
    if target is not None and target != "gig" and target not in types:
        raise TemplateError(f"target {target!r} is not a card slug or \"gig\"")
    turn = args.get("turn") or "yours"
    if turn not in TURNS:
        raise TemplateError(f"turn must be one of {list(TURNS)}")
    spent = {s for s in args.get("spent") or [] if isinstance(s, str)}
    also = list(args.get("also") or [])[:MAX_ALSO]
    me, rival = _empty(), _empty()
    seats = {"yours": me, "rival": rival}
    notes: list[str] = []
    placed: set[tuple[str, str]] = set()

    def readiness(slug: str, default: str = "READY") -> str:
        return "SPENT" if slug in spent else default

    def place(slug: str, side: str, *, as_unit: bool = False, unit_ready: str = "READY") -> None:
        if (slug, side) in placed:
            return
        placed.add((slug, side))
        player, kind = seats[side], types[slug]
        if kind == "UNIT" or (kind == "LEGEND" and as_unit):
            player["field"].append({"card": slug, "readiness": readiness(slug, unit_ready)})
        elif kind == "LEGEND":
            player["legends"].append({"card": slug, "face": "UP", "readiness": readiness(slug)})
        else:  # Programs and Gear wait in hand
            player["hand"].append(slug)

    # The acting card, where its play happens from.
    kind = types[card]
    if play == "PLAY" or play == "SELL":
        if kind == "LEGEND":
            raise TemplateError(f"{card} is a Legend: use CALL or GO_SOLO")
        me["hand"].append(card)
        placed.add((card, "yours"))
    elif play in ("CALL", "GO_SOLO"):
        if kind != "LEGEND":
            raise TemplateError(f"{play} needs a Legend; {card} is a {kind.title()}")
        if play == "GO_SOLO" and card not in go_solo:
            notes.append(f"{card} has no Go Solo; the engine will say whether it is offered")
        # Called with CALL from face down; Go Solo is offered for a Called (face-up) Legend, spent or ready.
        me["legends"].append({"card": card, "face": "DOWN" if play == "CALL" else "UP", "readiness": readiness(card)})
        placed.add((card, "yours"))
    elif (play == "ACTIVATE" and kind in ("PROGRAM", "GEAR")) or (kind == "LEGEND" and card not in go_solo):
        place(card, "yours")
    else:  # ATTACK, BLOCK, ACTIVATE with a Unit or a Go Solo Legend on the field
        if kind in ("PROGRAM", "GEAR"):
            raise TemplateError(f"{play} needs a Unit; {card} is a {kind.title()}")
        place(card, "yours", as_unit=True)

    # The target: a rival card, except a Gear's host, which is yours. Only spent Units can be attacked.
    if target == "gig":
        (rival if turn == "yours" else me)["gigs"].append(dict(GIG))
    elif target is not None:
        side = "yours" if types[card] == "GEAR" else "rival"
        default = "SPENT" if play == "ATTACK" else "READY"
        place(target, side, as_unit=target in go_solo, unit_ready=default)
    elif types[card] == "GEAR" and play == "PLAY":
        me["field"].append({"card": stand_in, "readiness": "READY"})
        notes.append(f"added your plain Unit {stand_in} for the Gear to equip")

    for extra in also:
        slug, side = extra.get("card") if isinstance(extra, Mapping) else None, \
            extra.get("side") if isinstance(extra, Mapping) else None
        if not isinstance(slug, str) or slug not in types or side not in SIDES:
            raise TemplateError(f"also entries are {{card: <slug>, side: yours|rival}}; got {extra!r}")
        place(slug, side, as_unit=slug in go_solo)

    steps: list[dict] = []
    if turn == "rival":
        # The rival attacks first, so that your play has the window it would have: a Blocker, a Quick card.
        attacker = {"card": stand_in, "readiness": "READY"}
        rival["field"].append(attacker)
        aim = next((f["card"] for f in me["field"] if f["readiness"] == "SPENT"), None)
        if aim is None and not me["gigs"]:  # a "gig" target already put one there
            me["gigs"].append(dict(GIG))
        steps.append({"kind": "DECLARE_ATTACK", "card": stand_in, "target": aim or "gig"})
        notes.append(f"the rival's plain Unit {stand_in} attacks {aim or 'your Gig'} first")
    step = {"kind": STEP_KIND[play], "card": card}
    if target is not None and play != "BLOCK":
        step["target"] = target
    steps.append(step)

    for seat in (me, rival):
        seat["eddies"] = {"ready": EDDIES, "spent": 0}
    setup = {"activeSeat": 0 if turn == "yours" else 1,
             "players": [{k: v for k, v in p.items() if v or k == "eddies"} for p in (me, rival)]}
    return setup, steps, notes


def run(args: Mapping[str, Any], *, app_root=None) -> dict:
    """Build the board for ``args`` and run it through ``engine_scenario``; the report says what was laid out.

    PLAY of a Legend names no single play: a Legend is Called (flipped face up) or, with Go Solo, put on the field
    as a Unit. Both happened in the v16 and v17 Mac runs, where all such calls were rejected: 4 of 5 questions meant
    Go Solo and 1 meant Call. So the engine runs each reading and the model picks the one its question means."""
    from games.cyberpunk.assistant import engine_scenario as es

    root = es.REPO_ROOT if app_root is None else app_root
    content, _ = es.reviewed_content(root)
    types = {c["id"]: c.get("type") for c in content.get("cards", [])}
    solo = {c["id"] for c in content.get("cards", [])
            if "GO_SOLO" in ((c.get("mechanics") or {}).get("keywords") or [])}
    card = args.get("card")
    if args.get("play") != "PLAY" or types.get(card) != "LEGEND":
        return _run_one(args, types, solo, root)
    plays = ["CALL", "GO_SOLO"] if card in solo else ["CALL"]
    read_as: dict[str, dict] = {}
    failed: list[Exception] = []
    for play in plays:
        try:
            read_as[play] = _run_one({**args, "play": play}, types, solo, root)
        except es.ScenarioError as exc:
            read_as[play] = {"error_kind": exc.kind, "error": str(exc)}
            failed.append(exc)
    if len(failed) == len(plays):
        raise failed[0]
    ways = " and as GO_SOLO (put on the field as a Unit)" if card in solo else ""
    return {"note": f"PLAY names no single play for the Legend {card}: the engine ran it as CALL (flipped face up in "
                    f"the Legend area){ways}. Use the reading the question means.",
            "read_as": read_as}


def _run_one(args: Mapping[str, Any], types: Mapping[str, str], solo: Collection[str], root) -> dict:
    from games.cyberpunk.assistant import engine_scenario as es

    try:
        setup, steps, notes = build(args, types, solo, es.VANILLA_UNITS["BLUE"])
    except TemplateError as exc:
        raise es.ScenarioError("invalid_request", str(exc)) from exc
    result = es.run_for_tool(setup, steps, app_root=root)
    result["board_built"] = {"setup": setup, "steps": steps, "notes": notes}
    return result


def snap(args: Any, known: Mapping[str, Any], prefer: Collection[str] = ()) -> tuple[Any, list[str]]:
    """``args`` with made-up slugs read as the looked-up card they can mean (``engine_scenario.snap_slugs``); a
    made-up target or extra card that means no looked-up card becomes a plain stand-in Unit (``v-ace`` for "a rival
    Unit"). The acting card is never stood in for: the play is about it, so an unknown one stays for the error."""
    from games.cyberpunk.assistant import engine_scenario as es

    if not isinstance(args, Mapping):
        return args, []
    out, notes = dict(args), []
    used = {s for s in (args.get("card"), args.get("target")) if isinstance(s, str) and s in known}

    def read(slug: Any, stand: bool) -> Any:
        if not isinstance(slug, str) or slug in known or slug == "gig":
            return slug
        new = es._snap_one(slug, known, list(prefer), used)
        if new:
            used.add(new)
            notes.append(f"{slug} names no card; read it as {new}")
            return new
        if stand:
            notes.append(f"{slug} names no card; stood in the plain Unit {es.VANILLA_UNITS['BLUE']} for it")
            return es.VANILLA_UNITS["BLUE"]
        return slug

    out["card"] = read(args.get("card"), False)
    if "target" in args:
        out["target"] = read(args.get("target"), True)
    if isinstance(args.get("also"), list):
        out["also"] = [{**a, "card": read(a.get("card"), True)} if isinstance(a, Mapping) else a for a in args["also"]]
    if isinstance(args.get("spent"), list):
        out["spent"] = [read(s, False) for s in args["spent"]]
    return (out, notes) if notes else (args, [])
