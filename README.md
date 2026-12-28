<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH logo: a smiling whale with a fork and knife behind a steamed bun" width="300">
</p>

# Oh My BunDSH

English | [中文](README.zh.md)

A coding agent with useful plugins already turned on, private by default. Built on DeepSeek Harness and Bun.

It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) and adds its own plugins. You choose the model provider. No DeepSeek account is needed.

> **Early.** Expect changes, and read [Known limits](#known-limits).

A tour of the plugins in 34 seconds, with music:

https://github.com/user-attachments/assets/69e36aea-6bf6-47e4-b047-23a6046643c6

## Features

Each feature is a plugin that you can switch off. All are on from the first start, except those marked **off**. The links explain what a plugin does, its settings and its limits.

| Plugin | What you get | Commands |
| --- | --- | --- |
| [providers](packages/providers/README.md) | Search more than 340 local servers, gateways and hosted services, such as Ollama, LM Studio, OpenRouter, OpenAI and Anthropic | |
| [model-switch](packages/model-switch/README.md) | Separate models for the main agent, subagents, planning, carrying out a plan, and small background tasks | |
| [router](packages/router/README.md) | Smart routes: several models that you choose like one. Each message goes to a model that fits how demanding it is, and another takes over when one fails. Does nothing until you make a route | |
| [themes](packages/themes/README.md) | Color themes for the whole app: eight to choose from, import of those made for other DSH plugins, and your own from three colors. Nothing changes until you choose one | |
| [thinking](packages/thinking/README.md) | Change how long the model thinks, with a slider beside the message box, a command or a shortcut | `/effort` |
| [marketplace](packages/marketplace/README.md) | Install Claude Code plugins and skills from Git repositories. You approve their programs before they run | `/marketplace`, `/skills` |
| [skills-manager](packages/skills-manager/README.md) | A page to browse, create, import and switch off skills, including those of Claude Code, Codex, Cursor and others, and to add and remove them as `npx skills` does | |
| [lsp](packages/lsp/README.md) | The agent finds definitions, references and type errors, and renames symbols, with real language servers. TypeScript, JavaScript and Python work at once | `/lsp` |
| [tool-ast](packages/tool-ast/README.md) | The agent searches and rewrites code by syntax instead of text | |
| [debug](packages/debug/README.md) | The agent sets breakpoints, steps and reads variables, once you have installed a debugger for your language | |
| [dispatch](packages/dispatch/README.md) | Background tasks for research or code, a fork that knows the conversation so far, and messages between sessions | `/fork`, `/talk`, `/team`, `/agents` |
| [code-review](packages/code-review/README.md) | A separate agent that cannot change files reviews your changes | `/review`, `/review-status`, `/review-cancel` |
| [read-guard](packages/read-guard/README.md) | The agent must read a file before it changes it, and again if the file changed since. Shell commands are not covered | |
| [compact](packages/compact/README.md) | Structured summaries of long conversations, on request or before the context fills | `/compact`, `/autocompact` |
| [context](packages/context/README.md) | A gauge beside the model picker. Click it to see what fills the context, and to choose when it is compacted | |
| [session-search](packages/session-search/README.md) | The agent looks up what was done in earlier sessions of the same directory | |
| [stats](packages/stats/README.md) | Tokens, cache hits and time of each turn and step, in a tab beside the chat | |
| [sidebar](packages/sidebar/README.md) | Files, an editor, Git, tasks and terminals, in panels beside and below the chat | |
| [ghostty](packages/ghostty/README.md) | Shell tabs in the right sidebar, drawn by Ghostty's terminal emulator | |
| [schema-compat](packages/schema-compat/README.md) | MCP tools work with Kimi, Gemini, OpenAI and local servers, because their schemas are adapted | |
| [herdr](packages/herdr/README.md) | Status and messages in the Herdr terminal program and desktop app. Does nothing elsewhere | |
| [gallery](packages/gallery/README.md) | These plugins on the **Plugins** page, each with an explanation, a picture and a switch | |
| [banner](packages/banner/README.md) | The plugin version in the terminal at startup. The smallest working plugin, to copy for your own | |
| [pet](packages/pet/README.md) | **Off.** A small animated pet that shows when an agent works, is done, failed or needs you, and lets you approve or reject what other sessions ask for. Ten to choose from, and thousands more on [Petdex](https://petdex.dev) if you connect to it | `/pet`, Settings > Pet |
| [worktree](packages/worktree/README.md) | **Off.** The agent works on its own branch in a Git worktree, while your files stay as they are | |
| [auto](packages/auto/README.md) | **Off, experimental.** A model judges tool calls, and asks you about those that look destructive. It runs on your own GPU, or you choose Jev or a chat model. It misses some, and never approves anything | `/auto` |

These come with the engine:

| Feature | What you get |
| --- | --- |
| [Browser](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) | The agent opens and uses web pages in your installed Chrome, Edge, Brave or Chromium, without your sign-ins. You watch and can take over in the sidebar. It asks before it opens a site that is not on your computer. Its tools add about 2,000 tokens to each request |
| [Computer use](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.md), on macOS | **Off.** The agent reads and operates your desktop applications, after asking about each one. Turn it on under **Plugins > Computer use**. It adds about 6,000 tokens to each request, too many for a model with a 32K context window |
| [Open in your own apps](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.md) | Open a session's folder in Ghostty, iTerm2, Warp, kitty, VS Code, Cursor, Zed and others that you have installed |
| [Private by default](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) | No telemetry and no DeepSeek account. Web search without a key |

### Turn a plugin on or off

Open **Plugins** in the Web UI and use the switch under **Oh My BunDSH**. It applies at once.

Or do it in a terminal, then restart `bundsh`. This works for `browser` too. From a clone, write `bun run bundsh` instead of `bundsh`:

```sh
bundsh plugin disable tool-ast
```

## Install

On a Mac, use [Homebrew](#homebrew-on-a-mac) for an app with everything in it, or npm. On Windows and Linux, use npm. There is also an image for [Docker](#docker).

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

### Docker

The Web UI in a container, for x64 and ARM. The agent sees only the folder that you share, here the current one. Use the tag `latest-browser` if it should open web pages.

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

It prints the address to open, and Ctrl+C stops it. **On a Mac, Docker Desktop needs [two more options](docker/README.md#on-a-mac)**, or the agent's shell commands cannot use your project. [More about the images](docker/README.md): updates, HTTPS, your own tools, and what the container does not protect.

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

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings.

These go online when you use them: `bundsh setup`, `bundsh plugin`, `/marketplace`, `/skills add` and `update`, the same actions on the Marketplace tab of the Skills page, `/auto setup`, auto mode once you choose a hosted model for it, **Settings > Pet** once you connect to Petdex, your model provider, a push or pull in the Git tab, web content in a file preview, web search and web fetch, and sites you let the agent's browser open. Once you allow one public site, its pages can load from, and send to, any public address. An MCP server that you allowed, or added yourself, starts with `bundsh` and may go online then. The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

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
