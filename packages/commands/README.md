# @bundsh/commands

Slash commands that need no plugin of their own. On by default, and turned on or off together: `bundsh plugin disable commands`, then restart `bundsh`. There are no settings, and the model gets no tool.

| Command | What it does |
| --- | --- |
| [`/init`](#init) | Has the agent write `AGENTS.md` for your project |
| [`/undo`, `/redo`](#undo-and-redo) | Take back what a turn did to your files, and bring it back |

It also keeps the keyboard in place on the pages of all bundsh plugins. Browsers drop the focus when a button is disabled while it works, or removed with its row. This puts it back on the button, on the next row or on the heading. It changes nothing on the pages of the engine and of other plugins.

## /init

Has the agent read your project and write `AGENTS.md`, the instructions that every later session in it starts with. If the project has one, the agent improves it.

| Command | What it does |
| --- | --- |
| `/init` | Writes or improves the file |
| `/init <notes>` | The same, with what matters to you: `/init We never edit files in gen/ by hand` |
| `/init Update CLAUDE.md too` | Notes can also ask for `CLAUDE.md`, which `/init` leaves alone otherwise |

Afterwards, read the file. Every session follows it, so a wrong line costs more than a missing one.

- **Which file:** always `AGENTS.md`, in the folder of the session. The agent takes over what is true for any agent from a `CLAUDE.md`, and leaves that file as it is. The engine reads both, so the agent tells you if they now repeat each other.
- **What goes in:** how to install, build and test, how the parts fit together, and the traps of the project. Not general advice, and no secrets.
- **While the agent works**, the command waits until the turn has ended.

Limits:

- **It is a message, not a program.** What you get depends on your model. The rules above are in [the prompt](src/init.ts), and nothing enforces them.
- The chat shows the whole prompt as your message, because it is what the model gets.
- The agent needs permission to write in the folder. In a read-only session it can only ask for it.
- It writes one file, unless your notes ask for more. It does not make others for folders inside a large repository.

## /undo and /redo

| | What it does |
| --- | --- |
| `/undo` | Puts the files back as they were before the last turn that changed any. Type it again to go back one more turn. It skips turns of which nothing can be put back |
| `/redo` | Brings back the changes that you undid last |
| **Undo changes**, below an answer | The same for that turn, whichever it is |
| **Undo and edit message in a new session** | Also starts a session from before the turn, with your message in the box. Nothing is sent until you send it. The old session stays |

You always see the files first, and nothing is written before you agree. Created files are deleted, deleted ones come back, and renamed ones get their old name.

The agent reads with your next message which files were put back, so it does not count on changes that are gone. It has no tool to undo anything itself.

### Files that stay as they are

A file is put back only if it still holds exactly what the turn left there. The list says why the others stay:

- It changed, was deleted or became a link since then. To undo an older turn, first undo the later ones that changed the same file.
- It is outside the folder of the session, or a folder above it became a link to somewhere else.
- It is not text, is larger than 2 MB, or only its permissions changed.
- It looks new, but may have been there before the turn, so undo does not delete it. This is so when Git ignored the file before, or when its file system does not say how old it is. If the turn took rules out of a `.gitignore` or added an exception, or changed over 500 files, new and renamed files stay, except those that the `write` tool created.
- Git converts it, as Git LFS does. What Git stores is then not what was in your folder.

Undo waits until the turn has ended. It does nothing in a session that may only read files, or that runs on a remote host.

### Limits

- **Only since bundsh started.** The engine keeps the files of a turn until bundsh stops. For anything older, use Git.
- **Outside a Git repository**, only changes by the agent's file tools are covered, not those by shell commands. Files that Git ignores are treated the same way.
- **What you changed yourself during a turn counts as part of it**, because the engine compares the folder before and after. Look at the list.
- A session that you forked cannot undo turns from before the fork. Use the original session.
- Changes in submodules, and turns of child agents that run on after the turn, are not covered.
- A deleted file that was executable comes back without that permission. The result names it. A folder that becomes empty stays.
- Where Git changes line endings, a file can come back with the ones that Git uses.
- Only files are undone. Commits, installed packages and anything else that a command did stay.
- Attachments of a message are not copied to the new session.

## Privacy

Makes no network requests, and saves nothing of its own. With `/init`, the agent sends what it reads to the model you chose, as with any message. The routes of the button answer only the signed-in owner.

## For developers

A command has a file or a folder in `src`, and `src/index.ts` registers it. One that needs more services than `commands` waits for them alone.

The engine's `workspaceChanges.contents()` gives the exact bytes of a file at the start and at the end of a turn. An engine without that method logs a warning, and `/undo` and `/redo` are missing. `src/rewind/rewind.ts` compares and writes through the engine's `fs`, with the session's sandbox policy and the version that it compared. It does not report the new content as read, so [read-guard](../read-guard/README.md) makes the agent read a file again before it edits it.

`src/client` registers in the slot `conversation.chat.turnTail`. The browser cannot load TypeScript, so its build is committed in `lib`. After a change there or in `src/rewind/shared.ts`, run `bun scripts/build-commands.ts`.

## Origin

Written for this project. Claude Code, Codex and opencode also have `/init`. Always writing `AGENTS.md`, and asking of each line whether an agent would miss it, follow [opencode](https://github.com/anomalyco/opencode/blob/dev/packages/core/src/plugin/command/initialize.txt). No text was copied.
