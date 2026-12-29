<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH logo: a smiling whale with a fork and knife behind a steamed bun" width="300">
</p>

# Oh My BunDSH

English | [中文](README.zh.md)

Oh My BunDSH is a coding agent you can use in a browser or a desktop window. It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) with plugins for code navigation, review, and background tasks. Choose your own model provider. No DeepSeek account is needed.

> **Early.** Expect changes. See [Known limits](#known-limits). The agent can run commands and read your files. Read the [safety notes](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.md) first.

A tour of the plugins in 34 seconds, with music:

https://github.com/user-attachments/assets/69e36aea-6bf6-47e4-b047-23a6046643c6

## Install

Use **npm** or **[Homebrew](#homebrew-on-a-mac)** for both interfaces. [Docker](#docker) runs the Web UI only. Web and desktop share your sessions, settings, and plugins.

### npm, on macOS, Linux, and Windows

Install [Node.js](https://nodejs.org) 18 or newer, then run this once. The package includes the engine, plugins, and Bun runtime. Allow 160 to 180 MB for the download and about 450 MB on disk.

```sh
npm install -g bundsh
```

| Interface | How to start |
| --- | --- |
| **Web** | Run `bundsh` and open the URL it prints in your browser. |
| **Desktop** | Run `bundsh desktop` to open a [standalone window](docs/DESKTOP.md). |
| **Desktop shortcut** | Run `bundsh desktop --install` once to add an icon to `~/Applications`, the Windows Start menu, or the Linux app menu. |

Try either interface without a global install. Run `npx bundsh` for web or `npx bundsh desktop` for desktop. Run these in a trusted directory because `npx` can prefer a project's local executable.

| System | Web | Desktop |
| --- | --- | --- |
| macOS, Apple silicon or Intel | Yes | Yes |
| Windows x64 | Yes | Yes |
| Linux x64 with glibc | Yes | Requires WebKitGTK 4.1 |
| Linux ARM64 with glibc | Yes | Unavailable |

Linux sandboxing requires Landlock or `bwrap`. Windows on ARM and musl distributions such as Alpine are unsupported.

### Homebrew, on a Mac

On macOS 13 or newer, Homebrew installs the app in `/Applications` and adds `bundsh` to your path. You don't need Node.js. Allow about 160 MB for the download and 480 MB on disk.

```sh
brew install --cask whit3rabbit/tap/bundsh
```

The app lacks a registered Apple developer signature, so macOS blocks both the app and the command. **Only if you trust this project**, remove the quarantine flag after each install or upgrade. This bypasses the macOS quarantine check for this app.

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

- **Desktop**. Open **Oh My BunDSH** from Applications.
- **Web**. Run `bundsh` and open the URL it prints.

### Docker

Run the Web UI on x64 or ARM64 from your project directory. The agent can edit the folder you mount. For Chromium support, use `followthewhit3rabbit/bundsh:latest-browser` instead.

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

Open the URL that it prints, and press Ctrl+C to stop it. **On a Mac, Docker Desktop needs [two more options](docker/README.md#on-a-mac)**, or the agent's shell commands cannot use your project. Keep the URL private. Anyone with that URL can run commands in the container. See the [Docker guide](docker/README.md) for updates, HTTPS, and limits.

### First start

In **Settings > Models**, add a local server such as Ollama or LM Studio, a gateway such as OpenRouter, or a hosted provider. See [Start for free](packages/providers/README.md#start-for-free).

Sessions, settings, and keys stay in `~/.bundsh`, separate from any `~/.dsh`. Set `BUNDSH_HOME` to move them.

A `.env` file in your project is not read, because a repository could use it to redirect your requests. Put keys in **Settings > Models** or in `~/.bundsh/.env`. To read a project's file anyway, start with `DSH_PROJECT_ENV=1`.

## Features

This overview covers the current branch. See the [changelog](CHANGELOG.md) for features awaiting release.

![29 bundled plugins grouped by task. 25 start enabled. Worktree, pet, genui, and auto are off by default.](assets/features.svg)

Switch plugins on or off under **Plugins > Oh My BunDSH**. `bundsh plugin list` also shows `browser`. It comes from [dsh-bun](#built-into-the-engine). You only need a Chromium-based browser if you want the agent to operate web pages.

### Models and context

| Plugin | What it does |
| --- | --- |
| [providers](packages/providers/README.md) | Connect to local servers, gateways such as OmniRoute, and hosted providers. Under **Settings > Providers**, refresh model lists and choose which changes to save. |
| [model-switch](packages/model-switch/README.md) | Choose different models for planning, coding, subagents, and background tasks. |
| [router](packages/router/README.md) | Combine models under **Settings > Smart routes**. Choose the route like a model. It matches each message to a model by difficulty and can switch models on failure. |
| [system-prompt](packages/system-prompt/README.md) | Read, change and reset the start of the system prompt under **Settings > System prompt**. It can include the date. |
| [thinking](packages/thinking/README.md) | Adjust reasoning effort with the slider, a shortcut or `/effort`. |
| [context](packages/context/README.md) | See what fills the context window, set the threshold for summaries, and see how many tokens per second the model writes. |
| [compact](packages/compact/README.md) | Summarize long conversations with `/compact` or `/autocompact`. |
| [schema-compat](packages/schema-compat/README.md) | Adapt MCP tool schemas for providers such as Kimi, Gemini and OpenAI. |

### Coding and review

| Plugin | What it does |
| --- | --- |
| [sidebar](packages/sidebar/README.md) | Edit files, use Git, track tasks, and run terminals beside the chat. |
| [ghostty](packages/ghostty/README.md) | The bundled Ghostty emulator draws shell tabs in the right sidebar. You don't need the Ghostty app. The bottom panel uses xterm.js. |
| [lsp](packages/lsp/README.md) | Find definitions, references, and type errors, or rename symbols. TypeScript, JavaScript and Python work out of the box. See `/lsp`. |
| [tool-ast](packages/tool-ast/README.md) | Search and rewrite code by syntax. |
| [debug](packages/debug/README.md) | Set breakpoints, step through code, and inspect variables with an installed debugger. |
| [code-review](packages/code-review/README.md) | Ask a read-only agent to review changes with `/review`. Use `/review-status` or `/review-cancel` to manage it. |
| [read-guard](packages/read-guard/README.md) | Require the agent to read files before editing and reread them after changes. Shell commands are exempt. |

If Ghostty fails to start, the right sidebar falls back to xterm.js until you reload. Your shells keep running.

### Agents and sessions

| Plugin | What it does |
| --- | --- |
| [dispatch](packages/dispatch/README.md) | Delegate tasks, fork conversations, and message other sessions with `/team`, `/agents`, `/fork` and `/talk`. |
| [session-search](packages/session-search/README.md) | Look up earlier sessions in the same directory. |
| [session-info](packages/session-info/README.md) | Open **Session info** next to Trajectory, or in the right sidebar: each run with its model and tool calls, the tokens, cache hits and estimated cost of each, its network requests on the same timeline, the prompt and tools in effect, and the stored events. The **Statistics** tab has the tokens, cache hits and elapsed time per turn or step. |
| [network](packages/network/README.md) | Audit what BunDSH itself sends and receives. Look inside each request, spot new hosts, and keep an optional log. |
| [herdr](packages/herdr/README.md) | Check status and exchange messages from Herdr. |

### Skills and customization

| Plugin | What it does |
| --- | --- |
| [marketplace](packages/marketplace/README.md) | Install Claude Code plugins and skills from Git with `/marketplace` and `/skills`. You approve programs before they run. |
| [skills-manager](packages/skills-manager/README.md) | See which apps share a skill. Create, import, or disable skills. **Add skills** and **Remove** use the same files as `npx skills`, globally or per project. |
| [themes](packages/themes/README.md) | Choose from eight themes, import one or build one from three colors. |
| [gallery](packages/gallery/README.md) | Browse plugin previews and switches on the Plugins page. |
| [banner](packages/banner/README.md) | Show the plugin version at startup. Use this plugin as a template. |

### Off by default

| Plugin | What it does |
| --- | --- |
| [worktree](packages/worktree/README.md) | Give the agent a separate Git branch and working directory. |
| [pet](packages/pet/README.md) | Hover over the pet to see active sessions. Review requests from other sessions and choose **Reject** or **Allow once**. Pick a pet with `/pet` or connect to [Petdex](https://petdex.dev) for more. |
| [genui](packages/genui/README.md) | Get answers as cards you can use: charts, comparison tables, and calculators with sliders. Costs about 55 tokens until the model draws one. See `/ui-cards`. |
| [auto](packages/auto/README.md) | **Experimental.** A model flags potentially destructive tool calls for your review. It runs on your own GPU, or you choose Jev or a chat model. It can miss risks and never approves calls. See `/auto`. |

Choose which model checks tool calls under **Settings > Auto mode**. With the default model on your GPU, nothing leaves your computer. A hosted model gets the call, your messages, and earlier calls. See [what each choice sends](packages/auto/README.md#choose-who-checks).

### Built into the engine

| Feature | What you get |
| --- | --- |
| [Agent browser](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) | **On by default.** The agent uses your installed copy of Chrome, Edge, Brave, or Chromium in a separate session without your sign-ins. Watch or take over in the sidebar. It asks before visiting a new public site or private network address. See [Network use](#network-use). |
| [Computer use](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.md), on macOS | **Off.** The agent reads and operates your desktop applications, after asking about each one. Turn it on under **Plugins > Computer use**. It adds about 6,000 tokens to each request, too many for a model with a 32K context window |
| [Open in your own apps](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.md) | Open a session's folder in Ghostty, iTerm2, Warp, kitty, VS Code, Cursor, Zed, and others that you have installed |
| [Private by default](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) | No telemetry and no DeepSeek account. Web search without a key |

If the engine can't find a supported browser, the agent gets no browser tools. Install one and restart `bundsh`. To turn off the agent's browser, run `bundsh plugin disable browser` and restart. You can still use the Web UI.

## Commands

| Command | What it does |
| --- | --- |
| `bundsh` | Start the Web UI. `bundsh --help` lists its options |
| `bundsh desktop` | Open the Web UI in a desktop window |
| `bundsh desktop --install` | Add an icon that opens the window, in `~/Applications`, the Start menu or the Linux app menu |
| `bundsh plugin list` | Show the included plugins and whether each is on |
| `bundsh plugin enable <name>`, `disable <name>` | Turn an included plugin on or off |
| `bundsh plugin add <package>` | Add your own plugin |
| `bundsh uninstall` | Remove what `bundsh` wrote. Keeps your sessions, settings, and keys, unless you add `--purge` |
| `bundsh help` | Show the launcher's commands and settings |

Restart `bundsh` after changing plugins from the terminal. For example, `bundsh plugin disable tool-ast` turns off syntax-based edits and searches.

## Update or uninstall

Quit the app and stop any running `bundsh` commands first. See the [changelog](CHANGELOG.md) for release notes.

| Method | Update | Uninstall |
| --- | --- | --- |
| npm | `npm install -g bundsh@latest` | `npm uninstall -g bundsh` |
| Homebrew | `brew upgrade --cask whit3rabbit/tap/bundsh`, then repeat the [quarantine step](#homebrew-on-a-mac) | `brew uninstall --cask bundsh` |

To roll back with npm, specify a version, for example `npm install -g bundsh@0.0.1`.

Both uninstall commands keep your sessions, settings, and API keys. To delete them too, run `bundsh uninstall --purge` **before** removing the package.

Without `--purge`, `bundsh uninstall` removes only files it can recreate. Computer Use permissions on macOS, sandbox permissions on Windows folders and desktop cookies and caches remain. The command prints their locations.

### Troubleshooting

| Message | What to do |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm skips the engine without a word when it cannot download it, or when optional packages are switched off. Run `npm install -g bundsh@latest --include=optional`. In the first minutes after a release, wait a little and try again |
| `EACCES` during the install | npm may not write to its global folder. [Change the folder or use a Node version manager](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally), not `sudo` |
| `there is no engine for ...` | Check the [supported systems](#npm-on-macos-linux-and-windows) |
| macOS says that it cannot check the app, or that it is damaged | You installed with Homebrew. Run the [`xattr` command](#homebrew-on-a-mac) |
| Homebrew reports an existing `bundsh` from npm | Run `npm uninstall -g bundsh` before installing the cask. Your sessions and settings stay in place |

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings.

These features can go online when you use them.

- `bundsh setup`, `bundsh plugin`, `/marketplace`, `/skills add` and `update`, the Marketplace tab of the Skills page and `/auto setup`
- Auto mode, once you choose a hosted model for it
- Provider model refreshes and **Settings > Pet** after you connect to Petdex
- **Settings > Prices** when you update the prices, and Session info once you turned on automatic updates there
- Your model provider, Git network operations, and web content in file previews
- Web search, web fetch, and sites you let the agent's browser open

Once you allow one public site, its pages can load from, and send to, any public address.

An MCP server you approved or added starts with `bundsh` and may go online then. The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

## Known limits

- The interface is the Web UI. There is no terminal UI yet.
- The separate dsh-bun desktop app does not load these plugins. `bundsh desktop` does.
- In the desktop window, replies show no pictures from other sites. [The desktop window](docs/DESKTOP.md) lists what else differs there, why, and what was tested.
- The icon does not see API keys that are only set in your shell. Put them in **Settings > Models** or `~/.bundsh/.env`. The app from Homebrew also finds only programs that are in the system's folders or Homebrew's. For others, run `bundsh desktop` in a terminal. With npm, after an update of Node, run `bundsh desktop` once to repair the icon.
- Used daily on Apple silicon only. On the other systems, each release is installed, started, and removed by a test, and little more.

<details>
<summary><strong>Development</strong></summary>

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

In a clone, use `bun run bundsh` in place of `bundsh`. For desktop, set `BUNDSH_DESKTOP_BIN` to the path of `dsh-desktop`.

### How it fits together

| Project | Role |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | The original agent harness |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun port. Its `privacy` branch is our engine, included as a submodule. Core changes go there |
| oh-my-bundsh | Launcher and default plugins |

[Architecture](docs/architecture.md) explains the layers, what happens at start, and where state lives. [The desktop window](docs/DESKTOP.md) covers `bundsh desktop`.

</details>

## License

[MIT](LICENSE), except [code-review](packages/code-review/README.md#origin), which is Apache-2.0. The engine and its dependencies have [their own notices](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md). This is an unofficial community project, not affiliated with DeepSeek.
