/**
 * Client mirror for `bundsh-model-switch`, `agent-default-model`, and
 * `auxiliary-model` settings namespaces.
 */

import {
  AUXILIARY_NS,
  DEFAULT_MODEL_NS,
  MODEL_SWITCH_NS,
  normalizeSelection,
  type Config,
  type ModelSelectionConfig,
  type RouteSwitchConfig,
} from '../shared.ts'

export type RouteField = 'subagent' | 'planning' | 'planExecute'

export interface ConfigStoreSnapshot {
  status: 'loading' | 'ready' | 'error'
  value: Config
  mainDefault: ModelSelectionConfig | undefined
  hasMainDefault: boolean
  auxiliary: RouteSwitchConfig | undefined
  hasAuxiliary: boolean
  error: string | null
  writable: boolean
}

const EMPTY: Config = {}

type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue }
type RemoteResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: { code: string; message: string } }
type SettingsPathOp =
  | { op: 'set'; path: string[]; value: JsonValue }
  | { op: 'unset'; path: string[] }
type SettingsNamespaceView = { ns: string; value: JsonValue; revision: number }
type SettingsDescribeValue = { writable: boolean; namespaces: SettingsNamespaceView[] }

export interface ConfigSettingsRemote {
  settings: {
    describe(): Promise<RemoteResult<SettingsDescribeValue>>
    update(
      ns: string,
      patch: Record<string, JsonValue>,
      expectedRevision: number | undefined,
    ): Promise<RemoteResult<SettingsNamespaceView>>
    mutate(
      ns: string,
      ops: SettingsPathOp[],
      expectedRevision: number | undefined,
    ): Promise<RemoteResult<SettingsNamespaceView>>
  }
}

function toJsonValue(value: RouteSwitchConfig): JsonValue {
  return JSON.parse(JSON.stringify(value)) as JsonValue
}

function errorMessage(error: { code: string; message: string }): string {
  return `${error.code}: ${error.message}`
}

function readSelection(value: JsonValue | undefined): ModelSelectionConfig | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, JsonValue | undefined>
  const provider = typeof record.provider === 'string' ? record.provider : undefined
  const model = typeof record.model === 'string' ? record.model : undefined
  if (provider === undefined || model === undefined) return undefined
  const reasoningEffort = typeof record.reasoningEffort === 'string' ? record.reasoningEffort : undefined
  return normalizeSelection({
    provider,
    model,
    ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
  })
}

function readAuxiliary(value: JsonValue | undefined): RouteSwitchConfig | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined
  const record = value as Record<string, JsonValue | undefined>
  const model = record.model
  const reasoningEffort = typeof record.reasoningEffort === 'string' ? record.reasoningEffort : undefined
  if (typeof model === 'object' && model !== null && !Array.isArray(model)) {
    const m = model as Record<string, JsonValue | undefined>
    const provider = typeof m.provider === 'string' ? m.provider : undefined
    const id = typeof m.model === 'string' ? m.model : undefined
    const selection = provider !== undefined && id !== undefined
      ? normalizeSelection({
        provider,
        model: id,
        ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
      })
      : undefined
    if (selection !== undefined) {
      return { mode: 'custom', selection }
    }
  }
  return { mode: 'follow-main' }
}

/** Reactive, revision-fenced view of model routing settings across namespaces. */
export class ConfigStore {
  private snap: ConfigStoreSnapshot = {
    status: 'loading',
    value: EMPTY,
    mainDefault: undefined,
    hasMainDefault: false,
    auxiliary: undefined,
    hasAuxiliary: false,
    error: null,
    writable: false,
  }
  private revision: number | undefined
  private mainDefaultRevision: number | undefined
  private auxiliaryRevision: number | undefined
  private readGeneration = 0
  private writeTail: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<() => void>()

  constructor(
    private readonly remote: ConfigSettingsRemote,
    private readonly namespace = MODEL_SWITCH_NS,
  ) {}

  getSnapshot = (): ConfigStoreSnapshot => this.snap

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  async refresh(): Promise<void> {
    const generation = ++this.readGeneration
    let result: RemoteResult<SettingsDescribeValue>
    try {
      result = await this.remote.settings.describe()
    } catch (cause: unknown) {
      if (generation !== this.readGeneration) return
      this.revision = undefined
      this.publish({
        ...this.snap,
        status: 'error',
        error: cause instanceof Error ? cause.message : String(cause),
        writable: false,
      })
      return
    }
    if (generation !== this.readGeneration) return

    if (!result.ok) {
      this.revision = undefined
      this.publish({
        ...this.snap,
        status: 'error',
        error: errorMessage(result.error),
        writable: false,
      })
      return
    }

    const entry = result.value.namespaces.find(row => row.ns === this.namespace)
    if (entry === undefined) {
      this.revision = undefined
      this.publish({
        ...this.snap,
        status: 'error',
        error: `settings namespace not found: ${this.namespace}`,
        writable: false,
      })
      return
    }

    const mainEntry = result.value.namespaces.find(row => row.ns === DEFAULT_MODEL_NS)
    const auxEntry = result.value.namespaces.find(row => row.ns === AUXILIARY_NS)

    this.revision = entry.revision
    this.mainDefaultRevision = mainEntry?.revision
    this.auxiliaryRevision = auxEntry?.revision
    this.publish({
      status: 'ready',
      value: (entry.value ?? EMPTY) as Config,
      mainDefault: mainEntry === undefined ? undefined : readSelection(mainEntry.value),
      hasMainDefault: mainEntry !== undefined,
      auxiliary: auxEntry === undefined ? undefined : readAuxiliary(auxEntry.value),
      hasAuxiliary: auxEntry !== undefined,
      error: null,
      writable: result.value.writable,
    })
  }

