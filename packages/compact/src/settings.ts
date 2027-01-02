/**
 * Persistent settings and environment-variable precedence for /autocompact.
 * Stored in <DSH_HOME>/compact.json using atomic writes.
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { writeFileAtomic } from '@deepseek-ai/dsh-atomic-write'

export type CompactMode = 'reactive' | 'full'

export interface CompactSettings {
  autoCompactEnabled?: boolean
  autoCompactWindow?: number | 'auto'
  autoCompactPct?: number
  mode?: CompactMode
}

export interface CompactConfigDefaults {
  autoCompactEnabled?: boolean
  mode?: CompactMode
}

export interface ResolvedSettings {
  compactDisabled: boolean
  autoCompactEnabled: boolean
  autoCompactWindow?: number | 'auto'
  autoCompactPct?: number
  mode: CompactMode
  sources: {
    enabled: string
    window: string
    pct: string
  }
}

export const MIN_WINDOW_TOKENS = 16_000
export const MAX_WINDOW_TOKENS = 2_000_000
export const MIN_PCT = 10
export const MAX_PCT = 99

export function isTruthyEnv(value: string | undefined): boolean {
  if (value === undefined) return false
  return /^(?:1|true|yes)$/iu.test(value.trim())
}

export function parseWindowArg(raw: string): number | 'auto' | undefined {
  const trimmed = raw.trim().toLowerCase()
  if (trimmed === 'auto') return 'auto'
  const match = /^(\d+(?:\.\d+)?)([km])?$/u.exec(trimmed)
  if (!match) return undefined
  const num = Number(match[1])
  if (!Number.isFinite(num) || num <= 0) return undefined
  const suffix = match[2]
  const multiplier = suffix === 'm' ? 1_000_000 : suffix === 'k' ? 1_000 : 1
  const tokens = Math.round(num * multiplier)
  if (tokens < MIN_WINDOW_TOKENS || tokens > MAX_WINDOW_TOKENS) return undefined
  return tokens
}

export function parsePctArg(raw: string): number | undefined {
  const trimmed = raw.trim()
  const match = /^(\d+(?:\.\d+)?)%?$/u.exec(trimmed)
  if (!match) return undefined
  const value = Math.round(Number(match[1]))
  if (!Number.isFinite(value) || value < MIN_PCT || value > MAX_PCT) return undefined
  return value
}

export function formatTokens(tokens: number): string {
  return Math.round(tokens).toLocaleString('en-US')
}

function sanitizeSettings(raw: unknown): CompactSettings {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {}
  const data = raw as Record<string, unknown>
  const out: CompactSettings = {}
  if (typeof data.autoCompactEnabled === 'boolean') out.autoCompactEnabled = data.autoCompactEnabled
  if (data.autoCompactWindow === 'auto') {
    out.autoCompactWindow = 'auto'
  } else if (typeof data.autoCompactWindow === 'number' && Number.isInteger(data.autoCompactWindow)
    && data.autoCompactWindow >= MIN_WINDOW_TOKENS && data.autoCompactWindow <= MAX_WINDOW_TOKENS) {
    out.autoCompactWindow = data.autoCompactWindow
  }
  if (typeof data.autoCompactPct === 'number' && Number.isFinite(data.autoCompactPct)
    && data.autoCompactPct >= MIN_PCT && data.autoCompactPct <= MAX_PCT) {
    out.autoCompactPct = Math.round(data.autoCompactPct)
  }
  if (data.mode === 'reactive' || data.mode === 'full') out.mode = data.mode
  return out
}

export class SettingsStore {
  readonly file: string
  #writeQueue: Promise<unknown> = Promise.resolve()

  #cache: { mtimeMs: number; size: number; value: CompactSettings } | undefined

  constructor(
    dshHome: string,
    private readonly warn: (message: string) => void = () => {},
  ) {
    this.file = join(dshHome, 'compact.json')
  }

  read(): CompactSettings {
    let info
    try {
      info = statSync(this.file)
    } catch {
      this.#cache = undefined
      return {}
    }
    if (this.#cache !== undefined && this.#cache.mtimeMs === info.mtimeMs && this.#cache.size === info.size) {
      return { ...this.#cache.value }
    }
    try {
      const value = sanitizeSettings(JSON.parse(readFileSync(this.file, 'utf8')))
      this.#cache = { mtimeMs: info.mtimeMs, size: info.size, value }
      return { ...value }
    } catch (error) {
      this.#cache = undefined
      this.warn(`compact: could not read ${this.file}: ${String(error)}`)
      return {}
    }
  }

  #enqueue<T>(action: () => Promise<T>): Promise<T> {
    const task = this.#writeQueue.then(action)
    this.#writeQueue = task.then(() => undefined, () => undefined)
    return task
  }

  update(patch: Partial<CompactSettings>): Promise<CompactSettings> {
    return this.#enqueue(async () => {
      const next: CompactSettings = { ...this.read() }
      for (const [key, value] of Object.entries(patch) as [keyof CompactSettings, unknown][]) {
        if (value === undefined) delete next[key]
        else (next as Record<string, unknown>)[key] = value
      }
      await writeFileAtomic(this.file, `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 })
      try {
        const info = statSync(this.file)
        this.#cache = { mtimeMs: info.mtimeMs, size: info.size, value: { ...next } }
      } catch {
        this.#cache = undefined
      }
      return next
    })
  }

  reset(): Promise<CompactSettings> {
    return this.#enqueue(async () => {
      await writeFileAtomic(this.file, '{}\n', { mode: 0o600 })
      try {
        const info = statSync(this.file)
        this.#cache = { mtimeMs: info.mtimeMs, size: info.size, value: {} }
      } catch {
        this.#cache = undefined
      }
      return {}
    })
  }

  resolve(
    env: Record<string, string | undefined> = process.env,
    defaults: CompactConfigDefaults = {},
  ): ResolvedSettings {
    const saved = this.read()
    const compactDisabled = isTruthyEnv(env.DISABLE_COMPACT)
    const autoEnvOff = isTruthyEnv(env.DISABLE_AUTO_COMPACT)

    let autoCompactEnabled = saved.autoCompactEnabled ?? defaults.autoCompactEnabled ?? true
    let enabledSource = saved.autoCompactEnabled !== undefined ? 'settings' : defaults.autoCompactEnabled !== undefined ? 'config' : 'default'
    if (compactDisabled) {
      autoCompactEnabled = false
      enabledSource = 'DISABLE_COMPACT'
    } else if (autoEnvOff) {
      autoCompactEnabled = false
      enabledSource = 'DISABLE_AUTO_COMPACT'
    }

    let autoCompactWindow = saved.autoCompactWindow
    let windowSource = saved.autoCompactWindow !== undefined ? 'settings' : 'model'
    if (env.CLAUDE_CODE_AUTO_COMPACT_WINDOW !== undefined && env.CLAUDE_CODE_AUTO_COMPACT_WINDOW.trim() !== '') {
      const parsed = parseWindowArg(env.CLAUDE_CODE_AUTO_COMPACT_WINDOW)
      if (parsed !== undefined) {
        autoCompactWindow = parsed
        windowSource = 'CLAUDE_CODE_AUTO_COMPACT_WINDOW'
      } else {
        this.warn(`compact: ignoring invalid CLAUDE_CODE_AUTO_COMPACT_WINDOW="${env.CLAUDE_CODE_AUTO_COMPACT_WINDOW}"`)
      }
    }

    let autoCompactPct = saved.autoCompactPct
    let pctSource = saved.autoCompactPct !== undefined ? 'settings' : 'default'
    if (env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE !== undefined && env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE.trim() !== '') {
      const parsed = parsePctArg(env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE)
      if (parsed !== undefined) {
        autoCompactPct = parsed
        pctSource = 'CLAUDE_AUTOCOMPACT_PCT_OVERRIDE'
      } else {
        this.warn(`compact: ignoring invalid CLAUDE_AUTOCOMPACT_PCT_OVERRIDE="${env.CLAUDE_AUTOCOMPACT_PCT_OVERRIDE}"`)
      }
    }

    const mode: CompactMode = saved.mode ?? defaults.mode ?? 'reactive'

    return {
      compactDisabled,
      autoCompactEnabled,
      ...(autoCompactWindow === undefined ? {} : { autoCompactWindow }),
      ...(autoCompactPct === undefined ? {} : { autoCompactPct }),
      mode,
      sources: {
        enabled: enabledSource,
        window: windowSource,
        pct: pctSource,
      },
    }
  }
}
