# @bundsh/network

Shows which hosts bundsh and the programs of its sessions connect to, as it happens, with their DNS lookups. It only watches: it blocks nothing, and the model gets no tool for it.

It is on by default. To turn it off, run `bundsh plugin disable network` and restart `bundsh`.

## Where to find it

- **Network** in the sidebar on the left shows everything.
- A **Network** tab in the sidebar on the right shows one session with its subagents.

Both have three views. The filter looks for a host, address or program. Connections that stay on this computer are hidden until you tick **This computer**.

| View | What it shows |
| --- | --- |
| Live | Connections that are open or were, the latest first: host, port, program, address, HTTP status or error, and time. **Pause** holds the list still. |
| DNS | Each name that bundsh looked up, with its addresses, how often, and when last. |
| Audit | The saved log. It is off until you turn it on. |

The last 5,000 connections are kept in memory and are gone after a restart.

## The log

**Save a log** writes each connection of every session, once it ends, to `network/audit/<date>.<number>.jsonl` in the [state directory](../../docs/architecture.md#state-directory). Only your user can read the files. They are kept for 14 days and up to 50 MB. **Export** downloads what the text filter matches, and **Clear** deletes all of it.

It is a record, not proof. An agent with full access can change these files, like any other of yours.

## What is seen, and what is not

| Source | How | Names |
| --- | --- | --- |
| bundsh itself: models, web tools, MCP servers over HTTP | Reported by Bun as it happens | Yes |
| Programs that a session starts, such as `git` in a shell command | The system's list of sockets, once a second, marked **sampled** | No, only addresses |

- A program's connection that is shorter than a second can be missed.
- Programs are watched only while the page is visible or the log is on. When you leave the page, their open connections are marked **gone**, although they may go on.
- Programs that bundsh did not start for a session, such as those in a terminal tab, can appear without one, and only on the page for everything.
- A program that several sessions share, such as a language server, counts for the one that started it.
- A connection that is used again needs no lookup. Behind a proxy, the proxy looks names up.
- Pages in your browser are not covered, nor are commands on another computer over SSH.
- On Windows, a program's UDP is not seen, because Windows does not say who the other side is. A program that runs as another user, or as administrator, is not seen either.

## Privacy

It makes no network request, except from the page to the engine that serves it. It does not look up names for addresses, because that would go online.

It keeps hosts, addresses, ports, program names, HTTP status, error codes and times. It never keeps paths, queries, headers, content, credentials or command lines.

## For developers

`src/observe.ts` listens to Bun's `diagnostics_channel` and replaces no function. To see programs it starts none itself: `src/mac.ts` and `src/windows.ts` ask the system's own libraries through `bun:ffi`, and `src/sockets.ts` reads `/proc` on Linux, which is the kernel's memory and not on the disk. A wrong offset there gives wrong data without an error, so `tests/network-readers.test.ts` compares them with real sockets, and CI runs it on all three systems. The engine's routes answer only the signed-in owner.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/view.ts` or `src/shared.ts`, run `bun scripts/build-network.ts`.
