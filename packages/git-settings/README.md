# @bundsh/git-settings

Adds **Settings → Git**: who you are to Git, directory-scoped identity profiles (`includeIf`), SSH keys (including `.pub`-only and `ssh-agent` keys), host aliases, multi-source tokens (CLI, saved PATs, opt-in env vars), and the few settings of Git that most people change.

The plugin is on by default. It starts no program until you open the page, and writes nothing until you press a button. To turn it off, run `bundsh plugin disable git-settings` and restart `bundsh`. What you saved stays, because it is in Git's own files.

It needs [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and says so on the page if there is none. CLI sign-in uses `gh` (GitHub), `glab` (GitLab), and `gt` (Gitea), or you can save a PAT in bundsh's credential store or opt into trusted environment tokens (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITLAB_TOKEN`, `GLAB_TOKEN`, `GITEA_TOKEN`) without installing a CLI. bundsh brings none of them.

## What you can set

| Part | What it does |
| --- | --- |
| Applies to | **All repositories**, or only one that you opened in `bundsh`. Non-Git workspaces are filtered out. The page names the file |
| Identity profiles | Directory-scoped `[includeIf "gitdir:..."]` profiles under `~/.bundsh/git-profiles/`, each with its own name, email, and optional SSH signing key |
| Name and email | Who your commits are from. Without them, Git can make up an address from your login and the name of your computer |
| When you pull | Merge, rebase your commits, or stop if both sides have new commits |
| Branches deleted on the server | Forget them on fetch, or keep them in the list |
| Sign commits | With one of your SSH keys (switching back to **No** or **Not set here** removes `gpg.format` and `user.signingkey`) |
| First branch of a new repository | Such as `main` |
| SSH keys | Create one, edit its comment, copy its public half, inspect `.pub`-only and `ssh-agent` keys, configure host aliases (`HostName`, `User`, `Port`) and identity keys, view external `~/.ssh/config` hosts read-only, and test the sign-in |
| Token | Sign in to GitHub, GitLab, Gitea, or another host via CLI (`gh`, `glab`, `gt`), save a PAT in bundsh's credential store, opt into trusted environment tokens, check auth status on demand, and sign out or forget tokens |

Before you save, the page lists every line that changes. If the file was changed elsewhere since, nothing is written.

**All repositories** changes your own Git settings, usually `~/.gitconfig`. Git in your terminal, other programs and the agent use the same file.

## SSH keys

- The page shows the public halves in `~/.ssh` (including `.pub`-only keys) and keys loaded in `ssh-agent`. It never reads or shows a private key.
- **Create key** makes an Ed25519 key without a passphrase and lets you set its comment. Whoever can read your files can use it, the agent included. For one with a passphrase, run `ssh-keygen -t ed25519` in a terminal, and `ssh-add` before you use it here.
- **Host aliases and keys** are written to the top of `~/.ssh/config`, between two lines that name bundsh, supporting `HostName`, `User`, `Port`, and `IdentityFile`. The rest of the file stays as it is (and existing host entries are shown read-only), except that a line `Match all` is added after hosts that you wrote above that part, so that the lines below it still count for every host. Without managed hosts, that part is removed. If the part was damaged, the page says so and does not touch the file.
- **Test** signs in once (using the alias's configured `User` and `Port`, defaulting to `git@`) and shows what the host says. It never accepts an unknown host. For a new one, run `ssh -T git@github.com` in a terminal once, and compare the fingerprint with the one that the host publishes.

## Tokens

You can manage tokens per host in three ways. Pasted tokens are never returned to the page after saving.

| Source | Who keeps it |
| --- | --- |
| CLI (`gh`, `glab`, `gt`) | The official CLI (`gh` for GitHub, `glab` for GitLab, `gt` for Gitea), in the system's keychain if there is one |
| Saved PAT in bundsh | bundsh's credential store (`~/.bundsh/.credentials.yaml`, under `BUNDSH_GIT_PAT_*`), with non-secret metadata in `~/.bundsh/git-auth.json`. Used directly over HTTPS by Gitea and [Inbox](../inbox) reading without requiring a CLI |
| Trusted environment token | Stays in your shell environment (`GH_TOKEN`, `GITHUB_TOKEN`, `GH_ENTERPRISE_TOKEN`, `GITLAB_TOKEN`, `GLAB_TOKEN`, `GITEA_TOKEN`). Opt-in per host: never read or used until you enable it on the page. You can also import an env token directly into `gh`, `glab`, or `gt` on the server side without exposing it to the browser |
| Other Git hosts | The credential store that Git is set up with, such as `osxkeychain`. Without one, the page refuses, because Git would forget the token at once |

With **Git may use it too**, Git asks `gh` or `glab` for that host. The page previews the exact `credential.https://<host>.helper` entry that will replace what was there for that host.

Each host row shows locally discovered CLI hosts and configured sources with zero network at page load, an on-demand **Check status** button, and **Sign out** / **Forget PAT** controls.

- **The agent can use what you can.** It has a shell, so every sign-in on this computer works for it too. Make a token that reaches only the repositories you need, with an end date.
- **Docker has no keychain.** There, `gh`, `glab` and `gt` write the token into a file without encryption, in the home folder of the container.
- **Over plain HTTP from another computer** the page takes no token. Use HTTPS, or open `bundsh` on the computer it runs on.
- `gh` needs the scopes `repo`, `read:org` and `gist`, `glab` needs `api` and `write_repository`, and `gt` needs repository/issue/user scopes matching what you use.

## Limits

- The **Pull** button of the sidebar always stops if both sides have new commits, whatever you choose here.
- For a signed commit to show as verified, add the key to your account as a signing key.
- Other settings and GPG keys are not on the page. Use `git config` for those.
- Tested on macOS, not yet on Windows.

## What it contacts

Nothing when the page loads, and nothing until you press a button. **Test** connects to that host with `ssh` (respecting the alias's `User` and `Port`). **Sign in** and **Check status** contact the host only on demand: GitHub (`GET /user` or `gh`), GitLab (`GET /api/v4/user` before saving with `glab`, because `glab` would keep a wrong token), and Gitea (`GET /api/v1/user` or `gt`). For other plain Git hosts nothing is contacted. Telemetry and update checks of `gh`, `glab`, and `gt` are off.

## For developers

- [src/run.ts](src/run.ts) starts the user's own `git`, `ssh`, `ssh-keygen`, `ssh-add`, `gh`, `glab`, and `gt`, found without the folders that a repository can fill, with a list of arguments and no shell. Variables that hold tokens are left out. A token travels only through standard input.
- [src/profiles.ts](src/profiles.ts) manages directory-scoped `[includeIf "gitdir:..."]` profiles under `~/.bundsh/git-profiles/`. [src/ssh.ts](src/ssh.ts) manages SSH keys, `.pub`-only/`ssh-agent` discovery, host aliases, and read-only external `~/.ssh/config` hosts.
- [src/auth.ts](src/auth.ts) implements `GitAuthManager` and the `bundshGitAuth` service: saved PATs in `ctx.credentials`, opt-in env-token metadata in `~/.bundsh/git-auth.json`, local zero-network CLI host discovery, and on-demand auth status checks. [src/token.ts](src/token.ts) handles CLI login/sign-out (`gh`, `glab`, `gt`), server-side env-token import, and Git credential helpers.
- [src/index.ts](src/index.ts) has the routes, under `/api/bundsh-git-settings/`, only for the signed-in owner. It writes only the settings in `KEYS`, because others name programs that Git starts. It optionally consumes `bundshForgeHosts` from `forge`. The model gets no tool.
- Everything takes the home folder as an argument. Keep that: tests must never reach the real one.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-git-settings.ts`.

## Origin

Written for bundsh.
