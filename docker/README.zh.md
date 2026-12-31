# 在 Docker 中运行 bundsh

[English](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/docker/README.md) | 中文

[Oh My BunDSH](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/README.zh.md) 的 Web UI，包含全部插件。Oh My BunDSH 是一个默认保护隐私的 coding agent（编程智能体）。镜像支持 `linux/amd64` 和 `linux/arm64`，地址为 [`followthewhit3rabbit/bundsh`](https://hub.docker.com/r/followthewhit3rabbit/bundsh)。

| 标签 | 内容 | 下载大小 |
| --- | --- | --- |
| `latest` | bundsh、bash、git、curl、SSH 客户端、ripgrep、Git LFS、`gh`、`glab`、`gt`、`bun` 和 `bunx` | 约 240 MB |
| `latest-browser` | 与上面相同，另有供 [agent 的浏览器](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.zh.md)使用的 Chromium | 约 380 MB |

bundsh 的每个版本也有自己的标签，例如 `0.0.8` 和 `0.0.8-browser`。

## 运行

在你的项目文件夹中运行：

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

它会显示一个地址，形如 `http://localhost:3080/?token=...`。打开它，然后在**设置 > Providers** 中添加提供商。**任何拿到该地址的人都可以在容器中运行命令**，请不要告诉他人。令牌在每次启动时都会改变，用过令牌的浏览器会保持登录。

按 Ctrl+C 停止。你的数据会保留，再次运行同一条命令即可重新启动。如果要让它**在后台运行**，请把 `-it --rm` 换成 `-d --restart unless-stopped`。此时 Docker 只显示一个 ID，用 `docker logs bundsh` 查看地址。

<a id="on-a-mac"></a>

### 在 Mac 上

使用 Docker Desktop 时，请为不含浏览器的镜像加上两个选项。否则 agent 的 shell 命令访问 `/workspace` 中的任何内容都会得到 “Permission denied”：

```sh
docker run -it --rm --name bundsh --security-opt seccomp=unconfined --security-opt systempaths=unconfined \
  -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

默认沙箱 Landlock 无法用于 Docker Desktop 从 Mac 共享的文件夹。这两个选项让 agent 的命令改用另一种沙箱 `bwrap`。代价是 Docker 自身对容器的限制变少：它不再过滤系统调用，也不再隐藏 `/proc` 的部分内容。不加这两个选项时，只有放在 Docker 卷中的项目可用。

**除非只打开可信的网页，否则不要为 `latest-browser` 加上它们。** 该镜像中的 Chromium 没有自己的沙箱，缺少系统调用过滤后，突破 Chromium 的网页可以做更多事。请改为把项目放在 Docker 卷中：把 `"$PWD:/workspace"` 换成 `bundsh-project:/workspace`，并在容器中克隆项目。

### 在 Herdr 中

[Herdr](https://herdr.dev) 通过终端工作，因此容器不需要额外的端口，也不需要自带 Herdr。请在 Herdr 的一个终端中运行它，并加上两个选项；在 Mac 上还要加上[上面的选项](#on-a-mac)：

```sh
docker run -it --rm --name bundsh -e HERDR_ENV -e HC_TERMINAL_ID \
  -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

你或其他 agent 在那里输入的消息会[发送到一个会话](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/packages/herdr/README.md#messages)。Herdr 的桌面应用还会显示 bundsh 是空闲、正在工作还是被阻塞。终端程序 `herdr` 不会显示，因为它只通过自己的套接字接收状态，而该套接字[必须留在容器之外](#safety)。

这需要 `-it`，因此不能在后台使用。如果 Docker 在另一台电脑上，请用 `herdr --remote` 在那台电脑上打开终端，它使用 SSH（未经测试）。

### 在 Kubernetes 中，或完全没有沙箱时

镜像不需要特殊权限：它以用户 1000 运行，不需要 capability，并使用默认的 seccomp 配置。在 Linux 5.13 或更高版本且已启用 Landlock 的节点上，agent 的命令在沙箱中运行。

- **卷**：在 `/home/dsh` 和 `/workspace` 各挂载一个卷，并设置 `fsGroup: 1000`，使该用户可以写入。
- **`kubectl port-forward`** 只能访问 pod 中的 `localhost`。请为它设置 `args: ["--host", "127.0.0.1"]`。如果使用 Service，请不要设置它，改为设置 `DSH_PUBLIC_URL` 和 `DSH_TRUSTED_HOSTS`。

如果 Landlock 和 `bwrap` 都无法运行，bundsh 仍会启动，但会拒绝 agent 的 shell 命令；它的语言服务器也不会启动，无论是否使用下面的设置。如果你无法更改容器的权限，请设置 `DSH_PERMISSION_MODE=danger-full-access`。在 Mac 上也可以用它代替那两个选项。**此后 agent 会在没有沙箱的情况下运行命令，并且不再询问**，它可以更改容器用户能更改的一切，包括它自己的设置和 API 密钥。请只挂载允许它损坏的内容。

### 使用须知

- **你的数据**在 `bundsh-home` 卷中：会话、设置和 API 密钥。更换容器后仍会保留。
- **你的项目**在 `/workspace` 中。容器以用户 1000 运行，因此在 Linux 上，该用户必须有权写入这个文件夹。
- **你电脑上的模型服务器**（例如 Ollama）在容器中不能通过 `localhost` 访问。请使用 `host.docker.internal`，在 Linux 上还要加上 `--add-host host.docker.internal:host-gateway`。该服务器必须接受来自容器的连接，不能只接受来自 `localhost` 的连接。

其他命令会交给 `bundsh`，或者运行镜像中的程序：

```sh
docker exec bundsh bundsh plugin enable inbox
```

更改插件后需要重启。

**更新**：运行 `docker pull followthewhit3rabbit/bundsh`，然后停止并重新启动。如果容器在后台运行，必须先用 `docker rm -f bundsh` 移除它。

### GitHub、GitLab 和 Gitea

镜像中包含 `gh`、`glab` 和 `gt`。在 bundsh 运行时登录你需要的那一个，然后在 [Git](https://github.com/whit3rabbit/oh-my-bundsh/blob/main/packages/git/README.md) 插件的**设置 > Git** 中启用 **GitHub, GitLab & Gitea**：

```sh
docker exec -it bundsh gh auth login
docker exec -it bundsh glab auth login
docker exec -it bundsh gt auth login
```

开启后请刷新浏览器页面。如果要让 Git 本身也通过 HTTPS 使用该登录信息，还要运行 `docker exec bundsh gh auth setup-git`。

- **登录信息是卷 `bundsh-home` 中的一个文件**，没有加密，因为容器中没有钥匙串。agent 可以读取它。请使用只能访问所需仓库的令牌，以限制 agent 能做的事。
- **`GH_TOKEN`、`GITLAB_TOKEN` 或 `GITEA_TOKEN` 中的令牌在你允许之前不会被使用**，`gh`、`glab` 和 `gt` 也始终看不到这些变量。在**设置 > Git > Accounts & tokens** 中，**Import for** 会用它登录。对于 Gitea 以及 Inbox 中的读取，点击 **Allow env token** 就够了。`GITEA_TOKEN` 还需要 `GITEA_CLI_HOST`，即你的服务器名称。

## 设置

| 变量 | 默认值 | 含义 |
| --- | --- | --- |
| `DSH_PUBLIC_URL` | `http://localhost:3080/` | 日志中显示的地址。发布到其他端口时请设置它 |
| `DSH_TRUSTED_HOSTS` | 无 | 浏览器可以使用的主机名，用空格分隔 |
| `DSH_PERMISSION_MODE` | `workspace-write` | `read-only`、`workspace-write` 或 `danger-full-access` |

镜像名称之后以 `-` 开头的参数会传给 Web UI。如果要从其他电脑访问，请使用 HTTPS：在前面放一个代理，或者为它提供证书：

```sh
docker run -d --name bundsh -p 3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" -v /path/to/certs:/certs:ro \
  -e DSH_PUBLIC_URL=https://bundsh.example:3080/ -e DSH_TRUSTED_HOSTS=bundsh.example \
  followthewhit3rabbit/bundsh --tls-cert /certs/chain.pem --tls-key /certs/key.pem
```

<a id="add-your-own-tools"></a>

## 添加自己的工具

镜像中没有 Node.js、Python 或编译器，因此 agent 无法运行大多数项目的测试。请用自己的 Dockerfile 添加项目需要的工具：

```dockerfile
FROM followthewhit3rabbit/bundsh
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends nodejs npm python3 python3-debugpy python3-venv \
  && rm -rf /var/lib/apt/lists/*
USER dsh
```

装有 `python3-debugpy` 时，agent 还会得到 `debug` 工具。

`latest-browser` 中没有中文、日文或韩文字体，因此 agent 看到的网页画面中会缺少这些文字。请添加一种字体，占用磁盘约 170 MB：

```dockerfile
FROM followthewhit3rabbit/bundsh:latest-browser
USER root
RUN apt-get update \
  && apt-get install -y --no-install-recommends fonts-noto-cjk \
  && rm -rf /var/lib/apt/lists/*
USER dsh
```

<a id="safety"></a>

## 安全

- **沙箱可以在 Docker 的默认设置下工作**，但[在 Mac 上](#on-a-mac)除外。agent 的命令只能写入项目和临时文件夹。这依靠 Landlock 实现，需要 Linux 5.13 或更高版本。它不限制读取，也不限制网络。没有它时，agent 的命令会被拒绝。[dsh-bun](https://github.com/whit3rabbit/dsh-bun/blob/privacy/docker/README.md#sandbox) 介绍了一种更严格的沙箱，它需要限制较少的容器。
- **Chromium 在没有自身沙箱的情况下运行**，因为 Docker 的默认设置会阻止该沙箱。突破 Chromium 的网页可以读取容器用户能读取的内容，包括你的 API 密钥。如果不需要浏览器，请使用不含浏览器的标签。
- **不要挂载 Docker 的套接字、Herdr 的套接字或你的主目录。** 否则 agent 就能接触到容器原本隔开的内容。例如，它可以通过 Herdr 的套接字在你的其他终端中输入命令。

## 限制

- `bundsh desktop`、自动电脑操作和 Office 预览在这里不可用。
- **新建 Git worktree 需要 Node.js**，而镜像中没有它。缺少它时，**New worktree**、agent 的 worktree 工具和 Inbox 中的 **Run…** 会失败，代码任务则改为直接处理你的文件。要使用它们，请[添加 `nodejs`](#add-your-own-tools)。
- **No project** 会打开 `/workspace`，而不是空文件夹。
- 容器外的程序无法通过 MCP 使用 Kanban 看板，也无法使用 SSL inspection 的代理。Openference 和 InfCode 的订阅登录不可用，因为提供商会把你的浏览器转到 `127.0.0.1`，而那不是容器。
- 镜像中的 Debian 软件包停留在构建时的版本，Git LFS、`gh`、`glab` 和 `gt` 也各只有一个版本。更新 bundsh 会带来更新的版本。

## 构建镜像

使用 npm 上的版本构建。`ENGINE` 是该版本 `upstream.json` 中的标签，去掉开头的 `v`：

```sh
docker build --build-arg VERSION=0.0.8 --build-arg ENGINE=0.4.1-alpha.1-bun1.5.0-r3-privacy -t bundsh:test docker
```

在 ARM 上用克隆的仓库构建。在 x64 上请使用 `linux-x64`。如需浏览器，请加上 `--build-arg VARIANT=-browser`，并把 `slim` 换成 `browser`：

```sh
bun scripts/pack-npm.ts linux-arm64
docker build --build-context packages=dist/npm --build-arg ENGINE="$(jq -r '.tag | ltrimstr("v")' packages/launcher/upstream.json)" -t bundsh:test docker
node docker/test/smoke.mjs bundsh:test slim
```

该测试在模拟的处理器上会失败，因为那里没有 Landlock。
