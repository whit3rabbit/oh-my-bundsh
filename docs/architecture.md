# Architecture

Oh My BunDSH adds a command and a set of default plugins to an engine it does not own. The engine, [dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy), runs the agent, the tools and the Web UI. This repository decides which engine starts, where its state lives, and which extra plugins it loads.

## Layers

| Layer | Path | Owns | Does not own |
| --- | --- | --- | --- |
| Launcher | `packages/launcher` | The `bundsh` command, installing the engine, the state directory, the profile, turning plugins on and off | Agent features |
| Bundle | `packages/bundle` | The list of plugins that are on by default, and their settings | Code |
| Plugins | every other `packages/<name>` | One feature each | How they are installed or turned on |
| Engine | `upstream/dsh-bun` | Everything else | Anything specific to bundsh |

Dependencies point one way: launcher to bundle to plugins. A plugin never imports the launcher, the bundle or another plugin. Plugins that must work together do it through engine services (`inject`), so each can be turned off alone.

`scripts/` and `tests/` serve this repository and are never published.

## What happens at start

1. `cli.ts` starts under Bun with `.env` and `bunfig.toml` loading turned off.
2. `findEngine()` picks the executable: `BUNDSH_DSH_BIN` if set, otherwise the pinned release in the state directory. If neither exists it says to run `bundsh setup`. It never downloads by itself.
3. `prepareProfile()` writes the `bundsh` profile if there is none, then links the bundle and its direct dependencies into the profile.
4. The engine starts as a child process with `DSH_HOME` set to the state directory and `--profile bundsh`.
5. The engine applies its configuration layers and loads the plugins they name.

The launcher and the engine share no memory and no modules. Their whole interface is the command line, `DSH_HOME` and the profile directory.

## Configuration layers

The engine builds one list of plugin rows. A later layer can change what an earlier one set:

1. `@deepseek-ai/dsh-base`, ending with its privacy patch
2. `@deepseek-ai/dsh-web-app`, ending with its privacy patch
3. `@bundsh/bundle`
4. The user's profile patch, `profiles/bundsh/cordis.patch.yml`
5. The user's patch for all profiles, `cordis.patch.yml` in the state directory
6. `--patch` files on the command line

Layer 3 comes after both privacy patches, so a careless row could turn a disabled service back on. That is why the bundle may only insert rows whose ids start with `bundsh-`. Users come after us and can change or disable anything.

One plugin does show something the privacy layer hides: `providers` lists the 17 China-based providers again, each with a label. It does this through the engine's `ctx.piAiProviders.offer()`, not by changing the engine's `excludedCatalogProviders`. An offer is only a suggestion on the Models page. Nothing is contacted until the user picks a provider and enters a key for it.

`bundsh plugin enable` and `disable` write one entry to layer 4, holding only `id` and `disabled`, and remove it when the bundle's default already gives that state. They then read the result back from the engine. The Plugins page of the Web UI writes the same entry to the same file, but into an empty file as one list on a line. The launcher splits such a list into lines before it edits it, so either side can undo the other. If another entry of the user's decides, they restore the file and say so. A running `bundsh` applies the change at once, except with releases up to `r3`, whose live reload does not work under Bun. The launcher cannot tell which one is running, so it always advises a restart.

Run `bun run bundsh --dump-config` to see the result, with the source of each part.

## The engine comes from two places

| | Built | Released |
| --- | --- | --- |
| Chosen by | The submodule commit | `packages/launcher/upstream.json` |
| Made by | `bun run engine:build` | `bundsh setup` |
| Lives in | `dist/engine` | `engine/<tag>` in the state directory |
| Used by | `bun run bundsh`, `bun test` | `bundsh` |
| Native modules | Yes | No, so no terminals, image attachments or Office previews |

The two pins move separately, because a commit exists before its release does. Plugins must work with both.

## State directory

`~/.bundsh`, or `BUNDSH_HOME`. It is never `~/.dsh`, so a separate DSH install keeps its own sessions and keys.

```text
engine/<tag>/       dsh-bun, rg, and a package.json that marks the installation
profiles/bundsh/    package.json (which bundles load), cordis.patch.yml (the user's changes), node_modules (links and the user's own plugins)
auto/               the local model, whether auto mode is on, and a log of scores without commands, written by the auto plugin
code-review/        the last report of each session, written by the code-review plugin
compact.json        /autocompact settings (enabled, window, pct, mode), written by the compact plugin
lsp/<server>/       the only place, besides the temporary directory, that a language server may write to
marketplace/        installed Claude Code plugins, their catalogs, data and state.json, written by the marketplace plugin
skills/             the user's skills. The marketplace plugin adds some, and changes only those it recorded
everything else     written by the engine: settings, sessions, credentials
```

