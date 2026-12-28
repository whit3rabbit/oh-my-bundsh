<p align="center">
  <img src="assets/ohmybundsh.svg" alt="Oh My BunDSH 标志：一头微笑的鲸鱼拿着刀叉，身前是一个包子" width="300">
</p>

# Oh My BunDSH

[English](README.md) | 中文

Oh My BunDSH 是一个 coding agent（编程智能体），可以在浏览器或桌面窗口中使用。它运行 [dsh-bun 的隐私版](https://github.com/whit3rabbit/dsh-bun/tree/privacy)，并带有用于代码导航、代码审查和后台任务的插件。模型提供商由你选择，不需要 DeepSeek 账号。

> **早期版本。** 后续会有变动，见[已知限制](#known-limits)。agent 可以运行命令和读取你的文件，请先阅读[安全说明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/SAFETY.zh.md)。

34 秒看完各个插件，有配乐：

https://github.com/user-attachments/assets/ab4d735b-622c-4a65-8b3f-2a1f491a9dcb

界面会跟随浏览器的语言，也可以在设置中切换为中文。引擎和侧边栏已有中文，其他插件的页面目前大多只有英文，所以下文保留它们的英文名称。链接的文档大多也是英文。

<a id="install"></a>

## 安装

使用 **npm** 或 **[Homebrew](#homebrew-on-a-mac)** 安装，两种界面都可以用。[Docker](#docker) 只能运行 Web UI。Web 和桌面窗口共用会话、设置和插件。

<a id="npm-on-macos-linux-and-windows"></a>

### 在 macOS、Linux 和 Windows 上使用 npm

先安装 [Node.js](https://nodejs.org) 18 或更高版本，然后运行一次下面的命令。软件包中包含引擎、插件和 Bun 运行时。请预留 160 到 180 MB 的下载量和约 450 MB 的磁盘空间。

```sh
npm install -g bundsh
```

| 界面 | 启动方法 |
| --- | --- |
| **Web** | 运行 `bundsh`，在浏览器中打开它显示的网址。 |
| **桌面** | 运行 `bundsh desktop`，打开一个[独立窗口](docs/DESKTOP.md)。 |
| **桌面快捷方式** | 运行一次 `bundsh desktop --install`，在 `~/Applications`、Windows 开始菜单或 Linux 应用菜单中添加图标。 |

两种界面都可以不做全局安装就试用：Web 运行 `npx bundsh`，桌面窗口运行 `npx bundsh desktop`。请在可信的目录中运行，因为 `npx` 可能优先使用项目自带的可执行文件。

| 系统 | Web | 桌面 |
| --- | --- | --- |
| macOS，Apple 芯片或 Intel | 支持 | 支持 |
| Windows x64 | 支持 | 支持 |
| 使用 glibc 的 Linux x64 | 支持 | 需要 WebKitGTK 4.1 |
| 使用 glibc 的 Linux ARM64 | 支持 | 不可用 |

在 Linux 上使用沙箱需要 Landlock 或 `bwrap`。不支持 ARM 版 Windows，也不支持 Alpine 等使用 musl 的发行版。

<a id="homebrew-on-a-mac"></a>

### 在 Mac 上使用 Homebrew

在 macOS 13 或更高版本上，Homebrew 会把应用安装到 `/Applications`，并把 `bundsh` 加入 PATH。不需要 Node.js。请预留约 160 MB 的下载量和 480 MB 的磁盘空间。

```sh
brew install --cask whit3rabbit/tap/bundsh
```

该应用没有经过注册的 Apple 开发者签名，因此 macOS 会同时阻止应用和命令。**只有在信任本项目时**，才在每次安装或升级后移除隔离标记。这会让该应用绕过 macOS 的隔离检查。

```sh
xattr -dr com.apple.quarantine "/Applications/Oh My BunDSH.app"
```

- **桌面**：从“应用程序”中打开 **Oh My BunDSH**。
- **Web**：运行 `bundsh`，打开它显示的网址。

<a id="docker"></a>

### Docker

在 x64 或 ARM64 上，从你的项目目录运行 Web UI。agent 可以编辑你挂载的文件夹。如需 Chromium，请改用 `followthewhit3rabbit/bundsh:latest-browser`。

```sh
docker run -it --rm --name bundsh -p 127.0.0.1:3080:3080 -v bundsh-home:/home/dsh -v "$PWD:/workspace" followthewhit3rabbit/bundsh
```

打开它显示的网址，按 Ctrl+C 停止。**在 Mac 上，Docker Desktop 还需要[两个选项](docker/README.zh.md#on-a-mac)**，否则 agent 的 shell 命令无法使用你的项目。请不要泄露该网址，任何拿到它的人都可以在容器中运行命令。更新、HTTPS 和限制见 [Docker 指南](docker/README.zh.md)。

<a id="first-start"></a>

### 首次启动

在**设置 > 模型**中添加 Ollama 或 LM Studio 等本地服务器、OpenRouter 等网关，或者托管提供商。见[免费开始使用](packages/providers/README.md#start-for-free)。

会话、设置和密钥保存在 `~/.bundsh` 中，与 `~/.dsh`（如果有）互不影响。设置 `BUNDSH_HOME` 可以更改位置。

项目中的 `.env` 文件不会被读取，因为仓库可能借它改变你的请求去向。请把密钥填入**设置 > 模型**，或写入 `~/.bundsh/.env`。如果仍要读取项目中的文件，请在启动时设置 `DSH_PROJECT_ENV=1`。

## 功能

本节介绍当前分支的功能。尚未发布的功能见[更新日志](CHANGELOG.md)。

![31 个自带插件，按任务分组。其中 27 个默认开启，worktree、pet、genui 和 auto 默认关闭。](assets/features.svg)

在**插件 > Oh My BunDSH** 下开启或关闭插件。`bundsh plugin list` 还会列出 `browser`，它来自 [dsh-bun](#built-into-the-engine)。只有想让 agent 操作网页时，才需要基于 Chromium 的浏览器。

### 模型与上下文

| 插件 | 作用 |
| --- | --- |
| [providers](packages/providers/README.md) | 连接本地服务器、OmniRoute 等网关和托管提供商。在**设置 > Providers** 中刷新模型列表，并选择要保存的变动。 |
| [model-switch](packages/model-switch/README.md) | 为制定计划、编写代码、subagent 和后台任务分别选择模型。 |
| [router](packages/router/README.md) | 在**设置 > Smart routes** 中把多个模型组合成一条路由，然后像选择模型一样选择它。它按难度为每条消息选择模型，并可在模型失败时换用另一个。 |
| [system-prompt](packages/system-prompt/README.md) | 在**设置 > System prompt** 中查看、修改和重置系统提示词的开头，其中可以加入日期。 |
| [thinking](packages/thinking/README.md) | 用滑块、快捷键或 `/effort` 调整推理强度。 |
| [context](packages/context/README.md) | 查看上下文窗口被什么占用，并设置触发摘要的阈值。 |
| [speed](packages/speed/README.md) | 在消息框旁查看模型每秒输出多少 token。 |
| [compact](packages/compact/README.md) | 用 `/compact` 或 `/autocompact` 为长对话生成摘要。 |
| [schema-compat](packages/schema-compat/README.md) | 为 Kimi、Gemini 和 OpenAI 等提供商调整 MCP 工具的 schema。 |

### 编码与审查

| 插件 | 作用 |
| --- | --- |
| [sidebar](packages/sidebar/README.md) | 在对话旁编辑文件、使用 Git、跟踪任务和运行终端。 |
| [ghostty](packages/ghostty/README.md) | 右侧边栏中的 shell 标签页由自带的 Ghostty 模拟器绘制，不需要安装 Ghostty 应用。底部面板使用 xterm.js。 |
| [lsp](packages/lsp/README.md) | 查找定义、引用和类型错误，或重命名符号。TypeScript、JavaScript 和 Python 开箱即用。见 `/lsp`。 |
| [tool-ast](packages/tool-ast/README.md) | 按语法搜索和改写代码。 |
| [debug](packages/debug/README.md) | 借助已安装的调试器设置断点、单步执行代码和查看变量。 |
| [code-review](packages/code-review/README.md) | 用 `/review` 让一个只读 agent 审查改动。用 `/review-status` 或 `/review-cancel` 管理审查。 |
| [read-guard](packages/read-guard/README.md) | 要求 agent 在编辑文件前先读取它，并在文件变动后重新读取。shell 命令不受此限制。 |

如果 Ghostty 无法启动，右侧边栏会改用 xterm.js，直到你重新加载页面。你的 shell 会继续运行。

### agent 与会话

| 插件 | 作用 |
| --- | --- |
| [dispatch](packages/dispatch/README.md) | 用 `/team`、`/agents`、`/fork` 和 `/talk` 委派任务、fork 对话，以及向其他会话发送消息。 |
| [session-search](packages/session-search/README.md) | 查找同一目录下以往的会话。 |
| [stats](packages/stats/README.md) | 查看每个轮次或步骤的 token 用量、缓存命中和耗时。 |
| [session-info](packages/session-info/README.md) | 在 Trajectory 旁边或右侧边栏打开 **Session info**：查看每次运行的模型调用和工具调用、各自的 token 用量和缓存命中、同一时间线上的网络请求、当前生效的提示词和工具，以及存储的事件。 |
| [network](packages/network/README.md) | 审计 BunDSH 自身发送和接收的内容。查看每个请求的内部，发现新主机，并可选择保留日志。 |
| [herdr](packages/herdr/README.md) | 在 Herdr 中查看状态和收发消息。 |

### skill 与个性化

| 插件 | 作用 |
| --- | --- |
| [marketplace](packages/marketplace/README.md) | 用 `/marketplace` 和 `/skills` 从 Git 安装 Claude Code 插件和 skill（技能）。程序须经你批准才会运行。 |
| [skills-manager](packages/skills-manager/README.md) | 查看哪些应用共用某个 skill。创建、导入或停用 skill。**Add skills** 和 **Remove** 使用与 `npx skills` 相同的文件，可以作用于全局或单个项目。 |
| [themes](packages/themes/README.md) | 从八种主题中选择，导入主题，或用三种颜色制作自己的主题。 |
| [gallery](packages/gallery/README.md) | 在插件页面浏览插件的预览图和开关。 |
| [banner](packages/banner/README.md) | 启动时显示插件版本。可以把这个插件当作模板。 |

### 默认关闭

| 插件 | 作用 |
| --- | --- |
| [worktree](packages/worktree/README.md) | 让 agent 使用单独的 Git 分支和工作目录。 |
| [pet](packages/pet/README.md) | 把鼠标悬停在宠物上，可以查看活动的会话。查看其他会话的请求，并选择 **Reject**（拒绝）或 **Allow once**（允许一次）。用 `/pet` 选择宠物，或连接 [Petdex](https://petdex.dev) 获取更多宠物。 |
| [genui](packages/genui/README.md) | 让模型用可以操作的卡片回答：图表、对比表格和带滑块的计算器。在模型绘制卡片之前，只占用约 55 个 token。见 `/ui-cards`。 |
| [auto](packages/auto/README.md) | **实验性功能。** 由一个模型标出可能有破坏性的工具调用，供你审查。它在你自己的 GPU 上运行，你也可以选用 Jev 或聊天模型。它可能漏掉风险，而且从不批准调用。见 `/auto`。 |

在**设置 > Auto mode** 中选择由哪个模型检查工具调用。使用在你的 GPU 上运行的默认模型时，任何内容都不会离开你的电脑。托管模型会收到该调用、你的消息和之前的调用。请参阅[每种选择会发送什么](packages/auto/README.md#choose-who-checks)。

<a id="built-into-the-engine"></a>

### 引擎内置功能

| 功能 | 作用 |
| --- | --- |
| [agent 的浏览器](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/experimental/browser-cdp/README.zh.md) | **默认开启。** agent 在独立的会话中使用你已安装的 Chrome、Edge、Brave 或 Chromium，不带你的登录状态。你可以在侧边栏观看，也可以接管操作。访问新的公开网站或专用网络地址之前，它会先询问。见[网络使用](#network-use)。 |
| [自动电脑操作](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/computer-use/cua/README.zh.md)，仅限 macOS | **默认关闭。** agent 读取和操作你的桌面应用，每个应用都会先征求你的同意。在**插件 > 自动电脑操作**中开启。它会让每次请求增加约 6,000 个 token，对上下文窗口为 32K 的模型来说太多 |
| [在你自己的应用中打开](https://github.com/whit3rabbit/dsh-bun/blob/privacy/packages/host/open-in-app/README.zh.md) | 用你已安装的 Ghostty、iTerm2、Warp、kitty、VS Code、Cursor、Zed 等应用打开会话的文件夹 |
| [默认保护隐私](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md) | 没有遥测，不需要 DeepSeek 账号。网页搜索不需要密钥 |

如果引擎找不到受支持的浏览器，agent 就没有浏览器工具。请安装一个浏览器，然后重启 `bundsh`。如需关闭 agent 的浏览器，请运行 `bundsh plugin disable browser` 并重启。Web UI 仍可照常使用。

## 命令

| 命令 | 作用 |
| --- | --- |
| `bundsh` | 启动 Web UI。`bundsh --help` 列出可用选项 |
| `bundsh desktop` | 在桌面窗口中打开 Web UI |
| `bundsh desktop --install` | 在 `~/Applications`、开始菜单或 Linux 应用菜单中添加打开该窗口的图标 |
| `bundsh plugin list` | 显示自带的插件及其是否开启 |
| `bundsh plugin enable <name>`、`disable <name>` | 开启或关闭自带的插件 |
| `bundsh plugin add <package>` | 添加你自己的插件 |
| `bundsh uninstall` | 移除 `bundsh` 写入的内容。除非加上 `--purge`，否则保留会话、设置和密钥 |
| `bundsh help` | 显示启动器的命令和设置 |

在终端中更改插件后，请重启 `bundsh`。例如，`bundsh plugin disable tool-ast` 会关闭基于语法的编辑和搜索。

## 更新或卸载

请先退出应用，并停止所有正在运行的 `bundsh` 命令。各版本的说明见[更新日志](CHANGELOG.md)。

| 方式 | 更新 | 卸载 |
| --- | --- | --- |
| npm | `npm install -g bundsh@latest` | `npm uninstall -g bundsh` |
| Homebrew | `brew upgrade --cask whit3rabbit/tap/bundsh`，然后重复[移除隔离标记的步骤](#homebrew-on-a-mac) | `brew uninstall --cask bundsh` |

如需用 npm 退回旧版本，请写明版本号，例如 `npm install -g bundsh@0.0.1`。

两种卸载命令都会保留会话、设置和 API 密钥。如果也要删除它们，请在移除软件包**之前**运行 `bundsh uninstall --purge`。

不加 `--purge` 时，`bundsh uninstall` 只移除它可以重新生成的文件。macOS 上的“自动电脑操作”权限、Windows 文件夹上的沙箱权限，以及桌面窗口的 Cookie 和缓存会留下。该命令会显示它们的位置。

### 故障排除

| 提示 | 处理方法 |
| --- | --- |
| `npm did not install @bundsh/engine-...` | npm 无法下载引擎，或者可选包被禁用时，会不加提示地跳过引擎。运行 `npm install -g bundsh@latest --include=optional`。如果新版本刚发布几分钟，请稍等再试 |
| 安装时出现 `EACCES` | npm 没有权限写入全局文件夹。请[更换文件夹或使用 Node 版本管理器](https://docs.npmjs.com/resolving-eacces-permissions-errors-when-installing-packages-globally)，不要使用 `sudo` |
| `there is no engine for ...` | 请查看[支持的系统](#npm-on-macos-linux-and-windows) |
| macOS 提示无法检查应用，或应用已损坏 | 你是用 Homebrew 安装的。请运行 [`xattr` 命令](#homebrew-on-a-mac) |
| Homebrew 提示已经存在来自 npm 的 `bundsh` | 安装 cask 之前，请运行 `npm uninstall -g bundsh`。会话和设置会保留 |

<a id="network-use"></a>

## 网络使用

在我们的测试中，启动 `bundsh` 不会发出任何外部请求。该测试通过一个记录请求的代理观察启动后的前 12 秒。如果某个连接忽略代理设置，这个代理就看不到它。

以下功能在你使用时可能联网。

- `bundsh setup`、`bundsh plugin`、`/marketplace`、`/skills add` 和 `update`、Skills 页面的 Marketplace 标签页，以及 `/auto setup`
- Auto mode，前提是你为它选择了托管模型
- 刷新提供商的模型列表，以及连接 Petdex 后的**设置 > Pet**
- 你的模型提供商、Git 网络操作，以及文件预览中的网页内容
- 网页搜索、网页抓取，以及你允许 agent 的浏览器打开的网站

一旦你允许了一个公开网站，它的页面就可以从任何公网地址加载内容，也可以向任何公网地址发送内容。

你批准的或自行添加的 MCP 服务器会随 `bundsh` 启动，届时可能联网。详情见引擎的[隐私记录](https://github.com/whit3rabbit/dsh-bun/blob/privacy/PRIVACY.md)。

<a id="known-limits"></a>

## 已知限制

- 界面为 Web UI，目前没有终端界面。
- 单独的 dsh-bun 桌面应用不会加载这些插件，`bundsh desktop` 会加载。
- 在桌面窗口中，回复不显示其他网站的图片。[桌面窗口文档](docs/DESKTOP.md)列出了其他差异、原因和已测试的内容。
- 从图标启动时，读不到只在 shell 中设置的 API 密钥。请把它们填入**设置 > 模型**，或写入 `~/.bundsh/.env`。用 Homebrew 安装的应用也只能找到系统文件夹或 Homebrew 文件夹中的程序。要使用其他位置的程序，请在终端中运行 `bundsh desktop`。用 npm 安装时，更新 Node 后请运行一次 `bundsh desktop` 来修复图标。
- 只在 Apple 芯片的 Mac 上日常使用。在其他系统上，每个版本仅通过测试验证安装、启动和移除，几乎没有更多验证。

<details>
<summary><strong>开发</strong></summary>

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

在克隆的仓库中，请用 `bun run bundsh` 代替 `bundsh`。如需桌面窗口，请把 `BUNDSH_DESKTOP_BIN` 设为 `dsh-desktop` 的路径。

### 各部分的关系

| 项目 | 角色 |
| --- | --- |
| [deepseek-harness](https://github.com/deepseek-ai/deepseek-harness) | 最初的 agent harness（智能体框架） |
| [dsh-bun](https://github.com/whit3rabbit/dsh-bun) | Bun 移植版。它的 `privacy` 分支是我们的引擎，以子模块形式引入。核心改动在那里进行 |
| oh-my-bundsh | 启动器和默认插件 |

[架构文档](docs/architecture.md)介绍各层的分工、启动过程和状态的保存位置。[桌面窗口文档](docs/DESKTOP.md)介绍 `bundsh desktop`。

</details>

## 许可证

[MIT](LICENSE)，但 [code-review](packages/code-review/README.md#origin) 采用 Apache-2.0。引擎及其依赖有[各自的声明](https://github.com/whit3rabbit/dsh-bun/blob/privacy/THIRD_PARTY_NOTICES.md)。本项目是非官方社区项目，与 DeepSeek 没有关联。
