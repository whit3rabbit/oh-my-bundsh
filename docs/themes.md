# Themes

Choose a theme in **Settings > Themes**. This page is for those who want to make one, bring one along, or ship one with a plugin.

## Make a theme

1. Press **Get template**, or copy [`theme.json`](../packages/themes/template/theme.json).
2. Change the name, the `id` and three colors for each mode: `bg`, `surface` and `accent`. All other colors are made from them.
3. Press **Import** and select the file. The app shows the theme while the dialog is open, and keeps it only when you save.

Import the file again after a change. A theme with the same `id` is replaced.

```json
{
  "format": "bundsh-theme/v1",
  "id": "harbor",
  "name": "Harbor",
  "version": "1.0.0",
  "author": "You",
  "license": "MIT",
  "colors": {
    "light": { "bg": "#f7f9fb", "surface": "#ffffff", "accent": "#1f5fa8" },
    "dark": { "bg": "#101418", "surface": "#181e24", "accent": "#7cc4ff", "muted": "#9fb0c0" }
  },
  "syntax": { "dark": { "keyword": "#ff9ac1" } },
  "radius": { "md": "8px" },
  "tokens": { "dark": { "--dsw-specific-sidebar-fill": "#0b0e11" } }
}
```

| Field | Values |
| --- | --- |
| `colors` | `light`, `dark` or both. In a mode that is missing, the engine keeps its own look |
| | Required: `bg` (the page), `surface` (panels, cards, message box), `accent` (main buttons, links) |
| | Optional: `surface-solid` (menus, dialogs), `sidebar`, `text`, `muted`, `border`, `hover`, `selected`, `on-accent`, `focus`, `success`, `warning`, `danger`, `code-bg` |
| `syntax` | `constant`, `string`, `comment`, `keyword`, `parameter`, `function`, `string-expression`, `punctuation`, `link` |
| `radius` | `xs`, `sm`, `md`, `lg`, `xl`, `panel`: corners from `0px` to `32px` |
| `tokens` | Single color tokens of the engine: `--dsw-alias-*`, `--dsw-specific-*`, `--shiki-token-*`. They win over everything above. The engine may rename them in a new version |

A color can be any CSS color, such as `#7cc4ff`, `rgb(124 196 255)` or `oklch(0.8 0.1 240)`. An editor that knows JSON Schema completes and checks the file with [`schema.json`](../packages/themes/template/schema.json).

**Readability.** Main text with a contrast below 3 to 1 is refused, because an approval prompt could not be read. Signals, lesser text, buttons and code colors below that are moved until they can be read, and the import says how many. Backgrounds are made solid.

## Themes made for others

| File | What is read |
| --- | --- |
| `theme.json` of the [DSH Theme plugin](https://github.com/gulagala001/dsh-theme-plugin) (`dsh-theme-plugin/v1`) | Its tokens. Select its stylesheets too if it has some |
| `.omd-skin.json` | Colors and corners |
| Skin Center skin | The tokens in `skin.css`. Select `skin.json` too for the name and license |
| Dream Skin pack, or a list of `--dsw-*` tokens | The tokens |

Only colors and corner sizes come along. Wallpapers, fonts, layouts, animations and scripts do not, and the import names what it left out. A skin that relies on its wallpaper will look plainer. Themes that are plugins with code of their own cannot be imported. For a ZIP file, unpack it and select the files in it.

Of the 68 skins in [dsh-skins](https://github.com/zhu1090093659/dsh-skins) on 2026-12-27, 65 can be imported. The other three set no background and text color.

**Export** writes a theme for bundsh or for the DSH Theme plugin. Check the license before you pass on a theme that someone else made: many skins do not allow every use.

## Themes in a plugin

A plugin for bundsh can add themes. They are checked like an import, and `register` throws when one is not valid or its `id` is taken.

```js
export const name = 'my-themes'

export function apply(ctx) {
  // Runs only while @bundsh/themes is on, so the plugin also works without it.
  ctx.inject(['bundshThemes'], (inner) => {
    inner.effect(() => inner.bundshThemes.register({
      format: 'bundsh-theme/v1',
      id: 'harbor',
      name: 'Harbor',
      colors: { dark: { bg: '#101418', surface: '#181e24', accent: '#7cc4ff' } },
    }))
  })
}
```

| Method | |
| --- | --- |
| `register(theme)` | Adds a theme and returns a function that removes it |
| `list()` | Every theme: `id`, `name`, `origin`, `modes`, `swatches`, `author`, `license` |

## If the app cannot be read

```sh
bundsh plugin disable themes
```

Then restart `bundsh`. Your themes stay in `~/.bundsh/themes`.
