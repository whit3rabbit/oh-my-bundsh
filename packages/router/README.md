# @bundsh/router

Smart routes: combine models of several providers into a route, and choose it in the model menu like one model. The route sends each message to a model that fits how demanding it is, and another model takes over when one fails.

The plugin is on by default and does nothing until you make a route. To turn it off, run `bundsh plugin disable router` and restart `bundsh`.

## Make a route

1. Set up your providers under **Settings → Providers**, custom ones included.
2. Open **Settings → Smart routes**, type a name and choose **Add route**.
3. Add models to the levels. The first model of a level is used, and the ones below it are its substitutes.
4. Choose the route in the model menu. It also works in [Model switch](../model-switch), for example only for subagents.

You do not have to fill every level. An empty level uses the next harder one, then an easier one. Models in a single level make a plain list of substitutes.

You can still choose any model directly. A route changes nothing for sessions that do not use it.

## How a message gets its level

| Level | Examples |
| --- | --- |
| Simple | "What is a closure?", "Fix the typo in the title" |
| Normal | "Implement the export", and every message that says little about its difficulty |
| Hard | "Refactor the parser", "Debug this" with a stack trace, a long list of points about several files |

- **Only your newest message counts**, up to its first 20,000 characters. The plugin looks for words, stack traces, code, file names and lists. It asks no model.
- **The words are English.** In other languages only the other signs count, so most messages are normal.
- **The model stays the same while the agent works on a message**, unless it fails.
- **A session goes up a level at once, and down only after three easier messages in a row.** "Yes, go on" keeps the level.
- **Too long or with images:** models that cannot hold the conversation are passed over, and models that read images go first if there are any.

## When a model fails

The next model takes over before you see anything if a provider reports a rate limit, a used-up quota or too few credits, a refused key, an unknown or retired model, or a server or network error. The failed one then rests: 30 seconds after a server or network error, a minute after a rate limit, 10 minutes after the others, or as long as the provider says, up to an hour. After a refused key, all models of that provider rest. After a used-up quota only that model rests, because many quotas belong to one model and most providers do not say which kind it was. The exception is a DeepSeek account that you signed in to: when its quota is used up, all its models rest. If all models of a route rest, they are tried anyway.

Another model is **not** asked when a provider refuses the content, also when moderation flags your message, when the request itself is wrong, or when you stop the agent. If a provider says that the conversation is too long, only a larger model takes over, and without one the engine compacts the conversation. If the connection breaks in the middle of an answer, the engine repeats that step, and the route then uses another model.

## What you see

- **A label beside the model menu** names the model that answers. Point at it to see why. It is orange when another model failed before it.
- **A message when a switch loses a cache.** Many providers charge less for the part of a conversation that they have cached. A new model has to read all of it at full price. The message comes with the switch, not before it, and only if the earlier provider reported a cache.

## Limits

- **Statistics and the model name of a session show the route**, not the model behind it, because the engine records what you chose.
- The engine compacts a conversation by the largest model of the route. Smaller models are passed over once it is too long for them, so do not mix very different sizes. The page tells you when you do.
- A thinking effort is set for each model on the page. The `/effort` control does not appear for a route.
- Many providers report a flagged message with the same status as a refused key, 403. The plugin knows the wording of OpenRouter, OpenAI and xAI. A refusal in other words counts as a refused key, so the next model is asked.
- If a provider stops an answer and its explanation has a word such as "network" or "connection", the engine reports a network error, so the next model is asked.
- The route does not know prices or how much of your quota is left.
- Which model failed is forgotten when `bundsh` restarts.

## Privacy

**Every provider in a route can receive your whole conversation**, also when it only takes over once. Do not put one that logs prompts, as many free ones do, into a route for private code.

The plugin itself contacts nothing. Requests go through the engine to the providers in the route, with the keys that you set up. The page reads two local addresses, which need its sign-in: `GET /api/bundsh-router/status` returns the model, level, reasons and token counts of a session, never the text of a message, and `GET /api/bundsh-router/windows` the size of each model in your routes. The reasons can name words from the list above, such as "refactor".

## For developers

- The routes are in the settings namespace `bundsh-router`. A route keeps its id when you rename it, because sessions store the id.
- [src/adapter.ts](src/adapter.ts) is an LLM adapter that calls `ctx.llm.stream()` for the real model. It stores the model, the level and the provider's own private data, such as the signatures of thinking, with each answer, and gives them back to that provider in the next request. A session therefore finds its model again after a restart.
- The rules are pure functions in [src/classify.ts](src/classify.ts) and [src/choose.ts](src/choose.ts).
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts`, `src/edit.ts` or `src/view.ts`, run `bun scripts/build-router.ts`.

## Origin

Written for bundsh. The idea of routes that weigh difficulty and health comes from the smart routes of [OmniRoute](https://github.com/cheaper-inference/OmniRoute) (MIT), read at commit `44f95d83facae3ac0cd7b90d856e9de03483bc0e`. No code was copied.
