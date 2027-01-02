# AGENTS.md

Oh My BunDSH is a launcher plus default plugins on top of `whit3rabbit/dsh-bun` (branch `privacy`), which is a Git submodule. This repository holds no harness code of its own, except the generated `src/engine` copies in `ghostty`, `lsp`, `marketplace` and `mcp`.

Read [docs/architecture.md](docs/architecture.md) before you add a package, or change what the launcher, bundle or profile is responsible for. Update it in the same commit when one of those changes.

## Where a change goes

- **Adds something the harness can do** (tool, command, service): a plugin here, in `packages/<name>`.
- **Changes how the harness works** (agent loop, tool selection, context, streaming, boot, Web UI, desktop): `dsh-bun`. Land it there, then [update the engine](docs/maintaining.md#update-the-engine) here. Never edit `upstream/` or keep patches for it. If a plugin needs something the engine lacks, add an extension point there.

## Map

| Path | Role |
| --- | --- |
| `upstream/dsh-bun` | The engine: shallow submodule, read-only here. It has its own `AGENTS.md` |
| `scripts/engine.ts` | Builds the submodule into `dist/engine`, updates it, and pins the release |
| `packages/launcher` | The `bundsh` command. `programs.ts` says after `plugin enable` which programs of a plugin are missing. It only looks for them, and never starts or installs one. `profile.ts` gives each profile two defaults once: the engine's browser on, its Computer Use off. `upstream.json` pins the engine release. npm runs `bin/bundsh.cjs`. `uninstall.ts` may delete only what it can show to be ours. `desktop.ts` opens dsh-bun's window around the launcher, and makes its icon. The file it writes for the window may hold only the variables it names, never a key |
| `packages/bundle` | `cordis.patch.yml` lists the plugins that are on by default. No code |
| `docs/THEMES.md`, `docs/PETS.md` | For users who make, share and import themes and pets. Tests compare them with the code |
| `docs/ACCESSIBILITY.md` | For users: keys, screen readers, zoom, and what does not work yet. Update it with every change to one of these |
| `docs/MEMORY.md` | Why the `memory` plugin is built as it is, with the studies. Check a figure against its source before you add or change one, and update the page when a choice in it changes |
| `docs/SPEECH.md` | Why `speech` works as it does, with measurements. `scripts/bench-speech.ts` repeats them. Update both after a new tinyasr |
| `docs/REMOTE.md` | Using bundsh from another device: what works, what the engine refuses, and how another project solves it. Only the first half is built. Anything more changes who gets in, so ask the user first |
| `docs/maintaining.md` | Updating the engine, pinning its release, publishing to npm, Homebrew and Docker Hub |
| `README.zh.md`, `docker/README.zh.md` | The Chinese versions. Change both languages in the same commit. `tests/translations.test.ts` compares their structure, commands and links, not the meaning. Use the terms in `upstream/dsh-bun/docs/i18n/terminology.md` |
| `CHANGELOG.md` | What changed for users in each version. Add a line under "Unreleased" with every change that they notice |
| `sync-catalog.yml`, `scripts/catalog-changes.ts` | The weekly pull request with providers, models and prices. It runs OmniRoute's code in a sandbox. The job that can write must only read what comes out, never import or run it |
| `scripts/pack-npm.ts`, `scripts/check-install.mjs` | Make the npm packages in `dist/npm`, and install and use them as a user would, without Bun |
| `scripts/pack-cask.ts` | Makes the Mac app for Homebrew from the npm packages. `packaging/homebrew/bundsh.rb` is the cask, and `homebrew.yml` publishes both |
| `docker` | The images for Docker Hub: bundsh from npm, on top of dsh-bun's own images. `docker.yml` tests and publishes them. The agent's sandbox must work with Docker's default settings, except on folders shared from a Mac |
| `art` | The sources of the bundled pets: specs, approved pictures, prompts and packed sheets. Nothing ships from here, and no script or test reads it, except its own `build_pet_sheets.py`. [How to make a pet](docs/PETS.md#generating-pets-with-an-llm) |
| `assets/desktop` | The icons of the desktop window. Replace `icon.ico` (Windows) and `icon.png` (Linux) to change them. `scripts/build-icons.ts` makes `icon.icns` (macOS) from `artwork`, in the one shape that macOS 26 does not put on a gray plate. Nothing here builds with Tauri |

Every other package is a plugin, `@bundsh/<name>`. Its README says how it works.

| Plugin | What it does, and what must stay true |
| --- | --- |
| `auto` | `/auto`: a model scores tool calls: a local one, or a hosted one that the user chose. Off by default. It may only ask, never approve. `/auto setup` is its only download. It may send calls only to the approver chosen in the settings, never to another one after a failure |
| `banner` | Smallest working plugin. Copy it to start a new one |
| `code-review` | `/review`. Its reviewer must stay unable to write. It reaches `git` (Forge) only through the optional service `bundshForge` |
| `commands` | Slash commands that are too small for a plugin of their own. Put a new one here, unless it has settings, a tool or a service. `/init`: a message that has the agent write or improve `AGENTS.md`, never `CLAUDE.md` unless the user asks. The message counts as the user's own, because `router` and `auto` look for one. It must stay short: the chat shows it. `/undo`, `/redo` and a button below an answer: put the files of a turn back. Only the user may start it, after seeing the list. It may write a file only while it holds exactly what the turn left there, and never through a link or outside the session's folder. The model must hear of it, and must not count as having read the new content. `keep-focus.ts` holds the keyboard in place on the pages of all our plugins, when a control is disabled or removed. It must leave all other pages alone, and never land on the answer of a question that replaced the button |
| `compact` | `/compact` and `/autocompact` |
| `context` | Two gauges beside the model picker. The popup of one says what fills the context. Its routes send counts and names, never the text of a message. It reaches `compact` only through an optional service. The other shows tokens per second. An estimate must always show `~`. It must not subscribe to `useTrajectory`, which would keep that view up to date in every session |
| `debug` | Runs programs in a debugger. It must never do more than the shell tool may |
| `dispatch` | Child agents and messages between sessions: `dispatch_task`, `/team`, `/talk`, `/fork` and more. A read-only task must keep its limits, and a model may never make a session with wider permissions act without the user's approval. See [Trust boundaries](docs/architecture.md#trust-boundaries) |
| `git` | **Settings > Git** with five tabs, the agent's worktree tools, and pull and merge requests of GitHub, GitLab and Gitea. On by default, but its part `forge` starts off, and then nothing of it runs or goes online. Both switches work without a restart. If one part cannot start, the settings page must still open. **Settings:** it may write only what the page showed, and only the settings in `KEYS`, because others name programs that Git starts. It changes only its own lines: a rule, a helper or a host that the user wrote stays. A token goes only through standard input to `gh`, `glab`, `gt` or Git's credential store, or into the engine's credential store, and never into a log, an answer or another file. It goes only to the host it belongs to. For one in the environment, `envHostOf()` says which, and without a clear answer it is not used. The user must allow it first: with **Allow env token**, or with a click on **Import for**, which names the host and allows only that import. It never reads a private key. The model must never get a tool for any of this. **Worktrees:** on by default. `enter_worktree` and `exit_worktree` wait for the service of `project-picker`, and must never start a second one. **Forge:** it must never load the engine's `forge-bundle`, whose worktree service clashes with that one. **Fix** may only write into the message box. The agent may read requests, but open one or comment only after the user approved the whole text, each time. It must never get a tool to merge, approve or close, and what it reads stays marked as untrusted. The provider for Gitea may change something only on a click, once, and never again after an unclear answer. A merge, a review and a rerun name the commit that the user saw, and none may ask the server to ignore its rules. **Bot:** for `inbox`, `bot.ts` keeps the token of a separate account in the engine's credential store. It must check before each write that it is that account, not one of the user's (that of the program and that of a saved token) and none that manages the repository, refuse when the host does not say, and must never get a way to merge, approve, close, delete, force, write to a branch that exists, or send what `bot-rules.ts` refuses. Commands for other bots, such as `@dependabot merge`, cannot all be recognized, so the page must warn about them. This token never leaves `bot.ts`, except to its own host |
| `gallery` | The "Oh My BunDSH" group on the Plugins page. Its pictures must come from the packages, never from an address |
| `genui` | The skill `ui-cards` and the view of ` ```ui ` blocks: charts, tables and calculators in the chat. Off by default. A card is untrusted: nothing may happen without a click, and a click may only change the card, add to the message box or open a website. genui must stay in its worker, which is stopped after a second. Keep `skill.md` short: the model pays for it |
| `ghostty` | Draws the sidebar's shell tabs with Ghostty. If it cannot start, the engine's own terminal must take over |
| `herdr` | Reports idle, working or blocked to Herdr, and turns text typed there into a session's messages |
| `inbox` | **Inbox**: comments, issues and requests that name an account the user chose, from repositories the user added. Off by default. It may read from the hosts only while its page is visible, through the optional service `bundshForgeEvents` of `git`, and write only through `bundshForgeBot`, as a separate account, on a click of the user after the page showed exactly what is sent. It never starts a program. Its files may hold no title or text. The model must never get a tool for it, and only a click of the user may start work, with exactly the text that was shown. A run works in its own worktree: `confine.ts` must keep it there, without programs, network or wider permissions, also when its session is opened again. One run at a time, within the limits, and a stop is final. A click may also put an entry on a board, through the optional service `bundshKanbanCards` of `kanban`. In a card or run, words of others may stand only in the marked block, and nothing in them may be expanded by the engine, such as a reference or the name of a skill (`inert()` in `card.ts`) |
| `kanban` | A board for each workspace, `/kanban`, and one tool that exists only where the user made a board. Only a click of the user may start a card, with exactly the text that was shown, and only the user may finish, archive or delete one. `store.ts` enforces that, not the tool. It also disarms what the engine would expand in a message of the user, such as `dsh-session:` or `/skill`, in everything that others write, before it is stored. Comments are never sent to a session, and nothing starts by itself. A card from `inbox` keeps the person who wrote it as its author, so the page warns before it starts. Agents outside bundsh reach a board only over `/mcp/kanban`, which the engine's sign-in does not protect: it exists only while the user has a token for it, and `admit()` in `mcp.ts` checks computer, `Host` and token before it reads the body, and again after |
| `lsp` | `lsp`, `lsp_diagnostics` and `lsp_rename`: code navigation, errors and renames |
| `marketplace` | `/marketplace` and `/skills`: Claude Code plugins and skills from Git. The model must never get a tool for it, and no program of a plugin may run before the user allowed that exact version. `project.ts` does the same for the MCP servers and hooks of a project (`.mcp.json`, `.claude/settings.json`): an answer counts for one folder and exactly that list. They run only in that session, and never in one without a shell tool, such as a run of `inbox` |
| `mcp` | **MCP**, below Skills: MCP servers as rows of the profile. A local one runs outside the sandbox, so it may start only after the user saw the whole command, and never from the folder that bundsh was started in. The model must never get a tool for it, and no secret may reach the page or the profile's patch file. From other apps (`apps.ts`) it only reads, only files in the user's own folders, never those of a project, and only when the page asks. The page gets a mark in place of each value, and a save takes the values only from the entry that was shown |
| `memory` | Notes between sessions, for a project or for all: the tool `memory`, `/memory`, **Settings > Memory**, and a row below the answer that saved one. On by default. The agent saves without a question, so `store.ts` holds the rules, not the tool: a note for all projects, or a change to one of the user, needs a quote of what the user typed. Files only in the user's folder, never in the repository. Every save must show in the chat and be deletable there. The background pass may run only after a turn of this run of bundsh, never at startup, must never get the result of a tool, and can never delete or change a note of the user. A session that is not offered the tool gets no list and no pass, such as child agents, Chat mode and the runs of `inbox`. The list is sent once, not again after the session's own save |
| `model-switch` | Chooses the model for the main agent, subagents, planning and other work |
| `network` | An audit of what bundsh itself sends and receives, with DNS lookups and an optional log. It may only watch: never block, and never go online itself. Paths, headers and content leave `capture.ts` only masked, never enter the list or its log, and are saved only after the user turned that on too. It reads the system's connections only while its page is visible or its log is on. Other plugins get the requests of a session through its service `bundshNetwork` |
| `notify` | System notifications when a session finishes, fails or needs the user. Silent until the user switches it on. A lock screen can show them, so they may hold only the session's title and the reason, never text of a message or request. A click may open the session, never answer |
| `pet` | `/pet`: an animated pet that shows the state of all sessions. Off by default. It may answer an approval only on the user's click, once, and allow it only after the whole request was on the screen. It never answers questions or plans. It may contact Petdex only while the user has it connected, and only from `src/petdex.ts`. Pets from there, in the user's home folder and in ZIP files are untrusted files. An import must not go online, and replaces a pet only after the user said so. A new bundled pet needs a license from its author and a row in `THIRD-PARTY-NOTICES.md` |
| `project-picker` | The row above the message box of a new session: **No project**, and the engine's worktree service with its control. On by default, so it sees every repository that is opened: nothing that a repository configures may run. It must make the folder for **No project** only on a click. Keep `retainOnArchive`: the engine's cleanup deletes files that Git ignores, such as `.env`, and runs the repository's Git filters, though in the sandbox. The menu that switches the branch is in `sidebar`, behind its guard |
| `providers` | The provider catalog and its settings page. It has its own [AGENTS.md](packages/providers/AGENTS.md) |
| `read-guard` | Turns on the engine's read-before-edit policy |
| `router` | Smart routes: chooses a model for each message by how demanding it is, and another when one fails. It must not ask another model after a refusal, and its status must never hold the text of a message. It registers no provider until a route exists |
| `schema-compat` | Adapts the sent copy of tool schemas to each endpoint. A rewrite may accept more than the original, never less, and must not edit its input |
| `session-info` | **Session info**, a view beside Trajectory and a tab of the right sidebar: a session's runs with their model and tool calls, tokens, the prompt and tools in effect, and its stored events, read from its log, and its requests. It may only read a session: no tool for the model, and nothing of a session written to disk. It estimates the cost from a price list: an unknown price must never show as 0 or be taken from another host. It may go online only for that list, on a click or once the user turned on updates, and never at startup. `providers` gets the list through the service `bundshModelList`. It reaches `network` only through an optional service. Requests are matched to calls by time, so it must never present a match as certain when several calls ran. It also turns on the engine's Statistics tab, and must work without it |
| `session-search` | Turns on the engine's session search, and makes a search wait for its index |
| `sidebar` | Files, editor, Git, tasks and terminals beside the chat. Every Git command must go through `guardedGit()`, so that nothing a repository names can run. The exception is its hook files, after the user allowed exactly these: the model must never get a way to allow them, and the dialog must show everything that Git would start. What the user deletes in the tree goes to `trash.ts`, in the state directory and never in the repository. The page names an entry only by its id, a restore replaces nothing, and what cannot go there is deleted only after a second question. Its rows for the branch and the changes in the engine's Session panel keep the ids of the rows of `forge`, with a higher priority number, or both would show |
| `skills-manager` | Skills page: browse, toggle, create, import and trash, and add and remove as `npx skills` does. It must never run `npx`, and never delete a skill that is not in the lock file. It reaches `marketplace` only through an optional service |
| `speech` | The microphone beside Send, **Transcribe a file**, the tool `transcribe` and **Settings > Speech**, with tinyasr in WebAssembly. On by default. No speech service is ever contacted, and a recording never leaves the page: not to disk, and not to the engine. It starts only on a click, and the microphone is let go on stop, cancel, error and a change of session. A download starts only on a click that names host and size, and the tool can never start one: it says which language is missing. The tool reads only inside the workspace, after links, and needs an open page, because only a browser decodes media. `inbox` and `code-review` must not get it. The module may import nothing but its clock. The models never go into Git or the npm packages: each is a download |
| `ssl-inspection` | A local HTTPS proxy for other programs, with a page to see, pause and change their requests and the answers. Off by default. It listens only on 127.0.0.1, only after the user turned it on, and serves only programs with its password, which goes into a file only beside a saved key. It must check the server's certificate, never add its own to a trust store, and keep the key in memory unless the user saves it. Nothing leaves it unmasked, and no request or answer gets by while pausing it is on. `originals.ts` keeps requests with their keys, only in memory and only to send one again: once for each click of the user, and no route may return them. An error in it would stop bundsh, so whatever a program sent must be caught. The model must never get a tool for it, and `network` must still see its connections |
| `system-prompt` | **Settings > System prompt**: the start of the system prompt, which the user can change and reset. Without a saved text it must change nothing. It replaces only the engine's opener and the stock model line, never the persona of a mode or a child agent, and no text may make a message fail |
| `themes` | **Settings > Themes** and the format [`bundsh-theme/v1`](docs/THEMES.md). Never keep or send the text of a theme's value, only what `hex()`, `parseRadius()` or `written()` wrote. It must refuse main text that cannot be read, which could hide an approval. **Background**: a picture, animation or effect behind the page and the left sidebar. Pictures come only from files of the user, never from an address. A ZIP file is read in memory by `bundle.ts`: a path in a theme may only name a picture in that same file. Make the page's surfaces see-through, never the color tokens: approvals, menus and code must stay solid. Keep the limits of `background.ts` and the cap of `strongest()`, and leave no timer when it is hidden, idle or done |
| `thinking` | `/effort`, a control in the composer and a shortcut for the thinking effort |
| `tool-ast` | `ast_grep` and `ast_edit` |
| `vm` | `/vm`: a Linux VM (unkernel) for the local MCP servers of plugins and projects, offered by `marketplace` through the optional service `bundshVm`. Off by default. Only `/vm setup yes` may download it, and each file must match `pins.ts`. The service may exist only while the VM is ready, and a server that the user allowed only there must never start without it, nor its hooks. `vm-runner.ts` alone decides what a server reaches: folders at their own path, read-only except the plugin's data, public addresses, and only variables that it declares. Folders go through `folderFs()`, never `nodeFs()` alone: a link that the VM makes is a real link here, and would lead out. These come with a prefix, or one such as `BUN_OPTIONS` would change the runner. Git in the VM gets a token only from `git-token.sh`, which gives it only to the host it belongs to, and nothing without a clear answer. No SSH key or agent may ever enter. An install gets no keys and no folders, and must never ask npm for a name that the project has itself. Never ship `unkernel.wasm`, which is under the GPL. Call it an extra layer, never a guarantee |

| Test | Covers |
| --- | --- |
| `tests/smoke.test.ts` | The launcher, with the real engine |
| `tests/plugins.test.ts` | The rules every plugin must meet. Covers a new package without a change |
| `tests/<name>.test.ts` | What one plugin does. Every plugin must have one |
| `tests/agent-mode.test.ts` | That our tools work from programs, and keep their limits, in the engine's default mode |
| `tests/accessibility.test.ts` | Keyboard, motion and contrast: rules for every plugin's sources, and axe-core on our pages in Chrome. Its lists of what is still wrong may only get shorter |
| `tests/locales.test.ts` | That every text of every plugin is there in all languages, with the same placeholders, commands and links |
| `tests/translations.test.ts` | That the Chinese README and Docker guide have the same structure, commands and links as the English ones |
| `tests/helpers.ts` | `launch()` starts the Web UI. `runAgents()` runs an agent in it with a scripted model. Use it to test any tool, slash command or child agent |

## Commands

```sh
bun install
bun run engine:build    # compile the submodule into dist/engine, about 4 GB with its dependencies
bun run bundsh          # start with that engine
bun run typecheck
bun test                # some minutes, needs the built engine. In parallel parts, add --max-concurrency 4
```

`.github/workflows/test.yml` runs the last two on Linux for every pull request, the tests in two jobs with `--shard`. `network-readers.yml` runs one file on macOS and Windows too, when what it covers changes. On Linux, have Chrome or Chromium installed.

Set `BUNDSH_DSH_BIN` to run or test with another engine, such as a build from your own `dsh-bun` checkout. `bundsh desktop` in a clone needs `BUNDSH_DESKTOP_BIN`: the path of `dsh-desktop`, on a Mac inside the app that `scripts/pack-npm.ts` lays out if you want to use `--install`.

## Gotchas

- **A new worktree has an empty submodule.** Run `git submodule update --init --depth 1` and `bun run engine:build` in it first. Otherwise the type check reports missing modules in `packages/ghostty`, and tests that compare copied files fail.
- **Keep tests out of `/tmp`.** The engine's sandbox lets programs write there, so a checkout under it fails tests that expect a refused write. On Linux the sandbox hides `/tmp`, so set `TMPDIR` to a folder elsewhere.
- **A scripted turn can end before Herdr shows it.** The `herdr` plugin skips a state that lasts less than 100 ms, on purpose. A test that expects `working` needs a turn that lasts longer, such as `pause(1)`. If a test fails only sometimes, run its file alone several times before you blame the load.
- **Many tests time out if several full runs share a computer.** `compact`, `herdr` and `debug` are the first. Run them alone before you look for a bug.
- **Git in a test obeys what the test planted.** A plain `git status` or `git reset` in a repository with a hostile `core.fsmonitor` starts that program, and the check that nothing ran then fails. Add `-c core.fsmonitor=false` to it.
- **A test cannot import a component that uses `dsh-client-ui-primitives`.** Its published build lacks exports that the engine has, and the whole file fails to load. Put logic that needs a test in a file without components, such as `visible-text.ts` in `sidebar`.
- **A Mac job that fails after 15 minutes without a step never ran.** GitHub had no free computer for it. Look at its annotations, then rerun that job only.
- **On a Mac, `/usr/bin/git` exists without Git**, and starting it opens Apple's installer. Look for the developer tools first, as `installed.ts` in `sidebar` does.
- **Git behaves differently by version.** The README asks for 2.34, and `sidebar` refuses one older than 2.26, which has no `git config --show-scope`. With 2.34, one test of `sidebar-git.test.ts` fails: a switch in a partial clone leaves files out where a newer Git stops. After a change to `guard.ts`, also run that file with an older Git, such as that of Ubuntu 22.04 in Docker.
- **bundsh brings no Git, on purpose.** Users get theirs, with its settings, sign-ins and security updates. The JavaScript and WebAssembly versions cover only a part of Git's commands, and would need the whole guard again. If one must be included, look at `dugite-native` first, which is the real Git for each system.
- **In the engine's default mode the model has only the tool `run_code`.** Agent Mode (preset `ptc`) calls all other tools from a program, as `await tools.<name>({...})`. `runAgents()` uses `standard`, now called Legacy, unless a scenario names a `preset`. `tests/agent-mode.test.ts` checks that a program reaches every tool. A tool with a limit or an approval also needs a scenario there.
- **`dispatch`, `code-review` and `inbox` name the preset `standard` on purpose.** The limits of `code-review` and `inbox` do not know `run_code`. If an engine drops `standard`, change those limits first, not only the name. `dispatch` handles `run_code`, because a fork takes the mode of its parent.
- **The type check does not find everything that an engine update breaks.** Error codes and presets are plain strings: `INACTIVE_EFFECT` became `NOT_LIVE` and `DISPOSED` without an error. Read the engine's [upgrade guides](docs/maintaining.md#update-the-engine), and search for the old names.
- **`helpers.ts` works only under `bun test`.** To keep a real app open for a look, write a test in `dist/` that starts it and sleeps.
- **The last test of `tests/vm.test.ts` is skipped without the files of the VM.** Run `bun scripts/vm-files.ts` once, which downloads 180 MB. It is the only one that starts a real VM, so run it after every change in `packages/vm/src`.
- **The engine starts each stdio MCP server twice**, first to ask for its protocol with `server/discover`. A server in a test must answer a request that it does not know, or the start hangs.
- **`tests/speech-browser.test.ts` is skipped without the speech models.** Run `bun scripts/speech-models.ts` once, which downloads 71 MB. Chrome's own fake microphone never answers without a window on a Mac, so the test replaces `getUserMedia`.
- **Two branches that merge cleanly can still break each other.** With several pull requests open, merge them in a scratch checkout and run the tests there. New rules in `tests/plugins.test.ts` apply to packages that another branch adds.
- **A pattern that runs on a tool call must take linear time.** A call can hold a whole file, and matching blocks every session. Never put two "anything, then" parts in one regular expression. Look for the parts one after another, and test with a line of 200 KB.
- **A call from the page to the engine needs every argument.** `ctx.remote.settings.mutate(ns, ops)` throws at run time: pass the revision, or `undefined` for none. Client types written by hand can hide this.
- **`bun test` opens only the Auto mode, Git, Inbox, Kanban, MCP, Memory, Pet, Providers, Session info, Skills, Smart routes, Speech, SSL inspection, System prompt and Themes pages**, in jsdom. Copy `tests/providers-page.test.ts` for others. After a change to browser code, use the page in the real app with an empty `BUNDSH_HOME`. Save, change and remove something, then read what was written to the profile.
- **A misspelled color token fails silently.** `var(--dsw-alias-x,#3b82f6)` shows the fallback, and no theme reaches it. `tests/themes.test.ts` compares the names in the browser builds with the engine's.
- **Green checks do not show that a new package is missing on npm.** GitHub Actions can publish only to a package that exists and trusts `release.yml`. So the user must [add a new one by hand](docs/maintaining.md#add-a-package-to-npm) once before the tag, such as `@bundsh/engine-*` or `@bundsh/desktop-*`, or the release stops half way. `npm view <name> version` must answer.
- **A script must not contain a path of your computer.** This repository is public. Take the path as an argument.

## Rules

### Safety and privacy

- **Privacy:** no telemetry, and no network request until the user invokes a feature that needs one. Never download plugins, models or language servers at startup. Only an MCP server that the user allowed may go online then.
- **Our bundle loads after the engine's privacy layer, so it can undo it.** Only insert rows, with ids that start with `bundsh-`. Never target an id the engine owns. The two defaults in `profile.ts` are the only exceptions. If a feature needs another, ask the user.
- **The working directory is untrusted.** Keep the flags on the first line of `cli.ts`, which stop Bun from loading a repository's `.env` and `bunfig.toml`. Also keep the `package.json` that `writeAnchor()` puts beside the engine, and `rg` there, as a second line of defense.
- **Never pin an engine release older than `v0.4.0-alpha.1-bun1.5.0-r8-privacy`.** Older ones read a repository's `.env` or run its code. The `r` number starts again with each version, so compare the version first.
- **Pushing a `v*` tag publishes to npm**, without another question, and a version can never be replaced. Only the job `publish` in `release.yml` does that, as a trusted publisher without a token. Never run `npm publish` for a release yourself. Follow [docs/maintaining.md](docs/maintaining.md#release).
- **`bundsh setup` is the only launcher command that downloads**, and it must check the hash before it unpacks anything.
- **A program that a plugin runs** comes from a pinned dependency. Never run one from `PATH` or the repository, and never let it read repository configuration that can load code.
- **Only `lsp`, `debug`, `marketplace`, `sidebar`, `code-review`, `skills-manager`, `git` and `project-picker` may run programs from `PATH`**, without the entries a repository can fill. Read [Trust boundaries](docs/architecture.md#trust-boundaries) before you change how they do. A new language server needs a test that shows it runs nothing a hostile repository plants.
- **A tool that reads and writes files itself** must emit `fs/observed` with the version it read, then ask `fs/edit-intent`. Otherwise `read-guard` refuses it on unread files.
- **`ctx.fs.writeBytes()` takes `{ createMode, expected }`**, and refuses a bare guard. `createMode` counts only for a new file: `0o644` for one of the project, `0o600` for one that may hold a secret, such as a deleted file that `/undo` brings back.

### Accessibility

- **Everything works with the keyboard alone**, and each control shows an outline while it has the focus. What can be dragged also has keys or a button. Never put `contain: layout` or a `transform` around a `Menu` with an `anchorPoint`: it then opens off screen and is not painted. When a control disappears, the focus goes to what is next, not to the page. `keep-focus.ts` in `commands` does that for every page, but not for windows outside of it.
- **Each control has a name for screen readers.** A native `title` never shows on keyboard focus or touch, so it may only repeat something, and a control uses the engine's `Tooltip` instead. A button that each row of a list has also names the row: its own text first, as in `Remove: notes`. What happens by itself is announced in a `role="status"` that is always there. Screen readers ignore one that appears together with its text. Put it around the text, with `display: contents`.
- **Text is at least 11px and has a contrast of 4.5:1, and a target is at least 24px.** The engine's `label-tertiary` and its `state-*-primary` are too light for text in the light theme.
- **Color is never the only sign**, and nothing moves for a user who asked for reduced motion.

### Packaging

- **Dependencies point one way:** launcher to bundle to plugins. Plugins never import each other. They share engine services through `inject`.
- **`bin/bundsh.cjs` runs under Node, without Bun.** It must stay plain CommonJS. `cli.ts` removes `BUN_BE_BUN` before it starts anything, or the engine would start as Bun.
- **Nothing that npm installs may need an install script.** Every dependency of a plugin is bundled or is a build for one platform.
- **A plugin's main export is a root `index.js`** that re-exports `src/`. Otherwise the engine writes that file at startup, which edits this checkout and fails in a read-only install.
- **Mount a plugin inside another with `ctx.use()`.** `ctx.plugin()` is its old name. It still works, but is deprecated since engine 0.4.1.
- **Plugins must not bundle `@deepseek-ai/*`.** Make them optional peers. A second copy breaks service identity.
- **A plugin cannot import an npm package by name**, only `@deepseek-ai/*` packages that are in the engine. The compiled engine finds only packages with a root `index.js`.
- **Packages ship TypeScript source, without a build step.** Never minify: the engine reads parameter names from function source. Only browser code is built.
- **Never edit generated files.** Change the source, run the script and commit the result:

| Generated | Script |
| --- | --- |
| `lib` in `auto`, `commands`, `context`, `genui`, `ghostty`, `git`, `inbox`, `kanban`, `mcp`, `memory`, `model-switch`, `network`, `notify`, `project-picker`, `providers`, `router`, `session-info`, `sidebar`, `skills-manager`, `speech`, `ssl-inspection`, `system-prompt`, `themes`, `thinking`, `vm` | `bun scripts/build-<name>.ts` |
| `lib/skills-runner.js` and its licenses in `skills-manager` | `bun scripts/build-skills-runner.ts` |
| `src/vendor` in `genui` | `bun scripts/copy-genui.ts <genui checkout>` |
| `src/engine` in `ghostty` | `bun scripts/build-ghostty.ts` |
| `src/engine` in `lsp` | `bun scripts/copy-lsp.ts` |
| `src/engine` in `marketplace` | `bun scripts/copy-hooks.ts` |
| `src/engine` in `mcp` | `bun scripts/copy-mcp.ts` |
| `src/capture.ts` in `ssl-inspection` | Copy the one of `network` |
| `terminal-access.ts` and `locales.ts` in `src/client/terminal` of `sidebar` | Copy the ones of `ghostty` |
| `src/zip.ts` in `themes` and `pet` | Copy the one of `skills-manager` |
| `assets` and `src/models.generated.ts` in `speech` | `bun scripts/sync-speech.ts` (goes online) |
| `prices.json` in `session-info` | `bun scripts/sync-prices.ts` (goes online) |
| `src/model-facts.generated.ts` in `providers` | `bun scripts/sync-model-facts.ts` |
| `src/omniroute.generated.ts` and `assets/icons` in `providers` | `bun --no-install scripts/sync-omniroute-providers.ts` (runs OmniRoute's code) |
| `backgrounds/*.webp` in `themes` | `bun scripts/draw-backgrounds.ts` |

## Languages

We ship English and `zh`, `ja`, `es`, `fr`, `de`, `ru` and `pt`. Every text that a user sees needs all eight, in the same commit. `tests/locales.test.ts` fails when one is missing, empty or still English, or when a placeholder, command or link differs. It cannot tell whether a translation is right.

- **Terms:** for Chinese, `upstream/dsh-bun/docs/i18n/terminology.md`. For the others, the dictionaries of the engine (`upstream/dsh-bun/packages/client/*/src/client/locales.ts`) and of our other plugins. A button that a text names must have the name that is on the button.
- **Text about permissions, keys, the sandbox, the network or deleting** must not be weaker than the English.
- **The browser half** uses `t(key, { name })`. Never build a sentence from parts, and never compare or store a translated text. The service fills the placeholders, so do not fill them again: a value may hold `{name}` itself.
- **The engine half** does not know the language of the page. Its errors, command replies, and everything that the model reads stay in English. The page may replace a fixed sentence, as `host-text.ts` in `git` does. The exceptions are the questions of `marketplace` and of `/undo`, which decide whether something runs or changes: `language.ts` asks them in the language saved in the settings, otherwise in that of the system. Their answers come back as labels, so these must differ in every language.
- **`pet`** has its words in `words/<language>.json`, and its page loads only the one in use, because `client.js` has a size limit.
- **The launcher** has all wordings beside each other, in `t(english, { zh, ja, ... })`. A missing one is a type error.

## Add a plugin

1. Copy `packages/banner`, rename it, and keep `engines.dsh`, the optional peer, and the `./package.json` export (the launcher resolves it).
2. Add it to `dependencies` in `packages/bundle/package.json` and insert a row in `cordis.patch.yml`. Both are needed: the launcher links direct dependencies into the profile, which is the only place the compiled engine looks.
3. Write its page: a title of at most 20 characters and a plain explanation in `locale/en.json` and in the `locale/zh.json`, `ja.json`, `es.json`, `fr.json`, `de.json`, `ru.json` and `pt.json` of every language we ship, all with the same keys, plus `icon.svg` and a 640x360 `preview.svg`. Name them in `package.json` as banner does. An SVG may not load anything. `description` in `package.json` is what `bundsh plugin list` shows, and its list in another language shows that language's file instead. Every text of the page goes through `ctx.locale`, with one dictionary per language in `src/client/locales.ts`, as in `system-prompt`. See [Languages](#languages).
4. Check what it contacts and when. If the user has to install a program for it, name it in `bundsh.programs` in `package.json`, as `git` does. `bundsh plugin enable` then says whether it is there.
5. Write `README.md` in the package: what it gives the user, its commands, tools and settings, whether it is on by default, limits, what it contacts, and its origin. Add one row that links to it to the table under "Features" in the main README and in `README.zh.md`, and keep details out of there.
6. Add `tests/<name>.test.ts`, which must use the plugin in the real engine. `bun test` fails without it, and also checks steps 1 to 3 and 5.

A plugin that most people will not want ships switched off: put `disabled: true` on its row. `bundsh plugin enable <name>` turns it on.

For third-party code, check the license first. Keep its license file and copyright notice in the package, and record the source URL and commit in its README.
