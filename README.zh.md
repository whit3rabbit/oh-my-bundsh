<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH 标志：一头微笑的鲸鱼拿着刀叉，身前是一个包子" width="300">
</p>

# Oh My BunDSH

[English](README.md) | 中文

Oh My BunDSH 是一个 coding agent（编程智能体），可以在浏览器或桌面窗口中使用。它运行 [dsh-bun 的隐私版](https://github.com/whit3rabbit/dsh-bun/tree/privacy)，并带有用于代码导航、代码审查和后台任务的插件。模型提供商由你选择，不需要 DeepSeek 账号。

> **早期版本。** 后续会有变动，见[已知限制](#known-limits)。agent 可以运行命令和读取你的文件，请先阅读[安全说明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.zh.md)。

64 秒看完各个插件，有配乐：

https://github.com/user-attachments/assets/940b898a-05f2-4a52-a201-3e295903ca30

![39 个自带插件，按任务分组。其中 33 个默认开启，inbox、pet、genui、auto、ssl-inspection 和 vm 默认关闭。](assets/features.svg)

界面会跟随浏览器的语言，也可以在 **设置 > 通用设置 > 语言** 中切换。有中文、英文、日文、西班牙文、法文、德文、俄文和葡萄牙文。启动器使用系统的语言，也可以用 `BUNDSH_LANG` 指定，例如 `BUNDSH_LANG=en`。少数消息仍是英文，例如命令的回复和部分错误信息。链接的文档大多也是英文。

<a id="install"></a>

## 安装

支持 macOS（Apple 芯片和 Intel）、Windows x64，以及使用 glibc 的 Linux（x64 和 ARM64）。不支持 ARM 版 Windows 和 Alpine。

### 在 macOS、Linux 和 Windows 上使用 npm

需要 [Node.js](https://nodejs.org) 18 或更高版本。下载量为 230 到 250 MB，安装后约占 520 MB 磁盘空间。

```sh
npm install -g bundsh
bundsh
```

打开它显示的网址。如果想用[独立窗口](docs/DESKTOP.md)代替浏览器标签页，请运行 `bundsh desktop`。在 Linux 上，该窗口需要 WebKitGTK 4.1，且不支持 ARM64；agent 的沙箱需要 Landlock 或 `bwrap`。

如果想不安装就试用，请在可信的目录中运行 `npx bundsh`，因为 `npx` 可能优先使用项目自带的可执行文件。

<a id="homebrew-on-a-mac"></a>

### 在 Mac 上使用 Homebrew

适用于 macOS 13 或更高版本，不需要 Node.js。下载量约 250 MB，安装后占 550 MB 磁盘空间。它会添加应用 **Oh My BunDSH** 和 `bundsh` 命令。

```sh
brew install --cask whit3rabbit/tap/bundsh
```

该应用没有经过注册的 Apple 开发者签名，因此 macOS 会同时阻止应用和命令。**只有在信任本项目时**，才在每次安装或升级后移除隔离标记。这会让该应用绕过 macOS 的隔离检查。

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

<a id="docker"></a>

### Docker

在 x64 或 ARM64 上使用 Web UI。请在你的项目目录中运行，agent 随后可以编辑该目录。

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

请不要泄露它显示的网址，任何拿到它的人都可以在容器中运行命令。**在 Mac 上，Docker Desktop 还需要[两个选项](docker/README.zh.md#on-a-mac)**，否则 agent 的 shell 命令无法使用你的项目。带有 Chromium 的镜像、更新、HTTPS 和限制见 [Docker 指南](docker/README.zh.md)。

### Git、GitHub、GitLab 和 Gitea

没有 Git 也能使用 bundsh，但 Git 标签页、worktree 和 `/review` 需要 2.34 或更高版本。worktree 还需要 [Node.js](https://nodejs.org)，Homebrew 应用和 Docker 镜像都不自带它。bundsh 使用你自己安装的 Git 和你的设置，不自带 Git。统一的 [Git](packages/git/README.md) 插件将 Git 身份、文件夹配置档、SSH 密钥、令牌、agent worktree 工具以及 GitHub、GitLab 和 Gitea 的拉取和合并请求集中到 **设置 > Git** 下。GitHub 和 GitLab 还需要对应平台的程序。对于 Gitea，在**设置 > Git** 中保存一个令牌就够了。Docker 镜像中已包含这三个程序。

| | macOS | Windows | Linux |
| --- | --- | --- | --- |
| Git | `xcode-select --install` | `winget install --id Git.Git -e --source winget` | 使用包管理器，例如 `sudo apt install git` |
| GitHub：`gh` | `brew install gh` | `winget install --id GitHub.cli` | [安装说明](https://github.com/cli/cli/blob/trunk/docs/install_linux.md) |
| GitLab：`glab` | `brew install glab` | `winget install --id GLab.GLab` | [安装说明](https://gitlab.com/gitlab-org/cli#installation) |
| Gitea：`gt` | `brew install gitea-cli` | `winget install --id Gitea.CLI` | [安装说明](https://gitea.com/gitea/cli#installation) |

安装后请重新启动 bundsh。如果缺少某个程序，Git 标签页和 **设置 > Git** 会给出提示。如果仓库包含大文件，还需安装 [Git LFS](https://git-lfs.com) 并运行 `git lfs install`。

<a id="first-start"></a>

### 首次启动

在**设置 > 提供商**中添加模型：Ollama 或 LM Studio 等本地服务器、OpenRouter 等网关，或者托管提供商。你可以[免费开始使用](packages/providers/README.md#start-for-free)。**设置 > 模型**是引擎自带的简化页面，显示同一份列表。

加载本地模型时，上下文至少要有 32K token。Ollama 常常默认只用 4K，对 agent 来说太小：[如何调大](packages/providers/README.md#behavior)。

会话、设置和密钥保存在 `~/.bundsh` 中。设置 `BUNDSH_HOME` 可以更改位置。项目中的 `.env` 不会被读取，因为仓库可能借它改变你的请求去向。请把密钥填入**设置 > 提供商**，或写入 `~/.bundsh/.env`。如果仍要读取项目中的文件，请在启动时设置 `DSH_PROJECT_ENV=1`。

## 功能

在**插件 > Oh My BunDSH** 下开关插件，或使用 `bundsh plugin`。[更新日志](CHANGELOG.md)说明各版本带来了什么，以及哪些内容尚未发布。

<details>
<summary><strong>每个插件的作用</strong></summary>

### 模型与上下文

| 插件 | 作用 |
| --- | --- |
| [providers](packages/providers/README.md) | 连接本地服务器、网关和托管提供商，或用订阅登录。 |
| [model-switch](packages/model-switch/README.md) | 为制定计划、编写代码、subagent 和后台任务使用不同的模型。 |
| [router](packages/router/README.md) | 让智能路由按难度选择模型，并在模型失败时换用另一个。 |
| [system-prompt](packages/system-prompt/README.md) | 查看、修改和重置系统提示词的开头。 |
| [memory](packages/memory/README.md) | 让智能体在会话之间为一个或所有项目保留笔记，并可在对话中查看和删除每一条。 |
| [thinking](packages/thinking/README.md) | 用滑块、快捷键或 `/effort` 设置推理强度。 |
| [speech](packages/speech/README.md) | 用说话代替打字，并把音频和视频文件转成文字，全部在你的电脑上完成。每种语言需下载 30 到 40 MB。[设计原因与实测结果](docs/SPEECH.md) |
| [context](packages/context/README.md) | 查看上下文窗口被什么占用、何时生成摘要，以及模型每秒输出多少 token。 |
| [compact](packages/compact/README.md) | 用 `/compact` 或 `/autocompact` 为长对话生成摘要。 |
| [schema-compat](packages/schema-compat/README.md) | 为 Kimi、Gemini、OpenAI 等调整 MCP 工具的 schema。 |

### 编码与审查

| 插件 | 作用 |
| --- | --- |
| [sidebar](packages/sidebar/README.md) | 在对话旁编辑文件、使用 Git、跟踪任务和运行终端。 |
| [ghostty](packages/ghostty/README.md) | 用 Ghostty 绘制右侧边栏的 shell 标签页，不需要安装应用。 |
| [lsp](packages/lsp/README.md) | 查找定义、引用和类型错误，以及重命名符号。 |
| [tool-ast](packages/tool-ast/README.md) | 按语法搜索和改写代码。 |
| [debug](packages/debug/README.md) | 设置断点、单步执行代码和查看变量。 |
| [code-review](packages/code-review/README.md) | 用 `/review` 让一个只读 agent 审查改动。 |
| [read-guard](packages/read-guard/README.md) | 要求 agent 在编辑文件前先读取它。 |
| [commands](packages/commands/README.md) | 用 `/init` 为项目编写 `AGENTS.md`，用 `/undo` 把文件恢复到某个轮次之前的样子，用 `/redo` 找回改动。 |

### agent 与会话

| 插件 | 作用 |
| --- | --- |
| [project-picker](packages/project-picker/README.md) | 为新会话选择项目、分支或 worktree，也可以不使用项目。 |
| [dispatch](packages/dispatch/README.md) | 委派任务、fork 对话，以及向其他会话发送消息。 |
| [kanban](packages/kanban/README.md) | 为每个工作区维护一个看板，并从卡片启动会话。 |
| [session-search](packages/session-search/README.md) | 让 agent 查找同一目录下以往的会话。 |
| [session-info](packages/session-info/README.md) | 在一条时间线上查看会话做了什么、发送了什么、花费多少，以及每个轮次或步骤的 token 用量和耗时。 |
| [network](packages/network/README.md) | 审计 BunDSH 自身发送和接收的内容。 |
| [herdr](packages/herdr/README.md) | 在 Herdr 中查看状态和收发消息。 |
| [notify](packages/notify/README.md) | 会话完成或需要你处理时，通过系统通知告诉你。 |

### skill 与个性化

| 插件 | 作用 |
| --- | --- |
| [marketplace](packages/marketplace/README.md) | 从 Git 安装 Claude Code 插件和 skill（技能）。程序须经你批准才会运行，项目自带的 MCP 服务器和钩子也是如此。 |
| [skills-manager](packages/skills-manager/README.md) | 创建、导入、停用和共用 skill。 |
| [mcp](packages/mcp/README.md) | 添加、测试、开关和移除 MCP 服务器，也可复制其他编程应用中的服务器。 |
| [themes](packages/themes/README.md) | 选择主题，导入主题，或用三种颜色制作主题。可以为页面和侧边栏设置图片或动画背景。 |
| [git](packages/git/README.md) | 统一的 **设置 > Git**：设置身份、文件夹配置档、SSH 密钥、令牌和提交签名，开关 agent worktree 工具，以及 GitHub、GitLab 和 Gitea 的拉取和合并请求。 |
| [gallery](packages/gallery/README.md) | 在插件页面预览和开关插件。 |
| [banner](packages/banner/README.md) | 启动时显示插件版本。可作为你自己插件的模板。 |

### 默认关闭

| 插件 | 作用 |
| --- | --- |
| [inbox](packages/inbox/README.md) | 列出你选定的仓库中提及某个账号的评论和 issue，可让 agent 处理其中一条，并发送其回复或草稿。 |
| [pet](packages/pet/README.md) | 养一只宠物，它显示你的会话状态，并让你回应会话的请求。 |
| [genui](packages/genui/README.md) | 让模型用图表、表格和计算器回答。 |
| [ssl-inspection](packages/ssl-inspection/README.md) | 通过你电脑上的代理，查看、暂停和修改其他程序通过 HTTPS 发送的内容。 |
| [vm](packages/vm/README.md) | 在小型 Linux 虚拟机中运行插件和项目的 MCP 服务器，与你的文件隔开。 |
| [auto](packages/auto/README.md) | **实验性功能。** 由一个模型标出有破坏性的工具调用，供你审查。它可能漏掉风险。托管模型会[收到该调用和你的消息](packages/auto/README.md#choose-who-checks)。 |

</details>

### 宠物

可选的 [pet](packages/pet/README.md) 插件自带十二只动画宠物。它默认关闭：运行 `bundsh plugin enable pet` 即可开启。你也可以[制作自己的宠物](docs/PETS.md)。

<p align="center">
  <img src="assets/pets/whale.png" alt="Whale" title="Whale" width="64">
  <img src="assets/pets/fire-goat.png" alt="Fire Goat" title="Fire Goat" width="64">
  <img src="assets/pets/neko-princess.png" alt="Neko Princess" title="Neko Princess" width="64">
  <img src="assets/pets/biscuit.png" alt="Biscuit" title="Biscuit" width="64">
  <img src="assets/pets/chomp.png" alt="Chomp" title="Chomp" width="64">
  <img src="assets/pets/ember.png" alt="Ember" title="Ember" width="64">
  <img src="assets/pets/otto.png" alt="Otto" title="Otto" width="64">
  <img src="assets/pets/pinch.png" alt="Pinch" title="Pinch" width="64">
  <img src="assets/pets/rex.png" alt="Rex" title="Rex" width="64">
  <img src="assets/pets/squish.png" alt="Squish" title="Squish" width="64">
  <img src="assets/pets/waddle.png" alt="Waddle" title="Waddle" width="64">
  <img src="assets/pets/zoom.png" alt="Zoom" title="Zoom" width="64">
</p>

### 无障碍

除了在图片上绘画，插件的所有功能都可以只用键盘操作。[这份指南](docs/ACCESSIBILITY.md)列出了按键、终端的屏幕阅读器模式，以及目前还不支持的内容。

<a id="built-into-the-engine"></a>

### 引擎内置功能

- **[agent 的浏览器](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.zh.md)，默认开启。** agent 在独立的会话中使用你的 Chrome、Edge、Brave 或 Chromium，不带你的登录状态。你可以观看，也可以接管操作。访问新的公开网站或专用网络地址之前，它会先询问。用 `bundsh plugin disable browser` 关闭它。[技术细节](docs/browser.md)
- **[自动电脑操作](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.zh.md)，默认关闭，仅限 macOS。** agent 操作你的桌面应用，每个应用都会先征求你的同意。它会让每次请求增加约 6,000 个 token，对 32K 的上下文窗口来说太多。
- **[自动化任务](https://github.com/whit3rabbit/dsh-bun/blob/privacy/docs/user/guide/schedule.zh.md)。** 让 agent 稍后或定期执行某件事，并在单独的页面中管理。
- **[计划模式](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/plan/plan-mode/README.zh.md)和 [goal](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/goal/command-goal/README.zh.md)。** 用 `/plan` 在开始工作前先批准计划，或用 `/goal` 为会话设定目标。
- **[导出](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/session-query/session-log-export/README.zh.md)。** 将会话复制为 Markdown，或用 `/export` 下载完整内容。
- **[在你自己的应用中打开](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.zh.md)。** 用你常用的终端或编辑器打开会话的文件夹。
- **[默认保护隐私](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md)。** 没有遥测，不需要 DeepSeek 账号，网页搜索不需要密钥。

## 命令

| 命令 | 作用 |
| --- | --- |
| `bundsh` | 启动 Web UI。`bundsh --help` 列出可用选项 |
| `bundsh desktop` | 在窗口中打开它。`--install` 会在 `~/Applications`、开始菜单或 Linux 应用菜单中添加图标 |
| `bundsh plugin list` | 显示插件及其是否开启 |
| `bundsh plugin enable <name>`、`disable <name>` | 开启或关闭插件，然后重启 `bundsh` |
| `bundsh plugin add <package>` | 添加你自己的插件 |
| `bundsh uninstall` | 移除 `bundsh` 写入的内容。除非加上 `--purge`，否则保留会话、设置和密钥 |
| `bundsh help` | 显示所有命令和设置 |

## 更新或卸载

请先退出应用，并停止正在运行的 `bundsh`。

| 方式 | 更新 | 卸载 |
| --- | --- | --- |
| npm | `npm install -g bundsh@latest` | `npm uninstall -g bundsh` |
| Homebrew | `brew upgrade --cask whit3rabbit/tap/bundsh`，然后重复[移除隔离标记的步骤](#homebrew-on-a-mac) | `brew uninstall --cask bundsh` |

两种方式都会保留会话、设置和 API 密钥。如果也要删除它们，请在移除软件包**之前**运行 `bundsh uninstall --purge`。macOS 上的“自动电脑操作”权限、Windows 文件夹上的沙箱权限，以及桌面窗口的 Cookie 和缓存会留下。该命令会显示它们的位置。

<details>
<summary><strong>故障排除</strong></summary>

| 提示 | 处理方法 |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm 无法下载引擎，或者可选包被禁用时，会不加提示地跳过引擎。运行 `npm install -g bundsh@latest --include=optional`。如果新版本刚发布几分钟，请稍等再试 |
| 安装时出现 `EACCES` | npm 没有权限写入全局文件夹。请[更换文件夹或使用 Node 版本管理器](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)，不要使用 `sudo` |
| `there is no engine for ...` | 请查看[支持的系统](#install) |
| macOS 提示无法检查应用，或应用已损坏 | 你是用 Homebrew 安装的。请运行 [`xattr` 命令](#homebrew-on-a-mac) |
| Homebrew 提示已经存在来自 npm 的 `bundsh` | 安装 cask 之前，请运行 `npm uninstall -g bundsh`。会话和设置会保留 |

</details>

<a id="network-use"></a>

## 网络使用

在我们的测试中，启动 `bundsh` 不会发出任何外部请求。该测试通过一个记录请求的代理观察启动后的前 12 秒。如果某个连接忽略代理设置，这个代理就看不到它。你批准的或自行添加的 MCP 服务器会随 `bundsh` 启动，届时可能联网。

以下功能在你使用时会联网：

- 你的模型提供商，以及刷新它的模型列表。对托管提供商点击**刷新**时，还会从 models.dev 获取价格，每天最多一次
- 网页搜索、网页抓取和 agent 的浏览器。一旦你允许了一个公开网站，它的页面就可以从任何公网地址加载内容，也可以向任何公网地址发送内容
- Git 网络操作、你在 **设置 > Git** 中进行的登录或登录检查，以及文件预览中的网页内容
- GitHub、GitLab 与 Gitea：在**设置 > Git** 中开启之后，启动时也会联网检查你的 `glab` 登录状态。收件箱：开启之后，在其页面可见时
- `bundsh setup`、`bundsh plugin`、`/marketplace`、`/skills add` 和 `update`，以及技能页面的“市场”标签页
- 项目自带的 MCP 服务器和钩子：在你允许之后，每当你在该项目中打开会话时
- `/auto setup`、使用托管模型的自动模式，以及连接 Petdex 后的**设置 > 宠物**
- 更新价格时的**设置 > 价格**，以及在那里开启自动更新后的会话信息
- 在**设置 > 语音输入**中下载语言时。语音识别本身在你的电脑上完成
- `/vm setup yes`。之后，Linux 虚拟机中的每个 MCP 服务器在启动时也会联网，用于安装自身和完成它的工作
- SSL 检查的代理：在你开启它之后，为你让其经过代理的程序联网

详情见引擎的[隐私记录](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md)。

<a id="known-limits"></a>

## 已知限制

- 目前没有终端界面。
- 只在 Apple 芯片的 Mac 上日常使用。在其他系统上，每个版本仅通过测试验证安装、启动和移除，几乎没有更多验证。
- [桌面窗口](docs/DESKTOP.md)不显示其他网站的图片。从图标启动时，读不到只在 shell 中设置的 API 密钥。更新 Node 后，请运行一次 `bundsh desktop` 来修复图标。
- 用 Homebrew 安装的应用只能找到系统文件夹或 Homebrew 文件夹中的程序。要使用其他位置的程序，请在终端中运行 `bundsh desktop`。
- 单独的 dsh-bun 桌面应用不会加载这些插件。

## 开发

需要 [Bun](https://bun.sh) 1.5 或更高版本，以及约 4 GB 磁盘空间用于引擎。

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run engine:build
bun run bundsh
```

如果不想编译，请运行 `./packages/launcher/src/cli.ts setup` 来代替 `engine:build`。它会下载引擎的最新发行版，约 130 MB，并用 SHA-256 校验。它只缺少 Office 预览。

本仓库包含启动器和插件。引擎是 [dsh-bun](https://github.com/whit3rabbit/dsh-bun) 的 `privacy` 分支，它是 [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) 的 Bun 移植版。[架构文档](docs/architecture.md)介绍它们如何配合。

## 许可证

[MIT](LICENSE)，但 [code-review](packages/code-review/README.md#origin) 采用 Apache-2.0。引擎及其依赖有[各自的声明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md)。本项目是非官方社区项目，与 DeepSeek 没有关联。
