# @bundsh/forge

Follow, review and merge pull requests on GitHub and Gitea and merge requests on GitLab beside the chat.

It is off by default. To turn it on, run this and restart `bundsh`:

```sh
bundsh plugin enable forge
```

It uses the sign-in of the official programs. Install the one you need, then sign in with it:

| Host | Program | Sign in |
| --- | --- | --- |
| GitHub, GitHub Enterprise | [`gh`](https://cli.github.com) | `gh auth login` |
| GitLab, self-managed GitLab | [`glab`](https://gitlab.com/gitlab-org/cli) | `glab auth login` |
| Gitea 28 or newer | [`gt`](https://gitea.com/gitea/cli) | `gt auth login` |

[Commands to install them](../../README.md#git-github-gitlab-and-gitea). If a program is missing or signed out, the label beside the message box says so and names the command. **Settings > GitHub & GitLab** and `bundsh plugin enable forge` also show what is missing. bundsh never sees or stores your token. A token in a variable, such as `GH_TOKEN`, does not count as a sign-in here: the engine keeps such variables from the programs that it starts.

It works the same in the browser and in the desktop window. The [Docker image](../../docker/README.md#github-gitlab-and-gitea) has all three programs.

## What you get

- **Code review**, on the left: the requests that wait for your review, that you opened, and that involve you. Open one to read its description, changes and discussion, to comment, review, approve or merge.
- **A panel in each session**: the request of the branch you are on, with its checks, reviewers and conflicts. You can merge, turn on automatic merge, or run failed checks again.
- **A label beside the message box**, such as `#12` or `!12`. A square means that a check failed, a full circle that all passed, a ring that some still run. Click it for the names of the failed ones.
- **Fix**, in that label: writes a message about the failed checks into the message box, after anything you have typed. Only you send it.

Merging, approving and commenting happen only when you click. The model gets no tool from this plugin. An agent with a shell can still run `gh`, `glab` or `gt` itself, as it can without the plugin.

**The sidebar or this plugin?** Both show the changes on your computer. Use the sidebar to stage and commit, and this plugin for what is on GitHub, GitLab or Gitea.

## Gitea

You can follow a pull request in its session, or paste its address into the search of **Code review**: state, conflicts, reviewers, checks, description, activity, commits and changes. You can also comment, send a review with comments on lines, mark a draft as ready, run failed checks again and merge.

- **A merge names the commit that you saw.** With newer commits, nothing happens and the page says so. The same goes for a review and for running checks again.
- **The rules of the repository stay in force.** bundsh never asks the server to ignore them. The panel cannot see all of them, so **Merge** can be there and the server still refuses, with its reason.
- A merge keeps the branch, also where the repository usually deletes it.
- If no clear answer comes, bundsh does not send it again. Look at the website first.

These work only on some servers:

- A comment on several lines needs Gitea 29. Older ones take a single line.
- **Ready for review** removes `WIP:` or a similar word from the title, because Gitea marks drafts that way. A server with words of its own needs the website.

These are missing:

- The lists on the **Code review** page, and review threads: you can write a comment on a line, but not read, answer or resolve one here. The panel does not say how many threads are open.
- Asking people to review, updating a branch, closing, opening again, and merging by itself later.
- Changes between any two commits, where the server does not support it. The whole request and a single commit, unless it is a merge, always work.
- Servers without HTTPS, or under a path such as `example.com/gitea`.

Forgejo is a try: what it shares with Gitea may work with `gt`, and nothing is promised. Failed checks cannot run again there.

## Hosts of your company

github.com, gitlab.com and gitea.com work without settings. Add others under **Settings > GitHub & GitLab**, one on each line. A saved host works at once. Recent versions of `glab` report the hosts that you are signed in to, and those need no setting.

## When it goes online

Only while it is on, and only through `gh`, `glab` and `gt`:

| When | What |
| --- | --- |
| When the page opens, then every 5 minutes | How many requests wait for your review |
| When you open a session in a repository of such a host | Whether you are signed in, and the requests of its branch |
| Every 15 seconds while checks run, else every 60, while a session with a request is on the screen | Its state and checks |
| When you open or change something | What you see or do |

A page that is hidden for 30 seconds stops asking.

## Limits

- On GitLab: files that you marked as viewed are remembered only in this browser, a branch can be updated only by rebase, you can ask people but not groups to review, and there are no merge trains. A GitLab under a path, such as `example.com/gitlab`, does not work.
- **GitLab runs [quick actions](https://docs.gitlab.com/user/project/quick_actions/) in comments.** A line such as `/merge` in a comment that you write does what it says.
- The engine calls these parts experimental.
- GitLab was tested with a stand-in for `glab`, not with a real server.
- Gitea was tested with a stand-in for `gt`, and with public pull requests on gitea.com. A sign-in, a private repository, the logs of checks and everything that changes something were not tested with a real server.

## Safety

- `gh`, `glab` and `gt` are started from your `PATH` without the folders that a repository can fill, and never in the repository. They run outside the sandbox, because they need your sign-in and the network.
- Titles, comments and the names of checks are written by others. The page shows them as text. **Fix** cuts long names and removes line breaks, but read the message before you send it.
- **Do not install "Change requests & worktrees"** from the engine's Plugins page. It has the same parts, and a second worktree service that clashes with [worktree](../worktree).

## For developers

- [src/index.ts](src/index.ts) starts five packages of the engine: [forge](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/forge), `forge-session`, `forge-github`, `forge-gitlab` and `client-ui-forge`. They must be in the engine's executable.
- [src/gitea](src/gitea) is our own provider for the engine's `ctx.forge`. `gt.ts` is the only file that starts a program, `read.ts` turns answers into the engine's terms, `provider.ts` has the requests that read, and `writes.ts` those that change something. It can also read the logs of failed checks, which no page shows yet. It is written after `forge-gitlab` of the engine and copies nothing from it.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts` or `src/view.ts`, run `bun scripts/build-forge.ts`.
