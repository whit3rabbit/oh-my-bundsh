# Accessibility

How to use bundsh with the keyboard, a screen reader, a larger size or stronger colors. This page covers the plugins of Oh My BunDSH. The chat, the left sidebar and the **Models** page come from the [engine](https://github.com/whit3rabbit/dsh-bun), and the gaps that we know of there are [below](#what-does-not-work-yet).

- [Keyboard](#keyboard)
- [Screen readers](#screen-readers)
- [Colors, size and motion](#colors-size-and-motion)
- [What does not work yet](#what-does-not-work-yet)

## Keyboard

Tab goes to the next control, and each one shows an outline while it has the keyboard. These keys do what otherwise needs a mouse. On some Mac keyboards, hold `fn` for the F keys.

You can also speak instead of typing a message: [dictation](../packages/speech/README.md).

### Panels, tabs and windows

| Where | Keys | What they do |
| --- | --- | --- |
| The line between two panes, above the bottom panel, or beside the editor's file tree | Arrow keys | Move the line |
| A tab of the bottom panel | Left, Right | Go to the tab beside it |
| A tab of the bottom panel | Shift+F10 | Open its menu: close, **Move Left**, **Move Right**, **Split Right**, **Split Down**, and **Move to the Next Pane** when there are several |
| The title of a floating window | Arrow keys | Move the window |
| The title of a floating window | Shift with the arrow keys | Make it larger or smaller |
| A row under **Environment**, in the panel beside the chat | Enter | Open the Git tab, the list of worktrees, or the session of a worktree |
| A window or menu | Escape | Close it. The keyboard goes back to where it was |

### The start page of the right sidebar

It lists everything that the sidebar can show, each with the key that opens it from anywhere. Use Ctrl instead of Cmd, and Alt instead of Option, on Windows and Linux.

| Link | In the browser | In the desktop window |
| --- | --- | --- |
| Files | Option+Cmd+P | Cmd+P |
| Git | Shift+Cmd+D | Shift+Cmd+D |
| Tasks | Shift+Cmd+M | Shift+Cmd+M |
| New terminal | Ctrl+Backquote | Ctrl+Backquote |
| Session info | Shift+Cmd+S | Shift+Cmd+S |

Change them under **Settings > General > Keyboard shortcuts**. **Git** and **Tasks** have no key while they are switched off. Another link keeps its key when you hide it. In a browser on Linux, none of these have a key, because almost all of them belong to the browser there.

### Files, Git, Tasks and Timeline

The trees of **Files**, **Tasks** and **Timeline** are one stop for the Tab key each. In **Git**, Tab goes to each row.

| Where | Keys | What they do |
| --- | --- | --- |
| One of these trees | Up, Down, Home, End | Go to another row |
| One of these trees | Left, Right | Close or open what is below the row |
| Any row | Enter | Open it |
| A file, a changed file or a commit | Shift+F10 | Open its menu |
| **Files**, after a delete | Shift+Tab | Go from the tree to **Restore**, which stays until you close it or do something else. Older ones are in the menu of the top folder, under **Recently deleted…** |
| A diff | Up, Down | Go to another line, to comment on it |
| Selected text in the editor or a preview | Alt+F10 | Go into the menu for it. Left and Right go through the buttons, and Escape goes back to the text. In a preview, the menu appears only for text selected with a mouse |
| A Mermaid diagram | **Enlarge** | Opens it large. There, the arrow keys move it, and `+` and `-` change the size |
| A picture | Arrow keys | Move it, when it is larger than its space |

In the code editor, Tab goes to the next control and does not indent.

### Terminals

A terminal gives every key to its program, also Tab. These two belong to bundsh. Use Ctrl instead of Cmd on Windows and Linux.

| Keys | What they do |
| --- | --- |
| Cmd+Shift+Period | Leaves the terminal |
| Cmd+Shift+Comma | Turns the [screen reader mode](#screen-readers) on or off |

Change them under **Settings > General > Keyboard shortcuts**.

### SSL inspection

In the table of requests, go to a path with Tab, then to the one above or below with the Up and Down arrows. Enter opens what is inside, and the arrows then open the next one. **Close** takes the keyboard back to the row.

### Kanban and the pet

- **A card**: open it, then choose its column, or press **Move up** or **Move down**.
- **The pet**: go to it with Tab, then move it with the arrow keys. Or choose a corner under **Settings > Pet > Place**.

### Dictation

Go to the microphone beside **Send** with Tab and press Enter. The keyboard is then on the button that stops and inserts the text, so Enter again ends the recording. Escape cancels it from anywhere on the page.

## Screen readers

- **Terminals** are a picture for a screen reader until you turn on the screen reader mode. It is off at first, because a screen reader may then read all that a program writes. [More](../packages/ghostty/README.md#with-the-keyboard-or-a-screen-reader)
- **What happens by itself is announced**: a saved file, an error, a card that moved, a request that waits in **SSL inspection**, a recording that starts or fails, and, with the pet on, a session that needs you.
- **Charts have their numbers as a table**: press **Show data** below a chart in the chat. The chart of the context in **Session info** has one too.
- **Tasks as a graph** cannot be read. Use its tree, which shows the same tasks.

## Colors, size and motion

- **High contrast** is a theme for light and dark under **Settings > Themes**. It does not turn on by itself when your system asks for more contrast.
- **Forced colors**, such as the contrast themes of Windows, keep bars, dots and lines visible.
- **Color is never the only sign** in our plugins. States also have a word or a shape, and the lines of a chart have different dashes and points.
- **Zoom** in the browser works up to 200% in a window of 1500 by 950 pixels. In a smaller window, hide the left sidebar.
- **Reduced motion**: if your system asks for it, nothing in our plugins moves by itself, also not the pet and the backgrounds.
- **Sound**: [notifications](../packages/notify/README.md) are off until you turn them on. They have a sound, which you can turn off.

## What does not work yet

**Not tested:** nobody has used these pages with VoiceOver, NVDA, Orca or a Windows contrast theme yet. Tests check the names, the order of the keyboard and the contrast, and Chrome imitated the forced colors. If something is wrong with yours, please [open an issue](https://github.com/whit3rabbit/oh-my-bundsh/issues).

**In our plugins:**

- Drawing on a picture needs a mouse or a pen.
- Small cards that are not windows cannot be moved with the keyboard. They open beside what they belong to.

**In the engine:**

- Its own terminal has no screen reader mode. You get it in the right sidebar when the plugin **Ghostty** is off.
- After Enter on a file in the tree, the keyboard goes back to the top of the page. The same happens on some pages when a button is busy or its row is deleted.
- Its pale gray text has a contrast of 3.7:1 in the light theme. The theme **High contrast** has more.
- In forced colors, some switches and tabs do not show which one is on.
- On Linux, no key opens a new terminal in the browser. Use the **+** button.
