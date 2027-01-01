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

- **Click it** to open the session that the bubble is about.
- **Point at it** to see up to six active sessions, the most urgent first. Click one to open it.
- **Drag it** to where you want it, or go to it with Tab and press the arrow keys. **Settings > Pet > Place** puts it into a corner.
- **Type `/pet`** to choose another one, or to hide it and show it again. **Settings > Pet** does the same with pictures.

The choice, the place and whether it is hidden are kept in the page's own storage. The browser and the desktop window therefore each remember their own.

## Approvals

When a session that is not open asks for approval, the pet shows what it wants to do, with **Reject**, **Allow once** and **Open**. The open session shows its own request, as always. This covers every approval of the engine, also those that plugins such as [auto](../auto) and [dispatch](../dispatch) ask for. It is on while the pet is on. **Settings > Pet** turns it off.

- **You see all of it.** The card shows the tool and every argument, not a summary. Invisible characters appear as codes such as `\u{202e}`. If it is long, scroll to the end to unlock **Allow once**.
- **If the pet cannot show all of it,** you can only reject or open it. This happens for calls inside `run_code` and those over 20,000 characters.
- **Only once.** There is no "always allow". The engine records the answer as if you gave it in the session.
- **No accidents.** The buttons are locked for the first 0.6 seconds, and the card never takes the keyboard from what you type.
- **Screen readers** hear the title of a session that needs you, and nothing of its request.
- **× or Escape** puts it aside without an answer. Point at the pet to see it again.

Questions and plans can only be opened. The consent for a Claude Code plugin's programs stays in [marketplace](../marketplace).

## Pets

Twelve come with it. Whale, Fire Goat and Neko Princess are ours (MIT). Biscuit, Chomp, Ember, Otto, Pinch, Rex, Squish, Waddle and Zoom are by devkancheti4-design (Apache-2.0). See [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

### More from Petdex

[Petdex](https://petdex.dev) is a gallery with thousands more. Open **Settings > Pet** and choose **Connect to Petdex**. Then search, and choose **Get** to download a pet and use it. **Remove** deletes it again.

- **It is off until you connect,** and **Disconnect** turns it off again. Until then, `bundsh` refuses every request to Petdex. Pets that you downloaded stay.
- **What Petdex sees:** your IP address, and which pets you look at or download. `bundsh` loads the whole list and searches it on your computer, so Petdex does not see what you type.
- **Check who made a pet.** Many show characters that belong to a company, and few name a license. Petdex's MIT license covers its code, not the pets.

Downloads and imported pets are in the `pets` folder of your `bundsh` home (`~/.bundsh`, or `BUNDSH_HOME`). A file is kept only if it is a picture in the right format and at most 8 MB. A download must also come from Petdex's own server.

Pets that you installed with Petdex's own tool (`npx petdex install <name>`) appear too. That tool is not ours, and has telemetry of its own.

### Your own

Open **Settings > Pet** and press **Import a ZIP file**. It holds a `spritesheet.webp` or `spritesheet.png` and a `pet.json`, as the ZIP files of Petdex do. If you have a pet with that name, you are asked before it is replaced. This needs no connection.

[How to make your own](../../docs/PETS.md) has the layout of the sheet, what each row is for, and the folders where pets can also be put by hand.

## What it costs

- **Network:** nothing, until you connect to Petdex. Then the list is about 2 MB, a preview 45 KB and a pet 2 MB. They load only while you use the settings page.
- **Processor:** it changes one picture 5 to 8 times a second, and stops while the page is not visible or the pet is hidden.
- **Memory:** about 11 MB for the picture of the pet you chose.
- If your system is set to reduce motion, the pet stands still and changes only with the state.

## Limits

- It can answer only while the page is open.
- A touch screen shows requests, but not the list of sessions.
- If one session asks for several things at once, you see one after another.
- It stays inside the page or window. It cannot sit on top of other programs.
- It shows a failure in the session that you are looking at only for a moment, because the page already shows it to you.

## Origin

The code is ours. The idea of a mascot that answers approvals and lists sessions comes from [WaveMascot](https://github.com/Marescaa/wavemascot) by Francisco Maresca. No code or pictures of it are used.

## Change the whale

Replace `pets/whale/spritesheet.webp`. [How a sheet is made](../../docs/PETS.md#1-draw-the-sheet). [`scripts/draw-whale.ts`](../../scripts/draw-whale.ts) draws the pixel whale that came with bundsh until 0.0.7. That picture is not used any more.
