# Architecture

Oh My BunDSH adds a command and a set of default plugins to an engine it does not own. The engine, [dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy), runs the agent, the tools and the Web UI. This repository decides which engine starts, where its state lives, and which extra plugins it loads.

## Layers

| Layer | Path | Owns | Does not own |
| --- | --- | --- | --- |
| Launcher | `packages/launcher` | The `bundsh` command, installing the engine, the state directory, the profile, turning plugins on and off, opening the desktop window and its icon | Agent features |
| Bundle | `packages/bundle` | The list of plugins that are on by default, and their settings | Code |
| Plugins | every other `packages/<name>` | One feature each | How they are installed or turned on |
| Engine | `upstream/dsh-bun` | Everything else | Anything specific to bundsh |

Dependencies point one way: launcher to bundle to plugins. A plugin never imports the launcher, the bundle or another plugin. Plugins that must work together do it through engine services (`inject`), so each can be turned off alone.

`scripts/` and `tests/` serve this repository and are never published.

## What happens at start

1. In an npm install, `bin/bundsh.cjs` starts under Node. It finds the engine's package and runs `cli.ts` with it: the engine is a compiled Bun program, and acts as Bun when `BUN_BE_BUN` is set. A clone runs `cli.ts` with the user's own Bun. Either way, loading `.env` and `bunfig.toml` from the current directory is turned off.
2. `findEngine()` picks the executable: `BUNDSH_DSH_BIN` if set, then the package that npm installed, then the pinned release in the state directory. If none exists it says to run `bundsh setup`, and whether that installs or updates. It never downloads by itself.
3. `prepareProfile()` writes the `bundsh` profile if there is none, then links the bundle and its direct dependencies into the profile. To a profile that loads our bundle it gives two defaults once: the engine's browser add-on is on, and its Computer Use is off. It records them under `bundsh` in the profile's `package.json`.
4. The engine starts as a child process with `DSH_HOME` set to the state directory and `--profile bundsh`.
5. The engine applies its configuration layers and loads the plugins they name.

`bundsh desktop` opens dsh-bun's desktop window instead, which contains no engine. The window starts what a launch file names, and shows the address that this prints. We name the launcher, so all of these steps run on every start, from a terminal or from the icon. The window holds the other end of the engine's standard input, so the engine stops when the window closes or crashes.

The launcher and the engine share no memory and no modules. Their whole interface is the command line, `DSH_HOME` and the profile directory.

## Configuration layers

The engine builds one list of plugin rows. A later layer can change what an earlier one set:

1. `@deepseek-ai/dsh-base`, ending with its privacy patch
2. `@deepseek-ai/dsh-web-app`, ending with its privacy patch
3. `@bundsh/bundle`, then the engine's browser add-on
4. The user's profile patch, `profiles/bundsh/cordis.patch.yml`
5. The user's patch for all profiles, `cordis.patch.yml` in the state directory
6. `--patch` files on the command line

Layer 3 comes after both privacy patches, so a careless row could turn a disabled service back on. That is why the bundle may only insert rows whose ids start with `bundsh-`. Users come after us and can change or disable anything.

One plugin does show something the privacy layer hides: `providers` lists the 17 China-based providers again, each with a label. It does this through the engine's `ctx.piAiProviders.offer()`, not by changing the engine's `excludedCatalogProviders`. An offer is only a suggestion on the Models page. Nothing is contacted until the user picks a provider and fetches its models or uses it. An offer marked `keyless` lets the user leave the key empty, and the engine then sends none. For a hosted service that needs a label that warns about logging.

`bundsh plugin enable` and `disable` write one entry to layer 4, holding only `id` and `disabled`, and remove it when the bundle's default already gives that state. They then read the result back from the engine. The Plugins page of the Web UI writes the same entry to the same file, but into an empty file as one list on a line. The launcher splits such a list into lines before it edits it, so either side can undo the other. If another entry of the user's decides, they restore the file and say so. A running `bundsh` applies the change at once, except with releases up to `r3`, whose live reload does not work under Bun. The launcher cannot tell which one is running, so it always advises a restart.

The browser is the exception: `bundsh plugin enable browser` and `disable browser` edit the profile's list of bundles, as the engine's Plugins page does. The launcher writes one setting for it to layer 4, `localOnly: false`, so that the agent may ask for sites that are not on this computer.

