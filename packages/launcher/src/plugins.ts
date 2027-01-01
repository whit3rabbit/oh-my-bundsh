/** Shows the plugins that ship with bundsh and turns each one on or off for this user. */
import { existsSync, lstatSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { t, language } from './locale.ts'
import { browserProgramLines, programLines, type Program } from './programs.ts'
import { BROWSER_ROW, BUNDLE, PROFILE, profileDir, save as write, separateFlowList, setBrowser } from './profile.ts'

interface Row { id: string; name: string; disabled?: boolean }
export interface Plugin { id: string; short: string; description: string; onByDefault: boolean; on: boolean }

/** The composed configuration, so a change made anywhere, by hand or in the Web UI, is seen. */
async function composed(engine: string, home: string): Promise<string> {
  const child = Bun.spawn([engine, '--profile', PROFILE, '--dump-config'], {
    env: { ...process.env, DSH_HOME: home }, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe',
  })
  const [out, error, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  if (code !== 0) throw new Error(/^error: (.+)$/mu.exec(error)?.[1] ?? t(`the engine could not read the profile (exit ${code})`, {
    zh: `引擎无法读取配置（退出码 ${code}）`,
    ja: `エンジンがプロファイルを読み込めませんでした（終了コード ${code}）`,
    es: `el motor no pudo leer el perfil (código ${code})`,
    fr: `le moteur n’a pas pu lire le profil (code ${code})`,
    de: `die Engine konnte das Profil nicht lesen (Code ${code})`,
    ru: `движок не смог прочитать профиль (код ${code})`,
    pt: `o motor não conseguiu ler o perfil (código ${code})`,
  }))
  return out
}

function isOn(config: string, id: string): boolean {
  const lines = config.split('\n')
  const start = lines.indexOf(`- id: ${id}`)
  if (start < 0) return false
  const rest = lines.slice(start + 1)
  const end = rest.findIndex(line => !line.startsWith(' '))
  return !rest.slice(0, end < 0 ? undefined : end).includes('  disabled: true')
}

const bundle = import.meta.resolve(`${BUNDLE}/package.json`)

/** The plugins that ship with bundsh, as the bundle lists them. */
function shipped(): Row[] {
  const patch = Bun.YAML.parse(readFileSync(new URL('cordis.patch.yml', bundle), 'utf8')) as { insert: Row[] }[]
  return patch.flatMap(entry => entry.insert)
}

const shortName = (id: string): string => id.replace(/^bundsh-/u, '')

/** Plugins that are part of another one now. */
const MERGED: Record<string, string> = {
  rewind: 'commands',
  speed: 'context',
  stats: 'session-info',
  'git-settings': 'git',
  forge: 'git',
  worktree: 'git',
}

/**
 * Remove what an earlier version left in the profile for a plugin that is part of another one now: its link, which leads
 * nowhere, and the switch, about which the engine would warn at every start. The plugin it moved into is not turned off
 * instead, because the user never asked for that.
 */
export function forgetMerged(home: string): void {
  const file = join(profileDir(home), 'cordis.patch.yml')
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  let text = before
  for (const short of Object.keys(MERGED)) {
    const link = join(profileDir(home), 'node_modules/@bundsh', short)
    // A real directory is a package that the user installed.
    if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) {
      try {
        unlinkSync(link)
      } catch (error) {
        // Another bundsh that started at the same time was faster.
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
      }
    }
    const id = `bundsh-${short}`
    if (text.includes(id)) text = withOverride(text, id, true, true)
  }
  if (text !== before) save(file, text)
}

const manifestOf = (name: string): { description: string; bundsh?: { programs?: Program[] } } => {
  const dir = fileURLToPath(new URL('.', bundle))
  const manifest = JSON.parse(readFileSync(Bun.resolveSync(`${name}/package.json`, dir), 'utf8')) as ReturnType<typeof manifestOf>
  // In another language, the Plugins page text of the package replaces the npm description. Without one, the English stays.
  const lang = language()
  if (lang === undefined) return manifest
  try {
    const page = JSON.parse(readFileSync(Bun.resolveSync(`${name}/locale/${lang}.json`, dir), 'utf8')) as { meta?: { title?: string; description?: string } }
    // zh and ja join the two with their full-width colon; the other languages with the ASCII one.
    if (page.meta?.description !== undefined) manifest.description = page.meta.title === undefined ? page.meta.description : lang === 'zh' || lang === 'ja' ? `${page.meta.title}：${page.meta.description}` : `${page.meta.title}: ${page.meta.description}`
  } catch {
    // A plugin without a page in this language keeps its npm description.
  }
  return manifest
}

/** Which programs a plugin needs, and which of them are there. Empty for a plugin that needs none. */
export function programsOf(wanted: string): string[] {
  if (wanted === 'browser' || wanted === BROWSER_ROW) return browserProgramLines()
  const row = shipped().find(({ id }) => shortName(id) === shortName(wanted.replace(/^@bundsh\//u, '')))
  return row ? programLines(manifestOf(row.name).bundsh?.programs ?? []) : []
}

/** Shown at the first start, because setup asks nothing. */
export function pluginHint(): string {
  const off = shipped().filter(({ disabled }) => disabled).map(({ id }) => shortName(id))
  const lang = language()
  const names = [new Intl.ListFormat('en').format(off), new Intl.ListFormat(lang ?? 'en').format(off)]
  const which = off.length > 0
    ? t(`All plugins except ${names[0]} are on.`, {
      zh: `除 ${names[1]} 以外的插件都已开启。`,
      ja: `${names[1]} 以外のプラグインはすべてオンです。`,
      es: `Todos los complementos salvo ${names[1]} están activados.`,
      fr: `Tous les plugins sauf ${names[1]} sont activés.`,
      de: `Alle Plugins außer ${names[1]} sind eingeschaltet.`,
      ru: `Все плагины, кроме ${names[1]}, включены.`,
      pt: `Todos os plugins, exceto ${names[1]}, estão ativados.`,
    })
    : t('All plugins are on.', {
      zh: '所有插件都已开启。',
      ja: 'すべてのプラグインがオンです。',
      es: 'Todos los complementos están activados.',
      fr: 'Tous les plugins sont activés.',
      de: 'Alle Plugins sind eingeschaltet.',
      ru: 'Все плагины включены.',
      pt: 'Todos os plugins estão ativados.',
    })
  return `${which} ${t('To change that, open Plugins in the Web UI, or run: bundsh plugin list', {
    zh: '要改动，请在 Web UI 中打开插件页面，或运行：bundsh plugin list',
    ja: '変更するには、Web UI でプラグインページを開くか、次を実行します：bundsh plugin list',
    es: 'Para cambiarlo, abre Complementos en la interfaz web, o ejecuta: bundsh plugin list',
    fr: 'Pour changer cela, ouvrez Plugins dans l’interface Web, ou exécutez : bundsh plugin list',
    de: 'Ändere das über Plugins in der Web-UI, oder führe aus: bundsh plugin list',
    ru: 'Чтобы изменить это, откройте раздел «Плагины» в веб-интерфейсе или выполните: bundsh plugin list',
    pt: 'Para mudar isso, abra Plug-ins na interface web, ou execute: bundsh plugin list',
  })}`
}

export async function listPlugins(engine: string, home: string): Promise<Plugin[]> {
  const config = await composed(engine, home)
  const plugins = shipped().map(({ id, name, disabled }) => {
    const { description } = manifestOf(name)
    return { id, short: shortName(id), description, onByDefault: disabled !== true, on: isOn(config, id) }
  })
  const browser = { id: BROWSER_ROW, short: 'browser', description: t('The agent opens and uses web pages in your installed Chrome, Edge, Brave or Chromium', {
    zh: '智能体打开并使用你已安装的 Chrome、Edge、Brave 或 Chromium 来浏览网页',
    ja: 'エージェントが、インストール済みの Chrome、Edge、Brave、Chromium でウェブページを開いて使います',
    es: 'El agente abre y usa páginas web en tu Chrome, Edge, Brave o Chromium instalados',
    fr: 'L’agent ouvre et utilise des pages web dans votre Chrome, Edge, Brave ou Chromium installé',
    de: 'Der Agent öffnet und benutzt Webseiten in deinem installierten Chrome, Edge, Brave oder Chromium',
    ru: 'Агент открывает и использует веб-страницы в установленном у вас Chrome, Edge, Brave или Chromium',
    pt: 'O agente abre e usa páginas web no seu Chrome, Edge, Brave ou Chromium instalado',
  }), onByDefault: true, on: isOn(config, BROWSER_ROW) }
  return [...plugins, browser].sort((a, b) => a.short < b.short ? -1 : 1)
}

/** The patch text with our own override for `id` replaced, or dropped when the bundle's default already gives `on`. */
export function withOverride(text: string, id: string, on: boolean, onByDefault: boolean): string {
  // Only the exact two lines this command writes. An override that says more is the user's, and is left alone.
  const ours = new RegExp(`^- id: ${id}\\r?\\n  disabled: (?:true|false)[ \\t]*(?:\\r?\\n(?![ \\t])|(?![^]))`, 'gmu')
  let result = separateFlowList(text).replace(ours, '').replace(/^\[\][ \t]*(?:\r?\n|$)/mu, '')
  if (on !== onByDefault) {
    if (result && !result.endsWith('\n')) result += '\n'
    return `${result}- id: ${id}\n  disabled: ${!on}\n`
  }
  // The engine rejects a patch file that has no list in it.
  const empty = result.split('\n').every(line => /^\s*(?:#|$)/u.test(line))
  return empty && result.trim() ? `${result.trimEnd()}\n[]\n` : empty ? '' : result
}

function save(file: string, text: string): void {
  if (text) write(file, text)
  else rmSync(file, { force: true })
}

/** @returns whether anything had to change. */
export async function setPlugin(engine: string, home: string, wanted: string, on: boolean): Promise<boolean> {
  const plugins = await listPlugins(engine, home)
  const plugin = plugins.find(({ id, short }) => [short, id, `@bundsh/${short}`].includes(wanted))
  const short = shortName(wanted.replace(/^@bundsh\//u, ''))
  const into = Object.hasOwn(MERGED, short) ? MERGED[short] : undefined
  if (!plugin && into) throw new Error(t(`${short} is part of ${into} now. To turn both on or off, use: bundsh plugin enable ${into}, or disable ${into}`, {
    zh: `${short} 现在是 ${into} 的一部分。要一并开启或关闭，请使用：bundsh plugin enable ${into}，或 bundsh plugin disable ${into}`,
    ja: `${short} は現在 ${into} の一部です。両方をまとめてオン/オフするには：bundsh plugin enable ${into}、または bundsh plugin disable ${into}`,
    es: `${short} ahora es parte de ${into}. Para activar o desactivar ambos: bundsh plugin enable ${into}, o bundsh plugin disable ${into}`,
    fr: `${short} fait maintenant partie de ${into}. Pour activer ou désactiver les deux : bundsh plugin enable ${into}, ou bundsh plugin disable ${into}`,
    de: `${short} ist jetzt Teil von ${into}. Um beide ein- oder auszuschalten: bundsh plugin enable ${into}, oder bundsh plugin disable ${into}`,
    ru: `${short} теперь часть ${into}. Чтобы включить или выключить оба: bundsh plugin enable ${into}, или bundsh plugin disable ${into}`,
    pt: `${short} agora faz parte de ${into}. Para ativar ou desativar ambos: bundsh plugin enable ${into}, ou bundsh plugin disable ${into}`,
  }))
  if (!plugin) throw new Error(t(`no plugin named "${wanted}" ships with bundsh. Choose from: ${plugins.map(({ short }) => short).join(', ')}`, {
    zh: `bundsh 没有名为“${wanted}”的插件。可选：${plugins.map(({ short }) => short).join('、')}`,
    ja: `bundsh に「${wanted}」というプラグインはありません。選べるもの：${plugins.map(({ short }) => short).join('、')}`,
    es: `ningún complemento llamado "${wanted}" viene con bundsh. Elige entre: ${plugins.map(({ short }) => short).join(', ')}`,
    fr: `aucun plugin nommé « ${wanted} » n’est livré avec bundsh. Choisissez parmi : ${plugins.map(({ short }) => short).join(', ')}`,
    de: `kein Plugin namens „${wanted}“ kommt mit bundsh. Wähle aus: ${plugins.map(({ short }) => short).join(', ')}`,
    ru: `в bundsh нет плагина с именем «${wanted}». Выберите из: ${plugins.map(({ short }) => short).join(', ')}`,
    pt: `nenhum plugin chamado "${wanted}" vem com o bundsh. Escolha entre: ${plugins.map(({ short }) => short).join(', ')}`,
  }))
  if (plugin.on === on) return false
  if (plugin.id === BROWSER_ROW) {
    setBrowser(home, on)
    if (await composed(engine, home).then(config => isOn(config, plugin.id)) === on) return true
    setBrowser(home, !on)
    throw new Error(t(`your own settings decide this for browser. Nothing was changed. Edit ${join(profileDir(home), 'cordis.patch.yml')}`, {
      zh: `browser 由你自己的设置决定。没有改动任何内容。请编辑 ${join(profileDir(home), 'cordis.patch.yml')}`,
      ja: `browser はあなた自身の設定が決めます。何も変更していません。${join(profileDir(home), 'cordis.patch.yml')} を編集してください`,
      es: `tus propios ajustes deciden esto para browser. No se ha cambiado nada. Edita ${join(profileDir(home), 'cordis.patch.yml')}`,
      fr: `ce sont vos propres paramètres qui en décident pour browser. Rien n’a été changé. Modifiez ${join(profileDir(home), 'cordis.patch.yml')}`,
      de: `deine eigenen Einstellungen entscheiden das für browser. Nichts wurde geändert. Bearbeite ${join(profileDir(home), 'cordis.patch.yml')}`,
      ru: `для browser решают ваши собственные настройки. Ничего не изменено. Отредактируйте ${join(profileDir(home), 'cordis.patch.yml')}`,
      pt: `suas próprias configurações decidem isso para o browser. Nada foi alterado. Edite ${join(profileDir(home), 'cordis.patch.yml')}`,
    }))
  }
  const file = join(profileDir(home), 'cordis.patch.yml')
  const before = existsSync(file) ? readFileSync(file, 'utf8') : ''
  save(file, withOverride(before, plugin.id, on, plugin.onByDefault))
  // The user may have written another override for this plugin, which the engine applies as well.
  const worked = await composed(engine, home).then(config => isOn(config, plugin.id) === on, () => false)
  if (!worked) {
    save(file, before)
    throw new Error(t(`your own settings decide this for ${plugin.short}. Nothing was changed. Edit ${file}`, {
      zh: `${plugin.short} 由你自己的设置决定。没有改动任何内容。请编辑 ${file}`,
      ja: `${plugin.short} はあなた自身の設定が決めます。何も変更していません。${file} を編集してください`,
      es: `tus propios ajustes deciden esto para ${plugin.short}. No se ha cambiado nada. Edita ${file}`,
      fr: `ce sont vos propres paramètres qui en décident pour ${plugin.short}. Rien n’a été changé. Modifiez ${file}`,
      de: `deine eigenen Einstellungen entscheiden das für ${plugin.short}. Nichts wurde geändert. Bearbeite ${file}`,
      ru: `для ${plugin.short} решают ваши собственные настройки. Ничего не изменено. Отредактируйте ${file}`,
      pt: `suas próprias configurações decidem isso para ${plugin.short}. Nada foi alterado. Edite ${file}`,
    }))
  }
  return true
}
