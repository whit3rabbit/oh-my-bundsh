# @bundsh/skills-manager

A Bun-native, English Web UI for browsing, toggling, creating, importing, and organizing Agent Skills in Oh My BunDSH. Inspired by [MichengAI/dsh-skills-manager](https://github.com/MichengAI/dsh-skills-manager) (clean-room MIT implementation with zero runtime npm dependencies).

## Features

- **Unified views**: Browse **Global**, **Project**, **Marketplace**, and **Trash** tabs from the sidebar or Settings (configurable entry placement: Both / Sidebar / Settings).
- **External agent discovery (read-only)**: Finds skills from Claude Code (`~/.claude/skills`), Codex, Cursor, Gemini, Google Antigravity, OpenCode, GitHub Copilot, Windsurf, and Roo Code (plus project equivalents) without modifying any third-party files.
- **Non-destructive toggling**: Enables or disables individual skills or entire source directories through an agent-scoped shadow provider (`bundsh-skills-manager-off`). When a source is off, a copy of the same skill in a source that is on takes its place. A marketplace plugin's copy does not.
- **Prompt cost estimates**: Displays approximate description token counts per skill and active system-prompt totals in the summary bar, with body token breakdown in the detail modal.
- **Create, import & safe trash**: Create skills or import a `SKILL.md` file, folder, or `.zip` archive (zero-dependency reader built on `node:zlib` with size, symlink, and traversal limits) into `~/.bundsh/skills` or a registered workspace's `.dsh/skills`. Soft-deleted skills move to Trash and can be restored or permanently removed. Skills that `@bundsh/marketplace` installed are removed on the **Marketplace** tab instead.
- **Optional `@bundsh/marketplace` bridge**: When both plugins are enabled, they communicate over the `bundshMarketplace` Cordis service so global skill toggles stay synchronized with `/skills disable` and `/skills enable`, and the **Marketplace** tab lets you manage catalogs, install/upgrade plugins (with explicit program approval), and add/update/remove Git-installed skills. Both plugins work cleanly when the other is disabled.

## Safety & privacy

- **User-only**: Registers no agent tool, so prompt injections cannot create, delete, or install skills.
- **No startup network calls**: Nothing is fetched until you click an action in the Marketplace tab.
- **Authenticated mutations**: Every `POST` endpoint under `/api/bundsh-skills-manager/*` runs behind the engine's `connection.fetch` owner gate and requires `x-bundsh-skills-manager: 1`, same-origin `Origin` (when sent), and `application/json`.
- **Workspace allowlist**: Project writes are allowed only inside registered DSH workspaces, also after links are followed. A project's `.claude/skills` and the like are ignored when they are links that leave the project.
- **TOCTOU-safe plugin approval**: Installing or upgrading a marketplace plugin with MCP servers or hooks requires previewing its exact digest and explicitly choosing **Allow everything** or **Skills & commands only**. To allow the programs later, choose **Upgrade**: it asks again, also when nothing changed.

## State files

Stored in `~/.bundsh/skills-manager/` (or `$BUNDSH_HOME/skills-manager/`):

- `state.json`: disabled skill names (used when `@bundsh/marketplace` is off), disabled source keys, and entry placement (`both` / `sidebar` / `settings`).
- `trash/`: soft-deleted skill folders with metadata for restore.
- `tmp/`: short-lived staging directories for imports.

## Development

Rebuild the committed browser bundle after editing `src/client/*`:

```sh
bun scripts/build-skills-manager.ts
```
