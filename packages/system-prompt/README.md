# @bundsh/system-prompt

Shows the text that starts the system prompt, and lets you change it, under **Settings → System prompt**. **Reset to default** brings the original back.

The plugin is on by default and changes nothing until you save a text. To turn it off, run `bundsh plugin disable system-prompt` and restart `bundsh`. Your text is kept.

## The default

The engine starts with the opening of [pi](https://github.com/earendil-works/pi)'s default prompt and a line that names the model. The page always shows the text of the engine that you run. Your own text replaces both.

Tools, plan mode, MCP servers and the chosen mode add their own instructions after it. They are not on the page, and they stay when you change the text.

## Placeholders

| Placeholder | Becomes |
| --- | --- |
| `{{date}}` | Today's date, such as `2026-12-28 (Monday)`, in the time zone of the computer that runs `bundsh`. **Insert date** adds it |
| `{{model}}` | The model in use |

Everything else in braces is sent as you typed it.

You rarely need the date. Every mode except Minimal already tells the model the date with your messages, and most of them the time too.

## Where it applies

- **In all projects, and for child agents**, which start with the same text as the main agent. The persona of a mode or a child agent, such as the code reviewer's, follows your text.
- **Not in Chat and Minimal mode.** Each has a complete prompt of its own, which the engine lets nobody change.
- **From the next message, also in open sessions.** There the engine adds the new text to the conversation and says that it replaces the old one, which stays until the conversation is compacted. Providers that accept a system prompt only at the start get it as a reminder in a user message, which models may follow less strictly. For the full effect, start a new session. With `{{date}}`, the text is added again once after midnight.
- **An empty text** removes the opening. The prompt then starts with the instructions of the tools.

## Privacy

It contacts nothing. Your text goes to the model provider with every request, like the rest of the prompt, so do not put keys into it. The page reads one local address, which needs its sign-in: `GET /api/bundsh-system-prompt/default` returns the default text.

## For developers

- The text is `text` in the settings namespace `bundsh-system-prompt`. It is not set while the default is in use, so a newer engine can bring a better default.
- [src/index.ts](src/index.ts) changes two sections in the engine's `system-prompt/assemble` event: the opener, and the model line of the Agent and Legacy modes (`ptc` and `standard`). It knows that line by its text, which a test compares with the engine's.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-system-prompt.ts`.

## Origin

Written for bundsh.
