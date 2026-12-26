/** Self-contained client types for @bundsh/skills-manager so it builds without upstream/dsh-bun initialized. */
import type { ComponentType, ReactNode, Ref } from 'react'

export interface SlotRegistration {
  name: string
  id?: string
  key?: string
  order?: number
  label?: () => string
  locale?: string
}

export interface SlotService {
  inject(name: string, factory: () => (() => void) | void): (() => void) | void
  register(options: SlotRegistration, component: ComponentType<any>): (() => void) | void
}

export interface LocaleService {
  register(namespace: string, dict: Record<string, Record<string, string>>): (() => void) | void
  bind(namespace: string): (key: string, params?: Record<string, string | number>) => string
}

export interface LayoutService {
  panelInfo?: { getSnapshot(): { activePanelId: string | null } }
  selectPanel?(id: string | null): void
}

export interface ClientContext {
  slots: SlotService
  locale: LocaleService
  inject?(deps: string[], factory: (scoped: { layout?: LayoutService }) => void): void
  effect(factory: () => (() => void) | void, label?: string): (() => void) | void
}

export interface SegmentedTab<V extends string = string> {
  value: V
  label: ReactNode
  id: string
  panelId: string
}

export interface SegmentedControlOption<V extends string = string> {
  value: V
  label: string
  disabled?: boolean
  title?: string
}

export interface DshPrimitives {
  Button: ComponentType<{
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | string
    size?: 'sm' | 'md' | string
    disabled?: boolean
    className?: string
    title?: string
    onClick?: (event: any) => void
    children?: ReactNode
  }>
  Switch: ComponentType<{
    checked: boolean
    onChange: (next: boolean) => void
    label: string
    disabled?: boolean
    title?: string
    className?: string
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
  }>
  SegmentedTabs: ComponentType<{
    items: readonly [SegmentedTab<any>, ...SegmentedTab<any>[]]
    value: string
    onChange: (value: any) => void
    label: string
    className?: string
    size?: 'sm' | 'md'
  }>
  SegmentedControl: ComponentType<{
    id?: string
    value: string
    options: SegmentedControlOption<any>[]
    onChange: (value: any) => void
    label: string
    disabled?: boolean
    className?: string
  }>
  SearchField: ComponentType<{
    inputRef?: Ref<HTMLInputElement>
    className?: string
    placeholder: string
    value: string
    onChange: (value: string) => void
    clearLabel?: string
    onClear: () => void
    'aria-label'?: string
  }>
  Tag: ComponentType<{
    tone?: 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'outline' | string
    className?: string
    children?: ReactNode
  }>
  Checkbox?: ComponentType<{
    checked: boolean
    onChange: (next: boolean) => void
    label: string
    disabled?: boolean
    className?: string
  }>
}
