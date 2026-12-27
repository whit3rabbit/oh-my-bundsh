# @bundsh/bundle

The list of plugins that [bundsh](https://www.npmjs.com/package/bundsh) starts with. It holds no code.

| File | What it says |
| --- | --- |
| `cordis.patch.yml` | Which plugins the engine loads, and which of them ship switched off |
| `package.json` | The same plugins as dependencies, which the launcher links into the profile |

A plugin must be in both. The bundle loads after the engine's privacy layer, so it may only add rows whose ids start with `bundsh-`, and never change one of the engine's.

[Included plugins](https://github.com/whit3rabbit/oh-my-bundsh#included-plugins) says what each one does. To switch one, use `bundsh plugin enable <name>` or `bundsh plugin disable <name>`, not this file.

## Install

It is part of `bundsh` and is not on npm by itself:

```sh
npm install -g bundsh
```
