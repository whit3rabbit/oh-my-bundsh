/**
 * The Session info tab: six sections over one session, or five while the network plugin is off. Each loads what it shows from the engine, again when the
 * session has moved, and only while the tab is on screen. A running session's trace grows as it works.
 */
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { SegmentedTab } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { IconRefreshOutlineRegular, SegmentedTabs, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { INFO_ROUTE, type Detail, type Entry, type Inside, type Network, type Overview, type Page, type State } from '../shared.ts'
import { engineAnswered, useTranslate, type Key, type Translate } from './locales.ts'
import { NetworkSection, type Target } from './NetworkSection.tsx'
import { ContextSection, DataSection, OverviewSection, PromptSection } from './sections.tsx'
import { TraceSection } from './TraceSection.tsx'
import css from './SessionInfo.module.css'

type Section = 'overview' | 'trace' | 'network' | 'prompt' | 'context' | 'data'

/** The sections in the order of the tabs. */
const SECTIONS: readonly { readonly value: Section; readonly key: Key }[] = [
  { value: 'overview', key: 'sectionOverview' },
  { value: 'trace', key: 'sectionTrace' },
  { value: 'network', key: 'sectionNetwork' },
  { value: 'prompt', key: 'sectionPrompt' },
  { value: 'context', key: 'sectionContext' },
  { value: 'data', key: 'sectionData' },
]

/** What the pane's components receive from the slot registration. */
export interface SessionInfoInjected {
  readonly t: Translate
}

/** How often the tab asks whether the session moved: each second while it runs, more slowly at rest. */
const RUNNING_MS = 1000
const QUIET_MS = 4000

const query = (values: Record<string, string>): string => String(new URLSearchParams(values))

const message = (error: unknown): string => error instanceof Error ? error.message : String(error)

/** One route of the plugin for `session`. */
async function get<T>(route: string, session: string, params: Record<string, string> = {}, signal?: AbortSignal): Promise<T> {
  const response = await fetch(`${INFO_ROUTE}/${route}?${query({ session, ...params })}`, { credentials: 'same-origin', ...(signal === undefined ? {} : { signal }) })
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(error ?? `The engine answered ${response.status}.`)
  }
  return await response.json() as T
}

/** A load's last answer, kept while the next one loads, and the last failure's words. */
interface Loaded<T> { value: T | undefined; error: string | undefined }

/** `route` of the session, loaded while `active` and again whenever `tick` moves. */
function useLoad<T>(session: string, route: string, active: boolean, tick: number): Loaded<T> {
  const [loaded, setLoaded] = useState<Loaded<T>>({ value: undefined, error: undefined })
  useEffect(() => {
    if (!active) return
    const stop = new AbortController()
    void get<T>(route, session, {}, stop.signal).then(
      (value) => { setLoaded({ value, error: undefined }) },
      (error: unknown) => { if (!stop.signal.aborted) setLoaded({ value: undefined, error: message(error) }) },
    )
    return () => { stop.abort() }
  }, [session, route, active, tick])
  return loaded
}

/** Whether the session moved: its log's length and its state, asked for while the tab is on screen. The tick moves when the log grows. */
function useTick(session: string, visible: boolean, refresh: number): { tick: number; state: string | null; network: number | null } {
  const [state, setState] = useState<State | undefined>(undefined)
  const [tick, setTick] = useState(0)
  const [pageHidden, setPageHidden] = useState(() => typeof document !== 'undefined' && document.visibilityState === 'hidden')
  useEffect(() => {
    if (typeof document === 'undefined') return
    const onVisibility = (): void => { setPageHidden(document.visibilityState === 'hidden') }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { document.removeEventListener('visibilitychange', onVisibility) }
  }, [])
  const active = visible && !pageHidden
  useEffect(() => {
    if (!active) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let running = false
    let seen: number | undefined
    let errors = 0
    const stop = new AbortController()
    const look = async (): Promise<void> => {
      try {
        const now = await get<State>('state', session, {}, stop.signal)
        if (stopped) return
        errors = 0
        running = now.state === 'running'
        setState(now)
        if (seen !== undefined && now.seq !== seen) setTick((n) => n + 1)
        seen = now.seq
      } catch (error) {
        if (stopped || stop.signal.aborted) return
        if (error instanceof Error && /\b404\b/u.test(error.message)) return
        errors += 1
      }
      if (stopped) return
      const base = running ? RUNNING_MS : QUIET_MS
      const delay = errors > 0 ? Math.min(base * 2 ** errors, 60_000) : base
      timer = setTimeout(() => { void look() }, delay)
    }
    void look()
    return () => {
      stopped = true
      stop.abort()
      clearTimeout(timer)
    }
  }, [session, active, refresh])
  return { tick: tick + refresh, state: state?.state ?? null, network: state?.network ?? null }
}

