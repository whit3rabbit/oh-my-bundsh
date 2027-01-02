/** Settings > Smart routes. Every change is saved at once, like on the engine's own pages. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { addRoute, editRoute, move, targetsOfRoute, withEffort } from '../edit.ts'
import { LEVELS, ROUTER_NS, ROUTER_PROVIDER, WINDOWS_ROUTE, keyOf, parseRoutes, type Level, type Route, type Target } from '../shared.ts'
import { explainWindows, formatTokens } from '../view.ts'
import { en, type Key } from './locales.ts'
import css from './RoutesPage.module.css'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
interface Model { readonly id: string; readonly name: string; readonly reasoning?: { readonly efforts: readonly { readonly id: string; readonly name: string }[] } }
interface Catalog { readonly groups: readonly { readonly id: string; readonly name: string; readonly models: readonly Model[] }[]; readonly failures?: readonly { readonly id: string }[] }
interface View { readonly ns: string; readonly value: unknown; readonly revision: number }

export interface RoutesRemote {
  settings: {
    describe(): Promise<Result<{ writable: boolean; namespaces: readonly View[] }>>
    mutate(ns: string, ops: { op: 'set'; path: string[]; value: unknown }[], revision: number | undefined): Promise<Result<View>>
  }
  models: { catalog(): Promise<Result<Catalog>> }
}

export interface RoutesPageInjected {
  readonly remote: RoutesRemote
  readonly t: (key: Key, params?: Record<string, string | number>) => string
  readonly onChanged: (listener: () => void) => () => void
}

interface Choice extends Target { readonly name: string; readonly providerName: string; readonly efforts: readonly { readonly id: string; readonly name: string }[] }

type Translate = (key: Key, params?: Record<string, string | number>) => string

const HINT_KEYS: Record<Level, Key> = { simple: 'hintSimple', normal: 'hintNormal', hard: 'hintHard' }
const LEVEL_KEYS: Record<Level, Key> = { simple: 'levelSimple', normal: 'levelNormal', hard: 'levelHard' }

const routesIn = (value: unknown): Route[] => parseRoutes((value as { routes?: unknown } | null)?.routes)

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

function ModelList({ choices, taken, onPick, onClose, tr }: { choices: readonly Choice[]; taken: ReadonlySet<string>; onPick: (choice: Choice) => void; onClose: () => void; tr: Translate }) {
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = choices.filter((choice) => {
    const text = `${choice.providerName} ${choice.name} ${choice.model}`.toLowerCase()
    return !taken.has(keyOf(choice)) && words.every(word => text.includes(word))
  })
  return (
    <div className={css.list} onKeyDown={(event) => { if (event.key === 'Escape') { event.stopPropagation(); onClose() } }}>
      <input
        autoFocus
        type="search"
        className={css.input}
        aria-label={tr('findModelAria')}
        placeholder={tr('findModelPlaceholder')}
        value={query}
        onChange={(event) => { setQuery(event.currentTarget.value) }}
      />
      <ul className={css.choices}>
        {found.map(choice => (
          <li key={keyOf(choice)}>
            <button type="button" className={css.choice} onClick={() => { onPick(choice) }}>
              <span className={css.name}>{choice.name}</span>
              <span className={css.provider}>{choice.providerName}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className={css.hint}>{choices.length === 0 ? tr('noProvidersYet') : tr('noOtherMatch')}</p>}
    </div>
  )
}

export function RoutesPage({ remote, onChanged, t }: PropsRuntime<'settings.section'> & Partial<RoutesPageInjected>) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const [routes, setRoutes] = useState<readonly Route[] | null>(null)
  const [writable, setWritable] = useState(true)
  const [choices, setChoices] = useState<ReadonlyMap<string, Choice> | null>(null)
  /** Providers whose list could not be loaded. Their models are not gone. */
  const [failures, setFailures] = useState<ReadonlySet<string>>(new Set())
  const [windows, setWindows] = useState<Readonly<Record<string, number>>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [name, setName] = useState('')
  const [adding, setAdding] = useState<string | null>(null)
  const [removing, setRemoving] = useState<string | null>(null)
  const revision = useRef<number | undefined>(undefined)
  const loadSeq = useRef(0)

  // The error this page raises itself comes back as a short sentinel, so that it translates.
  const localError = useCallback((text: string): string => text === 'no settings' ? tr('noSettings') : text, [tr])

  const load = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    const seq = ++loadSeq.current
    try {
      const settings = valueOf(await remote.settings.describe())
      if (seq !== loadSeq.current) return
      const view = settings.namespaces.find(({ ns }) => ns === ROUTER_NS)
      if (view === undefined) throw new Error('no settings')
      revision.current = view.revision
      setWritable(settings.writable)
      setRoutes(routesIn(view.value))
      const response = await fetch(WINDOWS_ROUTE, { credentials: 'same-origin' })
      if (response.ok && seq === loadSeq.current) setWindows(await response.json() as Record<string, number>)
    } catch (cause) {
      if (seq === loadSeq.current) setError(localError(messageOf(cause)))
    }
  }, [remote, localError])

  useEffect(() => {
    if (remote === undefined || onChanged === undefined) return
    void load()
    void remote.models.catalog().then((result) => {
      const { groups, failures: failed = [] } = valueOf(result)
      setFailures(new Set(failed.map(({ id }) => id)))
      // A route cannot be part of a route.
      setChoices(new Map(groups.filter(group => group.id !== ROUTER_PROVIDER).flatMap(group => group.models.map((model): [string, Choice] => {
        const target = { provider: group.id, model: model.id }
        return [keyOf(target), { ...target, name: model.name, providerName: group.name, efforts: model.reasoning?.efforts ?? [] }]
      }))))
    }).catch((cause: unknown) => { setError(messageOf(cause)) })
    return onChanged(() => { void load() })
  }, [remote, onChanged, load])

  if (remote === undefined) return null

  const save = async (next: readonly Route[]): Promise<boolean> => {
    setBusy(true)
    setError(null)
    const seq = ++loadSeq.current
    try {
      const view = valueOf(await remote.settings.mutate(ROUTER_NS, [{ op: 'set', path: ['routes'], value: next }], revision.current))
      if (seq === loadSeq.current) {
        revision.current = view.revision
        setRoutes(routesIn(view.value))
      }
      return true
    } catch (cause) {
      // Someone else may have changed the settings. Show what is there now.
      await load()
      setError(tr('notSaved', { reason: messageOf(cause) }))
      return false
    } finally {
      setBusy(false)
    }
  }

  const locked = busy || !writable
  const nameOf = (target: Target): string => choices?.get(keyOf(target))?.name ?? target.model

  const targetRow = (route: Route, level: Level, target: Target, index: number) => {
    const choice = choices?.get(keyOf(target))
    const label = nameOf(target)
    const list = route[level]
    const change = (next: readonly Target[]): void => { void save(editRoute(routes ?? [], route.id, { [level]: next })) }
    const size = windows[keyOf(target)]
    return (
      <li key={keyOf(target)} className={css.target}>
        <span className={css.name}>{label}</span>
        <span className={css.provider}>{choice?.providerName ?? target.provider}</span>
        {choices !== null && choice === undefined && !failures.has(target.provider) && <span className={css.gone}>{tr('notAvailable')}</span>}
        {size !== undefined && <span className={css.size}>{formatTokens(size)}</span>}
        {choice !== undefined && choice.efforts.length > 0 && (
          <select
            className={css.select}
            aria-label={tr('effortOf', { name: label })}
            disabled={locked}
            value={target.reasoningEffort ?? ''}
            onChange={(event) => {
              const effort = event.currentTarget.value || undefined
              change(list.map(entry => entry === target ? withEffort(target, effort) : entry))
            }}
          >
            <option value="">{tr('defaultEffort')}</option>
            {choice.efforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
          </select>
        )}
        <button type="button" className={css.small} aria-label={tr('moveUp', { name: label })} disabled={locked || index === 0} onClick={() => { change(move(list, index, -1)) }}>↑</button>
        <button type="button" className={css.small} aria-label={tr('moveDown', { name: label })} disabled={locked || index === list.length - 1} onClick={() => { change(move(list, index, 1)) }}>↓</button>
        <button type="button" className={css.small} aria-label={tr('removeNamed', { name: label })} disabled={locked} onClick={() => { change(list.filter(entry => entry !== target)) }}>×</button>
      </li>
    )
  }

  const levelBlock = (route: Route, level: Level) => {
    const key = `${route.id} ${level}`
    const levelName = tr(LEVEL_KEYS[level])
    return (
      <div key={level} className={css.level} data-level={level}>
        <div className={css.levelHead}>
          <h4 className={css.levelName}>{levelName}</h4>
          <span className={css.hint}>{tr(HINT_KEYS[level])}</span>
          <Button variant="ghost" size="sm" disabled={locked || choices === null} aria-expanded={adding === key} aria-label={tr('addModelTo', { level: levelName })} onClick={() => { setAdding(adding === key ? null : key) }}>
            {adding === key ? tr('close') : tr('addModel')}
          </Button>
        </div>
        {route[level].length > 0 && <ol className={css.targets}>{route[level].map((target, index) => targetRow(route, level, target, index))}</ol>}
        {adding === key && choices !== null && (
          <ModelList
            choices={[...choices.values()]}
            taken={new Set(route[level].map(keyOf))}
            onClose={() => { setAdding(null) }}
            tr={tr}
            onPick={({ provider, model }) => {
              setAdding(null)
              void save(editRoute(routes ?? [], route.id, { [level]: [...route[level], { provider, model }] }))
            }}
          />
        )}
      </div>
    )
  }

  const routeBlock = (route: Route, index: number, all: readonly Route[]) => {
    const targets = targetsOfRoute(route)
    const note = explainWindows(route, windows, nameOf, tr)
    return (
      <section key={route.id} className={css.route} aria-label={route.name}>
        <div className={css.routeHead}>
          <input
            // A saved name replaces what is in the field.
            key={route.name}
            className={css.input}
            aria-label={tr('routeNameAria')}
            defaultValue={route.name}
            disabled={locked}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }}
            onBlur={(event) => {
              const next = event.currentTarget.value.trim()
              if (next === '') event.currentTarget.value = route.name
              else if (next !== route.name) void save(editRoute(all, route.id, { name: next }))
            }}
          />
          <button type="button" className={css.small} aria-label={tr('moveUp', { name: route.name })} disabled={locked || index === 0} onClick={() => { void save(move(all, index, -1)) }}>↑</button>
          <button type="button" className={css.small} aria-label={tr('moveDown', { name: route.name })} disabled={locked || index === all.length - 1} onClick={() => { void save(move(all, index, 1)) }}>↓</button>
          {removing === route.id
            ? (
              <>
                <Button variant="outline" size="sm" disabled={locked} onClick={() => { setRemoving(null); void save(all.filter(({ id }) => id !== route.id)) }}>{tr('removeForGood')}</Button>
                <Button variant="ghost" size="sm" onClick={() => { setRemoving(null) }}>{tr('keep')}</Button>
              </>
            )
            : <Button variant="ghost" size="sm" disabled={locked} aria-label={tr('removeNamed', { name: route.name })} onClick={() => { setRemoving(route.id) }}>{tr('remove')}</Button>}
        </div>
        {removing === route.id && <p className={css.hint}>{tr('removeWarn')}</p>}
        {targets.length === 0 && <p className={css.hint}>{tr('emptyRouteHint')}</p>}
        {LEVELS.map(level => levelBlock(route, level))}
        {targets.length > 1 && <p className={css.hint}>{tr('cacheHint')}</p>}
        {note !== undefined && <p className={css.hint}>{note}</p>}
      </section>
    )
  }

  return (
    <div className={css.section}>
      <h2 className={css.title}>{tr('title')}</h2>
      <p className={css.intro}>{tr('intro1')}</p>
      <p className={css.intro}>{tr('intro2')}</p>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>{tr('readOnly')}</p>}
      {routes?.map(routeBlock)}
      {routes !== null && (
        <form
          className={css.add}
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() !== '') void save(addRoute(routes, name)).then((saved) => { if (saved) setName('') })
          }}
        >
          <input className={css.input} aria-label={tr('newRouteNameAria')} placeholder={tr('newRoutePlaceholder')} value={name} disabled={locked} onChange={(event) => { setName(event.currentTarget.value) }} />
          <Button type="submit" variant="outline" size="sm" disabled={locked || name.trim() === ''}>{tr('addRoute')}</Button>
        </form>
      )}
    </div>
  )
}
