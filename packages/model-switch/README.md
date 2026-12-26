# @bundsh/model-switch

Choose models and reasoning effort separately for each stage of work in Oh My BunDSH:

- **Main model** — default model and reasoning effort for new sessions (`agent-default-model`).
- **Subagent model** — fixed route applied when in-process subagents start, unless the caller explicitly specifies a route.
- **Planning model (`/plan`)** — automatically switches the session to a chosen model when entering plan mode and restores the prior model when leaving plan mode (unless the user or plan review switched elsewhere).
- **Plan execution model** — default model used when approving a plan in the review panel; the panel's own picker overrides the saved setting for that run, and the main model returns afterwards.
- **Auxiliary model** — model and reasoning effort for lightweight background tasks such as session titles (`auxiliary-model`).

In addition, subagent session headers display a compact badge with the active model, context window, and reasoning effort (for example, `Claude Sonnet 4 200K High`).

## Why a separate plugin from `@bundsh/providers`

`@bundsh/providers` is a pure-data catalog offer plugin (`ctx.piAiProviders.offer()`). It carries no browser code, no persistent settings, and no runtime hooks. Keeping routing in `@bundsh/model-switch` follows the one-feature-per-plugin rule in `docs/architecture.md` so users can enable or disable either plugin independently.

## Building the browser bundle

```sh
bun scripts/build-model-switch.ts
```

Browsers cannot load TypeScript directly, so the compiled client bundle is committed in `lib/client.js`.

## Behavior notes

- **No telemetry or startup network requests.** The subagent label endpoint (`GET /_dsh/bundsh-model-switch/session-labels`) is local-only and polled only while viewing a subagent session.
- **Plan execution** is switched and restored by the host, so closing the browser does not matter, and the model does not become the default for new sessions. If you choose another model while the plan runs, that one stays. Restarting bundsh while planning or while a plan runs loses the model to return to: choose it again.
- **External subagent providers without `agentOptions` support** are passed through untouched so providers such as ACP, Claude Code, or Codex do not fail with `UNSUPPORTED_CAPABILITY`.
- **Explicit caller routes win** for subagents: when a tool call supplies `provider` or `model`, the custom subagent default (including its `reasoningEffort`) is not merged on top.
- **Settings namespace:** `bundsh-model-switch` (for subagent, planning, and plan execution), plus existing engine namespaces `agent-default-model` and `auxiliary-model` when present.

## Origin

Derived from [dsh-model-switch](https://github.com/lincong1987/dsh-model-switch) at commit `82ca558759abbd3cd4798c4ef63e5d3187a7a7ff` (MIT, see [LICENSE](LICENSE)). Adapted to English and updated for DSH 0.4, adding planning (`/plan`), main default, and auxiliary model controls.
