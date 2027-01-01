#!/usr/bin/env -S bun --no-env-file --config=/dev/null
// Those flags matter: Bun otherwise loads .env and bunfig.toml from the current directory, so starting
// bundsh inside an untrusted repository would run that repository's code.
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import manifest from '../package.json' with { type: 'json' }
import upstream from '../upstream.json' with { type: 'json' }
import { checkLibraries, findDesktop, hasIcon, installIcon, removeIcon, writeLaunchFile } from './desktop.ts'
import { bundshHome, findEngine, hasOtherEngine, installedEngine, installEngine, packagedEngine, releaseUrl } from './engine.ts'
import { removeCommand, updateCommand } from './installation.ts'
import { forgetMerged, listPlugins, pluginHint, programsOf, setPlugin } from './plugins.ts'
import { hasOwnPlugins, PROFILE, prepareProfile } from './profile.ts'
import { purge, purgeable, removeInstallation } from './uninstall.ts'
import { t } from './locale.ts'

// bin/bundsh.cjs sets it to run this file. Inherited, it would start the engine as Bun instead of as the agent.
delete process.env.BUN_BE_BUN

const HELP = t(`Usage:
  bundsh setup                    download the engine, only needed in a clone: npm installs it with bundsh
  bundsh [args...]                start the agent's Web UI (bundsh --help lists its options)
  bundsh desktop [args...]        the same in a window of its own instead of the browser
  bundsh desktop --install        add an icon that opens the window: in ~/Applications, the Start menu or the app menu
  bundsh plugin list              show the plugins that ship with bundsh
  bundsh plugin enable <name>     turn one of them on
  bundsh plugin disable <name>    turn one of them off
  bundsh plugin <args>            manage your own plugins, for example: bundsh plugin add <package>
  bundsh uninstall [--purge]      remove what bundsh wrote to this computer. Keeps your sessions, settings and
                                  keys, unless you add --purge
  bundsh version                  show the version of bundsh and of its engine, for a bug report. Also --version
  bundsh help                     show this text

Environment:
  BUNDSH_HOME         state directory (default ~/.bundsh)
  BUNDSH_DSH_BIN      use this dsh-bun executable instead of the pinned one
  BUNDSH_DESKTOP_BIN  use this window for bundsh desktop
`, `用法：
  bundsh setup                    下载引擎。只在 Git 克隆里才需要：npm 安装 bundsh 时会自带引擎
  bundsh [参数...]                启动智能体的 Web UI（bundsh --help 列出它的选项）
  bundsh desktop [参数...]        同上，但在一个独立的窗口中打开，而不是浏览器
  bundsh desktop --install        添加一个打开该窗口的图标：位于 ~/Applications、开始菜单或应用菜单
  bundsh plugin list              显示 bundsh 自带的插件
  bundsh plugin enable <名称>     开启其中一个
  bundsh plugin disable <名称>    关闭其中一个
  bundsh plugin <参数>            管理你自己的插件，例如：bundsh plugin add <包名>
  bundsh uninstall [--purge]      移除 bundsh 写入这台电脑的内容。默认保留你的会话、设置和密钥，
                                  加上 --purge 才会删除
  bundsh version                  显示 bundsh 和引擎的版本，用于报告缺陷。也可用 --version
  bundsh help                     显示本段文字

环境变量：
  BUNDSH_HOME         状态目录（默认 ~/.bundsh）
  BUNDSH_DSH_BIN      用这个 dsh-bun 可执行文件代替固定的版本
  BUNDSH_DESKTOP_BIN  bundsh desktop 使用这个窗口
`)

/** Install the pinned engine. Safe to repeat: it downloads nothing when that release is there. */
async function setup(home: string): Promise<void> {
  const installed = packagedEngine() ?? installedEngine(home)
  if (installed) {
    console.error(t(`Already installed: ${installed}`, `已安装：${installed}`))
    return
  }
  console.error(t(`Downloading ${releaseUrl}`, `正在下载 ${releaseUrl}`))
  // Ctrl+C, also when pressed twice, would otherwise end this process before it deletes the partial download.
  const stop = new AbortController()
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => { stop.abort(new Error('setup was stopped')) })
  let shown = ''
  const engine = await installEngine(home, {
    signal: stop.signal,
    onProgress: (received, total) => {
      if (!process.stderr.isTTY) return
      const text = `${Math.floor(received / 1e6)}${total ? ` of ${Math.ceil(total / 1e6)}` : ''} MB`
      if (text !== shown) process.stderr.write(`\r${shown = text}`)
    },
  }).finally(() => { if (shown) process.stderr.write('\n') })
  console.error(t(`Installed ${engine}`, `已安装 ${engine}`))
}

