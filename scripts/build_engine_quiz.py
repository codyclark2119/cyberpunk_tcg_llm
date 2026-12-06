#!/usr/bin/env python3
"""The engine quiz: a held-out multiple-choice set whose answer key is the engine.

Why: the 97 keyed gold questions are a small yardstick, and one question moves
the score by a point. A larger set labelled by the engine is steadier, so the
assistant can be compared on enough items to see a real difference. It measures
engine-checkable legality only (can this Unit attack, can this card be played
or sold, can this Unit block), never rule timing, and it never counts as gold:
no person reviewed it, the engine decided every label.

It reuses the five question classes of ``build_engine_tf_items.py``
(attack-declare, attack-target, play-from-hand, sell, block) and their code:
positions from the real engine worker, candidates, the audit that drops any
item whose stated facts carry both labels (a question must be decidable from
what it states), balance, and the gold leak guard. Only these differ:

  - The seeds use their own prefix, ``engine-quiz-v1``, which never feeds
    training or a prompt. The builder refuses any prefix that equals or starts
    with a reserved one (the training and oracle sets' prefixes).
  - Every item is worded as a question ("Can your X attack now?"), answered
    Yes (A) or No (B).
  - An item that names the Unit under attack and another of your cards by the
    same name is dropped: two copies of one card read as one ("attacking your
    Corpo Security ... your Corpo Security is ready"), so the question cannot
    be decided from what it states.
  - After balancing, each class keeps at most ``--per-class-cap`` items per
    label (first by sorted id), so classes stay 50/50.

Usage:
    python scripts/build_engine_quiz.py
    python scripts/build_engine_quiz.py --check          # rebuild in memory, compare bytes
    python scripts/build_engine_quiz.py --seeds 2 --out-dir /tmp/engine-quiz
    python scripts/build_engine_quiz.py --verify 40      # replay 40 rows on the engine
"""

from __future__ import annotations

import argparse
import collections
import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT))
sys.path.insert(0, str(REPO_ROOT / "scripts"))

import build_engine_tf_items as etf  # noqa: E402
from games.cyberpunk.engine_adapter import EngineWorker  # noqa: E402
from games.cyberpunk.local_match import load_default_setup  # noqa: E402
from harness.core.io import guard_shrink, read_jsonl, write_jsonl_atomic  # noqa: E402

SOURCE_NAME = "engine-quiz-v1"
GENERATOR_VERSION = "build-engine-quiz-v1"
SEED_PREFIX = "engine-quiz-v1"
RESERVED_PREFIXES = ("engine-tf-v1", "engine-oracle-v1", "engine-oracle-eval-v1")
DEFAULT_SEEDS = 12
DEFAULT_WORKERS = 2
DEFAULT_PER_CLASS_CAP = 60
DEFAULT_OUT_DIR = REPO_ROOT / "data/engine_quiz"
CHOICES = [{"letter": "A", "text": "Yes"}, {"letter": "B", "text": "No"}]


def check_prefix(prefix: str) -> None:
    for reserved in RESERVED_PREFIXES:
        if prefix == reserved or prefix.startswith(reserved):
            raise ValueError(f"seed prefix {prefix!r} is reserved ({reserved!r}): it feeds training or the oracle")


def _question_phrase(c) -> tuple[str, str]:
    return f"{c.scenario} {c.question}", "question"


def to_quiz_row(item: dict) -> dict:
    return {"id": "eq-" + item["id"].removeprefix("ep-"), "question": item["statement"],
            "choices": [dict(c) for c in CHOICES], "correct": "A" if item["label"] else "B",
            "known_incorrect": [], "source": SOURCE_NAME, "answer_key_by": "engine",
            "question_class": item["question_class"], "no_reason": item["no_reason"],
            "deciding_fact": item["deciding_fact"], "source_rule_ids": item["source_rule_ids"],
            "cards": item["cards"], "provenance": item["provenance"], "engine_check": item["engine_check"]}


_ATTACKED_OWN = re.compile(r"is attacking your (.+?), and you are in the React Step")
_OWN_NAMED = re.compile(r"Your (.+?) (?:is|lacks|has)\b")


def names_one_card_twice(question: str) -> bool:
    """True when the question names the Unit under attack and another of your cards by the same name."""
    attacked = _ATTACKED_OWN.search(question)
    return bool(attacked) and attacked.group(1) in _OWN_NAMED.findall(question)


def cap_per_class(rows: list[dict], cap: int) -> list[dict]:
    """The first ``cap`` rows of each label per class, in sorted id order (equal Yes and No)."""
    out = []
    for cls in etf.CLASSES:
        yes = sorted((r for r in rows if r["question_class"] == cls and r["label"]), key=lambda r: r["id"])
        no = sorted((r for r in rows if r["question_class"] == cls and not r["label"]), key=lambda r: r["id"])
        keep = min(len(yes), len(no), cap)
        out.extend(yes[:keep] + no[:keep])
    return out