  /** Persist one route field in `bundsh-model-switch`. */
  saveRoute(field: RouteField, next: RouteSwitchConfig): Promise<void> {
    return this.enqueue(() => this.persistRoute(field, next))
  }

  /** Persist the default model for new sessions in `agent-default-model`. */
  saveMainDefault(next: ModelSelectionConfig): Promise<void> {
    return this.enqueue(() => this.persistMainDefault(next))
  }

  /** Persist the shared auxiliary model in `auxiliary-model`. */
  saveAuxiliary(next: RouteSwitchConfig): Promise<void> {
    return this.enqueue(() => this.persistAuxiliary(next))
  }

  private enqueue(action: () => Promise<void>): Promise<void> {
    const task = this.writeTail.then(action)
    this.writeTail = task.then(() => undefined, () => undefined)
    return task
  }

  private assertWritable(): void {
    if (this.snap.status !== 'ready' || this.revision === undefined) {
      throw new Error(this.snap.error ?? 'settings are not loaded')
    }
    if (!this.snap.writable) throw new Error('host settings are read-only')
  }

  private async persistRoute(field: RouteField, next: RouteSwitchConfig): Promise<void> {
    this.assertWritable()
    const result = await this.remote.settings.mutate(
      this.namespace,
      [{ op: 'set', path: [field], value: toJsonValue(next) }],
      this.revision,
    )
    if (!result.ok) {
      await this.refresh()
      throw new Error(errorMessage(result.error))
    }
    this.readGeneration += 1
    this.revision = result.value.revision
    this.publish({
      ...this.snap,
      status: 'ready',
      value: (result.value.value ?? EMPTY) as Config,
      error: null,
    })
  }

  private async persistMainDefault(next: ModelSelectionConfig): Promise<void> {
    this.assertWritable()
    if (!this.snap.hasMainDefault) throw new Error(`settings namespace not found: ${DEFAULT_MODEL_NS}`)
    const normalized = normalizeSelection(next)
    if (normalized === undefined) throw new Error('invalid main model selection')

    const ops: SettingsPathOp[] = [
      { op: 'set', path: ['provider'], value: normalized.provider },
      { op: 'set', path: ['model'], value: normalized.model },
      normalized.reasoningEffort !== undefined
        ? { op: 'set', path: ['reasoningEffort'], value: normalized.reasoningEffort }
        : { op: 'unset', path: ['reasoningEffort'] },
    ]
    const result = await this.remote.settings.mutate(DEFAULT_MODEL_NS, ops, this.mainDefaultRevision)
    if (!result.ok) {
      await this.refresh()
      throw new Error(errorMessage(result.error))
    }
    this.readGeneration += 1
    this.mainDefaultRevision = result.value.revision
    this.publish({
      ...this.snap,
      status: 'ready',
      mainDefault: readSelection(result.value.value) ?? normalized,
      error: null,
    })
  }

  private async persistAuxiliary(next: RouteSwitchConfig): Promise<void> {
    this.assertWritable()
    if (!this.snap.hasAuxiliary) throw new Error(`settings namespace not found: ${AUXILIARY_NS}`)

    const custom = next.mode === 'custom' ? normalizeSelection(next.selection) : undefined
    const ops: SettingsPathOp[] = custom !== undefined
      ? [
        { op: 'set', path: ['model'], value: { provider: custom.provider, model: custom.model } },
        custom.reasoningEffort !== undefined
          ? { op: 'set', path: ['reasoningEffort'], value: custom.reasoningEffort }
          : { op: 'unset', path: ['reasoningEffort'] },
      ]
      : [
        { op: 'set', path: ['model'], value: 'automatic' },
        { op: 'unset', path: ['reasoningEffort'] },
      ]
    const result = await this.remote.settings.mutate(AUXILIARY_NS, ops, this.auxiliaryRevision)
    if (!result.ok) {
      await this.refresh()
      throw new Error(errorMessage(result.error))
    }
    this.readGeneration += 1
    this.auxiliaryRevision = result.value.revision
    this.publish({
      ...this.snap,
      status: 'ready',
      auxiliary: readAuxiliary(result.value.value),
      error: null,
    })
  }

  private publish(next: ConfigStoreSnapshot): void {
    this.snap = next
    for (const listener of this.listeners) listener()
  }
}

export type { Config }
