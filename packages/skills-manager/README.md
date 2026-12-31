# @bundsh/skills-manager

Adds a **Skills** page to the Web UI. It shows the skills that you, your projects and your other coding agents have, lets you switch each one on or off, and creates, imports and deletes your own. It also adds and removes skills as [`npx skills`](https://github.com/vercel-labs/skills) does.

It is on by default. To turn it off, run `bundsh plugin disable skills-manager` and restart `bundsh`.

## Use it

Open **Skills** in the sidebar or in Settings. The control at the top (**Both**, **Sidebar**, **Settings**) decides where the page appears. There are no slash commands and no tools for the agent.

| Tab | What you can do |
| --- | --- |
| **Global** | See and switch the skills in your home folder, and those of installed marketplace plugins |
| **Project** | The same for the skills of a workspace that you pick |
| **Marketplace** | Add catalogs, install, upgrade and switch plugins, and add skills from Git. It names the plugins of a new catalog that are not supported, and what a plugin has that `bundsh` does not load. Needs [marketplace](../marketplace) |
| **Trash** | Restore a deleted skill, or delete it for good |

- **Switch off a skill:** it is hidden from every agent, in every project, and so is every other skill with that name. No file changes.
- **Switch off a source**, such as Codex: all its skills are hidden. A copy of a skill in a source that is on takes its place. If you switch off one of the engine's own four folders, a marketplace plugin's copy does not.
- **Create skill** and **Import** write to `~/.bundsh/skills`, or to `.dsh/skills` in a workspace. You can import a `SKILL.md`, a folder or a `.zip`. A skill that is already there is never overwritten. Scripts in a `.zip` stay executable. Those in a folder do not, because the browser does not say which files are: use a `.zip` for them.
- **Add skills** and **Remove**: see [below](#skills-of-npx-skills).
- **Icons** show the app that a folder belongs to. Small ones beside a skill name the other apps that have it through a link.
- **Trash** moves a skill's folder away, so that you can restore it. It works only in the two folders above, and not for a single `.md` file or a link. Remove skills that marketplace installed on the **Marketplace** tab.
- **Details** shows the text of a skill, its files, and about how many tokens the text has.

The list shows about how many tokens each description takes, and the bar above it the sum for the active skills that the agent can start by itself. These are estimates, not the count of your model.

## Where skills come from

| Source | Your home folder | Project |
| --- | --- | --- |
| Bundsh skills | `~/.bundsh/skills` | `.dsh/skills` |
| Shared Agent | `~/.agents/skills` | `.agents/skills` |
| Claude Code | `~/.claude/skills` | `.claude/skills` |
| Codex | `~/.codex/skills` | `.codex/skills` |
| Cursor | `~/.cursor/skills` | `.cursor/skills` |
| Gemini | `~/.gemini/skills` | `.gemini/skills` |
| Google Antigravity | `~/.gemini/antigravity/skills` | |
| OpenCode | `~/.config/opencode/skills` | `.opencode/skills` |
| GitHub Copilot | `~/.copilot/skills` | |
| Windsurf | `~/.codeium/windsurf/skills` | `.windsurf/skills` |
| Roo Code | `~/.roo/skills` | `.roo/skills` |
| Kiro, off at first | `~/.kiro/skills` | `.kiro/skills` |
| Crush, off at first | `~/.config/crush/skills` | |
| Qwen Code, off at first | `~/.qwen/skills` | `.qwen/skills` |
| OpenClaw, off at first | `~/.openclaw/skills` | |
| Hermes Agent, off at first | `~/.hermes/skills` | |

The engine reads the first two rows by itself. This plugin adds the others, so **the agent can use the skills of your other agents as soon as the plugin is on**. Switch off the sources that you do not want. The last five are off until you switch them on, because some of these apps bring many skills of their own.

The page changes files only in the first row, except with **Add skills** and **Remove**, which change the shared folder and the links to it in the apps' folders.

A link to the shared folder is not a second skill. The app's group says how many it has, such as "+57 linked from Shared Agent".

When several sources have a skill with the same name, a project's copy wins over the one in your home folder. Within each, the order is that of the table. Skills of marketplace plugins come last.

## Skills of npx skills

`npx skills` keeps one copy of a skill in the shared folder, links it into the apps that you choose, and notes it in a lock file. The page uses the same folder and the same lock file, so what you do in one shows up in the other. You need neither Node.js nor npm: the package is included, in version 1.11.0.

- **Add skills**, on the **Global** and **Project** tabs, asks for a source: `owner/repo`, an `https://` or SSH address of a Git repository, or a folder on your computer. Then you choose the skills and the apps. `bundsh` and several other apps read the shared folder, so they need no link. No other app is ticked at first.
- **Remove** is beside each skill that is in the lock file. The question names the apps that lose the skill. It deletes the skill, and does not move it to the **Trash** tab.
- **Update** them in a terminal, with `npx skills update -g`, or without `-g` in a project. The page cannot do it.

Adding and removing is refused when an app has another skill with the same name in its folder, one that is neither a link to the shared copy nor equal to it. `npx skills remove -g` deletes such a folder too, also one that you wrote yourself, so take care with it in a terminal.

Both are also refused in a project when `.agents/skills`, an app's folder or the lock file is a link that leaves the project.

Adding is refused, too, for a skill that is already installed from another source or whose installed copy you changed, and in your home folder when `DSH_AGENTS_HOME` is set to another folder than `~/.agents`. **Remove** warns you when you changed the copy, and your changes are lost.

## With and without marketplace

Both plugins work alone. With both on, they share what is installed and which skills are switched off: a switch on the page does the same as `/skills disable` and `/skills enable`, and the **Marketplace** tab uses the same files as `/marketplace` and `/skills`.

- With marketplace off, this plugin keeps its own list of switched-off skills. When you turn marketplace on, that list moves into marketplace's. When you turn marketplace off, the skills on marketplace's list show up again.
- Switched-off sources are always kept by this plugin.

## Safety and privacy

- **Only you can use it.** The agent has no tool for it, so a web page cannot talk it into creating, deleting or installing a skill.
- **Nothing goes online** until you click an action on the **Marketplace** tab or **Fetch skills**.
- **Add skills** contacts the host of the repository. For GitHub that includes `api.github.com`. For the repositories of a few publishers, such as Vercel, it downloads the skills from `skills.sh`, or from `connectors-skills.zapier.com` for Zapier's, in place of GitHub. The usage reports of `npx skills` are turned off. It runs `git`, and `gh` if you have it, from your `PATH` without the entries that a repository can fill, and gives them no API keys from your environment. `git` uses the sign-in that it has.
- **An added skill is not checked by anyone.** Add only from authors that you trust. A source with links in a skill is refused.
- **You approve programs first.** For a marketplace plugin with MCP servers or hooks, you see each command and choose **Allow everything**, **Skills & commands only** or **Cancel**. The approval holds for exactly the files you were shown: if they change before the install, it stops and asks you to look again. To allow the programs later, choose **Upgrade**: it asks again, also when nothing changed.
- **A skill is instructions that your agent follows**, also one that a repository brings. The **Project** tab shows those of each workspace. Check it when you do not trust the repository.
- **Projects:** the page writes only to workspaces that `bundsh` knows, and not through a link that leaves the workspace. A project's `.claude/skills` and the like are ignored when they are links that leave the project.
- **Imports** may have at most 1,000 files and 64 MB unpacked. A `.zip` may have 32 MB, and other uploads about 36 MB. A `.zip` with links or with paths that leave the folder is refused.
- **Requests to change something** need your signed-in browser session, the header `x-bundsh-skills-manager: 1`, JSON, and the same origin when the browser sends one. This keeps other websites from making them.

## Limits

- The page does not list skills that come with the engine or with another plugin, such as `talk-to-session` of [dispatch](../dispatch). `/skills` in a chat does, and can switch them off.
- In a session on a remote host that is the only machine the agent can use, the skills of your other agents are not offered.
- The page is in English only.

## Files

Everything is in `~/.bundsh/skills-manager`, or in `skills-manager` in your `BUNDSH_HOME`:

- `state.json`: switched-off sources, those of the last five that you switched on, skills switched off while marketplace was off, and where the page appears.
- `trash`: deleted skills, with what is needed to restore them.
- `tmp`: imports and additions in progress.
- `state.damaged-….json`: copies of a damaged `state.json`. Delete them when you no longer need them.

### A damaged settings file

When `state.json` is there but cannot be read, for example because of a stray comma, the page names the file and says why.

- **While `bundsh` still knows your settings from before**, it goes on with them. Your next change on the page writes them to a new `state.json`, and keeps a copy of the damaged one.
- **Otherwise**, as after a restart, every source in [the table](#where-skills-come-from) is off, because `bundsh` cannot tell which ones you switched off. It refuses to change the file. Repair or delete it, then choose **Refresh**. Deleting it brings back the defaults, so check your sources afterwards. Skills of marketplace plugins and of the engine stay on, and with marketplace off that includes those that you switched off one by one.

## Development

- After a change in `src/client`, run `bun scripts/build-skills-manager.ts`. It writes `lib/client.js`, which is committed. Never edit that file.
- After a change in `src/runner` or `src/paths.ts`, or of the version of `skills`, run `bun scripts/build-skills-runner.ts`. It writes `lib/skills-runner.js` and the licenses of the code in it. It is bundled because npm does not install what a program of a plugin needs.
- `src/npx-skills.ts` starts the runner with the engine's executable, through the optional `subprocess` service, in an empty folder and with a short list of variables. One request goes in and one answer comes out.
- The page talks to routes under `/api/bundsh-skills-manager/`, registered with the engine's `connection.fetch`, which lets only the signed-in owner in.
- `bundsh-skills-manager-external` is the skill provider for the folders of other agents. `bundsh-skills-manager-off` is registered for each agent and hides what this plugin switched off, by taking the name with an entry that nobody can use.
- [marketplace](../marketplace) is reached through the optional Cordis service `bundshMarketplace`. Neither plugin imports the other.
- `BUNDSH_SKILLS_USER_HOME` replaces your home folder when the plugin looks for the skills of other agents. The tests use it.

## Origin

Inspired by [MichengAI/dsh-skills-manager](https://github.com/MichengAI/dsh-skills-manager). It is a clean-room implementation under the MIT license, without npm dependencies at run time.

`lib/skills-runner.js` contains [`skills`](https://github.com/vercel-labs/skills) 1.11.0, and the icons are from [lobe-icons](https://github.com/lobehub/lobe-icons). Both are under the MIT license: see [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
