# @bundsh/session-info

Shows what a session did and what it sent: each of its runs with its model calls and tool calls, the tokens, cache hits and errors of each, the system prompt and tools the model has, and the stored data behind the chat. It only reads: it changes nothing of a session, and the model gets no tool for it.

It also turns on the engine's [Statistics tab](#statistics).

Both are on by default. To turn them off, run `bundsh plugin disable session-info` and restart `bundsh`.

## Where to find it

Open a session and choose **Session info** above the chat, next to **Trajectory**. In a narrow window it is under **...** there. To keep the chat in view, open it in the sidebar on the right instead: press **+** and pick **Session info**, or press Cmd+Shift+S (Ctrl+Shift+S on Windows and Linux, but not in a browser on Linux). Both show the same six sections and a **Refresh** button.

| Section | What it shows |
| --- | --- |
| Overview | Figures over the whole session: runs, model calls, tool calls, errors, input and output tokens, the cache hit rate and the [estimated cost](#cost). The session as the engine has it (its id, model, reasoning, folder, context window and state), the tokens and cost of each model, the subagents it started, its network figures, and the engine's own process. A fork counts only what it did itself, while **Trace** also shows the runs it copied. |
| Trace | The same figures for the entries loaded, a chart of each model call's input with the part that came from the provider's cache, also as a table, and the runs newest first. Each run is one turn, drawn as a waterfall: a model call from its step's start to its reply, a tool call from its call to its result, and a call a program made inside one. Markers stand between them: the prompt or the tools changing, a compaction, a retry, a notice added to the context. Open a row for its figures, and **Show entry** for the whole event as JSON. A thin row under a call is a request that bundsh made while it ran, and leads to **Network**. |
| Network | The requests that bundsh made for the session and its subagents. A timeline puts the model calls, the tool calls and the requests to each host of one run on the same axis. Choose a bar to see what belongs to it, to look inside a request, or to open the call in **Trace**. Below are the requests of the run as a table, and what each host sent and received over the whole session. |
| Prompt | The system prompt the model has, section by section in its order, with each section's estimated size and **Copy the prompt**. Then the tools declared to the model, each opening to its description and parameters. |
| Context | What the next request sends, estimated by part (system prompt, tools, user, assistant, tool results) as one bar, the provider's own count of the last request, and every message of the context with its size. |
| Data | The session's record, and every event as the engine stored it, newest first, each opening to its JSON. |

In **Trace** and **Data**, **Load earlier entries** fetches the next page of older entries. A run that is still at work grows as the session runs, and its calls without a result run on to now.

## Cost

An estimate in US dollars, of the session, each model, each run and each model call. It is not your bill.

| Shown | Meaning |
| --- | --- |
| `~$0.42` | The tokens that the provider counted, at the prices of the list or your own |
| `over ~$0.42` | Some calls are not in it, because their price or their tokens are not known |
| `Unknown` | No call could be priced. This never shows as $0 |

The prices are under **Settings > Prices**:

- **A list ships with bundsh**, from [models.dev](https://models.dev), and the page shows its date. It has the prices of each provider separately, OpenRouter among them, so the price of one host is never used for another.
- **Update prices** downloads the present list. So does **Refresh** under **Settings > Providers**, when yours is more than a day old. That page shows the prices beside the models.
- **Update them for me** does that when you open Session info and the list is more than a day old. Off by default.
- **Your own prices** come before the list. Many providers are not in it. A model on your own computer has no price until you set one.

The summaries of [compact](../compact) count as model calls, each as one, also if it took several requests.

What the estimate does not know:

- Summaries that failed. They leave no tokens in the log.
- Subscriptions, discounts and free allowances. Providers that are only a subscription, such as the ChatGPT sign-in, have no price or a price of 0.
- Subagents. Each has a cost of its own in its own Session info.
- Charges that are not for tokens, such as web search, and the higher price of a cache that lasts an hour.
- What a price was earlier. An old session is counted at the prices in use now.

If you gave a provider another address, the address decides whose prices count. If it is not certain, the cost is unknown.

## Statistics

A tab of its own beside Chat and Trajectory. For each turn, and each step in it, it shows:

- what started the turn, and the tools that each step called
- context and output tokens, and the share read from the cache
- time to the first token, and output speed
- time spent in the model and in tools

It shows the session that is open, and tokens, not money. A provider that does not report token use leaves those columns empty.

The tab is the engine's own ([dsh-experimental-client-ui-stats](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/client-ui-stats)), which it marks as experimental and leaves out by default. The "Developer tools" bundle on the engine's Plugins page contains it too. Having both on shows one tab. If the engine cannot load it, Session info works without it.

## What it reads, and what it does not

- It reads the log of a session that is **open** in the engine. One that is closed answers "This session is not open."
- The prompt is replayed from the system messages the session stored: what the model was sent, in its order. It is not a fresh render of what the next turn would send.
- Sizes in **Prompt** and **Context** are estimated from characters, about four to a token. The tokens in **Overview**, **Trace** and the last request are the provider's own count.
- **Network** needs the [network](../network/README.md) plugin, and is gone when that is off. What it cannot see is missing here too, above all the programs that a tool starts, such as `curl` in a shell command.
- Nothing records which call made a request, so they are matched by time. With tools that ran at once, several calls are named and the row in **Trace** says "maybe".
- Requests are known until bundsh restarts, and longer only while the network plugin's log is on. The list has the newest 1,000 of a session, and the figures count all that are known.
- A reasoning-token count is shown only when every call of a sum reported one.

## Privacy

It contacts one address, `https://models.dev/api.json`, and only when you click **Update prices**, or **Refresh** a hosted provider under **Settings > Providers**, or open Session info after you turned on **Update them for me**. It downloads the whole list, so models.dev does not learn which providers or models you use. Your address is visible to it, as with any website.

The page asks the engine that serves it each second whether a running session moved, and more slowly when the session is at rest, only while its tab is on screen. On disk it keeps the downloaded list, your own prices and that switch, in `prices` in the state directory, and nothing of a session.

Its routes answer only the signed-in owner. They send the text of the session's prompt, its tool declarations, its stored events and what was inside its requests, which is what the tab is for: the same page already shows them in the chat, in the engine's own Trajectory view and under Network. What was inside a request comes from the network plugin with its keys masked, one request at a time. It gives the model no tool, so nothing of it reaches a provider.

## For developers

`src/host.ts` reads a session's event log in one pass and summarizes it: `indexOf()` finds what an entry needs from entries that may be on another page, `entryOf()` makes one small `Entry` per event, `detailOf()` folds the system messages into the prompt in effect, and `overviewOf()` gathers the session's facts. `src/trace.ts` is pure and builds the trace on the page from the entries it has loaded, so the trace grows as earlier pages arrive.

`src/network.ts` is pure too. It places the requests in the runs and matches them with the calls. They come from the optional service `bundshNetwork` of `@bundsh/network`, because plugins may not import each other.

`src/prices.ts` reads the list and calculates. `src/price-store.ts` keeps and downloads it, and is the service `bundshModelList`, from which `@bundsh/providers` gets prices and what models can do. `prices.json` ships with the package: `bun scripts/sync-prices.ts` writes it, and goes online for that. `sync-catalog.yml` does it each week. Its `facts` hold, by the name of a model, the smallest context of any host and what all hosts agree that it can do. `src/model-key.ts` is a copy of the one in `providers`. The engine has prices too, from its model catalog, but ignores them. They were older: twice the present price for two DeepSeek models on 2026-12-28.

`src/statistics.ts` turns on the Statistics tab with an entry in the engine's loader, which is kept in memory and never written to a file.

The browser half registers one component twice, as a view of the conversation (the slot `conversation.view`) and as a tab type of the engine's sidebar on the right (`ctx.sidebarRightTabs`). It is committed in `lib`, because the browser cannot load TypeScript. After a change in `packages/session-info/src/client`, `src/trace.ts`, `src/prices.ts`, `src/network.ts`, `src/shared.ts` or `src/format.ts`, run `bun scripts/build-session-info.ts`. `tests/session-info.test.ts` fails when `lib` is out of date.

The idea and the sections follow the **Session Info** pane of [Pi Roam](https://github.com/earendil-works/pi), Earendil's app for the Pi coding agent. That package ships without a license, so none of its code is here: this is written for the engine's own event log, in this repository's style.
