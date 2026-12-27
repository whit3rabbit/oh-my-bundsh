# @bundsh/read-guard

Refuses to change a file that the agent has not read in this session, or that has changed since. The agent is told to read the file first and does so itself, so you have nothing to do.

It protects work that you have not committed: without it, `write` replaces a file with whatever the agent believes is in it.

| Case | Result |
| --- | --- |
| `write`, `edit` or `apply_patch` on a file the agent has not read | Refused. Works after a `read` |
| The same after a command, a formatter or you changed the file | Refused until the file is read again |
| A new file, or another edit after the agent's own | Works |
| `ast_edit` ([tool-ast](../tool-ast)) and `lsp_rename` ([lsp](../lsp)) | Work on unread files, because they read each file themselves. Refused if a file changes before they write it |

It is on by default. To turn it off, run `bundsh plugin disable read-guard` and restart `bundsh`.

## Limits

- It does not cover the shell. `sed -i` or a script can change any file that the sandbox allows.
- Reading a part of a file counts as reading it. `cat` in the shell does not count.
- An `ast_edit` or `lsp_rename` that fails while it writes can leave files marked as read that it did not change.
- Every resumed session and every subagent starts with nothing read.
- A formatter that runs after each edit costs an extra read each time.

## Origin

The rules are the engine's own ([dsh-fs-observation-policy](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/fs/fs-observation-policy)), which ships switched off. This package turns them on. We chose it over plugins that replace the edit tool with line hashes, because those change the tools and prompts for every model.
