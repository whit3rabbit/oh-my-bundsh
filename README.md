# Oh My BunDSH

A coding agent with useful plugins already turned on, private by default. Built on DeepSeek Harness and Bun.

It runs the [privacy edition of dsh-bun](https://github.com/whit3rabbit/dsh-bun/tree/privacy) and adds its own plugins. You choose the model provider. No DeepSeek account is needed.

> **Early foundation.** The launcher works. The only bundled plugin so far prints a version line. Nothing is on npm yet.

## Run it

You need [Bun](https://bun.sh) 1.5 or newer.

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run bundsh setup
bun run bundsh
```

`setup` downloads about 300 MB from the pinned dsh-bun release and checks each file's SHA-256. Then open the printed URL and add a provider in **Settings > Models**.

| Command | What it does |
| --- | --- |
| `bundsh setup` | Download and verify the engine |
| `bundsh` | Start the Web UI. `bundsh --help` lists its options |
| `bundsh plugin add <package>` | Add your own plugin |
| `bundsh help` | Show the launcher's commands and settings |

Sessions, settings and keys stay in `~/.bundsh`, separate from any `~/.dsh`. Set `BUNDSH_HOME` to move them.

The agent can run commands and read your files. Read the engine's [safety notes](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.md) first.

## Network use

Starting `bundsh` makes no outside requests in our test, which watches the first 12 seconds through a recording proxy. The proxy cannot see a connection that ignores proxy settings.

These go online when you use them: `bundsh setup`, `bundsh plugin`, your model provider, web search and web fetch. The engine's [privacy record](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) has the details.

## How it fits together

| Project | Role |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | The original agent harness |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun port. Its `privacy` branch is our engine, and core changes go there |
| oh-my-bundsh | Launcher and default plugins |

## Known limits

- The interface is the Web UI. There is no terminal UI yet.
- Terminals, image attachments and Office previews do not work. dsh-bun's single executable leaves out the native modules they need.
- The dsh-bun desktop app does not load these plugins.
- Tested on Apple silicon only. Intel Mac, Linux x64 and Windows x64 are pinned but untested. ARM Linux has no executable.
- On macOS, startup prints a warning that the `cua-macos` computer-use helper is missing. It comes from the engine and is harmless.

## License

[MIT](LICENSE). The engine and its dependencies have [their own notices](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md). This is an unofficial community project, not affiliated with DeepSeek.
