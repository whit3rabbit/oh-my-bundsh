# Changelog

What changes for people who use `bundsh`. The newest version is first, and the dates are those on npm (UTC). Changes that only matter to maintainers are in the [pull requests](https://github.com/whit3rabbit/oh-my-bundsh/pulls?q=is%3Apr+is%3Amerged).

## Unreleased

### Fixed

- Fixed cross-session sandbox escalation in `dispatch`: a model can no longer send `talk_to_session` to an `@`-mentioned session with a different writable root or execution host without your approval
- Fixed owner-only authorization on `sidebar` HTTP/WebSocket routes, blocked symlink escapes on upload/mkdir/create/rename, prevented ReDoS in `exclude` globs, confined `sidebar_open` when sandboxed, restricted temp archive permissions to `0600`, bounded `.git/shallow` reads, fixed UTF-16/UTF-32 newline detection, hardened Mermaid SVG sanitization and live diagram preservation, prevented bottom-terminal resets on locale change, and enforced strict HTML preview memory budgets
- Fixed `ghostty` shortcut forwarding in read-only terminals, added `Ctrl+2`, `Ctrl+/`, `Ctrl+^`, and `Ctrl+?` control chords, and allowed retrying after a transient chunk load failure
- Fixed `skills-manager` and `marketplace`: enforced workspace symlink boundaries in native skill discovery and details, rejected invalid skill names that could break skill loading, kept marketplace skills visible when disabling native roots, fixed Upgrade catalog refresh and approval upgrades, made trash moves atomic with `EXDEV`-only fallback, isolated per-plugin data folders by marketplace/plugin, created missing hook data directories, handled `PostToolUse` `continue: false`, fixed `ssh://` username validation, fixed unique IDs for nested external skills, and resolved client UI races and button/control bugs
- Fixed `debug` (`family()` engine isolation, non-object DAP frame crashes, full sandbox boundary checks, `settle()` abort handling, plugin disposal cleanup, secondary peer socket cleanup, canonical `trustedPath`), `lsp` (`node_modules/@*` symlink loops, server ID path traversal, semicolon-less `export` rename misclassification, inverted/past-EOL edits, `read-guard` ordering, workspace containment checks, `Changes.since()` recovery, sandbox runner resolution), and `tool-ast` (duplicate merged matches, rewrite bounds, `read-guard` ordering)
- Fixed `code-review` (origin gating on resumed reviewers, cleanup tracking on cancel/teardown, balanced JSON report extraction, safe link rendering, CRLF handling, temp-file cleanup), `compact` (reactive-to-full fallback, circuit breaker ordering, manual busy classification, overflow pruning retention, retry `llmStreamCall` flag, cache-prefix `reasoningEffort`, `<analysis>` stripping), and `herdr` (Windows pipe double-prefix, stale retries, permanent send-chain wedge, JSON-RPC error checks, external subagent tracking, inbox disposal/TTY guards)
- Fixed `model-switch` (clearing `reasoningEffort` via `settings.mutate`, `PlanReviewPanel` key/busy/dismiss rollback, plan re-entry prior tracking, session label cleanup and route re-registration, picker/settings race guards), `providers` (clearing `compat` on protocol change, keyless/apiKeyEnv edge cases, shipped model metadata stripping, live-shipped `discoverModels` inputs, mount-time revision capture, error isolation, custom tab counts/filtering), and `thinking` (skipping global default overwrite from subagents, exact `'auto'` effort match, preview/range/cycle/shortcut guards)
- Fixed `schema-compat` (sibling `$ref` poisoning, `local` shapeless and `patternProperties` repair, no narrowing of pattern-only schemas, malformed `%` refs, integer float enums, `nullable` enums), `session-search` (immediate return on `settled`), `auto` (SSE keepalive leak/write-after-end, global `policy: 'never'`, bundled `git push -fu` and `git branch -df`, worker `load`/`unload` race), and `gallery` (permanent busy lock on RPC rejection)
- Herdr no longer shows bundsh as idle for a moment between the end of a child agent, such as the `/review` reviewer, and its parent's reply. This could happen on a slow computer ([#29](https://github.com/whit3rabbit/oh-my-bundsh/pull/29))
- In Herdr, the terminal where bundsh runs no longer stops taking keys, Ctrl+C included, when you press Enter after Alt+[ or Alt+O. Enter and Ctrl+C also work right after Escape ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))
- Herdr gets the current state again after 5 seconds if it did not take it, and no longer shows an old one until the next change ([#30](https://github.com/whit3rabbit/oh-my-bundsh/pull/30))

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
