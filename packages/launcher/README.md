# bundsh

The `bundsh` command: it finds the engine, prepares the profile with the default plugins, and starts the Web UI.

```sh
npm install -g bundsh
bundsh
```

The [main README](https://github.com/whit3rabbit/oh-my-bundsh#readme) is the one to read. `scripts/pack-npm.ts` puts it in the npm package in place of this file.

| File | Role |
| --- | --- |
| `bin/bundsh.cjs` | What npm runs, under Node. Starts `src/cli.ts` with the Bun inside the engine |
| `src/cli.ts` | The commands. `bundsh help` lists them |
| `src/engine.ts` | Finds the engine, or downloads it for `bundsh setup` |
| `src/profile.ts` | Prepares the engine's profile in the state directory |
| `src/plugins.ts` | `bundsh plugin list`, `enable` and `disable` |
| `src/uninstall.ts` | `bundsh uninstall` |
| `upstream.json` | The pinned engine release, with a SHA-256 for each platform |

[Architecture](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/docs/architecture.md) explains what happens at start.