/** Start the engine, or the window that starts this launcher again. */
async function start(program: string, home: string, args: string[]): Promise<number> {
  const child = Bun.spawn([program, ...args], {
    stdio: ['inherit', 'inherit', 'inherit'],
    env: { ...process.env, DSH_HOME: home },
  })
  // Ctrl+C already reaches the child through the terminal. Stay alive until it has shut down.
  process.on('SIGINT', () => {})
  for (const signal of ['SIGTERM', 'SIGHUP'] as const) process.on(signal, () => { child.kill(signal) })
  // Bun reports a child killed by a signal as 128 plus the signal number.
  return child.exited
}

/** The plugin commands for what ships with bundsh. Undefined means the engine handles the command. */
async function plugin(engine: string, home: string, [command, name, ...rest]: string[]): Promise<number | undefined> {
  if (command === 'list' && name === undefined) {
    const plugins = await listPlugins(engine, home)
    const width = Math.max(...plugins.map(({ short }) => short.length))
    for (const { short, on, description } of plugins) console.log(`${on ? 'on ' : 'off'}  ${short.padEnd(width)}  ${description}`)
    // Plugins the user added follow, listed by the engine's package manager. It fails when there are none.
    return hasOwnPlugins(home) ? undefined : 0
  }
  if (command !== 'enable' && command !== 'disable') return undefined
  if (name === undefined || rest.length > 0) throw new Error(t(`usage: bundsh plugin ${command} <name>`, `用法：bundsh plugin ${command} <名称>`))
  const changed = await setPlugin(engine, home, name, command === 'enable')
  const state = command === 'enable' ? 'on' : 'off'
  // Under Bun the engine does not reload its configuration while it runs.
  console.log(changed
    ? t(`${name} is now ${state}. Restart bundsh if it is running.`, command === 'enable' ? `${name} 已开启。如果 bundsh 正在运行，请重启它。` : `${name} 已关闭。如果 bundsh 正在运行，请重启它。`)
    : t(`${name} is already ${state}`, command === 'enable' ? `${name} 本来就是开启的` : `${name} 本来就是关闭的`))
  if (command === 'enable') for (const line of programsOf(name)) console.log(line)
  return 0
}

async function desktop(home: string, args: string[]): Promise<number> {
  const window = findDesktop()
  checkLibraries(window)
  if (args[0] === '--install') {
    if (args.length > 1) throw new Error(t('usage: bundsh desktop --install', '用法：bundsh desktop --install'))
    const icon = installIcon(home, window)
    console.log(t(`Created ${icon}`, `已创建 ${icon}`))
    return 0
  }
  // An update of Node or bundsh can move every path that the icon holds.
  if (hasIcon(home)) installIcon(home, window)
  return start(window, home, ['--launch', writeLaunchFile(home), ...args])
}

/** What stays behind, because it is not in our directory. */
const LEFT_BEHIND: Partial<Record<NodeJS.Platform, [en: string, zh: string]>> = {
  darwin: [`If you used Computer Use, macOS keeps its permissions. Remove them in System Settings > Privacy & Security.
If you used "bundsh desktop", its web view keeps a cache and cookies in the WebKit, Caches and HTTPStorages folders of ~/Library, under io.github.whit3rabbit.bundsh.`,
`如果你用过 Computer Use，macOS 会保留它的权限。请在系统设置 > 隐私与安全性中移除。
如果你用过 bundsh desktop，它的网页视图会在 ~/Library 的 WebKit、Caches 和 HTTPStorages 文件夹中留下缓存和 Cookie，位于 io.github.whit3rabbit.bundsh 之下。`],
  linux: ['If you used "bundsh desktop", its web view keeps a cache and cookies in ~/.local/share/ai.deepseek.harness.bun, which the dsh-bun app uses too.',
    '如果你用过 bundsh desktop，它的网页视图会在 ~/.local/share/ai.deepseek.harness.bun 中留下缓存和 Cookie，dsh-bun 应用也会使用这个目录。'],
  win32: [`The sandbox leaves its permission entries on the folders that bundsh worked in.
If you used "bundsh desktop", its web view keeps a cache and cookies in %LOCALAPPDATA%\\ai.deepseek.harness.bun, which the dsh-bun app uses too.`,
`沙盒会在 bundsh 工作过的文件夹上留下它的权限条目。
如果你用过 bundsh desktop，它的网页视图会在 %LOCALAPPDATA%\\ai.deepseek.harness.bun 中留下缓存和 Cookie，dsh-bun 应用也会使用这个目录。`],
}

