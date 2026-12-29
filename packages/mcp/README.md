# @bundsh/mcp

**MCP**, below **Skills** in the sidebar on the left. MCP servers give the agent the tools of other programs and services. The page adds, edits, tests, switches and removes them, and shows what each one is doing.

The plugin is on by default. It connects to nothing until you add a server. To remove the page, run `bundsh plugin disable mcp` and restart `bundsh`. Your servers keep running, because the engine runs them.

## Add a server

| Kind | What you enter |
| --- | --- |
| Remote | The address, headers, and how to sign in: not at all, with a token, or with OAuth |
| Local program | The command, its arguments, environment variables and the folder it runs in |

- **The name** becomes part of the name of each tool, such as `mcp__notes__search`. It cannot change later.
- **OAuth**: save the server first, then sign in on its row.
- **Secrets**: tokens, and headers and variables marked **Secret**, are stored with your other keys. The profile holds only a reference, and the page never shows them again. Values without the mark are written into the profile as you typed them.
- **Test** opens a second connection for a moment and names the tools. **Reconnect** starts the server again.

Changes apply at once. Each server is a row in the profile's `cordis.patch.yml`, the same as one written by hand. Servers that you wrote there are on the page too. One with a computed value (`!!js`) can only be switched and removed.

**Other servers** lists those of Claude Code plugins, which you manage under **Skills**, and those in the engine's own settings. They cannot be changed here.

## Local programs

A local server runs with your permissions and **outside the sandbox**, now and each time `bundsh` starts. Only add programs that you trust. Before one starts, the page shows the whole command, the program that bundsh found and the folder.

- **An empty folder becomes your home folder.** The engine would use the folder that you started `bundsh` in. `npx` prefers programs from there, so a hostile repository could replace the server.
- **The command** must be the name of a program or its full path. A name is refused if it would start a program from the folder that you started `bundsh` in.
- **Limit**: the engine looks the name up again at each start, where nothing checks it. A full path avoids that. A server written by hand without a folder still runs where you started `bundsh`, and the page warns about it when you switch it on.

## Privacy

The plugin itself contacts nothing. A server that is on connects when `bundsh` starts, and gets what the agent sends to its tools. Remote ones go online, and local ones may.

The model gets no tool for this page. Its routes, `/api/bundsh-mcp/*`, need the page's sign-in, and refuse changes from other sites.

## Limits

- It cannot import servers from Claude Code, Codex or other programs.
- A server cannot be renamed. Remove it, then add it again.
- Not tested: a real sign-in with OAuth, Windows and Linux.

## For developers

- [src/servers.ts](src/servers.ts) writes the rows through the engine's `configEditor`, and stores secrets through `credentials`. It is adapted from the engine's Connectors bundle, which the privacy build leaves out because of the services it promotes.
- `src/engine` holds copies from that bundle. After an engine update, run `bun scripts/copy-mcp.ts`.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts` or `src/engine`, run `bun scripts/build-mcp.ts`.

## Origin

`src/engine` and parts of `src/servers.ts` come from [`packages/experimental/client-ui-connectors`](https://github.com/whit3rabbit/dsh-bun/tree/6d95136734192a347f2fff1902ad4a6c525fe137/packages/experimental/client-ui-connectors) in dsh-bun, at commit `6d95136734192a347f2fff1902ad4a6c525fe137`, under the [MIT License](src/engine/LICENSE). The rest was written for bundsh.
