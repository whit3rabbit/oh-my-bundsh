/** Whether auto mode is on, and a log of what it decided. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { appendFile, mkdir, rename, stat } from 'node:fs/promises'
import { join } from 'node:path'
import type { Kind } from './shared.ts'

const MAX_LOG = 1_000_000

/** Never holds a command, an argument or a path: the log would otherwise collect secrets from every session. */
export interface Entry { tool: string; by?: Kind; p?: number; complete?: boolean; ms: number; result: 'run' | 'ask' | 'refuse' }

export class State {
  readonly #file: string
  readonly #log: string
  #cachedOn: boolean | undefined
  #dirReady = false
  #logBytes: number | undefined
  #logQueue: Promise<void> = Promise.resolve()

  constructor(private readonly home: string) {
    this.#file = join(home, 'state.json')
    this.#log = join(home, 'log.jsonl')
  }

  read(): boolean {
    if (this.#cachedOn !== undefined) return this.#cachedOn
    try {
      this.#cachedOn = (JSON.parse(readFileSync(this.#file, 'utf8')) as { on?: unknown }).on === true
    } catch {
      this.#cachedOn = false
    }
    return this.#cachedOn
  }

  write(on: boolean): void {
    mkdirSync(this.home, { recursive: true, mode: 0o700 })
    this.#dirReady = true
    const tmp = `${this.#file}.${process.pid}.${randomUUID()}.partial`
    try {
      writeFileSync(tmp, `${JSON.stringify({ on })}\n`, { mode: 0o600 })
      renameSync(tmp, this.#file)
      this.#cachedOn = on
    } catch (error) {
      rmSync(tmp, { force: true })
      throw error
    }
  }

  log(entry: Entry): void {
    const line = `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`
    const byteLength = Buffer.byteLength(line, 'utf8')
    this.#logQueue = this.#logQueue.then(async () => {
      if (!this.#dirReady) {
        await mkdir(this.home, { recursive: true, mode: 0o700 })
        this.#dirReady = true
      }
      if (this.#logBytes === undefined) {
        this.#logBytes = await stat(this.#log).then(info => info.size, () => 0)
      }
      if (this.#logBytes > MAX_LOG) {
        await rename(this.#log, `${this.#log}.old`).catch(() => {})
        this.#logBytes = 0
      }
      await appendFile(this.#log, line, { mode: 0o600 })
      this.#logBytes += byteLength
    }).catch(() => {})
  }
}
