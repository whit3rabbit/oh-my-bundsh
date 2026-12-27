# AGENTS.md

Oh My BunDSH is a launcher plus default plugins on top of `whit3rabbit/dsh-bun` (branch `privacy`), which is a Git submodule. This repository holds no harness code of its own, except the copies in `packages/ghostty/src/engine`, `packages/lsp/src/engine` and `packages/marketplace/src/engine`, which scripts write.

Read [docs/architecture.md](docs/architecture.md) before you add a package, or change what the launcher, bundle or profile is responsible for. Update it in the same commit when one of those changes.

## Where a change goes

- **Adds something the harness can do** (tool, command, service): a plugin here, in `packages/<name>`.
- **Changes how the harness works** (agent loop, tool selection, context, streaming, boot, Web UI, desktop): `dsh-bun`. Land it there, then run `engine:update` here. Do not edit `upstream/` or keep patches for it: when a plugin needs something the engine lacks, add an extension point to `dsh-bun`.

## Map

| Path | npm name | Role |
| --- | --- | --- |
| `upstream/dsh-bun` | | The engine: shallow submodule, read-only here. It has its own `AGENTS.md` |
| `scripts/engine.ts` | | Builds the submodule into `dist/engine` and updates it |
| `packages/launcher` | `bundsh` | The command. `profile.ts` also gives each profile two defaults once: the engine's browser on, its Computer Use off. `upstream.json` pins the engine release for npm and for `bundsh setup`. `bin/bundsh.cjs` is what npm runs, under Node. `uninstall.ts` may delete only what it can show to be ours. `desktop.ts` opens dsh-bun's window around the launcher, and makes its icon. The file it writes for the window may hold only the variables it names, never a key |
| `packages/bundle` | `@bundsh/bundle` | `cordis.patch.yml` lists the plugins that are on by default. No code |
| `packages/auto` | `@bundsh/auto` | `/auto`: a local model scores every tool call in the open Web UI (WebGPU). Off by default. It may only ask, never approve: the model cannot see what a script does, and text in a file can pose as the user. The page reports a number and never decides. `/auto setup` is its only download |
| `packages/banner` | `@bundsh/banner` | Smallest working plugin. Copy it to start a new one |
| `packages/code-review` | `@bundsh/code-review` | `/review`, derived from a third-party plugin (Apache-2.0). Its reviewer must stay unable to write |
| `packages/compact` | `@bundsh/compact` | `/compact [instructions]` and `/autocompact`: structured 9-section summarization, reactive tail retention, circuit breaker/thrashing guard rails, and `PreCompact`/`PostCompact` events |
| `packages/debug` | `@bundsh/debug` | `debug`: runs programs in a debugger, derived from a third-party plugin. It must never do more than the shell tool may |
| `packages/dispatch` | `@bundsh/dispatch` | `dispatch_task`, `dispatch_code_task` (both support `fork: true`), `read_transcript`, `interrupt_agent`, `talk_to_session`, `list_sessions`, `talk-to-session` skill, and `/team`, `/agents`, `/talk`, `/fork`. A read-only task must keep its limits whatever its sandbox mode becomes. A model may read only its subagent tree, sessions the user `@`-mentioned and sessions started in the same directory, and may never make a session with wider permissions act without the user's approval |
| `packages/gallery` | `@bundsh/gallery` | The "Oh My BunDSH" group on the Plugins page: a switch, an explanation and a picture for each plugin. The engine reads the texts and icons from each package and does the switching. Its pictures must come from the packages, never from an address |
| `packages/ghostty` | `@bundsh/ghostty` | Draws the sidebar's shell tabs with Ghostty, in the browser. `lib` and `src/engine` are written by `scripts/build-ghostty.ts`; never edit them. If it cannot start, the engine's own terminal must take over |
| `packages/herdr` | `@bundsh/herdr` | Reports idle, working or blocked to the Herdr terminal program (local socket) and desktop app (OSC 7501), and turns text typed into that terminal into a session's messages. Derived from a third-party plugin |
| `packages/lsp` | `@bundsh/lsp` | `lsp`, `lsp_diagnostics` and `lsp_rename`: code navigation, errors and renames. `src/engine` is copied from the submodule by `scripts/copy-lsp.ts`; never edit it |
| `packages/marketplace` | `@bundsh/marketplace` | `/marketplace` and `/skills`: Claude Code plugins and skills from Git. The model must never get a tool for it, and no program of a plugin may run before the user allowed that exact version. `src/engine` is copied by `scripts/copy-hooks.ts`; never edit it |
| `packages/model-switch` | `@bundsh/model-switch` | Settings page (**Model switch**), plan-review model picker, and subagent header badge for main, subagent, planning (`/plan`), plan execution, and auxiliary model selection. Derived from `dsh-model-switch` (MIT). Browser bundle in `lib` is built by `scripts/build-model-switch.ts` |
| `packages/providers` | `@bundsh/providers` | Searchable, local-first provider catalog (**Settings → Providers**, registered via `settings.section` + `settings.section.icon`) with 344 verified providers (19 local servers first), 73 vendored offline SVG icons, custom headers (`llm-pi-ai/request-headers`), and Models page offers, built from oh-my-pi and OmniRoute `release/v3.8.57`. Serves authenticated local routes (`/api/bundsh-providers/catalog`, `/api/bundsh-providers/icons/<slug>.svg`). It must contact nothing at startup, and label every provider the engine hides. A hosted provider may be `keyless` only if it answers without a key and its label warns that prompts may be logged. Browser build in `lib` is written by `scripts/build-providers.ts`; never edit it. Generated OmniRoute data in `src/omniroute.generated.ts` and `assets/icons/` is written by `scripts/sync-omniroute-providers.ts`. After an edit, run `bun scripts/check-providers.ts`, which contacts them all |
| `packages/read-guard` | `@bundsh/read-guard` | Turns on the engine's read-before-edit policy. A tool that reads and writes files itself must emit `fs/observed` with the version it read, then ask `fs/edit-intent`, or it is refused on unread files |
| `packages/schema-compat` | `@bundsh/schema-compat` | Adapts the sent copy of tool schemas to each endpoint. A rewrite may accept more than the original, never less, and must not edit its input |
| `packages/session-search` | `@bundsh/session-search` | Turns on the engine's session search. `search.ts` makes a search wait for the engine's index, which answers from a part of it otherwise |
| `packages/sidebar` | `@bundsh/sidebar` | Files, editor, Git, tasks and terminals beside the chat, derived from a third-party plugin. Every Git command must go through `guardedGit()`, so that nothing a repository names can run. `lib` is written by `scripts/build-sidebar.ts`; never edit it |
| `packages/skills-manager` | `@bundsh/skills-manager` | Web UI (sidebar + Settings) to browse, toggle, create, import, and trash local, project, external-agent, and marketplace skills. Integrates with `@bundsh/marketplace` through an optional Cordis service (`bundshMarketplace`). Browser build in `lib` is written by `scripts/build-skills-manager.ts`; never edit it |
| `packages/stats` | `@bundsh/stats` | Turns on the engine's Statistics tab. It makes a loader entry, because the engine serves the browser half of a package only for one |
| `packages/thinking` | `@bundsh/thinking` | `/effort`, an inline composer effort control (`conversation.input.right`), and a shortcut to cycle thinking effort, without shadowing `ModelSelect`. `lib` is written by `scripts/build-thinking.ts`; never edit it |
| `packages/tool-ast` | `@bundsh/tool-ast` | `ast_grep` and `ast_edit`, derived from a third-party plugin |
| `packages/worktree` | `@bundsh/worktree` | Turns on the engine's worktree tools, off by default. Keep `retainOnArchive`: the engine's cleanup runs the repository's Git filters outside the sandbox |
| `CHANGELOG.md` | | What changed for users in each version. Add a line under "Unreleased" with every change that they notice |
| `scripts/pack-npm.ts` | | Makes the npm packages in `dist/npm`. Name a platform to pack only that engine |
| `scripts/pack-cask.ts` | | Makes the Mac app for Homebrew from the npm packages. `packaging/homebrew/bundsh.rb` is the cask, and `homebrew.yml` publishes both |
| `assets/desktop` | | The icons of the desktop window. Replace `icon.ico` (Windows) and `icon.png` (Linux) to change them. `icon.icns` (macOS) is made by `scripts/build-icons.ts` from `artwork`, in the one shape that macOS 26 does not put on a gray plate. Nothing here builds with Tauri |
| `scripts/check-install.mjs` | | Installs them as a user would, without Bun, and uses them |
| `tests/smoke.test.ts` | | Runs the launcher against the real engine |
| `tests/plugins.test.ts` | | The rules every plugin must meet. Covers a new package without a change |
| `tests/<name>.test.ts` | | What one plugin does. Every plugin must have one |
| `tests/helpers.ts` | | `launch()` starts the Web UI. `runAgents()` runs an agent in it with a scripted model; use it to test any tool, slash command or child agent |

