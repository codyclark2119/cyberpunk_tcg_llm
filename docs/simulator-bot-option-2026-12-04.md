# Simulator bot bridge as an option (2026-12-04)

Dated record. On 2026-12-04 Cody overrode the CLAUDE.md rule against reintroducing the external simulator's bot
contract. A v1alpha1 HTTP bot bridge is now an option to explore, alongside the chat assistant work. This records what
the option involves, what was checked on that date, and the steps proposed. Nothing is built yet.

## Background

[simulator-bot-retirement.md](simulator-bot-retirement.md) records the 2026-11-11 retirement. The external Cyberpunk
TCG Sim website that the bridge served received a cease and desist, so the project stopped connecting to it and
deleted its copy of the operator's developer guide. [simulator-bot.md](simulator-bot.md) is the dated record of the
bridge as it was.

What survives is the local policy layer: `games/cyberpunk/policy_bot.py`, with `Decision`, `decision_from_record`,
`baseline_action_id` and `PolicyRunner`. The model prompt for gameplay decisions lives in
`games/cyberpunk/policy_prompt.py`.

The removed HTTP layer is still in git history before `cb5c632`:

- `build_app` in `games/cyberpunk/sim_bot.py`;
- `scripts/serve_sim_bot.py`;
- the copy of the guide, `docs/ai-source/simulator-bot-v1alpha1.txt`.

## Where the operator's material is

The operator's material is kept on the Mac in the git-ignored `local/simulator-bot/` of the main checkout, never in a
commit:

- `bot-developer-guide-v1alpha1.txt`: the guide as supplied on 2026-09-25. It is identical, apart from line endings,
  to the copy deleted in `cb5c632`.
- `bot-api-v1alpha1-env-config.txt`: a second revision of the same guide.
- `sync-request-sample.json`: an example decision request with a full snapshot.

## The contract, in short

The bot is an HTTP service with two endpoints:

- **`POST /ready`**: a health and compatibility check. The bot answers whether it is ready and which API versions
  it speaks.
- **`POST /sync`**: a decision request. It carries:
  - an envelope (`apiVersion`, `event: state_sync`, `requestId`, `matchId`, `sequence`, `status`, `playerId`,
    `deadlineMs`);
  - a turn summary;
  - a pending-choice summary;
  - a snapshot of what the bot's seat can see;
  - the offered actions (`legalActions`, each with an `actionId`).

**The reply** names one offered `actionId`. Requests that are not `acting` get an acknowledgement with a null
`actionId`.

**The server stays authoritative.** It applies the chosen action itself, and falls back to a safe action when the bot
is late, invalid or wrong.

The two revisions agree on all of that. They differ only in how a bot gets registered:

| | 2026-09-25 guide | Second revision |
|---|---|---|
| Registration | The bot's author sends a profile (id, name, URL, version, timeout, API versions) to the server operator, who allowlists it | The game server is pointed at one bot service with environment variables (URL, id, name, timeout, default 3000 ms) |
| Bot URL | May include a path; the endpoints hang off it | A plain host and port in the example |
| How players reach it | Chosen from the site's Play Vs AI | Registered at startup beside the built-in bots and listed by an API route |

## Checked on 2026-12-04

The example request was run through today's code, with no model:

- `decision_from_record` accepts it unchanged, with 4 offered actions.
- `baseline_action_id` picks the Play of Corpo Security.
- `policy_prompt.build_choice_messages` builds a prompt (`local-choice-v4`).

The gaps:

1. **No HTTP layer.** `/ready`, `/sync`, the acknowledgement path for requests that are not `acting`, and the body
   and read limits were removed with the bridge.
2. **The model cannot read the sim's board well.** The renderer formats this engine's observations, so the sim
   snapshot comes through as a raw dump of nested fields: about 2,700 characters for a small opening position.
3. **No card text reaches the model.** The sim names cards in underscore form (`corpo_security`), while this
   repository keys cards by slug (`corpo-security`), so `card_reference` finds nothing. A mapping must be checked
   against the card list, since several cards share names and a card's identity is its slug.
4. **The rules may differ.** The sample's snapshot gives a Call cost of 2, while the rules snapshot here (11.14.1)
   says a Call costs 1 €$. Its `rulesVersion` is only a placeholder. Inside a sim match, the sim's offered actions
   decide what is legal, so what the model knows about the rules may disagree with them.
5. In the sample, `possibleActions` is a placeholder string. The parser reads only `legalActions`, so it does no
   harm.

## Proposed steps

Each step is its own scope and PR, and needs Cody's approval first.

- **B. The HTTP layer.**
  - `POST /ready` and `POST /sync` over `PolicyRunner`, and a serve script, recovered from history and brought up to
    date.
  - Tests use requests written here, not the operator's sample.
- **C. Model input for sim matches.** A renderer for the sim snapshot and the card-id mapping, with a policy prompt
  version bump.

**Open question:** which server a bot would talk to. The candidates:

- a self-hosted sim server;
- the public site;
- the test server `https://test.cyberpunk-tcg-sim.online/creator-studio/`, which Cody named on 2026-12-04.
  - An automated read of that page got HTTP 403 (Forbidden).
  - Cody's screenshot from a phone shows Creator Studio is a board sandbox. You set up both sides, save a starting
    scene, then present it, play it out and restart. Its controls are Setup, Cards, Controls, Undo, Restart Scene,
    Menu, Log, Settings and Standard UI.
  - That screen shows no bot registration or bot settings.
  - If the sandbox runs the sim's own rules, it could build exact positions for testing a bot, and settle rules
    questions such as the Call cost.

Given the cease and desist, this is Cody's call, and nothing connects to any server until it is made.
