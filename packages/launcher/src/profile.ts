/** The `bundsh` profile: dsh-bun's Web profile plus our bundle. */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { t } from './locale.ts'

export const PROFILE = 'bundsh'
export const BUNDLE = '@bundsh/bundle'
/** The engine's own add-on. Its Plugins page switches it through the same list, so the two always agree. */
export const BROWSER = '@deepseek-ai/dsh-browser-bundle'
export const BROWSER_ROW = 'browser-cdp'

interface Manifest {
  dsh?: { profile?: { bundles?: string[] } }
  dependencies?: Record<string, string>
  /** Which of our defaults this profile was given, so that none returns after the user changed it. */
  bundsh?: { browser?: true; computerUse?: true }
}

export function profileDir(home: string): string {
  return join(home, 'profiles', PROFILE)
}

/** Link one package into the profile, unless the user installed a real copy there. */
function link(modules: string, name: string, target: string): void {
  const path = join(modules, name)
  const existing = lstatSync(path, { throwIfNoEntry: false })
  if (existing && !existing.isSymbolicLink()) return
  if (pointsTo(path, target)) return
  mkdirSync(dirname(path), { recursive: true })
  // Renamed into place, because another bundsh may start, or run, with the same profile.
  const partial = `${path}.${process.pid}.partial`
  rmSync(partial, { force: true })
  symlinkSync(target, partial, 'junction')
  try {
    // Windows does not rename over a junction.
    if (process.platform === 'win32') rmSync(path, { force: true })
    renameSync(partial, path)
  } catch (error) {
    rmSync(partial, { force: true })
    if (!pointsTo(path, target)) throw error
  }
}

function pointsTo(path: string, target: string): boolean {
  try {
    return realpathSync(path) === realpathSync(target)
  } catch {
    return false
  }
}

export function save(file: string, text: string): void {
  // An interrupted write would leave a file that stops the engine from starting.
  const partial = `${file}.${process.pid}.partial`
  try {
    writeFileSync(partial, text)
    renameSync(partial, file)
  } catch (error) {
    rmSync(partial, { force: true })
    throw error
  }
}

function readManifest(home: string): Manifest {
  const file = join(profileDir(home), 'package.json')
  const text = readFileSync(file, 'utf8')
  let manifest: unknown
  try { manifest = JSON.parse(text) } catch { /* Reported below, with the file. */ }
  if (typeof manifest === 'object' && manifest !== null && !Array.isArray(manifest)) return manifest as Manifest
  // Not replaced here: the user may still repair it, and it is the only list of the plugins they added.
  throw new Error(t(`${file} is damaged, so bundsh cannot start. Repair it, or:
  1. Delete that one file. Keep the rest of the folder: cordis.patch.yml has your settings.
  2. Start bundsh, which writes the file again. Your sessions, settings and API keys are in other files and stay.
  3. Add your own plugins again, if you had any: bundsh plugin add <package>. Browser and Computer Use may be back at their defaults.`, {
    zh: `${file} 已损坏，bundsh 无法启动。请修复它，或者：
  1. 只删除这一个文件。文件夹的其余部分保留：你的设置在 cordis.patch.yml 里。
  2. 重新启动 bundsh，它会把这个文件再写出来。你的会话、设置和 API 密钥都在其他文件里，不受影响。
  3. 如果之前添加过自己的插件，请重新添加：bundsh plugin add <包名>。浏览器和自动电脑操作（Computer Use）可能会恢复默认设置。`,
    ja: `${file} が壊れているため、bundsh を起動できません。修復するか、次の手順を行ってください：
  1. このファイルだけを削除します。フォルダーの残りは残してください。設定は cordis.patch.yml にあります。
  2. bundsh を起動し直すと、このファイルを書き直します。セッション、設定、API キーは他のファイルにあるので、そのまま残ります。
  3. 自分のプラグインがあれば、再度追加します：bundsh plugin add <パッケージ>。「ブラウザ」と「コンピュータ操作」は既定に戻る場合があります。`,
    es: `${file} está dañado, así que bundsh no puede arrancar. Repáralo, o:
  1. Borra solo ese archivo. Conserva el resto de la carpeta: tus ajustes están en cordis.patch.yml.
  2. Arranca bundsh, que vuelve a escribir el archivo. Tus sesiones, ajustes y claves de API están en otros archivos y se quedan.
  3. Vuelve a añadir tus propios complementos, si tenías: bundsh plugin add <paquete>. Browser y Computer Use pueden volver a su valor predeterminado.`,
    fr: `${file} est endommagé, donc bundsh ne peut pas démarrer. Réparez-le, ou :
  1. Supprimez seulement ce fichier. Gardez le reste du dossier : vos paramètres sont dans cordis.patch.yml.
  2. Démarrez bundsh, qui écrit le fichier à nouveau. Vos sessions, paramètres et clés API sont dans d’autres fichiers et restent.
  3. Ajoutez à nouveau vos propres plugins, si vous en aviez : bundsh plugin add <paquet>. Browser et Computer Use peuvent revenir à leurs valeurs par défaut.`,
    de: `${file} ist beschädigt, darum kann bundsh nicht starten. Repariere es, oder:
  1. Lösche nur diese eine Datei. Lass den Rest des Ordners bestehen: deine Einstellungen sind in cordis.patch.yml.
  2. Starte bundsh, das die Datei neu schreibt. Deine Sitzungen, Einstellungen und API-Schlüssel sind in anderen Dateien und bleiben.
  3. Füge deine eigenen Plugins wieder hinzu, falls du welche hattest: bundsh plugin add <Paket>. Browser und Computer Use können auf ihre Vorgaben zurückgesetzt sein.`,
    ru: `${file} повреждён, поэтому bundsh не может запуститься. Исправьте его, или:
  1. Удалите только этот один файл. Остальное содержимое папки сохраните: ваши настройки в cordis.patch.yml.
  2. Запустите bundsh снова, и он запишет файл заново. Ваши сессии, настройки и ключи API находятся в других файлах и останутся.
  3. Добавьте свои плагины заново, если они были: bundsh plugin add <пакет>. Browser и Computer Use могут вернуться к значениям по умолчанию.`,
    pt: `${file} está danificado, então o bundsh não consegue iniciar. Repare-o, ou:
  1. Apague apenas esse arquivo. Mantenha o resto da pasta: suas configurações estão no cordis.patch.yml.
  2. Inicie o bundsh, que grava o arquivo de novo. Suas sessões, configurações e chaves de API estão em outros arquivos e permanecem.
  3. Adicione novamente seus próprios plugins, se você tinha: bundsh plugin add <pacote>. O Browser e o Computer Use podem voltar ao padrão.`,
  }))
}

