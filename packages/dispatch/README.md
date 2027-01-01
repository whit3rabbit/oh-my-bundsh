# @bundsh/dispatch

Lets the agent hand work to helpers that run in the background, and lets your sessions send each other messages. A helper reports back by itself when it is done.

| Command | What it does |
| --- | --- |
| `/fork [options] <prompt>` | Starts a background task that knows this conversation up to the last completed turn |
| `/agents` | Shows how many helpers run, the limit, and the tree of helpers |
| `/talk <target> <message>` | Sends a message to a helper, a session that you `@`-mention, or a session that started in the same directory |
| `/team [on\|off\|status]` | Turns the engine's Agent Teams mode, a shared task board, on or off for this session and its helpers |

`/fork` takes these options before the prompt:

| Option | Meaning |
| --- | --- |
| `--ro` | A read-only task. Cannot be combined with the worktree options |
| `--worktree` | Works in a Git worktree of its own. Without it, the task works in your files |
| `--name <name>` | A short name for the task: up to 32 lower-case letters, digits or hyphens, starting with a letter |
| `--branch <branch>`, `--from <ref>` | The new branch, and where it starts. Both imply `--worktree` |

It is on by default. To turn it off, run `bundsh plugin disable dispatch` and restart `bundsh`.

## Tools of the agent

| Tool | What it does |
| --- | --- |
| `dispatch_task` | Starts a read-only task: research, analysis or planning |
| `dispatch_code_task` | Starts a task that may change files, in a Git worktree of its own if possible |
| `read_transcript` | Waits for a helper or another session, then shows its progress or its last turns |
| `interrupt_agent` | Asks a helper to stop its current turn |
| `talk_to_session` | Sends a message to a helper or another session |
| `list_sessions` | Lists the sessions that started in the same directory, and those you `@`-mentioned |

There is also a skill, `talk-to-session`, that explains to the agent, or to you, when to use which.

## Read-only tasks

A task from `dispatch_task` or `/fork --ro` cannot change files, start helpers of its own, ask for wider permissions, or reach sessions outside the tree of helpers that it belongs to. This holds when your session has full access, and when the task is woken later with `send_message`. If commands are not sandboxed in your setup, the task does not start.

**You cannot widen the task's permissions either.** `/permission` with a wider mode in its session answers with an error, because its shell commands, background jobs and programs would follow. A task that an older version let you widen is read-only again when it wakes. To let its work change files, use **Fork session** in the Web UI and widen the permissions of the fork (`/fork` in the task's session starts a task that is read-only too), or have its parent start a code task.

**It can send messages only to the agents above it**, to which it reports anyway, and to read-only tasks that one of them started. A message wakes a helper that was done, and a code task that gets one may change files without asking you. So a read-only task that read a hostile page cannot have a code task do what it may not do itself. What the agents above it do with its report is up to them.

**Read-only is about files.** The task may still use the web tools, and its commands may use the network. It can read any file that your session can read.

## Code tasks

A code task has the permissions of your session, but cannot ask you for more.

**If you lower the permissions of your session, its helpers follow**, also those that work at that moment and those that wake later. A command that already runs keeps what it started with. If you raise the permissions again, only new helpers get them. To let an older helper write again, open its session and use `/permission` there. This works only while this plugin is on.

With Git worktrees turned on in [git](../git) (on by default; toggle in **Settings > Git > Worktrees**), `dispatch_code_task` uses a worktree by default, so your checkout and the directory of your session stay as they are.

- **Uncommitted changes are not in the worktree**, because it starts from a commit. The agent and the task are both told so.
- Some directories cannot have a worktree: outside Git, without a commit, read-only, or a subdirectory of the checkout. Making one also needs Node.js on your `PATH`. Otherwise the task works in your files, and the result says why. If a worktree or a branch was asked for, it fails instead.
- `/fork` works in your files unless you pass `--worktree`, `--branch` or `--from`.

## Forks

A fork, from `/fork` or from `fork: true` in either dispatch tool, inherits the completed turns of the session, not the current one. A session without a completed turn cannot be forked. A fork uses the model of your session, unless the agent names another that your settings for subagents allow.

In the Web UI's list, a task is indented under the session that started it, and so is a session that you made with **Fork session** (right-click a session, or a task). The arrow in front of a session hides everything under it. The engine draws this, so it stays when you turn this plugin off.

**While this plugin is off, a read-only task keeps its read-only sandbox, but not its other limits.** If you open it and send it a message, its agent can use more tools, and can ask you for permission to write.

