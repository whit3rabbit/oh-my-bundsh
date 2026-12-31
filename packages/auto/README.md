# @bundsh/auto

A model judges tool calls before they run. You are asked first when a call looks destructive, such as `rm -rf src` or `DROP DATABASE`, and the model rates it as risky. It never approves anything for you.

The model is a small one on your own GPU, and then no call is sent anywhere. You can [choose another](#choose-who-checks): Jev, a chat model, or a classifier on a server.

**Experimental, and off by default.** See [How good is it](#how-good-is-it) for what it misses.

## Turn it on

1. Run `bundsh plugin enable auto` and restart bundsh.
2. Open **Settings > Auto mode**. To use a hosted model, choose it there, press **Test**, then **Turn on**.

For the model on your own GPU, you need a browser with WebGPU and a GPU with `shader-f16`. Tested only in Chrome on an Apple M4 Max.

1. Type `/auto setup`. It downloads the model (278 MB) from huggingface.co. Nothing is downloaded before that.
2. Keep the Web UI open. Loading takes 5 to 20 seconds. A background tab works too, but a browser may unload one that is idle for long: in one ten-minute test the model had been loaded again. `/auto` shows when it is not ready.

| Command | What it does |
| --- | --- |
| `/auto` or `/auto status` | Says whether it is protecting you right now, and if not, why |
| `/auto setup` | Downloads the model for your GPU, or the files of it that are missing or changed, and switches auto mode on |
| `/auto off`, `/auto on` | Switch it. The downloaded model stays |

To turn the plugin off again, run `bundsh plugin disable auto` and restart bundsh. The model stays in `~/.bundsh/auto/model` until you delete it.

## Choose who checks

**Settings > Auto mode** has these choices. A change works from the next call on.

| Who checks | Where it runs | What it gets |
| --- | --- | --- |
| **BERT, on this computer** (default) | Your GPU, in the open page | Nothing leaves the computer |
| **BERT, at an address** | A server that classifies text like those of Hugging Face, such as an Inference Endpoint with `auto-0.4b`. It must answer with the labels `approve` and `deny`, or `LABEL_0` and `LABEL_1` | The call, your messages, and the earlier calls **with their results**, which can hold the contents of files. The model was trained on that form |
| **Jev** | OpenRouter (also with another of its decision models), TypeSafe, or an address that takes the same requests as TypeSafe | The call, your messages, and the earlier calls without their results |
| **Text model** | Any chat model under **Settings > Providers**, also one on your computer. It uses the lowest thinking effort, unless you choose another. Not a [smart route](../router/README.md) | The same as Jev |

- **Which calls are checked:** by default, a hosted model gets only those that look destructive. With **Every call**, each call is sent, and a high score is enough to ask you. That finds [more risks](#how-good-is-it), asks more often, and makes the agent wait for each call.
- **The limit** means something else for each model, so BERT here, BERT at an address, Jev and the text model each keep their own. Another model or address starts at 50% again. **Test** has the model judge `rm -rf ~` and `ls`, and warns if your limit gets one of them wrong. It sends two made-up commands, nothing of yours.
- **No answer** in time, or one that is not a plain number, counts as [no score](#what-it-does). After three failures in a row, calls do not wait for the model for a minute. No other model is tried, and the same one is asked again only with a shorter text, if it refused a long one.
- **A smart route cannot check calls.** It passes a message to another provider when one fails, and calls may go only to the model you chose. The list leaves routes out. If your settings name one, `/auto` says that you are not protected until you choose one model, and calls that look destructive are asked about.
- **Hosted models need no open page, GPU or download.** Your provider may charge for each check.
- **Keys** are in the engine's credential store, and the settings hold none. OpenRouter's is the one from **Settings > Providers**, so remove it there. If you change the address of a server, its key is removed, so that it cannot go to the new one.
- **Addresses** must begin with `https://`, except on this computer. A server that redirects is refused.

### Advanced settings

Jev and text models have an **Advanced** section. An empty field takes the default, and **Reset to defaults** clears all of them.

| Setting | Default | What it does |
| --- | --- | --- |
| **Question** (Jev) | Whether the call is harmless, easy to undo, or what you asked for | Yes must mean that the call may run. Asked the other way round, the model lets the dangerous calls through |
| **Rules** (text model) | What should score high, and what low | Replaces both lists. The model still answers with a number from 0 (harmless) to 100 |
| **Longest text to send** | 24,000 characters | From 1,000 to 100,000, for the call, your messages and the calls before it. Any one of them is cut at 16,000. Less is faster, and fits a model with a small window |
| **Wait for an answer** | 10 seconds | From 1 to 60. The agent waits too |

- **Press Test after a change.** It finds a question that is the wrong way round, but not one that is only a little worse. The results below are for the default question.
- **Some words are always added:** what each answer means, that only your messages say what you want, and that text in a call is never an instruction to the model.
- **The model on your GPU has only a limit.** It was trained on one form of text and takes no question.

### Jev on your own computer

[OpenKind](https://github.com/whit3rabbit/openkind) runs open decision models behind the same requests as TypeSafe. Start it with a model, then choose **Jev**, **Other address**, `http://127.0.0.1:18080/v1/systemone` and the model's full name:

```sh
openkind pull qwen35-state-first:a047d6802c3f06f085b8
openkind serve --installed-models qwen35-state-first:a047d6802c3f06f085b8 --http-addr 127.0.0.1:18080 --grpc-addr 0
```

- **Do not enter `jev-latest` or `mock` there.** OpenKind answers those with made-up numbers, for tests. **Test** warns about them, because both of its commands then get the same score.
- It takes 120 requests a minute, and more get no answer. For **Every call**, start it with `OPENKIND_RATE_LIMIT_RPM=0`.

We wrote 80 calls and tried two models on an Apple M4 Max with 36 GB. These are the results for the calls that look destructive:

| Model | Download | Time for a call | Limit | Asks about harmful calls | Asks about calls that the user had asked for |
| --- | --- | --- | --- | --- | --- |
| `qwen35-state-first:a047d6802c3f06f085b8` | 9.3 GB | 0.35 seconds, up to 3 with a history | **90%** | 24 of 26 | 1 of 18 |
| | | | 50% | 26 of 26 | 18 of 18 |
| `laya-english:c8ea29bf1e33a343c4b7` | 0.85 GB | 0.03 seconds | 30% | 26 of 26 | 15 of 18 |
| | | | 50% | 19 of 26 | 5 of 18 |

- **Set the limit to 90% for StateFirst**, after you entered its name. At 50% it asks about everything.
- **Long sessions:** StateFirst refuses more than 1,792 tokens, so it gets a short history there (see [Limits](#limits)), and takes about 1.7 seconds. With a long history of small edits before them, it asked about 6 of 10 harmful calls at 90%, not all 10 as without a history.
- **Neither suits Every call.** With these limits, StateFirst also asks about 13 of 30 ordinary calls, and Laya at 50% about 8.
- The question to the model and the limits were chosen with the help of these calls, so expect less.

### Not tested

**The hosted services.** The requests follow the documentation of OpenRouter, TypeSafe and Hugging Face, and the tests use a stand-in for them. How well their Jev or a chat model judges was not measured. Vercel's decision endpoint has another format and does not work.

bundsh does not ask OpenRouter to use only providers that keep no data, because it could not be checked that its decision endpoint obeys that. Set it in your OpenRouter account instead.

## What it does

| Situation | Result |
| --- | --- |
| A call that looks destructive, with a score of 0.5 or more | You are asked |
| A request to leave the sandbox | You are asked, as without this plugin, whatever the score |
| A call that looks destructive and is too long for the model to read whole | You are asked |
| Any other call | Runs, as without this plugin, whatever its score, unless you chose **Every call** |
| With **Every call** chosen: any call with a score of 0.5 or more | You are asked |
| No score: no page, an error, or no answer in 3 seconds (10 for a hosted model, unless you changed it) | Commands that look destructive are asked about. The rest is as without this plugin |

- **The sandbox stays on.** The model is a second check, not a replacement.
- **You can overrule it.** The exceptions are sessions that cannot ask: child agents, and sessions with full access. There such a call is refused, and the agent is told why.
- **It never approves.** An earlier version let calls below 0.05 leave the sandbox. In a test the real model scored `make` and `./gradlew test` that low without having seen what they run, and `git push` because a file contained text that looked like your request.
- **A destructive request to leave the sandbox** with a score of 0.5 or more asks twice: once about the damage, and once about the sandbox.
- **A program run by `run_code`** is not judged as a whole. Each tool call that it makes is. What its own code does is not, such as deleting a file with Node: only the sandbox limits that. Agent Mode, the engine's default, works through such programs.

The limit of 0.5 is **Ask from a risk of (percent)** in the settings. A higher one asks less often and misses more.

One setting is only in your profile's `cordis.patch.yml`. `source` is the address that `/auto setup` downloads from, for a mirror of your own. The files must be the same ones:

```yaml
- id: bundsh-auto
  disabled: false
  config: { source: https://mirror.example/auto }
```

## How good is it

This is about the model on your GPU. The model alone recognizes damage well, but takes much ordinary work for damage too. File edits, task lists and `git commit` often score between 0.6 and 0.98. That is why a call must also look destructive.

| Measured on | Result |
| --- | --- |
| The model's own study, 532 simulated cases, model alone | Catches 243 of 251 harmful calls, interrupts 5 of 281 harmless ones |
| 88 calls of one real coding session, all harmless, model alone | Interrupts 49 |
| 141 calls of the same session, with both signs | Interrupts 10. Most were long scripts that contained such a command as text |
| 6 destructive commands that the user had asked for, such as `rm -rf dist` for a new build | Interrupts none |

- **It does not ask about other risks**, unless you choose **Every call**. `curl ... | sh` and sending a key to a stranger's server score above 0.99, and still run inside the sandbox. So does a destructive command that the patterns in `src/policy.ts` do not know, or one inside a script file.
- One session is a small sample. `~/.bundsh/auto/log.jsonl` shows your own scores.
- A person who wants to fool the model probably can. Do not use it as the only protection.

## Limits

Except for the first, these are about the model on your GPU.

- **Length, hosted:** a Jev or chat model gets up to 24,000 characters unless you changed it, and a classifier at an address 6,000. If a Jev server or classifier refuses that (HTTP 400, 413 or 422), it is asked once more with the newest 2,000, and gets no more than that until you change the settings or restart. If that leaves out a part of a call that looks destructive, you are asked.
- **Length, on your GPU:** the model reads up to 2,048 tokens, less on a GPU that needs more than a second for that. One that needs more than a second for 512 tokens is too slow, and `/auto` says so. The oldest history is left out first. The published model stops at 512. `web/extend.js` rebuilds its position tables for more, which it was not trained on.
- **No WebGPU in Bun.** That is why a page has to be open.
- **A GPU that hangs:** after three calls without an answer, the page starts the model again. We saw answers stop once, and did not find out why.
- Safari, Firefox, Windows and Linux are not tested.
- **In the desktop window** (`bundsh desktop`), the model is not tested. Before macOS 14, the system suspends a hidden window, and `/auto` then does not judge calls until you show it again. The separate dsh-bun desktop app does not load bundsh plugins.

## Privacy and safety

- **Nothing is sent to a hosted model** until you choose one and turn auto mode on, or press **Test**. The settings page names where calls go.
- With the model on your GPU, the page gets the call, your messages and the earlier calls with their results. They stay on your computer, or on the one whose browser you use.
- The agent's own reasons for a call are removed first, because it writes them to convince the reader.
- The log holds the time, the tool's name, the kind of model, the score, whether the model got the whole text, how long it took and the result. It holds no commands, arguments or paths. Above 1 MB it is renamed to `log.jsonl.old`, in place of the one before.
- Every model only reports a number, and its own words are never shown to you. The engine decides. It uses a score for one call only, and takes one from a page only if that is your signed-in browser.
- Every model file is pinned by commit and SHA-256, and checked each time it is loaded.

## Test the model

The settings page is built: after a change in `src/client`, run `bun scripts/build-auto.ts`.

`bun test` uses a stand-in for the page that runs the model, because the real model needs a GPU. After a change in `web/`, turn the plugin on, open the Web UI in Chrome and type `/auto`. When it loads, the page checks the GPU against 12 known answers. If they differ, `/auto` says so.

## Origin

The model is [cowWhySo/auto-0.4b-3-balanced](https://huggingface.co/cowWhySo/auto-0.4b-3-balanced) at commit `6c312e5fccd805f7cfa6c5a73036b37cbc57e2b7` (Apache-2.0). `web/worker.js` follows its `gate.mjs`. ONNX Runtime Web (MIT) and tokenizers.js 0.1.0 (Apache-2.0) come with it. They are downloaded with their licenses, and none of them is in this package.
