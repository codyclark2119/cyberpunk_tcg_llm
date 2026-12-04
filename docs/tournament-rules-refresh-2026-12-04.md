# Tournament Rules refresh (2026-12-04)

Dated record. It describes the Tournament Rules snapshot as of 2026-12-04, when it moved
from `updated_at` 2026-10-28 to 2026-12-03. For present behaviour read the code and
tests.

## Source and versions

| | Before | After |
| --- | --- | --- |
| Endpoint | `https://api.netdeck.gg/api/cyberpunk/tournament-rules` | same |
| `updated_at` | `2026-10-28T19:55:57.636Z` | `2026-12-03T22:21:21.490Z` |
| Nodes (`data/raw/tournament_rules.json`) | 87 (35 sections, 52 rules) | 86 (36 sections, 50 rules) |
| `tournament_rules.jsonl` rows | 87 | 86 |
| `TOURNAMENT_RULES_VERSION` (`games/cyberpunk/prompts.py`) | `2026-10-28` | `2026-12-03` |
| `RULES_VERSION` | `2026-11-17` | `2026-11-17` (not refetched) |

Approved by Cody on 2026-12-03. Fetched with `python scripts/fetch_tournament_rules.py`,
then `python scripts/ingest.py` and `python scripts/chunk_corpus.py`. Only the two
Tournament Rules files changed: the chunk files hold the comprehensive rules, cards and
errata, and those were rewritten byte-identically. No unknown brace markup. Errata were
not refetched (the three artist-credit errata stay out, as in
[comprehensive-rules-refresh-2026-12-04.md](comprehensive-rules-refresh-2026-12-04.md)).
`ASSISTANT_PROMPT_VERSION` stays where it was: the system prompt and every tool result
carry both snapshot dates.

## What changed

`python scripts/diff_rules_snapshot.py --old-rev origin/master --old data/raw/tournament_rules.json --new data/raw/tournament_rules.json`
(master at `24c35ef`): 1 added, 2 removed, 1 renumbered, 13 text changed (one of them
largely rewritten), 1 number reused. The full output is the appendix. In short:

