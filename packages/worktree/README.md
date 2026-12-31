# @bundsh/worktree

Lets the agent itself move into a separate checkout of your repository (a Git worktree) on a branch of its own, while your files stay as they are.

To start a session in a worktree, you do not need this plugin: tick **New worktree** above the message box, which [project-picker](../project-picker) shows.

It is off by default, and needs `project-picker`, which is on. To turn it on, run this and restart `bundsh`:

```sh
bundsh plugin enable worktree
```

| Tool | What it does |
| --- | --- |
| `enter_worktree` | Moves the session into the worktree with the given name. Creates it, with a new branch, if there is none. A new one starts from your last commit, or from the local commit, branch or tag that the agent names. Nothing is fetched |
| `exit_worktree` | Moves the session back. The worktree and its branch stay |

You need [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and [Node.js](https://nodejs.org) on your `PATH`. `bundsh plugin enable worktree` says which of them is missing. Worktrees are created in `.agents/worktrees` in your repository, which Git ignores.

With this plugin on, `dispatch_code_task` of [dispatch](../dispatch) gives a background task a worktree of its own without being asked to.

The tools are the engine's own ([dsh-experimental-tool-worktree](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/tool-worktree)), which it marks as experimental and ships switched off.

## Worktrees are never removed for you

The engine can remove a worktree when you archive the session that made it. We turned that off. It keeps a worktree with uncommitted changes, but does not look at files that Git ignores, such as `.env`, and deletes them with the rest. The branch and its commits stay. The cleanup also runs filters from the repository's configuration, which the agent can change. The engine's sandbox keeps them inside your checkout.

To remove a worktree yourself, choose it in the **⋯** menu of the [sidebar](../sidebar)'s Git tab, under **Worktree**, and then **Remove this worktree**. You can also create one there, and open a session in it, without this plugin. Or in a terminal:

```sh
git worktree remove .agents/worktrees/<name>
```

**Do not turn on "Git worktrees" on the engine's Plugins page instead.** It has the same tools, but with the cleanup on. With both on, the log warns that `bundsh-project-picker` found another worktrees service, and you get the engine's version.

## Safety

- Creating a worktree has the same limits as the shell tool. A read-only session cannot do it.
- Hooks, file monitors and filters that the repository configures are not run when a worktree is created. The tests plant them and check.
- A session in a worktree may write to the repository's `.git` directory, as it may from the main checkout. Otherwise it could not commit.

## Limits

- Changes that you have not committed are not in the new worktree. Neither are dependencies such as `node_modules`, nor submodules.
- Files in Git LFS stay placeholders, because filters are off.
- On Windows, the agent cannot commit in a worktree without your approval or full access.
- The tools do not merge. Ask the agent to, or do it yourself.