The `ghostty` plugin takes the place of something the engine shows, the sidebar's terminal, also without touching the engine's row. Both stay loaded. The Web UI prefers a plugin's kind of tab to its own of the same name, and returns to its own when ours leaves, which ours does by itself if it cannot start.

Run `bun run bundsh --dump-config` to see the result, with the source of each part.

## The engine comes from two places

| | Built | Released |
| --- | --- | --- |
| Chosen by | The submodule commit | `packages/launcher/upstream.json` |
| Made by | `bun run engine:build` | `scripts/pack-npm.ts` for npm, `bundsh setup` in a clone |
| Lives in | `dist/engine` | `engine/<tag>` in the state directory |
| Used by | `bun run bundsh`, `bun test` | `bundsh` |
| Lacks | Nothing | Office previews |

The two pins move separately, because a commit exists before its release does. Plugins must work with both.

## The npm packages

| Package | Holds | Version |
| --- | --- | --- |
| `bundsh` | The launcher, the bundle, every plugin and pyright, in its own `node_modules` | `packages/launcher/package.json` |
| `@bundsh/engine-<platform>` | One release archive, unpacked in `engine/` | The engine's tag. Uploaded again only when it changes |
| `@bundsh/desktop-<platform>` | The window from the same release, about 2 MB, and our icon. On a Mac, as an app. None for Linux on ARM | The same as `bundsh`, because our part can change while the window does not |

`scripts/pack-npm.ts` makes them, and changes three things that work in a clone but not after an npm install:

- npm drops links. The engine's few links become small files that load the same module.
- The engine links `client.js` into plugins at startup, and says nothing when it cannot: in an installation that belongs to root, or on Windows without developer mode. The packed plugins have a copy.
- npm does not install what a bundled package depends on, so those programs move up to `bundsh`.

`scripts/check-install.mjs` installs the result without Bun and uses it. `release.yml` runs it on five systems before it publishes.

## The Mac app for Homebrew

`scripts/pack-cask.ts` runs `npm install` and puts the result in the window's app, under `Contents/Resources`, with a shell script in place of `bin/bundsh.cjs`. Homebrew moves the app to `/Applications` and links that script as `bundsh`. The app's `launch.json` finds the script through the path of the window, its parent process, because the app can be anywhere.

## The Docker images

`docker/Dockerfile` puts the `bundsh` package from npm on top of dsh-bun's `privacy` image of the same engine release. That image has the engine, its sandbox, a user without root, the health check and, in the `-browser` variant, Chromium. The build fails if its engine differs from the one in our npm package, whose hash was checked. `BUNDSH_DSH_BIN` names the engine, and a shell script takes the place of `bin/bundsh.cjs`.

Landlock refuses all access to folders that Docker Desktop shares from a Mac (`fakeowner` in `/proc/mounts`). The start script warns about it when `bwrap` cannot run either. Tests on Linux cannot show this, so try a change to the images on a Mac too.

Chromium cannot use its own sandbox in a container. The images turn it off with a small script named `chromium`, not with the engine's setting: a patch replaces the whole `config` of a row, so it would undo what the user chose for the browser.

`docker/test/smoke.mjs` uses an image with a scripted model. `docker.yml` runs it on both processors before it publishes.

## State directory

`~/.bundsh`, or `BUNDSH_HOME`. It is never `~/.dsh`, so a separate DSH install keeps its own sessions and keys.

```text
engine/<tag>/       dsh, rg, their native modules, and a package.json that marks the installation
profiles/bundsh/    package.json (which bundles load), cordis.patch.yml (the user's changes), node_modules (links and the user's own plugins)
auto/               the local model, whether auto mode is on, and a log of scores without commands, written by the auto plugin
code-review/        the last report of each session, written by the code-review plugin
compact.json        /autocompact settings (enabled, window, pct, mode), written by the compact plugin
kanban/             board.db, the boards of all workspaces, written by the kanban plugin
lsp.{json,yaml,yml} optional user language server config (and hidden .lsp.* variants), read by the lsp plugin
lsp/<server>/       the only place, besides the temporary directory, that a language server may write to (cache/, data/, state/)
marketplace/        installed Claude Code plugins, their catalogs, data and state.json, written by the marketplace plugin
network/            state.json (the switches and the known hosts), audit/ (the log of connections) and content/ (what was inside them, a second switch), written by the network plugin once the user turns them on
skills/             the user's skills. The marketplace plugin adds some, and changes only those it recorded
skills-manager/     state.json (disabled skills/sources, entry placement) and trash/, written by the skills-manager plugin
themes/             the user's themes and state.json (the chosen one), written by the themes plugin
window/             launch.json, which tells the desktop window what to start, and the icon's picture
everything else     written by the engine: settings, sessions, credentials
```

