/** `bundsh desktop`: the engine's window around this launcher, and the icon that opens it. */
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import upstream from '../upstream.json' with { type: 'json' }
import { t } from './locale.ts'
import { save } from './profile.ts'

const TITLE = 'Oh My BunDSH'
const platform = `${process.platform}-${process.arch}`
const PROGRAM: Partial<Record<NodeJS.Platform, string>> = { darwin: `${TITLE}.app/Contents/MacOS/dsh-desktop`, win32: 'dsh-desktop.exe' }

/** The window's executable. BUNDSH_DESKTOP_BIN names another one, since a clone has none. Throws with the reason if there is none. */
export function findDesktop(from = import.meta.dir): string {
  const override = process.env.BUNDSH_DESKTOP_BIN?.trim()
  if (override) {
    if (!existsSync(override)) throw new Error(t(`BUNDSH_DESKTOP_BIN names a missing file: ${resolve(override)}`, {
      zh: `BUNDSH_DESKTOP_BIN 指向的文件不存在：${resolve(override)}`,
      ja: `BUNDSH_DESKTOP_BIN が指すファイルがありません：${resolve(override)}`,
      es: `BUNDSH_DESKTOP_BIN apunta a un archivo que no existe: ${resolve(override)}`,
      fr: `BUNDSH_DESKTOP_BIN désigne un fichier qui n’existe pas : ${resolve(override)}`,
      de: `BUNDSH_DESKTOP_BIN nennt eine Datei, die es nicht gibt: ${resolve(override)}`,
      ru: `BUNDSH_DESKTOP_BIN указывает на файл, которого нет: ${resolve(override)}`,
      pt: `BUNDSH_DESKTOP_BIN aponta para um arquivo que não existe: ${resolve(override)}`,
    }))
    return resolve(override)
  }
  const supported = Object.entries(upstream.platforms).filter(([, value]) => 'desktop' in value).map(([name]) => name)
  if (!supported.includes(platform)) throw new Error(t(`there is no desktop window for ${platform}. Supported: ${supported.join(', ') || '-'}. Start bundsh without "desktop" to use it in the browser`, {
    zh: `没有适用于 ${platform} 的桌面窗口。支持：${supported.join(', ') || '-'}。启动 bundsh 时不加 desktop，即可在浏览器中使用`,
    ja: `${platform} 用のデスクトップウィンドウはありません。対応：${supported.join(', ') || '-'}。desktop を付けずに bundsh を起動すると、ブラウザーで使えます`,
    es: `no hay ventana de escritorio para ${platform}. Compatibles: ${supported.join(', ') || '-'}. Inicia bundsh sin "desktop" para usarlo en el navegador`,
    fr: `il n’y a pas de fenêtre de bureau pour ${platform}. Pris en charge : ${supported.join(', ') || '-'}. Lancez bundsh sans « desktop » pour l’utiliser dans le navigateur`,
    de: `es gibt kein Desktop-Fenster für ${platform}. Unterstützt: ${supported.join(', ') || '-'}. Starte bundsh ohne „desktop“, um es im Browser zu benutzen`,
    ru: `для ${platform} нет отдельного окна. Поддерживаются: ${supported.join(', ') || '-'}. Запустите bundsh без «desktop», чтобы работать в браузере`,
    pt: `não há janela de desktop para ${platform}. Compatíveis: ${supported.join(', ') || '-'}. Inicie o bundsh sem "desktop" para usá-lo no navegador`,
  }))
  const name = `@bundsh/desktop-${platform}`
  try {
    return join(dirname(Bun.resolveSync(`${name}/package.json`, from)), PROGRAM[process.platform] ?? 'dsh-desktop')
  } catch {
    throw new Error(t(`${name} is not installed. npm install -g bundsh --include=optional adds it. In a clone, set BUNDSH_DESKTOP_BIN`, {
      zh: `未安装 ${name}。运行 npm install -g bundsh --include=optional 可以添加它。在克隆的仓库中，请设置 BUNDSH_DESKTOP_BIN`,
      ja: `${name} がインストールされていません。npm install -g bundsh --include=optional で追加できます。クローンでは BUNDSH_DESKTOP_BIN を設定してください`,
      es: `${name} no está instalado. npm install -g bundsh --include=optional lo añade. En un clon, define BUNDSH_DESKTOP_BIN`,
      fr: `${name} n’est pas installé. npm install -g bundsh --include=optional l’ajoute. Dans un clone, définissez BUNDSH_DESKTOP_BIN`,
      de: `${name} ist nicht installiert. npm install -g bundsh --include=optional fügt es hinzu. Setze in einem Klon BUNDSH_DESKTOP_BIN`,
      ru: `${name} не установлен. Его добавит npm install -g bundsh --include=optional. В клоне задайте BUNDSH_DESKTOP_BIN`,
      pt: `${name} não está instalado. npm install -g bundsh --include=optional o adiciona. Em um clone, defina BUNDSH_DESKTOP_BIN`,
    }))
  }
}

