# Themes

Choose a theme in **Settings > Themes**. This page is for those who want to make one, share one, bring one along, or ship one with a plugin. For the animated pet, see [PETS.md](PETS.md).

- [Make a theme](#make-a-theme): three colors for each mode are enough
- [Add a background](#background): a picture, an animation or an effect
- [Put it into a ZIP file](#a-theme-in-a-zip-file) to share it with its pictures
- [Import themes made for others](#themes-made-for-others)
- [Ship themes in a plugin](#themes-in-a-plugin)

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
  "dark": { "effect": "aurora", "overlay": "snow", "sidebar": "page", "strength": 0.8 }
}
```

| Field | Values |
| --- | --- |
| `effect` | `aurora`, `waves` or `dots`, drawn in the accent color |
| `picture` | A still PNG, JPEG or WebP picture of at most 4 MB and 3840 x 2400 pixels. See [Name a picture](#name-a-picture) |
| `animation` | Frames in one picture, see [Animations](#animations). If there are several of `picture`, `animation` and `effect`, the first in this order counts |
| `overlay` | An animated layer over one of these three: `rain`, `snow`, `flares`, `lightning`, `fireflies`, `sunbeams` or `lake` (fog and ripples aligned with Ink Lake). Alone it does nothing |
| `sidebar` | `plain` (default), `page` to continue the page's, or a picture of its own, such as `{ "picture": "backgrounds/side.webp" }`, which is always still |
| `strength` | From 0 to 1. At 1 it is as strong as it can be while text stays easy to read. Default: 0.8 |
| `blur` | From 0 to 40 pixels, for still pictures |
| `fit` | `cover` (default), `contain` or `tile` |

An older bundsh leaves out what it does not know, and uses the colors.

**Tide**, **Orbit**, **Rain** and **Pulse** under **Settings > Themes > Background** are choices of the user. A theme cannot name them, but it can bring an animation of its own.

### Name a picture

| Way | Looks like | Use it when |
| --- | --- | --- |
| A path | `"picture": "backgrounds/dark.webp"` | The theme is in a [ZIP file](#a-theme-in-a-zip-file). The path starts at the folder of `theme.json` |
| Data | `"picture": "data:image/webp;base64,…"` | Everything should be in one JSON file. **Export** writes it like this |

An address such as `https://…` is left out: nothing is ever loaded for a theme.

Without a ZIP file, you can also select `theme.json` and its still pictures together in the import dialog. The page then makes large ones smaller. Animations need a ZIP file or data, because their frames must keep their size.

### Animations

They have the layout of the whale that DeepSeek plays on its home page: frames of one size in rows, from left to right, in one PNG or WebP picture.

```json
"animation": { "atlas": "backgrounds/whale.webp", "width": 192, "height": 108, "columns": 12, "frames": 137, "fps": 24, "ink": true }
```

- `width` and `height` are those of one frame. The picture must be exactly `columns` frames wide, and as many rows high as the frames need. Here that is 2304 x 1296.
- A frame may have at most 384 x 216 pixels, and all frames together 24 MB, at 4 bytes a pixel. At most 24 frames a second, and 12 while it keeps moving.
- With `ink`, each pixel is a dot in the accent color: red is its size and green its opacity. Without it, frames are ordinary pictures.
- To make one from a GIF, choose the GIF as your own background. The result is in `~/.bundsh/themes/backgrounds`, and its numbers are in `background.json`.
- To draw one with a program, start from [`scripts/draw-backgrounds.ts`](../scripts/draw-backgrounds.ts), which makes the four that come with bundsh.

## A theme in a ZIP file

One file to share, with pictures that everyone can open and change. **Import** reads it as it is: do not unpack it.

```text
harbor.zip
  theme.json               required
  backgrounds/dark.webp    pictures that theme.json names
  backgrounds/light.webp
  LICENSE, README.md       for people, bundsh does not read them
```

```json
{
  "format": "bundsh-theme/v1",
  "id": "harbor",
  "name": "Harbor",
  "author": "You",
  "license": "MIT",
  "colors": {
    "light": { "bg": "#f7f9fb", "surface": "#ffffff", "accent": "#1f5fa8" },
    "dark": { "bg": "#101418", "surface": "#181e24", "accent": "#7cc4ff" }
  },
  "background": {
    "light": { "picture": "backgrounds/light.webp", "sidebar": "page", "strength": 0.6 },
    "dark": { "picture": "backgrounds/dark.webp", "overlay": "fireflies", "sidebar": "page" }
  }
}
```

In the folder of the theme on macOS or Linux:

```sh
zip -r ../harbor.zip .
```

On Windows, select the files, then right-click and choose **Compress to ZIP file**. A ZIP file of the whole folder works too, also the one that GitHub makes of a repository.

- **One theme for each ZIP file**, of at most 11 MB, 24 MB unpacked and 200 files. The pictures that the theme names may have 9 MB together.
- **Pictures are taken as they are.** Data in a photo, such as the place where it was taken, stays in it. Remove it before you share the file.
- **Other formats work too:** a DSH Theme, `.omd-skin.json` or Skin Center skin can be in the ZIP file with its stylesheets and wallpaper.
- Fonts, videos, scripts and everything else in the file are ignored.

The saved theme is one JSON file with the pictures in it, in `~/.bundsh/themes`. To change a theme, keep your folder and import a new ZIP file.

## Share a theme

- State a `license`, and name yourself as `author`. The import shows the license, and the card of the theme shows the author.
- Use only pictures and palettes that you may pass on. The import does not check that.
- Look at both modes, at an approval prompt and at code before you share it. Read the notes in the import dialog: they name everything that was left out or changed.
- **Export** gives any theme back as one JSON file, with its pictures, for bundsh or for the DSH Theme plugin. The second one has no background.
- To propose one for bundsh itself, open a pull request that adds it to [`builtin.ts`](../packages/themes/src/builtin.ts). A palette of someone else needs a license that allows it, and a row in [`THIRD-PARTY-NOTICES.md`](../packages/themes/THIRD-PARTY-NOTICES.md).

## If an import is refused

| Message | What to do |
| --- | --- |
| `The dark colors cannot be read: …`, or `light` | Set `text`, or change `bg`, until the contrast is at least 3 to 1 |
| `"colors.dark" needs a color for: …` | Add `bg`, `surface` and `accent`, or remove the mode |
| There is no theme in this ZIP file | Put `theme.json` into it |
| There are several themes in this ZIP file | Make one ZIP file for each |
| Left out: the picture …, which was not found | Compare the path in `theme.json` with the one in the ZIP file |
| Left out: … does not have the size that its frames need | Compare `width`, `height`, `columns` and `frames` with the picture |
| Left out: … not a still PNG, JPEG or WebP | Convert it. SVG, GIF, animated WebP and videos do not work |

## Themes made for others

| File | What is read |
| --- | --- |
| `theme.json` of the [DSH Theme plugin](https://github.com/gulagala001/dsh-theme-plugin) (`dsh-theme-plugin/v1`) | Its tokens. Select its stylesheets too if it has some |
| `.omd-skin.json` | Colors and corners |
| Skin Center skin | The tokens in `skin.css`. Select `skin.json` too for the name and license |
| Dream Skin pack, or a list of `--dsw-*` tokens | The tokens |

Colors, corner sizes and the pictures of wallpapers come along. If the wallpaper is a file of its own, select it together with the others, or select a ZIP file with all of them. Videos, SVG pictures, fonts, layouts and scripts do not come along, and the import names what it left out. Text stands on a calmer wallpaper than in the original, so that it can be read. Themes that are plugins with code of their own cannot be imported.

Of the 68 skins in [dsh-skins](https://github.com/zhu1090093659/dsh-skins) on 2026-12-27, 65 can be imported. The other three set no background and text color.

Check the license before you pass on a theme that someone else made: many skins do not allow every use.

## Themes in a plugin

A plugin for bundsh can add themes. They are checked like an import, and `register` throws when one is not valid or its `id` is taken. Pictures must be data here, because there is no ZIP file.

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
| `list()` | Every theme: `id`, `name`, `origin`, `modes`, `swatches`, `author`, `license`, `background` |

## If the app cannot be read

```sh
bundsh plugin disable themes
```

Then restart `bundsh`. Your themes stay in `~/.bundsh/themes`.
