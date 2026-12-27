# `@bundsh/compact`

Replaces the preset's argument-free `/compact` command per agent and adds `/autocompact` for structured, resilient conversation compaction modeled on Claude Code.

## Commands

- `/compact [instructions]` — Compact older conversation history immediately, optionally appending custom focus instructions under `## Compact Instructions`.
- `/autocompact [status | on | off | auto | <window> | <pct>% | mode reactive|full | reset]` — Inspect live token budgets, guard-rail state, and configure settings saved in `$DSH_HOME/compact.json`.

## When it compacts

By default at 80% of the model's context window, at most 400,000 tokens, which is the engine's own rule. A saved output limit does not change this. `/autocompact 200k` or `/autocompact 50%` compacts earlier. A larger value has no effect past the engine's threshold, because the engine then compacts first (see the handoff note).

## Environment overrides

| Variable | Effect |
| --- | --- |
| `DISABLE_COMPACT` | Disables both manual and automatic compaction |
| `DISABLE_AUTO_COMPACT` | Disables automatic compaction only |
| `CLAUDE_CODE_AUTO_COMPACT_WINDOW` | Overrides the window (`auto` or token count such as `200k`, `500k`, `1m`) |
| `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE` | Lowers the proactive trigger percentage (`10`–`99`) |

## How it works

- **9-section structured prompt**: Asks for an `<analysis>` reasoning block followed by a `<summary>` block (9 sections, verbatim user-role messages and security constraints, verbatim next-step quote). Only `<summary>` is persisted inside `<compacted-summary>`.
- **Resilient summarization**:
  1. First sends a cache-reusing request sharing the live system prompt, tools, and conversation prefix.
  2. If that emits tool calls or empty text, retries stripped with a plain-text transcript, no tools, and a dedicated summarizer system prompt.
  3. If the reply omits `<summary>` tags, retries once asking for the XML structure (falling back to non-empty plain text so small/local models do not fail).
  4. On oversized summary input, shortens long tool results first, then drops oldest balanced messages (up to 3 times) while preserving any leading checkpoint.
- **Reactive vs full mode**: `reactive` (default) retains the newest balanced turns intact after the checkpoint (falling back to `full` when a single turn fills the context). `full` replaces all answered history and quotes recent dialogue as text.
- **Guard rails**: 3 consecutive failures (or 1 input-too-large failure) open a circuit breaker for the model; 3 auto-compactions in a row that each refill within 3 model replies pause automatic summaries for thrashing. Running `/compact` or switching models resets both.
- **Hooks**: Emits decoupled Cordis events `'bundsh-compact/pre-compact'` (waterfall) and `'bundsh-compact/post-compact'` (serial). `@bundsh/marketplace` listens to these to run approved Claude Code `PreCompact` and `PostCompact` hooks.

## For other plugins

The optional service `bundshCompact` tells the limit and the trigger of a session, and saves another window. `@bundsh/context` uses it for its popup. It accepts only windows that have an effect with the session's model, and none while an environment variable decides.

## Engine handoff note

On engines that mount stock `compaction-basic` inside presets without a `compaction/before-auto` handoff hook (including `r5`), `@bundsh/compact` clamps its proactive trigger to `stockThreshold - 1` so our structured engine fires before stock `compaction-basic`. It assumes that engine's default settings: with a changed `thresholdRatio`, `maxThresholdTokens` or `headroomTokens`, or on `r5`, which compacts earlier in windows from 128,000 to about 465,000 tokens and with a saved output limit, stock `compaction-basic` can act first. Once `dsh-bun` emits `'compaction/before-auto'`, this plugin listens for it, marks handoff active, lifts the clamp, and enables full `/autocompact off` and `/autocompact auto` suppression.