function saveManifest(home: string, manifest: Manifest): void {
  save(join(profileDir(home), 'package.json'), `${JSON.stringify(manifest, undefined, 2)}\n`)
}

/** Switch the engine's browser on or off, as its Plugins page does. */
export function setBrowser(home: string, on: boolean): void {
  const manifest = readManifest(home)
  const others = (manifest.dsh?.profile?.bundles ?? []).filter(name => name !== BROWSER)
  const bundles = on ? [...others, BROWSER] : others
  saveManifest(home, {
    ...manifest, dsh: { ...manifest.dsh, profile: { ...manifest.dsh?.profile, bundles } }, bundsh: { ...manifest.bundsh, browser: true },
  })
}

/** Expand a single-line flow YAML list of `{ id, disabled }` switches into block entries so appending stays valid YAML. */
export function separateFlowList(text: string): string {
  const list = /^(?:[ \t]*(?:#.*)?\r?\n)*(?=\[)/u.exec(text)?.[0].length
  if (list === undefined || text.includes('#', list)) return text
  let rows: unknown
  try { rows = Bun.YAML.parse(text) } catch { return text }
  const isSwitch = (row: unknown): row is { id: string; disabled: boolean } => typeof row === 'object' && row !== null && Object.keys(row).length === 2
    && 'id' in row && /^[a-z][\w-]*$/u.test(String(row.id)) && 'disabled' in row && typeof row.disabled === 'boolean'
  if (!Array.isArray(rows) || rows.length === 0 || !rows.every(isSwitch)) return text
  return text.slice(0, list) + rows.map(({ id, disabled }) => `- id: ${id}\n  disabled: ${disabled}\n`).join('')
}

function hasRow(text: string, row: string): boolean {
  try {
    const parsed: unknown = Bun.YAML.parse(text)
    if (Array.isArray(parsed)) return parsed.some(item => typeof item === 'object' && item !== null && 'id' in item && item.id === row)
  } catch {
    // Fall back to a line-anchored check when the user's file contains YAML this parser rejects.
  }
  const escaped = row.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  return new RegExp(`^- id:[ \\t]*${escaped}(?:[ \\t#]|$)`, 'mu').test(text)
}

const isFlowList = (text: string): boolean => /^(?:[ \t]*(?:#.*|---[ \t]*)?\r?\n)*[ \t]*\[/u.test(text)

/**
 * Add an entry inside the brackets of a list, where it leaves comments and the user's other settings as they are.
 * @returns nothing when that gives no list that can be read.
 */
function insertInFlowList(text: string, entry: string): string | undefined {
  let rows: unknown
  try { rows = Bun.YAML.parse(text) } catch { return undefined }
  if (!Array.isArray(rows)) return undefined
  const wanted: unknown[] = [...rows as unknown[], Bun.YAML.parse(entry)]
  // Usually the last bracket closes the list, but it can also stand in a comment. Reading the result tells which one it is.
  for (let at = text.length; (at = text.slice(0, at).lastIndexOf(']')) >= 0;) {
    // The list may already end with a comma.
    for (const comma of rows.length > 0 ? [', ', ' '] : [' ']) {
      const result = `${text.slice(0, at)}${comma}${entry} ${text.slice(at)}`
      try { if (Bun.deepEquals(Bun.YAML.parse(result), wanted)) return result } catch { /* Not this one. */ }
    }
  }
  return undefined
}

/** Write one setting of an engine row into the user's settings, unless they already have some for that row. */
export function presetSetting(home: string, row: string, setting: string): void {
  const patch = join(profileDir(home), 'cordis.patch.yml')
  const mine = existsSync(patch) ? readFileSync(patch, 'utf8') : ''
  if (hasRow(mine, row)) return
  // An empty list and an entry cannot stand in the same file, and a flow list cannot precede a block entry.
  const kept = separateFlowList(mine).replace(/^\[\][ \t]*(?:\r?\n|$)/mu, '')
  if (isFlowList(kept)) {
    const result = insertInFlowList(kept, `{ id: ${row}, config: { ${setting} } }`)
    // Without our default bundsh still works. With a file that the engine cannot read, it does not start.
    if (result !== undefined) save(patch, result)
    return
  }
  save(patch, `${kept}${kept && !kept.endsWith('\n') ? '\n' : ''}- id: ${row}\n  config:\n    ${setting}\n`)
}

/** Give a profile each of our defaults for the engine's own features once. After that they are the user's to change. */
function presetEngine(home: string): void {
  const manifest = readManifest(home)
  const { bundsh, dsh } = manifest
  // A profile without our bundle is one the user composed.
  if (!dsh?.profile?.bundles?.includes(BUNDLE)) return
  let next = manifest
  let changed = false
  if (!bundsh?.browser) {
    // By default the engine's browser opens only this computer's sites. Ours asks about each other one.
    presetSetting(home, BROWSER_ROW, 'localOnly: false')
    const others = (next.dsh?.profile?.bundles ?? []).filter(name => name !== BROWSER)
    next = {
      ...next,
      dsh: { ...next.dsh, profile: { ...next.dsh?.profile, bundles: [...others, BROWSER] } },
      bundsh: { ...next.bundsh, browser: true },
    }
    changed = true
  }
  if (!bundsh?.computerUse) {
    // It adds about 6,000 tokens to every request, too many for a local model with a small context window.
    presetSetting(home, 'ui-cua', 'enabled: false')
    next = { ...next, bundsh: { ...next.bundsh, computerUse: true } }
    changed = true
  }
  if (changed) saveManifest(home, next)
}

/**
 * Create the profile once and give it our defaults once, then only refresh the links to the packages this launcher was installed with.
 * @returns whether the profile is new.
 */
export function prepareProfile(home: string): boolean {
  const dir = profileDir(home)
  const manifest = join(dir, 'package.json')
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(dir, { recursive: true })
  const isNew = !existsSync(manifest)
  if (isNew) {
    const bundles = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', BUNDLE]
    save(manifest, `${JSON.stringify({ name: 'dsh-profile-bundsh', private: true, dsh: { profile: { bundles } } }, undefined, 2)}\n`)
  }
  presetEngine(home)
  const modules = join(dir, 'node_modules')
  const bundleDir = dirname(fileURLToPath(import.meta.resolve(`${BUNDLE}/package.json`)))
  link(modules, BUNDLE, bundleDir)
  // The compiled engine looks for plugins in the profile only, not in the dependencies of the bundle that lists them.
  const { dependencies } = JSON.parse(readFileSync(join(bundleDir, 'package.json'), 'utf8')) as { dependencies: Record<string, string> }
  for (const name of Object.keys(dependencies)) {
    link(modules, name, dirname(Bun.resolveSync(`${name}/package.json`, bundleDir)))
  }
  return isNew
}

/** Remove the links that `prepareProfile` made, but no package that the user installed there. */
export function unlinkPackages(home: string): void {
  const scope = join(profileDir(home), 'node_modules', dirname(BUNDLE))
  if (!existsSync(scope)) return
  for (const name of readdirSync(scope)) {
    const path = join(scope, name)
    if (lstatSync(path).isSymbolicLink()) unlinkSync(path)
  }
  if (readdirSync(scope).length === 0) rmdirSync(scope)
}

export function hasOwnPlugins(home: string): boolean {
  return Object.keys(readManifest(home).dependencies ?? {}).length > 0
}