The launcher writes the profile's `package.json` once, gives it those two defaults once, and then changes it only for `bundsh plugin enable browser` and `disable browser`. It refreshes its own links at every start, and never replaces a real directory the user installed under the same name.

## Trust boundaries

- **The directory bundsh starts in** may be a hostile repository. Nothing in it may run at launch.
- **Release downloads** are unpacked only after their SHA-256 matches the hash in `upstream.json`.
- **Language servers** read the repository and may run code from it, so the `lsp` plugin starts each one in the engine's sandbox, with settings that turn such code off. The sandbox limits writing, not reading or the network. A server only proposes the edits of a rename; the plugin checks them and writes through the engine, under the session's permissions.
- **Debuggers** run the repository's code by design, so the `debug` plugin gives them the session's own sandbox policy, the same as the shell tool, which is none under full access. A debugger starts only when the agent asks. The plugin ends the program at the agent's next `debug` call after that policy changed, and cannot attach to a process it did not start.
- **Git worktrees** are created with the session's own sandbox policy, and without the repository's hooks and filters. The `worktree` plugin turns off the engine's cleanup of archived sessions, because that runs Git with those filters and without a sandbox.
- **The sidebar** runs `git` in the repository, in the engine's sandbox, which only full access for the whole installation turns off. Every program that the repository's configuration names is switched off or refused. It runs `rg`, `fd`, `zip`, `tar` and the system's opener without a sandbox.
- **Programs from `PATH`** are used only by six plugins, which need what the user installed: `lsp`, `debug`, `marketplace`, `sidebar`, `code-review` and `skills-manager`. They leave out the entries that a repository can fill. `code-review` runs `git` in the repository without a sandbox, for the menus of `/review`, so it may use only commands that start no other program.
- **System libraries**: on macOS and Windows, the `network` plugin calls the system's own libraries through `bun:ffi`, which only the system can change. They run inside the engine, so a mistake there could crash it. It asks only about the engine's own connections, only while its page is visible or its log is on, and it starts no program.
- **The network plugin** keeps the latest requests in memory with their headers and content, up to 32 MB, and gives them only to the signed-in owner. Keys and tokens are masked by the names of headers, parameters and JSON fields, by the known start of some keys, as private keys in PEM, and wherever else in the same request they appear. Any other secret in the middle of a text is not recognized. The log holds only hosts, times, sizes and outcomes. What was inside is saved to files of its own only after a second switch. Only the user can read these files, but an agent with full access can read and change them, so they are a record and not proof.
- **Kanban cards** are text that an agent may have written, and starting one makes it a message of the user. So only a click on the page starts a card, after the whole text, its author and the sandbox mode were on the screen, and only at the revision that was shown. Comments are never sent. The store enforces what an agent may do, with the author taken from the engine: it cannot start, finish, archive or delete, and moves only the card of its own session. Subagents count as their session. An agent with full access can change the file itself.
- **The board over MCP** (`/mcp/kanban`) is the only route of a plugin that the engine's sign-in does not protect, because programs such as Claude Code cannot sign in. The user makes a token of 256 random bits for one workspace, and the route opens only once there is one. Only its hash is stored, and it is read from the file for each request, so revoking it works at once and in every `bundsh` process. The engine refuses foreign `Host` and `Origin` headers first. Then the plugin accepts only connections from this computer that name it as `localhost` or a loopback address, refuses those that say that they were forwarded, and checks the token before it reads the body, of at most 256 KB, and again after. A proxy or `ssh -L` on this computer that hides that it forwards cannot be told apart, so there the token is the only protection. A token allows what an agent in `bundsh` may do, without moving a card, and nothing else of the engine. There is no approval for its writes, since only a click of the user starts a card.
- **Session info** sends a session's prompt, tool declarations and stored events to the page. Its chat and the engine's own Trajectory view already show the same text. Its routes answer the signed-in owner only. The model gets no tool for it, so nothing reaches a provider through it. It writes nothing of a session. The price list it can download is untrusted: only ids, addresses and numbers in a sensible range are taken from it, up to 40 MB.
- **The weekly sync** (`sync-catalog.yml`) runs OmniRoute's code, because their list of providers is code. That happens in a job without a token that can write, in `bubblewrap`, with no network, no variables and only `/usr` of the system, so it cannot reach the runner, Docker or the caches that `release.yml` would share. The job with the token never runs what comes out. `scripts/catalog-changes.ts` reads it as JSON, writes the file again from that and refuses any difference, and lets icons only draw. What remains is a wrong address, to which users would send a key. So addresses that changed come first in the pull request, and a person merges it.
- **Earlier sessions** can hold text that was meant for another model provider. The `session-search` tools show a session only sessions that were started in the same directory.
- **Dispatched tasks and cross-session messages** in `dispatch` enforce fail-closed boundaries: `dispatch_task` children run with `sandbox/mode: read-only`, an explicit tool allowlist, and a runtime tool guard. All three follow from the task's own label, so they return on every cold resume. The allowlist holds `bash`, `pwsh` and `run_code`, which only the sandbox holds back, so the mode itself must not change: a listener on the engine's `internal/dispatch` refuses any wider `sandbox/mode` event of the task's session before it is saved, as the engine's own terminals do, and the user sees why `/permission` failed. The guard refuses a call that asks for wider permissions for itself, which needs no such event; `dispatch_code_task` isolates changes in a Git worktree on the child agent only when `@bundsh/worktree` is enabled and the checkout can have one; `read_transcript` and `talk_to_session` allow only the caller's own subagent tree, sessions explicitly `@`-referenced by the user, or unarchived non-subagent sessions that started in the same directory. Reading is not enough to give orders: a model's message to an ordinary session needs the user's approval, unless the user mentioned that session and its sandbox is no wider than the caller's. Otherwise a confined agent could have a full-access session do what its own sandbox denies. `/talk` is typed by the user and needs none.
- **Claude Code plugins** from a marketplace are files from strangers. Downloading runs nothing: `git` works in a folder of its own, without a checkout. Their MCP servers and hooks run only after the user has seen each command and allowed that exact version; a changed file asks again. Hooks get the session's own sandbox policy. MCP servers get none, as those that a user adds in the settings. Their skills are text for the model, so what they ask for goes through the usual tools and approvals.
- **MCP servers that the user adds** on the page of the `mcp` plugin run outside the sandbox when they are local programs, with the user's permissions, as those written into the profile by hand. Only a signed-in user can add one, and the page first shows the whole command, the program it finds and the folder. The engine looks a name up in its own `PATH` at each start, so the plugin refuses a name whose program lies in the directory bundsh was started in. It also never leaves the folder open: the engine would use that same directory, where `npx` runs what a repository has in `node_modules`. Both checks are made when a server is saved or switched on, not at each start, and a row written by hand can still leave the folder open. The model gets no tool for the page. Secrets are stored apart from the profile and never sent to the page.
- **Skills of `npx skills`** are added and removed by a bundled copy of its library, in a process of its own, without a sandbox. It starts in an empty folder, with few variables and no keys, and only for a signed-in user who clicked. The library follows links and deletes any folder with the name of the skill, so the runner first refuses a project whose folders or lock file leave it, and a folder that is neither a link to the skill nor equal to it. No program of a skill runs.
- **The page that runs the auto mode model** reports one number for each call. The engine decides what it means, takes it only from the signed-in owner, for one call and within 3 seconds, and falls back to asking about calls that look destructive. Calls and history are untrusted text that may try to fool the model, so the sandbox stays on, and a score can only add a question, never answer one. The model files include scripts that run in the Web UI, so their hashes are checked each time they are served.
- **A hosted approver of auto mode** gets calls only after the user chose it and turned auto mode on. Its reply counts as one number, and as no answer if it is anything else, so it can add a question but not answer one or show the user its words. Redirects are refused, and a changed address drops the saved key, so neither calls nor keys reach a host that the user did not name. The user may replace the question, but not what the answers mean or that text in a call is only data. Jev and chat models get earlier calls without their results, which hold file contents and are where text most easily poses as the user's.
- **Themes** may be files from strangers. The `themes` plugin reads colors and lengths into numbers and writes them again, so no address, rule or script gets through. It refuses a theme whose main text cannot be read, because that could hide what an approval asks. A theme of another plugin is checked the same way.
- **Cards** of the `genui` plugin are written by a model, or by whoever wrote what it read. A card is data for a fixed list of components, so it brings no script, style or picture, and its text is drawn as text. Nothing happens without a click, and a click may only change the card, add text to the message box, which only the user sends, or open an `http` or `https` address. What genui would call a tool is ignored. genui limits steps, not time, so it runs in a worker that is stopped after a second.
- **The pet** can answer the approvals of sessions that are not open, through the same one-time answer as the engine's own card, which the engine records. What a request says comes from a model, so the pet shows it as text, spells out characters that are invisible or change the order of others, and shows every argument of the call. **Allow once** stays locked until all of that was on the screen, and for good if the pet cannot find the call, such as one inside `run_code`. The answer is only for the request that was clicked, not in its first 0.6 seconds, and no key does it unless the user moved to the button.
- **Undoing a turn** writes files without a tool call, so the `commands` plugin does it only for the signed-in user, after showing the list, with the session's own sandbox policy, and not while a turn runs. It gives a file one side of the turn only while the file holds exactly the other side, and refuses links and paths outside the session's folder. It does not send `fs/observed`, on purpose: the model has not seen the new content, so `read-guard` makes it read the file again
- **Plugins run inside the engine with the user's full permissions.** There is no sandbox between them and the engine, so adding a default plugin means trusting its author.

