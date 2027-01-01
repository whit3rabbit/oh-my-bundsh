/** The pinned dsh-bun engine: where it lives and how it gets there. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import upstream from '../upstream.json' with { type: 'json' }
import { t } from './locale.ts'

export interface Asset { asset: string; sha256: string }
export interface InstallOptions {
  asset?: Asset
  baseUrl?: string
  signal?: AbortSignal
  /** Called with the bytes received so far, and the size when the server tells it. */
  onProgress?: (received: number, total: number | undefined) => void
}

const exe = process.platform === 'win32' ? '.exe' : ''
export const releaseUrl = `https://github.com/${upstream.repository}/releases/download/${upstream.tag}`

/** Our own home, not ~/.dsh, so sessions and keys of a separate DSH install are never touched. */
export function bundshHome(): string {
  return resolve(process.env.BUNDSH_HOME?.trim() || join(homedir(), '.bundsh'))
}

export function engineDir(home: string): string {
  return join(home, 'engine', upstream.tag)
}

/** The engine that npm installed with bundsh. A clone has none, and uses `bundsh setup` or its own build. */
export function packagedEngine(from = import.meta.dir): string | undefined {
  try {
    const path = join(dirname(Bun.resolveSync(`@bundsh/engine-${process.platform}-${process.arch}/package.json`, from)), 'engine', `dsh${exe}`)
    return existsSync(path) ? path : undefined
  } catch {
    return undefined
  }
}

/** The executable to start, or undefined when npm installed none and `bundsh setup` has not run for this pin. */
export function findEngine(home: string): string | undefined {
  const override = process.env.BUNDSH_DSH_BIN?.trim()
  if (override) {
    if (!existsSync(override)) throw new Error(t(`BUNDSH_DSH_BIN names a missing file: ${resolve(override)}`, {
      zh: `BUNDSH_DSH_BIN 指向的文件不存在：${resolve(override)}`,
      ja: `BUNDSH_DSH_BIN が指すファイルがありません：${resolve(override)}`,
      es: `BUNDSH_DSH_BIN apunta a un archivo que no existe: ${resolve(override)}`,
      fr: `BUNDSH_DSH_BIN désigne un fichier qui n’existe pas : ${resolve(override)}`,
      de: `BUNDSH_DSH_BIN nennt eine Datei, die es nicht gibt: ${resolve(override)}`,
      ru: `BUNDSH_DSH_BIN указывает на файл, которого нет: ${resolve(override)}`,
      pt: `BUNDSH_DSH_BIN aponta para um arquivo que não existe: ${resolve(override)}`,
    }))
    return resolve(override)
  }
  return packagedEngine() ?? installedEngine(home)
}

/** The pinned release, if it is complete. Earlier versions installed it as `dsh-bun`, without its native modules. */
export function installedEngine(home: string): string | undefined {
  const path = join(engineDir(home), `dsh${exe}`)
  return existsSync(path) ? path : undefined
}

/** Whether `bundsh setup` installed something before, such as the release that an older bundsh used. */
export function hasOtherEngine(home: string): boolean {
  const dir = dirname(engineDir(home))
  return existsSync(dir) && readdirSync(dir).some(name => !name.includes('.partial'))
}

function pinnedAsset(): Asset {
  const key = `${process.platform}-${process.arch}`
  const asset = (upstream.platforms as Record<string, Asset | undefined>)[key]
  if (!asset) throw new Error(t(`dsh-bun ${upstream.tag} has no download for ${key}`, {
    zh: `dsh-bun ${upstream.tag} 没有适用于 ${key} 的下载`,
    ja: `dsh-bun ${upstream.tag} には ${key} 用のダウンロードがありません`,
    es: `dsh-bun ${upstream.tag} no tiene descarga para ${key}`,
    fr: `dsh-bun ${upstream.tag} n’a pas de téléchargement pour ${key}`,
    de: `dsh-bun ${upstream.tag} hat keinen Download für ${key}`,
    ru: `у dsh-bun ${upstream.tag} нет загрузки для ${key}`,
    pt: `o dsh-bun ${upstream.tag} não tem download para ${key}`,
  }))
  return asset
}

