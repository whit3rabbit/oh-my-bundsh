/**
 * Settings section for choosing models across main sessions, subagents,
 * planning (`/plan`), plan execution, and auxiliary tasks.
 */

import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { SessionId } from '@deepseek-ai/dsh-api-remotes/client'
import type { ModelSelectionConfig, RouteSwitchConfig } from '../shared.ts'
import type { ConfigStore, RouteField } from './config-store.ts'
import { IconModelSwitch } from './IconModelSwitch.tsx'
import { ModelPicker, type ModelCatalogAccess } from './ModelPicker.tsx'
import type { LocaleKey } from './locales.ts'
import css from './styles.module.css'

export interface SettingsInjected {
  store: ConfigStore
  access: ModelCatalogAccess
  t: (key: LocaleKey, params?: Record<string, string>) => string
}

const REASONS: Readonly<Record<string, LocaleKey>> = {
  'settings are not loaded': 'errNotLoaded',
  'host settings are read-only': 'errReadOnly',
  'invalid main model selection': 'errSelection',
}
const NO_NAMESPACE = 'settings namespace not found: '

/** `ConfigStore` throws English, which also goes to the log. What the engine said stays as it came. */
function reasonText(reason: string, t: SettingsInjected['t']): string {
  if (reason.startsWith(NO_NAMESPACE)) return t('errNamespace', { ns: reason.slice(NO_NAMESPACE.length) })
  return Object.hasOwn(REASONS, reason) ? t(REASONS[reason]!) : reason
}

export type SettingsSectionProps = PropsRuntime<'settings.section'> & Partial<SettingsInjected>

function RouteBlock(props: {
  title: string
  hint: string
  defaultLabel: string
  route: RouteSwitchConfig
  onChange: (next: RouteSwitchConfig) => void
  sessionId: SessionId | undefined
  access: ModelCatalogAccess
  t: (key: LocaleKey, params?: Record<string, string>) => string
  busy: boolean
}) {
  const { title, hint, defaultLabel, route, onChange, sessionId, access, t, busy } = props
  const follow = route.mode !== 'custom'
  return (
    <section className={css.block}>
      <h3 className={css.blockTitle}>{title}</h3>
      <p className={css.hint}>{hint}</p>
      <div className={css.modes} role="radiogroup" aria-label={title}>
        <button
          type="button"
          role="radio"
          aria-checked={follow}
          className={[css.mode, follow ? css.modeActive : ''].filter(Boolean).join(' ')}
          disabled={busy}
          onClick={() => { onChange({ mode: 'follow-main', ...(route.selection === undefined ? {} : { selection: route.selection }) }) }}
        >
          {defaultLabel}
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={!follow}
          className={[css.mode, !follow ? css.modeActive : ''].filter(Boolean).join(' ')}
          disabled={busy}
          onClick={() => { onChange({ mode: 'custom', ...(route.selection === undefined ? {} : { selection: route.selection }) }) }}
        >
          {t('modeCustom')}
        </button>
      </div>
      {route.mode === 'custom' ? (
        <div className={css.pickerWrap}>
          <ModelPicker
            sessionId={sessionId}
            access={access}
            value={route.selection}
            disabled={busy}
            t={t}
            placement="bottom"
            purpose={title}
            onChange={(selection: ModelSelectionConfig) => {
              onChange({ mode: 'custom', selection })
            }}
          />
        </div>
      ) : null}
    </section>
  )
}

