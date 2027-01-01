# @bundsh/marketplace

Installs plugins made for Claude Code, and manages skills. Two slash commands, for you only: the agent has no tool for this, so a web page cannot talk it into installing something.

It is on by default. To turn it off, run `bundsh plugin disable marketplace` and restart `bundsh`.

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
| `/marketplace installed`, or `/marketplace` alone | What is installed, and the state of its MCP servers |
| `/marketplace project` | See and change which MCP servers and hooks of this project may run |

A source is `owner/repo`, an `https://` or SSH Git URL, or a folder that starts with `./`, `../`, `~/` or `/`. Add `#name` for a branch, tag or commit. A catalog can also be the `https://` URL of a `marketplace.json`. Changes apply at once: a command answers when the MCP servers that it started are connected, or after 10 seconds. If the `/` menu does not show a new skill, open a new session.

## Skills

| Command | What it does |
| --- | --- |
| `/skills` | Every skill this session sees and where it is from, what is switched off, and each `SKILL.md` that the engine cannot read, with the reason |
| `/skills add <source> [name…]` | Copy skills into `~/.bundsh/skills`. If there are several, it asks which, unless you name them or write `all`. With more than 30, name them |
| `/skills update [name]`, `remove <name>` | Only for skills that `/skills add` installed |
| `/skills disable <name>`, `enable <name>` | Hide any skill from every agent, in every project, or show it again. No file changes |

`/skills add` takes the same sources, except the URL of a `marketplace.json`. It finds a `SKILL.md` at the top of the source, in `<name>/`, and in `<name>/` below `skills/`, `.claude/skills/` or `.agents/skills/`.

You can still add skills by hand, as `<name>/SKILL.md` or `<name>.md`. The engine reads `.dsh/skills` and `.agents/skills` in the project, `~/.bundsh/skills` and `~/.agents/skills`, one folder deep. `/skills` never overwrites or removes a skill that it did not install, and asks before it deletes one that you edited.

## The Skills page

[skills-manager](../skills-manager) adds a Skills page to the Web UI. Its **Marketplace** tab does what the two commands do, with the same files and the same approval, and a skill that you switch off in one place is off in the other. Each plugin also works without the other.

## What works from a plugin

| Part | Support |
| --- | --- |
| Skills | Yes. If a slash command or an older plugin has the name, it becomes `plugin-skill`. Your own skills win over a plugin's |
| Commands | As skills that only you can start, such as `/commit`. A command in a folder, `git/ship.md`, is `/git-ship` |
| `` !`command` `` in a command | The agent is told to run it with its shell tool, under your usual approvals. This plugin never runs it |
| MCP servers | `stdio` and `http`. `${NAME}` takes a stored credential or an environment variable, and `${NAME:-text}` has a default |
| Hooks | Shell commands on `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SubagentStart` and `SubagentStop`, and on `PreCompact` and `PostCompact` while [compact](../compact) is on. `Bash`, `Edit` and the other names of Claude Code match the engine's tools |
| Agents, language servers, output styles | No. The install says what it left out |
| Themes | No, and the install does not mention them |
| Plugins from npm | No. `/marketplace add` lists those it skipped |

## MCP servers and hooks of a project

A project can bring its own, in the format of Claude Code: MCP servers in `.mcp.json`, and hooks in `.claude/settings.json` and `.claude/settings.local.json`. bundsh looks only in the session's folder, not in those above it.

With your first message in such a project, bundsh shows every command and address in full and asks:

| Answer | What happens |
| --- | --- |
| **Allow** | They run now, and whenever you open a session in this folder |
| **MCP servers in a Linux VM** | The local MCP servers run in a [VM](../vm) that keeps them away from your files. Those on the internet connect as usual. Hooks stay off. Shown after `/vm setup yes` |
| **Only the MCP servers**, **Only the hooks** | The same for that part. Shown when the project has both |
| **Do not allow** | Nothing runs, and bundsh does not ask again |
| **Ask me next time**, or **Skip** | Nothing runs in this session |

