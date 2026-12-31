# @bundsh/network

An audit of bundsh itself: whom it contacts, what it sends and what comes back, as it happens. Use it to check that it makes no call it should not. It only watches: it blocks nothing, and the model gets no tool for it.

It is on by default. To turn it off, run `bundsh plugin disable network` and restart `bundsh`.

## Where to find it

The globe above **Settings**, at the foot of the sidebar on the left, opens **Network**, which shows everything. For one session with its subagents, open **Session info > Network**, which puts the requests beside the model calls and tool calls. That needs the [session-info](../session-info/README.md) plugin.

The page has three views. The filter looks for a host or address. Connections that stay on this computer are hidden until you tick **This computer**.

| View | What it shows |
| --- | --- |
| Live | Requests and connections, the latest first. Click a request to see its address, headers, what was sent and what came back, and to copy it as a `curl` command for bash or zsh. Keys stay `[masked]` in that command, so put yours in. **Only failed** leaves errors, and **Only unusual** those with one of the marks below. **Pause** holds the list still. |
| DNS | Each name that bundsh looked up, with its addresses, how often, and when last. |
| Audit | The saved log. It is off until you turn it on. |

| Mark | Meaning |
| --- | --- |
| **new host** | The first contact with this host since bundsh started, or since the log began if it is on. |
| **coming in** | Someone connected to bundsh, such as your browser. |
| **not reported** | The system shows a connection of bundsh that Bun did not report, so nobody knows what it is for. |

The last 5,000 entries are kept in memory, and the content of the latest ones up to 32 MB. Both are gone after a restart.

## The log

**Save a log** writes each connection to `network/audit/<date>.<number>.jsonl` in the [state directory](../../docs/architecture.md#state-directory), once it ends: host, address, time, method, outcome and how many bytes were sent and received.

**Save what is inside, too** is a second switch. It writes addresses, headers and content to `network/content`. **Your messages, your code and the answers are then in these files.**

Only your user can read the files. Each of the two is kept for 14 days and up to 50 MB. **Clear** deletes both. **Export** downloads the connections that the text filter matches, without what was inside.

It is a record, not proof. An agent with full access can read and change these files, like any other of yours.

## Keys and tokens

They are masked before they are shown or saved: in headers, in the address and in JSON fields with names such as `authorization`, `api_key`, `access_token`, `passphrase` or `session_id`, in lists such as `api_keys`, and wherever the same key appears again in that request. Also private keys in PEM, what follows `Bearer` or `Basic`, and keys that start like those of Anthropic, OpenAI, GitHub, GitLab, AWS, Google, Groq, xAI, Hugging Face, Slack or Stripe. In a file that the agent read, such as `.env`, also the value of a line like `DB_PASSWORD=…`, if the name says that it is a secret. **Any other secret in the middle of a text is not recognized**, such as a password in `DATABASE_URL=…`, one in an indented line, or what follows a space in a value without quotes.

## What is seen and what is not

It sees the connections of bundsh itself, its plugins included: those that Bun reports, and those in the system's list. Not seen, or only in part:

- **Programs that bundsh starts**, such as shell commands, language servers, MCP servers that run on this computer, and the agent's browser. They make connections of their own. For those that you start yourself, there is the [ssl-inspection](../ssl-inspection/README.md) plugin, which is off by default.
- The content of WebSockets, and of requests made through `node:http`. Their address, headers and status are shown.
- Connections made with neither `fetch` nor `node:http` have only a host and port.
- More than the first 256 KB of what was sent or received, and content that is not text.
- A connection that Bun did not report and that was shorter than two seconds. The system's list is compared once a second, only while the page is visible or the log is on. On Windows it leaves out UDP.
- Pages in your own browser.
- A connection that is used again needs no lookup. Behind a proxy, the proxy looks names up.

## Privacy

It makes no network request, except from the page to the engine that serves it. It does not look up names for addresses, because that would go online.

## For developers

`src/observe.ts` listens to Bun's `diagnostics_channel` and replaces no function. Bun hands over a request before it is encrypted, so this needs no certificate. `src/capture.ts` keeps the content and masks it, and nothing leaves that file unmasked.

`src/poll.ts` compares this with the system's list of our own connections, and starts no program for it: `src/mac.ts` and `src/windows.ts` ask the system's libraries through `bun:ffi`, and `src/sockets.ts` reads `/proc` on Linux, which is the kernel's memory and not on the disk. A wrong offset there gives wrong data without an error, so `tests/network-readers.test.ts` compares them with real sockets, and CI runs it on all three systems. The engine's routes answer only the signed-in owner.

`src/service.ts` gives the requests of one session to other plugins, as the optional service `bundshNetwork`.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/view.ts` or `src/shared.ts`, run `bun scripts/build-network.ts`.
