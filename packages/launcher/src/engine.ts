/** The pinned dsh-bun engine: where it lives and how it gets there. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import upstream from '../upstream.json' with { type: 'json' }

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
    if (!existsSync(override)) throw new Error(`BUNDSH_DSH_BIN names a missing file: ${resolve(override)}`)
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
  if (!asset) throw new Error(`dsh-bun ${upstream.tag} has no download for ${key}`)
  return asset
}

/** Download one file. Throws, and leaves the deletion to the caller, unless its hash matches. */
export async function download(url: string, sha256: string, target: string, { signal, onProgress }: InstallOptions): Promise<void> {
  const response = await fetch(url, { signal })
  if (!response.ok || !response.body) throw new Error(`${url} answered HTTP ${response.status}`)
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
  if (actual !== sha256) throw new Error(`${url} has SHA-256 ${actual}, expected ${sha256}`)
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
      if (!existsSync(join(partial, name))) throw new Error(`${asset} lacks ${name}`)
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
