# @bundsh/mcp

**MCP**, below **Skills** in the sidebar on the left. MCP servers give the agent the tools of other programs and services. The page adds, edits, tests, switches and removes them, shows what each one is doing, and copies those of your other coding apps.

The plugin is on by default. It connects to nothing until you add a server. To remove the page, run `bundsh plugin disable mcp` and restart `bundsh`. Your servers keep running, because the engine runs them.

## Add a server

| Kind | What you enter |
| --- | --- |
| Remote | The address, headers, and how to sign in: not at all, with a token, or with OAuth. Enter the final address: a redirect to another host or port is not followed, so that your keys do not go there |
| Local program | The command, its arguments, environment variables and the folder it runs in |

- **The name** becomes part of the name of each tool, such as `mcp__notes__search`. It cannot change later.
- **OAuth**: save the server first, then sign in on its row.
- **Secrets**: tokens, and headers and variables marked **Secret**, are stored with your other keys. The profile holds only a reference, and the page never shows them again. Values without the mark are written into the profile as you typed them.
- **Test** opens a second connection for a moment and names the tools. **Reconnect** starts the server again.

**Paste JSON** fills in the form from the block that most READMEs have, such as `{ "mcpServers": { … } }`. A value that is only an example, such as `YOUR_API_KEY`, is left empty for you to enter. Nothing is saved or started until you say so.

Changes apply at once. Each server is a row in the profile's `cordis.patch.yml`, the same as one written by hand. Servers that you wrote there are on the page too. One with a computed value (`!!js`) can only be switched and removed.

**Other servers** lists those of Claude Code plugins, which you manage under **Skills**, and those in the engine's own settings. They cannot be changed here.

## From other apps

This tab lists the MCP servers in your own settings of other apps. **Add** opens the form with a copy, which you can change before you save it. The other app keeps its server, and later changes there do not reach bundsh.

| App | File |
| --- | --- |
| Claude Code | `~/.claude.json`, also the servers that you added for one project |
| Codex | `~/.codex/config.toml` |
| Cursor | `~/.cursor/mcp.json` |
| Gemini | `~/.gemini/settings.json` |
| Google Antigravity | `~/.gemini/config/mcp_config.json`, `~/.gemini/antigravity-cli/mcp_config.json` |
| OpenCode | `~/.config/opencode/opencode.json` or `opencode.jsonc` |
| GitHub Copilot | `~/.copilot/mcp-config.json` |
| Windsurf | `~/.codeium/windsurf/mcp_config.json` |
| Crush | `~/.config/crush/crush.json` |
| Qwen Code | `~/.qwen/settings.json` |
| OpenClaw | `~/.openclaw/openclaw.json` |
| Hermes Agent | `~/.hermes/config.yaml` |

`CLAUDE_CONFIG_DIR`, `CODEX_HOME`, `HERMES_HOME`, `CRUSH_GLOBAL_CONFIG` and `XDG_CONFIG_HOME` (for Crush) count too.

- **The files are only read**, and only while you open the tab or choose **Look again**. Nothing in them starts by itself.
- **Keys**: the page gets the names of headers and variables, never their values. bundsh copies the values into its own store when you save. If the file changed since you looked, it refuses and asks you to look again. A key in an address or an argument is not hidden, and is saved in the profile with it.
- **Placeholders** such as `${API_KEY}` are filled in by the other app, in its own way. bundsh asks you for the value. A server with one in its command or address cannot be added.
- **Files in a project**, such as `.mcp.json`, are left out of this list. bundsh asks about them in the chat, when you work in that project. [How it works](../marketplace/README.md#mcp-servers-and-hooks-of-a-project)
- **An app with a mistake in its file** says so. The page does not show the text around it, which could hold a key.

## Local programs

A local server runs with your permissions and **outside the sandbox**, now and each time `bundsh` starts. Only add programs that you trust. Before one starts, the page shows the whole command, the program that bundsh found and the folder.

- **An empty folder becomes your home folder.** The engine would use the folder that you started `bundsh` in. `npx` prefers programs from there, so a hostile repository could replace the server.
- **The command** must be the name of a program or its full path. A name is refused if it would start a program from the folder that you started `bundsh` in.
- **Limit**: the engine looks the name up again at each start, where nothing checks it. A full path avoids that. A server written by hand without a folder still runs where you started `bundsh`, and the page warns about it when you switch it on.

## Privacy

The plugin itself contacts nothing. A server that is on connects when `bundsh` starts, and gets what the agent sends to its tools. Remote ones go online, and local ones may.

The model gets no tool for this page. Its routes, `/api/bundsh-mcp/*`, need the page's sign-in, and refuse changes from other sites.

## Limits

- Only local programs and streamable HTTP. Servers that use SSE or WebSocket are listed, but cannot be added.
- It does not write to other apps, and a copy is not kept up to date.
- From other apps it takes how a server starts and signs in, not their timeouts, lists of allowed tools or sign-ins with OAuth.
- A server cannot be renamed. Remove it, then add it again.
- Not tested: a real sign-in with OAuth, Windows and Linux, and servers that Cursor, Gemini, Windsurf, Crush and OpenClaw wrote themselves. For those, the tests write files in the format that each app documents.

## For developers

- [src/servers.ts](src/servers.ts) writes the rows through the engine's `configEditor`, and stores secrets through `credentials`. It is adapted from the engine's Connectors bundle, which the privacy build leaves out because of the services it promotes.
- `src/engine` holds copies from that bundle. After an engine update, run `bun scripts/copy-mcp.ts`.
- [src/apps.ts](src/apps.ts) has the file of each app, and [src/entries.ts](src/entries.ts) reads one server, also from pasted JSON. `BUNDSH_MCP_USER_HOME` replaces your home folder there. The tests use it.
- `src/client/source-icons.ts` is a copy of the one in `skills-manager`, and a test compares them.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts`, `src/entries.ts` or `src/engine`, run `bun scripts/build-mcp.ts`.

## Origin

`src/engine` and parts of `src/servers.ts` come from [`packages/experimental/client-ui-connectors`](https://github.com/whit3rabbit/dsh-bun/tree/6d95136734192a347f2fff1902ad4a6c525fe137/packages/experimental/client-ui-connectors) in dsh-bun, at commit `6d95136734192a347f2fff1902ad4a6c525fe137`, under the [MIT License](src/engine/LICENSE). The rest was written for bundsh.

The places in `src/apps.ts` are those that [agent-config](https://github.com/whit3rabbit/agent-config/tree/main/docs/agents) (MIT) documents. The logos come from lobe-icons: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
