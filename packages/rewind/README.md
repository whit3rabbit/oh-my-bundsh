# @bundsh/rewind

Takes back what a turn did to your files, and brings it back if you change your mind. On by default. Turn it off with `bundsh plugin disable rewind`, then restart `bundsh`.

## Use

| | What it does |
| --- | --- |
| `/undo` | Puts the files back as they were before the last turn that changed any. Type it again to go back one more turn |
| `/redo` | Brings back the changes that you undid last |
| **Undo changes**, below an answer | The same for that turn, whichever it is |
| **Undo and edit message in a new session** | Also starts a session from before the turn, with your message in the box. Nothing is sent until you send it. The old session stays |

You always see the files first, and nothing is written before you agree. Created files are deleted, deleted ones come back, and renamed ones get their old name.

The agent reads with your next message which files were put back, so it does not count on changes that are gone. It has no tool to undo anything itself.

## Files that stay as they are

A file is put back only if it still holds exactly what the turn left there. The list says why the others stay:

- It changed, was deleted or became a link since then. To undo an older turn, first undo the later ones that changed the same file.
- It is outside the folder of the session, or a folder above it became a link to somewhere else.
- It is not text, is larger than 2 MB, or only its permissions changed.
- Git converts it, as Git LFS does. What Git stores is then not what was in your folder.

Undo waits until the turn has ended. It does nothing in a session that may only read files, or that runs on a remote host.

## Limits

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

Makes no network requests, and saves nothing of its own. Its routes answer only the signed-in owner.

## For developers

The engine's `workspaceChanges.contents()` gives the exact bytes of a file at the start and at the end of a turn. An engine without that method logs a warning, and the plugin adds nothing. `src/rewind.ts` compares and writes through the engine's `fs`, with the session's sandbox policy and the version that it compared. It does not report the new content as read, so [read-guard](../read-guard/README.md) makes the agent read a file again before it edits it.

`src/client` registers in the slot `conversation.chat.turnTail`. The browser cannot load TypeScript, so its build is committed in `lib`. After a change there or in `src/shared.ts`, run `bun scripts/build-rewind.ts`.

## Origin

Written for bundsh.
