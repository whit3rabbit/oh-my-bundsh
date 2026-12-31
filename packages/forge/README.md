# @bundsh/forge

Follow, review and merge pull requests on GitHub and Gitea and merge requests on GitLab beside the chat.

It is on by default. A quiet shim intercepts `dsh-forge-gitlab`'s startup `glab auth status` check so launching `bundsh` makes no outside requests. To turn it off, run this and restart `bundsh`:

```sh
bundsh plugin disable forge
```

It uses the sign-in of the official programs. Install the one you need, then sign in with it:

| Host | Program | Sign in |
| --- | --- | --- |
| GitHub, GitHub Enterprise | [`gh`](https://cli.github.com) | `gh auth login` |
| GitLab, self-managed GitLab | [`glab`](https://gitlab.com/gitlab-org/cli) | `glab auth login` |
| Gitea 28 or newer | [`gt`](https://gitea.com/gitea/cli) | `gt auth login` |

[Commands to install them](../../README.md#git-github-gitlab-and-gitea). If a program is missing or signed out, the label beside the message box says so and names the command. **Settings > GitHub & GitLab** and `bundsh plugin enable forge` also show what is missing. For GitHub and GitLab PR panels and Code review, `gh` and `glab` keep your sign-in; you can populate them from **Settings > Git** (including server-side import of environment tokens). For **Gitea** and [Inbox](../inbox) reading, you can also use a Saved PAT or an opted-in environment token from **Settings > Git** (via `bundshGitAuth`), without installing a CLI. (The [inbox](../inbox#send-an-answer-or-a-draft) uses a token of a separate account to send answers or drafts.)

It works the same in the browser and in the desktop window. The [Docker image](../../docker/README.md#github-gitlab-and-gitea) has all three programs.

## What you get

- **Code review**, on the left: the requests that wait for your review, that you opened, and that involve you. Open one to read its description, changes and discussion, to comment, review, approve or merge.
- **A panel in each session**: the request of the branch you are on, with its checks, reviewers and conflicts. You can merge, turn on automatic merge, or run failed checks again.
- **A label beside the message box**, such as `#12` or `!12`. A square means that a check failed, a full circle that all passed, a ring that some still run. Click it for the names of the failed ones. When setup or sign-in is missing, the help pill offers **Open Git settings** and a per-session **Hide** button.
- **Fix**, in that label: writes a message about the failed checks into the message box, after anything you have typed. Only you send it.

- **Tools for the agent**, below, and `/review #12` with [code-review](../code-review).

## What the agent may do

| Tool | What it does | Asks you |
| --- | --- | --- |
| `change_request_read` | Reads one part of a request: overview, diff, commits, review threads and comments, or why checks failed | No |
| `change_request_create` | Opens a pull or merge request for a branch that is already pushed | Every time |
| `change_request_comment` | Comments, or replies in a review thread | Every time |

- The approval shows the host, the repository and the **whole** text, with ⏎ where a new line starts. Hidden characters are shown as numbers, such as `[U+202E]`. A text of more than 10,000 characters is refused, because nobody reads that in an approval.
- There is no tool to merge, approve or close. On GitLab, a line that starts with `/` is refused too, because GitLab would run `/merge` or `/approve` in a text as a command.
- A read-only session, and a read-only child agent, cannot write.
- With full access the engine never asks, so the two writing tools refuse there.
- Reading works for every request that your sign-in can see, not only for those of this repository.

**The approval is not a barrier against an agent with a shell.** It can run `gh`, `glab` or `gt` itself with your sign-in, as it can without this plugin.

**The sidebar or this plugin?** Both show the changes on your computer. Use the sidebar to stage and commit, and this plugin for what is on GitHub, GitLab or Gitea.

## Gitea

You can follow a pull request in its session, or paste its address into the search of **Code review**: state, conflicts, reviewers, checks, description, activity, commits and changes. You can also comment, send a review with comments on lines, read review threads and reply in them, mark a draft as ready, run failed checks again and merge.

- **A merge names the commit that you saw.** With newer commits, nothing happens and the page says so. The same goes for a review and for running checks again.
- **The rules of the repository stay in force.** bundsh never asks the server to ignore them. The panel cannot see all of them, so **Merge** can be there and the server still refuses, with its reason.
- A merge keeps the branch, also where the repository usually deletes it.
- If no clear answer comes, bundsh does not send it again. Look at the website first.

These work only on some servers:

- A comment on several lines needs Gitea 29. Older ones take a single line.
- Before Gitea 29, a thread on an older commit is shown as outdated, because the server does not say whether its lines are still there. Threads on the same line are shown as one.
- **Ready for review** removes `WIP:` or a similar word from the title, because Gitea marks drafts that way, and a new draft starts with `WIP:`. A server with words of its own needs the website.

These are missing:

- The lists on the **Code review** page.
- Resolving a review thread, and editing or deleting a comment. The panel shows `0+` open threads where there can be some, because counting them takes many requests.
- Asking people to review, updating a branch, closing, opening again, and merging by itself later.
- Changes between any two commits, where the server does not support it. The whole request and a single commit, unless it is a merge, always work.
- Servers without HTTPS, or under a path such as `example.com/gitea`.

Forgejo is a try: what it shares with Gitea may work with `gt`, and nothing is promised. Failed checks cannot run again there, and nobody can reply in a thread.

## Hosts of your company

github.com, gitlab.com and gitea.com work without settings. Add others under **Settings > GitHub & GitLab**, one on each line. A saved host works at once. Because `bin/glab-quiet.{sh,cmd}` suppresses `dsh-forge-gitlab`'s startup `glab auth status` probe, **Settings > GitHub & GitLab** instead detects self-managed GitLab hosts locally from `~/.config/glab-cli/config.yml` (with zero network) and offers one-click **Add** buttons, plus a direct link to **Settings > Git**.

## When it goes online

Only while it is on. GitHub and GitLab PR panels go through `gh` and `glab`; Gitea and [Inbox](../inbox) reading use `gt`/`gh`/`glab` or, when configured in **Settings > Git**, direct HTTPS with a Saved PAT or opted-in env token:

| When | What |
| --- | --- |
| When the page opens, then every 5 minutes | How many requests wait for your review |
| When you open a session in a repository of such a host | Whether you are signed in, and the requests of its branch |
| Every 15 seconds while checks run, else every 60, while a session with a request is on the screen | Its state and checks |
| When you open or change something | What you see or do |
| While the page of [inbox](../inbox) is visible, if you turned that on: every 2 minutes | New comments, issues and requests of the repositories you added there |
| When `bundsh` starts | Nothing. A shim (`bin/glab-quiet.{sh,cmd}`) intercepts `dsh-forge-gitlab`'s `glab auth status` discovery probe so no host is contacted at startup |
| When the agent uses one of its tools, or you type `/review #12` | What it reads or writes. The text it reads also goes to the provider of your model |
| When you add a token in [inbox](../inbox), or send an answer or a draft there | The account and its rights, the changed files, and what you send. bundsh asks the host itself, with that token |

A page that is hidden for 30 seconds stops asking.

## Limits

- On GitLab: files that you marked as viewed are remembered only in this browser, a branch can be updated only by rebase, you can ask people but not groups to review, and there are no merge trains. A GitLab under a path, such as `example.com/gitlab`, does not work.
- The agent can open a request only from a branch of the same repository, not from a fork. It gets at most 60,000 characters at once, and is told what was cut.
- **GitLab runs [quick actions](https://docs.gitlab.com/user/project/quick_actions/) in comments.** A line such as `/merge` in a comment that you write does what it says.
- The engine calls these parts experimental.
- GitLab was tested with a stand-in for `glab`, not with a real server.
- Gitea was tested with a stand-in for `gt`, and with public pull requests on gitea.com. A sign-in, a private repository, the logs of checks and everything that changes something were not tested with a real server.

## Safety

- `gh`, `glab` and `gt` are started from your `PATH` without the folders that a repository can fill, and never in the repository. They run outside the sandbox, because they need your sign-in and the network.
- Titles, comments and the names of checks are written by others. The page shows them as text. **Fix** cuts long names and removes line breaks, but read the message before you send it. What the agent reads is marked as the words of others, which makes it less likely, not impossible, that it follows instructions in them.
- **Do not install "Change requests & worktrees"** from the engine's Plugins page. It has the same parts, and a second worktree service that clashes with [worktree](../worktree).

## For developers

- [src/index.ts](src/index.ts) starts five packages of the engine: [forge](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/forge), `forge-session`, `forge-github`, `forge-gitlab` and `client-ui-forge`. They must be in the engine's executable. It places [bin/glab-quiet.{sh,cmd}](bin/) in front of `glab` to suppress `dsh-forge-gitlab`'s startup `glab auth status` probe, exposes `bundshForgeHosts`, and optionally consumes `bundshGitAuth` from `git-settings`.
- [src/run.ts](src/run.ts) is the only file that starts a program. [src/events.ts](src/events.ts) reads what happened lately in a repository (using CLIs or `bundshGitAuth` direct HTTPS), and offers it to [inbox](../inbox) as the service `bundshForgeEvents`.
- [src/bot.ts](src/bot.ts) is the service `bundshForgeBot`: what the inbox may send as a separate account. [src/bot-rules.ts](src/bot-rules.ts) says what is never sent, and [src/bot-hosts.ts](src/bot-hosts.ts) has the requests for each host. It does not use `glab`, which keeps one account for each host, so signing in the other one would replace yours. It was tested with stand-ins for the three hosts, not with real ones.
- [src/gitea](src/gitea) is our own provider for the engine's `ctx.forge`. `gt.ts` asks `gt` (or falls back to direct HTTPS via `bundshGitAuth` when configured), `read.ts` turns answers into the engine's terms, `threads.ts` puts review threads together, `provider.ts` has the other requests that read, and `writes.ts` those that change something. It can also read the logs of failed checks, which no page shows yet. It is written after `forge-gitlab` of the engine and copies nothing from it.
- [src/tools.ts](src/tools.ts) has the agent's tools. [src/requests.ts](src/requests.ts) finds and reads requests, and offers the service `bundshForge` to code-review.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts` or `src/view.ts`, run `bun scripts/build-forge.ts`.
