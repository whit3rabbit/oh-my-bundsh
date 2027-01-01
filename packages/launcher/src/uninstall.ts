/** Removes what bundsh wrote to this computer. npm runs nothing when it removes a package, so the user has to ask. */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, relative, isAbsolute } from 'node:path'
import { removeIcon } from './desktop.ts'
import { engineDir } from './engine.ts'
import { t } from './locale.ts'
import { profileDir, unlinkPackages } from './profile.ts'

/**
 * Delete what bundsh can make again: downloaded engines, the links to its plugins, and the icon of its window.
 * Returns the place of the engines if it was left alone.
 */
export function removeInstallation(home: string): string | undefined {
  removeIcon(home)
  unlinkPackages(home)
  const engines = dirname(engineDir(home))
  const info = lstatSync(engines, { throwIfNoEntry: false })
  if (info === undefined) return undefined
  // bundsh makes a directory here. A link or a file is the user's, and another bundsh may use what a link points to.
  if (!info.isDirectory()) return engines
  // BUNDSH_HOME can name any directory, so an `engine` in it may be the user's own.
  for (const name of readdirSync(engines)) {
    if (isEngine(join(engines, name))) rmSync(join(engines, name), { recursive: true, force: true })
  }
  if (readdirSync(engines).length === 0) rmdirSync(engines)
  return undefined
}

/** Whether `installEngine()` made this: an engine, or what an interrupted download left. */
function isEngine(path: string): boolean {
  if (/^v\d.*-privacy\.\d+\.partial(?:\.tar\.gz)?$/u.test(basename(path))) return true
  try {
    return (JSON.parse(readFileSync(join(path, 'package.json'), 'utf8')) as { name?: unknown }).name === '@deepseek-ai/dsh-engine'
  } catch {
    // The first versions did not mark an engine.
    return /^v\d.*-privacy$/u.test(basename(path)) && ['dsh', 'dsh.exe', 'dsh-bun', 'dsh-bun.exe'].some(name => existsSync(join(path, name)))
  }
}

/** What `purge` would delete. Throws unless the directory is clearly only for bundsh: BUNDSH_HOME can name any. */
export function purgeable(home: string): string[] {
  if (!existsSync(home)) return []
  const real = realpathSync(home)
  const toUser = relative(real, realpathSync(homedir()))
  // Without `..`, the user's own directory is this one or inside it. That covers the root of a disk too.
  if (!toUser.startsWith('..') && !isAbsolute(toUser)) throw new Error(t(`${home} contains your home directory. Nothing was deleted`, {
    zh: `${home} 包含你的主目录。没有删除任何内容`,
    ja: `${home} はあなたのホームディレクトリを含んでいます。何も削除していません`,
    es: `${home} contiene tu directorio personal. No se ha borrado nada`,
    fr: `${home} contient votre répertoire personnel. Rien n’a été supprimé`,
    de: `${home} enthält dein Home-Verzeichnis. Nichts wurde gelöscht`,
    ru: `${home} содержит ваш домашний каталог. Ничего не удалено`,
    pt: `${home} contém seu diretório pessoal. Nada foi apagado`,
  }))
  if (!existsSync(join(profileDir(home), 'package.json'))) throw new Error(t(`${home} does not look like a bundsh directory. Nothing was deleted`, {
    zh: `${home} 看起来不是 bundsh 的目录。没有删除任何内容`,
    ja: `${home} は bundsh のディレクトリのようには見えません。何も削除していません`,
    es: `${home} no parece un directorio de bundsh. No se ha borrado nada`,
    fr: `${home} ne ressemble pas à un répertoire de bundsh. Rien n’a été supprimé`,
    de: `${home} sieht nicht nach einem bundsh-Verzeichnis aus. Nichts wurde gelöscht`,
    ru: `${home} не похож на каталог bundsh. Ничего не удалено`,
    pt: `${home} não parece um diretório do bundsh. Nada foi apagado`,
  }))
  const entries = readdirSync(home).sort()
  if (entries.includes('.git')) throw new Error(t(`${home} is a Git repository. Nothing was deleted. Delete it yourself if you want to`, {
    zh: `${home} 是一个 Git 仓库。没有删除任何内容。如需删除，请自行操作`,
    ja: `${home} は Git リポジトリです。何も削除していません。削除したければ手動で行ってください`,
    es: `${home} es un repositorio Git. No se ha borrado nada. Bórralo tú si quieres`,
    fr: `${home} est un dépôt Git. Rien n’a été supprimé. Supprimez-le vous-même si vous le voulez`,
    de: `${home} ist ein Git-Repository. Nichts wurde gelöscht. Wenn du willst, lösche es selbst`,
    ru: `${home} — это репозиторий Git. Ничего не удалено. Если хотите, удалите его сами`,
    pt: `${home} é um repositório Git. Nada foi apagado. Apague-o você mesmo se quiser`,
  }))
  return entries
}

/** Delete everything, with sessions, settings and keys. */
export function purge(home: string): void {
  if (purgeable(home).length === 0) return
  // First the links, so that nothing deletes the plugins that they point to.
  unlinkPackages(home)
  // The directory itself may be a link that the user made.
  rmSync(realpathSync(home), { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  rmSync(home, { force: true })
}
