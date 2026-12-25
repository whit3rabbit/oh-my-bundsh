# @bundsh/herdr

Shows in [Herdr](https://herdr.dev) what bundsh is doing. Start `bundsh` in a Herdr pane, and there is nothing to set up. Outside Herdr this plugin does nothing.

| Herdr shows | When |
| --- | --- |
| `idle` or `done` | No agent is running |
| `working` | An agent is running, in any session. Child agents count, also after their parent stopped to wait |
| `blocked` | An approval or a question waits for you in the Web UI, in any session |

One pane stands for the whole Web UI, so its state covers all sessions together. `blocked` wins over `working`.

A change appears after 0.1 seconds, so that Herdr does not announce the short pauses between two turns.

## After a Herdr restart

Herdr 0.9.2 and later start `bundsh` again in the same pane, with the same options. Your sessions are in the Web UI as before. A turn that was running does not continue.

This needs `bundsh` on your `PATH`. It is left out when `BUNDSH_HOME` or `BUNDSH_DSH_BIN` is set, because the new shell may not have them and would open other sessions. So it does not work with `bun run bundsh`. Options of the engine itself, such as `--patch`, are not repeated.

To turn it off for all agents, set `resume_agents_on_restore = false` under `[session]` in Herdr's configuration.

## What it contacts

Only the local socket that Herdr names in `HERDR_SOCKET_PATH`. It sends the state and the start command, never the content or names of sessions. If Herdr does not answer, bundsh carries on, and takes at most a few seconds longer to stop.

Tested with Herdr 0.9.5 on macOS. The Windows named pipe is untested.

## Origin

Derived from [TheRealHaoLiu/dsh-herdr](https://github.com/TheRealHaoLiu/dsh-herdr) at commit `1843455eded74721b0582b102d864af16a1e90bd`, MIT. See [LICENSE](LICENSE). The npm package called `dsh-herdr` is a different project.

Changed here:

- Works with DSH 0.4. The original calls `agents.roots()`, which is gone, so inside Herdr no session could start.
- Covers every session and child agent. The original follows the first session only.
- `blocked` includes questions, not only approvals.
- Claims the pane at start, before there is a session.
- Talks to Herdr's socket instead of starting a `herdr` process for each change.
- Uses one fixed source name with increasing numbers, as Herdr asks for, and sends only the latest state.
- Reports a command to start bundsh again. Session ids are left out, because Herdr ignores them from other projects.