## Commands

```sh
bun install
bun run engine:build    # compile the submodule into dist/engine, about 4 GB with its dependencies
bun run bundsh          # start with that engine
bun run typecheck
bun test                # some minutes, needs the built engine. Run files in parallel parts to save time
```

`.github/workflows/test.yml` runs the last two on Linux for every pull request. On Linux, set `TMPDIR` to a folder outside `/tmp`, which the sandbox hides, and have Chrome or Chromium installed.

Set `BUNDSH_DSH_BIN` to run or test with another engine, such as a build from your own `dsh-bun` checkout. `bundsh desktop` in a clone needs `BUNDSH_DESKTOP_BIN`: the path of `dsh-desktop`, on a Mac inside the app that `scripts/pack-npm.ts` lays out if you want to use `--install`.

## Gotchas

- **A new worktree has an empty submodule.** Run `git submodule update --init --depth 1` and `bun run engine:build` in it first. Without them the type check reports missing modules in `packages/ghostty`, and the tests that compare copied files with the submodule fail.
- **Do not run the tests from a checkout under `/tmp`.** The engine's sandbox lets every program write there, so tests in `lsp`, `debug` and `marketplace` that expect a refused write fail. Nothing is wrong with the sandbox then.
- **Two branches that merge cleanly can still break each other.** When several pull requests are open, merge them in a scratch checkout and run the tests there. New rules in `tests/plugins.test.ts` apply to packages that another branch adds or changes.
- **A pattern that runs on a tool call must take linear time.** A call can hold a whole file, and matching blocks the engine for every session. Two "anything, then" parts in one regular expression took 18 seconds on a line of 20 KB. Look for the parts one after another instead, and test with a line of 200 KB.
- **`keyless` and `apiKeyEnv` exclude each other** in a provider's profile, from [dsh-bun#89](https://github.com/whit3rabbit/dsh-bun/pull/89) on. Code that saves a profile must write both fields, as `signInEdits()` in the engine's `ui-settings-endpoints` does. A placeholder key such as `none` is sent as it is, and hosted services refuse it.
- **A call from the page to the engine needs every argument.** `ctx.remote.settings.mutate(ns, ops)` throws at run time: pass the revision, or `undefined` for none. Client types written by hand can hide this, and so did the providers page's.
- **`bun test` opens only the Providers and Skills pages**, in jsdom (`tests/providers-page.test.ts` and `tests/skills-page.test.ts`, models for others). After a change to code for the browser, use the page in the real app with an empty `BUNDSH_HOME`: save, change and remove something, and read what was written to the profile.
- **A script must not contain a path of your computer.** This repository is public. Take the path as an argument.

