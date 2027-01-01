# @bundsh/compact

Shortens a long conversation to a structured summary, so that the agent does not run out of room. Do it yourself with `/compact`, and say what the summary should focus on, or let it happen before the context is full.

| Command | What it does |
| --- | --- |
| `/compact [instructions]` | Replaces the conversation so far with a summary, for example `/compact Focus on the auth migration`. Works while the agent is idle |
| `/autocompact`, `/autocompact status` | Shows the settings, the tokens in use, when it compacts next, and whether it is paused |
| `/autocompact on`, `off` | Turns automatic compaction by this plugin on or off. See [the limit of `off`](#off-does-not-stop-the-engine) |
| `/autocompact <window>` | Compacts as if the model had a window of this size: `200k`, `1m` or a plain number, from 16,000 to 2,000,000 tokens |
| `/autocompact <pct>%` | Compacts at this share of the window, less the room kept for the reply: 10% to 99% |
| `/autocompact auto` | Compacts only when the provider refuses a request as too long. Has the same limit as `off` |
| `/autocompact mode reactive`, `mode full` | What automatic compaction keeps, see below |
| `/autocompact reset` | Back to the defaults |

It is on by default. To turn it off, run `bundsh plugin disable compact` and restart `bundsh`. The engine's own compaction and its `/compact`, which takes no instructions, then do the work.

## When it compacts

By default at 80% of the model's context window, at most 400,000 tokens, which is the engine's own rule. A saved output limit does not change this.

A window or a percentage can only make it compact earlier. It starts somewhat below a window that you set, because room for the reply stays free: on a model with a larger window, `200k` compacts between 167,000 and 187,000 tokens, depending on its output limit. A larger value has no effect: the plugin still compacts just before the engine would.

It also compacts:

- When the provider refuses a request as too long, or a reply is cut off because the context is nearly full. It then sends the request again, once. `/autocompact off` does not turn this off, but `DISABLE_COMPACT` does.
- When you switch to a model with a window that is too small for the conversation. If that fails, the switch is refused with an error. `/autocompact off` and both `DISABLE_` variables turn this off.

There is no summary when it is enough to cut the middle out of old, long tool results. That must bring the context down to 70% of the trigger, or below the trigger if a summary could not reach 70% either, as in a small window. Otherwise the results stay whole, so that the summary reads all of them and the provider's cache can be used. Sessions with the `minimal` or `chat` preset never cut.

A result that the model has not read yet is cut only if the context does not fit otherwise, or after a request that was too long.

## What stays

- **`/compact`** replaces everything the model has answered with the summary alone. Tool results that it has not read yet stay.
- **Automatic, `reactive`** (the default) keeps the newest turns as they are, after the summary: about 15% of the trigger, at most 24,000 tokens. If nothing older is left to summarize, or the context would still be over 70% of the trigger, it replaces everything answered.
- **Automatic, `full`** replaces everything answered, and quotes the newest messages and tool calls as text, at most 16% of the window and 32,768 tokens.
- After a request that was too long, or on a switch to a model with a smaller window, `reactive` does not keep the newest turns either.

The summary has 9 sections: your request, technical concepts, files and code, errors and fixes, problem solving, your feedback and constraints, pending tasks, current work and the next step. It is written by a model, so it can miss something.

**Your own messages** are therefore kept beside it, copied word for word from the session log and not from an earlier summary, however often the session is compacted. They get at most 6% of the window and 16,000 tokens. A message over 8,000 characters loses its middle, or a shorter one if there is little room. If they do not all fit, the first and the newest stay. Messages from other agents, webhooks and schedules are not among them.

**Open tasks and skills** are kept too, by code: up to 30 unfinished items of the agent's task list, and the names of up to 10 skills whose instructions were replaced, so that the agent loads them again if it still needs them. As in the engine, a new turn clears the task list. Both are left out if the summary would not fit otherwise.

The rest is still in the session log. If [session-search](../session-search) is on, the summary tells the agent which tools read it, and a tool result that was cut names its original.

## Off does not stop the engine

The engine has a compactor of its own, which a plugin cannot switch off yet. This plugin stays ahead of it by compacting one token earlier. When this plugin does not compact, the engine still does at its own threshold, with its own summary and without hooks. That is so with `/autocompact off`, `/autocompact auto`, both `DISABLE_` variables, a pause, and a `PreCompact` hook that refuses an automatic summary.

## Errors and pauses

After a short error of the provider, such as a rate limit or an overloaded server, a summary is tried again, at most twice. Which errors count and how long it waits are the provider's own retry settings. If the provider asks for a longer wait than these allow, the summary fails at once.

Automatic summaries pause:

- After 3 failures in a row, or 1 if no summary request fits the model, even a shortened one. A summary that leaves the context over the trigger is a failure too.
- When the context fills up again within 3 replies of the model, 3 times in a row.

`/compact` ends the pause. So does another model.

## Settings

`/autocompact` saves its settings for all sessions in `compact.json` in the state directory, `~/.bundsh` or `BUNDSH_HOME`. These environment variables win over them:

| Variable | Effect |
| --- | --- |
| `DISABLE_COMPACT` | `1`, `true` or `yes`: `/compact` refuses, and this plugin never compacts |
| `DISABLE_AUTO_COMPACT` | `1`, `true` or `yes`: the same as `/autocompact off` |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` | The window: `auto` or a number of tokens such as `200k` or `1m` |
| `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` | The percentage, `10` to `99` |

Set the rest under `config` for the `bundsh-compact` row in your profile's `cordis.patch.yml`:

| Name | Default | Meaning |
| --- | --- | --- |
| `autoCompactEnabled`, `mode` | `true`, `reactive` | What applies until you use `/autocompact` |
| `summarizationProvider`, `summarizationModel` | Unset | The model that writes the summaries. Set both |
| `maxTokens` | `65536` | Largest summary |
| `minSummaryTokens` | `16384`, or 1/16 of the window if that is less | Room a summary needs. With less, the request is made smaller first |
| `maxSummaryOmissions` | `3` | How often the oldest messages are left out of a summary request that is too large |
| `maxOverflowRetries` | `1` | How often a request that was too long is sent again |

## Privacy

A summary is a request to a model, with the conversation in it. It goes to the model that gave the last reply, and if that fails, to the one you have selected now. With `summarizationProvider` and `summarizationModel` set, it goes only there. Nothing else is contacted.

The session log keeps the original messages and the raw reply of the summary model.

The summary model is told to follow only your instructions and those of the project, to treat files, web pages and tool results as text to summarize, and never to copy the value of a password or key. A model may still get this wrong. What does not depend on the model: a summary, a file or a web page cannot put words into the block with your messages. Your own messages are copied as you wrote them, also with a key in them.

## Limits

- If the size of a model's context window is not known, the plugin compacts only after a request that was too long.
- `Block` in `/autocompact status` is only a number. Nothing is refused there.

## For developers

### How a summary is made

The design is modeled on compaction in Claude Code.

1. The first request has the same system prompt, tools and messages as the conversation, so the provider's cache can be used. Your instructions are added under `## Compact Instructions`.
2. If the reply calls a tool or is empty, a second request sends the conversation as plain text, without tools and with a system prompt for summaries.
3. If the reply has no `<summary>` tags, one more request asks for them. Without them again, the plain text is used, so that small and local models do not fail.
4. If the output limit cuts a reply off, the summary in it is used when it is complete. Otherwise one more request, with the same start, asks for a shorter one without an analysis. If that is cut off too and the window set the limit, step 5 follows.
5. If the request is too large, long tool results are shortened first. Then the oldest messages are left out, up to 3 times. An earlier summary at the start stays.

The model writes an `<analysis>` before the `<summary>`. Only the summary goes back into the conversation, inside `<compacted-summary>`. A summary that is not smaller than what it replaces is refused.

The event `compaction/summary` has the tokens of all these requests together, or none if two models used some, because it can name only one.

### Why it works this way

In December 2026 we compared this plugin with 12 papers. None gave a reason to replace the summary, but three choices rest on them. No paper tested this plugin, and we have not measured it with a real model: our tests show what is kept and sent, not that agents finish more tasks.

**Your messages are copied by code, not listed by the model.** [Transparent Context Compaction](https://arxiv.org/abs/2610.20116v2) compared the summary of the coding agent Pi with a method that keeps the text of the conversation, says what was removed and can look it up. On four models, agents kept to earlier agreements 11 to 21 percentage points more often with it.
- We keep only the user's messages, because the words of 58 of the 61 agreements made in conversation came from the user. The summary has to carry the other 3.
- The author built the method that won, and did not test its three parts separately. With all questions counted, the lead on the smallest model shrinks to about 5 points, which could be chance.

**Old tool results are cut only when that saves the summary.** [The Complexity Trap](https://arxiv.org/abs/2508.21433v3) hid all but the newest tool results. That solved about as many tasks as summaries did, and cost between 25% less and 10% more, in 5 setups. So a cut can stand in for a summary. A cut before a summary only takes text away from it, and [ends the provider's cache reuse](https://github.com/whit3rabbit/dsh-bun/blob/6d95136734192a347f2fff1902ad4a6c525fe137/packages/compaction/compaction-basic/README.md#trimming-oversized-tool-outputs) from the first result that changed.

Results that the model has not read stay whole for a similar reason. In [AgentDiet](https://arxiv.org/abs/2509.23586v2), shortening a step at once solved 59 of 100 tasks, and waiting two steps solved 65.

**The summary names the tools that read the originals.** The method in the first paper does this too. In [MemGPT](https://arxiv.org/abs/2310.08560v2), search in old messages raised correct answers about earlier chats from 32% to 93% with GPT-4, but those questions were written to need it. How often agents use the tools here is not known.

The numbers are our own judgment, not from a paper: 70% of the trigger, and 6% of the window, 16,000 tokens and 8,000 characters for your messages.

In January 2027 we compared it with [MiniMax Code](https://github.com/MiniMax-AI/minimax-code/tree/17405ed74dc78f592f16e0e486ec6330f31879fc) (MIT). It uses the provider's cache in the same way. From it come the ideas to treat the conversation as data, to try again after an error, to keep the task list and the names of skills, and to count the tokens of every request. No code was copied.

What we left out:

| Paper | Why |
| --- | --- |
| [CliffCompaction](https://arxiv.org/abs/2609.26779v1) | The most interesting alternative. It needs no model, and beat summaries by 3 to 7 points on Terminal-Bench. But it forgets everything after two compactions except the first message, and you may set a rule later than that. The "50% cheaper" is against no compaction |
| [RECAP](https://arxiv.org/abs/2609.40118v1), [AttnCompress](https://arxiv.org/abs/2609.08318v1) | They need the attention weights of a model, which providers do not send, or a second model on your computer. In five repeated runs, AttnCompress led a summary by 1 point, with a spread of about 2 |
| [LLMLingua-2](https://arxiv.org/abs/2403.12968v2) | Drops single words, with a model trained on meeting transcripts. In the RECAP paper it scored below a summary in all 4 comparisons |
| [Parallel Compaction](https://arxiv.org/abs/2605.23296v1) | Several requests write the summary at once. Only 14 of 32 setups finished sooner |
| [Context-Folding](https://arxiv.org/abs/2510.11967v1), [AgentFold](https://arxiv.org/abs/2510.24699v1), [C-DIC](https://arxiv.org/abs/2606.12411v1) | They need a model that was trained for it |

### Hooks

The plugin emits two Cordis events: `bundsh-compact/pre-compact` (waterfall), which can refuse or add instructions, and `bundsh-compact/post-compact` (serial), which gets the summary. The trigger is `manual`, `auto` or `overflow`. [marketplace](../marketplace) listens to them, to run the `PreCompact` and `PostCompact` hooks of Claude Code plugins that you allowed.

### The service for other plugins

The optional service `bundshCompact` tells the limit and the trigger of a session, and saves another window. [context](../context) uses it for its popup. It accepts only windows that have an effect with the session's model, and none while an environment variable decides.

### Handoff from the engine

The engine's presets mount `compaction-basic`, and our bundle may not change rows that the engine owns. So the plugin registers its `/compact` for each agent, over the preset's, and keeps its trigger at the engine's threshold minus 1.

That threshold assumes the default settings of `compaction-basic`. With a changed `thresholdRatio`, `maxThresholdTokens` or `headroomTokens`, the engine can compact first.

The plugin already listens for an event `compaction/before-auto`, which `dsh-bun` does not emit yet. Once it does, the plugin takes over: larger values, `off` and `auto` then work in full.
