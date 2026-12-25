# @bundsh/marketplace

Installs plugins made for Claude Code, and manages skills. Two slash commands, for you only: the agent has no tool for this, so a web page cannot talk it into installing something.

## Plugins

```text
/marketplace add anthropics/claude-plugins-official
/marketplace discover commit
/marketplace install commit-commands
```

| Command | What it does |
| --- | --- |
| `/marketplace add <source>` | Add a catalog |
| `/marketplace list`, `update [name]`, `remove <name>` | Show, refresh or remove catalogs |
| `/marketplace discover [marketplace] [words]` | Search the plugins |
| `/marketplace install <plugin>`, `uninstall <plugin>` | Write `plugin@marketplace` when two catalogs have the same name |
| `/marketplace upgrade [plugin]` | Refresh the catalog, then install what changed |
| `/marketplace enable <plugin>`, `disable <plugin>` | Turn a plugin on or off without deleting it |
| `/marketplace installed` | What is installed, and the state of its MCP servers |

A source is `owner/repo`, an `https://` or SSH Git URL, or a folder that starts with `./`, `~/` or `/`. Add `#name` for a branch, tag or commit. A catalog can also be the `https://` URL of a `marketplace.json`. Changes apply at once. If the `/` menu does not show a new skill, open a new session.

## Skills

| Command | What it does |
| --- | --- |
| `/skills` | Every skill this session sees and where it is from, plus the files the engine ignores and why |
| `/skills add <source> [name…]` | Copy skills into `~/.bundsh/skills`. It asks which, unless you name them or write `all` |
| `/skills update [name]`, `remove <name>` | Only for skills that `/skills add` installed |
| `/skills disable <name>`, `enable <name>` | Hide any skill from every agent, or show it again. No file changes |

You can still add skills by hand. The engine reads `.dsh/skills` and `.agents/skills` in the project, `~/.bundsh/skills` and `~/.agents/skills`, one folder deep. `/skills` never overwrites or removes a skill that it did not install, and asks before it deletes one that you edited.

## What works from a plugin

| Part | Support |
| --- | --- |
| Skills | Yes. If a slash command or an older plugin has the name, it becomes `plugin-skill`. Your own skills win over a plugin's |
| Commands | As skills that only you can start, such as `/commit`. A command in a folder, `git/ship.md`, is `/git-ship` |
| `` !`command` `` in a command | The agent is told to run it with its shell tool, under your usual approvals. This plugin never runs it |
| MCP servers | `stdio` and `http`. `${NAME}` takes a stored credential or an environment variable |
| Hooks | Shell commands on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart` and `SubagentStop`. `Bash`, `Edit` and the other names of Claude Code match the engine's tools |
| Agents, language servers, output styles, themes, npm sources | No. The install says what it left out |

## Safety

- **You approve programs first.** Before a plugin with MCP servers or hooks is installed, you see each command and address in full, and choose **Everything**, **Only skills and commands** or **Cancel**. The approval is for exactly those files. When an upgrade changes any of them, you are asked again.
- **Skills need no approval**, but they are instructions that your agent follows. Read those of an author you do not know.
- **Hooks** run with the session's sandbox permission, as the shell tool does. They may also write to their own folder. A hook can refuse a tool call or ask you about it, but its "allow" does not replace your approval.
- **MCP servers run without a sandbox**, start with bundsh, and may go online then. Allow only those you trust. Many use `npx` or `uvx`, which download the newest version at each start, so what runs can change without an upgrade.
- **Nothing runs during a download.** GitHub repositories are fetched as archives. Other servers and private repositories need your own `git`, which never checks out files here, so no hook, filter or submodule runs. Links are left out, paths that leave the folder stop the install, and size is limited to 64 MB compressed, 256 MB unpacked and 20,000 files.
- **A pinned commit is checked** when the catalog names one.
- Git and MCP servers are taken from your `PATH`, without the entries that a project can fill.

Nothing is downloaded or updated until you type a command.

## Limits

- With the r5 engine that `bundsh setup` downloads, the Web UI does not show what a slash command answers in a session without any message. The command does run. Send a message first, and the answers appear. Engines built from this repository show them.
- Installs are for you, not for one project. A project cannot bring plugins of its own.
- MCP servers start in the plugin's folder, and one serves every session. A server that expects to start in your project does not work.
- MCP servers that need you to sign in on a web page do not connect. Those that take a token do.
- Hooks get no `transcript_path`, and `tool_response` is text. Hooks that need these, such as `ralph-loop`, do not work. A hook cannot change what a tool is called with.
- Hooks do not run in sessions on a remote host.
- A session waits at most 30 seconds for `SessionStart` hooks.
- Not tested on Windows or Linux.

## Files

Everything is in `~/.bundsh/marketplace`: `state.json`, `catalogs`, `plugins`, and `data`, where plugins keep their own files. Uninstalling leaves the plugin's folder in `data`.

## Origin

The catalog rules come from [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT). The hook protocol in `src/engine` is copied from the engine by `scripts/copy-hooks.ts`. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
