# @bundsh/memory

Lets the agent remember things between sessions. It saves short notes by itself, such as how you want it to work or why something was decided, and later sessions start with a list of them. Each note shows below the answer that saved it, where you can read, change or delete it.

It is on by default. Until there is a note, it adds only the tool `memory`, the command `/memory` and the page **Settings > Memory**. To turn it off, run `bundsh plugin disable memory` and restart `bundsh`. The notes are kept.

## Who writes notes

- **The agent**, while it works, without asking. Below the answer you then see **Saved to memory**, with the note and where it applies. Click it to read the rest, and to **Edit** or **Delete** it.
- **A second look**, after a session has been quiet for two minutes. A model reads what you typed and what the agent answered since the last time, and saves up to three notes that the agent missed. It looks at most once every ten minutes for each session.
- **You**, on the page or with `/memory add`.

A note is for **this project** or for **all projects**. A project is the folder of its workspace, and its worktrees share the notes.

## Commands

| Command | What it does |
| --- | --- |
| `/memory` | Says whether memory is on here, and lists the notes |
| `/memory add <text>` | Adds a note for this project |
| `/memory add global <text>` | Adds a note for all projects |
| `/memory forget <name>`, `/memory forget global <name>` | Deletes one |
| `/memory clear project`, `/memory clear global` | Deletes all of them, after a question |
| `/memory off`, `/memory on` | Turns memory off or on in this project |

**Settings > Memory** does the same for every project, also one whose workspace is gone. There you can also turn off the second look.

While memory is off in a project, its sessions get no notes, also not those for all projects, and save none. What an open session already knows stays in it.

## What the agent gets

With your first message, a session gets one line for each note: its name, where it applies, its date and a description, at most 6,000 characters in total. If there are more, the oldest are left out, and the agent can search for them. The list comes again only after the notes changed or the conversation was compacted. The agent is told that notes can be out of date, and that your message and `AGENTS.md` come first.

With the tool `memory` it can save, read, search and delete. Child agents, sessions in Chat mode and the runs of [Inbox](../inbox) get neither the tool nor the list. In a read-only session the agent can still save notes, because they are not files of your project.

## Files

Notes are Markdown files in `~/.bundsh/memory` (or below `BUNDSH_HOME`), never in your repository. They have the format that Claude Code uses, and you can edit them by hand.

```text
settings.json                the two switches
global/<name>.md             for all projects
projects/<project>/<name>.md for one project
```

There can be 200 notes for each project and 200 for all projects, each with a description of 200 characters and a text of 4,000. A file that cannot be read is listed on the page, and never changed or deleted.

## Limits

- **Deleting a note deletes its file**, not what sessions already said. Their logs keep it, and an open session may still know it.
- **Moving a project's folder** separates it from its notes. They stay on the page under the old path.
- **If bundsh closes before the two minutes are over**, there is no second look at that session.
- **A note can be wrong.** A model wrote it.

## Safety

Because nobody is asked, text in a file or on a website could try to get itself remembered. So:

- **A note for all projects needs your words.** The agent must quote what you typed in that session, and the plugin checks that you did. The same holds for changing or deleting a note that you wrote, which the second look can never do. This makes it harder, but is no proof that the note says what you meant: look at what shows below the answer.
- **The second look never gets what tools returned**, only what you typed and the answers of the agent. An answer can still repeat such text. In a card from [Inbox](../inbox) (including one put on [Kanban](../kanban)), the part that somebody else wrote is left out.
- **Keys and passwords**: a note with a known form of key, a private key or an address with a password is refused. A password in a sentence is not recognized.
- **Characters that cannot be seen** are spelled out.

## Privacy

Notes go to the model provider of each session that gets the list. The second look sends one request to the auxiliary model that you chose under **Settings > Models** (where **Memory** also has its own slot), or else to the model of the conversation: at most 24,000 characters, and an answer of at most 2,000 tokens. If you chose an auxiliary model of another provider, that provider gets what you typed and the answers. Nothing else goes online, and nothing runs at startup.

## Why it works this way

Studies give little hope that an agent solves more coding tasks with notes that it wrote itself: in [one](https://arxiv.org/abs/2609.23570), 11 of 12 combinations of a memory system and a model did no better than without, and in [another](https://arxiv.org/abs/2611.01718) three systems stayed within 0.4 points of no memory. So this one is small and easy to check, and keeps what the code cannot tell: what you want, and why something was decided.

- **Short notes, not transcripts.** In the first study, most failures lay in the record that the memory supplied, and pieces of transcripts brought along old instructions and tool output.
- **Files with a short list, and no search by meaning.** Claude Code, Codex and Hermes also build on Markdown files. Reading 400 notes, the most that a session can have, took 15 ms on a Mac, and the model sees the descriptions itself.
- **Rules in code instead of questions.** In [tests of 24 setups](https://arxiv.org/abs/2607.27080), harmful content stayed in memory in 84% of cases. A question for each note would soon be answered without reading, so the plugin limits what a note can reach, and shows each one.

Whether these notes help has not been measured, and one study found that memory made the strongest models worse. [Why memory works the way it does](../../docs/MEMORY.md) has the evidence, what speaks against each choice, and what would change our mind.

## For developers

- The rules about who may write what are in [src/store.ts](src/store.ts), not in the tool, so that no way in can miss them.
- The list is a message of its own ([src/context.ts](src/context.ts)), not a part of the system prompt, so the provider's cache keeps working.
- The config `quiet` and `gap` set the times of the second look in milliseconds. They are for tests.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-memory.ts`.

## Origin

Written for bundsh. The idea of typed notes with a short list comes from Claude Code, and that of a second look from Codex.
