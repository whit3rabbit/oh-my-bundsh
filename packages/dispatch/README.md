# @bundsh/dispatch

Extends `dsh-bun`'s built-in subagent broker with Claude Code–style task dispatch, blocking transcript observation, ancestor-only interruption, cold-parent notification queueing, safe `@`-referenced and same-workspace session messaging, a built-in `talk-to-session` skill, and `/fork`, `/talk`, `/team`, and `/agents` slash commands.

## Tools

- **`dispatch_task`**: Spawns an isolated, read-only subagent for non-code work (research, analysis, planning). Enforces `sandbox/mode: read-only`, an explicit tool allowlist, and a runtime tool guard on initial creation and on every cold resume — even when the parent runs under `danger-full-access`. Refuses to start if the shell is unsandboxed. The limits belong to the task: `/permission` with a wider mode in its session answers with an error, and the task cannot ask you for wider permissions for one command. To let its work change files, use **Fork session** in the Web UI and widen the permissions of the fork (`/fork` starts a child that is read-only too), or have its parent start a code task. Pass `fork: true` to inherit completed turns from the current session (omits `agentPreset` and inherits the parent's model route) and report back automatically. A session without a completed turn cannot be forked. In a session with the `ptc` preset the task gets `run_code`, whose programs have the same limits.
- **`dispatch_code_task`**: Spawns a coding subagent against the workspace, optionally in an isolated Git worktree when `@bundsh/worktree` is enabled (`bundsh plugin enable worktree`). Worktree creation runs on the child agent before step 1, so the parent checkout and `cwd` never change. The worktree starts from a commit: **uncommitted changes are not in it**, and both the parent and the task are told so. Without `worktree` or branch options, a directory that cannot have a worktree (not in Git, no commit, read-only, or a subdirectory of the checkout) gets a task in the shared workspace, and the result says why. Pass `fork: true` to fork from this session's completed turns and report back automatically.
- **`read_transcript`**: Waits up to `max_wait_seconds` (default 30, 0 to return immediately) for a running child or authorized session to go idle. The wait ends early when a message for the waiting agent arrives, and does not start when the target is itself waiting for the caller. In `auto` mode while still running, returns a compact progress summary (turn count + latest tool call or 120-char text preview) instead of dumping the raw transcript. In `full` mode or when inactive, returns bounded recent turns (excluding raw reasoning blocks) with a `[PROVENANCE: ...]` banner for forked/seeded sessions, whose inherited turns are left out unless `include_inherited` is true. Text from outside the caller's subagent tree is marked as information, not instructions.
- **`interrupt_agent`**: Requests cancellation of a descendant's current turn (ancestor authority only, enforced by `ctx.subagents.interrupt`). Self, sibling, parent, and cross-tree requests fail closed.
- **`talk_to_session`**: Sends a message to another agent in the caller's subagent tree, a session explicitly `@`-referenced by the user, or an unarchived non-subagent session that started in the same directory. You are asked to approve a message to a session you did not `@`-reference, or to one with wider permissions than the caller. Accepts subagent names, `@label`, `dsh-session:` URIs, `@[label](dsh-session:...)` mentions, or Session IDs. A label that two referenced sessions share is refused.
- **`list_sessions`**: Lists unarchived non-subagent sessions that started in the same directory as the caller, plus any sessions `@`-referenced in the conversation, along with their canonical mention markup.

## Skill

Registers the built-in `talk-to-session` skill (`modelInvocable` and `userInvocable`) when `ctx.skills` is mounted, guiding models and users on `@`-mentions, `list_sessions`, `talk_to_session`, `dispatch_task`, `dispatch_code_task`, `read_transcript`, and `interrupt_agent`.

## Slash commands

- `/team [on|off|status]` — Toggle or inspect Agent Teams mode on the root session (`ctx.agentTeams`).
- `/agents` — Show shared capacity and the current subagent tree.
- `/talk <target> <message>` — Send a message to a subagent, `@`-mentioned session, or same-workspace session.
- `/fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>` — Fork this session through its last completed turn into a background task that reports back when finished. Works in the shared workspace unless you pass `--worktree`, `--branch` or `--from`; `dispatch_code_task` prefers a worktree.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `defaultWaitSeconds` | `30` | Default `max_wait_seconds` for `read_transcript` (`0..300`) |
| `maxTranscriptBytes` | `24576` | UTF-8 byte cap for `read_transcript` `full` output |
| `maxPendingNotices` | `32` | Maximum queued completion notices retained per offline parent |

## Trust boundaries and compatibility

- **No peer-to-peer bypass:** All messaging routes through `ctx.subagents` (same tree) or `ctx.sessionController` (explicitly `@`-referenced or started in the same directory). Cross-directory sessions that were not `@`-referenced are rejected fail-closed.
- **No sandbox bypass:** A model cannot have a session with wider permissions act for it unless you approve that message. A subagent cannot ask you, and neither can a session with full access, where approvals are off: there the message is refused, so `@`-mention the session or use `/talk`. `/talk` is your own message and needs no approval.
- **Your current model provider sees it:** What `read_transcript` returns from another session goes to the provider of the session that reads it, which may be a different one.
- **Read-only tasks stay confined:** `dispatch_task` children cannot widen permissions, call mutation tools, spawn nested subagents, or reach sessions outside their subagent tree — even after being woken later with `send_message`. Neither can you widen their permissions, because their shell commands, background jobs and programs would follow. A task that an older version let you widen is read-only again when it wakes.
- **Optional worktrees:** Does not mount `Worktrees` itself; uses `ctx.get('worktrees')` opportunistically when `@bundsh/worktree` is enabled.
- **Herdr & Bun compatible:** Pure TypeScript using only `node:*` built-ins, Bun/Web globals, and `@deepseek-ai/*` engine modules. Does not touch `stdin` or `stdout`, leaving `@bundsh/herdr`'s raw-mode keyboard inbox and OSC 7501 status reporting untouched.
