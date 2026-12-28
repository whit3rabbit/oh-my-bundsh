/** Self-contained client types for `@bundsh/providers` so it builds cleanly without importing upstream internals. */
import type { ComponentType, ReactNode } from 'react'

export type RpcResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: { readonly code?: string; readonly message: string } }

export interface ConfigurableProvider {
  readonly provider: string
  readonly displayName: string
  readonly settingsNs?: string
  readonly declared?: boolean
  readonly liveListing?: boolean
  readonly error?: string
}

export interface DiscoveredModel {
  readonly id: string
  readonly name?: string
  readonly contextWindow?: number
  readonly maxTokens?: number
  readonly inputModalities?: readonly string[]
}

export interface CredentialInfo {
  readonly configured: boolean
  readonly writable: boolean
}

export type SettingsPathOp =
  | { readonly op: 'set'; readonly path: readonly string[]; readonly value: unknown }
  | { readonly op: 'unset'; readonly path: readonly string[] }

export interface SettingsNamespaceView {
  readonly ns: string
  readonly value?: unknown
  readonly user?: unknown
  readonly base?: unknown
  readonly revision: number
}

export interface SettingsDocumentView {
  readonly writable: boolean
  readonly namespaces: readonly SettingsNamespaceView[]
}

export interface ModelsCatalogView {
  readonly default: { readonly provider: string; readonly model: string }
  readonly groups: readonly {
    readonly id: string
    readonly name: string
    readonly models: readonly { readonly id: string; readonly name: string }[]
  }[]
}

export interface ClientRemote {
  $on(event: string, listener: () => void): () => void
  llm: {
    listConfigurableProviders(): Promise<RpcResult<readonly ConfigurableProvider[]>>
    discoverModels(ns: string, request: Record<string, unknown>): Promise<RpcResult<readonly DiscoveredModel[]>>
  }
  models: {
    catalog(): Promise<RpcResult<ModelsCatalogView>>
  }
  credentials: {
    describe(refs: readonly string[]): Promise<RpcResult<Record<string, CredentialInfo>>>
    set(ref: string, value: string): Promise<RpcResult<unknown>>
    unset(ref: string): Promise<RpcResult<unknown>>
  }
  settings: {
    /** The engine's client counts the arguments, so pass `undefined` to write whatever the revision is. */
    mutate(ns: string, ops: readonly SettingsPathOp[], revision: number | undefined): Promise<RpcResult<SettingsNamespaceView>>
  }
}

export interface ConfigFormsDescribe {
  ensure(options?: { refresh?: boolean }): Promise<void>
  getSnapshot(): { readonly view?: SettingsDocumentView; readonly error?: string }
  acceptView(view: SettingsNamespaceView): void
}

export interface SlotRegistration {
  name: string
  id?: string
  order?: number
  label?: () => string
  locale?: string
}

export interface ClientContext {
  slots: {
    inject(name: string, factory: () => (() => void) | void): (() => void) | void
    register(options: SlotRegistration, component: ComponentType<any>): (() => void) | void
  }
  locale: {
    register(namespace: string, dict: Record<string, Record<string, string>>): (() => void) | void
    bind(namespace: string): (key: string, params?: Record<string, string | number>) => string
  }
  remote: ClientRemote
  configForms: {
    describe(): ConfigFormsDescribe
  }
  on(event: string, listener: () => void): () => void
  effect(factory: () => (() => void) | void, label?: string): (() => void) | void
}

export interface DshPrimitives {
  Button: ComponentType<{
    variant?: 'primary' | 'outline' | 'secondary' | 'ghost' | 'danger' | string
    size?: 'sm' | 'md' | string
    type?: 'button' | 'submit' | 'reset'
    disabled?: boolean
    className?: string
    title?: string
    'aria-label'?: string
    onClick?: (event: any) => void
    children?: ReactNode
  }>
  Modal: ComponentType<{
    open: boolean
    onClose: () => void
    title: string
    closeLabel?: string
    description?: string
    children?: ReactNode
    footer?: ReactNode
    className?: string
    contentClassName?: string
    tone?: 'warning'
    backdropBlur?: boolean
  }>
  Tag: ComponentType<{
    tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' | string
    className?: string
    children?: ReactNode
  }>
}
