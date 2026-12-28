# @bundsh/stats

Adds a **Statistics** tab beside Chat and Trajectory. For each turn, and each step in it, it shows:

- what started the turn, and the tools that each step called
- context and output tokens, and the share read from the cache
- time to the first token, and output speed
- time spent in the model and in tools

It reads the session that is open. It adds nothing to what the model sees, and contacts nothing.

It is on by default. To turn it off, run `bundsh plugin disable stats` and restart `bundsh`.

## Limits

- It shows tokens, not money, and one session at a time.
- A provider that does not report token use leaves those columns empty.

## Origin

The tab is the engine's own ([dsh-experimental-client-ui-stats](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/client-ui-stats)), which it marks as experimental and leaves out by default. The "Developer tools" bundle on the engine's Plugins page contains it too. Having both on shows one tab.
