# @bundsh/init

`/init` has the agent read your project and write `AGENTS.md`, the instructions that every later session in it starts with. If the project has one, the agent improves it. On by default. Turn it off with `bundsh plugin disable init`, then restart `bundsh`.

## Use

| Command | What it does |
| --- | --- |
| `/init` | Writes or improves the file |
| `/init <notes>` | The same, with what matters to you: `/init We never edit files in gen/ by hand` |

Afterwards, read the file. Every session follows it, so a wrong line costs more than a missing one.

- **Which file:** `AGENTS.md` in the folder of the session. If there is only a `CLAUDE.md`, the agent improves that one, because the engine reads both.
- **What goes in:** how to install, build and test, how the parts fit together, and the traps of the project. Not general advice, and no secrets.
- **While the agent works**, the command waits until the turn has ended.

It has no settings, and adds no tool.

## Limits

- **It is a message, not a program.** What you get depends on your model. The rules above are in [the prompt](src/prompt.ts), and nothing enforces them.
- The chat shows the whole prompt as your message, because it is what the model gets.
- The agent needs permission to write in the folder. In a read-only session it can only ask for it.
- It writes one file. It does not make others for folders inside a large repository, unless you ask for them in the notes.

## What it contacts

Nothing by itself. The agent sends what it reads to the model you chose, as with any message.

## Origin

Written for this project. Claude Code and Codex have a command of the same name.