## Rules

- **Dependencies point one way:** launcher to bundle to plugins. Plugins never import each other; they share engine services through `inject`.
- **Privacy:** no telemetry, and no network request until the user invokes a feature that needs one. Never download plugins, models or language servers at startup. The one thing that may go online at startup is an MCP server that the user allowed.
- **Our bundle loads after the engine's privacy layer, so it can undo it.** Only insert rows, with ids that start with `bundsh-`. Never target an id the engine owns. The only exceptions are the two defaults in `profile.ts`, which are written to the user's own settings. If a feature needs that, raise it with the user.
- **The working directory is untrusted.** Keep the flags on the first line of `cli.ts`, the `package.json` that `writeAnchor()` puts beside the engine, and `rg` beside the engine. The flags stop Bun from loading a repository's `.env` and `bunfig.toml`. The other two are a second line of defense: engines before `r3` loaded bundles and `rg` from the working directory.
- **`bin/bundsh.cjs` runs under Node, without Bun.** It must stay plain CommonJS. `cli.ts` removes `BUN_BE_BUN` before it starts anything, or the engine would start as Bun.
- **Nothing that npm installs may need an install script.** Every dependency of a plugin is bundled or is a build for one platform (`scripts/pack-npm.ts`).
- **`bundsh setup` is the only launcher command that downloads**, and it must check the hash before it unpacks anything.
- **A plugin's main export is a root `index.js`** that re-exports `src/`. Otherwise the engine writes that file into the package at startup, which edits this checkout and fails in a read-only install.
- **Plugins must not bundle `@deepseek-ai/*`.** Make them optional peers. The engine supplies the running copy, and a second copy breaks service identity.
- **An executable a plugin needs** comes from a pinned dependency without install scripts, which Bun blocks. Never run one from `PATH` or from the repository, and never let it read the repository's configuration if that can load code. Four exceptions take programs that the user installed from `PATH`, without the entries a repository can fill. The first two confine them with `ctx.sandbox`. A language server (`packages/lsp`) also needs a test that shows it runs nothing a hostile repository plants. A debugger (`packages/debug`) runs the repository's code by design, so it starts only when the agent asks, with the session's own sandbox policy (`ctx.sandboxPolicy`), which is none under full access. The marketplace (`packages/marketplace`) runs `git` in a folder of its own, without a checkout, and starts the MCP servers that the user allowed, without a sandbox. The sidebar (`packages/sidebar`) runs `git` in the repository, in the sandbox and with every program that the repository's configuration names switched off or refused; it runs `rg`, `fd`, `zip`, `tar` and the system's opener without a sandbox.
- **A plugin cannot import an npm package by name**, only `@deepseek-ai/*` packages that are in the engine. The compiled engine does not read the `package.json` of an import, so it finds only packages with a root `index.js`.
- Packages ship TypeScript source. There is no build step, and never minify: the engine reads parameter names from function source. The one exception is code for the browser, which cannot load TypeScript: `packages/ghostty`, `packages/model-switch`, `packages/providers`, `packages/sidebar`, `packages/skills-manager` and `packages/thinking` commit their builds in `lib`. Run the package's `bun scripts/build-<name>.ts` after a change there.

