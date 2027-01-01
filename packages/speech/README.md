# @bundsh/speech

Speak instead of typing, and turn audio and video files into text. Your computer does all of it: no recording and no text is sent to a speech service.

It is on by default. To turn it off: `bundsh plugin disable speech`.

## Use it

- **Dictate:** press the microphone beside **Send**, speak, then press **Stop and insert the text**. The text appears where your caret was. Only you send it. Escape cancels.
- **Transcribe a file:** choose it in the **+** menu beside the message box. A text over 4,000 characters is attached as a file, so that it does not hide your message.
- **Ask the agent:** "Summarize `talks/monday.mp4`." It reads files of the workspace with its tool `transcribe`. A bundsh page has to be open, because only a browser can decode audio and video.

## Languages

It recognizes 75 languages and some of their dialects, in 37 downloads of 30 to 40 MB each. English, Russian, Ukrainian and Chinese come with bundsh. Download others under **Settings > Speech**, or when you first speak: the row beside the message box then names the size and the host, and waits for your click.

It does not notice by itself which language you speak. Until you choose one, it takes that of the page.

If you run bundsh from a clone, or npm left out the package `@bundsh/speech-models`, English and Chinese are downloads too.

## Limits

| | |
| --- | --- |
| A recording | 10 minutes |
| A file | 30 minutes and 200 MB. Chrome needs about 125 MB of memory for each minute of stereo while it decodes a file, so 3.7 GB for the longest. Mono takes half |
| Formats | What your browser can play. In Chrome: MP4, WebM, MKV, MP3, M4A, WAV, FLAC and Ogg |
| Microphone | Browsers allow it only on `localhost` and over HTTPS. Files also work elsewhere |
| Desktop window | The microphone was not tried there. On Linux, it probably does not work yet. Files do not need it |

The text appears after you stop, not while you speak.

## Speed and accuracy

On an Apple M4 Max in Chrome, a sentence is there less than half a second after you stop, or 0.8 seconds the first time. Half an hour of speech takes about a minute. Other computers are slower.

In our measurement with sentences read aloud, 7% of the English words and 11% of the Chinese characters were wrong. Expect more mistakes in noise, in meetings, and in names and technical words, so read the text before you send it.

[All measurements, and why we chose tinyasr](../../docs/SPEECH.md)

## Settings

| Setting of `bundsh-speech` | Default | What it does |
| --- | --- | --- |
| `language` | That of the page | What you speak. Change it under **Settings > Speech** |
| `source` | Hugging Face | Where languages are downloaded from, for networks that cannot reach it |

To use a mirror, add this to `~/.bundsh/profiles/bundsh/cordis.patch.yml`. The address must hold files such as `ja.tzf.gz`, and bundsh takes only those with the right SHA-256:

```yaml
- id: bundsh-speech
  config:
    source: https://mirror.example/tinyasr/models
```

## Safety and privacy

- **The microphone** turns on only after your click. It turns off when you stop, cancel or open another session or page.
- **A recording** stays in the page's memory, and is never written to disk. It does not even go to the engine.
- **The agent's tool** reads only files inside the workspace, also when a link leads out of it. Their text becomes part of the conversation, so your model provider gets it. The tool cannot use the microphone, and cannot download a language. Reviews with `/review` and runs of the inbox do not have it.
- **The speech engine** is WebAssembly, and the only thing it can reach is a clock.

It contacts only the host that downloads name, `huggingface.co`, and the file servers that it redirects to, and only when you click **Download**. Languages are kept in `~/.bundsh/speech`. **Remove** deletes one.

## Origin

[tinyasr](https://github.com/dkaraush/tinyasr), under the Apache License 2.0, at commit `82df8aa`. Its WebAssembly file is the one from that repository. We check its hash, but did not build it. [All notices](THIRD-PARTY-NOTICES.md)

## For developers

- `src/client` records, decodes and recognizes, in a worker. `src` keeps the languages and hands files of the agent to one open page.
- After a change in `src/client`, `src/shared.ts` or `src/models.generated.ts`, run `bun scripts/build-speech.ts`, and commit `lib`.
- To update tinyasr, change the commits in `scripts/sync-speech.ts` and run it. It goes online, and writes `assets` and `src/models.generated.ts`.
- Read [why it works this way](../../docs/SPEECH.md) before you change a limit, the module or the recognizer's settings. After an update of tinyasr, measure again with `scripts/bench-speech.ts`, and correct the numbers there.
- `bun scripts/speech-models.ts` downloads the two languages that the tests in Chrome need, into `dist/speech-models`. Without them, these tests are skipped.
