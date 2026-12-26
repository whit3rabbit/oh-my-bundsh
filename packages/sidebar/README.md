# @bundsh/sidebar

Files, an editor, Git, tasks and terminals beside the chat, in the right sidebar and in a panel at the bottom. A hardened copy of [DSH-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar).

| Tab | What you get |
| --- | --- |
| Files | The workspace as a tree, with search, upload and download. Opens text in an editor, and shows Markdown (with math and Mermaid), images, tables and HTML |
| Git | Changes, diffs, history as a graph, branches. Stage, commit, switch, revert, pick, push and pull |
| Tasks | The child agents, workflows and background jobs of the session |
| Terminal | Shells in the bottom panel. Those in the right sidebar still come from the engine and [ghostty](../ghostty) |

Select text in the editor or a preview to quote it in your message, translate it or have it rewritten. Settings are under **Settings > Side card**. To turn it all off, run `bundsh plugin disable sidebar` and restart `bundsh`.

## Git in a repository you do not trust

A repository's configuration can name programs for Git to run, and an agent may change that configuration. The original plugin ran them, outside the agent's sandbox, as soon as you opened the Files tab. Here:

- **Reading runs none of them.** Filters, monitors, hooks, diff and signature programs are off. Git also runs in the engine's sandbox, where it cannot write.
- **Writing stops where that would change the result**, and says why. Use a terminal then:
  - A filter or merge driver in the repository's own configuration, as git-crypt sets up. Without it, a commit could hold the plain text. Git LFS works, as long as you installed it for your user, which is its default. It stops at LFS extensions and custom transfer programs that the repository sets.
  - Hooks that check a commit or a push (`pre-commit`, `commit-msg`, `pre-push` and so on), including those of Husky.
  - A credential helper, SSH command or signing program set by the repository. Your own, from `~/.gitconfig`, are used. In a partial clone this also stops commands that may have to fetch, such as switching branches. When LFS downloads files, it gets your programs instead of the repository's.
  - A folder that is set up to use another repository: a `.git` file or link, or `core.worktree`, that leads elsewhere. An agent could have your commits land there. Submodules and linked worktrees work, because their repository names the folder in return. One made with `git init --separate-git-dir` does not, so it needs a terminal.
- Hooks that only react, such as `post-commit`, are skipped.
- Pushing to a folder on this computer is refused, because Git runs that folder's hooks.
- Changes inside a submodule are not shown, only that it points to another commit.
- A repository that belongs to another user is refused, as Git does. The original overrode that.
- Windows: repositories in a WSL folder are refused. Start `bundsh` inside WSL.

## What it can reach

- **Your files:** like the engine's terminal, the panels can open and change any file that you can, also outside the workspace. The editor does not save through a link, to a file or a folder, that leads out of the workspace, and an upload asks before it replaces files. Only a browser that is signed in to `bundsh` can ask for it. The model cannot: its one tool, `sidebar_open`, opens a tab, and is off until you turn it on.
- **The network:** nothing at startup. Git goes online when you push or pull, or when you switch to files that a partial clone or Git LFS has not downloaded yet. Translating, rewriting and suggesting a commit message send the text or the diff to your model provider. A Markdown or HTML preview loads the images it names from the web, and an HTML preview runs that page's scripts, in a frame that cannot reach `bundsh`. Those scripts can read, and send, the CSS, scripts, images, fonts and media that the page names in its own folder and below, up to 64 MB. They get nothing else, such as `.env`, and nothing through a link that leads out of that folder.
- **Programs:** `git`, `rg`, `fd`, `zip` or `tar`, and the system's opener, from `PATH` without the entries that a repository can fill.

## Different from the original

- Removed: Clues, which collected context from Feishu, GitHub and others, with its windows. It had a route that answered without a login.
- Removed: the page that offered 36 plugins to install from other people's repositories.
- Removed: the switch that turned the HTML preview's sandbox off.
- Side Chat shows up only when the engine's `dsh-client-ui-sidechat` plugin is installed, which the compiled engine cannot load yet.
- KaTeX is 0.18.2 everywhere, also inside Mermaid.

An HTML preview cannot open other pages, `fetch` files, or use `import` in its scripts.

Only tested in Chromium on macOS.

## Change it

Browsers cannot load TypeScript, so this package also holds what they load, in `lib`. After a change in `src`, run this and commit the result. It needs the engine's dependencies, which `bun run engine:build` installs. A test fails when `lib` is out of date.

```sh
bun scripts/build-sidebar.ts
```

`src/host` runs in the engine, `src/client` in the browser. Every Git command must go through `guardedGit()` in `src/host/git/guard.ts`, which refuses commands it does not know. `tests/sidebar-git.test.ts` plants programs in a repository and fails when one runs.

## Origin

From [omdsh-dev/DSH-better-sidebar](https://github.com/omdsh-dev/DSH-better-sidebar) 0.36.0, commit `3116c5f34f2a6d439efc7deca474c8474c7b0f9a`, under [its MIT license](LICENSE). `lib` also contains the packages listed in [lib/THIRD-PARTY-NOTICES.md](lib/THIRD-PARTY-NOTICES.md).