/** Throws when the system's web view is missing. Linux would only name a library that nobody recognizes. */
export function checkLibraries(window: string): void {
  if (process.platform !== 'linux') return
  const missing = [...(spawnSync('/usr/bin/ldd', [window], { encoding: 'utf8' }).stdout ?? '').matchAll(/^\s*(\S+) => not found/gmu)].map(([, name]) => name)
  if (missing.length === 0) return
  throw new Error(t(`the window needs WebKitGTK 4.1, which npm cannot install. Missing: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`, {
    zh: `窗口需要 WebKitGTK 4.1，npm 无法安装它。缺少：${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    ja: `ウィンドウには WebKitGTK 4.1 が必要ですが、npm ではインストールできません。不足：${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    es: `la ventana necesita WebKitGTK 4.1, que npm no puede instalar. Falta: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    fr: `la fenêtre a besoin de WebKitGTK 4.1, que npm ne peut pas installer. Manquant : ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    de: `das Fenster braucht WebKitGTK 4.1, das npm nicht installieren kann. Es fehlt: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    ru: `окну нужен WebKitGTK 4.1, который npm установить не может. Не хватает: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
    pt: `a janela precisa do WebKitGTK 4.1, que o npm não consegue instalar. Falta: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`,
  }))
}

/** What the window starts: this launcher, so that every start prepares the profile in the same way. */
function launchText(home: string): string {
  const { PATH, BUNDSH_DSH_BIN } = process.env
  return `${JSON.stringify({
    command: [process.execPath, '--no-env-file', `--config=${join(import.meta.dir, '../bin/bunfig.toml')}`, join(import.meta.dir, 'cli.ts')],
    // An icon gets a short PATH from the system, on which the agent finds few of the user's programs. Never add the other
    // variables: they can hold keys, and this is a file.
    env: { BUN_BE_BUN: '1', BUNDSH_HOME: home, ...PATH ? { PATH } : {}, ...BUNDSH_DSH_BIN?.trim() ? { BUNDSH_DSH_BIN: resolve(BUNDSH_DSH_BIN) } : {} },
    title: TITLE,
  }, undefined, 2)}\n`
}

function launchFile(home: string): string {
  return join(home, 'window', 'launch.json')
}

/** Write what the window reads at its start. Returns the file. */
export function writeLaunchFile(home: string): string {
  const file = launchFile(home)
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(dirname(file), { recursive: true })
  save(file, launchText(home))
  return file
}

function iconPath(): string {
  switch (process.platform) {
    case 'darwin': return join(homedir(), 'Applications', `${TITLE}.app`)
    case 'win32': return join(process.env.APPDATA || join(homedir(), 'AppData/Roaming'), 'Microsoft/Windows/Start Menu/Programs', `${TITLE}.lnk`)
    default: return join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'applications/bundsh.desktop')
  }
}

/** Whether the icon is there and opens bundsh with this state directory. Only then may we change or delete it. */
export function hasIcon(home: string): boolean {
  const icon = iconPath()
  try {
    if (process.platform === 'win32') return readFileSync(icon).includes(Buffer.from(launchFile(home), 'utf16le'))
    if (process.platform !== 'darwin') return readFileSync(icon, 'utf8').split('\n').includes(`X-Bundsh-Launch=${launchFile(home)}`)
    const { env } = JSON.parse(readFileSync(join(icon, 'Contents/Resources/launch.json'), 'utf8')) as { env?: { BUNDSH_HOME?: string } }
    return env?.BUNDSH_HOME === home
  } catch {
    return false
  }
}

/** Copy a file unless it is the same. Renamed into place, because the app may be running. */
function copy(from: string, to: string, mode: number): void {
  const target = statSync(to, { throwIfNoEntry: false })
  if (target && target.isFile() && statSync(from).size === target.size && readFileSync(from).equals(readFileSync(to))) return
  mkdirSync(dirname(to), { recursive: true })
  const partial = `${to}.${process.pid}.partial`
  try {
    copyFileSync(from, partial)
    // An installation that belongs to root may be read-only, and copies keep that.
    chmodSync(partial, mode)
    renameSync(partial, to)
  } catch (error) {
    rmSync(partial, { force: true })
    throw error
  }
}

/** One argument of a desktop entry: quoted for its command line, and then escaped as a value of the file. */
export function execArgument(value: string): string {
  return `"${value.replace(/["`$\\]/gu, '\\$&').replaceAll('%', '%%')}"`.replaceAll('\\', '\\\\')
}

