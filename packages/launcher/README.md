# bundsh

The `bundsh` command: it finds the engine, prepares the profile with the default plugins, and starts the Web UI, in the browser or with `bundsh desktop` in a window of its own.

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
| `src/programs.ts` | Says after `plugin enable` which programs of a plugin are missing. It never starts or installs one |
| `src/desktop.ts` | `bundsh desktop`: opens the engine's window around this launcher, and makes its icon |
| `src/uninstall.ts` | `bundsh uninstall` |
| `src/installation.ts` | Which command updates or removes this bundsh: npm, Homebrew, Docker or a clone |
| `upstream.json` | The pinned engine release, with a SHA-256 of the engine and of the window for each platform. Linux on ARM has no window |

Of its own commands, only `bundsh setup` downloads anything, and it checks the SHA-256 before it unpacks the engine. `bundsh plugin add` goes to the engine, which downloads the package that you name.

[Architecture](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/docs/architecture.md) explains what happens at start.