| Rule | Change |
| --- | --- |
| 2.1.6 Notetaking | Notes may hold only Gig values, adjustments to Gig values and Street Cred (was "objective public information such as Street Cred and Gig values"). |
| 2.4 | The section's own text, the heading "Legality" before, now says the Head Judge or TO decides whether an accessory is allowed. |
| 2.4.2 Sleeves | Transparent outer or inner sleeves only when double- or triple-sleeving. Still one card per sleeve. |
| 3.2.1 | The ID section no longer gives a prize-split example. |
| 3.2.2 | New "Prize Splitting in LGS-Level Tournament Finals": the two finalists of a below-EOR event may agree a split, in front of a Judge, before the final round. |
| 3.4.4 Sideboarding | After sideboarding the deck must have at least 40 cards and "the sideboard can't have more than 7 cards"; a main deck never exceeds 50; 3 minutes to sideboard and present the deck. Before: the deck keeps its size, "the sideboard must have 7 cards", 3 minutes in best-of-1 and 2 between best-of-3 games. |
| 3.4.5 Round-end | After time: finish the current turn, then 3 more turns; a player with 7 or more Gig dice at the end of turn 3 wins the game. Before: one full turn each, 5 minutes each. |
| A.1.4 | A player disqualified from the main event may still play side events, unless the TO bars them. |
| A.2.1 Missed trigger | If a Judge cannot rewind for a missed mandatory trigger, they may ignore it or resolve it in the current state; the reveal fix covers any hidden positions. |
| A.3 | New penalty table. The former A.3 (the judge's role) is now A.4. |
| C.1 | Sideboarding between best-of-3 games takes up to three minutes (was two); after the match both players reveal all 3 Legends; points to Appendix D. |
| C.2, C.2.1, C.2.2 | The "Competitive" and "Quick" best-of-1 subsections (C.2.1, C.2.2) are gone; C.2 changed only in whitespace. |
| D.1 | Accessories paragraph split out; "unauthorized" use of the IP is now "inappropriate". |
| D.2.4 Chooms | A player whose match is over may help teammates still playing; that is not outside assistance. |

## Impact checks

### Gold keys

`data/gold/` is untouched.

- **Sideboard** (`cody-quiz2-37`, `official-7b94dbe7`): "After sideboarding, the sideboard
  may be lower than 7 cards", keyed B (No). Cody ruled on 2026-12-03 that a sideboard
  must be exactly 7, so the keys stay. The new 3.4.4 says the sideboard "can't have more
  than 7 cards", which a model may read as allowing fewer. A miss on these two items in
  the next quiz batch may come from that text.
- **Sleeves** (`cody-quiz2-27`, `official-56410a33`): still one card per sleeve (2.4.2).
- **Match length** (`cody-quiz-07`): C.1 still says 50 minutes, first to two games.

### Expected rules

`eval/sets/quiz_mc_expected_rules_draft.jsonl` cites TR 2.1.3, 2.1.8, 2.4.1, 2.4.4,
3.4.3, 4.1.2, A.2.2, B, C.1, D.1 and D.2.1. All still exist under the same anchors; C.1
and D.1 changed text but not on the point their questions ask. No id changes. Nothing
cites A.3 or the removed C.2.1 and C.2.2.

### Frozen training sets

`rules-tf-v1` and `rules-tf-v2` pin `tournament_rules.jsonl` too. Both verify from git
history, as set up in the comprehensive refresh: `data/processed/rules.jsonl as of
6e3b8641d367; data/processed/tournament_rules.jsonl as of 3434003e3855`. The tf
dataset tests re-derive their rows on that snapshot and pass.

### Pins in code and tests

`TOURNAMENT_RULES_VERSION`; the date in `scripts/test_cyberpunk.py`,
`test_assistant_prompt.py`, `test_assistant_retrieval.py`, `test_assistant_tools.py` and
`test_assistant_eval.py`; the node and row counts (87 to 86, 52 rules and 35 sections to
50 and 36) in `test_cyberpunk.py` and `test_assistant_retrieval.py`; and
`test_cyberpunk.py`'s sample of known ids, where the removed `TR C.2.2` became `TR C.2`.

### Retrieval recall (lexical, `scripts/eval_retrieval.py`)

Unchanged. 36 questions scored, before (master) and after:

| Method | R@1 | R@5 | R@10 | chars@10 before -> after |
| --- | --- | --- | --- | --- |
| lexical-bm25-rules | 0.528 | 0.778 | 0.833 | 3742 -> 3923 |
| lexical-bm25-chunks | 0.417 | 0.639 | 0.722 | 10761 -> 10761 |

No report file was written.

### Hybrid index

The rule-level corpus includes the Tournament Rules, so the Mac's git-ignored
`data/processed/corpus_index.npz` is stale again (it already was after the
comprehensive refresh). One rebuild covers both: `python scripts/build_rules_index.py`,
then `--check`. It runs the embedding model, so it waits for Cody's go.

## Appendix: generated diff

Old: `origin/master:data/raw/tournament_rules.json` (87 rows). New: `data/raw/tournament_rules.json` (86 rows).

| Category | Count |
| --- | ---: |
| added | 1 |
| removed | 2 |
| renumbered (same anchor) | 1 |
| text changed | 13 |
| text changed, cross-references only | 0 |
| text changed, largely rewritten (similarity < 0.5) | 1 |
| re-anchored (paired by number) | 0 |
| number reused for a different rule | 1 |

#### Added (1)

- **A.3** (section): | Infraction Name | Penalty | |-----------------------------------------------|------------------| | Infraction Name | **Penalty** | | Collusion, Bribery and Wagering | Disqualification | | Deck Error…

#### Removed (2)

- **C.2.1** (rule): ### "Competitive" Best-of-1 Matches Competitive best-of-1 may be used to run premier side events during competition-level OP. During competitive best-of-1, players will reveal their Legends to their R…
- **C.2.2** (rule): ### "Quick" Best-of-1 Matches For LGS-level play, stores may decide to use "quick" best-of-1 matches for Pre-Release or Night City Brawl events. Quick best-of-1 consists of players bringing a construc…

#### Renumbered (1)

| Old | New | Text also changed |
| --- | --- | --- |
| A.3 | A.4 |  |

#### Number reused for a different rule (1)

Each number below exists in both snapshots but names a different rule now.

- **A.3** was: The role of a judge is to be an impartial entity that supports and protects the tournament integrity by attending to iss… / now: | Infraction Name | Penalty | |-----------------------------------------------|------------------| | Infraction Name | *…

#### Re-anchored, paired by number (0)

None.

#### Text changed (13)

##### 2.1.6 (rule)

Old:

> ### Notetaking
>
> Players may choose to take notes on only objective public information such as Street Cred and Gig values. When determining values of Gig dice that were unintentionally manipulated, written notes will be referenced first. The following standards must be followed when taking notes:
>
> - Notes must be taken in a timely manner that does not disrupt gameplay
> - Players may not transcribe card names, card set codes or reference cards sold in their notes
> - Players must show and explain their notes to their Rival and/or a Judge upon request
> - Players may not reference notes from a previous Rival during a game
> - Players may not obstruct a Rivals viewing of their notetaking in any way
> - Players may not have their notebook in a position that hinders gameplay
>

New:

> ### Notetaking
>
> Players may choose to take notes on Gig values, adjustments to Gig values and Street Cred only. When determining values of Gig dice that were unintentionally manipulated, written notes will be referenced first. The following standards must be followed when taking notes:
>
> - Notes must be taken in a timely manner that does not disrupt gameplay
> - Players may not transcribe any information other than Gig values, adjustments to Gig values, or Street Cred
> - Players must show and explain their notes to their Rival and/or a Judge upon request
> - Players may not reference notes from a previous Rival during a game
> - Players may not obstruct a Rivals viewing of their notetaking in any way
> - Players may not have their notebook in a position that hinders gameplay

##### 2.4 (section, largely rewritten, similarity 0.00)

Old:

> Legality

New:

> It is ultimately up to the Head Judge or Tournament Organizer to give a final decision on whether an accessory is allowed or disallowed for their event. If a player is not sure whether they can use something, they should ask the Head Judge or TO first.

##### 2.4.2 (rule)

Old:

> …sleeves must have an identical orientation
> - Only one card may be in a sleeve at a time
> - Players may choose to use either transparent outer and/or inner sleeves, following the standardization rules as outlined here. All cards must hav…

New:

> …sleeves must have an identical orientation
> - Only one card may be in a sleeve at a time
> - If double- or triple-sleeving, players may use transparent outer or inner sleeves, following the standardization rules as outlined here. All cards must hav…

##### 3.2.1 (rule)

Old:

> …ers may not offer any additional monetary compensation in exchange for an ID. Players may discuss prizing splits as a result of an ID (not a concession) such as two players in a Night City Showdown or District Open finals splitting a Champion promo and a Champion playmat. Players may choose to discuss tournament statistics and splitting prizing elements as they understand them, but they may not seek additional information on…

New:

> …ers may not offer any additional monetary compensation in exchange for an ID. Players may choose to discuss tournament statistics and prizing elements as they understand them, but they may not seek additional information on…

##### 3.2.2 (rule)

Old:

> … start of the first round of single elimination, their Rival receives a Bye for the round.

New:

> … start of the first round of single elimination, their Rival receives a Bye for the round.
>
> #### Prize Splitting in LGS-Level Tournament Finals
>
> During the final single elimination round of a below-EOR level event, the two finalists may openly discuss a prizing split of any remaining prizing elements that they are both entitled to. These discussions can only involve prizing elements of the current tournament and cannot include additional material or financial compensation. These discussions must occur in front of a Judge in order to ensure the sanctity of them. These discussions must happen prior to the beginning of the round and cannot start or resume after the round has begun. If players agree to split prizing in a way that doesn’t require the match to be played out, they should still report match results that determine a winner. In the event that this prizing split is dependent on a specific result of the match, that result should be recorded as such.
>
> Common examples of this might include:
>
> - Before the final single elimination round of a Night City Showdown, one or both players express a desire to split prizing. One player may want the Champion promo card while the other may want the Champion playmat. These players may agree on this split without playing out the final round and reporting either of them as the winner.
> - Before the final single elimination round of a Night City District Open, one or both players express a desire to split prizing. One player may want the Champion promo card while the other may want the Black Sapphire Qualification. These players may agree on this split without playing out the final round. In this situation, the player receiving the Qualification in this split should be reported as the winner of the round for recording purposes.
>
> These splits may only occur between two finalists once it has no effect on any remaining players in the tournament. During all other rounds, normal procedures must be followed and players may not offer any prizing elements or external compensation in exchange for an intentional draw or concession. If the players cannot come to a prizing split agreement in a timely manner, they must play the match and be awarded prizing as originally advertised.

##### 3.4.4 (rule)

Old:

> ### Sideboarding
>
> When it is appropriate to do so, either before the start of a best-of-1 round or in between games during a best-of-3 round, players may choose to swap in cards from their 7-card sideboard in their deck. After sideboarding, the deck must still have the same number of cards as it did pre-sideboard, and the sideboard must have 7 cards. Sideboards may only include main deck cards. Players may not sideboard Legend cards.
>
> Three minutes will be given to sideboard at the start of a best-of-1 round, and two minutes for sideboarding between games in a best-of-3 round.
>
> Following a game or the conclusion of a match, players should return their main deck and the sideboard to their original composition as described on their decklist. If a player has determined in a future game that their deck has not been returned to its original configuration and is therefore illegal, that player should call for a Judge immediately. It is a player's responsibility to call attention to an illegal deck configuration caused by failure to de-sideboard following a game.

New:

> ### Sideboarding
>
> When it is appropriate to do so, either before the start of a round in a best-of-1 round or in between games during a best-of-3 round, players may choose to swap in cards from their 7-card sideboard in their deck. After sideboarding, the deck must still have at least 40 cards, and the sideboard can't have more than 7 cards. A player's main deck may not, under any circumstances, exceed 50 cards. Sideboards may only include main deck cards. Players may not sideboard Legend cards. Players will have 3 minutes to complete sideboarding and present their deck to their Rival.
>
> Following a game or the conclusion of a match, players should return their main deck and the sideboard to their original composition as described on their decklist. If a player has determined in a future game that their deck has not been returned to its original configuration and is therefore illegal, that player should call for a Judge immediately. It is a player’s responsibility to call attention to an illegal deck configuration caused by failure to de-sideboard following a game.

##### 3.4.5 (rule)

Old:

> …- 75 Minutes
> - Single Elimination Best-of-1 Rounds - 55 Minutes
>
> If time elapses, players proceed to the following Round-End Procedure:
>
> 1. Finish the current turn.
> 1. Both players will receive one full turn following the turn time was called. Players will each have 5 minutes to complete their final turn.
> 1. At the end of the second turn after time is called, a player wins the game if they control seven or more Gig dice. Then, based on the total games won or lost by each player, the match re…

New:

> …- 75 Minutes
> - Single Elimination Best-of-1 Rounds - 55 Minutes
>
> If time elapses, players have a final 3 turns for the Round-End Procedure:
>
> 1. Finish the current turn. (Turn 0)
> 1. Players play through 3 more turns at a reasonable pace. (Turns 1, 2, 3)
> 1. At the end of turn 3, a player wins the game if they control 7 or more Gig dice. Then, based on the total games won or lost by each player, the match re…

##### A.1.4 (rule)

Old:

> …ing potential prizes they might be entitled to from their participation in a tournament.
>
> Disqualifications should be reported to WeirdCo, as some situations might merit issuing a …

New:

> …ing potential prizes they might be entitled to from their participation in a tournament.
>
> Players disqualified from the main event of a tournament may still participate in side events. However, the TO may use their discretion to prohibit a player from entering side events if the disqualifying infraction(s) are severe enough to merit an event or venue ban.
>
> Disqualifications should be reported to WeirdCo, as some situations might merit issuing a …

##### A.2.1 (rule)

Old:

> …d before any new information has been gained, a Judge may be able to rewind the gamestate.
>
> Common examples of this might include:
>
> - An Arasaka unit is defeated for the first time this turn while Yorinobu Arasaka: Steel Dragon in play. Its controller doesn’t draw a card.
> - Viktor Vektor: Sit down and Relax is flipped. Its controller does not search the top 5 cards of their deck.
> - Dexter Deshawn: One Last Chance attacks and doesn’t adjust a Gig by up to 1 before allowing their Rival to proceed to the React Step.
> - Modded Kusanagi is played. Its controller doesn’t return the Unit to their hand at the end of the turn.
> - Dying Night is equipped to an attacking unit named “V” and will ready two Eddies at the end of the turn. At the end of that turn, the attacking player has no Eddies spent. Now that it has no effect on the gamestate, this effect does not need to be acknowledged and is not a missed trigger.
>
> If the triggered ability is determined to be detrimental to the player, the penalty is upgraded to a Warning. Repeated instances of this should be carefully tracked by judges.
>
> ##### 2.1.2. Game Rules Violation [Warning]
>
> This infraction is issued for any game errors that are not covered separately by other categories.
>
> If no random elements were present or no new information has been revealed, and the last completed action is the source of the infraction, rewind the game to before the violating game action with a simple rewind.
>
> Some scenarios may only require a partial fix such as:
>
> - If a card is not in the zone it’s supposed to be, move it to the correct zone.
> - If a player forgot to ready one or more game pieces under their control,  ready them.
> - If a player forgot to roll the gig for the turn, the player does so.
> - If a player forgot to draw or discard a card, the player does so.
> - If a player forgot to steal a gig after a successful attack at the Rival’s gig zone, the player does so.
>
> No scenario can prevent a gig dice from being rolled for turn. In the event that a player forgets to roll their gig dice at the beginning of their turn or steal a Rival gig while attacking, and new information has been revealed to them, the player’s Rival chooses which gig dice they should roll or take.
>
> If any of these scenarios result in an illegal gamestate (new Street Cred values retroactively changing abilities that were performed) or a game state that would severely impact the integrity of the match,  it may constitute a full rewind.  This must be authorized by the Head Judge. In a full rewind, preference is given to the Rival of the erroring player and extra caution must be exercised when randomized elements are included
>
> Common examples of this might include:
>
> - Before rolling their gig dice for the turn, a player plays “Royce: Don’t Call Me Simon” with less Street Cred than their Rival. They only defeat a Rival Unit with power 2 or less. They then remember to roll their gig dice for turn, resulting in them having more Street Cred than their Rival. If substantial additional actions with random elements or new information have not been taken, a full rewind *could* be taken to allow the player to defeat a Rival Unit with power 3 or less instead.
> - Before rolling their gig dice for the turn, a player plays “Nadia: Fighting Through Grief” with fewer gig dice than their Rival and attacks. They then remember to roll their gig dice for turn, resulting in them having the same amount of gig dice as their Rival and an illegal attack from Nadia. If substantial additional actions with random elements or new information have not been taken, a full rewind *should* be taken to undo the attack from Nadia.
> - Before rolling their gig dice for the turn, a player plays Field Operator with even Street Cred and draws a card. They then remember to roll their gig dice for turn, resulting in them having odd Street Cred. This constitutes a Hidden Zone Error remedy.
> - Before rolling their gig dice for the turn, a player attacks with “Panam Palmer: Strength Through Family” and draws additional cards. Due to receiving new information, their Rival now chooses what gig dice they will roll.
>
> In the rare occurrence that a player forgetting to roll a gig dice followed by a series of illegal actions creates a completely irreparable gamestate, this infraction may be upgraded to a Game Loss for the erroring player.
>
> ##### 2.1.3. Failure to Maintain Game State [Warning]
>
> A player doesn’t notice that their Rival performed an action that commits a Game Error, and doesn’t call attention to the error within reasonable time.  All players that participate in the game are responsible for maintaining its integrity, and are expected to call out Game Errors in an effort to mitigate and correct the results of it.
>
> If there can be reasonable grounds to believe that the player is intentionally not pointing out the error in hopes of using it to their advantage, the Judge should investigate if the situation is fitting the Unsporting Conduct - Cheating infraction’s criteria. Warnings given for Failure to Maintain Game State cannot be cause for an upgrade to a Game Loss penalty, and are to be used for tracking purposes primarily.
>
> Common examples of this might include:
>
> - A player forgets to draw a card at the beginning of their turn.
> - A player forgets to ready one of their units at the beginning of their turn.
> - A player readies a Unit that was affected by Rivals “Memory Relapse” last turn. The error is not discovered until the player attempts to attack with the affected Unit.
>
> ##### 2.1.4. Hidden Zone Error [Warning]
>
> A player commits an error while performing a game action on a set of cards that aren’t known to their Rival(s).
>
> The player reveals the set of cards affected by the error to their Rival, and the Rival chooses which cards should remain part of the set, and which should be returned to their original zone. If any of the cards are returned to the deck, they should be shuffled in the random portion of the deck, preserving the previously known card positions.
>
> Common examples of this might include:
>
> - A player drawing an additional card for turn
> -…

New:

> …d before any new information has been gained, a Judge may be able to rewind the gamestate. See Rewinding Gameplay. If a Judge cannot rewind the game state for a missed mandatory trigger, the Judge may instead use their discretion to ignore or resolve that trigger in the current game state.
>
> Common examples of this might include:
>
> - An Arasaka unit is defeated for the first time this turn while Yorinobu Arasaka: Steel Dragon in play. Its controller doesn’t draw a card.
> - Viktor Vektor: Sit down and Relax is flipped. Its controller does not search the top 5 cards of their deck.
> - Dexter Deshawn: One Last Chance attacks and doesn’t adjust a Gig by up to 1 before allowing their Rival to proceed to the React Step.
> - Modded Kusanagi is played. Its controller doesn’t return the Unit to their hand at the end of the turn.
> - Dying Night is equipped to an attacking unit named “V” and will ready two Eddies at the end of the turn. At the end of that turn, the attacking player has no Eddies spent. Now that it has no effect on the gamestate, this effect does not need to be acknowledged and is not a missed trigger.
>
> If the triggered ability is determined to be detrimental to the player, the penalty is upgraded to a Warning. Repeated instances of this should be carefully tracked by judges.
>
> ##### 2.1.2. Game Rules Violation [Warning]
>
> This infraction is issued for any game errors that are not covered separately by other categories.
>
> If no random elements were present or no new information has been revealed, and the last completed action is the source of the infraction, rewind the game to before the violating game action with a simple rewind.
>
> Some scenarios may only require a partial fix such as:
>
> - If a card is not in the zone it’s supposed to be, move it to the correct zone.
> - If a player forgot to ready one or more game pieces under their control,  ready them.
> - If a player forgot to roll the gig for the turn, the player does so.
> - If a player forgot to draw or discard a card, the player does so.
> - If a player forgot to steal a gig after a successful attack at the Rival’s gig zone, the player does so.
>
> No scenario can prevent a gig dice from being rolled for turn. In the event that a player forgets to roll their gig dice at the beginning of their turn or steal a Rival gig while attacking, and new information has been revealed to them, the player’s Rival chooses which gig dice they should roll or take.
>
> If any of these scenarios result in an illegal gamestate (new Street Cred values retroactively changing abilities that were performed) or a game state that would severely impact the integrity of the match,  it may constitute a full rewind.  This must be authorized by the Head Judge. In a full rewind, preference is given to the Rival of the erroring player and extra caution must be exercised when randomized elements are included
>
> Common examples of this might include:
>
> - Before rolling their gig dice for the turn, a player plays “Royce: Don’t Call Me Simon” with less Street Cred than their Rival. They only defeat a Rival Unit with power 2 or less. They then remember to roll their gig dice for turn, resulting in them having more Street Cred than their Rival. If substantial additional actions with random elements or new information have not been taken, a full rewind *could* be taken to allow the player to defeat a Rival Unit with power 3 or less instead.
> - Before rolling their gig dice for the turn, a player plays “Nadia: Fighting Through Grief” with fewer gig dice than their Rival and attacks. They then remember to roll their gig dice for turn, resulting in them having the same amount of gig dice as their Rival and an illegal attack from Nadia. If substantial additional actions with random elements or new information have not been taken, a full rewind *should* be taken to undo the attack from Nadia.
> - Before rolling their gig dice for the turn, a player plays Field Operator with even Street Cred and draws a card. They then remember to roll their gig dice for turn, resulting in them having odd Street Cred. This constitutes a Hidden Zone Error remedy.
> - Before rolling their gig dice for the turn, a player attacks with “Panam Palmer: Strength Through Family” and draws additional cards. Due to receiving new information, their Rival now chooses what gig dice they will roll.
>
> In the rare occurrence that a player forgetting to roll a gig dice followed by a series of illegal actions creates a completely irreparable gamestate, this infraction may be upgraded to a Game Loss for the erroring player.
>
> ##### 2.1.3. Failure to Maintain Game State [Warning]
>
> A player doesn’t notice that their Rival performed an action that commits a Game Error, and doesn’t call attention to the error within reasonable time.  All players that participate in the game are responsible for maintaining its integrity, and are expected to call out Game Errors in an effort to mitigate and correct the results of it.
>
> If there can be reasonable grounds to believe that the player is intentionally not pointing out the error in hopes of using it to their advantage, the Judge should investigate if the situation is fitting the Unsporting Conduct - Cheating infraction’s criteria. Warnings given for Failure to Maintain Game State cannot be cause for an upgrade to a Game Loss penalty, and are to be used for tracking purposes primarily.
>
> Common examples of this might include:
>
> - A player forgets to draw a card at the beginning of their turn.
> - A player forgets to ready one of their units at the beginning of their turn.
> - A player readies a Unit that was affected by Rivals “Memory Relapse” last turn. The error is not discovered until the player attempts to attack with the affected Unit.
>
> ##### 2.1.4. Hidden Zone Error [Warning]
>
> A player commits an error while performing a game action on a set of cards that aren’t known to their Rival(s).
>
> The player reveals the set of cards affected by the error to their Rival, and the Rival chooses which cards should remain part of the set, and which should be returned to their original zone. If any of the cards are returned to the deck, they should be shuffled in the random portion of the deck, while preserving any known card positions (such as bottom-decked cards or cards searched and returned to the top of the deck).
>
> Common examples of this might include:
>
> - A player drawing an additional card for turn
> -…

##### C.1 (section)

Old:

> The most common way to play *Cyberpunk TCG* in tournaments is best-of-3. Please refer to Format Rules for more information about deckbuilding rules for tournament play.
>
> In best-of-3 play, one round or “match” lasts 50 minutes, and the round winner is  the first player to win two games.
>
> When a winner of the first game in a best-of-3 match is determined, both players may choose to sideboard by swapping cards from their 7-card sideboard with cards in their main deck (Sideboarding). This process should be done at a reasonable pace and take no more than two minutes, at the end of which your deck must be presented to your Rival to cut. The player who lost Game 1 of the match will then choose who goes first in Game 2. If necessary, the player who lost Game 2 of the match will do the same for Game 3.
>
> If players elapse the 50 minutes allotted for a best-of-3 match and 3 games have not concluded, the winner of the match is the person who has won the most games at the end of round-end procedures.

New:

> The most common way to play *Cyberpunk TCG* in tournaments is best-of-3. Please refer to Appendix D: Constructed Format for more information about deckbuilding rules for tournament play.
>
> In best-of-3 play, one round or “match” lasts 50 minutes, and the round winner is the first player to win two games.
>
> When a winner of the first game in a best-of-3 match is determined, both players may choose to sideboard by swapping cards from their 7-card sideboard with cards in their main deck (See 3.4.2 Sideboarding). This process should be done at a reasonable pace and take no more than three minutes, at the end of which your deck must be presented to your Rival to cut. The player who lost Game 1 of the match will then choose who goes first in Game 2. If necessary, the player who lost Game 2 of the match will do the same for Game 3.
>
> If players elapse the 50 minutes allotted for a best-of-3 match and 3 games have not concluded, the winner of the match is the person who has won the most games at the end of round-end procedures.
>
> After all 3 matches have concluded, players must reveal all 3 Legends to their Rival if they were not already revealed during gameplay.

##### C.2 (section)

Old:

> … resolution has occurred and a single winner is declared, Swiss rounds continue as normal.
>
> During best-of-1, players will reveal their Legends to their Rival and receive three minutes to “pre-sideboard” using their 7-card sideboard in preparation for the game. Once these three minutes have elapsed, players may not look at or exchange cards with their sideboard for the rest of the match. Once match resolution has occurred and a single winner is declared, Swiss rounds continue as normal, however players must return their deck to its original composition as described on their decklist.
>

New:

> … resolution has occurred and a single winner is declared, Swiss rounds continue as normal.
>
> During best-of-1, players will reveal their Legends to their Rival and receive three minutes to “pre-sideboard” using their 7-card sideboard in preparation for the game. Once these three minutes have elapsed, players may not look at or exchange cards with their sideboard for the rest of the match. Once match resolution has occurred and a single winner is declared, Swiss rounds continue as normal, however players must return their deck to its original composition as described on their decklist.

##### D.1 (section)

Old:

> … values and more. Players’ decks must be sleeved with opaque standard-sized card sleeves. Players may choose to use accessories during play, such as playmats. Accessories cannot contain content that is considered publicly offensive, makes other participants uncomfortable, or utilizes the *Cyberpunk TCG* or *Cyberpunk 2077* IP in an unauthorized manner. At competition-level events, players may be asked to use official *Cyberpunk TCG*…

New:

> … values and more. Players’ decks must be sleeved with opaque standard-sized card sleeves.
>
> Players may choose to use accessories during play, such as playmats. Accessories cannot contain content that is considered publicly offensive, makes other participants uncomfortable, or utilizes the *Cyberpunk TCG* or *Cyberpunk 2077* IP in an inappropriate manner. At competition-level events, players may be asked to use official *Cyberpunk TCG*…

##### D.2.4 (rule)

Old:

> …their own methods of determining who goes first as well as pre-sideboarding procedures.
>
> In a sealed variant of Chooms, the team receives a collective pool of 18 packs to construct…

New:

> …their own methods of determining who goes first as well as pre-sideboarding procedures.
>
> If a player finishes a match before the rest of their teammates in this format, they may talk to their still-playing teammates to assist in strategy. Talking amongst teammates in this case is not considered "outside assistance" as long as it does not slow gameplay beyond a reasonable pace, and it is not disruptive to the game or nearby games.
>
> In a sealed variant of Chooms, the team receives a collective pool of 18 packs to construct…
