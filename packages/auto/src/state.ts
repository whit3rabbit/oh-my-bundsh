/** Whether auto mode is on, and a log of what it decided. */
import { appendFileSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Kind } from './shared.ts'

const MAX_LOG = 1_000_000

/** Never holds a command, an argument or a path: the log would otherwise collect secrets from every session. */
export interface Entry { tool: string; by?: Kind; p?: number; complete?: boolean; ms: number; result: 'run' | 'ask' | 'refuse' }

export class State {
  readonly #file: string
  readonly #log: string
  constructor(private readonly home: string) {
    this.#file = join(home, 'state.json')
    this.#log = join(home, 'log.jsonl')
  }

  read(): boolean {
    try { return (JSON.parse(readFileSync(this.#file, 'utf8')) as { on?: unknown }).on === true } catch { return false }
  }

  write(on: boolean): void {
    mkdirSync(this.home, { recursive: true, mode: 0o700 })
    writeFileSync(`${this.#file}.partial`, `${JSON.stringify({ on })}\n`, { mode: 0o600 })
    renameSync(`${this.#file}.partial`, this.#file)
  }

  log(entry: Entry): void {
    mkdirSync(this.home, { recursive: true, mode: 0o700 })
    if ((statSync(this.#log, { throwIfNoEntry: false })?.size ?? 0) > MAX_LOG) renameSync(this.#log, `${this.#log}.old`)
    appendFileSync(this.#log, `${JSON.stringify({ at: new Date().toISOString(), ...entry })}\n`, { mode: 0o600 })
  }
}
