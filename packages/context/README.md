# @bundsh/context

A ring and a percentage beside the model picker that show how full the context is. Click it to see what fills it. It takes the place of the engine's ring below the message box.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="assets/popup-dark.png">
  <img src="assets/popup-light.png" width="460" alt="The popup above the message box. 30% of a 400K context is used. A bar and a list show the share of messages, MCP tools, system tools, system prompt, MCP server instructions, skills and memory files, then the autocompact buffer and the free space. The list of MCP tools is open, with the tokens of each.">
</picture>

Left of it stands [how fast the model writes](#speed), in tokens per second.

Both are on by default. To turn them off, run `bundsh plugin disable context` and restart `bundsh`. The engine's ring then comes back.

## The popup

- **The total** comes from the provider's last report, plus what was added since. The gauge is hidden until there is one.
- **The rows** are messages, MCP tools, system tools, system prompt, MCP server instructions, skills and memory files (`AGENTS.md`, `CLAUDE.md`). Empty ones are left out. They are estimates, by the engine's rule of four characters per token, scaled to add up to the total. Right after a compaction the total is itself an estimate, so rows that did not change can look larger until the next reply.
- **Deferred tools** are not in the context, so they have no percentage. They are listed only for a model that can load tools later. Every other model gets all tools at once.
- **The lists** name each MCP tool, memory file and skill, largest first.
- **A session that is not open in the engine** shows only the sums for messages, tools and system prompt, without the lists and the auto-compact choice.

## Auto-compact

The choice is the same setting as `/autocompact`, for all sessions, and comes from [`@bundsh/compact`](../compact). With that plugin off, the choice and the buffer are not there.

- **Auto** is the model's own window. The engine compacts at 80% of it, and at 400K at the latest, so with a window of 1M most of the buffer is space that is never used.
- Only windows that have an effect are offered: past its own threshold the engine compacts first.
- It cannot be changed here while `CLAUDE_CODE_AUTO_COMPACT_WINDOW`, `DISABLE_AUTO_COMPACT` or `DISABLE_COMPACT` is set.

## Speed

It works with every model. With a local one, it tells you whether a model, a quantization or a setting is fast enough.

| Shown | Meaning |
| --- | --- |
| `~38 tok/s` | The reply that is arriving, over the last 5 seconds. It appears after one second and changes twice a second |
| `42 tok/s` | The last reply, from its first token to its end, with the token count of the provider |

Point at it, click it or go to it with Tab for the model, the number of tokens, how long they took, and how long you waited for the first one. That wait is mostly the time that a local model needs to read the prompt.

A reply is one answer of the model. A turn with tool calls has several, and the time that the tools take does not count.

The engine's own number, below the message box, is the average of the whole session. The [Statistics tab](../session-info#statistics) has every turn and step.

- **`~` means estimated.** Providers count the tokens only at the end. Until then, 4 characters are one token, or 1.5 in Chinese, Japanese and Korean, corrected by the count of the reply before. After a reply, `~` stays if the provider sent no count, as some local servers do.
- **Thinking that the provider does not show** is left out where the provider says how many tokens it was. Otherwise the number is too high.
- A reply that came all at once, or has fewer than 5 tokens, is not measured. The one before it stays.
- The speed includes the network. It is what you get, not what the server could do.

## Privacy

Makes no network requests, except from the page to the engine that serves it. The speed is measured in the page, from events that it already has, and is not saved.

## For developers

`src/index.ts` sorts the messages of a session by the source that the engine recorded for each, and answers two routes for the signed-in owner: `GET /api/bundsh-context/usage` and `POST /api/bundsh-context/autocompact`. It sends counts and names, never the text of a message.

`src/client` registers in the engine's `conversation.composer.meter` slot, which removes the ring. An engine without that slot keeps its ring, and the gauge does not appear.

The speed does not need that slot. `src/meter.ts` measures it. It follows the session's `eventSource`, not `useTrajectory`: that hook has the same numbers, but it keeps the whole Trajectory view up to date for as long as the session is open.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/meter.ts`, run `bun scripts/build-context.ts`.
