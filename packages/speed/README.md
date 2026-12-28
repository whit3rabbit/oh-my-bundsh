# @bundsh/speed

Shows beside the message box how fast the model writes, in tokens per second. It works with every model. With a local one, it tells you whether a model, a quantization or a setting is fast enough.

It is on by default. To turn it off, run `bundsh plugin disable speed` and restart `bundsh`.

## What it shows

| Shown | Meaning |
| --- | --- |
| `~38 tok/s` | The reply that is arriving, over the last 5 seconds. It appears after one second and changes twice a second |
| `42 tok/s` | The last reply, from its first token to its end, with the token count of the provider |

Point at it, or click it, for the model, the number of tokens, how long they took, and how long you waited for the first one. That wait is mostly the time that a local model needs to read the prompt.

A reply is one answer of the model. A turn with tool calls has several, and the time that the tools take does not count.

The engine's own number, below the message box, is the average of the whole session. The [Statistics tab](../stats) has every turn and step.

## Limits

- **`~` means estimated.** Providers count the tokens only at the end. Until then, 4 characters are one token, or 1.5 in Chinese, Japanese and Korean, corrected by the count of the reply before. After a reply, `~` stays if the provider sent no count, as some local servers do.
- **Thinking that the provider does not show** is left out where the provider says how many tokens it was. Otherwise the number is too high.
- A reply that came all at once, or has fewer than 5 tokens, is not measured. The one before it stays.
- The speed includes the network. It is what you get, not what the server could do.

## Privacy

Makes no network requests and saves nothing. It reads the events that the page already has.

## For developers

`src/meter.ts` measures, and `src/client` registers in the slot `conversation.input.right`. It follows the session's `eventSource`, not `useTrajectory`: that hook has the same numbers, but it keeps the whole Trajectory view up to date for as long as the session is open.

The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/meter.ts`, run `bun scripts/build-speed.ts`.

## Origin

Written for bundsh.
