# Oh My BunDSH

A coding agent with useful plugins already turned on, private by default. Built on DeepSeek Harness and Bun.

It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) and adds its own plugins. You choose the model provider. No DeepSeek account is needed.

> **Early.** The launcher and the first plugins work. Nothing is on npm yet.

## Run it

You need [Bun](https://bun.sh) 1.5 or newer.

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run engine:build
bun run bundsh
```

`engine:build` fetches the dsh-bun submodule and compiles it. Allow about 4 GB of disk space. Then open the printed URL and add a provider in **Settings > Models**: a local server such as Ollama or LM Studio, a gateway such as OpenRouter, or a hosted service.

To skip the build, use the last dsh-bun release instead. It is a 300 MB download, checked by SHA-256, and it lacks terminals, image attachments and Office previews:

```sh
./packages/launcher/src/cli.ts setup
./packages/launcher/src/cli.ts
```

| Command | What it does |
| --- | --- |
| `bundsh setup` | Download and verify the released engine |
| `bundsh` | Start the Web UI. `bundsh --help` lists its options |
| `bundsh plugin list` | Show the included plugins and whether each is on |
| `bundsh plugin enable <name>`, `disable <name>` | Turn an included plugin on or off |
| `bundsh plugin add <package>` | Add your own plugin |
| `bundsh help` | Show the launcher's commands and settings |

Sessions, settings and keys stay in `~/.bundsh`, separate from any `~/.dsh`. Set `BUNDSH_HOME` to move them.

The agent can run commands and read your files. Read the engine's [safety notes](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.md) first.

## Included plugins

All of them except `auto` are on from the first start. `bundsh setup` asks no questions.

| Plugin | Adds |
| --- | --- |
| [auto](packages/auto/README.md) | `/auto`: a small model on your own GPU judges every tool call. It asks before one destroys something, and approves harmless requests to leave the sandbox. Off, and experimental. `bundsh plugin enable auto` turns it on |
| [code-review](packages/code-review/README.md) | `/review`: a separate agent that cannot change files reviews your changes |
| [compact](packages/compact/README.md) | `/compact [instructions]` and `/autocompact`: structured 9-section conversation compaction, reactive tail retention, guard rails, and `PreCompact`/`PostCompact` hooks |
| [debug](packages/debug/README.md) | `debug`: run a program in a real debugger, in the sandbox. For Python, Go, JavaScript, Ruby and compiled programs, once you have installed a debugger for them |
| [gallery](packages/gallery/README.md) | Shows all of these on the **Plugins** page of the Web UI, each with an explanation, a picture and a switch |
| [herdr](packages/herdr/README.md) | Shows in [Herdr](https://herdr.dev) whether bundsh is idle, working or waiting for you, and takes messages from you and other agents there. Does nothing elsewhere |
| [lsp](packages/lsp/README.md) | `lsp`, `lsp_diagnostics` and `lsp_rename`: jump to definitions and references, find type errors, and rename a symbol everywhere. TypeScript and Python work at once; Go, C, C++ and Rust need their language server installed |
| [marketplace](packages/marketplace/README.md) | `/marketplace` and `/skills`: install Claude Code plugins and skills from Git repositories, and switch any skill off. You approve MCP servers and hooks before they run |
| [providers](packages/providers/README.md) | About 90 local servers, gateways and hosted services to pick by name on the Models page |
| [schema-compat](packages/schema-compat/README.md) | Adapts tool schemas to what Kimi, Gemini, OpenAI and local servers accept, so that one MCP tool cannot fail every request |
| [tool-ast](packages/tool-ast/README.md) | `ast_grep` and `ast_edit`: search and rewrite code by syntax instead of text |

To turn one on or off, open **Plugins** in the Web UI and use its switch under **Oh My BunDSH**. It applies at once.

Or do it in a terminal, then restart `bundsh`. From a clone, write `bun run bundsh` instead of `bundsh`:

```sh
bundsh plugin disable tool-ast
```

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings.

These go online when you use them: `bundsh setup`, `bundsh plugin`, `/marketplace`, `/skills add` and `update`, `/auto setup`, your model provider, web search and web fetch. An MCP server that you allowed, or added yourself, starts with `bundsh` and may go online then. The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

## How it fits together

| Project | Role |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | The original agent harness |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun port. Its `privacy` branch is our engine, included as a submodule. Core changes go there |
| oh-my-bundsh | Launcher and default plugins |

[Architecture](docs/architecture.md) explains the layers, what happens at start, and where state lives.

## Known limits

- The interface is the Web UI. There is no terminal UI yet.
- The dsh-bun desktop app does not load these plugins.
- Tested on Apple silicon only. Releases for Intel Mac, Linux x64 and Windows x64 are pinned but untested. ARM Linux has no release executable.
- On macOS, startup prints a warning that the `cua-macos` computer-use helper is missing. It comes from the engine and is harmless.

## License

[MIT](LICENSE), except [code-review](packages/code-review/README.md#origin), which is Apache-2.0. The engine and its dependencies have [their own notices](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md). This is an unofficial community project, not affiliated with DeepSeek.
