# @bundsh/git-settings

Adds **Settings > Git**: who you are to Git, everywhere or in one folder, your SSH keys and hosts, your tokens, and the few settings of Git that most people change.

The plugin is on by default. It starts no program until you open the page, and writes nothing until you press a button. To turn it off, run `bundsh plugin disable git-settings` and restart `bundsh`. What you saved stays, because it is in Git's own files.

It needs [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and says so on the page if there is none. To sign in, it uses `gh` for GitHub, `glab` for GitLab and `gt` for Gitea. bundsh brings none of them. Without one, bundsh can keep a token itself.

## What you can set

| Part | What it does |
| --- | --- |
| Applies to | **All repositories**, or only one that you opened in `bundsh`. Folders without Git are not in the list. The page names the file |
| Profiles | Another name, email and signing key for all repositories in a folder, such as `~/work`. [How they work](#profiles) |
| Name and email | Who your commits are from. Without them, Git can make up an address from your login and the name of your computer |
| When you pull | Merge, rebase your commits, or stop if both sides have new commits |
| Branches deleted on the server | Forget them on fetch, or keep them in the list |
| Sign commits | With one of your SSH keys |
| First branch of a new repository | Such as `main` |
| SSH keys | Create one, copy its public half, choose which host gets which key, give a host a short name, and test the sign-in. Your own hosts in `~/.ssh/config` are shown too, but not changed |
| Token | Sign in to GitHub, GitLab, Gitea or another host, see whether you are signed in, and sign out. [Who keeps the token](#tokens) |

Before you save, the page lists every line that changes. If the file was changed elsewhere since, nothing is written.

**All repositories** changes your own Git settings, usually `~/.gitconfig`. Git in your terminal, other programs and the agent use the same file.

## Profiles

A profile is a file in `~/.bundsh/git-profiles/`, and a rule in your own Git settings, `[includeIf "gitdir:~/work/"]`, that uses it in that folder. Git in your terminal follows it too.

- The rule stays at the end of the file, so the profile wins over your name for all repositories. If you add a name to that file by hand below it, that one wins.
- A repository with a name of its own keeps it.
- Rules that you wrote yourself stay, also for the same folder.

## SSH keys

- The page shows the public halves in `~/.ssh`, also those without a private one there, such as of a hardware key, and the keys in `ssh-agent`. It never reads or shows a private key.
- **Create key** makes an Ed25519 key without a passphrase. Whoever can read your files can use it, the agent included. For one with a passphrase, run `ssh-keygen -t ed25519` in a terminal, and `ssh-add` before you use it here.
- **Which host gets which key** is written to the top of `~/.ssh/config`, between two lines that name bundsh. Under **Options**, a name such as `github-work` can stand for `github.com` with another key, user or port. The rest of the file stays as it is, except that a line `Match all` is added after hosts that you wrote above that part, so that the lines below it still count for every host. Without hosts, that part is removed. If the part was damaged, the page says so and does not touch the file.
- **Test** signs in once, as `git` unless you chose another user, and shows what the host says. It never accepts an unknown host. For a new one, run `ssh -T git@github.com` in a terminal once, and compare the fingerprint with the one that the host publishes.

## Tokens

You choose who keeps a token. The page never gets it back.

| Kept by | Where |
| --- | --- |
| `gh`, `glab` or `gt` | The keychain of the system, if there is one |
| bundsh | `~/.bundsh/.credentials.yaml`, as plain text that only you can read. The [inbox](../inbox) reads with it, and [GitHub & GitLab](../forge) uses it for Gitea. Its pages for GitHub and GitLab still need `gh` and `glab` |
| Your environment | Where you set it. bundsh uses it, for the same as a saved one, only after you press **Allow env token** |
| Git, for other hosts | The credential store that Git is set up with, such as `osxkeychain`. Without one, the page refuses, because Git would forget the token at once |

A token in the environment goes only to the host it belongs to, by the rules of `gh`, `glab` and `gt`:

| Variable | Host |
| --- | --- |
| `GH_TOKEN`, `GITHUB_TOKEN` | github.com, or `GH_HOST` if that ends in `.ghe.com` |
| `GH_ENTERPRISE_TOKEN` | `GH_HOST` |
| `GITLAB_TOKEN`, `GLAB_TOKEN` | `GITLAB_HOST`, `GITLAB_URI` or `GL_HOST`, else gitlab.com |
| `GITEA_TOKEN` | `GITEA_CLI_HOST` or `GITEA_INSTANCE_URL` |

If nothing names the host, the token is not used, and the page says which variable to set. **Import** hands the token to the program of that host, or has bundsh keep it if that program is missing. It does not change Git's settings.

With **Git may use it too**, Git asks `gh`, `glab` or `gt` for that host. The page shows the line first. It replaces what was there for that host.

**Sign out** ends the sign-in of the program, forgets a token that bundsh keeps for that host, and takes the program out of Git's settings. A helper that you chose yourself stays.

- **The agent can use what you can.** It has a shell, so every sign-in on this computer works for it too. Make a token that reaches only the repositories you need, with an end date.
- **Docker has no keychain.** There, `gh`, `glab` and `gt` write the token into a file without encryption, in the home folder of the container.
- **Over plain HTTP from another computer** the page takes no token. Use HTTPS, or open `bundsh` on the computer it runs on.
- `gh` needs the scopes `repo`, `read:org` and `gist`, `glab` needs `api` and `write_repository`, and `gt` needs those for repositories, issues and your user.

## Limits

- The **Pull** button of the sidebar always stops if both sides have new commits, whatever you choose here.
- For a signed commit to show as verified, add the key to your account as a signing key.
- Other settings and GPG keys are not on the page. Use `git config` for those.
- Tested on macOS, not yet on Windows. Signing in and out of `gt` was tested with a stand-in, not with a real server.

## What it contacts

Nothing until you press a button. **Test** connects to that host with `ssh`. **Sign in**, **Import** and **Check status** ask the host who the token belongs to, through the program or directly. For other Git hosts, nothing is contacted. Telemetry and update checks of `gh`, `glab` and `gt` are off.

## For developers

- [src/run.ts](src/run.ts) starts the user's own `git`, `ssh`, `ssh-keygen`, `ssh-add`, `gh`, `glab`, and `gt`, found without the folders that a repository can fill, with a list of arguments and no shell. Variables that hold tokens are left out. A token travels only through standard input.
- [src/profiles.ts](src/profiles.ts) writes the profiles, and touches only its own `includeIf` lines. [src/ssh.ts](src/ssh.ts) has the keys and hosts.
- [src/auth.ts](src/auth.ts) finds the token for a host, and offers it to [forge](../forge) as the service `bundshGitAuth`. `envHostOf()` is what keeps a token in the environment from another host. It finds the hosts of `gh`, `glab` and `gt` in their files, and reads no token there. [src/token.ts](src/token.ts) signs in and out.
- [src/index.ts](src/index.ts) has the routes, under `/api/bundsh-git-settings/`, only for the signed-in owner. It writes only the settings in `KEYS`, because others name programs that Git starts. It gets the hosts of `forge` through the optional service `bundshForgeHosts`. The model gets no tool.
- Everything takes the home folder as an argument. Keep that: tests must never reach the real one.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-git-settings.ts`.

## Origin

Written for bundsh.
