# @bundsh/lsp

One tool, `lsp`, that asks a real language server where a symbol is defined, implemented or used, and what its type is. It only reads.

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

- Every server, including your own, runs in the engine's sandbox. It can write only to its own directory in `~/.bundsh/lsp` and to the temporary directory, not to the project. The sandbox does not stop it from reading your files or using the network.
- The included settings turn off what we found to run project code or download files: build scripts, procedural macros and project-chosen compilers in Rust, new Go versions, type definitions for JavaScript, and the Python of a virtual environment in the project. The tests plant such commands in a project and check that none runs.
- Pyright runs the `python3` on your `PATH`, in the project directory, to list your installed packages.
- Servers are never taken from the project, nor from any `node_modules/.bin`.
- Adding a server yourself means trusting it with the projects you open. Some run project code by design: `ruby-lsp` loads the `Gemfile`, and `sourcekit-lsp` runs `Package.swift`.

## Limits

- Rust macros and code made by build scripts are not understood, because that code does not run.
- A `rust-toolchain.toml` is ignored. Your default toolchain is used.
- References can be incomplete without `tsconfig.json`, `jsconfig.json`, `go.mod` or `compile_commands.json`.
- Python packages are found in `.venv` and `venv` in the project, and in the Python on your `PATH`. For a virtual environment with another name, set `venvPath` and `venv` in `pyrightconfig.json`.
- Go modules that are not downloaded yet stay unknown.
- The project is the directory the session works in. One server handles each file ending.

## Origin

`src/pyright-server.ts` starts Pyright, which is unchanged, and works around two problems: it answered "find references" before it had listed the project's files, and it was slow on Bun.

`src/engine` is a copy of the `lsp`, `lsp-stdio` and `tool-lsp` packages of [dsh-bun](https://github.com/whit3rabbit/dsh-bun), under [their MIT license](src/engine/LICENSE), from the commit that `upstream/dsh-bun` points to. Only imports between them differ. Do not edit it: `bun scripts/copy-lsp.ts` writes it again, and a test compares the two.
