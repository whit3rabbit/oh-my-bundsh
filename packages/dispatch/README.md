# @bundsh/dispatch

Extends `dsh-bun`'s built-in subagent broker with Claude Code–style task dispatch, blocking transcript observation, ancestor-only interruption, cold-parent notification queueing, safe `@`-referenced and same-workspace session messaging, a built-in `talk-to-session` skill, and `/team`, `/agents`, and `/talk` slash commands.

## Tools

- **`dispatch_task`**: Spawns an isolated, read-only subagent for non-code work (research, analysis, planning). Enforces `sandbox/mode: read-only`, an explicit tool allowlist, and a runtime tool guard on initial creation and on every cold resume — even when the parent runs under `danger-full-access`. Refuses to start if the shell is unsandboxed. Pass `fork: true` to inherit completed turns from the current session (omits `agentPreset` and inherits the parent's model route for KV-cache reuse) and report back automatically.
- **`dispatch_code_task`**: Spawns a coding subagent against the workspace, optionally in an isolated Git worktree when `@bundsh/worktree` is enabled (`bundsh plugin enable worktree`). Worktree creation runs on the child agent before step 1, so the parent checkout and `cwd` never change. Pass `fork: true` to fork from this session's completed turns and report back automatically.
- **`read_transcript`**: Waits up to `max_wait_seconds` (default 30, 0 to return immediately) for a running child or authorized session to go idle. In `auto` mode while still running, returns a compact progress summary (turn count + latest tool call or 120-char text preview) instead of dumping the raw transcript. In `full` mode or when inactive, returns bounded recent turns (excluding raw reasoning blocks) with a `[PROVENANCE: ...]` banner for forked/seeded sessions.
- **`interrupt_agent`**: Requests cancellation of a descendant's current turn (ancestor authority only, enforced by `ctx.subagents.interrupt`). Self, sibling, parent, and cross-tree requests fail closed.
- **`talk_to_session`**: Sends a message to another agent in the caller's subagent tree, a session explicitly `@`-referenced by the user, or an unarchived non-subagent session in the same canonical working directory. Accepts subagent names, `@label`, `dsh-session:` URIs, `@[label](dsh-session:...)` mentions, or Session IDs.
- **`list_sessions`**: Lists unarchived non-subagent sessions in the caller's canonical working directory plus any sessions `@`-referenced in the conversation, along with their canonical mention markup.

## Skill

Registers the built-in `talk-to-session` skill (`modelInvocable` and `userInvocable`) when `ctx.skills` is mounted, guiding models and users on `@`-mentions, `list_sessions`, `talk_to_session`, `dispatch_task`, `dispatch_code_task`, `read_transcript`, and `interrupt_agent`.

## Slash commands

- `/team [on|off|status]` — Toggle or inspect Agent Teams mode on the root session (`ctx.agentTeams`).
- `/agents` — Show shared capacity and the current subagent tree.
- `/talk <target> <message>` — Send a message to a subagent, `@`-mentioned session, or same-workspace session.
- `/fork [--ro | --worktree] [--name <name>] [--branch <branch>] [--from <ref>] <prompt>` — Fork this session through its last completed turn into a background task that reports back when finished.

## Configuration

| Field | Default | Meaning |
| --- | --- | --- |
| `defaultWaitSeconds` | `30` | Default `max_wait_seconds` for `read_transcript` (`0..300`) |
| `maxTranscriptBytes` | `24576` | UTF-8 byte cap for `read_transcript` `full` output |
| `maxPendingNotices` | `32` | Maximum queued completion notices retained per offline parent |

## Trust boundaries and compatibility

- **No peer-to-peer bypass:** All messaging routes through `ctx.subagents` (same tree) or `ctx.sessionController` (explicitly `@`-referenced or same canonical directory). Cross-directory sessions that were not `@`-referenced are rejected fail-closed.
- **Read-only tasks stay confined:** `dispatch_task` children cannot widen permissions, call mutation tools, spawn nested subagents, or reach sessions outside their subagent tree — even after being woken later with `send_message`.
- **Optional worktrees:** Does not mount `Worktrees` itself; uses `ctx.get('worktrees')` opportunistically when `@bundsh/worktree` is enabled.
- **Herdr & Bun compatible:** Pure TypeScript using only `node:*` built-ins, Bun/Web globals, and `@deepseek-ai/*` engine modules. Does not touch `stdin` or `stdout`, leaving `@bundsh/herdr`'s raw-mode keyboard inbox and OSC 7501 status reporting untouched.
