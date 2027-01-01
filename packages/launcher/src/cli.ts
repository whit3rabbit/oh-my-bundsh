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
`, {
  zh: `用法：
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
`,
  ja: `使い方：
  bundsh setup                    エンジンをダウンロードします。Git クローンで実行するときだけ必要です。npm で bundsh を
                                  入れるとエンジンも一緒に入ります
  bundsh [引数...]                エージェントの Web UI を起動します（bundsh --help でオプション一覧）
  bundsh desktop [引数...]        同じものを、ブラウザではなく専用のウィンドウで開きます
  bundsh desktop --install        ウィンドウを開くアイコンを追加します：~/Applications、スタートメニュー、アプリメニュー
  bundsh plugin list              bundsh 同梱のプラグインを表示します
  bundsh plugin enable <名前>     そのうちの 1 つをオンにします
  bundsh plugin disable <名前>    そのうちの 1 つをオフにします
  bundsh plugin <引数>            自分のプラグインを管理します。例：bundsh plugin add <パッケージ>
  bundsh uninstall [--purge]      bundsh がこのコンピューターに書き込んだものを削除します。--purge を付けない限り、
                                  セッション、設定、鍵は残ります
  bundsh version                  バグ報告のために bundsh とエンジンのバージョンを表示します。--version も同じ
  bundsh help                     このテキストを表示します

環境変数：
  BUNDSH_HOME         状態ディレクトリ（既定値 ~/.bundsh）
  BUNDSH_DSH_BIN      固定版の代わりに、この dsh-bun 実行ファイルを使います
  BUNDSH_DESKTOP_BIN  bundsh desktop がこのウィンドウを使います
`,
  es: `Uso:
  bundsh setup                    descarga el motor; solo hace falta en un clon: npm lo instala junto con bundsh
  bundsh [args...]                arranca la interfaz web del agente (bundsh --help lista sus opciones)
  bundsh desktop [args...]        lo mismo en una ventana propia en vez del navegador
  bundsh desktop --install        añade un icono que abre la ventana: en ~/Applications, el menú Inicio o el menú de apps
  bundsh plugin list              muestra los plugins que vienen con bundsh
  bundsh plugin enable <nombre>   activa uno de ellos
  bundsh plugin disable <nombre>  desactiva uno de ellos
  bundsh plugin <args>            gestiona tus propios plugins, por ejemplo: bundsh plugin add <paquete>
  bundsh uninstall [--purge]      quita lo que bundsh escribió en este ordenador. Conserva tus sesiones, ajustes y
                                  claves, salvo que añadas --purge
  bundsh version                  muestra la versión de bundsh y de su motor, para un informe de fallos. También --version
  bundsh help                     muestra este texto

Entorno:
  BUNDSH_HOME         directorio de estado (por omisión ~/.bundsh)
  BUNDSH_DSH_BIN      usa este ejecutable dsh-bun en vez del fijado
  BUNDSH_DESKTOP_BIN  bundsh desktop usa esta ventana
