# Changelog

What changes for people who use `bundsh`. The newest version is first, and the dates are those on npm (UTC). Changes that only matter to maintainers are in the [pull requests](https://github.com/whit3rabbit/oh-my-bundsh/pulls?q=is%3Apr+is%3Amerged).

## Unreleased

### Added

- Themes: **Settings > Themes** changes the colors of the whole app. Eight are included, among them Catppuccin, Nord, Gruvbox and one with high contrast. You can import themes made for the DSH Theme plugin and others, or [make your own](docs/themes.md) from three colors. Light and dark mode still work, and nothing changes until you choose one ([#38](https://github.com/whit3rabbit/oh-my-bundsh/pull/38))
- A small animated pet that shows when an agent works, is done, failed or needs you. It is off: turn it on with `bundsh plugin enable pet`, and choose one of ten with `/pet`. Pets that you installed with Petdex or for Codex work too ([#37](https://github.com/whit3rabbit/oh-my-bundsh/pull/37))
- More pets, from Petdex: browse, search and download them under Settings > Pet. Nothing contacts Petdex until you choose to connect. The pet now talks in a speech bubble ([#39](https://github.com/whit3rabbit/oh-my-bundsh/pull/39))
- On a Mac, `brew install --cask whit3rabbit/tap/bundsh` installs an app with everything in it, without Node.js. macOS blocks it until you run [one more command](README.md#homebrew-on-a-mac) ([#32](https://github.com/whit3rabbit/oh-my-bundsh/pull/32))
- `bundsh desktop` opens the Web UI in a window of its own, with the same plugins and settings. `bundsh desktop --install` adds an icon for it. For macOS, Windows and Linux, but not Linux on ARM. [What differs there](docs/DESKTOP.md) ([#31](https://github.com/whit3rabbit/oh-my-bundsh/pull/31))
- A gauge beside the model selector shows how full the context is, in place of the ring below the message box. Click it to see what fills the context, from messages to MCP tools and memory files, and to choose when it is compacted

### Fixed

- Fixed cross-session sandbox escalation in `dispatch`: a model can no longer send `talk_to_session` to an `@`-mentioned session with a different writable root or execution host without your approval
- Fixed owner-only authorization on `sidebar` HTTP/WebSocket routes, blocked symlink escapes on upload/mkdir/create/rename, prevented ReDoS in `exclude` globs, confined `sidebar_open` when sandboxed, restricted temp archive permissions to `0600`, bounded `.git/shallow` reads, fixed UTF-16/UTF-32 newline detection, hardened Mermaid SVG sanitization and live diagram preservation, prevented bottom-terminal resets on locale change, and enforced strict HTML preview memory budgets
- Fixed `ghostty` shortcut forwarding in read-only terminals, added `Ctrl+2`, `Ctrl+/`, `Ctrl+^`, and `Ctrl+?` control chords, and allowed retrying after a transient chunk load failure
- Fixed `skills-manager` and `marketplace`: enforced workspace symlink boundaries in native skill discovery and details, rejected invalid skill names that could break skill loading, kept marketplace skills visible when disabling native roots, fixed Upgrade catalog refresh and approval upgrades, made trash moves atomic with `EXDEV`-only fallback, isolated per-plugin data folders by marketplace/plugin, created missing hook data directories, handled `PostToolUse` `continue: false`, fixed `ssh://` username validation, fixed unique IDs for nested external skills, and resolved client UI races and button/control bugs
- Fixed `debug` (`family()` engine isolation, non-object DAP frame crashes, full sandbox boundary checks, `settle()` abort handling, plugin disposal cleanup, secondary peer socket cleanup, canonical `trustedPath`), `lsp` (`node_modules/@*` symlink loops, server ID path traversal, semicolon-less `export` rename misclassification, inverted/past-EOL edits, `read-guard` ordering, workspace containment checks, `Changes.since()` recovery, sandbox runner resolution), and `tool-ast` (duplicate merged matches, rewrite bounds, `read-guard` ordering)
- Fixed `code-review` (origin gating on resumed reviewers, cleanup tracking on cancel/teardown, balanced JSON report extraction, safe link rendering, CRLF handling, temp-file cleanup), `compact` (reactive-to-full fallback, circuit breaker ordering, manual busy classification, overflow pruning retention, retry `llmStreamCall` flag, cache-prefix `reasoningEffort`, `<analysis>` stripping), and `herdr` (Windows pipe double-prefix, stale retries, permanent send-chain wedge, JSON-RPC error checks, external subagent tracking, inbox disposal/TTY guards)
- Fixed `model-switch` (clearing `reasoningEffort` via `settings.mutate`, `PlanReviewPanel` key/busy/dismiss rollback, plan re-entry prior tracking, session label cleanup and route re-registration, picker/settings race guards), `providers` (clearing `compat` on protocol change, keyless/apiKeyEnv edge cases, shipped model metadata stripping, live-shipped `discoverModels` inputs, mount-time revision capture, error isolation, custom tab counts/filtering), and `thinking` (skipping global default overwrite from subagents, exact `'auto'` effort match, preview/range/cycle/shortcut guards)
- Fixed `schema-compat` (sibling `$ref` poisoning, `local` shapeless and `patternProperties` repair, no narrowing of pattern-only schemas, malformed `%` refs, integer float enums, `nullable` enums), `session-search` (immediate return on `settled`), `auto` (SSE keepalive leak/write-after-end, global `policy: 'never'`, bundled `git push -fu` and `git branch -df`, worker `load`/`unload` race), and `gallery` (permanent busy lock on RPC rejection)
- The Providers and Skills pages use the app's own colors for links, focus and errors, instead of a fixed blue and red ([#38](https://github.com/whit3rabbit/oh-my-bundsh/pull/38))
- A read-only task (`dispatch_task` or `/fork --ro`) can no longer change files through its shell after you widen the permissions of its session. `/permission` with a wider mode now fails there, and the task cannot ask for wider permissions for one command. To go on with write access, fork its session and widen the permissions of the fork ([#35](https://github.com/whit3rabbit/oh-my-bundsh/pull/35))
- Herdr no longer shows bundsh as idle for a moment between the end of a child agent, such as the `/review` reviewer, and its parent's reply. This could happen on a slow computer ([#29](https://github.com/whit3rabbit/oh-my-bundsh/pull/29))
- In Herdr, the terminal where bundsh runs no longer stops taking keys, Ctrl+C included, when you press Enter after Alt+[ or Alt+O. Enter and Ctrl+C also work right after Escape ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))
- Herdr gets the current state again after 5 seconds if it did not take it, and no longer shows an old one until the next change ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))
- The branch and commit menus of `/review` no longer run a `git` that a repository brings along. This could happen if your `PATH` had `.` or a folder inside the repository in it
- On the Skills page, you can allow the MCP servers and hooks of a plugin that you installed with "Skills & commands only". **Upgrade** asked about them, but "Allow everything" did nothing when the plugin had not changed, and the page said that it had worked. It now says whether the programs are allowed or blocked ([#34](https://github.com/whit3rabbit/oh-my-bundsh/pull/34))
- The engine is now `v0.4.0-rc.1-bun1.5.0-r4-privacy`. It no longer runs a `git`, a sandbox program or a browser opener that a repository brings along. This could happen if your `PATH` had `.` or a folder inside the repository in it

## [0.0.2] - 2026-12-27

The engine is the same as in 0.0.1.

### Fixed

- The Skills page shows that it is working. Installing, upgrading or enabling a Claude Code plugin can take several seconds while its programs start, and the page looked stuck ([#26](https://github.com/whit3rabbit/oh-my-bundsh/pull/26))
- The trash and the marketplace catalogs show dates in your own time zone. They could be one day off ([#26](https://github.com/whit3rabbit/oh-my-bundsh/pull/26))
- The description on npm says that bundsh opens a Web UI, not a terminal interface ([#27](https://github.com/whit3rabbit/oh-my-bundsh/pull/27))

## [0.0.1] - 2026-12-27

The first release, with engine `v0.4.0-rc.1-bun1.5.0-privacy`.

### Added

- One command to install it, `npm install -g bundsh`, for macOS, Linux with glibc and Windows
- 22 plugins, of which `auto` and `worktree` are off at first. The [README](https://github.com/whit3rabbit/oh-my-bundsh/tree/v0.0.1#included-plugins) says what each one does
- The engine's browser, on by default, and its Computer Use on macOS, off by default

[0.0.2]: https://github.com/whit3rabbit/oh-my-bundsh/compare/v0.0.1...v0.0.2
[0.0.1]: https://github.com/whit3rabbit/oh-my-bundsh/releases/tag/v0.0.1
