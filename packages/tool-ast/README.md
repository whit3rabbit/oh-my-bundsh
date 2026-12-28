# @bundsh/tool-ast

Lets the agent search and rewrite code by syntax instead of text, so one edit can update every matching call. It uses [ast-grep](https://ast-grep.github.io), which is included.

- `ast_grep` finds code that matches a pattern, such as `console.log($$$ARGS)`.
- `ast_edit` rewrites every match, such as `foo($A, $B)` to `foo($B, $A)`. It previews unless the call says `apply: true`.

It is on by default. To turn it off, run `bundsh plugin disable tool-ast` and restart `bundsh`.

## Behavior

- Both run on this machine only. A call that targets a remote execution host is refused.
- ast-grep never reads the `sgconfig.yml` of the project, because that file can name native libraries to load. Custom languages therefore do not work.
- ast-grep only proposes changes. Files are written through the engine, so its sandbox applies. With [read-guard](../read-guard) on, it still changes files the agent has not read, because it reads them itself. A file that changes before it is written is refused.
- Every new file is worked out before the first is written, and a read-only session is refused then. Each file is checked again right before its own write, so a call can still stop halfway. The error names the files already written.
- A match inside another match is left out of the edit and reported.
- `ast_edit` refuses to change a file larger than 10 MB.

## Settings

Set these under `config` for the `bundsh-tool-ast` row in your profile's `cordis.patch.yml`.

| Name | Default | Limits |
| --- | --- | --- |
| `maxMatches` | 100 | Matches or replacements shown for one call |
| `maxTextBytes` | 2000 | Bytes shown of one match |
| `maxResultBytes` | 65536 | Bytes shown for one call |
| `maxFiles` | 200 | Files one `ast_edit` call may change. With more, it refuses the whole call, a preview too |
| `timeoutMs` | 30000 | Time for one call, in milliseconds |

## The ast-grep executable

It comes from the npm package for your platform (`@ast-grep/cli-<platform>`, about 55 MB, twice that on Windows). `@ast-grep/cli` is not used, because it needs an install script. All platform packages must have the same version.

## Origin

Derived from [hy-sde/dsh-tool-ast](https://github.com/hy-sde/dsh-tool-ast) at commit `fd7c28f83a22ff3fef4eba15d1312b410aff40cb`, itself a port of [oh-my-pi](https://github.com/can1357/oh-my-pi). Both are MIT. See [LICENSE](LICENSE) and [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md), which are the original files.

Changed here: DSH 0.4 APIs, ast-grep 0.51.4 instead of 0.45.1, the project's configuration is ignored, paths that start with a dash are safe, rewrites work on bytes (a BOM is kept), nested matches no longer corrupt the file, previews show each change, ast-grep's warnings reach the model, and a preview does not mark a file as read.
