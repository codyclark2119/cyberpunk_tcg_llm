# Comprehensive Rules refresh (2026-12-04)

Dated record. It describes the rules corpus as of 2026-12-04, when the Comprehensive
Rules snapshot moved from `updated_at` 2026-10-29 to 2026-11-17. For present behaviour
read the code and tests.

## Source and versions

| | Before | After |
| --- | --- | --- |
| Endpoint | `https://api.netdeck.gg/api/cyberpunk/comprehensive-rules` | same |
| `updated_at` | `2026-10-29T15:12:02.844Z` | `2026-11-17T17:54:17.708Z` |
| Nodes (`data/raw/comprehensive_rules.json`) | 733 (53 sections, 680 rules) | 733 (53 sections, 680 rules) |
| `rules.jsonl` rows | 733 | 733 |
| `rule_chunks.jsonl` / `corpus_chunks.jsonl` | 78 / 233 | 78 / 233 (one chunk's text each) |
| `RULES_VERSION` (`games/cyberpunk/prompts.py`) | `2026-10-29` | `2026-11-17` |
| `TOURNAMENT_RULES_VERSION` | `2026-10-28` | `2026-10-28` (not refetched here) |

Approved by Cody on 2026-12-03 and 2026-12-04. Fetched with `python scripts/fetch_rules.py`,
then `python scripts/ingest.py` and `python scripts/chunk_corpus.py`. Ingest re-wrote
`rule_sections.jsonl` and `tournament_rules.jsonl` byte-identically, and card and errata
chunks did not change. No unknown brace markup (`ingest.py --report-unknown-markup`),
so the keyword vocabulary in `games/cyberpunk/markup.py` is unchanged.

`ASSISTANT_PROMPT_VERSION` stays where it was, as in the 2026-11-13 refresh: the system
prompt and every tool result carry the snapshot date on their own.

## What changed

One rule, reversed:

| Rule | 2026-10-29 | 2026-11-17 |
| --- | --- | --- |
| 11.12.2.2 | An effect that says to "Sell" **does** count as a player's "Sell A Card" Main phase action. | An effect that says to "Sell" **does not** count as a player's "Sell A Card" Main phase action. |

The engine already follows the new text: engine `0.4.105-effect-sell-not-action`
(PR #125, [effect-sell-rule-2026-12-03.md](effect-sell-rule-2026-12-03.md)). Until this
refresh the rules the assistant searched still said the opposite.

`python scripts/diff_rules_snapshot.py --old-rev origin/master` (master at `c8e0362`):

| Category | Count |
| --- | ---: |
| added | 0 |
| removed | 0 |
| renumbered (same anchor) | 0 |
| text changed | 1 |
| text changed, cross-references only | 0 |
| text changed, largely rewritten (similarity < 0.5) | 0 |
| re-anchored (paired by number) | 0 |
| number reused for a different rule | 0 |

## Left out

- **Errata.** The live errata CMS has three new entries, all artist-credit notes for
  print variants: Yorinobu Arasaka: Embracing Destruction (Beta Box Topper), Towerfall
  (base retail) and Corpo Security (Night City Brawl Promo). They change no card's rules
  text, and `data/processed/errata.jsonl` is pinned by
  `data/engine-candidates/manifest.v1.json` and the admission fixtures of batches v4 to
  v6. Cody chose to leave them out (2026-12-04), so errata were not refetched.
- **Tournament Rules.** The live document has also changed. It is refreshed in its own
  change, which moves `TOURNAMENT_RULES_VERSION`.

## Impact checks

### Frozen training sets

`data/datasets/rules-tf-v1` and `rules-tf-v2` are frozen records of what an adapter was
trained on, and pin the sha256 of the `rules.jsonl` they were built from. Before this
refresh their check failed on any change to that file. The change before this one lets
`build_tf_dataset.py --check` verify a pinned source from git history instead: the
2026-10-29 `rules.jsonl` still stands in the commits before this one, and the check
names the commit it found. After this refresh both sets report `sources (from git
history: data/processed/rules.jsonl as of 6e3b8641d367)`, the merge that brought in the
2026-10-29 snapshot. A sha256 that no committed version has is still damage.

`scripts/test_tf_dataset.py` also re-derives sampled committed rows from the real
preload and search tools, and every tool result carries the snapshot date (two
`rules-tf-v1` rows also quote the old 11.12.2.2). On the new snapshot all 220
`rules-tf-v1` rows failed that comparison. The test now points the tools at the
snapshot a set was built from (`built_snapshot`: the committed source files and the
manifest's dates) while it checks that set's rows. All 220 then re-derive exactly. The
comparison itself is unchanged.

### Expected rules and gold keys

- `eval/sets/quiz_mc_expected_rules_draft.jsonl`: no id changes, because nothing was
  added, removed, renumbered or re-anchored.
- No gold key rests on 11.12.2.2. The two items about Bootleg Black Sapphire Show's sell
  (`official-d67f61fe`, `cody-quiz2-35`) ask whether the card is revealed, not whether
  the sell uses the turn's action. `data/gold/` is untouched.

### Pins in code and tests

`RULES_VERSION` in `games/cyberpunk/prompts.py`, and the date pins in
`scripts/test_cyberpunk.py`, `scripts/test_assistant_prompt.py` and
`scripts/test_assistant_retrieval.py`.

### Retrieval recall (lexical, `scripts/eval_retrieval.py`)

Unchanged. 36 questions scored, before (master) and after:

| Method | R@1 | R@5 | R@10 |
| --- | --- | --- | --- |
| lexical-bm25-rules | 0.528 | 0.778 | 0.833 |
| lexical-bm25-chunks | 0.417 | 0.639 | 0.722 |

No report file was written.

### Hybrid index

`corpus_chunks.jsonl` changed, so a `data/processed/corpus_index.npz` built before this
refresh no longer matches the corpus (the file is git-ignored and lives only on the
Mac). Rebuild it on the Mac with `python scripts/build_rules_index.py`, then
`python scripts/build_rules_index.py --check`, before the next quiz batch. The rebuild
runs the embedding model, so it waits for Cody's go.
