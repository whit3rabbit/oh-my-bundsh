# @bundsh/genui

Lets the model answer with cards that you can use: charts, comparison tables, and small calculators whose numbers follow a slider.

It is off by default. To turn it on, run this and restart `bundsh`:

```sh
bundsh plugin enable genui
```

Then ask for one ("compare these plans for my team size, as a card"), or start a message with `/ui-cards`. The model also picks a card by itself when it fits.

## What a card can do

- **Show** text, badges, lists, tables, and bar, line, area, pie, donut and scatter charts. **Show data** below a chart opens its numbers as a table.
- **Calculate.** Sliders, dropdowns, checkboxes and text fields change the numbers and charts on the card at once, on your computer, without asking the model again.
- **Write to the message box.** A button can put a question there, after anything you have typed. Only you send it.

**Source** shows what the model wrote. If a part is missing or a card cannot be drawn, **Ask for a repair** writes the request into the message box.

## What it costs

| | Tokens |
| --- | --- |
| A line in the list of skills, in every session | about 55 |
| The instructions, once in a session where the model draws a card | about 850 |
| One card | about 80 to 310 |

Counted with the tokenizers of Qwen 2.5, GLM-4 and OLMo 2. Other models differ a little. With the plugin off, it costs nothing.

## Limits

- What you set on a card is forgotten when you reload the page.
- There are no pictures, so that a card cannot load anything from the internet.
- Without the Web UI, and with the plugin off, a card is a block of readable source.
- Small models make mistakes in larger calculators. The repair button is for these.

## Safety and privacy

A card can come from text that the model read, so it is treated as untrusted:

- It is drawn in a frame that says "Card made by the model", which it cannot leave.
- It runs no script. It chooses from a fixed list of components, colors and sizes, and all its text is shown as text.
- It can do nothing without your click. A link opens only `http` and `https` addresses, and shows the address when you point at it.
- What a button writes into the message box has no invisible characters, which could carry instructions that you did not see. Only those that emoji and scripts such as Persian need stay.
- It is calculated in a worker, away from the page. One that takes longer than a second is stopped, and you see its source.

Makes no network requests, except from the page to the engine that serves it, at the first card.

## For developers

The language is [OpenUI Lang](https://github.com/thesysdev/openui), read by [genui](https://github.com/whit3rabbit/genui) in WebAssembly. genui says what to draw, and `src/client/views.tsx` and `chart.tsx` draw it in the engine's slot for code blocks, `conversation.chat.markdown.fence`.

- `skill.md` is what the model reads. Keep it short: a test limits its length, and checks its example and its list of components.
- `src/vendor` is a copy, see [the notices](THIRD-PARTY-NOTICES.md). genui is not on npm. To update it, build its WebAssembly file in a checkout and run `bun scripts/copy-genui.ts <path of the checkout>`.
- After a change there or in `src/client`, run `bun scripts/build-genui.ts`. Browsers cannot load TypeScript, so its build is committed in `lib`.
