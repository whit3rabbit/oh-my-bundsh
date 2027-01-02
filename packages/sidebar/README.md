# @bundsh/sidebar

Files, an editor, Git, tasks and terminals beside the chat, in the right sidebar and in a panel at the bottom. A hardened copy of [DSH-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar).

| Tab | What you get |
| --- | --- |
| Files | The workspace as a tree, with search, upload and download. Opens text in an editor, and shows Markdown (with math and Mermaid), HTML, JSON Lines, images, audio and video. PDF, Office files, spreadsheets, CSV and SVG open in the engine's own preview |
| Git | Changes of the working tree, the branch or the last turn, diffs in one column or side by side, history as a graph, branches. Stage files or single hunks, commit, amend, stash, create, rename, delete and switch branches, revert, pick, fetch, push and pull (fast-forward only) |
| Tasks | The child agents, workflows and background jobs of the session |
| Terminal | Shells in the bottom panel. Those in the right sidebar still come from the engine and [ghostty](../ghostty) |

In a terminal, Cmd+Shift+Period leaves it and Cmd+Shift+Comma turns on a screen reader mode (Ctrl instead of Cmd on Windows and Linux). [How they work](../ghostty/README.md#with-the-keyboard-or-a-screen-reader)

Shift+F10 opens the menu of a tab, a file, a changed file or a commit, as a right click does. In the menu of a tab, **Move Left**, **Move Right**, **Split Right** and **Split Down** do what dragging it does. The arrow keys move the lines between panes and the title of a floating window, and Shift with them changes the size of that window.

With the keyboard, the file tree is one stop for the Tab key:

| Key | What it does |
| --- | --- |
| Up, Down, Home, End | Go to another row |
| Right, Left | Open or close a folder, or go into it or back to the folder above |
| Enter or Space | Open the file, or open or close the folder |
| Cmd+Enter or Ctrl+Enter, Shift+Enter | Select the row, or all rows up to it |
| Shift+F10 or the menu key | Open the menu of the row, with rename, delete, new file and new folder. The **⋯** button in the row does the same |

Select text in the editor or a preview to quote it in your message, translate it or have it rewritten. Alt+F10 goes into the menu for it. While this plugin is on, its Files tab and its start page of the right sidebar take the place of the engine's.

The start page lists all tabs, each with the key that opens it: Cmd+Shift+D for Git and Cmd+Shift+M for Tasks (Ctrl instead of Cmd on Windows and Linux, but not in a browser on Linux). Change the keys under **Settings > General > Keyboard shortcuts**. **More > Reorder** changes the order and hides links.

Above the changes in the Git tab you choose what they show:

- **Working tree**: what is not committed yet. Only here can you stage, discard and commit.
- **Branch**: everything since the branch left another one, including what is not committed yet. It is compared with the default branch of the remote until you choose another one. Nothing is fetched for it, so a remote branch is as new as your last fetch or pull.
- **Last turn**: what changed in the files during the last turn that changed any, also through shell commands in a Git repository. It includes what you or another program changed in that time. The engine keeps this in memory, so it knows only the turns since `bundsh` started.

**Split** in the header of a diff shows the old and the new lines side by side. All diffs in this browser follow that choice. Where there is no room for two columns, they show one until there is.

In **Working tree**, each hunk of a file has its own **Stage hunk** and **Discard hunk**, and **Unstage hunk** once it is staged. Discard asks first. If the file changed after you opened the diff, nothing happens and you see the new diff. New, deleted, renamed and binary files, links, and files in a conflict have no such buttons: stage or discard them as a whole.

The **⋯** menu of the changes has the rest:

- **Fetch** updates the remote branches and changes nothing of yours.
- **Amend last commit** adds what is staged to the last commit. If you typed a commit message, it replaces the old one. It is refused if a remote branch already has the commit, as far as your last fetch, pull or push shows.
- **Stashes** puts your uncommitted changes aside, lists the newest 100 stashes, and applies or deletes one. Applying keeps the stash. All worktrees of a repository share the list.
- **Create branch**, **Rename this branch** and **Delete branch**. Git refuses to delete a branch with commits that are not merged. All of this is only on your computer: a branch on the remote stays as it is.
- **Worktree**: a worktree is another folder of the same repository with a branch of its own, so two sessions can work without getting in each other's way.
  - Choose one to see and commit its changes here. **New session in this worktree** opens a session there.
  - **New worktree** asks for a branch. If there is none of that name on your computer or on a remote, it is created from the last commit of the checkout shown. The folder is `.agents/worktrees/<branch>` in the main checkout, which Git ignores and where the tools of the [git](../git) plugin look too. What you have not committed, dependencies such as `node_modules`, and submodules are not in it.
  - **Remove this worktree** deletes the folder, also files that Git ignores, such as `.env`. It asks first, and the branch stays. It is refused while the worktree has changes that are not committed, commits that no other branch has (a remote one counts, as far as your last fetch shows), another worktree inside, or a session at work. Use a terminal for a worktree outside the folder of the repository.
  - While the [project-picker](../project-picker) plugin is off, and always on Windows, the agent of a session in a worktree needs your approval to commit, because the repository's `.git` is outside its folder. On Windows, create worktrees in a terminal.

While a merge, cherry-pick or revert is not finished, a line above the changes says so and offers to abort it. A rebase has to be finished or aborted in a terminal.

The branch and the number of changed lines beside the message box, such as `main +12 -4`, open the Git tab. New files that Git does not track yet are not counted.

The engine's panel beside the chat, which the list button above the chat opens, shows more under **Environment**:

- The branch, and whether the folder is a worktree. Click it to open the Git tab.
- How many files have changes that are not committed, here with new files, and the number of changed lines.
- What is not pushed or pulled yet, such as `↑3 ↓1 origin/main`, as far as your last fetch shows, or an unfinished merge. It is there only when there is something to say.
- **Worktrees**, when the repository has some. It lists the branch of each one, how much changed in it, and the session that works there, or did last. Click one with a session to open that session. Git looks at every worktree for this, so it does so only while the list is open. A new folder counts as one change there.

With **GitHub, GitLab & Gitea** on, its own rows take the place of the first two. All of them are hidden while the Git tab is switched off.

In a diff, Tab reaches the hidden lines and the first line that is cut off, and Enter shows them. The arrow keys go to the other lines that are cut off.

In a diff of the Git or the Session view, point at a line and click **+** to comment on it. Shift and a click on another line takes the lines between as well. With the keyboard, Tab reaches the first line and the arrow keys the others. **Add to message** puts your comments into the message box with the file, the line numbers and the lines, and nothing is sent until you send the message. Until then they are in this page only, so a reload loses them. Line numbers are left out where the sidebar knows only the edited passage, not the file. The engine's own view of a turn's changes, which opens from the chat, has no comments.

Settings are under **Settings > Side card**. There you can also switch off single tabs and file viewers, or get the engine's start page back.

It is on by default. To turn it all off, run `bundsh plugin disable sidebar` and restart `bundsh`.

## Which Git it uses

The one that you installed, from version 2.34 on, with your own settings and sign-ins. Without one, the Git tab says so and shows the command that installs it on the computer that runs `bundsh`. It does not start one older than 2.26, and asks you to update it. On a Mac, it looks for Apple's developer tools first, because `/usr/bin/git` only opens an installer without them. [How to install Git](../../README.md#git-github-gitlab-and-gitea)

In a partial clone of a folder on this computer, a Git as old as 2.34 can switch the branch and leave files out that it could not get. Newer versions stop instead.

## The tool for the model

`sidebar_open` lets the agent show you a file or a folder in the sidebar of its session. Unless the session has full access, it refuses paths outside the workspace and the other folders that the session may write to. It is off until you turn on **Inject the sidebar-open tool for the model** in **Settings > Side card > General**.

The tool also accepts an `http` or `https` address, but nothing opens then: it needs the engine's Browser tab for the desktop app, which is off in the Web UI. The agent is told that the request was sent.

## Git in a repository you do not trust

A repository's configuration can name programs for Git to run, and an agent may change that configuration. The original plugin ran them, outside the agent's sandbox, as soon as you opened the Files tab. Here:

- **Reading runs none of them.** Filters, monitors, hooks, diff and signature programs are off. Git also runs in the engine's sandbox, where it cannot write. That sandbox is off if you gave the whole installation full access, but not when only one session has it.
- **Writing stops where that would change the result**, and says why. Use a terminal then:
  - A filter or merge driver in the repository's own configuration, as git-crypt sets up. Without it, a commit could hold the plain text. Git LFS works, as long as you installed it for your user, which is its default. It stops at LFS extensions and custom transfer programs that the repository sets.
  - Hooks that check a commit or a push (`pre-commit`, `commit-msg`, `pre-push` and so on), until you [allow them](#hooks-of-a-repository).
  - A credential helper, SSH command or signing program set by the repository. Your own, from `~/.gitconfig`, are used. In a partial clone this also stops commands that may have to fetch, such as switching branches. When LFS downloads files, it gets your programs instead of the repository's.
  - A folder that is set up to use another repository: a `.git` file or link, or `core.worktree`, that leads elsewhere. An agent could have your commits land there. Submodules and linked worktrees work, because their repository names the folder in return. One made with `git init --separate-git-dir` does not, so it needs a terminal.
- Hooks that only react, such as `post-commit`, are skipped, unless they belong to a commit or push whose hooks you allowed.
- Pushing to a repository in a folder on this computer, and fetching or pulling from one, is refused, because Git would run that repository's programs without this protection. In a partial clone of one, switching branches can be refused too. Use a terminal for it.
- Changes inside a submodule are not shown, only that it points to another commit.
- A repository that belongs to another user is refused, as Git does. The original overrode that.
- Windows: repositories in a WSL folder are refused. Start `bundsh` inside WSL.

### Hooks of a repository

When a hook stops a commit or a push, a dialog shows every file in the folder of the hooks. **Allow and continue** runs them from then on. **⋯ > Repository hooks** opens the same dialog, where you can also take the approval back. The agent has no way to allow them.

- **An approval is for one checkout and these exact files.** If one of them changes, or one is added, you are asked again. Each worktree asks for itself. For Husky the files in `.husky` belong to it as well.
- **It does not cover what the hooks start.** Programs in `node_modules`, or a script elsewhere in the repository, can change without a new question. So allow hooks only in a repository that you trust.
- **They run in the engine's sandbox**, where they can write only to the repository. They can read your files and go online. If you gave the whole installation full access there is no sandbox, and the dialog says so.
- **They get no keys or tokens from the environment of `bundsh`**, and neither does the Git command that starts them. A push that signs in with a token from the environment needs a terminal. So do hooks that write outside the repository, such as those of `pre-commit` (the framework), which keeps its tools in `~/.cache`.
- Hooks that the configuration defines (`hook.<name>.command`) stay refused. So does a folder with a program that is not text, or with more than 200 files or 512 KB.
- The files are compared right before Git starts. One that changes in the moment between is not noticed.

The approvals are in `sidebar/hooks.json` of your profile, not in the repository.

## What it can reach

- **Your files:** like the engine's terminal, the panels can open, change and delete any file that you can, also outside the workspace. What you delete in **Files** goes to the trash, which is in `sidebar/trash` of your state directory, not in the repository. It stays there for 30 days, so a file with a secret does too, until you delete it permanently in **Recently deleted…**. What cannot go there is deleted only after a second question: that is a file or folder on another disk than the state directory with more than 200 MB or 20,000 entries, or with a pipe or socket in it. The editor does not save through a link, to a file or a folder, that leads out of the workspace, and an upload asks before it replaces files. Only a browser that is signed in to `bundsh` as its owner can ask for it. The model cannot: `sidebar_open` only opens a tab.
- **The network:** nothing at startup. Git goes online when you fetch, push or pull, or when a change such as switching branches needs files that a partial clone or Git LFS has not downloaded yet. Translating, rewriting and suggesting a commit message send the text or the diff to the provider of the session's model. For commit messages and translations you can choose another model in the settings. A Markdown or HTML preview loads the images it names from the web, and an HTML preview runs that page's scripts, in a frame that cannot reach `bundsh`. Those scripts can read, and send, the CSS, scripts, images, fonts and media that the page names in its own folder and below, up to 64 MB. They get nothing else, such as `.env`, and nothing through a link that leads out of that folder.
- **Programs:** `git`, `fd` or `rg`, `zip` or `tar`, and the system's opener, from `PATH` without the entries that a repository can fill. Only `git` runs in the sandbox. The engine's own `rg` comes before yours, and `fd` and `rg` are also looked for in the usual folders, such as `/opt/homebrew/bin`. Without both, search still works, but slower.

## Different from the original

- Removed: Clues, which collected context from Feishu, GitHub and others, with its windows. It had a route that answered without a login.
- Removed: the page that offered 36 plugins to install from other people's repositories.
- Removed: the switch that turned the HTML preview's sandbox off.
- Side Chat shows up only when the engine's `dsh-client-ui-sidechat` plugin is installed, which the compiled engine cannot load yet.
- KaTeX is 0.18.2 everywhere, also inside Mermaid.

In an HTML preview, links to other local pages, `fetch` of local files and `import` of them in scripts do not work.

A text file above 5 MB, or with a line of 20,000 characters or more near its start, is shown page by page and cannot be edited.

Edits that you have not saved are kept in the browser's storage, and offered when you open the file again. They stay there until you save or discard them. A crash, or quitting right after a key press, can cost what you typed in the last second.

Only tested in Chromium on macOS.

## Change it

Browsers cannot load TypeScript, so this package also holds what they load, in `lib`. After a change in `src`, run this and commit the result. It needs the engine's dependencies, which `bun run engine:build` installs. A test fails when `lib` is out of date.

```sh
bun scripts/build-sidebar.ts
```

`src/host` runs in the engine, `src/client` in the browser. Every Git command must go through `guardedGit()` in `src/host/git/guard.ts`, which refuses commands it does not know. `tests/sidebar-git.test.ts` plants programs in a repository and fails when one runs.

## Origin

From [omdsh-dev/DSH-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) 0.36.0, commit `3116c5f34f2a6d439efc7deca474c8474c7b0f9a`, under [its MIT license](LICENSE). `lib` also contains the packages listed in [lib/THIRD-PARTY-NOTICES.md](lib/THIRD-PARTY-NOTICES.md).
