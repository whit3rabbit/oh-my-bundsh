/** `bundsh desktop`: the engine's window around this launcher, and the icon that opens it. */
import { spawnSync } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import upstream from '../upstream.json' with { type: 'json' }
import { save } from './profile.ts'

const TITLE = 'Oh My BunDSH'
const platform = `${process.platform}-${process.arch}`
const PROGRAM: Partial<Record<NodeJS.Platform, string>> = { darwin: `${TITLE}.app/Contents/MacOS/dsh-desktop`, win32: 'dsh-desktop.exe' }

/** The window's executable. BUNDSH_DESKTOP_BIN names another one, since a clone has none. Throws with the reason if there is none. */
export function findDesktop(from = import.meta.dir): string {
  const override = process.env.BUNDSH_DESKTOP_BIN?.trim()
  if (override) {
    if (!existsSync(override)) throw new Error(`BUNDSH_DESKTOP_BIN names a missing file: ${resolve(override)}`)
    return resolve(override)
  }
  const supported = Object.entries(upstream.platforms).filter(([, value]) => 'desktop' in value).map(([name]) => name)
  if (!supported.includes(platform)) throw new Error(`there is no desktop window for ${platform}. Supported: ${supported.join(', ') || 'none yet'}. Start bundsh without "desktop" to use it in the browser`)
  const name = `@bundsh/desktop-${platform}`
  try {
    return join(dirname(Bun.resolveSync(`${name}/package.json`, from)), PROGRAM[process.platform] ?? 'dsh-desktop')
  } catch {
    throw new Error(`${name} is not installed. npm install -g bundsh --include=optional adds it. In a clone, set BUNDSH_DESKTOP_BIN`)
  }
}

/** Throws when the system's web view is missing. Linux would only name a library that nobody recognizes. */
export function checkLibraries(window: string): void {
  if (process.platform !== 'linux') return
  const missing = [...(spawnSync('/usr/bin/ldd', [window], { encoding: 'utf8' }).stdout ?? '').matchAll(/^\s*(\S+) => not found/gmu)].map(([, name]) => name)
  if (missing.length === 0) return
  throw new Error(`the window needs WebKitGTK 4.1, which npm cannot install. Missing: ${missing.join(', ')}
  Debian, Ubuntu: sudo apt install libwebkit2gtk-4.1-0
  Fedora:         sudo dnf install webkit2gtk4.1`)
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
  if (existsSync(icon) && !hasIcon(home)) throw new Error(`${icon} belongs to something else, or to a bundsh with another BUNDSH_HOME. Move it away first`)
  const file = writeLaunchFile(home)
  if (process.platform === 'darwin') {
    const app = resolve(window, '../../..')
    if (!existsSync(join(app, 'Contents/Info.plist'))) throw new Error(`${window} is not inside a Mac app, which the icon is a copy of`)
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
    if (status !== 0) throw new Error(`Windows did not create the shortcut: ${stderr}`)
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
