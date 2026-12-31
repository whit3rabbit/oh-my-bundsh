# The desktop window

`bundsh desktop` opens the same Web UI, with the same profile and plugins, in a window of its own. The window is dsh-bun's Tauri shell. It uses no engine of its own: it starts our launcher and shows the address that the launcher prints. [architecture.md](architecture.md) has the design. This page says what was tested in the window, what does not work there, and why.

The window does not use your browser. It uses the system's web view: WebKit on macOS, WebView2 on Windows, WebKitGTK on Linux. Most limits below come from that or from the window's settings, not from the plugins.

## What was tested

On 2026-12-26, on an Apple M4 Max with macOS 27.2.1, with all 23 plugins of that time switched on, including `auto` and `worktree`, which were off by default. The window was built from dsh-bun `2c073917`, the commit of release `v0.4.0-rc.1-bun1.5.0-r2-privacy`. A temporary plugin ran checks inside the page, and a scripted model called the tools.

The Mac was locked, so nobody watched the window. Its page is suspended in that state (see [Bugs](#bugs)), so most checks ran in a copy of the window with `backgroundThrottling: disabled` and no other change.

| Plugins | Checked in the window |
| --- | --- |
| `gallery`, `model-switch`, `providers` | Their pages open. The gallery lists our plugins, and its pictures load |
| `sidebar` | Lists files, opens one and edits it. Git, Tasks and Terminal were not used |
| `ghostty`, `skills-manager`, `thinking` | Their code loads without an error. Not used |
| `tool-ast`, `lsp`, `read-guard`, `worktree` (then a plugin of its own, now part of `git`) | An agent used them, with the right results |
| `session-search`, `dispatch` | An agent used one tool of each. There was nothing to find |
| `auto`, `marketplace`, `compact`, `dispatch`, `thinking` | Their slash commands answer |
| `debug`, `browser` | Their tools are offered to the agent. Not used |
| `banner`, `code-review`, `herdr`, `schema-compat`, the Statistics tab (then a plugin of its own) | Switched on, and the engine started without an error. Not used |

- **`auto` did not judge a call here**, because its model is a download of 278 MB. The page has what it needs: WebGPU with `shader-f16`.
- **Plugins that were added after this are not in the table**, such as `context`, `git`, `kanban`, `mcp` and `themes`. They were not part of this check.
- **Agents, tools and commands run in the engine**, which is the same program as with a browser. `bun test` covers them there.
- **On Windows and Linux, only the test of a release opens the window**, with an empty page, and adds and removes its icon. The Web UI was not tried in it there.

## Bugs

**All of these are fixed in [dsh-bun#104](https://github.com/whit3rabbit/dsh-bun/pull/104), which is in dsh-bun from `v0.4.0-rc.1-bun1.5.0-r3-privacy` on.** No published version of `bundsh` has them: 0.0.3, the first with `bundsh desktop`, uses `r4`. The table describes the window before the fix. On macOS 13, the page is still suspended after the fix. A second window that is open at the same time has a storage of its own.

The fixed window was used on the screen on 2026-12-27, with the plugins that are on by default. The dialogs open, and an unsaved draft comes back after a restart, with the sidebar and the session. A file dragged from Finder becomes an attachment, and a sidebar tab can be moved by dragging.

"Measured" means seen in the window on macOS. "From the code" means read in the source and not tried.

| What happens | Cause | Known from |
| --- | --- | --- |
| **An unsaved change in the sidebar's editor can be lost without a question.** Type in a file, close its tab, and open the file again: the text is gone | On macOS the page's `confirm()` answers "no" at once and shows nothing. WebKit leaves these dialogs to the app, and the window's library (`wry` 0.57.2) does not implement them. The editor asks "Restore it? (Cancel discards the draft.)", gets a "no", and deletes the draft | Measured |
| **Refresh** does nothing on a file with unsaved changes | The same missing dialog | Measured |
| An upload leaves out files that exist already. On the Skills page, **Delete forever** does nothing, and neither does **Remove** for a skill that you edited | The same missing dialog | From the code |
| **The page forgets what it stored each time the window opens**: the sidebar's layout, unsaved drafts, and which session was open. Sessions, settings and saved files stay, because the engine keeps those | The window asks for any free port. A web view keeps its storage per address, port included, so every start is a new site to it. In a browser, `bundsh` uses port 3080 unless you name another | Measured |
| **`auto` does not judge calls while the window is hidden**, such as behind the lock screen. It then asks only about commands that look destructive | WebKit suspends a page that nobody can see, and the model runs in the page. On the locked Mac the page stopped 8 seconds after the start. Tauri's `backgroundThrottling` setting prevents this on macOS 14 and later, and dsh-bun does not set it. Agents go on working, because they run in the engine | The suspension: measured. `auto`: from the code |
| Files dragged from Finder or Explorer do not reach the page. Dragging inside the page, such as moving a tab, may fail too. Use the upload buttons | Tauri takes drags before the page sees them, and dsh-bun does nothing with them. Its setting `dragDropEnabled: false` leaves them to the page | Files: measured. Inside the page: from the code |

With a window from an older release, save before you close a file or the window.

## Limits by design

| What is different | Cause | Known from |
| --- | --- | --- |
| Pictures and pages from other sites are not shown, in replies or previews | The engine gives the window a policy that allows only this computer. The address of a picture could carry text from your conversation to its server | Measured |
| **Settings > Remote connection** is missing. Use `bundsh` in a browser for it | The engine leaves that page out in a desktop app | Measured |
| There is no second window. `http`, `https` and `mailto` links open in your default program, and other links do nothing | The window refuses every new window. Other kinds of links could start local programs or open local files | From the code |
| The icon does not see API keys that are set only in your shell. Put them in **Settings > Providers** or `~/.bundsh/.env` | The system starts icons without your shell's variables. `--install` stores `PATH` and no keys, because it writes a plain file | `tests/desktop.test.ts` |
| After an update of Node moves its files, the icon does not work until `bundsh desktop` has run once in a terminal | The icon holds the full paths of the launcher and the engine | `tests/desktop.test.ts` |
| There is no window for Linux on ARM. On other Linux systems, WebKitGTK 4.1 must be installed | dsh-bun builds none for ARM, and npm cannot install system libraries | From the code |

## What does work

- **Downloads.** Files go to your Downloads folder, with a number added if the name is taken. The window does not show that it saved one. Measured on macOS.
- **WebGPU**, on Apple silicon. It is not checked elsewhere, and WebKitGTK may lack it.

## Not checked

- Copy and paste, and opening a link.
- Whether the window can show the notifications of `notify`.
- Everything else on Windows and Linux, including whether `confirm()` shows its dialog there.
