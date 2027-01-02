# Speech: why it works this way

This is for people who maintain the [`speech`](../packages/speech/README.md) plugin, or ask why it is built like this. How to use it is in its README. All measurements are from January 1, 2027, and [can be repeated](#how-to-measure-again).

## What it is for

- **Accessibility:** typing is hard or impossible for some users, and a message to an agent is often long.
- **Recordings in a project:** a meeting or a screen recording becomes text that the user and the agent can work with.

The condition was that no recording goes to a speech service. bundsh has no telemetry and goes online only when a feature needs it, and a voice says more about a person than a typed message does.

## Why tinyasr

| | Languages | Download | Where it runs | Why not |
| --- | --- | --- | --- | --- |
| **[tinyasr](https://github.com/dkaraush/tinyasr)**, chosen | 75 | 0.9 MB, and 30 to 40 MB for a language group | In the page, as WebAssembly | |
| The browser's own recognition (Web Speech API) | Depends on the browser | None | [Some browsers send the audio to a web service by default](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) | We could not promise where a recording goes |
| The engine's voice input with DeepSeek | | None | DeepSeek's servers | Sends each recording away, and needs an account or a key |
| The engine's voice input with SenseVoice | 5 | About 239 MB, and a runtime | A Node process with a native library | Good in its five languages, but large, and has no Spanish, French, German, Russian or Portuguese. Each system needs its own build |
| Whisper in the page | 99 | 41 MB (Tiny), 77 MB (Base), 249 MB (Small) | In the page | Tiny and Base make more mistakes at a larger size. Small is seven times as large |

The sizes of Whisper are those of the 8-bit files of [onnx-community](https://huggingface.co/onnx-community), encoder and decoder together. A user can still install the engine's voice input. It then takes the place beside Send, and ours steps back.

### Accuracy, as tinyasr measured it

Mistakes in percent on FLEURS, where people read sentences aloud. Lower is better. English, Russian, Spanish and French count wrong words, Chinese counts wrong characters. From [tinyasr's benchmark](https://dkaraush.github.io/tinyasr/benchmark.html), as it was at the commit that we use. We did not repeat the numbers of the other models.

| | tinyasr | Whisper Tiny | Whisper Base | Whisper Small | SenseVoice | Whisper Large v3 |
| --- | --- | --- | --- | --- | --- | --- |
| English | 7.8 | 14.2 | 11.7 | 6.7 | 7.7 | 4.1 |
| Chinese (Simplified) | 10.0 | 34.7 | 21.6 | 13.1 | 8.3 | 8.1 |
| Russian | 5.1 | 34.6 | 20.2 | 10.0 | | 3.4 |
| Spanish | 5.7 | 18.5 | 10.7 | 5.7 | | 2.8 |
| French | 8.8 | 45.5 | 26.3 | 14.4 | | 5.5 |

So it is not the most accurate. Whisper Large v3 makes only about half as many mistakes in English and Spanish, but is a download of 3 GB. Among those that are a small download, it is clearly the best for our languages. SenseVoice is better in Chinese.

Read speech is the easy case. In the same benchmark, tinyasr gets 28% of the words wrong in English meetings. That is why the text goes into the message box, and is never sent by itself.

### Risks that we took

- **It is young:** published in November 2026, and nearly all changes are by one person. We pin a commit and the hash of each file, so nothing changes without a pull request here.
- **We did not build its WebAssembly file.** Instead it can reach nothing: it may import only a clock, and a test compares its imports.

## What we measured

On an Apple M4 Max with 36 GB and Chrome 159, without a window, with the files that ship.

### Recognition

| | English | Chinese (Simplified) |
| --- | --- | --- |
| Clips from FLEURS | 23, 196 seconds | 9, 112 seconds |
| Wrong words | 7.2% | |
| Wrong characters | 3.6% | 11.1% |
| Speed, clips of about 10 seconds | 35 times real time | 27 times |
| Speed, 5 minutes in one piece | 34 times | 34 times |
| Loading the model | 0.2 seconds | 0.2 seconds |
| Memory of the module | 94 MB | 119 MB |

This is a small sample. It shows only that we lose no accuracy in how we use tinyasr: its own numbers are 7.8% and 10.0%. Numbers and names that are written differently count as mistakes.

It means for a user:

- After **Stop**, the text of an 8 second recording is there in 0.4 seconds, and in 0.8 seconds the first time.
- Half an hour takes about a minute. An ordinary laptop is slower. We did not measure one.

### Choices that we tested

| | Mistakes, English / Chinese | Speed, 5 minutes, English / Chinese | Decision |
| --- | --- | --- | --- |
| As it ships: 4 candidates, plain SIMD | 7.2% / 11.1% | 34 / 34 times | |
| 1 candidate instead of 4 | 7.7% / 11.8% | 41 / 53 times | No: nobody notices the time, but everyone corrects mistakes |
| Build with relaxed SIMD | 7.0% / 10.7% | 39 / 38 times | No: about 15% faster, but not every browser runs it, so we would ship and test two |
| Louder recordings, up to 0.3, 0.6 or 0.9 of the maximum | No better | The same | No |

Mistakes are wrong words in English and wrong characters in Chinese. The differences in mistakes are only a few words or characters, so the speed is the clear result. We tested the last row earlier, outside Chrome.

**One thread:** several threads need shared memory, which browsers allow only on pages with two isolation headers. The engine does not send them, and they could break its previews of other pages. One thread is fast enough.

### Memory for files

The browser decodes a whole file at once. This is the largest process of Chrome meanwhile, in five runs each, which differed by less than 4%:

| AAC in M4A | Memory | Time to decode |
| --- | --- | --- |
| 10 minutes, stereo | 1.3 GB | 0.5 seconds |
| 20 minutes, stereo | 2.5 GB | 1.0 seconds |
| 30 minutes, mono | 1.9 GB | 0.9 seconds |
| 30 minutes, stereo | 3.7 GB | 1.5 seconds |
| 60 minutes, stereo (one run) | 7.3 GB | 2.7 seconds |

That is about 125 MB for each minute of stereo, and the reason for **the limit of 30 minutes**. It is a compromise: a computer with 8 GB will feel a long stereo file. Longer ones would need a decoder that works piece by piece, which the browser has only for the sound itself. Taking the sound out of an MP4 or MKV would be a new dependency.

### The page

Opening bundsh takes 1.29 seconds with the plugin and without it (median of 16 loads each). The script in the page is 71 KB, or 24 KB compressed. The recognizer and a model are loaded at the first recording, and let go after 2 minutes without one.

## Other decisions

**No model comes with bundsh.** Each is a download, on a click that names the size and the host. All 37 would be more than 1 GB. The price: the microphone needs a download of 30 to 40 MB before its first use, so it does not work offline until then.

**English and Chinese could come with it later,** in an npm package of their own, `@bundsh/speech-models`. The plugin already looks for it. In Git, each update would add up to 71 MB for good, and inside `bundsh`, each release would make everyone download them again. The package must be [added to npm by hand](maintaining.md#add-a-package-to-npm) first. The commit that took it out of `scripts/pack-npm.ts` before 0.0.9 shows what to put back.

**The page recognizes, not the engine.** The microphone and the decoders for audio and video are in the browser. In the engine we would need a program such as FFmpeg, which we neither ship nor take from `PATH`. So a recording never leaves the page. The price: the tool `transcribe` needs an open page.

**The agent's tool cannot download, and cannot hear.** A model can be talked into things by what it reads. So it gets only the text of files that it could read anyway.

**The user chooses the language.** tinyasr can guess it, with 4 MB more. But a wrong guess on a short sentence gives nonsense, and most people speak one language.

**The text comes after Stop,** not while speaking. That is simpler, and tinyasr is more accurate on a finished recording than live. It is the first thing to add if users ask for it.

## Not tested

- A real microphone, and recording in the desktop window
- Safari, Firefox and Windows
- Computers with less memory or a slower processor
- Real dictation: accents, noise, and the words of programmers, such as names of functions. FLEURS has none of these, so expect more mistakes there

## How to measure again

Do this after each update of tinyasr, and compare with the table above:

```sh
bun scripts/speech-models.ts
bun scripts/bench-speech.ts en-ru-uk en clips/en_us/dev clips/en_us.tsv
bun scripts/bench-speech.ts zh zh-Hans clips/cmn_hans_cn/dev clips/cmn_hans_cn.tsv
```

`SHOW=1` also prints each text beside what was said. The clips are the first ones of the `dev` part of [FLEURS](https://huggingface.co/datasets/google/fleurs) by Google ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)): `data/<language>/audio/dev.tar.gz` and `data/<language>/dev.tsv`. Close other programs first. An earlier run on a busy computer showed a third less speed.