`,
})

/** Install the pinned engine. Safe to repeat: it downloads nothing when that release is there. */
async function setup(home: string): Promise<void> {
  const installed = packagedEngine() ?? installedEngine(home)
  if (installed) {
    console.error(t(`Already installed: ${installed}`, {
      zh: `已安装：${installed}`,
      ja: `インストール済み：${installed}`,
      es: `Ya está instalado: ${installed}`,
    }))
    return
  }
  console.error(t(`Downloading ${releaseUrl}`, {
    zh: `正在下载 ${releaseUrl}`,
    ja: `ダウンロード中 ${releaseUrl}`,
    es: `Descargando ${releaseUrl}`,
  }))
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
  console.error(t(`Installed ${engine}`, {
    zh: `已安装 ${engine}`,
    ja: `インストールしました ${engine}`,
    es: `Instalado ${engine}`,
  }))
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
  if (name === undefined || rest.length > 0) throw new Error(t(`usage: bundsh plugin ${command} <name>`, {
    zh: `用法：bundsh plugin ${command} <名称>`,
    ja: `使い方：bundsh plugin ${command} <名前>`,
    es: `uso: bundsh plugin ${command} <nombre>`,
  }))
  const changed = await setPlugin(engine, home, name, command === 'enable')
  const state = command === 'enable' ? 'on' : 'off'
  // Under Bun the engine does not reload its configuration while it runs.
  console.log(changed
    ? t(`${name} is now ${state}. Restart bundsh if it is running.`, {
      zh: command === 'enable' ? `${name} 已开启。如果 bundsh 正在运行，请重启它。` : `${name} 已关闭。如果 bundsh 正在运行，请重启它。`,
      ja: command === 'enable' ? `${name} をオンにしました。bundsh が動いている場合は再起動してください。` : `${name} をオフにしました。bundsh が動いている場合は再起動してください。`,
      es: command === 'enable' ? `${name} está activado. Reinicia bundsh si está en marcha.` : `${name} está desactivado. Reinicia bundsh si está en marcha.`,
    })
    : t(`${name} is already ${state}`, {
      zh: command === 'enable' ? `${name} 本来就是开启的` : `${name} 本来就是关闭的`,
      ja: command === 'enable' ? `${name} はすでにオンです` : `${name} はすでにオフです`,
      es: command === 'enable' ? `${name} ya estaba activado` : `${name} ya estaba desactivado`,
    }))
  if (command === 'enable') for (const line of programsOf(name)) console.log(line)
  return 0
}

async function desktop(home: string, args: string[]): Promise<number> {
  const window = findDesktop()
  checkLibraries(window)
  if (args[0] === '--install') {
    if (args.length > 1) throw new Error(t('usage: bundsh desktop --install', {
      zh: '用法：bundsh desktop --install',
      ja: '使い方：bundsh desktop --install',
      es: 'uso: bundsh desktop --install',
    }))
    const icon = installIcon(home, window)
    console.log(t(`Created ${icon}`, {
      zh: `已创建 ${icon}`,
      ja: `作成しました ${icon}`,
      es: `Creado ${icon}`,
    }))
    return 0
  }
  // An update of Node or bundsh can move every path that the icon holds.
  if (hasIcon(home)) installIcon(home, window)
  return start(window, home, ['--launch', writeLaunchFile(home), ...args])
}

/** What stays behind, because it is not in our directory. */
const LEFT_BEHIND: Partial<Record<NodeJS.Platform, { en: string; zh: string; ja: string; es: string }>> = {
  darwin: {
    en: `If you used Computer Use, macOS keeps its permissions. Remove them in System Settings > Privacy & Security.
If you used "bundsh desktop", its web view keeps a cache and cookies in the WebKit, Caches and HTTPStorages folders of ~/Library, under io.github.whit3rabbit.bundsh.`,
    zh: `如果你用过 Computer Use，macOS 会保留它的权限。请在系统设置 > 隐私与安全性中移除。
如果你用过 bundsh desktop，它的网页视图会在 ~/Library 的 WebKit、Caches 和 HTTPStorages 文件夹中留下缓存和 Cookie，位于 io.github.whit3rabbit.bundsh 之下。`,
    ja: `Computer Use を使った場合、macOS はその権限を保持します。システム設定 > プライバシーとセキュリティで取り消してください。
bundsh desktop を使った場合、そのウェブビューは ~/Library の WebKit、Caches、HTTPStorages フォルダー（io.github.whit3rabbit.bundsh の下）にキャッシュと Cookie を残します。`,
    es: `Si usaste Computer Use, macOS conserva sus permisos. Quítalos en Ajustes del sistema > Privacidad y seguridad.
