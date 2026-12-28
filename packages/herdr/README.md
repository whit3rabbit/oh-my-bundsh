# @bundsh/herdr

Shows in [Herdr](https://herdr.dev) what bundsh is doing, and lets you and other agents send it messages there. Start `bundsh` in Herdr, and there is nothing to set up. Outside Herdr this plugin does nothing.

It is on by default. To turn it off, run `bundsh plugin disable herdr` and restart `bundsh`.

It works in both products with that name: the terminal program `herdr`, and the desktop app with its core `hc`.

| Herdr shows | When |
| --- | --- |
| `idle` or `done` | No agent is running |
| `working` | An agent is running, in any session. Child agents count, also after their parent stopped to wait, and until their result has reached it |
| `blocked` | An approval or a question waits for you in the Web UI, in any session |

One terminal stands for the whole Web UI, so its state covers all sessions together. `blocked` wins over `working`.

A change appears after 0.1 seconds, so that Herdr does not announce the short pauses between two turns. If the terminal program does not take a state, bundsh sends it again after 5 seconds.

## Messages

Type a message in the terminal where bundsh runs and press Enter. The first one starts a new session in the folder where you started bundsh, with your default model and permissions. The replies appear in the terminal, and the whole session is in the Web UI, under Ungrouped. A message that arrives during a turn starts the next one. After you archive the session, the next message starts a new one.

A paste of several lines is one message. While you type, only Backspace edits the text: arrow keys do nothing. Ctrl+C stops bundsh as usual. If a message cannot be delivered or its turn fails, the terminal says so.

Approvals and questions can be answered only in the Web UI. The terminal says when one waits.

Another agent does the same with Herdr's own commands. In the terminal program:

```sh
herdr pane run w1:p1 "Review the last commit"
herdr agent wait w1:p1 --until working --timeout 5000
herdr agent wait w1:p1
herdr agent read w1:p1
```

In the desktop app:

```sh
hc send t1 "Review the last commit" --wait
hc read t1
```

- `herdr agent prompt` answers `agent_not_ready`. Herdr allows it only for agents on its built-in list.
- Whatever can type into this terminal can give bundsh work, as with any agent in a terminal. That includes other agents in Herdr.
- Messages are off when bundsh runs in the background (`bundsh &`) or its input or output is not a terminal. Ctrl+Z does nothing while they are on.
- In the window of `bundsh desktop` messages are off too, because bundsh does not run in a terminal there.

## In Docker

Start the container with `-it -e HERDR_ENV -e HC_TERMINAL_ID`, as the [Docker guide](../../docker/README.md#in-herdr) shows. Messages work in both products, but only the desktop app shows the state.

The terminal program takes the state only over its socket. Do not mount that into the container: it has no login, and whoever reaches it can type into every pane. Without the socket, this plugin writes the state to the terminal in case Herdr reads it there. For the same reason, [starting again after a restart](#after-a-herdr-restart) does not work.

## After a Herdr restart

This applies to the terminal program only. Herdr 0.9.2 and later start `bundsh` again in the same pane, with the same options. Your sessions are in the Web UI as before. A turn that was running does not continue.

This needs `bundsh` on your `PATH`. It is left out when `BUNDSH_HOME` or `BUNDSH_DSH_BIN` is set, because the new shell may not have them and would open other sessions. So it does not work with `bun run bundsh`. Options of the engine itself, such as `--patch`, are not repeated. The command is also left out when Herdr would refuse it: more than 64 parts, more than 8192 bytes, or an apostrophe or control character in it.

To turn this restart off for all agents, set `resume_agents_on_restore = false` under `[session]` in Herdr's configuration.

## What it contacts

For the terminal program, only the local socket that Herdr names in `HERDR_SOCKET_PATH`. It sends the state and the start command, never the content or names of sessions. For the desktop app, and in a container, it contacts nothing: it writes the state to the terminal as an escape sequence (OSC 7501). If Herdr does not answer, bundsh carries on, and takes at most a few seconds longer to stop.

Tested on macOS with Herdr 0.9.5 and hc 0.1.23, the core of the desktop app. Linux and Windows are untested.

## Origin

Derived from [TheRealHaoLiu/dsh-herdr](https://github.com/TheRealHaoLiu/dsh-herdr) at commit `1843455eded74721b0582b102d864af16a1e90bd`, MIT. See [LICENSE](LICENSE). The npm package called `dsh-herdr` is a different project.

Changed here:

- Works with DSH 0.4. The original calls `agents.roots()`, which is gone, so inside Herdr no session could start.
- Covers every session and child agent. The original follows the first session only.
- `blocked` includes questions, not only approvals.
- Claims the pane at start, before there is a session.
- Talks to Herdr's socket instead of starting a `herdr` process for each change.
- Uses one fixed source name with increasing numbers, as Herdr asks for, and sends only the latest state.
- Takes messages in the terminal, and supports the desktop app.
- Reports a command to start bundsh again. Session ids are left out, because Herdr ignores them from other projects.