export function SettingsSection(props: SettingsSectionProps) {
  const { store, access, t } = props
  const snap = useSyncExternalStore(
    store ? store.subscribe : noopSubscribe,
    store ? store.getSnapshot : loadingSnapshot,
  )
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [auxCustomOpen, setAuxCustomOpen] = useState(false)
  const inFlightRef = useRef(0)
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const value = snap.value
  const subagent: RouteSwitchConfig = useMemo(
    () => value.subagent ?? { mode: 'follow-main' },
    [value.subagent],
  )
  const planning: RouteSwitchConfig = useMemo(
    () => value.planning ?? { mode: 'follow-main' },
    [value.planning],
  )
  const planExecute: RouteSwitchConfig = useMemo(
    () => value.planExecute ?? { mode: 'follow-main' },
    [value.planExecute],
  )
  const auxiliary: RouteSwitchConfig = useMemo(
    () => snap.auxiliary ?? { mode: 'follow-main' },
    [snap.auxiliary],
  )

  if (store === undefined || access === undefined || t === undefined) {
    return null
  }

  const runWrite = (task: Promise<void>): void => {
    inFlightRef.current += 1
    setBusy(true)
    setError(null)
    void task.catch((cause: unknown) => {
      if (mountedRef.current) setError(cause instanceof Error ? cause.message : String(cause))
    }).finally(() => {
      inFlightRef.current -= 1
      if (inFlightRef.current === 0 && mountedRef.current) setBusy(false)
    })
  }

  const writeRoute = (field: RouteField, next: RouteSwitchConfig): void => {
    runWrite(store.saveRoute(field, next))
  }

  const disabled = busy || snap.status === 'loading' || !snap.writable

  return (
    <div className={css.section}>
      <div className={css.titleRow}>
        <IconModelSwitch className={css.titleIcon} size={18} />
        <h2 className={css.title}>{t('title')}</h2>
      </div>
      <p className={css.intro}>{t('intro')}</p>
      {error !== null || snap.error !== null ? (
        <p className={css.error} role="alert">
          {t('saveError', { reason: snap.error === 'unavailable' ? t('unavailable') : reasonText(error ?? snap.error ?? '', t) })}
        </p>
      ) : null}

      {snap.hasMainDefault ? (
        <section className={css.block}>
          <h3 className={css.blockTitle}>{t('mainTitle')}</h3>
          <p className={css.hint}>{t('mainHint')}</p>
          <div className={css.pickerWrap}>
            <ModelPicker
              sessionId={undefined}
              access={access}
              value={snap.mainDefault}
              disabled={disabled}
              t={t}
              placement="bottom"
              purpose={t('mainTitle')}
              onChange={(selection) => { runWrite(store.saveMainDefault(selection)) }}
            />
          </div>
        </section>
      ) : null}

      <RouteBlock
        title={t('subagentTitle')}
        hint={t('subagentHint')}
        defaultLabel={t('modeFollow')}
        route={subagent}
        sessionId={undefined}
        access={access}
        t={t}
        busy={disabled}
        onChange={(next) => { writeRoute('subagent', next) }}
      />

      <RouteBlock
        title={t('planningTitle')}
        hint={t('planningHint')}
        defaultLabel={t('modeFollow')}
        route={planning}
        sessionId={undefined}
        access={access}
        t={t}
        busy={disabled}
        onChange={(next) => { writeRoute('planning', next) }}
      />

      <RouteBlock
        title={t('planExecuteTitle')}
        hint={t('planExecuteHint')}
        defaultLabel={t('modeFollow')}
        route={planExecute}
        sessionId={undefined}
        access={access}
        t={t}
        busy={disabled}
        onChange={(next) => { writeRoute('planExecute', next) }}
      />

      {snap.hasAuxiliary ? (
        <RouteBlock
          title={t('auxiliaryTitle')}
          hint={t('auxiliaryHint')}
          defaultLabel={t('modeAutomatic')}
          route={auxiliary.mode === 'custom' || !auxCustomOpen
            ? auxiliary
            : { mode: 'custom', ...(auxiliary.selection === undefined ? {} : { selection: auxiliary.selection }) }}
          sessionId={undefined}
          access={access}
          t={t}
          busy={disabled}
          onChange={(next) => {
            if (next.mode === 'custom' && next.selection === undefined) {
              setAuxCustomOpen(true)
              return
            }
            setAuxCustomOpen(false)
            runWrite(store.saveAuxiliary(next))
          }}
        />
      ) : null}
    </div>
  )
}

function noopSubscribe(): () => void {
  return () => {}
}

const LOADING_SNAPSHOT = {
  status: 'loading' as const,
  value: {},
  mainDefault: undefined,
  hasMainDefault: false,
  auxiliary: undefined,
  hasAuxiliary: false,
  error: null,
  writable: false,
}

function loadingSnapshot() {
  return LOADING_SNAPSHOT
}