Si usaste bundsh desktop, su vista web guarda una caché y cookies en las carpetas WebKit, Caches y HTTPStorages de ~/Library, bajo io.github.whit3rabbit.bundsh.`,
  },
  linux: {
    en: 'If you used "bundsh desktop", its web view keeps a cache and cookies in ~/.local/share/ai.deepseek.harness.bun, which the dsh-bun app uses too.',
    zh: '如果你用过 bundsh desktop，它的网页视图会在 ~/.local/share/ai.deepseek.harness.bun 中留下缓存和 Cookie，dsh-bun 应用也会使用这个目录。',
    ja: 'bundsh desktop を使った場合、そのウェブビューは ~/.local/share/ai.deepseek.harness.bun にキャッシュと Cookie を残します。dsh-bun アプリもこのディレクトリを使います。',
    es: 'Si usaste bundsh desktop, su vista web guarda una caché y cookies en ~/.local/share/ai.deepseek.harness.bun, que la app dsh-bun también usa.',
  },
  win32: {
    en: `The sandbox leaves its permission entries on the folders that bundsh worked in.
If you used "bundsh desktop", its web view keeps a cache and cookies in %LOCALAPPDATA%\\ai.deepseek.harness.bun, which the dsh-bun app uses too.`,
    zh: `沙盒会在 bundsh 工作过的文件夹上留下它的权限条目。
如果你用过 bundsh desktop，它的网页视图会在 %LOCALAPPDATA%\\ai.deepseek.harness.bun 中留下缓存和 Cookie，dsh-bun 应用也会使用这个目录。`,
    ja: `サンドボックスは、bundsh が作業したフォルダーにその権限エントリを残します。
bundsh desktop を使った場合、そのウェブビューは %LOCALAPPDATA%\\ai.deepseek.harness.bun にキャッシュと Cookie を残します。dsh-bun アプリもこのディレクトリを使います。`,
    es: `El sandbox deja sus entradas de permisos en las carpetas donde bundsh trabajó.
