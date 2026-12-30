# @bundsh/forge

Follow, review and merge GitHub pull requests and GitLab merge requests beside the chat.

It is off by default. To turn it on, run this and restart `bundsh`:

```sh
bundsh plugin enable forge
```

It uses the sign-in of the official programs. Install the one you need, then sign in with it:

| Host | Program | Sign in |
| --- | --- | --- |
| GitHub, GitHub Enterprise | [`gh`](https://cli.github.com) | `gh auth login` |
| GitLab, self-managed GitLab | [`glab`](https://gitlab.com/gitlab-org/cli) | `glab auth login` |

If a program is missing or signed out, the page says so and names the command. bundsh never sees or stores your token. A token in a variable, such as `GH_TOKEN`, does not count as a sign-in here: the engine keeps such variables from the programs that it starts.

It works the same in the browser and in the desktop window. The [Docker image](../../docker/README.md#github-and-gitlab) has both programs.

## What you get

- **Code review**, on the left: the requests that wait for your review, that you opened, and that involve you. Open one to read its description, changes and discussion, to comment, review, approve or merge.
- **A panel in each session**: the request of the branch you are on, with its checks, reviewers and conflicts. You can merge, turn on automatic merge, or run failed checks again.
- **A label beside the message box**, such as `#12` or `!12`. A square means that a check failed, a full circle that all passed, a ring that some still run. Click it for the names of the failed ones.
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

**The approval is not a barrier against an agent with a shell.** It can run `gh` or `glab` itself with your sign-in, as it can without this plugin.

**The sidebar or this plugin?** Both show the changes on your computer. Use the sidebar to stage and commit, and this plugin for what is on GitHub or GitLab.

## Hosts of your company

github.com and gitlab.com work without settings. Add others under **Settings > GitHub & GitLab**, one on each line. A saved host works at once. Recent versions of `glab` report the hosts that you are signed in to, and those need no setting.

## When it goes online

Only while it is on, and only through `gh` and `glab`:

| When | What |
| --- | --- |
| When the page opens, then every 5 minutes | How many requests wait for your review |
| When you open a session in a repository of such a host | Whether you are signed in, and the requests of its branch |
| Every 15 seconds while checks run, else every 60, while a session with a request is on the screen | Its state and checks |
| When you open or change something | What you see or do |
| When the agent uses one of its tools, or you type `/review #12` | What it reads or writes. The text it reads also goes to the provider of your model |

A page that is hidden for 30 seconds stops asking.

## Limits

- On GitLab: files that you marked as viewed are remembered only in this browser, a branch can be updated only by rebase, you can ask people but not groups to review, and there are no merge trains. A GitLab under a path, such as `example.com/gitlab`, does not work.
- The agent can open a request only from a branch of the same repository, not from a fork. It gets at most 60,000 characters at once, and is told what was cut.
- **GitLab runs [quick actions](https://docs.gitlab.com/user/project/quick_actions/) in comments.** A line such as `/merge` in a comment that you write does what it says.
- The engine calls these parts experimental.
- GitLab was tested with a stand-in for `glab`, not with a real server.

## Safety

- `gh` and `glab` are started from your `PATH` without the folders that a repository can fill, and never in the repository. They run outside the sandbox, because they need your sign-in and the network.
- Titles, comments and the names of checks are written by others. The page shows them as text. **Fix** cuts long names and removes line breaks, but read the message before you send it. What the agent reads is marked as the words of others, which makes it less likely, not impossible, that it follows instructions in them.
- **Do not install "Change requests & worktrees"** from the engine's Plugins page. It has the same parts, and a second worktree service that clashes with [worktree](../worktree).

## For developers

- [src/index.ts](src/index.ts) starts five packages of the engine: [forge](https://github.com/whit3rabbit/dsh-bun/tree/privacy/packages/experimental/forge), `forge-session`, `forge-github`, `forge-gitlab` and `client-ui-forge`. They must be in the engine's executable.
- [src/tools.ts](src/tools.ts) has the agent's tools. [src/requests.ts](src/requests.ts) finds and reads requests, and offers the service `bundshForge` to code-review.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client`, `src/shared.ts` or `src/view.ts`, run `bun scripts/build-forge.ts`.