## Messages between sessions

The agent may read and message these only:

- Helpers in its own tree.
- Sessions that you `@`-mentioned in the conversation. They may be from another directory.
- Sessions that started in the same directory. Archived ones and other sessions' helpers are left out.

All others are refused. A label that two mentioned sessions share is refused too.

**You are asked before the agent sends a message** to a session that you did not mention, or to one with wider permissions than its own. Otherwise an agent could have another session do what its own sandbox denies. If the permissions of that session change while you decide, the message is not sent.

A helper cannot ask you, and neither can a session with full access, where approvals are off. There such a message is refused. `@`-mention the session, or send the message with `/talk`, which also works when the other session has wider permissions. `/talk` is your own message and needs no approval. When you send one with an `@`-mention, that session also counts as mentioned until you close yours.

## Privacy

- **What `read_transcript` returns from another session goes to the model provider of the session that reads it**, which may be a different one. Reading needs no approval.
- Text from a session outside the agent's tree is marked as information, not as instructions, because it can hold text from web pages or files of strangers.
- The plugin contacts nothing itself. Its tasks send requests to their model, as every session does.

## Limits

- The engine allows 8 helpers at once in a session, and helpers cannot start helpers. Both are settings of the engine.
- If you close a session while its helper works, the result is shown at the next turn after you open it again. This list is lost when `bundsh` stops, and leaves out tasks that were stopped.
- `interrupt_agent` stops only that helper. What it started keeps running.
- Messages to other sessions need the Web UI's session services.

## Settings

Set these under `config` for the `bundsh-dispatch` row in your profile's `cordis.patch.yml`.

| Name | Default | Meaning |
| --- | --- | --- |
| `defaultWaitSeconds` | `30` | How long `read_transcript` waits if the agent does not say, `0` to `300` |
| `maxTranscriptBytes` | `24576` | Largest transcript in bytes, at least `1024` |
| `maxPendingNotices` | `32` | Results kept for each closed session, `1` to `256`. They are kept for at most 64 sessions |

## For developers

### `read_transcript`

| Argument | Default | Meaning |
| --- | --- | --- |
| `agent` | | A helper's name, an `@label`, a `dsh-session:` URI or a session ID |
| `max_wait_seconds` | `30` | `0` to `300`. `0` returns at once |
| `format` | `auto` | `auto` gives a short progress report while the target runs: the number of turns, and the current tool call or 120 characters of the latest text. `full` always gives the last turns |
| `tail_turns` | `10` | `1` to `50` |
| `include_inherited` | `false` | For a fork, also show the turns it inherited |

The wait ends early when a message for the waiting agent arrives. It does not start when the target is itself waiting for the caller, or the two would block each other. A transcript has no reasoning, and long tool results are cut. That of a fork starts with a `[PROVENANCE: ...]` line.

### Other arguments

- `talk_to_session` takes the same forms of name as `read_transcript`, and `@[label](dsh-session:...)`.
- Both dispatch tools take `provider` and `model` together, and `reasoning_effort`. A model is refused unless the settings for subagents allow it. With those off, only the session's current one works.
- `dispatch_code_task` takes `worktree`, `base_branch` and `branch_name`.
- `list_sessions` takes `limit`, 20 by default and 50 at most.

### How the boundaries are kept

- **Read-only tasks** get `sandbox/mode: read-only`, an explicit list of allowed tools, and a guard that checks each call. All three follow from the task's label, so they return each time the session is opened. A wider sandbox mode is refused before it is saved. A fork of a session with the `ptc` preset (Agent Mode) gets `run_code`, whose programs have the same limits. Other tasks get their tools directly.
- **Messages** go only through `ctx.subagents` (the same tree) or `ctx.sessionController` (other sessions).
- **`interrupt_agent`** works only for an ancestor of the target, which `ctx.subagents.interrupt` enforces. An agent cannot stop itself, a sibling, its parent or an agent of another tree.
- **Worktrees** are created on the task's own agent before its first step, so the session that started it never moves. The plugin does not mount the `Worktrees` service. It uses `ctx.get('worktrees')` when `@bundsh/project-picker` is on, and looks for `enter_worktree` (toggled in **Settings > Git > Worktrees** of `@bundsh/git`) to decide whether a task gets one unasked.
- **The terminal is left alone.** The plugin does not touch `stdin` or `stdout`, which [herdr](../herdr) uses.
