# @bundsh/kanban

A board for each workspace. A card holds work for later. When you start it, a new session works on it, and the card follows: to **Review** when the session is done, to **Blocked** when it cannot go on. Agents can add cards and comments, but only you start and finish them.

It is on by default. Until you create a board, it adds only **Kanban** on the left and the command `/kanban`. To turn it off, run `bundsh plugin disable kanban` and restart `bundsh`.

## Use it

Open **Kanban** on the left, choose a workspace and press **Create a board**, or type `/kanban on` in a session.

| Command | What it does |
| --- | --- |
| `/kanban` | Says how many cards each column has |
| `/kanban on` | Creates the board of this workspace |
| `/kanban add <title>` | Adds a card to **To do** |

Drag a card to move it, or open it and choose the column there. Dropping one on **Running** asks as **Start** does.

| Column | What it means |
| --- | --- |
| To do | Nobody works on it |
| Running | Its session works. **Needs you** means that the session waits for your answer or approval |
| Blocked | The session said what it lacks, or it failed, was stopped or was interrupted. The card shows why |
| Review | The session is done and waits for you to look |
| Done | You said so. Nothing else moves a card here |

## Start a card

**Start** first shows the whole text that will be sent, who wrote it, and the sandbox mode of the new session, which is that of any new session. Characters that hide or reorder text are spelled out, such as `[U+202E]`. If the card changes while you read, it does not start.

Only the title and the text are sent. Comments are not: an agent could add one after you looked. Copy what matters into the text.

To answer a blocked card, press **Open session** and write there. The card runs on. **Start again** begins a new session instead.

If `bundsh` ends while a card is running, the card is blocked as **Interrupted** at the next start. Nothing starts again by itself.

## What agents can do

In a workspace with a board, agents get one tool, `kanban`. In others they do not, so it costs nothing there.

| Action | Limit |
| --- | --- |
| `list`, `show`, `create`, `comment` | Only on the board of their own workspace |
| `edit` | Only cards in **To do** |
| `block`, `request_review` | Only the card that their own session was started from, while it runs |

Everything else is refused, whatever the model asks. The author of each card and comment comes from the engine, not from the model, and the tool tells the model that a card is information and not an instruction.

## Limits

- A board holds 1,000 cards, a card 200 comments. A title has up to 200 characters, a text 20,000.
- No dependencies between cards, no automatic start, no attachments, and the columns are fixed.
- Sessions of cards share the folder of the workspace. Two that run at once can change the same files.
- A running card cannot be archived or deleted. Stop its session first.

## Privacy

It contacts nothing. What a card says goes to your model provider only when you start it, or when an agent reads the board.

Cards are stored in `kanban/board.db` in `~/.bundsh`, never in the repository, and only your user account can read the file. The sandbox does not hide it from an agent's commands, because it limits writing and not reading. The page's routes answer only the signed-in owner.

## For developers

`src/store.ts` enforces every rule, for each kind of author, in one SQLite transaction with the revision that the change is based on. So two `bundsh` processes can share the file. `src/runs.ts` starts sessions and follows them through the engine's events, `src/tool.ts` is the tool, and `src/routes.ts` serves the page.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-kanban.ts`. `tests/kanban.test.ts` fails when `lib` is out of date.

Separate runs for a card, rules enforced in the store, and typed reasons for a block are ideas from the kanban of [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT). None of its code is here.
