<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH 标志：一头微笑的鲸鱼拿着刀叉，身前是一个包子" width="300">
</p>

# Oh My BunDSH

[English](README.md) | 中文

一个 coding agent（编程智能体）：常用插件开箱即用，默认保护隐私。基于 DeepSeek Harness 和 Bun 构建。

它运行 [dsh-bun 的隐私版](https://github.com/whit3rabbit/dsh-bun/tree/privacy)，并加入自己的插件。模型提供商由你选择，不需要 DeepSeek 账号。

> **早期版本。** 后续会有变动，使用前请阅读[已知限制](#known-limits)。

34 秒看完各个插件，有配乐：

https://github.com/user-attachments/assets/69e36aea-6bf6-47e4-b047-23a6046643c6

界面会跟随浏览器的语言，也可以在设置中切换为中文。引擎和侧边栏已有中文，其他插件的页面目前大多只有英文，所以下文保留它们的英文名称。链接的文档大多也是英文。

## 功能

每项功能都是一个可以关闭的插件。除标注**默认关闭**的以外，首次启动时全部开启。点击链接可以查看插件的作用、设置和限制。

| 插件 | 作用 | 命令 |
| --- | --- | --- |
| [providers](packages/providers/README.md) | 从 340 多个本地服务器、网关和托管服务中搜索，例如 Ollama、LM Studio、OpenRouter、OpenAI 和 Anthropic | |
| [model-switch](packages/model-switch/README.md) | 为主 agent、subagent、制定计划、执行计划和小型后台任务分别指定模型 | |
| [router](packages/router/README.md) | 智能路由：把你选的几个模型当成一个来用。每条消息交给与其难度相称的模型，某个模型失败时由另一个接手。创建路由之前不起任何作用 | |
| [themes](packages/themes/README.md) | 整个应用的配色主题：自带八种，可以导入为其他 DSH 插件制作的主题，也可以用三种颜色生成自己的主题。选择主题之前外观不变 | |
| [thinking](packages/thinking/README.md) | 调整模型的思考时长：可以用输入框旁的滑块、命令或快捷键 | `/effort` |
| [marketplace](packages/marketplace/README.md) | 从 Git 仓库安装 Claude Code 插件和 skill（技能）。其中的程序须经你批准才会运行 | `/marketplace`、`/skills` |
| [skills-manager](packages/skills-manager/README.md) | 在一个页面上浏览、创建、导入和关闭 skill，包括 Claude Code、Codex、Cursor 等工具的 skill；也可以像 `npx skills` 那样添加和移除 | |
| [lsp](packages/lsp/README.md) | agent 借助真正的语言服务器查找定义、引用和类型错误，并重命名符号。TypeScript、JavaScript 和 Python 开箱即用 | `/lsp` |
| [tool-ast](packages/tool-ast/README.md) | agent 按语法而不是按文本搜索和改写代码 | |
| [debug](packages/debug/README.md) | 为你的语言安装调试器后，agent 可以设置断点、单步执行和读取变量 | |
| [dispatch](packages/dispatch/README.md) | 用于调研或编写代码的后台任务、了解此前对话的 fork，以及会话之间的消息 | `/fork`、`/talk`、`/team`、`/agents` |
| [code-review](packages/code-review/README.md) | 由一个无法修改文件的独立 agent 审查你的改动 | `/review`、`/review-status`、`/review-cancel` |
| [read-guard](packages/read-guard/README.md) | agent 修改文件前必须先读取它；如果文件之后有变动，必须重新读取。不涵盖 shell 命令 | |
| [compact](packages/compact/README.md) | 为长对话生成结构化摘要，可以手动触发，也可以在上下文占满之前自动进行 | `/compact`、`/autocompact` |
| [context](packages/context/README.md) | 模型选择器旁的用量指示。点击它可以查看上下文被什么占用，并设置何时压缩 | |
| [session-search](packages/session-search/README.md) | agent 可以查找同一目录下以往会话中做过的事 | |
| [stats](packages/stats/README.md) | 在对话旁的标签页中显示每个轮次和步骤的 token 用量、缓存命中和耗时 | |
| [sidebar](packages/sidebar/README.md) | 对话旁边和下方的面板，包含文件、编辑器、Git、任务和终端 | |
| [ghostty](packages/ghostty/README.md) | 右侧边栏中的 shell 标签页，由 Ghostty 的终端模拟器绘制 | |
| [schema-compat](packages/schema-compat/README.md) | 调整 MCP 工具的 schema，使其能与 Kimi、Gemini、OpenAI 和本地服务器配合使用 | |
| [herdr](packages/herdr/README.md) | 在 Herdr 终端程序和桌面应用中显示状态和收发消息。在其他环境中不起作用 | |
| [gallery](packages/gallery/README.md) | 在**插件**页面列出这些插件，每个都带有说明、图片和开关 | |
| [banner](packages/banner/README.md) | 启动时在终端显示插件版本。这是最小的可用插件，可以复制它来编写自己的插件 | |
| [pet](packages/pet/README.md) | **默认关闭。** 一只小小的动画宠物，显示 agent 正在工作、已完成、失败还是需要你处理，并让你批准或拒绝其他会话的请求。自带十只，连接 [Petdex](https://petdex.dev) 后还有数千只可选 | `/pet`、设置 > Pet |
| [worktree](packages/worktree/README.md) | **默认关闭。** agent 在 Git worktree 中使用自己的分支工作，你的文件保持原样 | |
| [auto](packages/auto/README.md) | **默认关闭，实验性功能。** 由一个模型判断工具调用，遇到看起来有破坏性的调用时询问你。它在你自己的 GPU 上运行，你也可以选用 Jev 或聊天模型。它会漏掉一些，而且从不自动批准任何操作 | `/auto` |

以下功能由引擎提供：

| 功能 | 作用 |
| --- | --- |
| [浏览器](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.zh.md) | agent 在你已安装的 Chrome、Edge、Brave 或 Chromium 中打开和使用网页，不带你的登录状态。你可以在侧边栏观看，也可以接管操作。打开不在你电脑上的网站之前，它会先询问。它的工具会让每次请求增加约 2,000 个 token |
| [自动电脑操作](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.zh.md)，仅限 macOS | **默认关闭。** agent 读取和操作你的桌面应用，每个应用都会先征求你的同意。在**插件 > 自动电脑操作**中开启。它会让每次请求增加约 6,000 个 token，对上下文窗口为 32K 的模型来说太多 |
| [在你自己的应用中打开](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.zh.md) | 用你已安装的 Ghostty、iTerm2、Warp、kitty、VS Code、Cursor、Zed 等应用打开会话的文件夹 |
| [默认保护隐私](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) | 没有遥测，不需要 DeepSeek 账号。网页搜索不需要密钥 |

### 开启或关闭插件

在 Web UI 中打开**插件**，使用 **Oh My BunDSH** 下的开关，立即生效。

也可以在终端中操作，然后重启 `bundsh`。这对 `browser` 同样有效。如果使用克隆的仓库，请把 `bundsh` 换成 `bun run bundsh`：

```sh
bundsh plugin disable tool-ast
```

<a id="install"></a>

## 安装

在 Mac 上，可以用 [Homebrew](#homebrew-on-a-mac) 安装包含全部内容的应用，也可以用 npm。在 Windows 和 Linux 上，请使用 npm。另外还有 [Docker](#docker) 镜像。

<a id="homebrew-on-a-mac"></a>

### 在 Mac 上使用 Homebrew

需要 macOS 13 或更高版本，不需要 Node.js。下载约 160 MB，占用磁盘约 480 MB。

```sh
brew install --cask whit3rabbit/tap/bundsh
```

这会把 **Oh My BunDSH** 放入 `/Applications`，并把 `bundsh` 命令加入 `PATH`。该应用没有经过注册的 Apple 开发者签名，因此 macOS 会同时阻止应用和命令。每次安装和更新后，都需要放行一次：

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

该命令会移除 macOS 给下载文件加上的标记，此后 macOS 不再检查这个应用。请只在信任本项目时这样做。如果你希望 macOS 从一开始就不标记这些文件，请用 npm 安装。

然后打开应用，在[独立窗口](docs/DESKTOP.md)中使用；或者运行 `bundsh`，在浏览器中使用。两者的会话和设置相同。添加提供商的方法见[首次启动](#first-start)。

| 操作 | 运行 |
| --- | --- |
| 更新 | 退出应用，运行 `brew upgrade --cask whit3rabbit/tap/bundsh`，然后再次运行 `xattr` 命令 |
| 卸载 | `brew uninstall --cask bundsh`。会话、设置和 API 密钥保留在 `~/.bundsh` 中。如果也要删除它们，请先运行 `bundsh uninstall --purge` |

如果 Homebrew 提示已经存在 `bundsh`，说明你装有 npm 版本。用 `npm uninstall -g bundsh` 移除它，会话和设置会保留。

### 在 macOS、Linux 和 Windows 上使用 npm

需要 [Node.js](https://nodejs.org) 18 或更高版本，其中已包含 npm。除此之外不需要别的：引擎、插件及其所需的 Bun 运行时都会一起安装。下载 160 到 180 MB，占用磁盘约 450 MB。

```sh
npm install -g bundsh
bundsh
```

<a id="docker"></a>

### Docker

在容器中运行 Web UI，支持 x64 和 ARM。agent 只能看到你共享的文件夹，下面的命令共享当前文件夹。如果需要 agent 打开网页，请使用 `latest-browser` 标签。

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

它会显示要打开的地址，按 Ctrl+C 停止。**在 Mac 上，Docker Desktop 还需要[两个选项](docker/README.zh.md#on-a-mac)**，否则 agent 的 shell 命令无法使用你的项目。更新、HTTPS、添加自己的工具，以及容器不能防范什么，见[镜像的详细说明](docker/README.zh.md)。

<a id="first-start"></a>

### 首次启动

打开应用，或打开 `bundsh` 显示的网址，然后在**设置 > 模型**中添加提供商：可以是 Ollama 或 LM Studio 等本地服务器、OpenRouter 等网关，或者托管服务。其中一些是免费的，见[免费开始使用](packages/providers/README.md#start-for-free)。

如果只想试用一次而不安装，在装有 Node.js 时运行 `npx bundsh`。请不要在不受信任的项目中这样做：如果项目自带同名程序，`npx` 会优先运行它。

| 系统 | |
| --- | --- |
| macOS | Apple 芯片和 Intel |
| 使用 glibc 的 Linux，例如 Debian、Ubuntu 和 Fedora | x64 和 ARM。如需在沙箱中运行命令，内核要支持 Landlock，或者装有 `bwrap` |
| Windows | x64 |
| Alpine 等使用 musl 的系统，以及 ARM 版 Windows | 不支持 |

**用 npm 更新**：先退出 `bundsh`，再运行下面的命令，因为 Windows 无法替换正在运行的程序。新版本的内容见[更新日志](CHANGELOG.md)。如需退回旧版本，请写明版本号，例如 `bundsh@0.0.1`。

```sh
npm install -g bundsh@latest
```

**如果无法启动：**

| 提示 | 处理方法 |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm 无法下载引擎，或者可选包被禁用时，会不加提示地跳过引擎。运行 `npm install -g bundsh@latest --include=optional`。如果新版本刚发布几分钟，请稍等再试 |
| 安装时出现 `EACCES` | npm 没有权限写入全局文件夹。请[更换文件夹或使用 Node 版本管理器](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)，不要使用 `sudo` |
| `there is no engine for ...` | 你的系统不在上表的支持范围内 |
| macOS 提示无法检查应用，或应用已损坏 | 你是用 Homebrew 安装的。请运行 [`xattr` 命令](#homebrew-on-a-mac) |

**用 npm 卸载**：npm 只移除程序。如果还要删除 `~/.bundsh` 中的会话、设置和 API 密钥，请把第一条命令也运行一遍：

```sh
bundsh uninstall --purge
npm uninstall -g bundsh
```

不加 `--purge` 时，`bundsh uninstall` 会保留这些数据，只移除 `bundsh` 可以重新生成的内容。以下内容会留下：你在 macOS 上授予“自动电脑操作”的权限，Windows 沙箱在 `bundsh` 使用过的文件夹上添加的权限条目，以及桌面窗口的缓存和 Cookie。该命令会显示它们的位置。

### 从源码运行

需要 [Bun](https://bun.sh) 1.5 或更高版本。

```sh
git clone https://github.com/whit3rabbit/oh-my-bundsh.git
cd oh-my-bundsh
bun install
bun run engine:build
bun run bundsh
```

`engine:build` 会获取 dsh-bun 子模块并编译，请预留约 4 GB 磁盘空间。如果不想编译，可以改为下载引擎的最新发行版，约 130 MB，并用 SHA-256 校验。它只缺少 Office 预览：

```sh
./packages/launcher/src/cli.ts setup
./packages/launcher/src/cli.ts
```

| 命令 | 作用 |
| --- | --- |
| `bundsh` | 启动 Web UI。`bundsh --help` 列出可用选项 |
| `bundsh desktop` | 在独立窗口中启动。在 Linux 上需要 WebKitGTK 4.1，npm 无法安装它。没有适用于 ARM 版 Linux 的窗口 |
| `bundsh desktop --install` | 在 `~/Applications`、开始菜单或 Linux 应用菜单中添加打开该窗口的图标 |
| `bundsh plugin list` | 显示自带的插件及其是否开启 |
| `bundsh plugin enable <name>`、`disable <name>` | 开启或关闭自带的插件 |
| `bundsh plugin add <package>` | 添加你自己的插件 |
| `bundsh uninstall` | 移除 `bundsh` 写入的内容。除非加上 `--purge`，否则保留会话、设置和密钥 |
| `bundsh setup` | 下载引擎。只有使用克隆的仓库时才需要 |
| `bundsh help` | 显示启动器的命令和设置 |

会话、设置和密钥保存在 `~/.bundsh` 中，与 `~/.dsh`（如果有）互不影响。设置 `BUNDSH_HOME` 可以更改位置。

项目中的 `.env` 文件不会被读取，因为仓库可能借它改变你的请求去向。请把密钥填入**设置 > 模型**，或写入 `~/.bundsh/.env`。如果仍要读取项目中的文件，请在启动时设置 `DSH_PROJECT_ENV=1`。

agent 可以运行命令和读取你的文件。请先阅读引擎的[安全说明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.zh.md)。

## 网络使用

在我们的测试中，启动 `bundsh` 不会发出任何外部请求。该测试通过一个记录请求的代理观察启动后的前 12 秒。如果某个连接忽略代理设置，这个代理就看不到它。

以下功能在你使用时才会联网：`bundsh setup`，`bundsh plugin`，`/marketplace`，`/skills add` 和 `update`，Skills 页面 Marketplace 标签页中的同类操作，`/auto setup`，为自动模式选择托管模型后的自动模式，连接 Petdex 后的**设置 > Pet**，你的模型提供商，在 Git 标签页中推送或拉取，文件预览中的网页内容，网页搜索和网页抓取，以及你允许 agent 的浏览器打开的网站。一旦你允许了一个公开网站，它的页面就可以从任何公网地址加载内容，也可以向任何公网地址发送内容。你允许的或自行添加的 MCP 服务器会随 `bundsh` 启动，届时可能联网。详情见引擎的[隐私记录](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md)。

## 各部分的关系

| 项目 | 角色 |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | 最初的 agent harness（智能体框架） |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun 移植版。它的 `privacy` 分支是我们的引擎，以子模块形式引入。核心改动在那里进行 |
| oh-my-bundsh | 启动器和默认插件 |

[架构文档](docs/architecture.md)介绍各层的分工、启动过程和状态的保存位置。[桌面窗口文档](docs/DESKTOP.md)介绍 `bundsh desktop`。

<a id="known-limits"></a>

## 已知限制

- 界面为 Web UI，目前没有终端界面。
- 单独的 dsh-bun 桌面应用不会加载这些插件，`bundsh desktop` 会加载。
- 在桌面窗口中，回复不显示其他网站的图片。[桌面窗口文档](docs/DESKTOP.md)列出了其他差异、原因和已测试的内容。
- 从图标启动时，读不到只在 shell 中设置的 API 密钥。请把它们填入**设置 > 模型**，或写入 `~/.bundsh/.env`。用 Homebrew 安装的应用也只能找到系统文件夹或 Homebrew 文件夹中的程序。要使用其他位置的程序，请在终端中运行 `bundsh desktop`。用 npm 安装时，更新 Node 后请运行一次 `bundsh desktop` 来修复图标。
- 只在 Apple 芯片的 Mac 上日常使用。在其他系统上，每个版本仅通过测试验证安装、启动和移除，几乎没有更多验证。

## 许可证

[MIT](LICENSE)，但 [code-review](packages/code-review/README.md#origin) 采用 Apache-2.0。引擎及其依赖有[各自的声明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md)。本项目是非官方社区项目，与 DeepSeek 没有关联。
