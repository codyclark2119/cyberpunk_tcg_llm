#!/usr/bin/env python3
"""Tests for the engine quiz builder (scripts/build_engine_quiz.py).

Why: the quiz is only a trustworthy yardstick if its seeds are kept apart from
everything that trains or prompts the assistant, its rows have one fixed shape,
and its labels come from the engine. So: the reserved seed prefixes are refused;
a tiny real build (one seed, one engine worker) writes well-formed rows with
card slugs from the card data, deterministically, and the engine re-confirms
them; nothing under games/ but the Eval tab's set listing (eval_store.py, which
only the Eval tab imports) and neither training builder mentions the quiz; the
gold leak guard drops nothing, or the test names what it drops; and each class
keeps equal Yes and No. Needs node and installed npm dependencies; no model.
"""

from __future__ import annotations

import argparse
import contextlib
import io
import json
import re
import sys
import tempfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build_engine_quiz as bq  # noqa: E402
from harness.core.io import read_jsonl  # noqa: E402

CTX: dict = {}
ARGS = ["--seeds", "1", "--workers", "1"]


def tiny() -> tuple[bytes, bytes, list[dict], dict]:
    """Two builds into temp dirs; returns the first's bytes, rows and manifest after checking they are identical."""
    if "tiny" not in CTX:
        outs = []
        with tempfile.TemporaryDirectory() as a, tempfile.TemporaryDirectory() as b:
            for d in (a, b):
                assert bq.main(ARGS + ["--out-dir", d]) == 0
                p = Path(d) / "engine-quiz-v1.jsonl"
                outs.append((p.read_bytes(), bq.manifest_path(p).read_bytes()))
                if len(outs) == 1:
                    rows = read_jsonl(p, missing_ok=False)
                    manifest = json.loads(bq.manifest_path(p).read_text(encoding="utf-8"))
        CTX["tiny"] = (outs, rows, manifest)
    return CTX["tiny"]


def test_reserved_prefixes_refused():
    for reserved in bq.RESERVED_PREFIXES:
        for prefix in (reserved, reserved + "-x"):
            try:
                bq.check_prefix(prefix)
            except ValueError:
                continue
            raise AssertionError(f"{prefix} accepted")
    bq.check_prefix("engine-quiz-v1")


def test_tiny_build_row_format():
    from games.cyberpunk.local_match import load_default_setup
    from games.cyberpunk.engine_positions import card_data
    cards = card_data(load_default_setup(REPO_ROOT).content)
    _, rows, _ = tiny()
    assert rows
    for r in rows:
        assert r["id"].startswith("eq-")
        assert r["choices"] == [{"letter": "A", "text": "Yes"}, {"letter": "B", "text": "No"}]
        assert r["correct"] in {"A", "B"}
        assert r["source"] == "engine-quiz-v1" and r["answer_key_by"] == "engine"
        assert r["cards"] and all(s in cards for s in r["cards"])
        assert r["question"].endswith("?")
        assert r["known_incorrect"] == []


def test_tiny_build_deterministic_and_verified():
    outs, rows, _ = tiny()
    assert outs[0] == outs[1]
    with tempfile.TemporaryDirectory() as d:
        assert bq.main(ARGS + ["--out-dir", d]) == 0
        assert bq.main(ARGS + ["--out-dir", d, "--check"]) == 0
        assert bq.main(["--out-dir", d, "--verify", "20"]) == 0


def test_isolation_and_leak_guard():
    # The Eval tab's set listing is the one file under games/ that may name the quiz, and only the Eval tab
    # imports it, so the quiz never reaches a prompt; neither training builder mentions it.
    listing = REPO_ROOT / "games/cyberpunk/assistant/eval_store.py"
    games = sorted((REPO_ROOT / "games").rglob("*.py"))
    for path in games + [REPO_ROOT / "scripts/build_tf_dataset.py", REPO_ROOT / "scripts/build_engine_tf_items.py"]:
        if path == listing:
            continue
        text = path.read_text(encoding="utf-8")
        assert "engine_quiz" not in text and "engine-quiz" not in text, path
    assert "data/engine_quiz" in listing.read_text(encoding="utf-8")
    users = [p.relative_to(REPO_ROOT).as_posix() for p in games
             if p != listing and re.search(r"\beval_store\b", p.read_text(encoding="utf-8"))]
    assert users == ["games/cyberpunk/assistant_app.py"], users
    _, _, manifest = tiny()
    dropped = manifest["leak_guard"]["dropped"]
    assert dropped == 0, f"leak guard dropped {dropped}: {manifest['leak_guard']['tripped_first_pass']}"
    assert manifest["leak_guard"]["result"] == "pass"


def test_same_name_roles_dropped():
    two = ("It is your rival's turn. Their V: Corporate Exile is attacking your Corpo Security, and you are in the "
           "React Step of that attack. Your Corpo Security is on your field; it is ready and not lagging, and it has "
           "[BLOCKER]. Can your Corpo Security use [BLOCKER] to block this attack?")
    other = two.replace("Your Corpo Security is on", "Your Goro Takemura: Hands Unclean is on")
    gig = two.replace("attacking your Corpo Security,", "attacking your Gig area,")
    assert bq.names_one_card_twice(two)
    assert not bq.names_one_card_twice(other) and not bq.names_one_card_twice(gig)
    _, rows, manifest = tiny()
    assert "same_name" in manifest["drops"]
    assert not [r["id"] for r in rows if bq.names_one_card_twice(r["question"])]


def test_verify_needs_a_built_file():
    with tempfile.TemporaryDirectory() as d, contextlib.redirect_stderr(io.StringIO()):
        try:
            bq.main(["--verify", "1", "--out-dir", d])
        except SystemExit as exc:
            assert exc.code == 2
        else:
            raise AssertionError("--verify ran without a built file")


def test_per_class_balance():
    _, rows, _ = tiny()
    classes = {r["question_class"] for r in rows}
    assert classes
    for cls in classes:
        yes = sum(1 for r in rows if r["question_class"] == cls and r["correct"] == "A")
        no = sum(1 for r in rows if r["question_class"] == cls and r["correct"] == "B")
        assert yes == no, (cls, yes, no)


def run() -> None:
    tests = [value for name, value in globals().items() if name.startswith("test_") and callable(value)]
    for test in tests:
        test()
        print(f"OK  {test.__name__}", flush=True)
    print(f"PASS engine quiz: {len(tests)}/{len(tests)}")


def main():
    argparse.ArgumentParser(description=__doc__).parse_args()
    run()


if __name__ == "__main__":
    main()