## Add a plugin

1. Copy `packages/banner`, rename it, and keep `engines.dsh`, the optional peer, and the `./package.json` export (the launcher resolves it).
2. Add it to `dependencies` in `packages/bundle/package.json` and insert a row in `cordis.patch.yml`. Both are needed: the launcher links direct dependencies into the profile, which is the only place the compiled engine looks.
3. Write its page: a title of at most 20 characters and a plain explanation in `locale/en.json`, `icon.svg`, and a 640x360 `preview.svg`. Name them in `package.json` as banner does. An SVG may not load anything. `description` in `package.json` is what `bundsh plugin list` shows.
4. Check what it contacts and when.
5. Add `tests/<name>.test.ts`, which must use the plugin in the real engine. `bun test` fails without it, and also checks steps 1 to 3.

A plugin that most people will not want ships switched off: put `disabled: true` on its row. `bundsh plugin enable <name>` turns it on.

For third-party code, check the license first. Keep its license file and copyright notice in the package, and record the source URL and commit in its README.

## Update the engine

1. `bun run engine:update` moves the submodule to the newest `privacy` commit. Plain `git submodule update --remote` fails in a shallow clone. Then run `bun scripts/copy-lsp.ts` and `bun scripts/copy-hooks.ts`.
2. If the DSH version changed, update `engines.dsh` and the `@deepseek-ai/*` versions in each plugin. The engine skips a bundle whose range does not match and only prints a warning.
3. `bun run engine:build && bun scripts/build-ghostty.ts && bun scripts/build-model-switch.ts && bun scripts/build-providers.ts && bun scripts/build-sidebar.ts && bun scripts/build-skills-manager.ts && bun scripts/build-thinking.ts && bun test`, then commit the new submodule pointer. If the test says that the engine's terminal changed, carry the change over to `packages/ghostty/src/client` and update the hash in the test.