/** The entries loaded so far, oldest first. */
interface Entries { entries: readonly Entry[]; more: boolean; busy: boolean; error: string | undefined; earlier: () => void }

/** The newest page comes first, then what a running session adds at each tick, and earlier pages on demand. */
function useEntries(session: string, active: boolean, tick: number): Entries {
  const [state, setState] = useState<{ entries: readonly Entry[]; more: boolean; busy: boolean; error: string | undefined }>({ entries: [], more: false, busy: false, error: undefined })
  // The oldest and the newest entry loaded, which the next page is asked from.
  const edges = useRef<{ oldest: number | undefined; newest: number | undefined }>({ oldest: undefined, newest: undefined })
  useEffect(() => {
    if (!active) return
    const stop = new AbortController()
    const load = async (): Promise<void> => {
      setState((before) => ({ ...before, busy: true }))
      try {
        if (edges.current.newest === undefined) {
          const page = await get<Page>('entries', session, {}, stop.signal)
          if (stop.signal.aborted) return
          edges.current = { oldest: page.entries[0]?.seq, newest: page.entries.at(-1)?.seq }
          setState({ entries: page.entries, more: page.more, busy: false, error: undefined })
          return
        }
        // Everything the session added since, every page of it.
        const added: Entry[] = []
        let { newest } = edges.current
        for (;;) {
          const page = await get<Page>('entries', session, { after: String(newest) }, stop.signal)
          if (stop.signal.aborted) return
          added.push(...page.entries)
          newest = page.entries.at(-1)?.seq ?? newest
          if (!page.more || page.entries.length === 0) break
        }
        edges.current.newest = newest
        setState((before) => ({ ...before, entries: added.length === 0 ? before.entries : [...before.entries, ...added], busy: false, error: undefined }))
      } catch (error) {
        if (!stop.signal.aborted) setState((before) => ({ ...before, error: message(error), busy: false }))
      }
    }
    void load()
    return () => { stop.abort() }
  }, [session, active, tick])
  // `busy` is not enough: loading what the session added since clears it while this still waits.
  const loadingEarlier = useRef(false)
  const earlierAbort = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => { earlierAbort.current?.abort() }, [session])
  const earlier = useCallback(async (): Promise<void> => {
    const { oldest } = edges.current
    if (oldest === undefined || loadingEarlier.current) return
    loadingEarlier.current = true
    const controller = new AbortController()
    earlierAbort.current = controller
    setState((before) => ({ ...before, busy: true }))
    try {
      const page = await get<Page>('entries', session, { before: String(oldest) }, controller.signal)
      if (controller.signal.aborted) return
      edges.current.oldest = page.entries[0]?.seq ?? oldest
      setState((before) => ({ ...before, entries: [...page.entries, ...before.entries], more: page.more, busy: false, error: undefined }))
    } catch (error) {
      if (!controller.signal.aborted) setState((before) => ({ ...before, error: message(error), busy: false }))
    } finally {
      if (earlierAbort.current === controller) earlierAbort.current = undefined
      loadingEarlier.current = false
    }
  }, [session])
  return { ...state, earlier }
}

/** What a section shows while its answer is not there: a note, its failure's words, or the section. */
function Show<T>({ loaded, t, children }: { loaded: Loaded<T>; t: Translate | undefined; children: (value: T) => ReactNode }) {
  const tr = useTranslate(t)
  if (loaded.value === undefined) return <p className={loaded.error === undefined ? css.note : css.error}>{loaded.error === undefined ? tr('loading') : engineAnswered(tr, loaded.error)}</p>
  return <>{children(loaded.value)}</>
}

/** In the sidebar on the right: this session. Keyed by the session, so nothing of one shows in another's tab. */
export function SessionInfoTab({ sessionId, useTabInfo, t }: PropsRuntime<'sidebar.right.pane.tab'> & Partial<SessionInfoInjected>) {
  const tr = useTranslate(t)
  const { tab } = useTabInfo()
  return <div className={css.tab}><SessionInfo key={String(sessionId)} session={String(sessionId)} t={tr} visible={tab.visible} /></div>
}

