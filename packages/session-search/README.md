# @bundsh/session-search

Lets the agent look up what was done in earlier sessions. Ask, for example, "how did we fix the login bug last week?"

| Tool | What it does |
| --- | --- |
| `session_search` | Finds earlier sessions that contain some words, with the best match of each |
| `session_event_search` | Searches one session |
| `session_event_read` | Reads one message or tool result in full |
| `session_trace`, `session_event_trace` | Show which session started another, and what an event refers to |

The tools are the engine's own ([dsh-tool-session-query](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/tool-session-query)), which it marks as experimental and ships switched off. This package turns them on and changes how the index is filled.

## Privacy

- **What the agent finds goes to the model provider of the current session.** If you used a local model for one session and a hosted one for the next in the same directory, the hosted one can receive text from the first.
- Only sessions that were started in the same directory can be found or read. The tools refuse the others.
- The index is kept in memory and is gone when bundsh stops. Nothing is written to disk, and nothing goes online.

To turn it off, run `bundsh plugin disable session-search`.

## What we changed

Before its first answer, the engine's index reads every stored session of every directory at once, and a single damaged one makes every search fail. Here it reads only the directory that is searched, ten sessions at a time, and leaves out those it cannot read. It names them in the terminal where bundsh runs. The agent is not told.

## Limits

- The first search of a directory is slow if it has a long history, and the index stays in memory. In our test, 200 sessions of 1 MB took 12 seconds and brought the engine to 1.1 GB. Later searches took less than half a second.
- A search stops after two minutes. The next one continues where it stopped.
- It finds whole words, not parts of words, and at most 100 sessions.
- The five tools add their descriptions to every request to the model.
- The engine has its own switch for the same tools: "Session search" on the Plugins page. Use one or the other. With both on, bundsh prints that `bundsh-session-search` did not start, and you get the engine's version.
