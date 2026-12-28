# @bundsh/model-switch

Choose a model and a thinking effort for each kind of work: chatting, subagents, planning, carrying out a plan, and small background tasks. If you choose nothing, nothing changes.

Open **Settings → Model switch**:

| Setting | Used for | If you leave it |
| --- | --- | --- |
| Main model | New sessions. It is the engine's own default model, so the next model you choose in a session replaces it | The model you last chose in a session |
| Subagent model | Subagents, unless the tool call that starts one names a model or provider | The model of the session that starts them |
| Planning model (`/plan`) | A session while it is in plan mode. The earlier model comes back when plan mode ends | The session keeps its model |
| Plan execution model | Carrying out a plan that you approve. The earlier model comes back afterwards | The model from before planning |
| Auxiliary model | Small tasks such as session titles. It is the engine's own setting | Automatic: the model of the conversation |

- **When you review a plan,** a model menu beside **Approve** shows the model that will carry it out. What you choose there counts for that plan only.
- **In a subagent's session,** the header shows its model, context window and thinking effort, for example `Claude Sonnet 4 200K High`.

It is on by default. To turn it off, run `bundsh plugin disable model-switch` and restart `bundsh`. To add a provider, see [providers](../providers).

## Behavior

- **Your own choice wins.** If you choose another model or thinking effort while the session is planning or a plan runs, that one stays.
- **Closing the browser does not matter** while a plan runs: the host switches the model and restores it. A model for one plan does not become the default for new sessions.
- **Restarting bundsh while planning or while a plan runs loses the model to return to.** Choose it again.
- **A tool call that names a provider or model for a subagent gets exactly that**, without the thinking effort from the settings. If it names only an effort, that effort is used with your subagent model.
- **If a chosen model is not available,** subagents use the model of the session that starts them, and planning keeps the session's model. Only the log says so.
- **Subagents that run in another program** and do not accept a model from here, such as ACP, Claude Code or Codex, are left as they are. They would fail with `UNSUPPORTED_CAPABILITY` otherwise.

## Privacy

The plugin sends nothing by itself, at startup or later. Each kind of work goes to the provider that you chose for it, so a plan or a session title can go to another company than the chat does.

## For developers

- The choices for subagents, planning and plan execution are in the settings namespace `bundsh-model-switch`. The other two are the engine's namespaces `agent-default-model` and `auxiliary-model`, and each is shown only if the engine has it.
- The page uses two local routes, and both need its sign-in. `GET /_dsh/bundsh-model-switch/session-labels` is read every 2 seconds while a subagent's session is open, and at most once when a plan review opens. `POST /api/bundsh-model-switch/plan-execution` switches the model when you approve a plan.
- It is separate from [providers](../providers), which lists services, so that you can turn off either one.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, run `bun scripts/build-model-switch.ts`.

## Origin

Derived from [dsh-model-switch](https://github.com/lincong1987/dsh-model-switch) at commit `82ca558759abbd3cd4798c4ef63e5d3187a7a7ff` (MIT, see [LICENSE](LICENSE)). Adapted to English and updated for DSH 0.4, adding planning (`/plan`), main default, and auxiliary model controls.
