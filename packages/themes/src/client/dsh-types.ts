/** The parts of the engine's browser half that are used here, so that this builds without the submodule. */
import type { ComponentType, ReactNode } from 'react'
import type { Mode } from '../format.ts'
import type { LocaleService } from './locales.ts'

export interface ThemeRuntime {
  getTheme(): { active: { colorScheme: Mode } }
  /** One layer for each source. A second call replaces it, and the returned function removes only the layer of its own call. */
  overrideTokens(source: string, tokens: Record<string, { light: string; dark: string }>): () => void
}

export interface ClientContext {
  slots: {
    inject(name: string, factory: () => (() => void) | void): (() => void) | void
    register(options: { name: string; id?: string; order?: number; label?: () => string; locale?: string }, component: ComponentType<any>): (() => void) | void
  }
  locale: LocaleService
  theme: ThemeRuntime
  on(event: 'theme/change', listener: () => void): (() => void) | void
  effect(factory: () => (() => void) | void, label?: string): (() => void) | void
}

export interface DshPrimitives {
  Button: ComponentType<{
    variant?: 'primary' | 'outline' | 'ghost'
    size?: 'sm' | 'md'
    disabled?: boolean
    className?: string
    'aria-label'?: string
    onClick?: () => void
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
  }>
}
