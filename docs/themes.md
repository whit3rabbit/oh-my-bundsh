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
| `background` | See [Background](#background) |
| `tokens` | Single color tokens of the engine: `--dsw-alias-*`, `--dsw-specific-*`, `--shiki-token-*`. They win over everything above. The engine may rename them in a new version |

A color can be any CSS color, such as `#7cc4ff`, `rgb(124 196 255)` or `oklch(0.8 0.1 240)`. An editor that knows JSON Schema completes and checks the file with [`schema.json`](../packages/themes/template/schema.json).

**Readability.** Main text with a contrast below 3 to 1 is refused, because an approval prompt could not be read. Signals, lesser text, buttons and code colors below that are moved until they can be read, and the import says how many. Backgrounds are made solid.

## Background

A theme can bring a background for each mode. The user can choose another one, or none.

```json
"background": {
  "dark": { "effect": "aurora", "sidebar": "page", "strength": 0.8 }
}
```

| Field | Values |
| --- | --- |
| `effect` | `aurora`, `waves` or `dots`, drawn in the accent color |
| `picture` | A still PNG, JPEG or WebP picture of at most 4 MB, as `data:image/webp;base64,…`. Addresses and paths are left out |
| `animation` | Frames in one picture, see below. Use one of `effect`, `picture` and `animation` |
| `overlay` | Optional animated layer over the page background: `rain`, `snow`, `flares`, `lightning`, `fireflies` or `sunbeams` |
| `sidebar` | `plain` (default), `page` to continue the page's, or `{ "picture": "data:…" }` |
| `strength` | From 0 to 1. At 1 it is as strong as it can be while text stays easy to read. Default: 0.8 |
| `blur` | From 0 to 40 pixels, for still pictures |
| `fit` | `cover` (default), `contain` or `tile` |

An older bundsh leaves the background out and uses the colors.

**Animations** have the layout of the whale that DeepSeek plays on its home page: frames of one size in rows, from left to right, in one PNG or WebP picture.

```json
"animation": { "atlas": "data:image/webp;base64,…", "width": 192, "height": 108, "columns": 12, "frames": 137, "fps": 24, "ink": true }
```

- A frame may have at most 384 x 216 pixels, and all frames together 24 MB, at 4 bytes a pixel. At most 24 frames a second, and 12 while it keeps moving.
- With `ink`, each pixel is a dot in the accent color: red is its size and green its opacity. Without it, frames are ordinary pictures.
- To make one from a GIF, choose the GIF as your own background. The result is in `~/.bundsh/themes/backgrounds`, and its numbers are in `background.json`.
- bundsh ships four built-in animated backgrounds (`tide`, `orbit`, `rain` and `pulse`) in `packages/themes/backgrounds/`, generated in this exact format by `bun scripts/draw-backgrounds.ts`.

## Themes made for others

| File | What is read |
| --- | --- |
| `theme.json` of the [DSH Theme plugin](https://github.com/gulagala001/dsh-theme-plugin) (`dsh-theme-plugin/v1`) | Its tokens. Select its stylesheets too if it has some |
| `.omd-skin.json` | Colors and corners |
| Skin Center skin | The tokens in `skin.css`. Select `skin.json` too for the name and license |
| Dream Skin pack, or a list of `--dsw-*` tokens | The tokens |

Colors, corner sizes and the pictures of wallpapers come along. If the wallpaper is a file of its own, select it together with the others. Videos, SVG pictures, fonts, layouts and scripts do not come along, and the import names what it left out. Text stands on a calmer wallpaper than in the original, so that it can be read. Themes that are plugins with code of their own cannot be imported. For a ZIP file, unpack it and select the files in it.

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