function uninstall(home: string, options: string[]): void {
  const unknown = options.find(option => !['--purge', '--yes'].includes(option))
  if (unknown !== undefined) throw new Error(t('usage: bundsh uninstall [--purge [--yes]]', '用法：bundsh uninstall [--purge [--yes]]'))
  if (options.includes('--purge')) {
    const entries = purgeable(home)
    if (entries.length > 0) {
      console.error(t(`This deletes ${home} for good, with your sessions, settings, API keys and own skills:\n  ${entries.join('\n  ')}\nQuit bundsh first if it is running.`,
        `这会永久删除 ${home}，包括你的会话、设置、API 密钥和自己的技能：\n  ${entries.join('\n  ')}\n如果 bundsh 正在运行，请先退出。`))
      if (!options.includes('--yes')) {
        if (!process.stdin.isTTY) throw new Error(t('add --yes to confirm. Nothing was deleted', '请加上 --yes 以确认。没有删除任何内容'))
        if (prompt(t('Type "delete" to confirm:', '请输入 delete 以确认：')) !== 'delete') throw new Error(t('nothing was deleted', '没有删除任何内容'))
      }
      purge(home)
    }
    // Also when the directory is gone already.
    removeIcon(home)
    console.error(t(`Deleted ${home}`, `已删除 ${home}`))
  } else {
    const kept = removeInstallation(home)
    if (kept !== undefined) console.error(t(`${kept} is a link or a file that bundsh did not make, so it was left alone, with any engine that it points to. Delete it yourself if you want to.`,
      `${kept} 是 bundsh 并未创建的链接或文件，因此原样保留，它指向的引擎也一并保留。想删就自己动手。`))
    if (existsSync(home)) console.error(t(`Your sessions, settings and keys are still in ${home}. To delete them too: bundsh uninstall --purge`,
      `你的会话、设置和密钥仍在 ${home} 中。要一并删除，请运行：bundsh uninstall --purge`))
  }
  const left = LEFT_BEHIND[process.platform]
  if (left) console.error(t(left[0], left[1]))
  // Not done here: this program runs from that package, and Windows does not delete a program that runs.
  if (packagedEngine()) console.error(t(`To remove the program: ${removeCommand()}`, `要移除程序本身，请运行：${removeCommand()}`))
}

/** What to name in a bug report. It starts nothing, so it also works when the engine is missing or broken. */
function versionText(): string {
  const override = process.env.BUNDSH_DSH_BIN?.trim()
  return `bundsh ${manifest.version}\nengine ${override ? `${resolve(override)}, from BUNDSH_DSH_BIN instead of ${upstream.tag}` : upstream.tag}\n`
}

async function main(args: string[]): Promise<number> {
  if (['--version', '-V', 'version'].includes(args[0] ?? '')) {
    process.stdout.write(versionText())
    return 0
  }
  const home = bundshHome()
  if (args[0] === 'help' || args[0] === 'desktop' && ['--help', '-h'].includes(args[1] ?? '')) {
    process.stdout.write(HELP)
    return 0
  }
  if (args[0] === 'setup') {
    await setup(home)
    return 0
  }
  if (args[0] === 'uninstall') {
    uninstall(home, args.slice(1))
    return 0
  }
  // An error, so that a script does not take the answer for an update.
  if (args[0] === 'update') throw new Error(t(`this command updates nothing itself. Quit bundsh if it is running, then run:\n${updateCommand(packagedEngine() !== undefined)}`,
    `这个命令本身不执行更新。如果 bundsh 正在运行，请先退出，然后运行：\n${updateCommand(packagedEngine() !== undefined)}`))
  // The Web UI takes options only, and would complain about a number of arguments. An option can have a value, so only the first counts.
  if (args[0] !== undefined && !args[0].startsWith('-') && !['desktop', 'plugin'].includes(args[0])) throw new Error(t(`unknown command "${args[0]}". Run: bundsh help`,
    `未知命令“${args[0]}”。请运行：bundsh help`))
  const engine = findEngine(home)
  if (!engine) {
    console.error(hasOtherEngine(home)
      ? t('This bundsh needs a newer engine. Run: bundsh setup', '这个 bundsh 需要更新的引擎。请运行：bundsh setup')
      : t('The dsh-bun engine is not installed. Run: bundsh setup', '尚未安装 dsh-bun 引擎。请运行：bundsh setup'))
    return 1
  }
  if (args[0] === 'desktop') return desktop(home, args.slice(1))
  const isNew = prepareProfile(home)
  forgetMerged(home)
  if (isNew && args[0] !== 'plugin') console.error(pluginHint())
  if (args[0] !== 'plugin') return start(engine, home, ['--profile', PROFILE, ...args])
  return await plugin(engine, home, args.slice(1)) ?? start(engine, home, ['plugin', '--profile', PROFILE, ...args.slice(1)])
}

try {
  process.exitCode = await main(process.argv.slice(2))
} catch (error) {
  console.error(`bundsh: ${error instanceof Error ? error.message : String(error)}`)
  process.exitCode = 1
}