## Decisions

| Decision | Reason | Cost |
| --- | --- | --- |
| Engine as a submodule, not a copy | Upstream changes arrive by moving a pointer | Core changes land in another repository first |
| Plugins in a bundle, not engine edits | Works with an unmodified engine | The dsh-bun desktop app does not load them. `bundsh desktop` does |
| Session search, worktrees, the read guard and the Statistics tab load the engine's own packages, which are in its executable | No copy to keep up to date, and our settings and fixes still apply | All but the read guard are experimental, and session search and worktrees clash with the same switches on the engine's Plugins page |
| The browser is the engine's add-on, switched on in the profile, not a package here | Its settings page works only with the engine's own row, and a second copy would clash with the switch on the Plugins page | The launcher edits the profile's list of bundles, and `bundsh plugin` handles it separately |
| An engine package that needs none of our code still gets a package here, not a bare row in the bundle | `bundsh plugin` reads descriptions from there, and fails on a row without one | A few files for each |
| One npm package holds the launcher, every plugin and pyright. The engine is an optional dependency for each platform, which npm chooses by system | One command installs it, without Bun, install scripts or a later download, and only versions that were tested together | 158 MB (Mac) to 178 MB (Windows) to download. A plugin fix needs a release of everything but the engine |
| npm publishes from CI on a version tag, without a manual approval | No token to steal, and a release cannot skip the tests | Whoever can create a `v*` tag can publish |
| The desktop window starts the launcher, not the engine | One way to start, and the same profile and plugins as in the browser | The icon holds the paths of Node's packages. After an update that moves them, it works again once `bundsh desktop` has run in a terminal |
| The icon's launch file has `PATH`, `BUNDSH_HOME` and `BUNDSH_DSH_BIN`, and no other variable | Systems start apps with a short `PATH`, and a key must not end up in a file | Keys that are only in the shell are missing when you start from the icon |
| Homebrew gets a cask with one app that holds everything, not a formula that runs npm | One `xattr` command covers the window, the command and the engine. Homebrew lets npm install only packages that are at least a day old, and npm would leave out a new engine without a word | A download of 160 MB for each update, and macOS blocks the app until the user runs that command, because it is not signed |
| The Docker images build on dsh-bun's, not on Debian | One place for the engine, the sandbox and Chromium | A new engine needs its dsh-bun images first, and Debian's security updates arrive through them |
| `bundsh uninstall` is a command of its own | npm runs no script when it removes a package | Users have to know it |
| Everything on by default, except what changes where the agent works or approves for the user; no questions in setup | One command gives a working agent, as in oh-my-pi | People must find `bundsh plugin list` to choose |
| The engine's language server packages are copied into a plugin | The engine leaves them out of its executable and cannot import them by name | A script must run after each engine update; a test checks it |
| Debuggers are found on `PATH`, not included | There is one for each language, and most belong to a toolchain the user has | The `debug` tool is missing until one is installed |
| Providers are a catalog plugin with a searchable Settings page (**Providers**), offline SVG icons, and Models page offers | One source drives both the Models page and the searchable UI without modifying the engine's privacy Models page. Browser half commits `lib/client.js` built by `Bun.build`; OmniRoute metadata and icons are vendored locally by `scripts/sync-omniroute-providers.ts` | The catalog is as old as the last merged sync, and only a manual check contacts hosts |
| Model routing (`@bundsh/model-switch`) is its own plugin, not part of `@bundsh/providers` | `@bundsh/providers` lists services, this one decides which model does what, and users can disable either independently. The engine's privacy Models page (`ui-settings-endpoints`) has no extension slot | Adds a second settings section (**Model switch**) and a committed browser bundle in `lib` |
| Smart routes (`@bundsh/router`) are an LLM adapter that passes each call on through `ctx.llm.stream()` | A route is then a model like any other, so it works in the model menu, for child agents and in Model switch, and the real provider keeps its keys and protocol. `model-switch` chooses by kind of work, this one by message and by which provider works. Difficulty is judged from the newest message only, because a whole agent session always looks hard | The engine records the route as the model, so Statistics and the session's model name do not show which one answered. The router must wrap and restore each provider's replay state itself |
| The system prompt is changed through the engine's `system-prompt/assemble` event, not its `personaPrefix` setting | Our bundle may not set values of engine rows, and each mode has a persona that hides that setting. The event also lets the text hold any braces, which the engine's own templates refuse | Chat and Minimal, whose prompt is complete, cannot be changed this way. The stock model line is known by its text, so a test compares it with the engine's |
| Tool schemas are adapted by a plugin, through an engine event that only sees the sent copy | Rules change with each provider and need no engine release. Validation and session logs keep the original | Which rules an endpoint gets is a guess from its model name, protocol and address |
| Marketplaces are a plugin with slash commands, and no tool | The engine's own plugin index holds DSH packages, not Claude Code's format. Without a tool, a prompt injection cannot install code | The agent cannot install a skill when asked to; the user types the command |
| `@bundsh/skills-manager` talks to `@bundsh/marketplace` through an optional Cordis service (`bundshMarketplace`) | Plugins never import each other and each must work alone. Sharing the service keeps `/skills disable` and the Web UI in sync with no agent tool | Two small state files when `@bundsh/marketplace` is off; browser half commits `lib/client.js` built by `Bun.build` |
| `@bundsh/mcp` copies the form's rules from the engine's Connectors bundle, and writes servers as rows of the profile | The privacy build leaves that bundle out because it promotes services. As rows, servers are the same as those added by hand, and keep running when the plugin is off | Three copied files to renew with the engine, and steps in `src/servers.ts` that must follow its |
| `@bundsh/skills-manager` bundles the `skills` package into one committed file, and never runs `npx` | `npx` would download and run the newest release at a click, and many users have no Node.js. With the same lock file, the terminal and the page agree | About 870 KB, and a new version needs a pull request. No updates of skills, as the library has no call for them |
| Themes are colors only, set through the engine's `overrideTokens`. The DSH Theme plugin's format is read, but its code is not used | Its themes can bring rules and scripts, and need a compiler and catalogs on the network. Colors cover what most community skins share | No wallpapers or layouts. Our own list of tokens must follow the engine; a test checks the names |
| The engine's hook protocol is copied, and its bridge rewritten | The executable has neither, and the bridge does not know Claude Code's tool names | A script must run after each engine update; a test checks it |
| `@bundsh/context` takes over the seat of the engine's context ring, and gets the auto-compact limit from `@bundsh/compact` through an optional Cordis service (`bundshCompact`) | Two gauges would contradict each other, because ours measures against the chosen limit. Plugins never import each other | On an engine without the slot `conversation.composer.meter` the ring stays and the gauge is absent; without `@bundsh/compact` there is no choice of a limit |
| The speed in `@bundsh/context` is measured in the page, from the session's event feed | The page has every event already, so there is no route and nothing to keep in step. `useTrajectory` has the numbers too, but its first subscriber keeps the whole view assembled for the rest of the session | While a reply arrives its tokens are estimated from the text, because providers count only at the end |
| `@bundsh/compact` shadows `/compact` per agent and clamps below stock `compaction-basic` | Presets mount stock `compaction-basic`, and our bundle may not override engine-owned rows | Higher thresholds and `off`/`auto` suppression wait for a `compaction/before-auto` hook in `dsh-bun` |
| `@bundsh/dispatch` extends `ctx.subagents` with non-colliding host tools and uses `ctx.get('worktrees')` opportunistically | Reuses the engine's broker, sandbox, and UI without overriding presets or pulling `@bundsh/worktree` on by default | Built-in `subagent-settled` notice still fires if a parent finishes waiting inside `read_transcript`; the plugin adds a notice of its own only for a parent that was closed since the task began; worktree isolation requires `bundsh plugin enable worktree` |
| The auto mode model runs in the open Web UI | Bun has no WebGPU, and its CPU runtime took 2.8 seconds for a call. It only adds questions, so without a page nothing is allowed that was not before | No protection while no page is open, except for patterns of destructive commands |
| Auto mode is off by default | It is experimental, and needs a GPU and a download, or a service that gets the calls | People have to find it |
| Auto mode asks only when the model and a pattern agree, unless the user chooses every call | The model alone interrupted 49 of 88 harmless calls in a real session | Other risks run, such as `curl ... \| sh` inside the sandbox, although the model sees them |
| Auto mode's approvers are one interface that returns a probability | BERT, Jev and chat models then share the rules in `policy.ts`, and none can approve. Not everyone has a fitting GPU | The limit means something else for each model, and the user has to set it again |
| A failed approver is not replaced by another one | The user chose where calls go | While it fails, only patterns protect |
| Auto mode never approves | The real model gave `make`, `./gradlew test` and a `git push` that only a file asked for the scores of harmless calls | Every request to leave the sandbox still asks |
| The Plugins page shows our plugins through a plugin (`gallery`) | The engine lists only bundles that it ships or that the user installed. Posing as installed would add an Uninstall button that cannot work | The group is missing when the gallery is off, or in an engine without `pluginSections`. `bundsh plugin` still works |
| Titles, explanations, icons and pictures live in each package | The engine reads them without starting the plugin, so one that is off is explained too, and nothing is downloaded | Every plugin needs artwork; a test checks it |
| The pet (`@bundsh/pet`) reads the sheets of Codex and Petdex | It is the most common format, so other pets work | A sheet takes 11 MB of memory |
| The pet goes to Petdex only while the user has it connected, and only from the engine, never from the page | One check on one side enforces it. The engine can also check what arrives, and search without sending the user's words | Petdex lists no license for its pets, so users check that themselves |
| The pet takes its state from the Web UI's own session status | It agrees with the sidebar, and needs no event stream or hooks | None while no page is open |
| Notifications (`@bundsh/notify`) come from the page, with the browser's own `Notification` | It needs no program on each system and no permission of ours, and works when the browser is on another computer than bundsh | None while no page is open. The window of `bundsh desktop` is not tested, and may need a notifier in dsh-bun |
| Undo (`@bundsh/commands`) uses what the engine keeps for its list of changed files, through `workspaceChanges.contents()` | A second set of snapshots would do the same Git work twice | It is gone when bundsh stops. Without a Git repository, only the file tools' changes are covered |
| The pet answers approvals, but has no "always allow" and shows commands as they are, not shortened | You do not have to leave your session. A short form would be our guess at what a command does | A long command must be scrolled through |
| Own profile and state directory | Cannot damage an existing DSH install | Settings are not shared with it |
| `@bundsh/network` audits only bundsh itself, through Bun's `diagnostics_channel`, and compares that with the system's list of its connections | Bun hands over a request before it is encrypted, so no certificate and no proxy is needed. It replaces no function and changes no connection. The comparison finds what Bun did not report | Programs that bundsh starts are not covered. Content of `node:http` and WebSockets is not reported. Each system needs its own reader, and `bun:ffi` checks no memory layout, so CI tests each with real sockets |
| Shell tabs are drawn by Ghostty, through gespenst, in a plugin | Terminal behavior as in a real terminal app, without an engine change | gespenst is young and has one author. We carry a changed copy of the engine's terminal view, and a build of 1.8 MB that is committed |
| The sidebar's panels are a changed copy of a third-party plugin, not a dependency | The original ran programs that a repository's Git configuration names, outside the sandbox | We carry about 330 source files and take over upstream fixes by hand. Its build of about 10 MB is committed |
| `@bundsh/genui` teaches the model with a skill and draws a code block, instead of adding a tool | A tool costs tokens in every request, and its row folds away when a turn ends. A skill costs one line until it is used | The model does not hear that a card is broken. The user can ask for a repair |
| genui's WebAssembly file and binding are copied here | It is not on npm, and its Git does not hold the file | 1.7 MB in Git, and updates by hand |
| The kanban MCP server is a route in the running engine, written by hand | A stdio server would be a second process that needs the launcher. A plugin cannot import the MCP SDK. The server has one tool and no state, so it is about 200 lines | It works only while `bundsh` runs. New versions of the protocol have to be added by hand |
| `@bundsh/kanban` keeps its boards in one SQLite file in the state directory, and starts a session, not a child agent, for a card | Two `bundsh` processes can change it safely, and nothing lands in the repository. A click on the board has no parent agent, and the user can go on in a session | A board is not shared through Git. Cards start only by hand, and their sessions share one folder |
| Session info shows the requests of its session, which it gets from `@bundsh/network` through an optional Cordis service (`bundshNetwork`). The Network page keeps everything else | Beside the model calls and tool calls it is clear why a request was made. What belongs to no session, such as who connected to bundsh, must stay in sight, so the page for all of it remains | A request does not know its call, so they are matched by time, and several calls are named when they ran at once. An exact match needs a change in the engine. Without `@bundsh/network` the section is absent |
| The cost in Session info uses a list from models.dev that ships with bundsh and that the user can update. It does not use the catalog in the engine | Prices change between releases: on 2026-12-28 the engine's catalog had twice the present price for two DeepSeek models. models.dev has prices for 142 of our 323 hosted providers, LiteLLM's list for 49 | The list is 430 KB. Old sessions are counted at present prices, because a session does not store one |
| That list also says what models can do, and `@bundsh/providers` gets both through an optional Cordis service (`bundshModelList`) | A model that is newer than the engine gets its real context and abilities without an engine update, and one download serves both pages. The engine's own facts come first, because its requests were made for them | The facts are the smallest context and what all hosts agree on, so a model can do more than the page fills in. Without `@bundsh/session-info` there are no prices and only the engine's facts |
| The catalog follows OmniRoute's releases, through a weekly pull request, not its development branch or a download in the app | A person sees every address before users do, and half-finished entries stay out | New providers arrive only with a release of OmniRoute and one of bundsh |
| The speed is part of `@bundsh/context`, and the Statistics tab of `@bundsh/session-info`. Plugins are merged only when they show the same kind of thing in the same place, with the same default and the same trust | Fewer entries to look through. The ones that stay apart differ in what they may do (`network` and `session-info`, `marketplace` and `skills-manager`), in their default (`worktree` and `dispatch`), or in saved settings, which the engine keeps by plugin (`router` and `model-switch`) | Neither can be turned off alone. The launcher removes the old switches and links from profiles (`forgetMerged()`), or the engine would warn about them |
| Session info (`@bundsh/session-info`) reads a session's event log from the engine, and the page builds the trace from the pages it loaded | The engine's Trajectory view lists the steps, but not the tokens of each call, the prompt in effect or the stored events. Reading the log needs no engine change. A long session costs no more than its newest page, until the user asks for more | Only a session that is open can be shown. The engine has no price for a model, so there is no cost. The prompt is replayed from the stored system messages, not rendered again |
| TypeScript source, no build step | Bun runs it directly, and the engine reads parameter names from the source | Needs Bun 1.5 or newer. Browser code (listed in AGENTS.md) still has to be built |
