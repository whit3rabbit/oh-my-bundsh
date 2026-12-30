# @bundsh/git-settings

Adds **Settings → Git**: who you are to Git, SSH keys, tokens, and the few settings of Git that most people change.

The plugin is on by default. It starts no program until you open the page, and writes nothing until you press a button. To turn it off, run `bundsh plugin disable git-settings` and restart `bundsh`. What you saved stays, because it is in Git's own files.

It needs [Git, 2.34 or newer](../../README.md#git-github-gitlab-and-gitea), and says so on the page if there is none. The token for GitHub needs `gh` too, and the one for GitLab `glab`. bundsh brings none of them.

## What you can set

| Part | What it does |
| --- | --- |
| Applies to | **All repositories**, or only one that you opened in `bundsh`. The page names the file |
| Name and email | Who your commits are from. Without them, Git can make up an address from your login and the name of your computer |
| When you pull | Merge, rebase your commits, or stop if both sides have new commits |
| Branches deleted on the server | Forget them on fetch, or keep them in the list |
| Sign commits | With one of your SSH keys |
| First branch of a new repository | Such as `main` |
| SSH keys | Create one, copy its public half, choose which host gets which, and test the sign-in |
| Token | Sign in to GitHub, GitLab or another host over HTTPS |

Before you save, the page lists every line that changes. If the file was changed elsewhere since, nothing is written.

**All repositories** changes your own Git settings, usually `~/.gitconfig`. Git in your terminal, other programs and the agent use the same file.

## SSH keys

- The page shows the public halves in `~/.ssh`. It never reads or shows a private key.
- **Create key** makes an Ed25519 key without a passphrase. Whoever can read your files can use it, the agent included. For one with a passphrase, run `ssh-keygen -t ed25519` in a terminal, and `ssh-add` before you use it here.
- **Which host gets which key** is written to the top of `~/.ssh/config`, between two lines that name bundsh. The rest of the file stays as it is, except that a line `Match all` is added after hosts that you wrote above that part, so that the lines below it still count for every host. Without hosts, that part is removed. If the part was damaged, the page says so and does not touch the file.
- **Test** signs in once as `git@` and shows what the host says. It never accepts an unknown host. For a new one, run `ssh -T git@github.com` in a terminal once, and compare the fingerprint with the one that the host publishes.

## Tokens

You paste a token once. `bundsh` hands it on and keeps no copy, and the page never gets it back.

| Kind | Who keeps it |
| --- | --- |
| GitHub | [`gh`](https://cli.github.com), in the system's keychain if there is one |
| GitLab | [`glab`](https://docs.gitlab.com/cli/), in the system's keychain if there is one |
| Other | The credential store that Git is set up with, such as `osxkeychain`. Without one, the page refuses, because Git would forget the token at once |

With **Git may use it too**, Git asks `gh` or `glab` for that host. This adds `credential.https://<host>.helper` to your Git settings, in place of what was there for that host.

- **The agent can use what you can.** It has a shell, so every sign-in on this computer works for it too. Make a token that reaches only the repositories you need, with an end date.
- **Docker has no keychain.** There, `gh` and `glab` write the token into a file without encryption, in the home folder of the container.
- **Over plain HTTP from another computer** the page takes no token. Use HTTPS, or open `bundsh` on the computer it runs on.
- `gh` needs the scopes `repo`, `read:org` and `gist`, `glab` needs `api` and `write_repository`.

## Limits

- The **Pull** button of the sidebar always stops if both sides have new commits, whatever you choose here.
- For a signed commit to show as verified, add the key to your account as a signing key.
- Other settings, GPG keys and signing out are not on the page. Use `git config`, `gh auth logout` and `glab auth logout`.
- Tested on macOS, not yet on Windows.

## What it contacts

Nothing until you press a button. **Test** connects to that host with `ssh`. **Sign in** has `gh` ask GitHub about the token. For GitLab, `bundsh` asks the host itself first (`GET /api/v4/user`), because `glab` would keep a wrong token, and then `glab` does. For other hosts nothing is contacted. Telemetry and update checks of `gh` and `glab` are off.

## For developers

- [src/run.ts](src/run.ts) starts the user's own `git`, `ssh`, `ssh-keygen`, `gh` and `glab`, found without the folders that a repository can fill, with a list of arguments and no shell. Variables that hold tokens are left out. A token travels only through standard input.
- [src/index.ts](src/index.ts) has the routes, under `/api/bundsh-git-settings/`, only for the signed-in owner. It writes only the settings in `KEYS`, because others name programs that Git starts. The model gets no tool.
- Everything takes the home folder as an argument. Keep that: tests must never reach the real one.
- The browser cannot load TypeScript, so its build is committed in `lib`. After a change in `src/client` or `src/shared.ts`, run `bun scripts/build-git-settings.ts`.

## Origin

Written for bundsh.