/** Download one file. Throws, and leaves the deletion to the caller, unless its hash matches. */
export async function download(url: string, sha256: string, target: string, { signal, onProgress }: InstallOptions): Promise<void> {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(t(`${url} answered HTTP ${response.status}`, {
    zh: `${url} 返回了 HTTP ${response.status}`,
    ja: `${url} が HTTP ${response.status} を返しました`,
    es: `${url} respondió HTTP ${response.status}`,
    fr: `${url} a répondu HTTP ${response.status}`,
    de: `${url} antwortete mit HTTP ${response.status}`,
    ru: `${url} ответил HTTP ${response.status}`,
    pt: `${url} respondeu HTTP ${response.status}`,
  }))
  const total = Number(response.headers.get('content-length')) || undefined
  const hash = createHash('sha256')
  const writer = Bun.file(target).writer()
  let received = 0
  try {
    for await (const chunk of response.body) {
      hash.update(chunk)
      writer.write(chunk)
      received += chunk.length
      onProgress?.(received, total)
      signal?.throwIfAborted()
    }
  } finally {
    // Windows cannot delete an open file.
    await writer.end()
  }
  const actual = hash.digest('hex')
  if (actual !== sha256) throw new Error(t(`${url} has SHA-256 ${actual}, expected ${sha256}`, {
    zh: `${url} 的 SHA-256 是 ${actual}，应为 ${sha256}`,
    ja: `${url} の SHA-256 は ${actual} ですが、${sha256} のはずです`,
    es: `${url} tiene el SHA-256 ${actual}, se esperaba ${sha256}`,
    fr: `${url} a pour SHA-256 ${actual}, attendu : ${sha256}`,
    de: `${url} hat den SHA-256 ${actual}, erwartet wurde ${sha256}`,
    ru: `у ${url} SHA-256 ${actual}, ожидался ${sha256}`,
    pt: `${url} tem o SHA-256 ${actual}, esperado: ${sha256}`,
  }))
}

/**
 * Mark a directory as the engine's installation. The engine loads bundles from the nearest @deepseek-ai package at or
 * above its executable. Without this file, engines before r3 fell back to the current directory, where an untrusted
 * repository could plant one.
 */
export function writeAnchor(dir: string): void {
  writeFileSync(join(dir, 'package.json'), '{ "name": "@deepseek-ai/dsh-engine", "private": true }\n')
}

/**
 * Install the pinned engine with its native modules, unless it is there already. It is unpacked beside its final place
 * and then moved, so an interrupted setup never leaves an engine that starts with parts missing.
 */
export async function installEngine(home: string, options: InstallOptions = {}): Promise<string> {
  const { asset, sha256 } = options.asset ?? pinnedAsset()
  const dir = engineDir(home)
  const dsh = join(dir, `dsh${exe}`)
  if (installedEngine(home)) return dsh
  const partial = `${dir}.${process.pid}.partial`
  const archive = `${partial}.tar.gz`
  mkdirSync(partial, { recursive: true, mode: 0o700 })
  try {
    await download(`${options.baseUrl ?? releaseUrl}/${asset}`, sha256, archive, options)
    await new Bun.Archive(Bun.file(archive)).extract(partial)
    for (const name of [`dsh${exe}`, `rg${exe}`]) {
      if (!existsSync(join(partial, name))) throw new Error(t(`${asset} lacks ${name}`, {
        zh: `${asset} 中缺少 ${name}`,
        ja: `${asset} に ${name} がありません`,
        es: `en ${asset} falta ${name}`,
        fr: `il manque ${name} dans ${asset}`,
        de: `in ${asset} fehlt ${name}`,
        ru: `в ${asset} нет ${name}`,
        pt: `falta ${name} em ${asset}`,
      }))
    }
    writeAnchor(partial)
    // Another setup may have finished meanwhile. Otherwise only an incomplete engine of this release can be here.
    if (!installedEngine(home)) {
      try {
        renameSync(partial, dir)
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code
        if (code !== 'EEXIST' && code !== 'ENOTEMPTY' && code !== 'EPERM') throw error
        if (!installedEngine(home)) {
          rmSync(dir, { recursive: true, force: true })
          renameSync(partial, dir)
        }
      }
    }
    return dsh
  } finally {
    rmSync(archive, { force: true })
    rmSync(partial, { recursive: true, force: true })
  }
}
