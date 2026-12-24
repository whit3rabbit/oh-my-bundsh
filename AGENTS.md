# AGENTS.md

Oh My BunDSH is a launcher plus default plugins on top of a pinned release of `whit3rabbit/dsh-bun` (branch `privacy`). This repository holds no harness code.

## Where a change goes

- **Adds something the harness can do** (tool, command, service): a plugin here, in `packages/<name>`.
- **Changes how the harness works** (agent loop, tool selection, context, streaming, boot, Web UI, desktop): `dsh-bun`. Release it, then bump the pin here. Do not copy or patch engine code here.

## Map

| Path | npm name | Role |
| --- | --- | --- |
| `packages/launcher` | `bundsh` | The command. `upstream.json` pins the engine tag and file hashes |
| `packages/bundle` | `@bundsh/bundle` | `cordis.patch.yml` lists the plugins that are on by default |
| `packages/banner` | `@bundsh/banner` | Smallest working plugin. Copy it to start a new one |
| `tests/smoke.test.ts` | | Runs the launcher against the real engine |

## Commands

```sh
bun install
bun run bundsh setup   # once per pin, about 300 MB
bun run typecheck
bun test               # about 15 seconds
```

To test an unreleased engine, build it in `dsh-bun` and set `BUNDSH_DSH_BIN=/path/to/dsh-bun/dist/dsh-bun`.

## Rules

- **Privacy:** no telemetry, and no network request until the user invokes a feature that needs one. Never download plugins, models or language servers at startup.
- **Our bundle loads after the engine's privacy layer, so it can undo it.** Only insert rows, with ids that start with `bundsh-`. Never target an id the engine owns. If a feature needs that, raise it with the user.
- **The working directory is untrusted.** Keep the flags on the first line of `cli.ts`, the `package.json` that `setup` writes beside the engine, and `rg` beside the engine. Each stops a repository from running its own code at launch.
- **`bundsh setup` is the only launcher command that downloads**, and it must check the hash before a file is moved into place.
- **Plugins must not bundle `@deepseek-ai/*`.** Make them optional peers. The engine supplies the running copy, and a second copy breaks service identity.
- Packages ship TypeScript source. There is no build step, and never minify: the engine reads parameter names from function source.

## Add a plugin

1. Copy `packages/banner`, rename it, and keep `engines.dsh`, the optional peer, and the `./package.json` export (the launcher resolves it).
2. Add it to `dependencies` in `packages/bundle/package.json` and insert a row in `cordis.patch.yml`. Both are needed: the launcher links direct dependencies into the profile, which is the only place the compiled engine looks.
3. Check what it contacts and when, then add a test that uses it.

For third-party code, check the license first. Keep its license file and copyright notice in the package, and record the source URL and commit in its README.

## Bump the engine

1. Pick a release tag that ends in `-privacy`. Tags without it enable DeepSeek services.
2. Update `tag` and every `sha256` in `upstream.json`. List them with
   `gh release view <tag> -R whit3rabbit/dsh-bun --json assets --jq '.assets[] | "\(.name) \(.digest)"'`.
3. If the DSH version changed, update `engines.dsh` and the `@deepseek-ai/*` versions in each plugin. The engine skips a bundle whose range does not match and only prints a warning.
4. Run setup and the tests.
