# @bundsh/lsp

Lets the agent jump to definitions and references, find type errors, and rename a symbol everywhere, with real language servers. TypeScript, JavaScript and Python work at once. Other languages need their server installed.

| Tool | What it does |
| --- | --- |
| `lsp` | Finds where a symbol is defined, implemented or used, and what its type is |
| `lsp_diagnostics` | Reports the errors and warnings in up to 20 files, such as type errors. It runs nothing. Not for Rust, see [Limits](#limits) |
| `lsp_rename` | Renames a symbol and every use of it. It shows the changes, and writes them only when the agent repeats the call with `apply: true` |

| Command | What it does |
| --- | --- |
| `/lsp` or `/lsp status` | Lists the servers that are ready, those that are missing or disabled and why, and the opt-in ones |
| `/lsp check <file>` | Shows which server handles a file, or why none does |
| `/lsp reload` | Reads the `lsp` config files again and looks for the servers again, without a restart |

It is on by default. To turn it off, run `bundsh plugin disable lsp` and restart `bundsh`.

Before each question the plugin looks for files that changed since the last one and tells the servers. Most servers do not notice changes by themselves, and would answer from the old code.

## Languages

| Language | Server | Default | You install |
| --- | --- | --- | --- |
| TypeScript, JavaScript | TypeScript 7 | On | Nothing, it is included (about 30 MB) |
| Python | [Pyright](https://github.com/microsoft/pyright) | On | Nothing, it is included (about 20 MB) |
| Go | `gopls` | On | `gopls` and Go |
| C, C++, Objective-C | `clangd` | On | `clangd` |
| Rust | `rust-analyzer` | On | `rust-analyzer` and Cargo |
| Zig | `zls` | On | `zls` |
| Markdown | `marksman` | On | `marksman` |
| Gleam | `gleam lsp` | On | `gleam` |
| Odin | `ols` | On | `ols` |
| Terraform | `terraform-ls` | On | `terraform-ls` |
| Nix | `nil` | On | `nil` |

43 more presets are off. To use one, install its server and set `disabled: false` for it in `~/.bundsh/lsp.json`, see [Configuration](#configuration):

| Category | Presets |
| --- | --- |
| TypeScript / JS / Web | `typescript-language-server`, `denols` (`DENO_DIR` confined, update check off), `biome`, `eslint`, `vscode-html-language-server`, `vscode-css-language-server`, `vscode-json-language-server`, `tailwindcss`, `svelte`, `vue-language-server`, `astro`, `emmet-language-server`, `graphql`, `prismals` |
| Python | `ty`, `basedpyright`, `ruff` (`RUFF_CACHE_DIR` confined), `pylsp` |
| JVM / Systems / Functional | `jdtls` (`-data` confined), `kotlin-lsp`, `metals` (`isHttpEnabled: false`), `hls`, `ocamllsp`, `elixirls` (`fetchDeps: false`), `expert`, `erlangls`, `omnisharp`, `dartls`, `sourcekit-lsp` (`--scratch-path` and `--generated-files-path` confined), `nixd`, `tlaplus` |
| Ruby / PHP | `ruby-lsp` (uses an empty sandbox `Gemfile` inside `~/.bundsh/lsp/ruby-lsp/` so it indexes workspace `.rb` files without running the repository's `Gemfile` or contacting `rubygems.org`), `solargraph`, `rubocop`, `intelephense`, `phpactor` |
| Scripting / Config / Docs | `lua` (`lua-language-server`), `yaml` (`yaml-language-server`), `bash` (`bash-language-server`), `docker` (`docker-langserver`), `helm-ls`, `texlab`, `vimls` |

That covers all 54 stdio LSP presets from `oh-my-pi` (11 on by default + 43 opt-in; `swiftlint` is omitted because it is a JSON CLI linter rather than an LSP server).

Servers that are on by default activate automatically when found on your `PATH` (at startup or on `/lsp reload`). Missing default binaries stay quiet until you run `/lsp status` or ask about one of their files. A server process starts lazily on the first question about one of its files.

## Configuration

Config files are read from the state directory, which is `~/.bundsh` unless `BUNDSH_HOME` names another. Each one overrides those before it:

`.lsp.yml` → `lsp.yml` → `.lsp.yaml` → `lsp.yaml` → `.lsp.json` → `lsp.json` → `cordis.patch.yml` (`bundsh-lsp` row)

Both wrapped (`{ servers: { ... }, disable: [...] }`) and flat (`{ my-server: { ... } }`) JSON/YAML shapes are accepted. Overrides merge onto built-in defaults, and `initializationOptions`/`initOptions` and `configuration`/`settings` do so at every level (lists are replaced), so tweaking one field does not wipe out sibling safety settings like Rust's `cargo.buildScripts.enable: false`. `env` is merged by name, which keeps `RUSTC_WRAPPER=""`. `args` and the file extensions are replaced.

One server handles each file extension. A server that you configure takes its extensions from the built-in one. For example, `ruff` below replaces Pyright for Python files. Ruff is a linter, so the agent then loses definitions, references and renames in Python. `/lsp check <file>` shows which server won.

Example `~/.bundsh/lsp.json`:

```json
{
  "servers": {
    "ruff": { "disabled": false },
    "clang": { "disabled": true },
    "my-lsp": {
      "command": "my-lsp-server",
      "args": ["--stdio"],
      "fileTypes": [".xyz"],
      "rootMarkers": [".xyz-project", ".git"]
    }
  }
}
```

Example `~/.bundsh/lsp.yaml` (flat form):

```yaml
zls:
  args: ["--enable-debug-log"]
rust-analyzer:
  initOptions:
    checkOnSave: false
```

Compatible field aliases accepted:

- `extensions` or `extensionToLanguage` (extension to languageId map), or `fileTypes` (array of extensions) with optional `languageId`
- `initializationOptions` or `initOptions`
- `configuration` or `settings`
- `disabled: true` / `disabled: false` (in addition to top-level `disable: [...]`)
- `rootMarkers` (files or one-level globs like `*.cabal`, shown in `/lsp status` and `/lsp check`)
- `emptyWhileLoading: true` if a server answers "nothing found" until it finishes loading
- `network: 'none' | 'inherit'` (defaults to `'none'`; engines that support `SandboxPolicy.network` block outbound network access while keeping Unix sockets usable, and `inherit` opts a server out)

The built-in servers have short names, and these aliases mean the same server, unless you give the alias another `command`:

| Name | Alias | Name | Alias |
| --- | --- | --- | --- |
| `typescript` | `typescript-native` | `odin` | `ols` |
| `python` | `pyright` | `terraform` | `terraformls` |
| `go` | `gopls` | `nix` | `nil` |
| `clang` | `clangd` | `lua` | `lua-language-server` |
| `rust` | `rust-analyzer` | `bash` | `bashls` |
| `zig` | `zls` | `yaml` | `yamlls` |
| `markdown` | `marksman` | `docker` | `dockerls` |

You can also set `servers` and `disable` under `config` for the `bundsh-lsp` row in your profile's `cordis.patch.yml`. It overrides the config files. `/lsp reload` does not read it again.

When a file has no active server, `lsp` errors include the reason when a configured server owns that extension (for example `"zls" not found on PATH`, `disabled by config`, or `disabled by default (enable in lsp.json)`).

## Safety

Many servers run code from the project they read, and the project may be hostile.

- Every server, including your own, runs in the engine's sandbox. It can write only to its own directory in `~/.bundsh/lsp/<id>` (with `XDG_CACHE_HOME`, `XDG_DATA_HOME`, and `XDG_STATE_HOME` pointed at `cache/`, `data/`, and `state/` inside it) and to the temporary directory, not to the project. For a rename it only proposes edits. On `dsh-bun` releases that support `SandboxPolicy.network` and `denyReadPaths`, servers also run with `network: 'none'` (overridable per server with `network: 'inherit'`) and cannot read common credential paths (`~/.ssh`, `~/.aws`, `~/.gnupg`, `~/.kube`, `~/.config/gcloud`, `~/.azure`, `~/.config/gh`, `~/.docker/config.json`, `~/.netrc`, `~/.npmrc`, `~/.pypirc`, and `.credentials.yaml`, `credentials` and `credentials.json` in the state directory). Older engines enforce writes only, and Landlock/Windows report `partial` for those fields.
- Servers do not get environment variables whose name contains `KEY`, `PASSWORD`, `SECRET` or `TOKEN`, unless you set them in the server's `env`.
- Your config files are read only from the state directory (`~/.bundsh`), never from untrusted repositories or `~/lsp.*`.
- The included settings turn off what we found to run project code or download files: build scripts, procedural macros and project-chosen compilers in Rust, new Go versions, type definitions for JavaScript, and the Python of a virtual environment in the project. For TypeScript, Python, Go, C and Rust, the tests plant such commands in a project and check that none runs. The other servers that are on by default have no such test.
- Pyright runs the `python3` on your `PATH`, in the project directory, to list your installed packages.
- `lsp_rename` writes through the engine, under the session's permissions. It refuses the whole rename if a use is outside the project, or if an edit would replace anything but the old name.
- Servers are never taken from the project, nor from any `node_modules/.bin`.
- Adding or enabling a server yourself means trusting it with the projects you open. Some run project code by design: `eslint` loads the project's `eslint.config.js`, and `sourcekit-lsp` runs `Package.swift`.

## Limits

- Rust files are not checked for errors. `rust-analyzer` says "no errors" while it is still loading, and nothing tells the two apart. The tool says so and points to `cargo check`. The same goes for `ruby-lsp`, and for any server that you give `emptyWhileLoading: true`.
- `lsp_diagnostics` shows at most 100 problems for one call, and gives up on a file after 30 seconds.
- `lsp_rename` changes at most 200 files, of up to 10 MB each, and shows the first 100 changed lines.
- `lsp_diagnostics` checks only the files it is given. JavaScript gets type errors only with `checkJs` or `// @ts-check`.
- `lsp_rename` leaves comments, strings and documents alone. Where a file exports the symbol to others under its old name, that name stays: `export { size }` becomes `export { length as size }`.
- A write that fails halfway through a rename leaves the earlier files changed. The error names them.
- In a directory with more than 200,000 files, such as a home directory, `lsp_diagnostics` and `lsp_rename` refuse, and `lsp` may answer from old code.
- Rust macros and code made by build scripts are not understood, because that code does not run.
- A `rust-toolchain.toml` is ignored. Your default toolchain is used.
- References can be incomplete without `tsconfig.json`, `jsconfig.json`, `go.mod` or `compile_commands.json`.
- Python packages are found in `.venv` and `venv` in the project, and in the Python on your `PATH`. For a virtual environment with another name, set `venvPath` and `venv` in `pyrightconfig.json`.
- Go modules that are not downloaded yet stay unknown.
- On macOS, `sourcekit-lsp` relies on `sourcekitd.framework` XPC, which macOS Seatbelt blocks inside `ctx.sandbox.confine` (`SOURCEKITD FATAL ERROR: Service is invalid`). On Linux it uses in-process `libsourcekitdInProc.so`.
- The project is the directory the session works in.

## Origin

`src/pyright-server.ts` starts Pyright, which is unchanged, and works around two problems: it answered "find references" before it had listed the project's files, and it was slow on Bun.

`src/engine` is a copy of the `lsp`, `lsp-stdio` and `tool-lsp` packages of [dsh-bun](https://github.com/whit3rabbit/dsh-bun), under [their MIT license](src/engine/LICENSE), from the commit that `upstream/dsh-bun` points to. Only imports between them differ. Do not edit it: `bun scripts/copy-lsp.ts` writes it again, and a test compares the two.
