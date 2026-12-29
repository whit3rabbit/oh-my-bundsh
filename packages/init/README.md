# @bundsh/init

`/init` has the agent read your project and write `AGENTS.md`, the instructions that every later session in it starts with. If the project has one, the agent improves it. On by default. Turn it off with `bundsh plugin disable init`, then restart `bundsh`.

## Use

| Command | What it does |
| --- | --- |
| `/init` | Writes or improves the file |
| `/init <notes>` | The same, with what matters to you: `/init We never edit files in gen/ by hand` |
| `/init Update CLAUDE.md too` | Notes can also ask for `CLAUDE.md`, which `/init` leaves alone otherwise |

Afterwards, read the file. Every session follows it, so a wrong line costs more than a missing one.

- **Which file:** always `AGENTS.md`, in the folder of the session. The agent takes over what is true for any agent from a `CLAUDE.md`, and leaves that file as it is. The engine reads both, so the agent tells you if they now repeat each other.
- **What goes in:** how to install, build and test, how the parts fit together, and the traps of the project. Not general advice, and no secrets.
- **While the agent works**, the command waits until the turn has ended.

It has no settings, and adds no tool.

## Limits

- **It is a message, not a program.** What you get depends on your model. The rules above are in [the prompt](src/prompt.ts), and nothing enforces them.
- The chat shows the whole prompt as your message, because it is what the model gets.
- The agent needs permission to write in the folder. In a read-only session it can only ask for it.
- It writes one file, unless your notes ask for more. It does not make others for folders inside a large repository.

## What it contacts

Nothing by itself. The agent sends what it reads to the model you chose, as with any message.

## Origin

Written for this project. Claude Code, Codex and opencode have a command of the same name. Always writing `AGENTS.md`, and asking of each line whether an agent would miss it, follow [opencode](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/plugin/command/initialize.txt). No text was copied.
