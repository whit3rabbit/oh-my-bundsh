/** Settings > Smart routes. Every change is saved at once, like on the engine's own pages. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { addRoute, editRoute, move, targetsOfRoute, withEffort } from '../edit.ts'
import { LEVELS, ROUTER_NS, ROUTER_PROVIDER, WINDOWS_ROUTE, keyOf, parseRoutes, type Level, type Route, type Target } from '../shared.ts'
import { LEVEL_NAMES, explainWindows, formatTokens } from '../view.ts'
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
  readonly onChanged: (listener: () => void) => () => void
}

interface Choice extends Target { readonly name: string; readonly providerName: string; readonly efforts: readonly { readonly id: string; readonly name: string }[] }

const HINTS: Record<Level, string> = {
  simple: 'Short questions and small changes.',
  normal: 'Everything else, and every message that is hard to judge.',
  hard: 'Refactoring, migrations, or debugging a stack trace.',
}

const routesIn = (value: unknown): Route[] => parseRoutes((value as { routes?: unknown } | null)?.routes)

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

function ModelList({ choices, taken, onPick, onClose }: { choices: readonly Choice[]; taken: ReadonlySet<string>; onPick: (choice: Choice) => void; onClose: () => void }) {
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
        aria-label="Find a model"
        placeholder="Find a model or provider"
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
      {found.length === 0 && <p className={css.hint}>{choices.length === 0 ? 'No provider has a model yet. Add one under Settings > Providers.' : 'No other model matches.'}</p>}
    </div>
  )
}

export function RoutesPage({ remote, onChanged }: PropsRuntime<'settings.section'> & Partial<RoutesPageInjected>) {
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

  const load = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    const seq = ++loadSeq.current
    try {
      const settings = valueOf(await remote.settings.describe())
      if (seq !== loadSeq.current) return
      const view = settings.namespaces.find(({ ns }) => ns === ROUTER_NS)
      if (view === undefined) throw new Error('The engine has no settings for this plugin')
      revision.current = view.revision
      setWritable(settings.writable)
      setRoutes(routesIn(view.value))
      const response = await fetch(WINDOWS_ROUTE, { credentials: 'same-origin' })
      if (response.ok && seq === loadSeq.current) setWindows(await response.json() as Record<string, number>)
    } catch (cause) {
      if (seq === loadSeq.current) setError(messageOf(cause))
    }
  }, [remote])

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
      setError(`Not saved: ${messageOf(cause)}`)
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
        {choices !== null && choice === undefined && !failures.has(target.provider) && <span className={css.gone}>Not available</span>}
        {size !== undefined && <span className={css.size}>{formatTokens(size)}</span>}
        {choice !== undefined && choice.efforts.length > 0 && (
          <select
            className={css.select}
            aria-label={`Thinking effort of ${label}`}
            disabled={locked}
            value={target.reasoningEffort ?? ''}
            onChange={(event) => {
              const effort = event.currentTarget.value || undefined
              change(list.map(entry => entry === target ? withEffort(target, effort) : entry))
            }}
          >
            <option value="">Default effort</option>
            {choice.efforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
          </select>
        )}
        <button type="button" className={css.small} aria-label={`Move ${label} up`} disabled={locked || index === 0} onClick={() => { change(move(list, index, -1)) }}>↑</button>
        <button type="button" className={css.small} aria-label={`Move ${label} down`} disabled={locked || index === list.length - 1} onClick={() => { change(move(list, index, 1)) }}>↓</button>
        <button type="button" className={css.small} aria-label={`Remove ${label}`} disabled={locked} onClick={() => { change(list.filter(entry => entry !== target)) }}>×</button>
      </li>
    )
  }

  const levelBlock = (route: Route, level: Level) => {
    const key = `${route.id} ${level}`
    return (
      <div key={level} className={css.level} data-level={level}>
        <div className={css.levelHead}>
          <h4 className={css.levelName}>{LEVEL_NAMES[level]}</h4>
          <span className={css.hint}>{HINTS[level]}</span>
          <Button variant="ghost" size="sm" disabled={locked || choices === null} aria-expanded={adding === key} aria-label={`Add a model to ${LEVEL_NAMES[level]}`} onClick={() => { setAdding(adding === key ? null : key) }}>
            {adding === key ? 'Close' : 'Add model'}
          </Button>
        </div>
        {route[level].length > 0 && <ol className={css.targets}>{route[level].map((target, index) => targetRow(route, level, target, index))}</ol>}
        {adding === key && choices !== null && (
          <ModelList
            choices={[...choices.values()]}
            taken={new Set(route[level].map(keyOf))}
            onClose={() => { setAdding(null) }}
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
    const note = explainWindows(route, windows, nameOf)
    return (
      <section key={route.id} className={css.route} aria-label={route.name}>
        <div className={css.routeHead}>
          <input
            // A saved name replaces what is in the field.
            key={route.name}
            className={css.input}
            aria-label="Name of the route"
            defaultValue={route.name}
            disabled={locked}
            onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }}
            onBlur={(event) => {
              const next = event.currentTarget.value.trim()
              if (next === '') event.currentTarget.value = route.name
              else if (next !== route.name) void save(editRoute(all, route.id, { name: next }))
            }}
          />
          <button type="button" className={css.small} aria-label={`Move ${route.name} up`} disabled={locked || index === 0} onClick={() => { void save(move(all, index, -1)) }}>↑</button>
          <button type="button" className={css.small} aria-label={`Move ${route.name} down`} disabled={locked || index === all.length - 1} onClick={() => { void save(move(all, index, 1)) }}>↓</button>
          {removing === route.id
            ? (
              <>
                <Button variant="outline" size="sm" disabled={locked} onClick={() => { setRemoving(null); void save(all.filter(({ id }) => id !== route.id)) }}>Remove for good</Button>
                <Button variant="ghost" size="sm" onClick={() => { setRemoving(null) }}>Keep</Button>
              </>
            )
            : <Button variant="ghost" size="sm" disabled={locked} aria-label={`Remove ${route.name}`} onClick={() => { setRemoving(route.id) }}>Remove</Button>}
        </div>
        {removing === route.id && <p className={css.hint}>Sessions that use this route will need another model.</p>}
        {targets.length === 0 && <p className={css.hint}>Add a model to any level. The route is then in the model menu.</p>}
        {LEVELS.map(level => levelBlock(route, level))}
        {targets.length > 1 && (
          <p className={css.hint}>
            Providers keep a cache of the conversation. When a route switches to another model, that model reads the whole conversation again at full price.
          </p>
        )}
        {note !== undefined && <p className={css.hint}>{note}</p>}
      </section>
    )
  }

  return (
    <div className={css.section}>
      <h2 className={css.title}>Smart routes</h2>
      <p className={css.intro}>
        A route is a group of models that you choose like one model. It picks a level for each message you send, and uses the first model of that level.
        When a model fails, the next one takes over. A level without models uses a harder one, then an easier one.
      </p>
      <p className={css.intro}>Any provider in a route can receive the whole conversation. Leave out those that you would not trust with it.</p>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}
      {routes?.map(routeBlock)}
      {routes !== null && (
        <form
          className={css.add}
          onSubmit={(event) => {
            event.preventDefault()
            if (name.trim() !== '') void save(addRoute(routes, name)).then((saved) => { if (saved) setName('') })
          }}
        >
          <input className={css.input} aria-label="Name of the new route" placeholder="Name, such as Everyday" value={name} disabled={locked} onChange={(event) => { setName(event.currentTarget.value) }} />
          <Button type="submit" variant="outline" size="sm" disabled={locked || name.trim() === ''}>Add route</Button>
        </form>
      )}
    </div>
  )
}
