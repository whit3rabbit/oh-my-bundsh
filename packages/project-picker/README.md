# @bundsh/project-picker

Choose where a new session works, in the row above the message box: a project, one of its branches, a Git worktree of its own, or no project at all.

It is on by default. To turn it off, run `bundsh plugin disable project-picker` and restart `bundsh`.

| Control | What it does |
| --- | --- |
| **The project's name** | Lists your projects, with a search and **Add workspace…** for another folder. This one is part of the engine, and stays when the plugin is off |
| **No project** | Starts the session in an empty folder. A check mark shows that you are already in one |
| **The branch**, such as `main` | Switches the branch of the project itself. If Git refuses, for example because you would lose changes, you see its reason and nothing changes |
| **New worktree** | Gives the session a copy of the project in a folder and on a branch of its own. The menu beside it then says from which branch it starts, and lets you name the new one |

What you typed comes along when you change the project. Attached files do not come along to **No project**.

The branch and **New worktree** show only in a Git repository. The menu that switches the branch is part of [sidebar](../sidebar), so it goes away when you turn that off.

## No project

The folder is `~/bundsh/No project`, made at your first click. If the engine made its **Default workspace** for you, which it does at the first start, that one is used instead. All sessions without a project share the folder, so they can see each other's files.

## Worktrees

The worktree is made when you send the message, in `.agents/worktrees` in your repository, which Git ignores. You need [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and [Node.js](https://nodejs.org) on your `PATH`. Without Git, the controls for it are not shown. Without Node.js, making one fails, and the page offers to try again.

- Changes that you have not committed are not in it. Neither are dependencies such as `node_modules`, nor submodules. Files in Git LFS stay placeholders.
- It is never removed for you, also not when you archive the session. [Why, and how to remove one](../git/README.md#worktrees-are-never-removed-automatically).
- On Windows, the agent cannot commit in it without your approval or full access.

[dispatch](../dispatch) and [inbox](../inbox) use the same worktrees. The agent itself can move into one with the tools of [git](../git), which are on. Turn them off under **Settings > Git > Worktrees**.

## What it contacts

Nothing, with two exceptions. If you choose a branch of a remote as the start of a worktree, the engine fetches that branch when you send the message, with your Git and the settings of the repository. And in a partial clone, an older Git can download missing files while it makes a worktree. Git 2.45 or newer does not, and neither do the last fixes for 2.39 to 2.44.

Hooks, file monitors and filters that a repository configures do not run when you look at it here or make a worktree. The tests plant them and check. Switching the branch follows the rules of the [sidebar](../sidebar#hooks-of-a-repository), which asks before a hook runs.

## Origin

The worktrees and their control are the engine's own ([worktree](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/worktree), [client-ui-worktree](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/client-ui-worktree)), which it marks as experimental and ships switched off. **Do not turn on "Git worktrees" on the engine's Plugins page as well.** It removes worktrees when you archive a session, and ours then does not start.
