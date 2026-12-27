# @bundsh/pet

A small animated pet in the corner of the Web UI. It shows what your sessions are doing, in the browser and in the desktop window.

It is off by default. Turn it on under **Plugins > Oh My BunDSH > Pet**, or run this and restart `bundsh`:

```sh
bundsh plugin enable pet
```

| When | The pet | Its bubble |
| --- | --- | --- |
| A session waits for your approval or answer | Waits | Needs you |
| A turn ended with an error, and you have not looked yet | Reviews | Failed |
| An agent works | Works | |
| A turn is done, and you have not looked yet | Reviews | Done |
| Nothing happens | Idles | |

If several are true, the first in this table wins. When a turn ends, the pet also jumps or shows that it failed, once.

- **Click it** to open the session that the bubble is about. It never approves or answers anything.
- **Drag it** to where you want it.
- **Type `/pet`** to choose another one, or to hide it and show it again. **Settings > Pet** does the same with pictures.

The choice, the place and whether it is hidden are kept in the page's own storage. The browser and the desktop window therefore each remember their own.

## Pets

Ten come with it. The whale is ours (MIT). Biscuit, Chomp, Ember, Otto, Pinch, Rex, Squish, Waddle and Zoom are by devkancheti4-design (Apache-2.0). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

### More from Petdex

[Petdex](https://petdex.dev) is a gallery with thousands more. Open **Settings > Pet** and choose **Connect to Petdex**. Then search, and choose **Get** to download a pet and use it. **Remove** deletes it again.

- **It is off until you connect,** and **Disconnect** turns it off again. Until then, `bundsh` refuses every request to Petdex. Pets that you downloaded stay.
- **What Petdex sees:** your IP address, and which pets you look at or download. `bundsh` loads the whole list and searches it on your computer, so Petdex does not see what you type.
- **Check who made a pet.** Many show characters that belong to a company, and few name a license. Petdex's MIT license covers its code, not the pets.

Downloads are in the `pets` folder of your `bundsh` home (`~/.bundsh`, or `BUNDSH_HOME`). A file is kept only if it is a picture in the right format, comes from Petdex's own server and is at most 8 MB.

Pets that you installed with Petdex's own tool (`npx petdex install <name>`) appear too. That tool is not ours, and has telemetry of its own.

### Your own

Put a sheet in `~/.petdex/pets/<name>/spritesheet.png` or `~/.codex/pets/<name>/spritesheet.png`. WebP works too. Names have lowercase letters, digits and hyphens.

A sheet has 8 columns of 192x208 pixels and 9 rows, so it is 1536x1872. The rows are idle, moving right, moving left, waving, jumping, failed, waiting, working and reviewing. The 11 rows of version 2 (1536x2288) work, but the last two are not used. Files over 8 MB are ignored. A `pet.json` beside it with a `displayName` is optional.

## What it costs

- **Network:** nothing, until you connect to Petdex. Then the list is about 2 MB, a preview 45 KB and a pet 2 MB. They load only while you use the settings page.
- **Processor:** it changes one picture 5 to 8 times a second, and stops while the page is not visible or the pet is hidden.
- **Memory:** about 11 MB for the picture of the pet you chose.
- If your system is set to reduce motion, the pet stands still and changes only with the state.

## Limits

- It stays inside the page or window. It cannot sit on top of other programs.
- It shows a failure in the session that you are looking at only for a moment, because the page already shows it to you.

## Change the whale

Edit the pixel maps in [`scripts/draw-whale.ts`](../../scripts/draw-whale.ts), then run `bun scripts/draw-whale.ts` from the root of the repository.
