<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH logo: a smiling whale with a fork and knife behind a steamed bun" width="300">
</p>

# Oh My BunDSH

A coding agent with useful plugins already turned on, private by default. Built on DeepSeek Harness and Bun.

It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) and adds its own plugins. You choose the model provider. No DeepSeek account is needed.

> **Early.** Expect changes, and read [Known limits](#known-limits).

## Features

| Feature | What you get | From |
| --- | --- | --- |
| Model providers | Search more than 340 local servers, gateways and hosted services, such as Ollama, LM Studio, OpenRouter, OpenAI and Anthropic | [providers](packages/providers) |
| A model for each job | Separate models for the main agent, subagents, planning, carrying out a plan, and small background tasks | [model-switch](packages/model-switch) |
| Thinking effort | Change how long the model thinks with a slider beside the message box, `/effort` or a shortcut | [thinking](packages/thinking) |
| Marketplace | Install Claude Code plugins and skills from Git repositories | [marketplace](packages/marketplace) |
| Skills manager | A page to browse, create, import and switch off skills, including those of Claude Code, Codex, Cursor and others | [skills-manager](packages/skills-manager) |
| Code intelligence | Definitions, references, type errors and renames from real language servers, and search and rewrite by syntax | [lsp](packages/lsp), [tool-ast](packages/tool-ast) |
| Debugger | The agent sets breakpoints, steps and reads variables | [debug](packages/debug) |
| Subagents and sessions | The agent hands research or code tasks to agents of its own, and can read and message your other sessions. `/fork` starts a task that knows the conversation so far | [dispatch](packages/dispatch) |
| Code review | `/review` by a separate agent that cannot change files | [code-review](packages/code-review) |
| Protection from stale edits | The agent must read a file before it changes it, and again if the file changed since | [read-guard](packages/read-guard) |
| Statistics | Tokens, cache hits and time of each turn and step, in a tab beside the chat | [stats](packages/stats) |
| Session search | The agent looks up what was done in earlier sessions of the same directory | [session-search](packages/session-search) |
| Long conversations | Structured summaries, on request or before the context fills | [compact](packages/compact) |
| MCP tools with any model | Tool schemas adapted to what each provider accepts | [schema-compat](packages/schema-compat) |
| Browser | The agent opens and uses web pages in your installed Chrome, Edge, Brave or Chromium, and you watch and can take over in the sidebar. It asks before it opens a site that is not on your computer | [engine](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) |
| Herdr | Status and messages in the Herdr terminal program and desktop app | [herdr](packages/herdr) |
| Files, editor and Git | Browse and edit the workspace, see diffs and history, commit, and follow child agents, in panels beside and below the chat | [sidebar](packages/sidebar) |
| Separate checkouts | The agent works on its own branch in a Git worktree, while your files stay as they are. Off by default | [worktree](packages/worktree) |
| Ghostty terminal | Shell tabs in the Web UI's sidebar, drawn by Ghostty's emulator | [ghostty](packages/ghostty) |
| Open in your own apps | Open a session's folder in Ghostty, iTerm2, Warp, kitty, VS Code, Cursor, Zed and others that you have installed | [engine](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.md) |
| Private by default | No telemetry and no DeepSeek account. Web search without a key | [engine](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) |

## Install

On a Mac, use [Homebrew](#homebrew-on-a-mac) for an app with everything in it, or npm. On Windows and Linux, use npm.

### Homebrew, on a Mac

You need macOS 13 or newer, but not Node.js. It downloads about 160 MB and takes about 480 MB on disk.

```sh
brew install --cask whit3rabbit/tap/bundsh
```

This puts **Oh My BunDSH** in `/Applications` and the `bundsh` command on your `PATH`. The app is not signed by a registered Apple developer, so macOS blocks both. Allow them once after each install and each update:

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

That removes the mark that macOS puts on downloaded files, so it no longer checks this app. Only do it if you trust this project. If you prefer that macOS never marks the files, install with npm.

Then open the app for a [window of its own](docs/DESKTOP.md), or run `bundsh` to use it in the browser. Both have the same sessions and settings. To add a provider, see [the first start](#first-start).

| To | Run |
| --- | --- |
| Update | Quit the app, `brew upgrade --cask whit3rabbit/tap/bundsh`, then the `xattr` command again |
| Uninstall | `brew uninstall --cask bundsh`. Your sessions, settings and API keys stay in `~/.bundsh`. To delete them too, run `bundsh uninstall --purge` first |

If Homebrew says that there is already a `bundsh`, you have the one from npm. Remove it with `npm uninstall -g bundsh`. Your sessions and settings stay.

### npm, on macOS, Linux and Windows

You need [Node.js](https://nodejs.org) 18 or newer, which includes npm. Nothing else: the engine, the plugins and the Bun runtime they need come with it. It downloads 160 to 180 MB and takes about 450 MB on disk.

```sh
npm install -g bundsh
bundsh
```

### First start

Open the app or the URL that `bundsh` prints, and add a provider in **Settings > Models**: a local server such as Ollama or LM Studio, a gateway such as OpenRouter, or a hosted service. Some are free: see [Start for free](packages/providers/README.md#start-for-free).

To try it once without installing, with Node.js, run `npx bundsh`. Do that outside of projects you do not trust: `npx` prefers a program of that name that the project brings along.

| System | |
| --- | --- |
| macOS | Apple silicon and Intel |
| Linux with glibc, such as Debian, Ubuntu and Fedora | x64 and ARM. For sandboxed commands, a kernel with Landlock or `bwrap` |
| Windows | x64 |
| Alpine and others with musl, Windows on ARM | Not supported |

**Update, with npm:** quit `bundsh`, then run the command below. Windows cannot replace a program that runs. The [changelog](CHANGELOG.md) says what is new. To go back, name a version, such as `bundsh@0.0.1`.

```sh
npm install -g bundsh@latest
```

**If it does not start:**

| Message | What to do |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm skips the engine without a word when it cannot download it, or when optional packages are switched off. Run `npm install -g bundsh@latest --include=optional`. In the first minutes after a release, wait a little and try again |
| `EACCES` during the install | npm may not write to its global folder. [Change the folder or use a Node version manager](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally), not `sudo` |
| `there is no engine for ...` | Your system is not in the table above |
| macOS says that it cannot check the app, or that it is damaged | You installed with Homebrew. Run the [`xattr` command](#homebrew-on-a-mac) |

**Uninstall, with npm:** npm removes only the program. To delete your sessions, settings and API keys in `~/.bundsh` as well, run the first command too:

```sh
bundsh uninstall --purge
npm uninstall -g bundsh
```

Without `--purge`, `bundsh uninstall` keeps those and removes only what `bundsh` can make again. These stay: the permissions you gave to Computer Use on macOS, the sandbox's permission entries on the folders that `bundsh` worked in on Windows, and the cache and cookies of the desktop window. The command prints where they are.

### From source

You need [Bun](https://bun.sh) 1.5 or newer.

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run engine:build
bun run bundsh
```

`engine:build` fetches the dsh-bun submodule and compiles it. Allow about 4 GB of disk space. To skip the build, download the engine's last release instead, about 130 MB, checked by SHA-256. It lacks only Office previews:

```sh
./packages/launcher/src/cli.ts setup
./packages/launcher/src/cli.ts
```

| Command | What it does |
| --- | --- |
| `bundsh` | Start the Web UI. `bundsh --help` lists its options |
| `bundsh desktop` | The same in a window of its own. On Linux it needs WebKitGTK 4.1, which npm cannot install. There is none for Linux on ARM |
| `bundsh desktop --install` | Add an icon that opens the window, in `~/Applications`, the Start menu or the Linux app menu |
| `bundsh plugin list` | Show the included plugins and whether each is on |
| `bundsh plugin enable <name>`, `disable <name>` | Turn an included plugin on or off |
| `bundsh plugin add <package>` | Add your own plugin |
| `bundsh uninstall` | Remove what `bundsh` wrote. Keeps your sessions, settings and keys, unless you add `--purge` |
| `bundsh setup` | Download the engine. Only needed in a clone |
| `bundsh help` | Show the launcher's commands and settings |

Sessions, settings and keys stay in `~/.bundsh`, separate from any `~/.dsh`. Set `BUNDSH_HOME` to move them.

A `.env` file in your project is not read, because a repository could use it to redirect your requests. Put keys in **Settings > Models** or in `~/.bundsh/.env`. To read a project's file anyway, start with `DSH_PROJECT_ENV=1`.

The agent can run commands and read your files. Read the engine's [safety notes](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.md) first.

## Included plugins

All of them are on from the first start, except `auto`, `worktree` and computer use. Nothing is asked during setup. Names that start with `/` are commands you type; the others are tools the agent uses.

| Plugin | Commands and tools | What it adds |
| --- | --- | --- |
| [auto](packages/auto) | `/auto` | **Off.** A small model on your own GPU judges every tool call. It asks before one destroys something, and never approves anything. Experimental. Turn it on with `bundsh plugin enable auto` |
| [banner](packages/banner) | None | Prints the plugin version at startup. The smallest working plugin, to copy for your own |
| `browser`, from the [engine](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) | 14 tools that start with `browser_` | Opens, reads and operates web pages in a fresh browser without your sign-ins. No browser is included: without an installed one, the agent gets no such tools. They add about 2,000 tokens to each request |
| Computer use, from the [engine](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.md), on macOS. **Off by default** | `cua_run_code` | Reads and operates your desktop applications, after asking about each one. Turn it on under **Plugins > Computer use**. It adds about 6,000 tokens to each request, too many for a model with a 32K context window |
| [code-review](packages/code-review) | `/review`, `/review-status`, `/review-cancel` | A separate agent that cannot change files reviews your changes in the background |
| [compact](packages/compact) | `/compact [instructions]`, `/autocompact` | Structured 9-section summaries of long conversations. Keeps the newest turns intact, stops after repeated failures, and runs `PreCompact` and `PostCompact` hooks |
| [debug](packages/debug) | `debug` | Runs a program in a real debugger, in the sandbox. For Python, Go, JavaScript, Ruby and compiled programs, once you have installed a debugger for them |
| [dispatch](packages/dispatch) | `/fork`, `/talk`, `/team`, `/agents`, `dispatch_task`, `dispatch_code_task`, `read_transcript`, `interrupt_agent`, `talk_to_session`, `list_sessions` | Background tasks, read-only or for code, and messages between sessions. The agent asks you before it messages a session that you did not mention, or one with wider permissions. What it reads in another session goes to your current model provider |
| [gallery](packages/gallery) | None | Shows all of these on the **Plugins** page of the Web UI, each with an explanation, a picture and a switch |
| [ghostty](packages/ghostty) | None | Draws the shell tabs in the right sidebar with [Ghostty](https://ghostty.org)'s terminal emulator |
| [herdr](packages/herdr) | None | Shows in [Herdr](https://herdr.dev) whether bundsh is idle, working or waiting for you, and takes messages from you and other agents there. Does nothing elsewhere |
| [lsp](packages/lsp) | `/lsp`, `lsp`, `lsp_diagnostics`, `lsp_rename` | Jumps to definitions and references, finds type errors, and renames a symbol everywhere. TypeScript and Python work at once. Go, C, C++, Rust, Zig and others need their language server installed, and 43 more presets can be turned on in `~/.bundsh/lsp.json`. `/lsp` shows which servers run |
| [marketplace](packages/marketplace) | `/marketplace`, `/skills` | Installs Claude Code plugins and skills from Git repositories, and switches any skill off. You approve MCP servers and hooks before they run |
| [model-switch](packages/model-switch) | None | Settings for the model and thinking effort of the main agent, subagents, `/plan`, carrying out a plan, and small tasks such as session titles. Shows the model of a subagent in its header |
| [providers](packages/providers) | None | **Settings > Providers**: more than 340 local servers, gateways and hosted services to search. They are on the Models page too |
| [read-guard](packages/read-guard) | None | The agent cannot overwrite a file it has not read, or one that changed since |
| [schema-compat](packages/schema-compat) | None | Adapts tool schemas to what Kimi, Gemini, OpenAI and local servers accept, so that one MCP tool cannot fail every request |
| [session-search](packages/session-search) | `session_search` and four more | The agent finds what was done in earlier sessions of the same directory. What it finds goes to your current model provider |
| [sidebar](packages/sidebar) | `sidebar_open`, off until you turn it on | Files, an editor, Git, tasks and terminals in the right sidebar and a panel below the chat. Runs no program that a repository names |
| [skills-manager](packages/skills-manager) | None | A Skills page, in the sidebar and Settings, to browse, create, import, switch off and delete skills. Shows about how many tokens each one costs, finds those of other agents without changing them, and manages what `marketplace` installed |
| [stats](packages/stats) | None | A Statistics tab with the tokens, cache hits and time of each turn and step |
| [thinking](packages/thinking) | `/effort [level]` | A thinking-effort slider beside the model selector, and a shortcut to step through the levels: Ctrl+Shift+E, or Cmd+Shift+E in a browser on macOS. Hidden for models without such levels |
| [tool-ast](packages/tool-ast) | `ast_grep`, `ast_edit` | Searches and rewrites code by syntax instead of text |
| [worktree](packages/worktree) | `enter_worktree`, `exit_worktree` | **Off.** The agent works on its own branch in a separate checkout. Turn it on with `bundsh plugin enable worktree` |

To turn one on or off, open **Plugins** in the Web UI and use its switch under **Oh My BunDSH**. It applies at once.

Or do it in a terminal, then restart `bundsh`. From a clone, write `bun run bundsh` instead of `bundsh`:

```sh
bundsh plugin disable tool-ast
```

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings.

These go online when you use them: `bundsh setup`, `bundsh plugin`, `/marketplace`, `/skills add` and `update`, the same actions on the Marketplace tab of the Skills page, `/auto setup`, your model provider, a push or pull in the Git tab, web content in a file preview, web search and web fetch, and sites you let the agent's browser open. Once you allow one public site, its pages can load from, and send to, any public address. An MCP server that you allowed, or added yourself, starts with `bundsh` and may go online then. The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

## How it fits together

| Project | Role |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | The original agent harness |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun port. Its `privacy` branch is our engine, included as a submodule. Core changes go there |
| oh-my-bundsh | Launcher and default plugins |

[Architecture](docs/architecture.md) explains the layers, what happens at start, and where state lives. [The desktop window](docs/DESKTOP.md) covers `bundsh desktop`.

## Known limits

- The interface is the Web UI. There is no terminal UI yet.
- The separate dsh-bun desktop app does not load these plugins. `bundsh desktop` does.
- In the desktop window, replies show no pictures from other sites. [The desktop window](docs/DESKTOP.md) lists what else differs there, why, and what was tested.
- The icon does not see API keys that are only set in your shell. Put them in **Settings > Models** or `~/.bundsh/.env`. The app from Homebrew also finds only programs that are in the system's folders or Homebrew's. For others, run `bundsh desktop` in a terminal. With npm, after an update of Node, run `bundsh desktop` once to repair the icon.
- Used daily on Apple silicon only. On the other systems, each release is installed, started and removed by a test, and little more.

## License

[MIT](LICENSE), except [code-review](packages/code-review/README.md#origin), which is Apache-2.0. The engine and its dependencies have [their own notices](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md). This is an unofficial community project, not affiliated with DeepSeek.
