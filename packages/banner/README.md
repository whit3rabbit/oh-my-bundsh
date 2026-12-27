# @bundsh/banner

Prints one line in the terminal when bundsh starts, with the version of its plugins:

```text
bundsh plugins <version>
```

It does nothing else and contacts nothing. The line goes to stderr, because stdout can carry a reply.

To turn it off, run `bundsh plugin disable banner` and restart `bundsh`.

## Start your own plugin from it

This is the smallest working plugin. [Add a plugin](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/AGENTS.md#add-a-plugin) lists what to change in a copy.

## Install

It is part of [bundsh](https://www.npmjs.com/package/bundsh) and is not on npm by itself:

```sh
npm install -g bundsh
```
