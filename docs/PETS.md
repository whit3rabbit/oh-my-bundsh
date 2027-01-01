# Pets

The [pet](../packages/pet/README.md) is a small animated figure that shows what your sessions are doing. This page is for those who want to draw their own, add one from a file, or share one.

A pet is one picture with all its frames, a **sheet**, and a small `pet.json` with its name. The format is that of Codex and [Petdex](https://petdex.dev), so a pet made for them works here, and yours works there.

## Add a pet from a ZIP file

1. Turn the pet on if you have not yet: `bundsh plugin enable pet`, then restart `bundsh`.
2. Open **Settings > Pet** and press **Import a ZIP file**.
3. Select the file. The pet is used at once.

If you have a pet with the same `id`, bundsh asks before it replaces that one. **Remove** deletes it again. This never goes online, and works without a connection to Petdex. A ZIP file that you downloaded from Petdex works too.

```text
biscuit.zip
  spritesheet.webp    required, or spritesheet.png
  pet.json            its name, author and license
```

- One pet for each ZIP file. The two files may be in a folder. Everything else is ignored.
- The sheet may have at most 8 MB, and the ZIP file 9 MB.

## Make your own

### 1. Draw the sheet

A PNG or WebP picture of **1536 x 1872** pixels with a transparent background: 8 columns and 9 rows of cells, each **192 x 208** pixels. Each row is one animation, and its frames start at the left.

| Row | Animation | Frames | One round takes | Plays when |
| --- | --- | --- | --- | --- |
| 1 | `idle` | 6 | 1100 ms | Nothing happens |
| 2 | `running-right` | 8 | 1060 ms | You drag it to the right |
| 3 | `running-left` | 8 | 1060 ms | You drag it to the left |
| 4 | `waving` | 4 | 700 ms | You choose it, point at it or click it while nothing happens. Once |
| 5 | `jumping` | 5 | 840 ms | A turn is done and nothing else runs. Once |
| 6 | `failed` | 8 | 1220 ms | A turn ended with an error. Once |
| 7 | `waiting` | 6 | 1010 ms | A session needs your approval or answer |
| 8 | `running` | 6 | 820 ms | An agent works |
| 9 | `review` | 6 | 1030 ms | A turn is done or failed, and you have not looked yet |

Leave the cells after the last frame of a row empty. A sheet of version 2 has 11 rows (1536 x 2288). It works, but the last two are not used.

What makes a good pet here:

- **Prefer high-resolution HD art in WebP.** Draw at the full `192 x 208` cell size (`1536 x 1872` sheet), which is native 2x Retina for the `96 x 104` CSS display size. Export as lossy WebP (`quality 85`, lossless alpha): it stays visually identical to lossless WebP at display size while cutting file size by about 3x (~300 to 400 KB per pet). `bundsh` automatically detects HD sheets and uses smooth scaling (`image-rendering: auto`), while keeping pixel-art sheets crisp (`image-rendering: pixelated`).
- **Keep pixel art crisp if you make it.** In pixel art, make each dot an even number of pixels wide, such as 6.
- **The first frame of each row must make sense alone.** It is all that people see whose system is set to reduce motion. The first frame of `idle` is also the picture in the settings.
- **Keep the feet at the same height** in all rows, or the pet jumps when the state changes.
- **Let the last frame lead back to the first** in `idle`, `waiting`, `running` and `review`, which repeat.
- **Make `waiting` stand out.** It means that an agent cannot go on without you.
- **Speech bubbles sit on the head.** bundsh measures the empty space above the pet in `waiting` and `review`. Loose dots high above it push the bubble up.
- **Check it on a light and a dark background.** An outline helps.

#### Views and facing

Because a desktop pet both sits with the user and runs across the screen, a single pet usually needs **more than one approved view** sharing the exact same colors, proportions, outline weight, and lighting:

- **Front view (facing forward, looking at the user):** `idle` (row 1) should face forward and look at the user by default. User-facing states such as `waving` (row 4), `waiting` (row 7), and `review` (row 9) also read best from the front view. `jumping`, `failed`, and `running` can use either view depending on the character.
- **Side view (facing right, mirrored left):** `running-right` (row 2) faces right. `running-left` (row 3) can be an exact horizontal flip of row 2 so left and right motion stays symmetrical without generating a separate view.

Keep a separate approved master still for each view (for example, `whale` side view and `whale-front` front view) and match their height and baseline when packing the sheet so state changes do not pop.

### 2. Put frames together

If you have one file for each frame, [FFmpeg](https://ffmpeg.org) can make the sheet. Number the files `01.png` to `72.png`, from left to right and from top to bottom, with an empty 192 x 208 picture for each unused cell:

```sh
ffmpeg -i frames/%02d.png -vf format=rgba,tile=8x9 -frames:v 1 spritesheet.png
```

Keep `format=rgba`, or the background can lose its transparency.

You can also draw with a program. [`scripts/draw-whale.ts`](../scripts/draw-whale.ts) makes the pixel whale that bundsh had until 0.0.7 from letters in its source, without other tools.

### 3. Write pet.json

```json
{
  "id": "biscuit",
  "displayName": "Biscuit",
  "description": "A cream bunny with long ears.",
  "spriteVersionNumber": 1,
  "spritesheetPath": "spritesheet.webp",
  "author": "You",
  "license": "MIT"
}
```

| Field | |
| --- | --- |
| `id` | Lowercase letters, digits and hyphens. Other characters are changed to hyphens. Without it, bundsh uses the name of the pet or of the ZIP file |
| `displayName`, `author` | Shown in the settings, up to 40 characters |
| `license` | Kept with the pet |
| Others | For Petdex and Codex. bundsh ignores them. It always looks for `spritesheet.webp` or `spritesheet.png`, whatever `spritesheetPath` says |

### 4. Pack it and try it

```sh
zip biscuit.zip pet.json spritesheet.webp
```

Use `spritesheet.png` here if that is what you have. On Windows, select both files, then right-click and choose **Compress to ZIP file**. Then import it as above.

To see the animations, drag the pet in both directions, click it while nothing runs, and give an agent something to do that needs your approval. After a change, pack and import it again, and press **Replace it**.

## Without a ZIP file

bundsh also finds pets in these folders when you open its settings:

| Folder | Whose it is |
| --- | --- |
| `~/.bundsh/pets/<id>/` | Those that you imported or downloaded in bundsh |
| `~/.petdex/pets/<id>/` | Those of Petdex's own tool |
| `~/.codex/pets/<id>/` | Those of Codex |

Each has a `spritesheet.webp` or `spritesheet.png`, and may have a `pet.json`. A pet that is in several folders is listed once, from the first in this table. Files that are links to somewhere else are ignored. If you change a sheet there by hand, the browser may show the old one for up to an hour.

## If something is wrong

| What you see | What to do |
| --- | --- |
| There is no pet in this ZIP file | Name the sheet `spritesheet.webp` or `spritesheet.png` |
| The sheet has … pixels | Make it 1536 x 1872. If it is twice as large, scale it down |
| The sheet is not a PNG or WebP picture | Convert it. A new file name alone does not change the format |
| There are several pets in this ZIP file | Make one ZIP file for each |
| The pet.json in this ZIP file is not valid JSON | Look for a missing comma or quote |
| The pet stands in a black or white box | The sheet has lost its transparency. Export it again with an alpha channel |

## Generating pets with an LLM

All 12 bundled pets are generated and packed as multi-view HD `q85` WebP sheets (`1536 x 1872`). If another LLM or contributor adds a new pet or re-illustrates an existing one, use these skills and workflow.

### Skills to use

- **`generate2dsprite`** — master still specs, multi-take generation, targeted edits, chroma-keying, sheet slicing, spill QC, and approval (`master_still.py`, `sheet_qc.py`, `generate2dsprite.py`).
- **`generate2dmedia`** — capability check (`forge_doctor.py`) and unified image routing (`route_media.py`), which tries configured API keys first and falls back to local CLIs (`Codex (local CLI)`, `Antigravity (local CLI)`, `Grok (local CLI)`).
- **`video2dsprite`** *(optional)* — use only if animating a character from image-to-video clips instead of anchor-template sprite sheets.

`art/anim/build_pet_sheets.py` looks for those skills under `$FORGE_SKILLS_DIR` if set, otherwise `~/.agents/skills`, `~/.claude/skills`, or `~/.codex/skills`.

### Tracked artwork layout (`art/`)

| Path | What is kept in Git |
| --- | --- |
| `art/specs/<id>.json`, `art/specs/<id>-front.json` | Side-view and front-view `generate2dsprite.master_spec.v1` specs |
| `art/master/<id>/`, `art/master/<id>-front/` | Approved `1024 x 1024` masters (`master.png`, `master_rgba.png`, `master.json`, `spec.json`, `prompt.txt`) |
| `art/refs/` | Original reference thumbnails for the re-illustrated pets |
| `art/anim/build_pet_sheets.py` | Resume-safe multi-view generator, QC, processor, and `q85` WebP + ZIP packer |
| `art/anim/<id>/prompts/` | Generated prompts for each of the 8 source action sheets |
| `art/anim/<id>/sheets/` | Final `<id>-hd-multiview-q85.webp`, importable `<id>-hd-multiview.zip`, split light/dark preview PNG, and `multiview-pack-report.json` |

Raw candidate runs (`*-gen/`, `*-edit*/`, `raw/`), intermediate slices (`proc/`), anchor templates (`templates/`), `.forge/`, and `art/bench/` are gitignored.

### End-to-end workflow

1. **Check the active image route** (once per session):
   ```sh
   python3 ~/.agents/skills/generate2dmedia/scripts/route_media.py resolve --kind image
   ```
2. **Generate and approve the side-view master (`facing: right`)**:
   - Write `art/specs/<id>.json` (`finish: "hd"`, `class: "hero"`). For a brand-new pet, attach an approved peer master (such as `../master/zoom/master.png`) as `style_ref` to match cast proportions, outline weight, and eye style.
   - Generate 3 takes with `master_still.py generate --spec art/specs/<id>.json --takes 3 --output-dir art/master/<id>-gen`.
   - Fix near-misses with `master_still.py edit` rather than re-rolling from scratch.
   - Approve with `master_still.py approve --run art/master/<id>-gen --take <N> --output-dir art/master/<id>` and verify `master.json` has `warnings: []`, `opaque_key_px: 0`, `outer_ring_spill_fraction: 0.0`, and `enclosed_key_pockets: 0`.
3. **Generate and approve the front-view master (`facing: front`)**:
   - Write `art/specs/<id>-front.json` referencing `../master/<id>/master.png` as `identity_ref` so both views share identical colors, markings, and shading.
   - Generate 1–2 takes, visually verify identity lock, and approve into `art/master/<id>-front`.
4. **Generate, QC, and pack all 9 animation rows**:
   - Add `<id>` to `PET_META` in `art/anim/build_pet_sheets.py` (all 8 source sheets pack into 9 rows, with row 3 `running-left` mirrored horizontally from row 2 `running-right`).
   - Run `python3 art/anim/build_pet_sheets.py --pets <id> --jobs 2`.
   - Visually inspect `art/anim/<id>/sheets/<id>-hd-multiview-preview.png` on both light and dark checkerboards, and check `art/anim/<id>/sheets/multiview-pack-report.json` (`spill_warnings: {}`, `min_sampled_filled > 100`, matched front/side height).
   - To re-roll a single defective row, delete only `art/anim/<id>/raw/<action>` and `art/anim/<id>/proc/<action>*`, then re-run `build_pet_sheets.py --pets <id> --jobs 1`.
5. **Bundle and verify**:
   - Copy `art/anim/<id>/sheets/<id>-hd-multiview-q85.webp` to `packages/pet/pets/<id>/spritesheet.webp` and add `pet.json`.
   - Export `assets/pets/<id>.png` from `art/master/<id>-front/master_rgba.png`: crop to `alpha > 8`, resize with Lanczos to fit `144 px`, center horizontally, and bottom-align at `y = 152` on a `160 x 160` transparent PNG (`optimize=True`).
   - Update `README.md` and `README.zh.md` together (exact structural parity enforced by `bun test tests/translations.test.ts`), `packages/pet/README.md`, `packages/pet/THIRD-PARTY-NOTICES.md` (MIT note for original pets, or source + SHA-256 row for third-party pets), `CHANGELOG.md`, and `tests/pet.test.ts` (MIT check if original, bundled sheet budget currently `5_000_000` bytes, `client.js < 43_000` bytes).
   - Validate the ZIP with `readPet()` (`packages/pet/src/bundle.ts`), confirm `1536 x 1872` WebP and `> 100` sampled opaque pixels in every played frame, and confirm in headless Chrome that `packages/pet/client.js` selects `image-rendering: auto` with zero console errors.

### Gotchas and pitfalls

- **Pick the right chroma-key color:** use `#00FF00` green for red, pink, crimson, purple, or warm-flame pets (`biscuit`, `ember`, `pinch`, `squish`, `fire-goat`, `neko-princess`); use `#FF00FF` magenta for green, blue, or dark/neutral pets (`rex`, `chomp`, `otto`, `waddle`, `zoom`, `whale`). `make_anchor_layout.py` only supports `#FF00FF`, so `build_pet_sheets.py` generates key-aware anchor templates directly in Pillow.
- **`style_ref` uses `do_not_copy`**, not `dont_copy` (`master_still.py` rejects unknown keys).
- **Characters with built-in flames or FX:** `build_pet_sheets.py` includes `NO fire, NO flames` by default. Set `"allow_body_flames": True` in `PET_META` (as `fire-goat` does) and describe flames as crisp, solid, opaque cel-shaded shapes inside dark outlines — banning translucent glow, smoke wisps, and detached sparks so keying stays clean.
- **Un-anchored `jumping` row can draw larger:** `jumping` runs without an anchor template so it has vertical leap freedom. `build_pet_sheets.py` normalizes its scale from its own frame 0 height and clamps placed frames within `[4, 204]` px so ears, horns, and fins never clip. Use `--pack-only` to repack after tuning without regenerating raw art.
- **Rate limits and resume safety:** keep `--jobs 2` with `Codex (local CLI)`. If a run hits `RATE_LIMIT`, leave `art/anim/<id>/raw/` in place — rerunning skips existing raw and processed sheets automatically.
- **No local paths or scratch dumps in Git:** never commit `.forge/`, `raw/`, `proc/`, `templates/`, or `*-gen/`, and check that tracked files contain no local absolute paths (`/Users/...`).
- **Keep docs and tests in sync:** do not alter the 9-row table format above (`tests/pet.test.ts` parses it against `packages/pet/client.js`). Always update `README.md` and `README.zh.md` together. In a fresh worktree, `tests/pet.test.ts` needs `git submodule update --init --depth 1` and `bun run engine:build` before running end-to-end.

## Performance benchmarks

Measured in headless **Chrome 159.0.8154.113** (macOS, `1280 x 800` at 2x DPR) using `@bundsh/pet`'s exact DOM, CSS, and `setTimeout` frame stepper. Each scenario ran in a fresh tab: cold fetch + `img.decode()`, cached decode, a 15-second active loop cycling all 9 rows with 200 rapid state switches, garbage collection, and a 4-second hidden phase (`hidden = true`, timer stopped).

| Variant | Sheet size | File size | Decoded RGBA | Cold / cached decode | Active task CPU | `rAF` p95 | JS heap Δ (post-GC) | Hidden 4s script |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| No pet *(control)* | None | 0 KB | 0.00 MB | 0.0 / 0.0 ms | 1.08% (162.3 ms) | 16.8 ms | +20.0 KB | 0.0 ms |
| The whale as pixel art, until 0.0.7 (PNG, `pixelated`) | 1536 x 1872 | 13.4 KB | 10.97 MB | 4.5 / 3.4 ms | 1.21% (181.5 ms) | 16.8 ms | +183.2 KB | 0.0 ms |
| HD lossless WebP (`auto`) | 1536 x 1872 | 1,140.0 KB | 10.97 MB | 23.0 / 20.1 ms | 1.06% (159.1 ms) | 16.8 ms | +179.7 KB | 0.0 ms |
| HD q85 WebP (`auto`) | 1536 x 1872 | 342.9 KB | 10.97 MB | 22.9 / 19.8 ms | 0.99% (149.4 ms) | 16.7 ms | +183.2 KB | 0.0 ms |
| HD q85 WebP (`pixelated`) | 1536 x 1872 | 342.9 KB | 10.97 MB | 22.9 / 19.0 ms | 1.40% (210.3 ms) | 16.7 ms | +181.8 KB | 0.0 ms |
| HD 1x q85 WebP (`auto`) | 768 x 936 | 158.2 KB | 2.74 MB | 10.4 / 9.4 ms | 1.29% (193.1 ms) | 16.7 ms | +183.2 KB | 0.0 ms |
| Pixel-32 WebP (`pixelated`) | 1536 x 1872 | 18.0 KB | 10.97 MB | 7.7 / 6.6 ms | 1.27% (191.3 ms) | 16.7 ms | +183.2 KB | 0.0 ms |

What this shows:

- **Runtime load is the same for HD WebP and pixel art.** Both stay around 1.0% to 1.4% of a single core during animation, with `0.0 ms` layout time and `16.7–16.8 ms` p95 frame times.
- **No memory leak and zero hidden-tab burn.** The `+180–183 KB` JS heap delta is the one-time setup before the loop; post-GC drift across 15 seconds and 200 state switches was `0–4 KB`, DOM nodes stayed fixed at `27 -> 27`, and hidden `ScriptDuration` was `0.0 ms`.
- **Decoded texture RAM depends only on sheet dimensions.** A `1536 x 1872` sheet always decodes to `10.97 MB` (`1536 x 1872 x 4` bytes), whether it is flat pixel art or full-color HD WebP. Only smaller dimensions (`768 x 936` = `2.74 MB`) reduce texture RAM, at the cost of softer Retina edges.
- **HD q85 WebP is the sweet spot.** At `96 x 104` CSS px on both 1x and 2x DPR, `quality 85` with lossless alpha looks identical to lossless WebP at ~3x smaller file size (`342.9 KB` vs `1,140.0 KB`). Use `image-rendering: auto` for HD sheets; `pixelated` adds jagged edges along curves.

## Share a pet

- State a `license` in `pet.json`, and draw your own character. Many pets on Petdex show characters of companies, which you may not pass on.
- Send the ZIP file, or publish the pet at [Petdex](https://petdex.dev). Everyone with bundsh can then find it in **Settings > Pet**.
- To propose one for bundsh itself, open a pull request that adds its folder to [`packages/pet/pets`](../packages/pet/pets). It needs a license from its author, a row in [`THIRD-PARTY-NOTICES.md`](../packages/pet/THIRD-PARTY-NOTICES.md), and a compact WebP sheet (HD `q85` WebP is about 300 to 400 KB per pet, keeping the full bundled set under 5 MB).
