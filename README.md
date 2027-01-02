<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH logo: a smiling whale with a fork and knife behind a steamed bun" width="300">
</p>

# Oh My BunDSH

English | [中文](README.zh.md)

Oh My BunDSH is a coding agent you can use in a browser or a desktop window. It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) with plugins for code navigation, review, and background tasks. Choose your own model provider. No DeepSeek account is needed.

> **Early.** Expect changes. See [Known limits](#known-limits). The agent can run commands and read your files. Read the [safety notes](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.md) first.

A tour of the plugins in 64 seconds, with music:

https://github.com/user-attachments/assets/f5ca0a08-00b0-41ba-94e9-71a73b1aebde

![39 bundled plugins grouped by task. 33 start enabled. Inbox, pet, genui, auto, ssl-inspection, and vm are off by default.](assets/features.svg)

The interface follows your browser's language, or the one you choose in **Settings > General > Language**: English, Simplified Chinese, Japanese, Spanish, French, German, Russian or Portuguese. The launcher uses your system's language, or the one in `BUNDSH_LANG`, such as `BUNDSH_LANG=en`. A few messages are still in English, such as the replies of commands and some errors.

## Install

Runs on macOS (Apple silicon and Intel), Windows x64, and Linux with glibc (x64 and ARM64). Windows on ARM and Alpine are not supported.

### npm, on macOS, Linux, and Windows

You need [Node.js](https://nodejs.org) 18 or newer. The download is 230 to 250 MB and takes about 520 MB on disk.

```sh
npm install -g bundsh
bundsh
```

Open the URL that it prints. For a [window of its own](docs/DESKTOP.md) instead of a browser tab, run `bundsh desktop`. On Linux, the window needs WebKitGTK 4.1 and is not available for ARM64, and the agent's sandbox needs Landlock or `bwrap`.

To try it without installing, run `npx bundsh` in a directory you trust, because `npx` can prefer a project's own executable.

### Homebrew, on a Mac

For macOS 13 or newer, without Node.js. The download is about 250 MB and takes 550 MB on disk. It adds the app **Oh My BunDSH** and the `bundsh` command.

```sh
brew install --cask whit3rabbit/tap/bundsh
```

The app has no registered Apple developer signature, so macOS blocks it and the command. **Only if you trust this project**, remove the quarantine flag after each install or upgrade. This bypasses the macOS quarantine check for this app.

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

### Docker

For the Web UI on x64 or ARM64. Run it in your project directory, which the agent can then edit.

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

Keep the URL that it prints private. Anyone who has it can run commands in the container. **On a Mac, Docker Desktop needs [two more options](docker/README.md#on-a-mac)**, or the agent's shell commands cannot use your project. The [Docker guide](docker/README.md) covers the image with Chromium, updates, HTTPS, and limits.

### Git, GitHub, GitLab, and Gitea

bundsh works without Git, but the Git tab, worktrees, and `/review` need version 2.34 or newer. Worktrees also need [Node.js](https://nodejs.org), which the Homebrew app and the Docker images do not bring. bundsh uses the Git that you installed, with your settings, and does not bring its own. The unified [Git](packages/git/README.md) plugin puts Git identity, folder profiles, SSH keys, tokens, agent worktree tools, and GitHub, GitLab, and Gitea pull/merge requests under **Settings > Git**. GitHub and GitLab need the program of your host. For Gitea, a token under **Settings > Git** is enough. The Docker images have all three programs.

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Git | `xcode-select --install` | `winget install --id Git.Git -e --source winget` | Your package manager, such as `sudo apt install git` |
| GitHub: `gh` | `brew install gh` | `winget install --id GitHub.cli` | [Instructions](https://github.com/cli/cli/blob/trunk/docs/install_linux.md) |
| GitLab: `glab` | `brew install glab` | `winget install --id GLab.GLab` | [Instructions](https://gitlab.com/gitlab-org/cli#installation) |
| Gitea: `gt` | `brew install gitea-cli` | `winget install --id Gitea.CLI` | [Instructions](https://gitea.com/gitea/cli#installation) |

Restart bundsh after you install one. If something is missing, the Git tab and **Settings > Git** say so. For repositories with large files, also install [Git LFS](https://git-lfs.com) and run `git lfs install`.

### First start

Add a model in **Settings > Providers**: a local server such as Ollama or LM Studio, a gateway such as OpenRouter, or a hosted provider. You can [start for free](packages/providers/README.md#start-for-free). **Settings > Models** is the engine's simpler page for the same list.

Load a local model with a context of at least 32K tokens. Ollama often starts with 4K, which is too small for the agent: [how to raise it](packages/providers/README.md#behavior).

Sessions, settings, and keys stay in `~/.bundsh`. Set `BUNDSH_HOME` to move them. A project's `.env` is not read, because a repository could use it to redirect your requests. Put keys in **Settings > Providers** or `~/.bundsh/.env`, or start with `DSH_PROJECT_ENV=1` to read the project's file anyway.

## Features

Switch plugins under **Plugins > Oh My BunDSH**, or with `bundsh plugin`. The [changelog](CHANGELOG.md) says which version brought what, and what is not released yet.

<details>
<summary><strong>What each plugin does</strong></summary>

### Models and context

| Plugin | What it does |
| --- | --- |
| [providers](packages/providers/README.md) | Connect local servers, gateways and hosted providers, or sign in with a subscription. |
| [model-switch](packages/model-switch/README.md) | Use different models for planning, coding, subagents and background tasks. |
| [router](packages/router/README.md) | Let a smart route pick a model by difficulty, and another when one fails. |
| [system-prompt](packages/system-prompt/README.md) | Read, change and reset the start of the system prompt. |
| [memory](packages/memory/README.md) | Let the agent keep notes between sessions, for a project or for all, and see and delete each one in the chat. |
| [thinking](packages/thinking/README.md) | Set the reasoning effort with a slider, a shortcut or `/effort`. |
| [speech](packages/speech/README.md) | Speak instead of typing, and turn audio and video files into text, on your computer. Each language is a download of 30 to 40 MB. [Why and how well](docs/SPEECH.md) |
| [context](packages/context/README.md) | See what fills the context window, when it is summarized, and how many tokens per second the model writes. |
| [compact](packages/compact/README.md) | Summarize long conversations with `/compact` or `/autocompact`. |
| [schema-compat](packages/schema-compat/README.md) | Adapt MCP tool schemas for Kimi, Gemini, OpenAI and others. |

### Coding and review

| Plugin | What it does |
| --- | --- |
| [sidebar](packages/sidebar/README.md) | Edit files, use Git, track tasks and run terminals beside the chat. |
| [ghostty](packages/ghostty/README.md) | Draw the shell tabs of the right sidebar with Ghostty. No app needed. |
| [lsp](packages/lsp/README.md) | Find definitions, references and type errors, and rename symbols. |
| [tool-ast](packages/tool-ast/README.md) | Search and rewrite code by syntax. |
| [debug](packages/debug/README.md) | Set breakpoints, step through code and inspect variables. |
| [code-review](packages/code-review/README.md) | Get changes reviewed by a read-only agent with `/review`. |
| [read-guard](packages/read-guard/README.md) | Make the agent read a file before it edits it. |
| [commands](packages/commands/README.md) | Write `AGENTS.md` for a project with `/init`, put files back as they were before a turn with `/undo`, and bring the changes back with `/redo`. |

### Agents and sessions

| Plugin | What it does |
| --- | --- |
| [project-picker](packages/project-picker/README.md) | Choose a project, branch or worktree for a new session, or work without a project. |
| [dispatch](packages/dispatch/README.md) | Delegate tasks, fork conversations and message other sessions. |
| [kanban](packages/kanban/README.md) | Keep a board for each workspace, and start sessions from its cards. |
| [session-search](packages/session-search/README.md) | Let the agent look up earlier sessions in the same directory. |
| [session-info](packages/session-info/README.md) | See what a session did, sent and cost, on one timeline, with tokens and time per turn or step. |
| [network](packages/network/README.md) | Audit what BunDSH itself sends and receives. |
| [herdr](packages/herdr/README.md) | Check status and exchange messages from Herdr. |
| [notify](packages/notify/README.md) | Hear from your system when a session finishes or needs you. |

### Skills and customization

| Plugin | What it does |
| --- | --- |
| [marketplace](packages/marketplace/README.md) | Install Claude Code plugins and skills from Git. You approve programs before they run, also the MCP servers and hooks that a project brings. |
| [skills-manager](packages/skills-manager/README.md) | Create, import, disable and share skills. |
| [mcp](packages/mcp/README.md) | Add, test, switch and remove MCP servers, and copy those of your other coding apps. |
| [themes](packages/themes/README.md) | Choose a theme, import one or build one from three colors. Put a picture or an animation behind the page and the sidebar. |
| [git](packages/git/README.md) | Unified **Settings > Git**: identity, folder profiles, SSH keys, tokens and signed commits, toggleable agent worktree tools, and GitHub, GitLab and Gitea pull and merge requests. |
| [gallery](packages/gallery/README.md) | Preview and switch plugins on the Plugins page. |
| [banner](packages/banner/README.md) | Show the plugin version at startup. A template for your own plugin. |

### Off by default

| Plugin | What it does |
| --- | --- |
| [inbox](packages/inbox/README.md) | List the comments and issues that name an account, from repositories you chose, let an agent work on one, and send its answer or draft. |
| [pet](packages/pet/README.md) | Keep a pet that shows your sessions and lets you answer their requests. |
| [genui](packages/genui/README.md) | Get answers as charts, tables and calculators. |
| [ssl-inspection](packages/ssl-inspection/README.md) | See, pause and change what other programs send over HTTPS, through a proxy on your computer. |
| [vm](packages/vm/README.md) | Run the MCP servers of plugins and projects in a small Linux VM, away from your files. |
| [auto](packages/auto/README.md) | **Experimental.** Have a model flag destructive tool calls for your review. It can miss risks. A hosted model [gets the call and your messages](packages/auto/README.md#choose-who-checks). |

</details>

### Pets

Twelve animated pets come with the optional [pet](packages/pet/README.md) plugin. It is off by default: turn it on with `bundsh plugin enable pet`. You can also [make your own pet](docs/PETS.md).

<p align="center">
  <img src="assets/pets/whale.png" alt="Whale" title="Whale" width="64">
  <img src="assets/pets/fire-goat.png" alt="Fire Goat" title="Fire Goat" width="64">
  <img src="assets/pets/neko-princess.png" alt="Neko Princess" title="Neko Princess" width="64">
  <img src="assets/pets/biscuit.png" alt="Biscuit" title="Biscuit" width="64">
  <img src="assets/pets/chomp.png" alt="Chomp" title="Chomp" width="64">
  <img src="assets/pets/ember.png" alt="Ember" title="Ember" width="64">
  <img src="assets/pets/otto.png" alt="Otto" title="Otto" width="64">
  <img src="assets/pets/pinch.png" alt="Pinch" title="Pinch" width="64">
  <img src="assets/pets/rex.png" alt="Rex" title="Rex" width="64">
  <img src="assets/pets/squish.png" alt="Squish" title="Squish" width="64">
  <img src="assets/pets/waddle.png" alt="Waddle" title="Waddle" width="64">
  <img src="assets/pets/zoom.png" alt="Zoom" title="Zoom" width="64">
</p>

### Accessibility

The plugins work with the keyboard alone, apart from drawing on a picture. [This guide](docs/ACCESSIBILITY.md) has the keys, the screen reader mode of the terminals, and what does not work yet.

### Built into the engine

- **[Agent browser](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md), on by default.** The agent uses your Chrome, Edge, Brave, or Chromium in a separate session without your sign-ins. You can watch or take over. It asks before it visits a new public site or private network address. Turn it off with `bundsh plugin disable browser`. [Technical details](docs/browser.md)
- **[Computer use](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.md), off, on macOS only.** The agent operates your desktop apps and asks about each one first. It adds about 6,000 tokens to each request, too many for a 32K context window.
- **[Automation tasks](https://github.com/whit3rabbit/dsh-bun/blob/privacy/docs/user/guide/schedule.md).** Ask the agent to do something later or again and again, and manage it on a page of its own.
- **[Plan mode](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/plan/plan-mode/README.md) and [goals](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/goal/command-goal/README.md).** Approve a plan before the work starts with `/plan`, or give a session a goal with `/goal`.
- **[Export](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/session-query/session-log-export/README.md).** Copy a session as Markdown, or download all of it with `/export`.
- **[Open in your own apps](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.md).** Open a session's folder in the terminal or editor that you use.
- **[Private by default](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md).** No telemetry, no DeepSeek account, and web search without a key.

## Commands

| Command | What it does |
| --- | --- |
| `bundsh` | Start the Web UI. `bundsh --help` lists its options |
| `bundsh desktop` | Open it in a window. `--install` adds an icon to `~/Applications`, the Start menu or the Linux app menu |
| `bundsh plugin list` | Show the plugins and whether each is on |
| `bundsh plugin enable <name>`, `disable <name>` | Switch a plugin, then restart `bundsh` |
| `bundsh plugin add <package>` | Add your own plugin |
| `bundsh uninstall` | Remove what `bundsh` wrote. Keeps your sessions, settings, and keys, unless you add `--purge` |
| `bundsh help` | Show all commands and settings |

## Update or uninstall

Quit the app and stop any running `bundsh` first.

| Method | Update | Uninstall |
| --- | --- | --- |
| npm | `npm install -g bundsh@latest` | `npm uninstall -g bundsh` |
| Homebrew | `brew upgrade --cask whit3rabbit/tap/bundsh`, then repeat the [quarantine step](#homebrew-on-a-mac) | `brew uninstall --cask bundsh` |

Both keep your sessions, settings, and API keys. To delete them too, run `bundsh uninstall --purge` **before** you remove the package. Computer Use permissions on macOS, sandbox permissions on Windows folders, and the window's cookies and caches remain. The command prints where they are.

<details>
<summary><strong>Troubleshooting</strong></summary>

| Message | What to do |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm skips the engine without a word when it cannot download it, or when optional packages are switched off. Run `npm install -g bundsh@latest --include=optional`. In the first minutes after a release, wait a little and try again |
| `EACCES` during the install | npm may not write to its global folder. [Change the folder or use a Node version manager](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally), not `sudo` |
| `there is no engine for ...` | Check the [supported systems](#install) |
| macOS says that it cannot check the app, or that it is damaged | You installed with Homebrew. Run the [`xattr` command](#homebrew-on-a-mac) |
| Homebrew reports an existing `bundsh` from npm | Run `npm uninstall -g bundsh` before installing the cask. Your sessions and settings stay in place |

</details>

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings. An MCP server that you approved or added starts with `bundsh` and may go online then.

These go online when you use them:

- Your model provider, and refreshing its model list. **Refresh** on a hosted provider also gets prices from models.dev, at most once a day
- Web search, web fetch, and the agent's browser. Once you allow one public site, its pages can load from, and send to, any public address
- Git network operations, sign-ins that you start or check under **Settings > Git**, and web content in file previews
- GitHub, GitLab & Gitea, once you turn it on under **Settings > Git**, also at the start to check your sign-ins of `glab`. The Inbox, once you turn it on, while its page is visible
- `bundsh setup`, `bundsh plugin`, `/marketplace`, `/skills add` and `update`, and the Marketplace tab of the Skills page
- The MCP servers and hooks of a project, once you allow them, when you open a session in it
- `/auto setup`, Auto mode with a hosted model, and **Settings > Pet** after you connect to Petdex
- **Settings > Prices** when you update the prices, and Session info once you turned on automatic updates there
- **Settings > Speech**, when you download a language. Speech itself is recognized on your computer
- `/vm setup yes`. After that, each MCP server in the Linux VM when it starts, to install itself and for its work
- The proxy of SSL inspection, once you turn it on, for the programs that you send through it

The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

## Known limits

- There is no terminal UI yet.
- Used daily on Apple silicon only. On the other systems, each release is installed, started, and removed by a test, and little more.
- [The desktop window](docs/DESKTOP.md) shows no pictures from other sites. Its icon does not see API keys that are only set in your shell. After an update of Node, run `bundsh desktop` once to repair the icon.
- The app from Homebrew finds only programs in the system's folders or Homebrew's. For others, run `bundsh desktop` in a terminal.
- The separate dsh-bun desktop app does not load these plugins.

## Development

You need [Bun](https://bun.sh) 1.5 or newer, and about 4 GB of disk space for the engine.

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run engine:build
bun run bundsh
```

To skip the build, run `./packages/launcher/src/cli.ts setup` instead of `engine:build`. It downloads the engine's last release, about 130 MB, and checks its SHA-256. It lacks only Office previews.

This repository holds the launcher and the plugins. The engine is the `privacy` branch of [dsh-bun](https://github.com/whit3rabbit/dsh-bun), a Bun port of [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness). [Architecture](docs/architecture.md) explains how they fit together.

## License

[MIT](LICENSE), except [code-review](packages/code-review/README.md#origin), which is Apache-2.0. The engine and its dependencies have [their own notices](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md). This is an unofficial community project, not affiliated with DeepSeek.
