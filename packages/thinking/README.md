# @bundsh/thinking

Quick thinking-effort switching right from the chat composer, without shadowing the engine's built-in `/model` command or `ModelSelect` control.

## Features

- **`/effort [level | default | next | prev]`**: Host slash command to inspect or change the current model's thinking effort level. Running bare `/effort` in the Web UI opens an inline popup picker for the active model's advertised levels.
- **Inline composer control (`conversation.input.right`)**: A compact Codex-style thinking-effort slider popover beside the model selector with magnetic detents, damped drag glide, clickable scale ticks, a per-tier color palette (light/dark tuned), Max-tier flow animation, and `prefers-reduced-motion` support. Shift+click cycles to the next level immediately. Hidden when the active model does not advertise reasoning efforts.
- **Keyboard shortcut (`Ctrl+Shift+E`, or `Cmd+Shift+E` in a browser on macOS)**: Cycles through the active model's thinking effort levels (`thinking.cycle`). Rebindable in Settings → Shortcuts. In a browser on Linux the engine allows no such default, so set one there.

## How it works

All three surfaces share the engine's per-session `ctx.modelDirectories` store with built-in `/model` and `ModelSelect`, so changes stay in sync across the UI. Switching effort does not replace `conversation.input.model`, keeping Team controls, model search, and label slots intact.

Dragging previews locally and commits on release; the popover stays open while adjusting and closes on `Esc` or clicking outside.

For custom or local `llm-pi-ai` models, configure `reasoningEfforts` in Settings → Models to declare which levels the model supports.

## Attribution

The Codex-style effort slider styling, per-tier color ramp, and magnetic detent math in `src/client/` are adapted from [ZSQS88/dsh-model-switcher-pro](https://github.com/ZSQS88/dsh-model-switcher-pro) (commit `61ae64cee7894fda5bd5c71f2d55e3c308b209c6`, MIT; derivative of `youssefsiam38/dsh-plugins`). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Privacy

Makes no network requests.
