/** The engine under test: the one from `bun run engine:build`, or the one BUNDSH_DSH_BIN names. */
import { afterAll } from 'bun:test'
import { existsSync, mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const packages = resolve(import.meta.dir, '../packages')
export const cli = join(packages, 'launcher/src/cli.ts')
export const engine = resolve(process.env.BUNDSH_DSH_BIN || resolve(import.meta.dir, `../dist/engine/dsh-bun${process.platform === 'win32' ? '.exe' : ''}`))
if (!existsSync(engine)) throw new Error(`No engine at ${engine}. Run: bun run engine:build`)

const temps: string[] = []
export function temp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'bundsh-test-')))
  temps.push(dir)
  return dir
}
afterAll(() => { for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) })

/** A user who has never run bundsh, without the tester's own harness settings. */
export function freshEnv(extra: Record<string, string> = {}): Record<string, string | undefined> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:DSH_|BUNDSH_|DEEPSEEK_|no_proxy$)/iu.test(key)))
  return { ...inherited, BUNDSH_HOME: temp(), BUNDSH_DSH_BIN: engine, ...extra }
}
