# @bundsh/inbox

A list of what people ask of one account, such as a bot of your team: comments that name it, new issues that name it, and open issues and requests that are assigned to it. It reads GitHub, GitLab and Gitea.

It is off by default, and reads through **GitHub, GitLab & Gitea** in the [Git](../git) plugin (which is off by default too). Turn on the inbox, restart `bundsh`, and toggle **GitHub, GitLab & Gitea** on under **Settings > Git**:

```sh
bundsh plugin enable inbox
```

## Use it

Open **Inbox** on the left, enter the address of a repository and the name of the account to look for, and press **Add**. Up to 50 repositories fit, each with an account of its own.

| Shown as | What it is |
| --- | --- |
| Mention | A comment, or the description of an issue or request, with `@name` in it. Quotes, code, hidden comments and what the account wrote itself do not count |
| Assigned | An open issue or request that is assigned to the account |

- The title opens the entry on its host. **Done** hides it here and changes nothing there. **Show done** brings it back.
- **Make a card** puts the entry on a board of [Kanban](../kanban), see below.
- The list looks back 14 days. A mention in an older description is not news. An assignment is shown as long as something happened there in that time.
- **Edited** means that the text was changed after it was posted.
- Your sign-in with `gh`, `glab` or `gt`, or your token under **Settings > Git**, must be able to read the repository. It may be another account than the one you look for.

## Make a card

If a workspace has a board, press **Make a card**, choose the board and press **Add to To do**. The entry is then done, and says which card it became. Choose the workspace that has the code of this repository: the inbox does not know it, and suggests a board only if there is one alone or one with the name of the repository.

Nothing starts yet. On the board, **Start** first shows the whole text, who wrote it, and a warning that it is not yours. You can change it before.

The card says in our words who asks for what and where. The title and text from the host are in a block of their own, marked as the words of somebody else, and the agent is told to work on them only as far as they are about the project. **That is advice to a model, not a barrier.** Read the text before you start the card, above all from people you do not know. The card holds the text as it was read last, without the rest of the conversation, and at most 15,000 characters of it.

## Run an agent on an entry

A run lets an agent work on an entry at once, in a Git worktree of its own. It needs Git worktrees in the [Git](../git) plugin, which are on by default (toggle in **Settings > Git > Worktrees**).

Press **Run…**, read the whole text that the agent will get, choose the workspace that has the code, and press **Start run**. The workspace must be the top folder of a Git repository with a commit. The worktree starts from that commit, so changes that you did not commit are not in it.

