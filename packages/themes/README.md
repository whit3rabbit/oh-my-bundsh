# @bundsh/themes

Changes the colors of the whole Web UI, and can put a picture or an animation behind it. Twenty-one themes are included, you can import others, and you can make your own from three colors.

It is on by default, but nothing changes until you choose a theme or a background. To turn it off, run `bundsh plugin disable themes` and restart `bundsh`.

## Use it

Open **Settings > Themes** and click a theme. **Engine default** brings the usual look back. There are no slash commands and no tools for the agent.

- **Import** reads a ZIP file with a theme and its pictures, a single file or pasted text, and shows the theme before you save it.
- **Get template** saves a file to start your own theme from.
- **Export** saves a theme for bundsh or for the DSH Theme plugin. **Delete** is there for themes that you saved.

[How to make, share and import themes](../../docs/THEMES.md) has the format, the layout of a ZIP file, the files that can be imported, and the API for other plugins.

## Background

Choose **Ink Lake** for a 3840 × 2160 landscape with drifting fog and ripples across the water below the bridge. Set **Page** and **Sidebar** to **From the theme**, **Overlay** to **Lake mist** and **Motion** to **Keep moving** for continuous drift.

Under the themes, in **Background**. It is off until you choose one, or a theme that brings one. What you choose stays when you change the theme.

| Setting | Choices |
| --- | --- |
| Page | **From the theme**, **None**, **Effect** (Aurora, Waves or Dots, in the colors of the theme), **Animation** (Tide, Orbit, Rain or Pulse, seamlessly looping dot atlases in DeepSeek's format) or **My picture** |
| Sidebar | **From the theme**, **Plain**, **Continue the page's** or **My picture**, which is always still. This is the left sidebar. The right one stays plain |
| Overlay | **None**, **Rain**, **Snow**, **Lens flares**, **Lightning**, **Fireflies**, **Light rays** or **Lake mist**, drawn over any background while keeping blur on still pictures and text readable |
| Motion | **Play once** when the page opens, **Keep moving** or **Still** |
| Strength, Blur, Size | Blur is for still pictures |

- **Pictures** can be PNG, JPEG, WebP, GIF or AVIF. The page redraws them before they are stored, at most 2560 pixels wide or high, which also removes data such as the place where a photo was taken.
- **Animated pictures** become smaller, and lose frames if they are long: at most 384 x 216 pixels and 24 frames a second, or 12 while they keep moving. A very long one is cut, and the page says so. The desktop window on a Mac and Safari cannot read their frames, so only the first one is used. Add them in Chrome or Edge, and they move in the desktop window too.
- **Text stays readable.** The app measures the lightest and darkest part of the picture, and limits its strength. Approvals, menus, dialogs, code, the editor and terminals keep a solid color.
- **It costs little.** Nothing runs for a still background, in a hidden window, after a minute without input, or if your system asks for less motion. On a Mac with an M4 Max, **Keep moving** took about 5 % of one CPU core, most of it in the browser's graphics process.

## How it works

- **The engine does the coloring.** The page sets one layer of tokens with the engine's `theme.overrideTokens`. Light, Dark and System under **General** work as before.
- **No flash at the start.** The engine half adds the chosen colors to the page as a style, and the browser half removes it once its layer is there.
- **Only colors, lengths and pictures.** Every value is read into numbers and written again, so no address, rule or script of a theme can reach the page. Token names must match a pattern. Pictures are checked by their first bytes, and only PNG, JPEG and WebP get through.
- **Text stays readable.** See [Readability](../../docs/THEMES.md#make-a-theme).
- **No requests.** Themes and pictures come from files that you select. The model has no tool for them.

## Files

In `~/.bundsh/themes/`: `state.json` with your choice, and `<id>.theme.json` for each theme that you saved, with its pictures. At most 200 themes, of 2 MB each without their pictures. `background.json` has your background, and `backgrounds/` its pictures, of at most 4 MB each. A picture that you no longer use is deleted.

## Known limits

- The editor in the sidebar keeps its own colors for code, and terminals take only background and text from a theme.
- Another window that is open shows a new theme or background after a reload.
- No videos and no SVG pictures.
- The Trajectory view and the header of the Plugins page stay plain.

## Development

After a change in `src/client`, `src/background.ts`, `src/color.ts`, or to `template/theme.json`:

```sh
bun scripts/build-themes.ts
```

After a change to `scripts/draw-backgrounds.ts`:

```sh
bun scripts/draw-backgrounds.ts
```

## Origin

The idea, and one of the formats, are from [dsh-theme-plugin](https://github.com/gulagala001/dsh-theme-plugin) (MIT, commit `9dd59a320e0ebcf0bf10ae661fb41222dca2dc88`). No code was taken from it. The palettes of others are listed in [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