/** Create the icon, or bring it up to date after the installation moved. Returns its path. */
export function installIcon(home: string, window: string): string {
  const icon = iconPath()
  if (existsSync(icon) && !hasIcon(home)) throw new Error(t(`${icon} belongs to something else, or to a bundsh with another BUNDSH_HOME. Move it away first`, {
    zh: `${icon} 属于其他程序，或属于使用另一个 BUNDSH_HOME 的 bundsh。请先把它移走`,
    ja: `${icon} は別のもの、または別の BUNDSH_HOME を使う bundsh のものです。先に移動してください`,
    es: `${icon} pertenece a otra cosa, o a un bundsh con otro BUNDSH_HOME. Muévelo primero a otro sitio`,
    fr: `${icon} appartient à autre chose, ou à un bundsh avec un autre BUNDSH_HOME. Déplacez-le d’abord`,
    de: `${icon} gehört zu etwas anderem oder zu einem bundsh mit einem anderen BUNDSH_HOME. Verschiebe es zuerst`,
    ru: `${icon} принадлежит чему-то другому или bundsh с другим BUNDSH_HOME. Сначала переместите его`,
    pt: `${icon} pertence a outra coisa, ou a um bundsh com outro BUNDSH_HOME. Mova-o primeiro para outro lugar`,
  }))
  const file = writeLaunchFile(home)
  if (process.platform === 'darwin') {
    const app = resolve(window, '../../..')
    if (!existsSync(join(app, 'Contents/Info.plist'))) throw new Error(t(`${window} is not inside a Mac app, which the icon is a copy of`, {
      zh: `${window} 不在 Mac 应用中，而图标正是该应用的副本`,
      ja: `${window} は Mac アプリの中にありません。アイコンはそのアプリのコピーです`,
      es: `${window} no está dentro de una app de Mac, de la que el icono es una copia`,
      fr: `${window} n’est pas dans une app Mac, dont l’icône est une copie`,
      de: `${window} liegt nicht in einer Mac-App, von der das Symbol eine Kopie ist`,
      ru: `${window} находится не внутри приложения Mac, копией которого является значок`,
      pt: `${window} não está dentro de um app de Mac, do qual o ícone é uma cópia`,
    }))
    // First, because it marks the app as ours if this is interrupted.
    mkdirSync(join(icon, 'Contents/Resources'), { recursive: true })
    save(join(icon, 'Contents/Resources/launch.json'), launchText(home))
    for (const entry of readdirSync(app, { recursive: true, withFileTypes: true })) {
      if (!entry.isFile()) continue
      const from = join(entry.parentPath, entry.name)
      copy(from, join(icon, from.slice(app.length)), from === window ? 0o755 : 0o644)
    }
    return icon
  }
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const picture = join(dirname(file), name)
  const packaged = join(dirname(window), name)
  if (existsSync(packaged)) copy(packaged, picture, 0o644)
  mkdirSync(dirname(icon), { recursive: true })
  if (process.platform === 'win32') {
    // Starting PowerShell takes about a second, so not at every start of the window.
    if (existsSync(icon) && readFileSync(icon).includes(Buffer.from(window, 'utf16le'))) return icon
    // In variables, because no quoting is safe for every path.
    const { status, stderr } = spawnSync(join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command',
      '$ErrorActionPreference = "Stop"; $s = (New-Object -ComObject WScript.Shell).CreateShortcut($env:BUNDSH_ICON); $s.TargetPath = $env:BUNDSH_WINDOW; $s.Arguments = $env:BUNDSH_ARGS; $s.WorkingDirectory = $env:USERPROFILE; $s.IconLocation = $env:BUNDSH_PICTURE; $s.Save()'], {
      encoding: 'utf8', windowsHide: true,
      env: { ...process.env, BUNDSH_ICON: icon, BUNDSH_WINDOW: window, BUNDSH_ARGS: `--launch "${file}"`, BUNDSH_PICTURE: existsSync(picture) ? picture : window },
    })
    if (status !== 0) throw new Error(t(`Windows did not create the shortcut: ${stderr}`, {
      zh: `Windows 没有创建快捷方式：${stderr}`,
      ja: `Windows がショートカットを作成しませんでした：${stderr}`,
      es: `Windows no creó el acceso directo: ${stderr}`,
      fr: `Windows n’a pas créé le raccourci : ${stderr}`,
      de: `Windows hat die Verknüpfung nicht erstellt: ${stderr}`,
      ru: `Windows не создал ярлык: ${stderr}`,
      pt: `o Windows não criou o atalho: ${stderr}`,
    }))
    return icon
  }
  save(icon, `[Desktop Entry]
Type=Application
Name=${TITLE}
Comment=Coding agent
Exec=${[window, '--launch', file].map(execArgument).join(' ')}
Icon=${picture.replaceAll('\\', '\\\\')}
Terminal=false
Categories=Development;
X-Bundsh-Launch=${file}
`)
  return icon
}

/** Delete the icon if it is ours, and the files it reads. */
export function removeIcon(home: string): void {
  if (hasIcon(home)) rmSync(iconPath(), { recursive: true, force: true })
  const dir = dirname(launchFile(home))
  if (!existsSync(dir)) return
  // By name: BUNDSH_HOME can be any directory, so a folder in it is not ours only because of what it is called.
  for (const name of ['launch.json', 'icon.png', 'icon.ico']) rmSync(join(dir, name), { force: true })
  if (readdirSync(dir).length === 0) rmdirSync(dir)
}
