# @bundsh/lsp

Three tools that use a real language server:

- `lsp`: where a symbol is defined, implemented or used, and what its type is.
- `lsp_diagnostics`: the errors and warnings in up to 20 files, such as type errors. It runs nothing. Not for Rust, see [Limits](#limits).
- `lsp_rename`: renames a symbol and every use of it. It shows the changes, and writes them only when the agent repeats the call with `apply: true`.

Before each question the plugin looks for files that changed since the last one and tells the servers. Most servers do not notice changes by themselves, and would answer from the old code.

## Languages

| Language | Server | You install |
| --- | --- | --- |
| TypeScript, JavaScript | TypeScript 7 | Nothing, it is included (about 30 MB) |
| Python | [Pyright](https://github.com/microsoft/pyright) | Nothing, it is included (about 20 MB) |
| Go | `gopls` | `gopls` and Go |
| C, C++, Objective-C | `clangd` | `clangd` |
| Rust | `rust-analyzer` | `rust-analyzer` and Cargo |

The others are used when they are on your `PATH` at startup. A server starts at the first question about one of its files.

To add another language, put its server under `config` for the `bundsh-lsp` row in your profile's `cordis.patch.yml`:

```yaml
- id: bundsh-lsp
  config:
    servers:
      zig:
        command: zls
        extensions: { '.zig': zig }
    disable: [clang]
```

`extensions` maps a file ending to the server's name for the language. `env`, `initializationOptions` and `configuration` are passed to the server. Set `emptyWhileLoading: true` if it answers "nothing found" until it has loaded the project. We have not tested any server that is missing from the table, `zls` included.

## Safety

Many servers run code from the project they read, and the project may be hostile.

- Every server, including your own, runs in the engine's sandbox. It can write only to its own directory in `~/.bundsh/lsp` and to the temporary directory, not to the project. For a rename it only proposes edits. The sandbox does not stop it from reading your files or using the network.
- The included settings turn off what we found to run project code or download files: build scripts, procedural macros and project-chosen compilers in Rust, new Go versions, type definitions for JavaScript, and the Python of a virtual environment in the project. The tests plant such commands in a project and check that none runs.
- Pyright runs the `python3` on your `PATH`, in the project directory, to list your installed packages.
- `lsp_rename` writes through the engine, under the session's permissions. It refuses the whole rename if a use is outside the project, or if an edit would replace anything but the old name.
- Servers are never taken from the project, nor from any `node_modules/.bin`.
- Adding a server yourself means trusting it with the projects you open. Some run project code by design: `ruby-lsp` loads the `Gemfile`, and `sourcekit-lsp` runs `Package.swift`.

## Limits

- Rust files are not checked for errors. `rust-analyzer` says "no errors" while it is still loading, and nothing tells the two apart. The tool says so and points to `cargo check`.
- `lsp_diagnostics` checks only the files it is given. JavaScript gets type errors only with `checkJs` or `// @ts-check`.
- `lsp_rename` leaves comments, strings and documents alone. Where a file exports the symbol to others under its old name, that name stays: `export { size }` becomes `export { length as size }`.
- A write that fails halfway through a rename leaves the earlier files changed. The error names them.
- In a directory with more than 200,000 files, such as a home directory, `lsp_diagnostics` and `lsp_rename` refuse, and `lsp` may answer from old code.
- Rust macros and code made by build scripts are not understood, because that code does not run.
- A `rust-toolchain.toml` is ignored. Your default toolchain is used.
- References can be incomplete without `tsconfig.json`, `jsconfig.json`, `go.mod` or `compile_commands.json`.
- Python packages are found in `.venv` and `venv` in the project, and in the Python on your `PATH`. For a virtual environment with another name, set `venvPath` and `venv` in `pyrightconfig.json`.
- Go modules that are not downloaded yet stay unknown.
- The project is the directory the session works in. One server handles each file ending.

## Origin

`src/pyright-server.ts` starts Pyright, which is unchanged, and works around two problems: it answered "find references" before it had listed the project's files, and it was slow on Bun.

`src/engine` is a copy of the `lsp`, `lsp-stdio` and `tool-lsp` packages of [dsh-bun](https://github.com/whit3rabbit/dsh-bun), under [their MIT license](src/engine/LICENSE), from the commit that `upstream/dsh-bun` points to. Only imports between them differ. Do not edit it: `bun scripts/copy-lsp.ts` writes it again, and a test compares the two.
