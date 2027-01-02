# bundsh in Docker

English | [中文](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/docker/README.zh.md)

The Web UI of [Oh My BunDSH](https://github.com/whit3rabbit/oh-my-bundsh#readme), a private-by-default coding agent, with every plugin. For `linux/amd64` and `linux/arm64`, at [`followthewhit3rabbit/bundsh`](https://hub.docker.com/r/followthewhit3rabbit/bundsh).

| Tag | What is in it | Download |
| --- | --- | --- |
| `latest` | bundsh, bash, git, curl, an SSH client, ripgrep, Git LFS, `gh`, `glab`, `gt`, `bun` and `bunx` | About 260 MB |
| `latest-browser` | The same, and Chromium for the [agent's browser](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.md) | About 400 MB |
| `latest-dev` | The same as `latest`, and Node.js 26 with `npm` and `npx`, Python 3 with `venv` and `debugpy`, a C and C++ compiler and `make` | About 430 MB |

Each version of bundsh has its own tags too, such as `0.0.10` and `0.0.10-browser`. `-dev` starts with the version after 0.0.10.

## Run it

In the folder of your project:

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

It prints an address, `http://localhost:3080/?token=...`. Open it, and add a provider in **Settings > Providers**. **Whoever has the address can run commands in the container**, so keep it to yourself. The token changes with each start, and a browser that used one stays signed in.

Ctrl+C stops it. Your data stays, and the same command starts it again. To keep it running **in the background**, replace `-it --rm` with `-d --restart unless-stopped`. Docker then prints only an ID, and `docker logs bundsh` shows the address.

### On a Mac

With Docker Desktop, add two options to the image without a browser. Without them, the agent's shell commands get "Permission denied" for everything in `/workspace`:

```sh
docker run -it --rm --name bundsh --security-opt seccomp=unconfined --security-opt systempaths=unconfined \
  -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

Landlock, the default sandbox, does not work on the folders that Docker Desktop shares from a Mac. The options let the agent's commands use the other one, `bwrap`. In exchange, Docker itself holds the container back less: it no longer filters system calls or hides parts of `/proc`. Without the options, only a project in a Docker volume works.

**Do not add them to `latest-browser` unless you open only trusted pages.** Chromium has no sandbox of its own there, and without the filter a web page that breaks out of it can do more. Keep the project in a Docker volume instead: replace `"$PWD:/workspace"` with `bundsh-project:/workspace`, and clone the project in the container.

### In Herdr

[Herdr](https://herdr.dev) works through the terminal, so the container needs no extra port and no Herdr of its own. Run it in one of Herdr's terminals, with two more options, and on a Mac also with [those above](#on-a-mac):

```sh
docker run -it --rm --name bundsh -e HERDR_ENV -e HC_TERMINAL_ID \
  -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

Messages that you or other agents type there [go to a session](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/packages/herdr/README.md#messages). Herdr's desktop app also shows whether bundsh is idle, working or blocked. The terminal program `herdr` does not, because it takes that only over its socket, which [must stay outside](#safety).

This needs `-it`, so it does not work in the background. For Docker on another computer, open the terminal there with `herdr --remote`, which uses SSH (not tested).

### In Kubernetes, or without any sandbox

The image needs no special permissions: it runs as user 1000, without capabilities, and under the default seccomp profile. On nodes with Linux 5.13 or newer and Landlock turned on, the agent's commands are sandboxed.

- **Volumes:** mount one at `/home/dsh` and one at `/workspace`, and set `fsGroup: 1000` so that the user can write to them.
- **`kubectl port-forward`** reaches only `localhost` in the pod. Set `args: ["--host", "127.0.0.1"]` for it. Leave that out if you use a Service, and set `DSH_PUBLIC_URL` and `DSH_TRUSTED_HOSTS` instead.

If neither Landlock nor `bwrap` can run, bundsh still starts, but refuses the agent's shell commands, and its language servers do not start, with or without the next setting. If you cannot change the container's permissions, set `DSH_PERMISSION_MODE=danger-full-access`. This also works on a Mac, instead of the two options. **The agent then runs commands without a sandbox and without asking**, and can change everything that the container's user can, its settings and API keys included. Mount only what it may damage.

### Good to know

- **Your data** is in the volume `bundsh-home`: sessions, settings and API keys. It stays when you replace the container.
- **Your project** is in `/workspace`. The container runs as user 1000, so on Linux that user must be allowed to write to the folder.
- **A model server on your computer**, such as Ollama, is not at `localhost` in there. Use `host.docker.internal`, and on Linux add `--add-host host.docker.internal:host-gateway`. The server must accept connections from the container, not only from `localhost`.

Other commands go to `bundsh`, or run a program of the image:

```sh
docker exec bundsh bundsh plugin enable inbox
```

A change to the plugins needs a restart.

**Update:** `docker pull followthewhit3rabbit/bundsh`, then stop it and start it again. One in the background must be removed first, with `docker rm -f bundsh`.

### GitHub, GitLab and Gitea

`gh`, `glab` and `gt` are in the image. Sign in to the one you need while bundsh runs, then enable **GitHub, GitLab & Gitea** under **Settings > Git** in the [Git](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/packages/git/README.md) plugin:

```sh
docker exec -it bundsh gh auth login
docker exec -it bundsh glab auth login
docker exec -it bundsh gt auth login
```

Reload the browser page after turning it on. For Git itself to use the sign-in over HTTPS, also run `docker exec bundsh gh auth setup-git`.

- **The sign-in is a file in the volume `bundsh-home`**, not encrypted, because a container has no keychain. The agent can read it. A token that can reach only the repositories you need limits what it can do.
- **A token in `GH_TOKEN`, `GITLAB_TOKEN` or `GITEA_TOKEN` is not used until you allow it**, and `gh`, `glab` and `gt` never see the variable. Under **Settings > Git > Accounts & tokens**, **Import for** signs in with it. For Gitea and for reading in the Inbox, **Allow env token** is enough. `GITEA_TOKEN` also needs `GITEA_CLI_HOST`, the name of your server.

## Settings

| Variable | Default | Meaning |
| --- | --- | --- |
| `DSH_PUBLIC_URL` | `http://localhost:3080/` | The address that the log shows. Set it when you publish another port |
| `DSH_TRUSTED_HOSTS` | None | Host names that browsers may use, separated by spaces |
| `DSH_PERMISSION_MODE` | `workspace-write` | `read-only`, `workspace-write` or `danger-full-access` |

What starts with `-` after the name of the image goes to the Web UI. To reach it from another computer, use HTTPS: put a proxy in front, or give it a certificate:

```sh
docker run -d --name bundsh -p 3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" -v /path/to/certs:/certs:ro \
  -e DSH_PUBLIC_URL=https://bundsh.example:3080/ -e DSH_TRUSTED_HOSTS=bundsh.example \
  followthewhit3rabbit/bundsh --tls-cert /certs/chain.pem --tls-key /certs/key.pem
```

[Using bundsh from another device](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/docs/REMOTE.md) explains the ways to sign in, and why a link on another website ends on a page that says `forbidden`.

## Add your own tools

`latest` and `latest-browser` have no Node.js, Python or compiler, so the agent cannot run the tests of most projects there. `latest-dev` has them, and also gives the agent the `debug` tool for Python. For anything else, add what your project needs:

```dockerfile
FROM followthewhit3rabbit/bundsh:latest-dev
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends golang \
  && rm -rf /var/lib/apt/lists/*
USER dsh
```

**`npm install` fails in the agent's sandbox** with `EACCES` for `/home/dsh/.npm`, because the agent may not write to your home folder. It can ask you to run the command without the sandbox, or use another cache: `npm install --cache /tmp/npm`. You can write that into the `AGENTS.md` of your project.

`latest-browser` has no font for Chinese, Japanese or Korean, so that text is missing from what the agent sees of a page. Add one, about 170 MB on disk:

```dockerfile
FROM followthewhit3rabbit/bundsh:latest-browser
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-noto-cjk \
  && rm -rf /var/lib/apt/lists/*
USER dsh
```

## Safety

- **The sandbox works with Docker's default settings**, except [on a Mac](#on-a-mac). Commands of the agent can write only to the project and temporary folders. That uses Landlock, which needs Linux 5.13 or newer. It limits neither reading nor the network. Without it, the agent's commands are refused. [dsh-bun](https://github.com/whit3rabbit/dsh-bun/blob/privacy/docker/README.md#sandbox) describes a stricter sandbox, which needs a less strict container.
- **Chromium runs without its own sandbox**, because Docker's default settings block it. A page that breaks out of Chromium could read what the container's user can, your API keys included. Use the plain tag if you do not need a browser.
- **Do not mount Docker's socket, Herdr's socket or your home folder.** The agent could then reach what the container keeps from it. Through Herdr's socket, for example, it could type commands into your other terminals.

## Limits

- `bundsh desktop`, Computer Use and Office previews do not work here.
- **A new Git worktree needs Node.js**, which only `latest-dev` has. Without it, **New worktree**, the agent's worktree tools and **Run…** in the Inbox fail, and a code task works in your files instead. Use that image, or [add `nodejs`](#add-your-own-tools).
- **No project** opens `/workspace`, not an empty folder.
- Programs outside the container cannot use a Kanban board over MCP, nor the proxy of SSL inspection. The subscription sign-ins of Openference and InfCode do not work, because the provider sends your browser to `127.0.0.1`, which is not the container.
- Only Debian's packages at the time of the build are in the image, and one version of Git LFS, `gh`, `glab` and `gt`. An update of bundsh brings newer ones.

## Build it

From what npm serves. `ENGINE` is the tag in the `upstream.json` of that version, without the `v`:

```sh
docker build --build-arg VERSION=0.0.10 --build-arg ENGINE=0.4.1-alpha.2-bun1.5.0-r3-privacy -t bundsh:test docker
```

From a clone, on ARM. On x64, use `linux-x64`. For the browser, add `--build-arg VARIANT=-browser`, and `browser` instead of `slim`. For the developer tools, add `--target dev`, and `dev` instead of `slim`:

```sh
bun scripts/pack-npm.ts linux-arm64
docker build --build-context packages=dist/npm --build-arg ENGINE="$(jq -r '.tag | ltrimstr("v")' packages/launcher/upstream.json)" -t bundsh:test docker
node docker/test/smoke.mjs bundsh:test slim
```

The test fails on an emulated processor, because Landlock is missing there.
