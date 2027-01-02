# @bundsh/git

The unified Git plugin for Oh My BunDSH. It adds **Settings > Git** with five tabs (**General**, **SSH**, **Accounts & tokens**, **GitHub, GitLab & Gitea**, and **Worktrees**), so identity, folder profiles, SSH keys, tokens, isolated worktrees, and pull/merge requests all live in one place.

It is **on by default**. Inside it:

| Feature | Default | How to toggle |
| --- | --- | --- |
| Git settings, folder profiles, SSH keys, tokens | On | **Settings > Git** (no background programs or network at startup) |
| Git worktrees (`enter_worktree`, `exit_worktree`) | On (`retainOnArchive: true`) | Live toggle in **Settings > Git > Worktrees** |
| GitHub, GitLab & Gitea (Code review, session panel, composer label, agent tools) | Off | Live toggle in **Settings > Git > GitHub, GitLab & Gitea** |

GitHub, GitLab & Gitea starts switched off so launching `bundsh` makes no outbound network requests (upstream `dsh-forge-gitlab` checks `glab auth status` when mounted). To turn the entire plugin off, run `bundsh plugin disable git` and restart `bundsh`.

It needs [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and Node.js on your `PATH` for worktrees. To sign in and browse GitHub, GitLab and Gitea pages, install `gh`, `glab` or `gt`. For Gitea, a [token](#accounts--tokens) without `gt` works too:

| Host | Program | Sign in |
| --- | --- | --- |
| GitHub, GitHub Enterprise | [`gh`](https://cli.github.com) | `gh auth login` |
| GitLab, self-managed GitLab | [`glab`](https://gitlab.com/gitlab-org/cli) | `glab auth login` |
| Gitea 28 or newer | [`gt`](https://gitea.com/gitea/cli) | `gt auth login` |

The [Docker image](../../docker/README.md#github-gitlab-and-gitea) includes Git, Git LFS, `gh`, `glab` and `gt`.

## General & profiles

| Setting | What it does |
| --- | --- |
| Applies to | **All repositories**, or only one opened in `bundsh`. Non-Git folders are excluded. The page names the target file |
| Profiles | Another name, email and signing key for all repositories in a folder, such as `~/work/`, via `[includeIf "gitdir:..."]` in `~/.gitconfig` and files in `~/.bundsh/git-profiles/` |
| Name and email | Author and committer identity |
| When you pull | Merge, rebase your commits, or stop if both sides have new commits (`pull.ff = only`) |
| Branches deleted on the server | Forget them on fetch (`fetch.prune`), or keep them in the list |
| Sign commits | With one of your SSH keys (`~/.ssh/` keypair, public-only key, or `ssh-agent` key) |
| First branch of a new repository | Such as `main` |

Before saving, the page lists every line that changes. If the file changed elsewhere since it was loaded, nothing is written.

- Profile `includeIf` entries are kept at the end of `~/.gitconfig` so they win over global values saved later. Rules you wrote yourself stay untouched.
- The sidebar's **Pull** button always stops if both sides have new commits, regardless of the pull setting here.

## SSH keys

- Shows public halves of keypairs in `~/.ssh`, public-only `.pub` files (hardware tokens, 1Password, Secretive), and keys loaded in `ssh-agent`. Private keys are never read or displayed.
- **Create key** creates an Ed25519 key without a passphrase. Anyone who can read your files (including the agent) can use it. For a passphrased key, run `ssh-keygen -t ed25519` and `ssh-add` in a terminal.
- **Which host gets which key** writes a bounded block at the top of `~/.ssh/config` ending in `Match all`. Under **Options**, you can set an SSH alias (`github-work`), `HostName`, `User` and `Port`. Your existing hosts remain untouched and appear read-only below.
- **Test** connects once with `ssh -T`, disabling `ControlMaster`, agent forwarding and unknown-host acceptance. For managed hosts without a custom `User`, it connects as `git@<host>`.

## Accounts & tokens

You choose who keeps a token. The page never displays a saved token back.

| Kept by | Where |
| --- | --- |
| `gh`, `glab` or `gt` | System keychain (plain file without encryption inside Docker) |
| bundsh | `~/.bundsh/.credentials.yaml` (mode `0600`). Used by [Inbox](../inbox) reads and Gitea API calls in [GitHub, GitLab & Gitea](#github-gitlab--gitea). GitHub and GitLab UI pages still require `gh` and `glab` |
| Your environment | Read only after you click **Allow env token** or **Import for** its host, and sent only to the host named by its CLI variable |
| Git, for other hosts | Git's configured credential helper (e.g. `osxkeychain`). Refused if no helper exists |

Environment variables are matched strictly by the rules of `gh`, `glab` and `gt`:

| Variable | Host |
| --- | --- |
| `GH_TOKEN`, `GITHUB_TOKEN` | `github.com`, or `GH_HOST` if it ends in `.ghe.com` |
| `GH_ENTERPRISE_TOKEN` | `GH_HOST` (must not be `github.com` or `.ghe.com`) |
| `GITLAB_TOKEN`, `GLAB_TOKEN` | `GITLAB_HOST`, `GITLAB_URI` or `GL_HOST`, else `gitlab.com` |
| `GITEA_TOKEN` | `GITEA_CLI_HOST` or `GITEA_INSTANCE_URL` |

If no variable clearly names the host, the token is not used. **Import** hands the token to the host's CLI (or saves it in bundsh if the CLI is missing) without modifying Git's config.

- With **Git may use it too**, Git asks `gh`, `glab` or `gt` for that host (`credential.https://<host>.helper`), shown before saving.
- **Sign out** logs out the CLI, forgets the saved PAT if present, and removes the entry that has Git ask that program, also if the program made it. Other helpers stay.
- Over plain HTTP from another computer, the page accepts no token.
- The agent has a shell and can use every sign-in on this computer. Prefer fine-grained tokens with an expiration date.

## GitHub, GitLab & Gitea

Off by default. Toggle it on in **Settings > Git > GitHub, GitLab & Gitea** (no restart required for the host service; reload the browser page if panels do not appear immediately).

When enabled, you get:

- **Code review**, on the left: requests awaiting your review, opened by you, or involving you. Open one to inspect description, diff, discussion, comment, review, approve or merge.
- **Session panel**: the request for your current branch, with checks, reviewers, conflicts, merge, auto-merge and rerun actions. Its rows for the branch and the changes take the place of those that [sidebar](../sidebar) shows there.
- **Composer label**, beside the message box (such as `#12` or `!12`), showing check status. Click it for failed check names. If sign-in is missing, it opens **Settings > Git > Accounts & tokens** or hides for the session.
- **Fix** in the composer label writes failed check details into the message box (never sends automatically).
- `/review #12`, `/review !12` and `/review <url>` with [code-review](../code-review).

### Agent tools (when Forge is on)

| Tool | What it does | Asks you |
| --- | --- | --- |
| `change_request_read` | Reads overview, diff, commits, review threads/comments, or failed check logs | No |
| `change_request_create` | Opens a pull or merge request for an already-pushed branch | Every time |
| `change_request_comment` | Comments or replies in a review thread | Every time |

- Approvals show the host, repository and the **entire** text (`⏎` for newlines, `[U+XXXX]` for hidden characters). Bodies over 10,000 characters are refused.
- There is no tool to merge, approve or close. On GitLab, lines starting with `/` are refused because GitLab treats them as quick actions.
- Read-only sessions, read-only child agents, and full-access sessions (where approvals are never asked) cannot write with these tools.
- Text returned from hosts is wrapped in a random `<untrusted-...>` block.
- **This approval is not a barrier against an agent with a shell**, which can run `gh`, `glab` or `gt` directly with your sign-in.

### Gitea notes

You can follow a pull request in its session or paste its URL in **Code review** search. Merges, reviews and reruns pin the `headSha` you saw, keep the branch (`delete_branch_after_merge: false`), never send `force_merge`, and never retry after an unclear answer. Lists on the **Code review** page, thread resolution, comment edit/delete, reviewer requests, branch updates, close/reopen, auto-merge, and non-HTTPS or subpath servers are not yet supported. Multi-line comments require Gitea 29. Forgejo may work with `gt`, but nothing is promised.

### Enterprise / self-managed hosts

`github.com`, `gitlab.com` and `gitea.com` work without configuration. Add others under **Settings > Git > GitHub, GitLab & Gitea**, one per line. Changes apply live.

## Worktrees

On by default. Toggle it live in **Settings > Git > Worktrees**. The [project-picker](../project-picker) plugin provides the underlying safe `worktrees` service (`retainOnArchive: true`) and the **New worktree** checkbox above the message box; this toggle adds or removes the agent's own tools:

| Tool | What it does |
| --- | --- |
| `enter_worktree` | Moves the session into `.agents/worktrees/<name>`, creating it with a new branch from `HEAD` (or a local ref) if missing. Never fetches |
| `exit_worktree` | Moves the session back to the source checkout. The worktree and branch remain |

With these tools on, `dispatch_code_task` of [dispatch](../dispatch) gives a background task a worktree of its own without being asked to. Explicit `worktree: true` / `/fork --worktree` and **Run…** in [inbox](../inbox) need only `project-picker`.

### Worktrees are never removed automatically

bundsh keeps `retainOnArchive: true`. The engine's archive cleanup deletes clean worktrees **including Git-ignored files such as `.env`**, and runs repository Git filters (inside the sandbox). Remove finished worktrees from the [sidebar](../sidebar)'s Git tab (**⋯ > Worktree > Remove this worktree**) or with:

```sh
git worktree remove .agents/worktrees/<name>
```

**Do not enable the engine's built-in "Git worktrees" or "Change requests & worktrees" plugins.** They turn archive cleanup back on and clash with the `worktrees` service provided by `project-picker`.

## When it goes online

- At startup (with defaults: `worktrees: true`, `forge: false`): **no network requests and no programs started**.
- **Settings > Git** contacts a host only when you click **Test**, **Sign in**, **Import**, or **Check status**.
- While **GitHub, GitLab & Gitea** is **On**:
  - `glab auth status` runs on mount so the engine discovers signed-in GitLab hosts.
  - The lists of the **Code review** page poll every 2 minutes while it is open, and the number beside **Code review** every 5 minutes. Active session panels poll every 15 seconds while checks run or 60 seconds otherwise. This stops 30 seconds after the page of bundsh is hidden.
  - [Inbox](../inbox) polls every 2 minutes while its page is visible.
  - Agent tools and `/review #12` contact the host when invoked (and send read content to your model provider).

## Limits

- **GitLab runs [quick actions](https://docs.gitlab.com/user/project/quick_actions/) in comments.** A line such as `/merge` in a comment that you write yourself does what it says.
- GitLab: viewed-file marks are browser-local, branch updates use rebase only, group reviewers and merge trains are unsupported, and subpath GitLab URLs do not work.
- `change_request_create` only creates requests from branches in the same repository (not forks). `change_request_read` caps results at 60,000 characters.
- Worktrees do not include uncommitted changes, `node_modules`, or submodules. Git LFS files remain placeholders while filters are disabled. On Windows, committing in a worktree requires approval or full access.
- GitLab and Gitea integrations were primarily tested with stand-ins (and public PRs on gitea.com).

## For developers

- [src/index.ts](src/index.ts): unified host entrypoint (`bundsh-git`). Always provides `bundshGitAuth` and `bundshForgeHosts`, registers `/api/bundsh-git/*` routes, and dynamically mounts/disposes `bundsh-git-worktrees` and `bundsh-git-forge` on `loader/volatile-update`.
- [src/shared.ts](src/shared.ts): shared routes, config keys, SSH block parser, host helpers, and signing helpers.
- [src/git-config.ts](src/git-config.ts), [src/profiles.ts](src/profiles.ts), [src/ssh.ts](src/ssh.ts), [src/auth.ts](src/auth.ts), [src/token.ts](src/token.ts), [src/run.ts](src/run.ts): Git settings, profiles, SSH, multi-source tokens, and safe CLI runner.
- [src/forge-run.ts](src/forge-run.ts), [src/events.ts](src/events.ts), [src/bot.ts](src/bot.ts), [src/bot-hosts.ts](src/bot-hosts.ts), [src/bot-rules.ts](src/bot-rules.ts), [src/gitea](src/gitea), [src/requests.ts](src/requests.ts), [src/tools.ts](src/tools.ts), [src/text.ts](src/text.ts), [src/view.ts](src/view.ts): Forge providers, Gitea implementation, inbox reader/bot services, and agent tools.
- [src/client](src/client): tabbed **Settings > Git** page (`GitPage.tsx`), `ProfilesSection.tsx`, `SshSection.tsx`, `TokenSection.tsx`, and composer `RequestLabel.tsx`.
- After changing `src/client`, `src/shared.ts`, or `src/view.ts`, run `bun scripts/build-git.ts` and commit `lib/client.js`.

## Origin

Written for Oh My BunDSH. MIT, see [LICENSE](LICENSE).
