# @bundsh/inbox

A list of what people ask of one account, such as a bot of your team: comments that name it, new issues that name it, and open issues and requests that are assigned to it. It reads GitHub, GitLab and Gitea.

It is off by default, and reads through [GitHub & GitLab](../forge), which is off by default too. Turn on both and restart `bundsh`:

```sh
bundsh plugin enable forge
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
- Your sign-in with `gh`, `glab` or `gt` must be able to read the repository. It may be another account than the one you look for.

## Make a card

If a workspace has a board, press **Make a card**, choose the board and press **Add to To do**. The entry is then done, and says which card it became. Choose the workspace that has the code of this repository: the inbox does not know it, and suggests a board only if there is one alone or one with the name of the repository.

Nothing starts yet. On the board, **Start** first shows the whole text, who wrote it, and a warning that it is not yours. You can change it before.

The card says in our words who asks for what and where. The title and text from the host are in a block of their own, marked as the words of somebody else, and the agent is told to work on them only as far as they are about the project. **That is advice to a model, not a barrier.** Read the text before you start the card, above all from people you do not know. The card holds the text as it was read last, without the rest of the conversation, and at most 15,000 characters of it.

## When it goes online

Only while its page is open and visible: when you open it, every 2 minutes, and with **Check now**. One check takes 2 to 16 requests for each repository, depending on the host and on how much happened. It never goes online at startup or in the background.

It contacts only the hosts of the repositories that you added, through `gh`, `glab` and `gt`. Every request reads.

## Limits

- It does not start any work, and the agent gets no tool for it. It hears of an entry only through a card that you made: when you start it, or when it reads the board.
- On GitHub and GitLab it reads the newest 300 entries of each kind. On Gitea it reads the oldest 500 comments of the 14 days first, because the server has no other order. If there were more, the page says so.
- Gitea sends no comments on lines of code here, so mentions in those are missing.
- A comment on an issue that was not read has no title, only its number.

## What it stores

`~/.bundsh/inbox/inbox.json`, readable only by you: the repositories, the account names, and the numbers of the entries that are done. Also which cards you made. Titles and texts stay in memory, except those of a card, which Kanban stores until you delete the card. **Remove** deletes what is stored here about a repository, but no card.

## Safety

Everything in the list was written by others. The page shows it as text, with hidden characters as numbers, such as `[U+202E]`. Only the signed-in owner of `bundsh` can use the page.

## For developers

- [src/mention.ts](src/mention.ts) decides what belongs in the list, [src/inbox.ts](src/inbox.ts) when to read, [src/card.ts](src/card.ts) writes a card, and [src/store.ts](src/store.ts) keeps the file.
- The plugin starts no program itself. It asks the service `bundshForgeEvents`, which `forge` offers in [events.ts](../forge/src/events.ts), and for cards `bundshKanbanCards`, which `kanban` offers in [cards.ts](../kanban/src/cards.ts).
- After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-inbox.ts`.

Written for this repository. MIT, see [LICENSE](LICENSE).
