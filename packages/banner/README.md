# @bundsh/banner

Prints the version of the plugins in the terminal when `bundsh` starts, and does nothing else. It is also the smallest working plugin, to copy when you write your own.

```text
bundsh plugins <version>
```

It is on by default and has no commands, tools or settings. To turn it off, run `bundsh plugin disable banner` and restart `bundsh`.

The line goes to stderr, because stdout can carry a reply or a protocol. In an npm install the version is that of `bundsh`. In a clone it is the one in this package's `package.json`.

It contacts nothing and stores nothing.

## Start your own plugin from it

| File | What it is for |
| --- | --- |
| [src/index.ts](src/index.ts) | The plugin: a `name`, and an `apply(ctx)` that runs when it starts |
| [index.js](index.js) | Re-exports `src`. The engine loads this file |
| [package.json](package.json) | The description that `bundsh plugin list` shows, and the engine versions it works with (`engines.dsh`) |
| [locale/en.json](locale/en.json), [icon.svg](icon.svg), [preview.svg](preview.svg) | The title, explanation, icon and picture on the **Plugins** page |

### Outside this repository

1. Copy this folder, for example to `../my-plugin`. Change `name` in `package.json` and in `src/index.ts` to `my-plugin`, and the text that it prints.
2. Create `cordis.patch.yml` beside `package.json`. Without this file and the next step, the package is installed but never started:

   ```yaml
   - insert:
       - id: my-plugin
         name: my-plugin
   ```

3. Name the file in `package.json`, and add it to `files` if you publish the package:

   ```json
   "dsh": { "bundle": { "patch": "./cordis.patch.yml" } }
   ```

4. Add it, which downloads its dependencies from npm, and restart `bundsh`:

   ```sh
   bundsh plugin add ../my-plugin
   ```

### In this repository

[Add a plugin](../../AGENTS.md#add-a-plugin) has the steps, and [Architecture](../../docs/architecture.md) explains what belongs in a plugin. The rules are checked by [tests/plugins.test.ts](../../tests/plugins.test.ts), and [tests/banner.test.ts](../../tests/banner.test.ts) shows how to test a plugin in the real engine.