The launcher writes the profile's `package.json` once and then leaves it alone. It refreshes its own links at every start, and never replaces a real directory the user installed under the same name.

## Trust boundaries

- **The directory bundsh starts in** may be a hostile repository. Nothing in it may run at launch.
- **Release downloads** are trusted only after their SHA-256 matches the hash in `upstream.json`.
- **Language servers** read the repository and may run code from it, so the `lsp` plugin starts each one in the engine's sandbox, with settings that turn such code off. The sandbox limits writing, not reading or the network. A server only proposes the edits of a rename; the plugin checks them and writes through the engine, under the session's permissions.
- **Debuggers** run the repository's code by design, so the `debug` plugin gives them the session's own sandbox policy, the same as the shell tool. It ends the program when that policy changes, and cannot attach to a process it did not start.
- **Claude Code plugins** from a marketplace are files from strangers. Downloading runs nothing. Their MCP servers and hooks run only after the user has seen each command and allowed that exact version; a changed file asks again. Hooks get the session's own sandbox policy. MCP servers get none, as those that a user adds in the settings. Their skills are text for the model, so what they ask for goes through the usual tools and approvals.
- **The page that runs the auto mode model** reports one number for each call. The engine decides what it means, takes it only from the signed-in owner, for one call and within 3 seconds, and falls back to asking. Calls and history are untrusted text that may try to fool the model, so the sandbox stays on, and a call that names the state directory is never approved. The model files include scripts that run in the Web UI, so their hashes are checked each time they are served.
- **Plugins run inside the engine with the user's full permissions.** There is no sandbox between them and the engine, so adding a default plugin means trusting its author.

## Decisions

| Decision | Reason | Cost |
| --- | --- | --- |
| Engine as a submodule, not a copy | Upstream changes arrive by moving a pointer | Core changes land in another repository first |
| Plugins in a bundle, not engine edits | Works with an unmodified engine | The dsh-bun desktop app does not load them |
| Everything on by default, no questions in setup | One command gives a working agent, as in oh-my-pi | People must find `bundsh plugin list` to choose |
| The engine's language server packages are copied into a plugin | The engine leaves them out of its executable and cannot import them by name | A script must run after each engine update; a test checks it |
| Debuggers are found on `PATH`, not included | There is one for each language, and most belong to a toolchain the user has | The `debug` tool is missing until one is installed |
| Providers are a list in a plugin; the page and the protocols are the engine's | A new provider is one line here and needs no engine release | The list goes stale, and only a manual check notices |
| Tool schemas are adapted by a plugin, through an engine event that only sees the sent copy | Rules change with each provider and need no engine release. Validation and session logs keep the original | Which rules an endpoint gets is a guess from its model name, protocol and address |
| Marketplaces are a plugin with slash commands, and no tool | The engine's own plugin index holds DSH packages, not Claude Code's format. Without a tool, a prompt injection cannot install code | The agent cannot install a skill when asked to; the user types the command |
| The engine's hook protocol is copied, and its bridge rewritten | The executable has neither, and the bridge does not know Claude Code's tool names | A script must run after each engine update; a test checks it |
| `@bundsh/compact` shadows `/compact` per agent and clamps below stock `compaction-basic` | Presets mount stock `compaction-basic`, and our bundle may not override engine-owned rows | Higher thresholds and `off`/`auto` suppression wait for a `compaction/before-auto` hook in `dsh-bun` |
| The auto mode model runs in the open Web UI | Bun has no WebGPU, and its CPU runtime took 2.8 seconds for a call. Without a page, an approval waits for a person anyway | No protection while no page is open, except for patterns of destructive commands |
| Auto mode is off by default | It is the only plugin that approves for the user, and needs a GPU and a download | People have to find it |
| Auto mode asks only when the model and a pattern agree | The model alone interrupted 49 of 88 harmless calls in a real session | Other risks run, such as `curl ... \| sh` inside the sandbox, although the model sees them |
| The Plugins page shows our plugins through a plugin (`gallery`) | The engine lists only bundles that it ships or that the user installed. Posing as installed would add an Uninstall button that cannot work | The group is missing when the gallery is off, or in an engine without `pluginSections`. `bundsh plugin` still works |
| Titles, explanations, icons and pictures live in each package | The engine reads them without starting the plugin, so one that is off is explained too, and nothing is downloaded | Every plugin needs artwork; a test checks it |
| Own profile and state directory | Cannot damage an existing DSH install | Settings are not shared with it |
| TypeScript source, no build step | Bun runs it directly, and the engine reads parameter names from the source | Needs Bun 1.5 or newer |