def build_quiz(setup, prefix: str, seeds_n: int, workers: int, per_class_cap: int, node: str = "node"):
    """(quiz rows, manifest) for ``seeds_n`` fresh seeds under ``prefix``."""
    check_prefix(prefix)
    seeds = etf.seeds_for(seeds_n, prefix)
    positions = etf.collect_positions(setup, seeds, workers, node)
    # Candidates carry both a question and a claim wording; the quiz keeps the question one for every item.
    original = etf.phrase
    etf.phrase = _question_phrase
    try:
        result = etf.build(setup, positions, seeds)
    finally:
        etf.phrase = original
    decidable = [r for r in result.rows if not names_one_card_twice(r["statement"])]
    same_name = len(result.rows) - len(decidable)
    items = cap_per_class(decidable, per_class_cap)
    capped = len(decidable) - len(items)
    rows = sorted((to_quiz_row(r) for r in items), key=lambda r: r["id"])
    base = result.manifest
    by = collections.Counter(f"{r['question_class']}:{'yes' if r['correct'] == 'A' else 'no'}" for r in rows)
    manifest = {
        "source": SOURCE_NAME, "generator": GENERATOR_VERSION, "answer_key_by": "engine",
        "engine": base["engine"], "ruleset": base["ruleset"],
        "content_manifest_hash": base["content_manifest_hash"], "decks": base["decks"], "format": base["format"],
        "seeds": {"prefix": prefix, "count": len(seeds), "first": seeds[0], "last": seeds[-1]},
        "policy": base["policy"], "positions": base["positions"], "candidates": base["candidates"],
        "counts": {"items": len(rows), "by_class_and_label": dict(sorted(by.items())),
                   "by_class_and_no_reason": dict(sorted(collections.Counter(
                       f"{r['question_class']}:{r['no_reason']}" for r in rows if r["correct"] == "B").items())),
                   "distinct_cards": len({s for r in rows for s in r["cards"]})},
        "audit": base["audit"],
        "drops": {**base["drops"], "same_name": same_name, "per_class_cap": capped},
        "selection": {"per_class_cap": per_class_cap, "cap_per_class_label_card": etf.CAP_PER_KEY,
                      "max_per_class_before_cap": etf.MAX_PER_CLASS, "order": "sorted id",
                      "phrasing": "question only"},
        "leak_guard": base["leak_guard"],
    }
    return rows, manifest


def manifest_path(out: Path) -> Path:
    return out.with_name(out.name.removesuffix(".jsonl") + ".manifest.json")


def output_texts(rows: list[dict], manifest: dict) -> tuple[str, str]:
    return ("".join(json.dumps(r, ensure_ascii=False) + "\n" for r in rows),
            json.dumps(manifest, ensure_ascii=False, indent=1) + "\n")


def verify_rows(setup, rows: list[dict], node: str = "node") -> list[str]:
    """Replay quiz rows on the engine; returns the problems found."""
    items = [{"id": r["id"], "label": r["correct"] == "A", "provenance": r["provenance"],
              "engine_check": r["engine_check"]} for r in rows]
    with EngineWorker(REPO_ROOT, node=node) as worker:
        return etf.verify_items(worker, setup, items)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="output directory (default: %(default)s)")
    parser.add_argument("--prefix", default=SEED_PREFIX, help="seed prefix (default %(default)s)")
    parser.add_argument("--seeds", type=int, default=DEFAULT_SEEDS, help="number of seeds (default %(default)s)")
    parser.add_argument("--workers", type=int, default=DEFAULT_WORKERS, help="engine worker processes")
    parser.add_argument("--per-class-cap", type=int, default=DEFAULT_PER_CLASS_CAP,
                        help="items per label per class (default %(default)s)")
    parser.add_argument("--check", action="store_true", help="rebuild in memory and compare with the files")
    parser.add_argument("--force", action="store_true", help="allow writing a file less than half the current size")
    parser.add_argument("--verify", type=int, metavar="N", help="replay N rows (hash order) on the engine")
    parser.add_argument("--node", default="node")
    args = parser.parse_args(argv)
    if args.seeds < 1 or args.workers < 1 or args.per_class_cap < 1:
        parser.error("--seeds, --workers and --per-class-cap must be positive")
    try:
        check_prefix(args.prefix)
    except ValueError as exc:
        parser.error(str(exc))
    out = args.out_dir / f"{SOURCE_NAME}.jsonl"
    if args.verify is not None and not out.exists():
        parser.error(f"{out} does not exist; build it first (run without --verify)")
    setup = load_default_setup(REPO_ROOT, node=args.node)
    if args.verify is not None:
        rows = sorted(read_jsonl(out, missing_ok=False), key=lambda r: etf._h(r["id"], "verify"))[:args.verify]
        problems = verify_rows(setup, rows, args.node)
        print("\n".join(problems) if problems else f"verified {len(rows)} rows against the engine")
        return 1 if problems else 0
    try:
        rows, manifest = build_quiz(setup, args.prefix, args.seeds, args.workers, args.per_class_cap, args.node)
    except etf.GenerationError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
    print(f"items {len(rows)}; by class and label: {manifest['counts']['by_class_and_label']}")
    print(f"drops: {manifest['drops']}")
    print(f"leak guard: {manifest['leak_guard']['result']}; dropped {manifest['leak_guard']['dropped']}")
    rows_text, manifest_text = output_texts(rows, manifest)
    if args.check:
        stale = [p.name for p, text in ((out, rows_text), (manifest_path(out), manifest_text))
                 if not p.exists() or p.read_text(encoding="utf-8") != text]
        print("up to date" if not stale else f"differs: {', '.join(stale)}")
        return 1 if stale else 0
    guard_shrink(out, len(rows), args.force, what="rows", hint="pass --force to replace it")
    write_jsonl_atomic(out, rows)
    tmp = manifest_path(out).with_suffix(".json.tmp")
    tmp.write_text(manifest_text, encoding="utf-8")
    tmp.replace(manifest_path(out))
    print(f"Wrote {out} and {manifest_path(out).name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