Si usaste bundsh desktop, su vista web guarda una caché y cookies en %LOCALAPPDATA%\\ai.deepseek.harness.bun, que la app dsh-bun también usa.`,
  },
}

function uninstall(home: string, options: string[]): void {
  const unknown = options.find(option => !['--purge', '--yes'].includes(option))
  if (unknown !== undefined) throw new Error(t('usage: bundsh uninstall [--purge [--yes]]', {
    zh: '用法：bundsh uninstall [--purge [--yes]]',
    ja: '使い方：bundsh uninstall [--purge [--yes]]',
    es: 'uso: bundsh uninstall [--purge [--yes]]',
  }))
  if (options.includes('--purge')) {
    const entries = purgeable(home)
    if (entries.length > 0) {
      console.error(t(`This deletes ${home} for good, with your sessions, settings, API keys and own skills:\n  ${entries.join('\n  ')}\nQuit bundsh first if it is running.`, {
        zh: `这会永久删除 ${home}，包括你的会话、设置、API 密钥和自己的技能：\n  ${entries.join('\n  ')}\n如果 bundsh 正在运行，请先退出。`,
        ja: `この操作は ${home} を、セッション、設定、API キー、自分のスキルごと完全に削除します：\n  ${entries.join('\n  ')}\nbundsh が動いている場合は先に終了してください。`,
        es: `Esto borra ${home} para siempre, con tus sesiones, ajustes, claves de API y habilidades propias:\n  ${entries.join('\n  ')}\nCierra bundsh primero si está en marcha.`,
      }))
      if (!options.includes('--yes')) {
        if (!process.stdin.isTTY) throw new Error(t('add --yes to confirm. Nothing was deleted', {
          zh: '请加上 --yes 以确认。没有删除任何内容',
          ja: '確認するには --yes を付けてください。何も削除していません',
          es: 'añade --yes para confirmar. No se ha borrado nada',
        }))
        if (prompt(t('Type "delete" to confirm:', {
          zh: '请输入 delete 以确认：',
          ja: '確認のため delete と入力してください：',
          es: 'escribe "delete" para confirmar:',
        })) !== 'delete') throw new Error(t('nothing was deleted', {
          zh: '没有删除任何内容',
          ja: '何も削除していません',
          es: 'no se ha borrado nada',
        }))
      }
      purge(home)
    }
    // Also when the directory is gone already.
    removeIcon(home)
    console.error(t(`Deleted ${home}`, {
      zh: `已删除 ${home}`,
      ja: `${home} を削除しました`,
      es: `Se ha borrado ${home}`,
    }))
  } else {
    const kept = removeInstallation(home)
    if (kept !== undefined) console.error(t(`${kept} is a link or a file that bundsh did not make, so it was left alone, with any engine that it points to. Delete it yourself if you want to.`, {
      zh: `${kept} 是 bundsh 并未创建的链接或文件，因此原样保留，它指向的引擎也一并保留。想删就自己动手。`,
      ja: `${kept} は bundsh が作ったものではないリンクまたはファイルのため、そのまま残し、指し先のエンジンも残してあります。削除したければ手動で行ってください。`,
      es: `${kept} es un enlace o un archivo que bundsh no creó, así que se ha dejado tal cual, con el motor al que apunte. Bórralo tú si quieres.`,
    }))
    if (existsSync(home)) console.error(t(`Your sessions, settings and keys are still in ${home}. To delete them too: bundsh uninstall --purge`, {
      zh: `你的会话、设置和密钥仍在 ${home} 中。要一并删除，请运行：bundsh uninstall --purge`,
      ja: `セッション、設定、鍵は ${home} に残っています。それらも削除するには：bundsh uninstall --purge`,
      es: `Tus sesiones, ajustes y claves siguen en ${home}. Para borrarlos también: bundsh uninstall --purge`,
    }))
  }
  const left = LEFT_BEHIND[process.platform]
  if (left) console.error(t(left.en, left))
  // Not done here: this program runs from that package, and Windows does not delete a program that runs.
  if (packagedEngine()) console.error(t(`To remove the program: ${removeCommand()}`, {
    zh: `要移除程序本身，请运行：${removeCommand()}`,
    ja: `プログラム自体を削除するには：${removeCommand()}`,
    es: `Para quitar el programa: ${removeCommand()}`,
  }))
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
  if (args[0] === 'update') throw new Error(t(`this command updates nothing itself. Quit bundsh if it is running, then run:\n${updateCommand(packagedEngine() !== undefined)}`, {
    zh: `这个命令本身不执行更新。如果 bundsh 正在运行，请先退出，然后运行：\n${updateCommand(packagedEngine() !== undefined)}`,
    ja: `このコマンド自体は何も更新しません。bundsh が動いている場合は終了してから、次を実行してください：\n${updateCommand(packagedEngine() !== undefined)}`,
    es: `este comando no actualiza nada por sí mismo. Cierra bundsh si está en marcha, y luego ejecuta:\n${updateCommand(packagedEngine() !== undefined)}`,
  }))
  // The Web UI takes options only, and would complain about a number of arguments. An option can have a value, so only the first counts.
  if (args[0] !== undefined && !args[0].startsWith('-') && !['desktop', 'plugin'].includes(args[0])) throw new Error(t(`unknown command "${args[0]}". Run: bundsh help`, {
    zh: `未知命令“${args[0]}”。请运行：bundsh help`,
    ja: `不明なコマンド「${args[0]}」。bundsh help を実行してください`,
    es: `orden desconocida "${args[0]}". Ejecuta: bundsh help`,
  }))
  const engine = findEngine(home)
  if (!engine) {
    console.error(hasOtherEngine(home)
      ? t('This bundsh needs a newer engine. Run: bundsh setup', {
        zh: '这个 bundsh 需要更新的引擎。请运行：bundsh setup',
        ja: 'この bundsh には、より新しいエンジンが必要です。bundsh setup を実行してください',
        es: 'Este bundsh necesita un motor más nuevo. Ejecuta: bundsh setup',
      })
      : t('The dsh-bun engine is not installed. Run: bundsh setup', {
        zh: '尚未安装 dsh-bun 引擎。请运行：bundsh setup',
        ja: 'dsh-bun エンジンがインストールされていません。bundsh setup を実行してください',
        es: 'El motor dsh-bun no está instalado. Ejecuta: bundsh setup',
      }))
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
