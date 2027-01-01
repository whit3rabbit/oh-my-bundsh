/** What a plugin uses that the user has to install, from `bundsh.programs` in its `package.json`. */
import { spawnSync } from 'node:child_process'
import { accessSync, constants, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { delimiter, isAbsolute, join } from 'node:path'
import { t } from './locale.ts'

export interface Program { command: string; purpose: string; page: string }

// These are the lists of the pinned engine, in `browser-cdp/src/executable.ts`. With more, this would report a browser that
// the agent then cannot find. `tests/browser.test.ts` compares them.
const MAC_APPS = [
  ['Google Chrome', 'Google Chrome'], ['Google Chrome Beta', 'Google Chrome Beta'], ['Google Chrome Canary', 'Google Chrome Canary'],
  ['Chromium', 'Chromium'], ['Microsoft Edge', 'Microsoft Edge'], ['Brave Browser', 'Brave Browser'],
  ['Vivaldi', 'Vivaldi'], ['Arc', 'Arc'],
] as const

const WINDOWS_PATHS = [
  ['Google', 'Chrome', 'Application', 'chrome.exe'], ['Microsoft', 'Edge', 'Application', 'msedge.exe'],
  ['BraveSoftware', 'Brave-Browser', 'Application', 'brave.exe'], ['Chromium', 'Application', 'chrome.exe'],
] as const

const UNIX_COMMANDS = [
  'google-chrome-stable', 'google-chrome', 'chromium', 'chromium-browser', 'microsoft-edge-stable', 'microsoft-edge',
  'brave-browser', 'brave', 'vivaldi-stable', 'vivaldi',
  'com.google.Chrome', 'org.chromium.Chromium', 'com.brave.Browser', 'com.microsoft.Edge',
  'chromium-headless-shell',
] as const

function isExecutableFile(path: string): boolean {
  try {
    accessSync(path, constants.X_OK)
    return statSync(path).isFile()
  } catch {
    return false
  }
}

/** Only looks for it. A Mac has `/usr/bin/git` also without Git, and starting that one would open an installer. */
function installed(command: string): boolean {
  const file = Bun.which(command)
  if (file === '/usr/bin/git' && process.platform === 'darwin') return spawnSync('/usr/bin/xcode-select', ['-p'], { stdio: 'ignore' }).status === 0
  return file !== null
}

/** Read-only check for an installed Chromium-based browser, ignoring relative PATH entries and CWD. */
export function findInstalledBrowser(
  env: Readonly<Record<string, string | undefined>> = process.env,
  platform: NodeJS.Platform = process.platform,
  home: string = homedir(),
  has: (path: string) => boolean = isExecutableFile,
): string | undefined {
  const candidates = platform === 'darwin'
    ? ['/Applications', join(home, 'Applications')].flatMap(root =>
      MAC_APPS.map(([app, binary]) => join(root, `${app}.app`, 'Contents', 'MacOS', binary)))
    : platform === 'win32'
      ? [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA]
        .filter((root): root is string => root !== undefined && isAbsolute(root))
        .flatMap(root => WINDOWS_PATHS.map(parts => join(root, ...parts)))
      : UNIX_COMMANDS.flatMap(command => [
        '/usr/bin', '/usr/local/bin', '/snap/bin',
        '/var/lib/flatpak/exports/bin', join(home, '.local', 'share', 'flatpak', 'exports', 'bin'),
        ...(env.PATH ?? '').split(delimiter).filter(entry => isAbsolute(entry)),
      ].map(dir => join(dir, command)))
  return candidates.find(candidate => has(candidate))
}

/** Lines to print after the built-in browser was turned on. */
export function browserProgramLines(found: string | null = findInstalledBrowser() ?? null): string[] {
  return [
    t('It uses a Chromium-based browser that you install yourself:', {
      zh: '它使用的 Chromium 内核浏览器需要你自己安装：',
      ja: '自分でインストールする Chromium 系ブラウザーを使います：',
      es: 'Usa un navegador basado en Chromium que tú mismo instalas:',
      fr: 'Il utilise un navigateur à base de Chromium que vous installez vous-même :',
      de: 'Es benutzt einen Chromium-basierten Browser, den du selbst installierst:',
      ru: 'Он использует браузер на основе Chromium, который вы устанавливаете сами:',
      pt: 'Ele usa um navegador baseado em Chromium que você mesmo instala:',
    }),
    found !== null
      ? t(`  browser  found (${found})`, {
        zh: `  browser  已找到（${found}）`,
        ja: `  browser  見つかりました（${found}）`,
        es: `  browser  encontrado (${found})`,
        fr: `  browser  trouvé (${found})`,
        de: `  browser  gefunden (${found})`,
        ru: `  browser  найден (${found})`,
        pt: `  browser  encontrado (${found})`,
      })
      : t('  browser  not found. Install Chrome, Edge, Brave or Chromium, or set the path of one in Plugins > Browser > Settings', {
        zh: '  browser  未找到。请安装 Chrome、Edge、Brave 或 Chromium，或在插件 > 浏览器 > 设置中填入它的路径',
        ja: '  browser  見つかりません。Chrome、Edge、Brave、Chromium のいずれかをインストールするか、プラグイン > ブラウザ > 設定でパスを指定してください',
        es: '  browser  no encontrado. Instala Chrome, Edge, Brave o Chromium, o pon la ruta de uno en Complementos > Navegador > Ajustes',
        fr: '  browser  introuvable. Installez Chrome, Edge, Brave ou Chromium, ou indiquez le chemin de l’un d’eux dans Plugins > Navigateur > Paramètres',
        de: '  browser  nicht gefunden. Installiere Chrome, Edge, Brave oder Chromium, oder setze den Pfad eines davon in Plugins > Browser > Einstellungen',
        ru: '  browser  не найден. Установите Chrome, Edge, Brave или Chromium или укажите путь к одному из них в «Плагины > Браузер > Настройки»',
        pt: '  browser  não encontrado. Instale Chrome, Edge, Brave ou Chromium, ou defina o caminho de um deles em Plug-ins > Navegador > Configurações',
      }),
  ]
}

/** Lines to print after a plugin was turned on. */
export function programLines(programs: readonly Program[], has = installed): string[] {
  if (programs.length === 0) return []
  const width = Math.max(...programs.map(({ command }) => command.length))
  const [head, found, missing] = [
    t('It uses programs that you install yourself:', {
      zh: '它使用的程序需要你自己安装：',
      ja: '自分でインストールするプログラムを使います：',
      es: 'Usa programas que tú mismo instalas:',
      fr: 'Il utilise des programmes que vous installez vous-même :',
      de: 'Es benutzt Programme, die du selbst installierst:',
      ru: 'Он использует программы, которые вы устанавливаете сами:',
      pt: 'Ele usa programas que você mesmo instala:',
    }),
    t('found', {
      zh: '已找到',
      ja: '見つかりました',
      es: 'encontrado',
      fr: 'trouvé',
      de: 'gefunden',
      ru: 'найден',
      pt: 'encontrado',
    }),
    t('not found, see', {
      zh: '未找到，见',
      ja: '見つかりません。次を参照：',
      es: 'no encontrado, ver',
      fr: 'introuvable, voir',
      de: 'nicht gefunden, siehe',
      ru: 'не найден, см.',
      pt: 'não encontrado, ver',
    }),
  ]
  return [head, ...programs.map(({ command, purpose, page }) =>
    `  ${command.padEnd(width)}  ${purpose}: ${has(command) ? found : `${missing} ${page}`}`)]
}
