# @bundsh/code-review

Reviews your code with a separate agent that cannot change files.

| Command | What it does |
| --- | --- |
| `/review` | Asks what to review: uncommitted changes, changes against a base branch, one commit, or something you describe |
| `/review #12`, `/review !12`, `/review <address>` | Reviews a pull request on GitHub or Gitea, or a merge request on GitLab. You can add what to look at, such as `/review #12 mind the error handling` |
| `/review <request>` | Reviews what you describe |
| `/review-status` | Shows the last report of this session, also after a restart |
| `/review-cancel` | Stops the running review |

The review runs in the background, one at a time for each session. The report arrives as a message, and your agent repeats it. Nothing is fixed until you ask.

It needs [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea). It is on by default. To turn it off, run `bundsh plugin disable code-review` and restart `bundsh`.

The menus list the 30 newest branches or commits, and you can type another one. If your local base branch is behind the one it tracks, the review compares with that one.

Pull and merge requests need **GitHub, GitLab & Gitea** turned on under **Settings > Git** (part of the [Git](../git) plugin, off by default), and your sign-in with `gh`, `glab` or `gt`. The reviewer gets the diff in its task, up to 150,000 characters. The report's title names the files that were left out or cut. Nothing is written to the host.

## What the reviewer can do

It starts without your conversation. It can read files, search, and run shell commands, because a review needs `git diff`.

| Limit | How |
| --- | --- |
| No editing tools | Only the tools listed in [reviewer.ts](src/reviewer.ts) work. Tools that you or a later version add stay out |
| No writing through the shell | Its session uses the engine's read-only sandbox, even if yours has full access. It cannot ask for more, and nobody can widen it later, not even you |
| Still limited later | The same limits apply if your agent sends the finished reviewer another message, or its session is opened again |

What remains possible:

- Shell commands can use the network. The sandbox only controls files.
- Tests and builds that write files fail, so the reviewer mostly reads.
- On Windows the engine calls its sandbox partial.

`/review` refuses to start where the engine does not sandbox commands, and in sessions on a remote host.

## Settings

To review with another model of the same provider, set `model` in your profile's `cordis.patch.yml`. The default is the subagent model from **Settings > Model switch**, or the session's model if you chose none.

```yaml
- id: bundsh-code-review
  config: { model: your-model-id }
```

The last report of each session is saved in `~/.bundsh/code-review`, readable only by you.

The plugin contacts nothing itself. For a pull or merge request, the [git](../git) plugin runs `gh`, `glab` or `gt`. What the reviewer reads goes to the provider of its model.

## Origin

Derived from [MichengAI/dsh-code-review](https://github.com/MichengAI/dsh-code-review) at commit `b0f4b971c9f032e632fd71bc79550307529cd0df`, Apache-2.0. The review instructions in [assets/rubric.md](assets/rubric.md) are OpenAI Codex's, unchanged, also Apache-2.0. [assets/source.json](assets/source.json) records their commit and hash. This package keeps that license: see [LICENSE](LICENSE) and [NOTICE](NOTICE), which are the original files, so the paths in `NOTICE` are those of the original repository.

Changed here:

- `/review` takes a pull or merge request.
- The reviewer is read-only. In the original it can edit files if your session can.
- It always gets the standard tools, so `/review` also works in a chat session.
- The menus cannot run programs named in a repository's `.git/config`.
- A report with a finding that cannot be parsed is shown as written, instead of leaving that finding out.
- Cancelling is up to you. Closing the request that started the review no longer stops it.
- A branch or commit that git does not know is reported at once.
- English only, DSH 0.4 only, and without the custom icons in the command menu.