The release that `bundsh setup` downloads is separate. Releases before `r8` read the working directory's `.env`, and those before `r3` can run code from there, so never go back to one. `bun run engine:pin` writes the newest release whose tag ends in `-privacy` (others enable DeepSeek services) to `upstream.json`, with its hashes. It skips a release that lacks an archive or a desktop window for a platform. A release is public while its jobs still upload and replace files, so wait until its run in `dsh-bun` has ended. The submodule should be at the commit of that tag, or the tests run with another engine than users get.

Then test it: run `./packages/launcher/src/cli.ts setup` with `BUNDSH_HOME` set to an empty directory, and run `bun test` with `BUNDSH_DSH_BIN` set to the path it prints.

## Release

What users get, and why it is packed this way, is in [docs/architecture.md](docs/architecture.md#the-npm-packages). In short:

| Package | Version | Uploaded |
| --- | --- | --- |
| `bundsh`: launcher, bundle, every plugin and pyright | `packages/launcher/package.json` | Each release |
| `@bundsh/engine-<platform>`, five of them | The engine's tag without `v` and `-privacy` | Only with a new engine |
| `@bundsh/desktop-<platform>`, four of them | The same as `bundsh` | Each release |

The versions in the plugins' own `package.json` do not count: `scripts/pack-npm.ts` gives them the launcher's. The plugins are inside `bundsh` and are not on npm by themselves. The engines and windows are optional dependencies, so npm picks one of each by system, and says nothing when it gets none.

**Before the tag**

1. Raise `version` in `packages/launcher/package.json`, and the same line in `bun.lock`.
2. In `CHANGELOG.md`, move what is under "Unreleased" to the new version with its date. Write what a user notices.
3. After a change to the launcher, the bundle or a plugin's `package.json`: `bun scripts/pack-npm.ts <your platform> && node scripts/check-install.mjs`.
4. Merge when the checks of the pull request pass. They pack and install on all five systems too, if it changes one of the paths in `release.yml`. A version change does.

**The tag publishes.** Push `v<version>` on the merge commit. No one is asked again, and npm never lets a version be replaced. `release.yml` then runs:

| Job | What it does |
| --- | --- |
| `test` | The type check and all tests, on Linux |
| `pack` | Fails unless the tag matches the version and the pinned engine is the newest finished `-privacy` release. Makes the packages |
| `install` | Installs, uses and removes them on five systems |
| `publish` | Uploads what npm does not have, the engines first. It has no token: npm trusts the job itself |
| `verify` | Runs `npx bundsh@<version> help` from npm on three systems |

**After it**

1. Install it from npm in an empty folder with an empty `BUNDSH_HOME`, and open the page. `verify` does not do that.
2. Publish the notes: `gh release create v<version> --verify-tag --title "bundsh <version>" --notes-file <file>`. The pipeline does not. This starts `homebrew.yml`, so do it only when `verify` has passed.
3. When `homebrew.yml` has ended, install the cask on a Mac where `spctl --status` says that assessments are enabled, follow the README's `xattr` step, and open the app.

`homebrew.yml` makes the Mac app from what npm serves, adds it to the GitHub release, and commits the cask to `whit3rabbit/homebrew-tap`. It needs the secret `HOMEBREW_TAP_TOKEN`: a token that may write to the tap, and to nothing else. Never use it in `release.yml`. To run it again: `gh workflow run homebrew.yml -f version=<version>`. It keeps files that the release has already.

**When it fails**

- **Start the failed jobs again** with `gh run rerun <id> --failed`, once the whole run has ended. `publish` skips what is on npm already. The files that `pack` made are kept for 3 days.
- **Before anything is on npm,** the tag may move to a fixed commit. After that, release a new version.
- **`publish` gets a 404 on upload:** npm does not accept the job. Each of the ten packages needs a trusted publisher on npmjs.com with the repository `whit3rabbit/oh-my-bundsh`, the workflow `release.yml`, the environment `npm`, and permission to publish. npm does not check what you enter there.
- **`verify` fails after `publish` passed:** the version is out. npm took 11 minutes to serve all of 0.0.1. Check that each engine's file can be downloaded, then start `verify` again.
- **A Mac job is cancelled after 15 minutes without a step:** GitHub had no runner free. Start it again.

npm accepts a release only from `release.yml` in the environment `npm`, so do not rename either. A new engine platform or desktop window needs its package on npm, with a trusted publisher, before the first release that has it. npm drops a trusted publisher that is not used within 2 days.