/** Beside Trajectory, in place of the chat. The engine mounts only the view that is open, so it is always on screen. */
export function SessionInfoView({ sessionId, t }: PropsRuntime<'conversation.view'> & Partial<SessionInfoInjected>) {
  const tr = useTranslate(t)
  return <div className={`${css.tab} ${css.view}`}><SessionInfo key={String(sessionId)} session={String(sessionId)} t={tr} visible /></div>
}

/** The pane of one session: its tabs and Refresh over the section shown. */
function SessionInfo({ session, visible, t }: { session: string; visible: boolean; t: Translate }) {
  const tr = useTranslate(t)
  const id = useId()
  const [section, setSection] = useState<Section>('overview')
  const [refresh, setRefresh] = useState(0)
  // Where the last link led. Choosing a tab forgets it.
  const [target, setTarget] = useState<Target | undefined>(undefined)
  const { tick, state, network: revision } = useTick(session, visible, refresh)
  const watched = revision !== null
  const go = (to: Target): void => {
    setTarget(to)
    setSection(to.section)
  }
  const overview = useLoad<Overview>(session, 'overview', visible && (section === 'overview' || section === 'network' || section === 'data'), tick)
  const detail = useLoad<Detail>(session, 'detail', visible && (section === 'prompt' || section === 'context'), tick)
  const network = useLoad<Network>(session, 'network', visible && watched && (section === 'overview' || section === 'trace' || section === 'network'), (revision ?? 0) + refresh)
  const { entries, more, busy, error, earlier } = useEntries(session, visible && (section === 'trace' || section === 'network' || section === 'data'), tick)
  // The tabs are a list with at least one item, as the tabs want: SECTIONS is never empty.
  const [first, ...rest] = SECTIONS.filter(({ value }) => value !== 'network' || watched).map(({ value, key }) => ({ value, label: tr(key), id: `${id}-${value}`, panelId: `${id}-${value}-panel` }))
  const items = [first!, ...rest] as [SegmentedTab<Section>, ...SegmentedTab<Section>[]]
  return (
    <div className={css.pane}>
      <div className={css.toolbar}>
        <SegmentedTabs
          items={items}
          label={tr('sectionsAria')}
          onChange={(value) => { setTarget(undefined); setSection(value) }}
          size="sm"
          value={section}
        />
        <Tooltip delayMs={500} label={tr('refresh')} portal side="bottom">
          <button aria-label={tr('refresh')} className={css.refresh} onClick={() => { setRefresh((n) => n + 1) }} type="button">
            <IconRefreshOutlineRegular size={16} />
          </button>
        </Tooltip>
      </div>
      {/* Its key makes each section start at its top. */}
      <div className={css.body} id={`${id}-${section}-panel`} key={section}>
        {section === 'overview' ? <Show loaded={overview} t={t}>{(value) => <OverviewSection go={go} network={network.value} overview={value} t={t} />}</Show> : null}
        {section === 'trace' ? (
          <TraceSection busy={busy} earlier={() => { void earlier() }} entries={entries} error={error} go={go} live={state === 'running'} more={more} network={network.value} session={session} span={target?.section === 'trace' ? target.span : undefined} t={t} />
        ) : null}
        {section === 'network' ? (
          watched ? (
            <Show loaded={network} t={t}>
              {(value) => (
                <NetworkSection
                  busy={busy}
                  earlier={() => { void earlier() }}
                  entries={entries}
                  go={go}
                  live={state === 'running'}
                  look={(id, at) => get<Inside>('request', session, { id: String(id), at: String(at) })}
                  more={more}
                  network={value}
                  request={target?.section === 'network' ? target.request : undefined}
                  session={session}
                  subagents={overview.value?.children ?? []}
                  t={t}
                />
              )}
            </Show>
          ) : <p className={css.note}>{tr('networkOff')}</p>
        ) : null}
        {section === 'prompt' ? <Show loaded={detail} t={t}>{(value) => <PromptSection detail={value} t={t} />}</Show> : null}
        {section === 'context' ? <Show loaded={detail} t={t}>{(value) => <ContextSection detail={value} t={t} />}</Show> : null}
        {section === 'data' ? (
          <DataSection busy={busy} earlier={() => { void earlier() }} entries={entries} error={error} more={more} overview={overview.value} session={session} t={t} />
        ) : null}
      </div>
    </div>
  )
}