- The answer counts for this folder and exactly this list. If a command, address or setting in it changes, also through the agent, everything stops and bundsh asks again with your next message. A new worktree or a second clone is another folder, so it asks too.
- To change your mind, type `/marketplace project`. It asks again, and says what runs and which keys are missing.
- Right after you allow an MCP server, the agent can use its tools only from its second step on. bundsh tells it so. In later sessions they are there from the start.
- **Programs can change without a question.** A command such as `node server.js` stays the same when `server.js` changes. Allow only projects that you trust.
- **MCP servers** run without a sandbox unless you chose the VM, in the project's folder, and only for the session that started them. `${NAME}` gives a server one of your keys. The question lists those names. If you have an MCP server or plugin of the same name, the project's tools start with `project-`.
- **Hooks** run with the session's sandbox permission, as the shell tool does. They also apply to child agents, but those do not get the MCP servers.
- Nothing of a project runs, and nothing is asked, in sessions without a shell tool, such as the runs of the [inbox](../inbox), in sessions on a remote host, and in your home folder.

## Safety

- **You approve programs first**, also [those of a project](#mcp-servers-and-hooks-of-a-project). Before a plugin with MCP servers or hooks is installed, you see each command and address in full, and choose **Everything**, **Only skills and commands** or **Cancel**. With the plugin [vm](../vm) set up, you can also choose **MCP servers in a Linux VM**. The approval is for exactly those files. When an upgrade changes any of them, you are asked again. To allow programs that you left out, run `/marketplace install <plugin>` again.
- **Skills need no approval**, but they are instructions that your agent follows. Read those of an author you do not know.
- **Hooks** run with the session's sandbox permission, as the shell tool does. They may also write to their own folder. A hook can refuse a tool call or ask you about it, but its "allow" does not replace your approval.
- **MCP servers run without a sandbox**, unless you chose the [Linux VM](../vm). They start with bundsh, and may go online then. Allow only those you trust. Many use `npx` or `uvx`, which download the newest version at each start, so what runs can change without an upgrade.
- **Nothing runs during a download.** GitHub repositories are fetched as archives. Other servers and private repositories need your own `git`, which never checks out files here, so no hook, filter or submodule runs. Links are left out. A path that leaves the folder stops the install, and so do two names that differ only in upper and lower case, or a file and a folder with the same name. The size is limited to 64 MB compressed, 256 MB unpacked and 20,000 files.
- **A pinned commit is checked** when the catalog names one.
- Git and MCP servers are taken from your `PATH`, without the entries that a project can fill.

This plugin downloads and updates nothing until you type a command, or click an action on the Marketplace tab of the Skills page. MCP servers and hooks that you allowed may go online.

## Limits

- Installs are for you, not for one project. A project can bring MCP servers and hooks, but no plugins, and its other Claude Code settings are ignored, such as `permissions`.
- MCP servers of a plugin start in the plugin's folder, and one serves every session. A server that expects to start in your project does not work.
- MCP servers that need you to sign in on a web page do not connect. Those that take a token do.
- Hooks get no `transcript_path`, and `tool_response` is text. Hooks that need these, such as `ralph-loop`, do not work. A hook cannot change what a tool is called with.
- Only plain shell commands work as hooks. Those with a condition (`if`), `args` or another shell are left out.
- Hooks do not run in sessions on a remote host. If that host is the only machine the agent can use, it does not get the plugins' skills either.
- A session waits at most 30 seconds for `SessionStart` hooks, and at most 10 for the MCP servers of its project.
- Not tested on Windows. On Linux, only the automated tests run.

## Files

Plugins are in `~/.bundsh/marketplace`, and skills from `/skills add` in `~/.bundsh/skills`. If you set `BUNDSH_HOME`, that folder takes the place of `~/.bundsh`.

- `state.json`: the catalogs, plugins and added skills, what you approved or refused, also for projects, and the names of the skills that are switched off.
- `catalogs` and `plugins`: the downloaded files.
- `plugin-data`: where plugins keep their own files. Uninstalling a plugin leaves its folder here.
- `data`: the same up to version 0.0.2. bundsh moves the files of installed plugins from there when it starts. It leaves those of plugins that you had uninstalled, and those that two plugins shared, because it cannot tell whose they are.
- `tmp`: downloads in progress.

## Development

The plugin offers its actions to other plugins as the optional Cordis service `bundshMarketplace` ([src/bridge.ts](src/bridge.ts)). Only skills-manager uses it, and neither imports the other. It must never become a tool for the model.

## Origin

The catalog rules come from [oh-my-pi](https://github.com/can1357/oh-my-pi) at commit `3766207235cff9469925705895436938820722e6` (MIT). The hook protocol in `src/engine` is copied from the engine by `scripts/copy-hooks.ts`. See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
