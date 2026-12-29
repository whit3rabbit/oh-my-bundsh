# @bundsh/thinking

Change how long the model thinks before it answers, without leaving the message box. Less is faster, more helps with hard problems.

| Control | What it does |
| --- | --- |
| Slider | A button beside the model selector shows the current level and opens a slider. Drag it, click a level, or use the arrow keys. Shift+click on the button goes to the next level at once |
| `/effort [level \| default \| next \| prev]` | Sets the level by name, goes back to the model's default, or goes one level up or down. `/effort` alone opens a list to choose from in the Web UI, and names the current and available levels elsewhere |
| Ctrl+Shift+E, or Cmd+Shift+E in a browser on macOS | Goes to the next level, and from the last to the first. Change the keys under **Settings → General → Keyboard shortcuts** ("Cycle thinking effort"). In a browser on Linux the engine allows no such default, so set one there |

It is on by default. To turn it off, run `bundsh plugin disable thinking` and restart `bundsh`.

## Behavior

- The levels are the ones that the current model offers. For a model without any, the slider is hidden and `/effort` says so.
- **A change also becomes the default for new sessions**, together with the current model, as it does in the engine's model selector. `/effort` in the session of a helper agent changes only that session.
- Dragging shows a preview and is saved when you let go. The slider stays open while you adjust it, and closes with Esc or a click outside.
- Each level has its own color, for light and dark. If your system asks for reduced motion, the animations are off.
- For a local or custom model, bundsh does not know the levels. Turn on **Reasoning levels** for it in **Settings → Models**, or **Reasoning** in **Settings → Providers**. Both add low, medium and high. Other levels go in the model's `reasoningEfforts` setting.

The plugin makes no network requests of its own.

## For developers

- The plugin adds a control to the slot `conversation.input.right` and the shortcut `thinking.cycle`. It does not replace the engine's `/model` command or its `ModelSelect` control (`conversation.input.model`).
- The slider, the list and the shortcut use the engine's `ctx.modelDirectories`, as `/model` and `ModelSelect` do, so all of them show the same level. `/effort` with a level runs on the host and changes the session's model selection there.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, run `bun scripts/build-thinking.ts`.

## Origin

The Codex-style slider, the color of each level, and the way the slider snaps to a level (in `src/client/`) are adapted from [ZSQS88/dsh-model-switcher-pro](https://github.com/ZSQS88/dsh-model-switcher-pro) (commit `61ae64cee7894fda5bd5c71f2d55e3c308b209c6`, MIT; derivative of `youssefsiam38/dsh-plugins`). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
