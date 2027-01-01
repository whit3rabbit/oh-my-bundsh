# @bundsh/ghostty

Draws the shell tabs of the right sidebar with [Ghostty](https://ghostty.org)'s terminal emulator instead of xterm.js. It runs in the browser, through [gespenst](https://github.com/tobilg/gespenst).

Only the drawing changes. The engine still starts and keeps the shells, so your login shell stays the default, the arrow beside **New terminal** still offers the others (`bash`, `zsh`, `fish` and so on), and a page reload finds the same shell again.

The terminal, about 1.8 MB, or 0.65 MB as it is sent, comes from bundsh itself when you open the first shell tab. It contacts nothing else. If it cannot start, the tabs use xterm.js until you reload the page, your shells keep running, and the browser's console says why.

Shells in the panel at the bottom come from [sidebar](../sidebar), which draws them with xterm.js.

It is on by default. To go back to xterm.js yourself, run `bundsh plugin disable ghostty` and restart `bundsh`.

## With the keyboard or a screen reader

A terminal gives every key to its program, also Tab. Two shortcuts belong to bundsh instead:

| Keys | What they do |
| --- | --- |
| Cmd+Shift+Period, or Ctrl+Shift+Period on Windows and Linux | Leaves the terminal and goes to the next control |
| Cmd+Shift+Comma, or Ctrl+Shift+Comma | Turns the screen reader mode on or off |

In the screen reader mode, the text on the screen is there for screen readers, which otherwise find only a picture. It is off at first, because a screen reader may then read all that a program writes. The choice counts for every terminal of this plugin and of [sidebar](../sidebar), until you change it in the same browser. It does nothing in the engine's own terminal, which you get without this plugin.

Change the keys under **Settings > General > Keyboard shortcuts**. A screen reader says the keys in effect when it reaches the terminal. The mode was tested for the text that it offers, not yet with VoiceOver, NVDA or Orca.

## Different from xterm.js

- Shift+Enter sends its own code (`ESC [27;2;13~`), as the Ghostty app does. Programs that know it start a new line. A plain `zsh` or `bash` prompt may show part of the code instead of running the command.
- Ctrl+Shift+C copies a selection even when the browser disables the Clipboard API over HTTP.
- Legacy mouse reporting uses a single byte per coordinate. With a text-only engine, clicks past column or row 95 are ignored because the engine would change the bytes. Engines with `TerminalView.writeBinary` preserve them. SGR mouse reporting works with either engine.
- The right-click menu has no **Copy** for terminal text. Use the keyboard.
- A window that only watches a terminal follows a changed font size once you take control there.
- The cursor does not adapt its color to the character under it.
- Slightly fewer lines of scrollback are kept than configured.

Tested in Chromium on macOS. Japanese input and dead keys were tested with simulated events, not with a real input method.

## Change it

Browsers cannot load TypeScript, so this package also holds what they load, in `lib`. After a change here, or after an engine update, run this and commit the result:

```sh
bun scripts/build-ghostty.ts
```

Run `bun test tests/ghostty.test.ts tests/ghostty-browser.test.ts` with Chrome or Chromium and Python 3 installed. The browser test opens a fresh profile and checks what a real shell receives. Set `BUNDSH_DSH_BIN` to test another engine build.

The build needs the engine's dependencies, which `bun run engine:build` installs. A test fails when `lib` is out of date.

| Path | What it is |
| --- | --- |
| `src/client/terminal.tsx`, `LazyTerminalBody.tsx`, `index.ts` | Follow the engine's files of the same name. A test fails when those change, so that you can carry the change over |
| `src/client/terminal-access.ts` | The two commands above. `sidebar` has the same file for its own terminals, because each plugin works without the other |
| `src/client/emulator.ts`, `keys.ts` | Correct where gespenst differs from xterm.js: sizes, shortcuts, copying, input methods |
| `src/engine` | Copied from the engine. Never edit it |
| `lib` | Built. Never edit it |

## Origin

- `src/engine`, and the files that follow the engine's, come from `packages/client/ui-sidebar-terminal` of [dsh-bun](https://github.com/whit3rabbit/dsh-bun), under [its MIT license](src/engine/LICENSE), at the commit that `upstream/dsh-bun` points to.
- `lib/client.terminal.js` contains gespenst 0.2.0, Ghostty and xterm.js's fit addon, all MIT. [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) has their commits and licenses.
