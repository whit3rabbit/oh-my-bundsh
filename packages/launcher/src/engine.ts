/** The pinned dsh-bun executable: where it lives and how it gets there. */
import { createHash } from 'node:crypto'
import { chmodSync, existsSync, mkdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import upstream from '../upstream.json' with { type: 'json' }

export interface Asset { asset: string; sha256: string }
export interface EngineAssets { dsh: Asset; rg: Asset }

const exe = process.platform === 'win32' ? '.exe' : ''
export const releaseUrl = `https://github.com/${upstream.repository}/releases/download/${upstream.tag}`

/** Our own home, not ~/.dsh, so sessions and keys of a separate DSH install are never touched. */
export function bundshHome(): string {
  return resolve(process.env.BUNDSH_HOME?.trim() || join(homedir(), '.bundsh'))
}

export function engineDir(home: string): string {
  return join(home, 'engine', upstream.tag)
}

/** The executable to start, or undefined when `bundsh setup` has not run for this pin. */
export function findEngine(home: string): string | undefined {
  const override = process.env.BUNDSH_DSH_BIN?.trim()
  if (override) {
    if (!existsSync(override)) throw new Error(`BUNDSH_DSH_BIN names a missing file: ${resolve(override)}`)
    return resolve(override)
  }
  const path = join(engineDir(home), `dsh-bun${exe}`)
  return existsSync(path) ? path : undefined
}

export function pinnedAssets(): EngineAssets {
  const key = `${process.platform}-${process.arch}`
  const assets = (upstream.platforms as Record<string, EngineAssets | undefined>)[key]
  if (!assets) throw new Error(`dsh-bun ${upstream.tag} has no executable for ${key}`)
  return assets
}

/** Download one file and move it into place only when its hash matches. */
async function fetchVerified(url: string, sha256: string, target: string): Promise<void> {
  const partial = `${target}.${process.pid}.partial`
  try {
    const response = await fetch(url)
    if (!response.ok || !response.body) throw new Error(`${url} answered HTTP ${response.status}`)
    const hash = createHash('sha256')
    const writer = Bun.file(partial).writer()
    for await (const chunk of response.body) {
      hash.update(chunk)
      writer.write(chunk)
      await writer.flush()
    }
    await writer.end()
    const actual = hash.digest('hex')
    if (actual !== sha256) throw new Error(`${url} has SHA-256 ${actual}, expected ${sha256}`)
    chmodSync(partial, 0o755)
    renameSync(partial, target)
  } finally {
    rmSync(partial, { force: true })
  }
}

/**
 * Mark a directory as the engine's installation. The engine loads bundles from the nearest @deepseek-ai package at or
 * above its executable. Without this file, engines before r3 fell back to the current directory, where an untrusted
 * repository could plant one.
 */
export function writeAnchor(dir: string): void {
  writeFileSync(join(dir, 'package.json'), '{ "name": "@deepseek-ai/dsh-engine", "private": true }\n')
}

/** Install the engine. `rg` goes first, so an interrupted setup never leaves an engine that starts without file search. */
export async function installEngine(home: string, assets = pinnedAssets(), baseUrl = releaseUrl): Promise<string> {
  const dir = engineDir(home)
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  await fetchVerified(`${baseUrl}/${assets.rg.asset}`, assets.rg.sha256, join(dir, `rg${exe}`))
  writeAnchor(dir)
  const dsh = join(dir, `dsh-bun${exe}`)
  await fetchVerified(`${baseUrl}/${assets.dsh.asset}`, assets.dsh.sha256, dsh)
  return dsh
}
