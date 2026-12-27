# @bundsh/session-search

Lets the agent look up what was done in earlier sessions. Ask, for example, "how did we fix the login bug last week?"

| Tool | What it does |
| --- | --- |
| `session_search` | Finds earlier sessions that contain some words, with the best match of each |
| `session_event_search` | Searches one session |
| `session_event_read` | Reads one message or tool result in full |
| `session_trace`, `session_event_trace` | Show which session started another, and what an event refers to |

The tools are the engine's own ([dsh-tool-session-query](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/tool-session-query)), which it marks as experimental and ships switched off. This package turns them on and makes the first search wait for the engine's index.

## Privacy

- **What the agent finds goes to the model provider of the current session.** If you used a local model for one session and a hosted one for the next in the same directory, the hosted one can receive text from the first.
- Only sessions that were started in the same directory can be found or read. The tools refuse the others.
- The engine keeps a searchable copy of the text of all sessions in `cache/session-search`, next to the sessions themselves. It is there for the search in the sidebar too, so it stays when you turn this plugin off. You can delete the folder while bundsh is stopped. Nothing goes online.

It is on by default. To turn it off, run `bundsh plugin disable session-search` and restart `bundsh`.

## What we changed

The engine answers at once from what it has indexed so far. Right after the first start that can be nothing, and the agent would take it for "no matches". Here a search waits up to a minute for the index.

## Limits

- With a long history, the first search after an update can end before the index is ready. The agent then gets what was found, with a note that some matches may be missing. It gets the same note when a stored session is damaged.
- It finds at most 100 sessions. It searches titles, your messages, and the model's replies, thinking and tool calls. Text from the results of tools is not searched.
- The five tools add their descriptions to every request to the model.
- The engine has its own switch for the same tools: "Session search" on the Plugins page. Use one or the other. With both on, bundsh prints that `bundsh-session-search` did not start, and you get the engine's version.
