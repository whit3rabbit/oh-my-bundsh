# @bundsh/skills-manager

Adds a **Skills** page to the Web UI. It shows the skills that you, your projects and your other coding agents have, lets you switch each one on or off, and creates, imports and deletes your own.

It is on by default. To turn it off, run `bundsh plugin disable skills-manager` and restart `bundsh`.

## Use it

Open **Skills** in the sidebar or in Settings. The control at the top (**Both**, **Sidebar**, **Settings**) decides where the page appears. There are no slash commands and no tools for the agent.

| Tab | What you can do |
| --- | --- |
| **Global** | See and switch the skills in your home folder, and those of installed marketplace plugins |
| **Project** | The same for the skills of a workspace that you pick |
| **Marketplace** | Add catalogs, install, upgrade and switch plugins, and add skills from Git. Needs [marketplace](../marketplace) |
| **Trash** | Restore a deleted skill, or delete it for good |

- **Switch off a skill:** it is hidden from every agent, in every project, and so is every other skill with that name. No file changes.
- **Switch off a source**, such as Codex: all its skills are hidden. A copy of a skill in a source that is on takes its place. If you switch off one of the engine's own four folders, a marketplace plugin's copy does not.
- **Create skill** and **Import** write to `~/.bundsh/skills`, or to `.dsh/skills` in a workspace. You can import a `SKILL.md`, a folder or a `.zip`. A skill that is already there is never overwritten.
- **Trash** moves a skill's folder away, so that you can restore it. It works only in the two folders above, and not for a single `.md` file or a link. Remove skills that marketplace installed on the **Marketplace** tab.
- **Details** shows the text of a skill, its files, and about how many tokens the text has.

The list shows about how many tokens each description takes, and the bar above it the sum for the active skills that the agent can start by itself. These are estimates, not the count of your model.

## Where skills come from

| Source | Your home folder | Project |
| --- | --- | --- |
| Oh My BunDSH | `~/.bundsh/skills` | `.dsh/skills` |
| Shared by agents | `~/.agents/skills` | `.agents/skills` |
| Claude Code | `~/.claude/skills` | `.claude/skills` |
| Codex | `~/.codex/skills` | `.codex/skills` |
| Cursor | `~/.cursor/skills` | `.cursor/skills` |
| Gemini | `~/.gemini/skills` | `.gemini/skills` |
| Google Antigravity | `~/.gemini/antigravity/skills` | |
| OpenCode | `~/.config/opencode/skills` | `.opencode/skills` |
| GitHub Copilot | `~/.copilot/skills` | |
| Windsurf | `~/.codeium/windsurf/skills` | `.windsurf/skills` |
| Roo Code | `~/.roo/skills` | `.roo/skills` |

The engine reads the first two rows by itself. This plugin adds the others, so **the agent can use the skills of your other agents as soon as the plugin is on**. Switch off the sources that you do not want. Except for the first row, the page never changes a file in these folders.

When several sources have a skill with the same name, a project's copy wins over the one in your home folder. Within each, the order is that of the table. Skills of marketplace plugins come last.

## With and without marketplace

Both plugins work alone. With both on, they share what is installed and which skills are switched off: a switch on the page does the same as `/skills disable` and `/skills enable`, and the **Marketplace** tab uses the same files as `/marketplace` and `/skills`.

- **Upgrade** on the tab uses the catalog as it was last refreshed. Click **Refresh** first. `/marketplace upgrade` does both.
- With marketplace off, this plugin keeps a list of switched-off skills of its own. The lists are not merged. A skill that you switched off while marketplace was on shows up again when you turn marketplace off. One that you switched off while it was off stays hidden afterwards, until you switch it on again on the page: `/skills enable` does not know of it.
- Switched-off sources are always kept by this plugin.

## Safety and privacy

- **Only you can use it.** The agent has no tool for it, so a web page cannot talk it into creating, deleting or installing a skill.
- **Nothing goes online** until you click an action on the **Marketplace** tab.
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

- `state.json`: switched-off sources, skills switched off while marketplace was off, and where the page appears.
- `trash`: deleted skills, with what is needed to restore them.
- `tmp`: imports in progress.

## Development

- After a change in `src/client`, run `bun scripts/build-skills-manager.ts`. It writes `lib/client.js`, which is committed. Never edit that file.
- The page talks to routes under `/api/bundsh-skills-manager/`, registered with the engine's `connection.fetch`, which lets only the signed-in owner in.
- `bundsh-skills-manager-external` is the skill provider for the folders of other agents. `bundsh-skills-manager-off` is registered for each agent and hides what this plugin switched off, by taking the name with an entry that nobody can use.
- [marketplace](../marketplace) is reached through the optional Cordis service `bundshMarketplace`. Neither plugin imports the other.
- `BUNDSH_SKILLS_USER_HOME` replaces your home folder when the plugin looks for the skills of other agents. The tests use it.

## Origin

Inspired by [MichengAI/dsh-skills-manager](https://github.com/MichengAI/dsh-skills-manager). It is a clean-room implementation under the MIT license, without npm dependencies at run time.