| | In a run |
| --- | --- |
| It can | Read, search and change files in its worktree |
| Its tools cannot | Run commands, go online, use files elsewhere or those of Git, start other agents, use MCP servers, or get wider permissions |
| It leaves | A session you can open, and uncommitted changes on a new branch. It commits, pushes and posts nothing by itself: see [Send an answer or a draft](#send-an-answer-or-a-draft) |

So it cannot run the tests either. For work that needs commands, make a card instead, or fork the session: a fork is not limited like this.

These limits hold for the session for good, also when you open it again and write to it. They come from the code, not from the text for the model.

A run ends when the agent is done, when you press **Stop**, when it asks for something that needs your answer, or at a limit. A run that ended never starts again by itself, also not after a restart. **Change limits** sets them:

| Limit | Default |
| --- | --- |
| Runs in 24 hours | 10 |
| Minutes for one run | 30 |
| Tokens in 24 hours, sent and received, with those from the cache | 5,000,000 |

One run works at a time, over all windows and processes of `bundsh` with the same home. Tokens are counted when an answer is complete, so the last one can go over the limit. A provider that reports no tokens counts as 0.

Under **Runs** are the last 20 runs: the entry, who wrote it, how it ended, the time, the tokens, the branch, and how many calls were refused. Worktrees stay in `.agents/worktrees` until you remove them in the sidebar's Git tab (**Worktree > Remove this worktree**) or with `git worktree remove`.

### An answer can send something out in a browser

**In a browser, opening the session of a run can send content of your files to a stranger.** The chat loads the images in an answer as soon as it shows it. A hostile text can persuade the model to put what it read in the worktree into the address of an image. The [desktop window](../../docs/DESKTOP.md) loads no images from other computers. In a browser, look at the changes in the worktree with Git instead of opening the session, if you do not trust the text. The same holds for a card, and for any session that read text of strangers.

## Send an answer or a draft

The inbox can write to the host as the account that it looks for, never as you. This needs a token of that account:

1. Use a separate account, and give it only the right to write in the repository: **Write** on GitHub and Gitea, **Developer** on GitLab. An account that can manage the repository is refused, and so is the one that you are signed in with. It is also refused if the host does not say what it may do. On GitLab, it must therefore be a member of the project or of a group with access, also for a comment in a public project. Roles that your company made itself are not checked.
2. Signed in as that account, make a token: on GitHub a fine-grained one for this repository with write access to Contents, Issues and Pull requests, on GitLab one with the scope `api`, on Gitea one with write access to repository and issue and read access to user.
3. In **Inbox**, press **Add token** at the repository, and **Check and save**. All repositories on that host with the same account use it. Over a connection without encryption, the page takes no token.

Then a run that is over has two more buttons. Both first show everything that will be sent, and only **Send as** sends it:

| | What it sends |
| --- | --- |
| **Answer…** | One comment on the issue or request of the entry. It starts with what the agent said last, and you can change it |
| **Open a draft…** | A new branch `bundsh/inbox-…` with one commit, and a draft pull or merge request to the default branch. You see every changed line, and can change the title and description |

- **Read all of it.** The agent wrote it after it read text of others. On many hosts, CI runs the code of a new branch at once, and can have the secrets of the repository.
- What you saw is what is sent, also if a file changes in the meantime.
- A draft is refused if the run changed a file that starts programs or steers agents: CI files, `.github`, `CODEOWNERS`, Git hooks, `.gitattributes`, settings of editors, `AGENTS.md`, `CLAUDE.md` and the like, also under a name that macOS or Windows takes for the same. Look at such changes, and push them yourself. This cannot find everything: CI also runs the scripts and tests of the project itself, so `package.json` and `.npmrc` are not refused.
- Text or files with something new that looks like a key are refused, and lines that GitLab would run as a command, such as `/merge`.
- Only files that the agent wrote with its tools are sent, not others that you changed in the worktree. If you deleted one of them, it is left out.
- The host must have the commit that the run started from, so push it first. If the default branch lacks commits before it, the page says so, because the draft shows them too.
- Each is sent once. If no answer comes, the page says that it is not clear, and does not try again by itself. If something was sent or tried since you opened the text, also in another window, you must open it again first.
- It cannot merge, approve, close, delete, force, or write to a branch that exists.
- **Another bot could still do that for it.** Some bots take a comment as an order, such as `@dependabot merge` or `bors r+`, and may obey this account because it can write. No list of such commands can be complete, so nothing is refused for that. Look for them before you send.
- Forks, files over 1 MB, files of Git LFS and files that are not text are not supported.

## When it goes online

Only while its page is open and visible: when you open it, every 2 minutes, and with **Check now**. One check takes 2 to 16 requests for each repository, depending on the host and on how much happened. It never goes online at startup or in the background. During a run, the agent's messages go to your model provider, as in any session.

It contacts only the hosts of the repositories that you added, through `gh`, `glab` and `gt`, or itself with your token of **Settings > Git**. Every request of the list reads. Only when you add a token, or press **Answer…**, **Open a draft…** or **Send as**, bundsh asks the host itself, with the token of the separate account.

## Limits

- No work starts by itself, and the agent gets no tool for the inbox. It hears of an entry only through a run or card that you started, or when it reads the board.
- On GitHub and GitLab it reads the newest 300 entries of each kind. On Gitea it reads the oldest 500 comments of the 14 days first, because the server has no other order. If there were more, the page says so.
- Gitea sends no comments on lines of code here, so mentions in those are missing.
- A comment on an issue that was not read has no title, only its number.

## What it stores

`~/.bundsh/inbox/inbox.json`, readable only by you: the repositories, the account names, and the numbers of the entries that are done. Also which cards you made. `inbox.lock` beside it serializes updates across `bundsh` processes. Titles and texts stay in memory, except those of a card, which Kanban stores until you delete the card, and those of a run, which are in its session. `runs.db` beside it is the log of the runs and their limits, without any title or text: also the names of the files that a run wrote, and the address of what you sent. **Remove** deletes what is stored here about a repository, but no card and no token.

A token is in `~/.bundsh/.credentials.yaml`, with the keys of your model providers. It is plain text that only you can read. **A session with a shell runs as you, so it could read the token too.** A run cannot, because it reads only its worktree. **Remove token** deletes it here. End it on the host as well.

## Safety

The engine takes some text in your messages for more than text: a reference to a session or plugin (`dsh-session:`, `dsh-plugin:`) adds its content, and `/name` loads that skill. In a card or run, such text of others does nothing: one character of it is written as its number, such as `[U+002F]planted`.

Everything in the list was written by others. The page shows it as text, with hidden characters as numbers, such as `[U+202E]`. Only the signed-in owner of `bundsh` can use the page.

A run treats its text as hostile: it may well persuade the model. What the model can do then is change files in the worktree. **Read the changes before you run, build or commit them**, above all scripts, CI files and agent instructions. Hooks of [marketplace](../marketplace) plugins that you allowed also run in a run.

## For developers

- [src/mention.ts](src/mention.ts) decides what belongs in the list, [src/inbox.ts](src/inbox.ts) when to read, [src/card.ts](src/card.ts) writes a card, [src/runs.ts](src/runs.ts) starts and ends a run, [src/confine.ts](src/confine.ts) decides what it may do, [src/log.ts](src/log.ts) keeps its log, [src/outbox.ts](src/outbox.ts) prepares and sends an answer or draft, [src/diff.ts](src/diff.ts) shows its changes, and [src/store.ts](src/store.ts) keeps the file.
- The plugin starts no program itself. It asks the service `bundshForgeEvents`, which `git` offers in [events.ts](../git/src/events.ts), and for cards `bundshKanbanCards`, which `kanban` offers in [cards.ts](../kanban/src/cards.ts). A run uses the service `worktrees` of the engine. What it sends goes through `bundshForgeBot`, which `git` offers in [bot.ts](../git/src/bot.ts) and which holds the rules and the token.
- After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-inbox.ts`.

Written for this repository. MIT, see [LICENSE](LICENSE).
