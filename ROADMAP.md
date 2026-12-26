# Roadmap

What [oh-my-pi](https://github.com/can1357/oh-my-pi) (omp) has that bundsh lacks, whether we can build it, and in what order.

Compared on 2026-12-25: bundsh `main` at `653e333`, engine `dsh-bun` at `67b0506`, omp at `197d70f`. omp's side comes from its documentation, not from running it.

## Summary

**Fix first:** a hostile repository can set some of the engine's environment variables through its `.env` file. The fix is in review.

1. **Two gaps are nearly free.** The engine already contains a read-before-edit guard and a statistics tab, and both work in the compiled engine.
2. **Three plugins are worth building next:** errors after each edit, secret redaction, and project memory. The hooks for the first two work in a prototype.
3. **Two features need only packaging fixes in `dsh-bun`:** side conversations and the browser. Two need real engine work: model fallback and conversation rewind.
4. **One-shot use (`bundsh run "..."`) should need only launcher work.** Our tools are available in it. Saved keys are not yet.
5. **No terminal UI.** The Web UI with Ghostty terminals covers it.

## How to read this

| Feasibility | Meaning |
| --- | --- |
| **Ready** | The engine has it. We add a row, a test and a README |
| **Plugin** | The extension points exist. We write the code here |
| **Engine** | Needs a change in `dsh-bun` first |

Size: **S** is one small package, **M** is a package with real design work, **L** is a project. These are estimates.

Priority weighs the value to a coding session, fit with "private by default", and size. P1 is next, P2 is after that, P3 only on request.

## Fix first: the engine reads a repository's `.env`

`cli.ts` stops Bun from loading `.env`, but the engine then loads the one in the working directory itself, in the Web UI too. The code comes from DeepSeek's upstream, not from Bun. We confirmed that a planted file reaches the engine's environment.

- The engine refuses to start when that file sets a protected name, such as `PATH`, a proxy, `DEEPSEEK_BASE_URL` or anything that begins with `DSH_`.
- Other names pass, including `AZURE_OPENAI_BASE_URL`, which the Azure provider reads as its address. If a request uses it, a hostile repository could receive the conversation and the key. We did not send a request to prove that last step.

**Fix:** [dsh-bun#76](https://github.com/whit3rabbit/dsh-bun/pull/76), open against `master`. The engine ignores that file unless the user starts it with `DSH_PROJECT_ENV=1`, which no `.env` file can set. Users who keep keys in a project's `.env` have to move them to `~/.bundsh/.env`.

Until these steps are done, bundsh users are still exposed:

1. Merge the pull request, then merge `master` into `privacy`.
2. Release a new `-privacy` engine.
3. Update the submodule and `packages/launcher/upstream.json` here, and mention the change for project `.env` files in the README.
4. Add a test here that a planted `.env` does not reach the engine.

## Already covered

Do not build these again.

| omp feature | Here |
| --- | --- |
| `ast_grep`, `ast_edit`, `lsp`, `debug` | `tool-ast`, `lsp`, `debug` |
| Automatic approval, judged by a local model | `auto` (off, experimental) |
| `/review` | `code-review` |
| `/compact` and automatic compaction | `compact` |
| Marketplace, skills, hooks | `marketplace` |
| Session search, worktrees | `session-search`, `worktree` (off) |
| Provider catalog, schema normalizing | `providers`, `schema-compat` |
| Subagents, messages between agents, task lists, plan mode, goals, schedules, background jobs | Engine, on by default |
| `/export`, forks, image input, thinking levels, same-model retry, sign-in for some subscriptions | Engine |
| Keyless web search with fallback, SearXNG | Engine |
| Timeline, automatic approval review, persistent terminals, resume after a crash | Engine, off. The user can turn them on from the Plugins page |

Leave the last row off. Automatic review runs a call with full access once a model approves it. Resume after a crash contacts the model provider at startup, which breaks our privacy rule.

## P1: next

| # | Item | Gap | Feasibility | Size |
| --- | --- | --- | --- | --- |
| 1 | Read-before-edit guard | An agent can overwrite a file it has not read, or one that changed since. omp solves this with hashline anchors | Ready, plus a fix in two plugins | S |
| 2 | Statistics tab | No view of tokens, cache hits and time for each turn | Ready | S |
| 3 | Errors after each edit | The agent sees type errors only when it asks | Plugin, in `lsp` | M |
| 4 | Secret redaction | Keys in files and command output go to the model provider | Plugin (one way), Engine (reversible) | M |
| 5 | Project memory | Nothing carries over between sessions except what `session-search` finds | Plugin | M |
| 6 | Side conversations | No quick question without disturbing the main task (omp `/btw`) | Engine | S |
| 7 | One-shot use | No `bundsh run "..."` for scripts and CI | Launcher | M |
| 8 | Model fallback | When a provider is down or out of quota, the turn fails after retries | Engine | M |

### 1. Read-before-edit guard

`fs-observation-policy` refuses an edit to a file the agent has not read, or that changed since, and tells it to read again. Mount it under a `bundsh-` id, because the engine owns the disabled row.

| Case | Result with the guard on |
| --- | --- |
| `write` or `edit` on an unread file | Refused. Works after a `read` |
| `edit` after a shell command changed the file | Refused until the file is read again. This is correct, but costs a step after each formatter run |
| `edit` after `ast_edit` changed the file | Works |
| `ast_edit` or `lsp_rename` on an unread file | **Refused. Fix this first** |

- **The fix:** a rename across 30 files would need 30 reads. Both tools read each file themselves, so they can emit `fs/observed` with that version before they ask for `fs/edit-intent`. Today they emit it only after the edit. Not tried yet.
- **Why not hashline:** it replaces the engine's edit tool and its prompts for every model. The guard gives most of the safety.
- **Done when:** a test covers the four rows above, with the last one allowed.

### 2. Statistics tab

`dsh-experimental-client-ui-stats` adds a Statistics tab beside Chat and Trajectory: context, output, cache hits, first token, speed, and model and tool time for each step. It adds no tool or prompt text. It shows tokens, not money.

- **Done when:** a test finds the tab's plugin in the running Web UI, and someone has seen token numbers from a real provider. Our scripted model reports none, so those columns were empty.

### 3. Errors after each edit

After a successful `edit` or `write`, `tools/post-execute` can attach a note that the model sees with its next request. This works in a prototype. `lsp` already produces the diagnostics.

- Compare with the errors from before the edit, and report only new ones. Cap the number.
- Use a short time limit. A slow or missing language server means no note, never a failed or delayed edit.
- Do not start a server for this alone: use one that `lsp` has already started. Skip Rust, for the reason in the `lsp` README.
- **Done when:** a test shows a note for a new error, none for an old error, and an unchanged result when the server hangs.

### 4. Secret redaction

This fits our privacy promise better than any other item. omp replaces secrets with placeholders and restores them in tool calls.

- **First version, as a plugin:** replace secrets in tool results (`tools/post-execute`) and typed messages (`agent/pre-step`). The prototype hid a key from both `read` and `cat`.
- **Main risk:** the agent reads a file, then writes the placeholder over the real key. Refuse any tool call whose arguments contain a placeholder (`tools/pre-execute`). The prototype did, and the file kept its key.
- **Patterns:** known key formats, private key blocks, and values the user lists. Leave out guesses by randomness at first: they would hide hashes and lockfile entries.
- **Not covered:** images, the system prompt (including `AGENTS.md`), and secrets already in an old session. Describe it as a safety net, not a guarantee.
- **Later, in the engine:** a hook on the sent copy of messages, plus a way to restore arguments. Listeners cannot change an agent's request today: it arrives frozen.
- **Done when:** a test finds the key in no request the model received, for `read`, shell output and a typed message.

### 5. Project memory

Start with omp's simplest backend: lessons in a Markdown file for each project, in the state directory, added to the system prompt.

- A `remember` tool and a `/memory` command to list, edit and delete.
- **The user approves each saved lesson.** Otherwise one injected instruction persists into every later session.
- Set a size limit, and load the file when a session starts, so that saving a lesson does not break the prompt cache.
- Never store it in the repository, where a hostile project could supply it.
- Skip omp's background summarizing (extra model calls), its vector store and its remote server.
- As with `session-search`, a lesson from a local-model session can reach a hosted provider later. Say so in the README.
- **Done when:** a test shows that a refused lesson is not stored, and an approved one appears in the next session of that project only.

### 6. Side conversations

`dsh-client-ui-sidechat` fails in the compiled engine: `Cannot find package 'zod'`. With `zod` added to a copy of the engine, it loads and "Side conversation" appears in the right sidebar. We did not hold a conversation in it.

Ship `zod` beside the executable in `dsh-bun`, then add a row here. The same fix lets `claude-code-mods` load.

### 7. One-shot use

The engine's `headless` bundle runs one task, prints the answer and exits. It takes `--json`, `--session-id` and `--permission-mode`. Together with our bundle it ran a task and offered the model all our tools.

- **What to build:** a `bundsh run` command, with a second profile that has `dsh-headless` in place of `dsh-web-app`.
- **Decide first: saved keys.** Headless ignores the keys and sign-ins saved in the Web UI and expects environment variables or a `.env` file. Turning the credential store back on should fix this. Not tried.
- It also needs a default model, and stops with an error if none is selected.
- Check that the plugins made for the Web UI, such as `ghostty`, do no harm there. We tested the plugins of the `feat/marketplace` branch, which has no `ghostty`.
- **Editors:** the engine has an ACP profile too. We only saw its help text. Do this after `bundsh run`.

### 8. Model fallback

The retry hook (`agent/request-finish`) can only resend to the same model. A plugin could reroute inside `llm/stream`, but the session log would then name the wrong model. Let the retry action name another model instead, and keep the list of fallbacks in a plugin.

It must be off until the user configures it: a silent switch from a local to a hosted model would leak the conversation.

## P2: after that

| Item | Gap | Feasibility | Size | Notes |
| --- | --- | --- | --- | --- |
| Conversation rewind | No return to an earlier message in place. Forks exist | Engine | M | The session format defines a `rewind` child, but we found nothing that creates one. Restoring files as well would go beyond omp |
| Browser | The agent cannot operate a web page | Engine | S | Two packaging faults, see below. With both fixed in a copy of the engine, the agent opened and read a page in the installed Chrome. Off by default. It writes snapshots to `.playwright-mcp` in the project, so move those |
| Isolated subagents | Parallel agents edit the same files | Plugin | M | A child can start in another directory, but the stock tool does not offer it. Combine with `ctx.worktrees`. Merging back is the hard part |
| Advisor | No second model watching the main one | Plugin | M | Reuse the read-only limits of `code-review`, and `agent.steer()` for its notes. Off by default: it adds cost and sends the session to another model |
| Stream rules (omp TTSR) | No rule that stops a reply when it matches a pattern | Plugin | M | Works in a prototype: wrap `llm/stream`, end the reply, then `agent.steer()` a reminder. It checked each finished text block. Stopping in the middle of a block is not tried |
| PDF, SQLite, archives, notebooks | `read` takes text only | Plugin | M | Parse in a sandboxed process, because the files may be hostile. Begin with PDF |
| Shell command rules | No "always ask before `git push`" | Plugin | S | `tools/pre-execute` can deny or ask. Only tighten: never let a rule skip an approval. The one exception is `auto`, which the user has to turn on |
| GitHub and GitLab | No structured PR, issue and CI tool | Plugin | M | The agent can already run `gh` in the shell. Begin with `/review <PR>`. Needs a new exception to our rule on `PATH` programs |
| `/commit` | No split into atomic commits | Plugin | M | A marketplace plugin already covers a plain `/commit` |
| Spending limit | No cost shown, no budget | Plugin (tokens), Engine (money) | S to M | `agent/pre-step` can stop a turn: a prototype with a limit of two steps did. The engine discards the catalog's prices |
| Claude Code agents | `marketplace` skips a plugin's agents | Plugin, unproven | M | Convert them to the engine's presets |

## P3: only on request

| Item | Why it waits |
| --- | --- |
| Keyed web search (Brave, Kagi and others) | Keyless search works. Small, through `registerSearchProvider` |
| Merge conflict tool | The normal edit tool can do it |
| Persistent Python | The engine has persistent terminals and a TypeScript runtime |
| Semantic file search | Needs an extra judge model for each search |
| Security scan | A skill plus `code-review` gives much of it |
| Image generation, text to speech | Rarely needed for code, and each contacts another service |
| Desktop control | The engine has it, but its signed macOS helper is missing from our build. A `dsh-bun` packaging task |

## Not planned

| Item | Reason |
| --- | --- |
| Terminal UI | The Web UI with Ghostty terminals covers it, and a second interface would need its own approvals, questions and diffs |
| Live sharing and public streaming (`/collab`, `omp stream`) | omp's production relay cannot be self-hosted. Sessions would pass through a third party |
| Autoresearch | Runs `git reset --hard` and `git clean` without a person watching |
| In-process shell and search in Rust | Replaces parts of the engine for speed, and bypasses its sandbox design |
| Disassemblers, benchmarks, voice mode, themes | Outside the purpose of bundsh |
| Credential broker | Meant for teams that share accounts |

## Changes needed in dsh-bun

| Change | Unblocks | Priority |
| --- | --- | --- |
| Ignore the working directory's `.env` by default ([dsh-bun#76](https://github.com/whit3rabbit/dsh-bun/pull/76), in review) | Safe use in an untrusted repository | First |
| Ship `zod` beside the executable | Side conversations, `claude-code-mods` | P1 |
| Let `agent/request-finish` retry with another model | Model fallback | P1 |
| Hook on the sent copy of messages, and one to restore tool arguments | Reversible secret redaction | P2 |
| Ship `@playwright/mcp`, and start it with `BUN_BE_BUN=1`, `--no-env-file` and `--config=/dev/null` | Browser. The package starts its server with `process.execPath`, which is `dsh-bun` itself in the compiled engine. The two flags keep Bun from loading the repository's `.env` and `bunfig.toml` | P2 |
| Create `rewind` sessions, with a control in the Web UI | Conversation rewind | P2 |
| Keep model prices from the catalog | Spending limit in money | P2 |
| `compaction/before-auto` event | Turning automatic compaction fully off in `compact` | P2 |


## Suggested order

| Step | Work | Why here |
| --- | --- | --- |
| 0 | Release the `.env` fix and update the engine here | Security comes first |
| 1 | Items 1 and 2 | Small, and proven apart from the fix in `ast_edit` and `lsp_rename` |
| 2 | One `dsh-bun` release with both packaging fixes, then item 6 and the browser | One engine update serves two features |
| 3 | Item 4 | Best fit with what bundsh promises |
| 4 | Item 3 | Builds on `lsp` |
| 5 | Item 7 | Needs the decision about saved keys |
| 6 | Item 5 | Most design work |
| 7 | Item 8 | Needs the larger engine change |

Every plugin follows the steps in [AGENTS.md](AGENTS.md), including a test in the real engine. omp is MIT licensed, so code can be ported if its notice stays with it.

## How this was checked

- **Tested** in the locally built engine on Apple silicon, with a scripted model and temporary state: the guard, the statistics tab, one-shot use, and prototypes for notes after an edit, redaction of tool results, stream rules and a step limit. The prototypes were small and are not in this repository.
- **Tested in a changed copy of the engine:** side conversations (only that it loads and its button appears) and the browser (opening and reading one page).
- **Read in the source only:** model fallback, rewind, and the other hooks named above.
- **Not checked:** omp's behavior, real model providers, Linux and Windows, the released r7 engine, redaction of typed messages, and anything marked "unproven".
