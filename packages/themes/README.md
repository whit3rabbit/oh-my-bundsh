# @bundsh/themes

Changes the colors of the whole Web UI. Twenty themes are included, you can import others, and you can make your own from three colors.

It is on by default, but nothing changes until you choose a theme. To turn it off, run `bundsh plugin disable themes` and restart `bundsh`.

## Use it

Open **Settings > Themes** and click a theme. **Engine default** brings the usual look back. There are no slash commands and no tools for the agent.

- **Import** reads a file or pasted text, and shows the theme before you save it.
- **Get template** saves a file to start your own theme from.
- **Export** saves a theme for bundsh or for the DSH Theme plugin. **Delete** is there for themes that you saved.

[How to make, import and ship themes](../../docs/themes.md) has the format, the files that can be imported, and the API for other plugins.

## How it works

- **The engine does the coloring.** The page sets one layer of tokens with the engine's `theme.overrideTokens`. Light, Dark and System under **General** work as before.
- **No flash at the start.** The engine half adds the chosen colors to the page as a style, and the browser half removes it once its layer is there.
- **Only colors and lengths.** Every value is read into numbers and written again, so no address, rule or script of a theme can reach the page. Token names must match a pattern.
- **Text stays readable.** See [Readability](../../docs/themes.md#make-a-theme).
- **No requests.** Themes come from files that you select. The model has no tool for them.

## Files

In `~/.bundsh/themes/`: `state.json` with your choice, and `<id>.theme.json` for each theme that you saved. At most 200 themes, of 2 MB each.

## Known limits

- The editor in the sidebar keeps its own colors for code, and terminals take only background and text from a theme.
- Another window that is open shows a new theme after a reload.
- No wallpapers.

## Development

After a change in `src/client`, or to `template/theme.json`:

```sh
bun scripts/build-themes.ts
```

## Origin

The idea, and one of the formats, are from [dsh-theme-plugin](https://github.com/gulagala001/dsh-theme-plugin) (MIT, commit `9dd59a320e0ebcf0bf10ae661fb41222dca2dc88`). No code was taken from it. The palettes of others are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
