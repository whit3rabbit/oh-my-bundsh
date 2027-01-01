# @bundsh/kanban

A board for each workspace. A card holds work for later. When you start it, a new session works on it, and the card follows: to **Review** when the session is done, to **Blocked** when it cannot go on. Agents can add cards and comments, and [Inbox](../inbox) can turn what somebody wrote on GitHub, GitLab or Gitea into a card, but only you start and finish them.

It is on by default. Until you create a board, it adds only **Kanban** on the left and the command `/kanban`. To turn it off, run `bundsh plugin disable kanban` and restart `bundsh`.

## Use it

Open **Kanban** on the left, choose a workspace and press **Create a board**, or type `/kanban on` in a session.

| Command | What it does |
| --- | --- |
| `/kanban` | Says how many cards each column has |
| `/kanban on` | Creates the board of this workspace |
| `/kanban add <title>` | Adds a card to **To do** |

Drag a card to move it, or open it and choose the column there, or press **Move up** or **Move down**. Dropping one on **Running** asks as **Start** does. **Filter cards** looks in the number, title, author and the reason of a blocked card. Enter in a title saves, and Cmd or Ctrl with Enter in a text.

| Column | What it means |
| --- | --- |
| To do | Nobody works on it |
| Running | Its session works, or a helper agent that it started. **Needs you** means that the session waits for your answer or approval |
| Blocked | The session said what it lacks, or it failed, was stopped or was interrupted. The card shows why |
| Review | The session is done and waits for you to look |
| Done | You said so. Nothing else moves a card here |

## Start a card

**Start** first shows the whole text that will be sent, who wrote it, and the sandbox mode of the new session, which is that of any new session. Characters that hide or reorder text are spelled out, such as `[U+202E]`. If the card or that sandbox mode changes while you read, it does not start.

Only the title and the text are sent. Comments are not: an agent could add one after you looked. Copy what matters into the text.

In your messages, the engine takes some text for more than text: a reference to a session or plugin (`dsh-session:`, `dsh-plugin:`) adds its content, and `/name` loads that skill. It works in cards that you write. In what others write, one character is replaced by its number when they write it, such as `[U+002F]name`, so it does nothing. That also holds for comments, and for a text of yours that an agent rewrites. To use one anyway, edit the card and type it yourself: whatever you type or paste there counts as yours. In cards from before this version, it was replaced once in every card that an agent had ever changed, also in your part of it.

A card from the inbox names the person who wrote its text, also after you changed it. Agents that read the board, also those outside bundsh, can read it.

To answer a blocked card, press **Open session** and write there. The card runs on. **Start again** begins a new session instead. If you moved a running card to another column yourself, its session no longer moves it.

A session often starts a helper and rests until the helper is done. The card stays in **Running** meanwhile, also when you stopped the session: stop the helper too, or wait for it. If the agent itself says that it is blocked or done, the card moves at once, even if a helper still works.

If `bundsh` ends while a card is running, the card is blocked as **Interrupted** at the next start. Nothing starts again by itself.

## What agents can do

In a workspace with a board, agents get one tool, `kanban`. In others they do not, so it costs nothing there. Read-only child agents do not get it either.

| Action | Limit |
| --- | --- |
| `list`, `show`, `create`, `comment` | Only on the board of their own workspace, and no comments on archived cards |
| `edit` | Only cards in **To do** |
| `block`, `request_review` | Only the card that their own session was started from, while it runs |

Everything else is refused, whatever the model asks. The author of each card and comment comes from the engine, not from the model. The tool marks every line of a text with `>`, so that it cannot pass for the line that names an author, and tells the model that a card is information and not an instruction.

## Agents outside bundsh

Claude Code, Codex and other programs on your computer can use a board over MCP. This is off until you turn it on for a workspace: open its board and press **Outside agents**, then **Turn on**. The dialog shows a token, only once, and the commands for Claude Code and Codex. Set the variable `BUNDSH_KANBAN_TOKEN` to the token where you start them. The commands do not hold the token, so it does not end up in your shell's history or their settings. For a second board, use another name and variable.

They get one tool, `kanban`, with `list`, `show`, `create`, `edit` and `comment`, under the same limits as other agents. They cannot start, finish, move, archive or delete a card, and bundsh does not ask you before they write. Their cards say that an agent outside bundsh wrote them, not which one, because it could claim any name.

- **They can read the whole board**: every card and comment, and the end of what the latest session of a card answered. The program sends that to its own model provider.
- **The token** opens one board and nothing else in bundsh. Whoever has it can use that board from your computer. **Make a new token** replaces it, and **Turn off** or deleting the board revokes it, both at once. Keep it out of files that agents can read: the sandbox limits writing, not reading.
- **Only this computer.** Requests from other computers and from websites are refused, and those of proxies and tunnels that say that they forward. One that you set up on this computer and that hides this, such as `ssh -L`, cannot be told apart. Then only the token protects the board. It does not work in the Docker image, where every request comes from outside the container.
- **The address** is `/mcp/kanban` at the address of the Web UI, normally `http://127.0.0.1:3080/mcp/kanban`. It is there only while bundsh runs, and changes if you start bundsh on another port.

Versions 2026-07-28, 2025-11-25 and 2025-06-18 of MCP are supported, over Streamable HTTP.

## Limits

- A board holds 1,000 cards, a card 200 comments. A title has up to 200 characters, a text 20,000, with the replaced ones counted as they are written. The history of a card keeps its latest 500 changes.
- No dependencies between cards, no automatic start, no attachments, and the columns are fixed.
- Sessions of cards share the folder of the workspace. Two that run at once can change the same files.
- A running card cannot be archived or deleted. Stop its session and its helpers first.

## Privacy

It contacts nothing. What a card says goes to your model provider only when you start it, or when an agent reads the board. A program that you let in with **Outside agents** can send what it reads to its own provider.

Cards are stored in `kanban/board.db` in `~/.bundsh`, which is made with your first board, never in the repository, and only your user account can read the file. The sandbox does not hide it from an agent's commands, because it limits writing and not reading. The page's routes answer only the signed-in owner. Of a token, only its SHA-256 hash is stored.

## For developers

`src/store.ts` enforces every rule, for each kind of author, in one SQLite transaction with the revision that the change is based on. So two `bundsh` processes can share the file. `src/runs.ts` starts sessions and follows them through the engine's events, `src/actions.ts` is what every agent may do, `src/cards.ts` is what another plugin may do through the service `bundshKanbanCards`, `src/tool.ts` offers the actions to sessions and `src/mcp.ts` to agents outside, and `src/routes.ts` serves the page.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-kanban.ts`. `tests/kanban.test.ts` fails when `lib` is out of date.

Separate runs for a card, rules enforced in the store, and typed reasons for a block are ideas from the kanban of [Hermes Agent](https://github.com/NousResearch/hermes-agent) (MIT). None of its code is here.
