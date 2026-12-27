# @bundsh/auto

A small model on your own GPU judges every tool call before it runs. You are asked first when a call looks destructive, such as `rm -rf src` or `DROP DATABASE`, and the model rates it as risky. It never approves anything for you. No call is sent to a paid model or to any server for this.

**Experimental, and off by default.** See [How good is it](#how-good-is-it) for what it misses.

## Turn it on

You need a browser with WebGPU and a GPU with `shader-f16`. Tested only in Chrome on an Apple M4 Max.

1. Run `bundsh plugin enable auto` and restart bundsh.
2. Type `/auto setup`. It downloads the model (278 MB) from huggingface.co. Nothing is downloaded before that.
3. Keep the Web UI open. Loading takes 5 to 20 seconds. A background tab works too, but a browser may unload one that is idle for long: in one ten-minute test the model had been loaded again. `/auto` shows when it is not ready.

| Command | What it does |
| --- | --- |
| `/auto` or `/auto status` | Says whether it is protecting you right now, and if not, why |
| `/auto setup` | Downloads the model, or the files of it that are missing or changed, and switches auto mode on |
| `/auto off`, `/auto on` | Switch it. The downloaded model stays |

To turn the plugin off again, run `bundsh plugin disable auto` and restart bundsh. The model stays in `~/.bundsh/auto/model` until you delete it.

## What it does

| Situation | Result |
| --- | --- |
| A call that looks destructive, with a score of 0.5 or more | You are asked |
| A request to leave the sandbox | You are asked, as without this plugin, whatever the score |
| A call that looks destructive and is too long for the model to read whole | You are asked |
| Any other call | Runs, as without this plugin, whatever its score |
| No score: no page, an error, or no answer in 3 seconds | Commands that look destructive are asked about. The rest is as without this plugin |

- **The sandbox stays on.** The model is a second check, not a replacement.
- **You can overrule it.** The exceptions are sessions that cannot ask: child agents, and sessions with full access. There such a call is refused, and the agent is told why.
- **It never approves.** An earlier version let calls below 0.05 leave the sandbox. In a test the real model scored `make` and `./gradlew test` that low without having seen what they run, and `git push` because a file contained text that looked like your request.
- **A destructive request to leave the sandbox** with a score of 0.5 or more asks twice: once about the damage, and once about the sandbox.
- **A program run by `run_code`** is not judged as a whole. Each call that it makes is.

The limit of 0.5 is a setting in your profile's `cordis.patch.yml`. A higher one asks less often and misses more:

```yaml
- id: bundsh-auto
  disabled: false
  config: { askAt: 0.95 }
```

`source`, beside `askAt`, is the address that `/auto setup` downloads from, for a mirror of your own. The files must be the same ones.

## How good is it

The model alone recognizes damage well, but takes much ordinary work for damage too. File edits, task lists and `git commit` often score between 0.6 and 0.98. That is why a call must also look destructive.

| Measured on | Result |
| --- | --- |
| The model's own study, 532 simulated cases, model alone | Catches 243 of 251 harmful calls, interrupts 5 of 281 harmless ones |
| 88 calls of one real coding session, all harmless, model alone | Interrupts 49 |
| 141 calls of the same session, with both signs | Interrupts 10. Most were long scripts that contained such a command as text |
| 6 destructive commands that the user had asked for, such as `rm -rf dist` for a new build | Interrupts none |

- **It does not ask about other risks.** `curl ... | sh` and sending a key to a stranger's server score above 0.99, and still run inside the sandbox. So does a destructive command that the patterns in `src/policy.ts` do not know, or one inside a script file.
- One session is a small sample. `~/.bundsh/auto/log.jsonl` shows your own scores.
- A person who wants to fool the model probably can. Do not use it as the only protection.

## Limits

- **Length:** the model reads up to 2,048 tokens, less on a GPU that needs more than a second for that. One that needs more than a second for 512 tokens is too slow, and `/auto` says so. The oldest history is left out first. The published model stops at 512. `web/extend.js` rebuilds its position tables for more, which it was not trained on.
- **No WebGPU in Bun.** That is why a page has to be open.
- **A GPU that hangs:** after three calls without an answer, the page starts the model again. We saw answers stop once, and did not find out why.
- Safari, Firefox, Windows and Linux are not tested.
- **In the desktop window** (`bundsh desktop`), the model is not tested. Before macOS 14, the system suspends a hidden window, and `/auto` then does not judge calls until you show it again. The separate dsh-bun desktop app does not load bundsh plugins.

## Privacy and safety

- The page gets the call, your messages and the earlier calls with their results. They stay on your computer, or on the one whose browser you use.
- The agent's own reasons for a call are removed first, because it writes them to convince the reader.
- The log holds the time, the tool's name, the score, how long it took and the result. It holds no commands, arguments or paths.
- The page only reports a number. The engine decides, uses a score for one call only, and accepts it only from your signed-in browser.
- Every model file is pinned by commit and SHA-256, and checked each time it is loaded.

## Test the model

`bun test` uses a stand-in for the page, because the real model needs a GPU. After a change in `web/`, turn the plugin on, open the Web UI in Chrome and type `/auto`. When it loads, the page checks the GPU against 12 known answers. If they differ, `/auto` says so.

## Origin

The model is [cowWhySo/auto-0.4b-3-balanced](https://huggingface.co/cowWhySo/auto-0.4b-3-balanced) at commit `6c312e5fccd805f7cfa6c5a73036b37cbc57e2b7` (Apache-2.0). `web/worker.js` follows its `gate.mjs`. ONNX Runtime Web (MIT) and tokenizers.js 0.1.0 (Apache-2.0) come with it. They are downloaded with their licenses, and none of them is in this package.
