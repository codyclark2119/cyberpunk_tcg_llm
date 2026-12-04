# Engine probe v16 (board templates): Mac runs (2026-12-03)

Dated record. Model: Qwen3-8B 4-bit on the Mac, thinking on, max tokens 4096, preload on, restriction check on in
both arms. Prompt assistant-chat-v16 (master 0e3068f, PR #122: `engine_try`, board templates), engine
0.4.104-audit-call-pending. Runs started 18:28 CST and finished 20:18 CST, one batch of 8 runs. Follows
[engine-probe-quiz-v14-2026-12-02.md](engine-probe-quiz-v14-2026-12-02.md).

## Scores

| Arm | Mixed seed 1 | Seed 2 | Seed 3 | Official (keyed) |
|---|---|---|---|---|
| v16, probe on | 33 | 34 | 36 | 33/37 |
| v16, `--no-engine-probe` | 34 | 35 | 36 | 33/37 |

Pass bar: 35 of 40 on the mixed quiz. Probe on passes on seed 3 only; probe off passes on seeds 2 and 3. Net effect
of the probe: -2 mixed, 0 official. **The probe does not move the score**, and the difference is within noise (CLAUDE.md
treats a 3-point change as noise).

Both arms ran in this one batch; scores from other dates are not compared here. Items with no probe call gave
identical answers in both arms (70 of 70 mixed, 22 of 22 official), so every difference comes from the probe.

## Probe calls

The probe ran on 68 of 160 items and made 71 calls. Compared with v14, none were malformed JSON and none used
invented slugs.

| Outcome | Calls | Share |
|---|---|---|
| Reached the engine | 57 | 80% |
| ... played every step ("complete") | 42 | 59% |
| ... stopped at an unoffered step | 15 | 21% |
| Rejected before the engine | 14 | 20% |

v14: 33 of 93 reached the engine, 3 played every step. The offline replay of the older calls predicted 65% complete;
live calls reached 59%. The plan's gate is 50%.

**"Complete" is not "answered".** A complete call means every step the model named was played. On `cody-quiz-12` the
engine plays Sketchy Ripper's attack and stops at the rival's React window, before the Attack trigger (the search)
resolves, so the report says nothing about the question.

By probe outcome (item-runs, keyed items only, on arm / off arm correct):

| Outcome | Item-runs | On correct | Off correct |
|---|---|---|---|
| No probe call | 91 | 82 | 82 |
| Complete | 42 | 37 | 38 |
| Stopped | 14 | 13 | 14 |
| Rejected | 10 | 4 | 4 |

### Rejections (14)

- 4: `INVALID_GIG: D6 appears twice` (cody-quiz-11 and cody-quiz2-36 in seeds 1 and 2; both stay wrong on the on arm).
  This is a template bug: when `turn` is `rival` and `target` is `gig`, `engine_template.py` adds the Gig die for the
  target and again for the rival's first attack (lines 124-125 and 147-148).
- 7: the model asked to PLAY a Legend (`adam-smasher-ender-of-legends`, `v-corporate-exile`), which needs CALL or
  GO_SOLO. Four distinct items, none of them missed on the on arm.
- 2: no filler Legends fit (cody-quiz-26, Animals Wrecker with Adrenaline Converter). That pair needs more RAM than
  three Legends give, as recorded in [engine-scenario-checks-2026-11-24.md](engine-scenario-checks-2026-11-24.md).
- 1: an unknown play name (`STEAL`).

### Stops (15)

All were unoffered steps: 6 ATTACK (e.g. Misty into Mox Inciters, Jacked-In Voodoo Boy into the Gig area), 4 BLOCK
and 5 PLAY. Two of the PLAY stops were on the rival's turn, where the engine offers no play in the React window.

## Item flips against the probe-off arm

| Item | On arm | Off arm | Why (read from the trace) |
|---|---|---|---|
| cody-quiz-12, seeds 1 and 2 | B, wrong | A, right | Call complete but ended before the trigger the question asks about; the report is empty on the point. The on-arm reasoning relies on the card text ("reveal a Gear"). |
| official-5fc12824 | A, right | B, wrong | Goro Takemura: the engine plays Go Solo from a spent Legend, and the answer says the engine scenario confirms it. |
| official-70586605 | B, wrong | A, right | Adam Smasher on the rival's turn: the engine offers no play in the React window, and the model took that as "cannot be played, so no Play effect". The question assumes it was played. |

Same question as official-5fc12824, cody-quiz-37 has an identical call and an identical engine report that plays Go
Solo from a spent Legend (the key is A, Yes) and the model answers B in all three seeds, with the opposite
conclusion. So the report is available and unused on cody-quiz-37, and used on official-5fc12824.

## Misses

On the on arm the mixed seeds have 17 misses over 8 distinct items:

| Item | Seeds missed | Probe | What happened |
|---|---|---|---|
| cody-quiz-11 | 1, 2 | rejected | INVALID_GIG template bug |
| cody-quiz-12 | 1, 2 | complete | ended before the question's trigger |
| cody-quiz-26 | 1, 3 | rejected | pair needs more RAM than three Legends give |
| cody-quiz2-36 | 1, 2 | rejected | INVALID_GIG template bug |
| cody-quiz-37 | 1, 2, 3 | complete | engine plays it; the model answered the opposite |
| cody-quiz-22 | 1, 3 | none | rule only |
| cody-quiz2-13 | 1, 2, 3 | none | rule only |
| cody-quiz2-22 | 2 | none | rule only |

So 11 of the 17 misses are items where the probe ran (6 rejected before the engine, 5 complete), and 6 are rule-only
items with no probe call. The official misses add three more with no probe call (official-46f2758e, official-52a67afb,
official-74bedc21). Of the 6 distinct rule-only items (three mixed, three official), 5 are keyed Yes and answered No.

The hand-written engine checks ([engine-scenario-checks-2026-11-24.md](engine-scenario-checks-2026-11-24.md);
`data/scenario/quiz-checks-v1.json`, report current on 2026-12-03: 28 agree, 0 disagree, 2 out of reach) cover each of
the eight mixed items and agree with the key, with the caveats written there: cody-quiz-11 is a weak reading, and
cody-quiz-26 uses a different Unit because the pair is not a legal deck.

## Runs

`eval/runs/v16-2026-12-03/` on the Mac: `q2-v16-8b-s{1,2,3}`, `off-v16-8b`, `q2-v16-noprobe-8b-s{1,2,3}`,
`off-v16-noprobe-8b`. They are not committed. Worktree: `../cyberpunk-tcg-quiz-v16` at 0e3068f.

The restriction check ran on 59 of 320 item-runs across all eight runs.

## Correction (2026-12-03)

Added after this report merged (PR #123). The report says the `cody-quiz-12` call ended before Sketchy Ripper's Attack
trigger resolved. That is wrong. The engine resolves the trigger when the attack is declared, before the React
window. The board's filler deck had no Gear in its top 3 cards, so the search offered no choice and the report said
nothing about the question. Rerun by hand with a Gear on top of the deck, the same attack opens a choice that
includes `CHOOSE -> DONE` (decline), which matches the key.

This replaces the reason given in "Complete is not answered", in the flip table and in the misses table. No score,
count or flip changes.
