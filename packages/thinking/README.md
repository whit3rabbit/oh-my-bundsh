# @bundsh/thinking

Quick thinking-effort switching right from the chat composer, without shadowing the engine's built-in `/model` command or `ModelSelect` control.

## Features

- **`/effort [level | default | next | prev]`**: Host slash command to inspect or change the current model's thinking effort level. Running bare `/effort` in the Web UI opens an inline popup picker for the active model's advertised levels.
- **Inline composer control (`conversation.input.right`)**: A compact 1-click thinking-effort dropdown beside the model selector. Shift+click cycles to the next level immediately. Hidden when the active model does not advertise reasoning efforts.
- **Keyboard shortcut (`Ctrl+Shift+E`)**: Cycles through the active model's thinking effort levels (`thinking.cycle`). Rebindable in Settings → Shortcuts.

## How it works

All three surfaces share the engine's per-session `ctx.modelDirectories` store with built-in `/model` and `ModelSelect`, so changes stay in sync across the UI. Switching effort does not replace `conversation.input.model`, keeping Team controls, model search, and label slots intact.

For custom or local `llm-pi-ai` models, configure `reasoningEfforts` in Settings → Models to declare which levels the model supports.

## Privacy

Makes no network requests.
