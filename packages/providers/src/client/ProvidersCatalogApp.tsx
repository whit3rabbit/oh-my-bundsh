/** Searchable, local-first, icon-rich Providers catalog Settings page with inline drill-down setup. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { ProviderCatalogEntry, ProviderGroup } from '../types.ts'
import type {
  ClientContext,
  ClientRemote,
  ConfigFormsDescribe,
  ConfigurableProvider,
  CredentialInfo,
  DshPrimitives,
} from './dsh-types.ts'
import {
  asObject,
  countByTab,
  ENDPOINTS_NS,
  filterProviders,
  groupProviders,
  hostOf,
  isLoopback,
  keyRefFor,
  normalizeBaseURL,
  servesInFull,
  UNKNOWN_CONTEXT_WINDOW,
  type ProviderFilterTab,
} from './filter.ts'
import { aboutModels, refreshList } from './model-list.ts'
import { hostText, labelText } from './host-text.ts'
import { trOf, type Key, type Translate } from './locales.ts'
import { grantStatus, signOut, type GrantStatus } from './oauth.ts'
import { ProviderIcon } from './ProviderIcon.tsx'
import { ProviderSetupView, type ExistingEndpoint } from './ProviderSetupModal.tsx'
import { askAll, canRefresh, discoveryRequest, REFRESH_LIMIT, savedModels, type RefreshAnswer } from './refresh.ts'
import { RefreshView, type RefreshResult } from './RefreshView.tsx'

export interface ProvidersCatalogAppProps {
  readonly ctx: ClientContext
  readonly ui: DshPrimitives
  readonly remote: ClientRemote
  readonly configForms: ConfigFormsDescribe
  /** The framework's `t` seat for this section's locale namespace, when it arrived. */
  readonly t?: Translate
}

const FILTER_TABS: readonly { readonly id: ProviderFilterTab; readonly key: Key }[] = [
  { id: 'all', key: 'tabAll' },
  { id: 'local', key: 'tabLocal' },
  { id: 'free', key: 'tabFree' },
  { id: 'gateway', key: 'tabGateways' },
  { id: 'hosted', key: 'tabHosted' },
  { id: 'configured', key: 'tabConfigured' },
]

/** The fixed words of each catalog group, in the page's language. */
function sectionCopy(group: ProviderGroup, tr: Translate): { title: string; subtitle: string } {
  return group === 'local'
    ? { title: tr('sectionLocal'), subtitle: tr('sectionLocalHint') }
    : group === 'gateway'
      ? { title: tr('sectionGateways'), subtitle: tr('sectionGatewaysHint') }
      : { title: tr('sectionHosted'), subtitle: tr('sectionHostedHint') }
}

/** In the `All` view without a search query, show all local servers and the top 12 curated gateways/hosted. */
const ALL_TAB_GROUP_LIMIT: Readonly<Record<ProviderGroup, number | undefined>> = {
  local: undefined,
  gateway: 12,
  hosted: 12,
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined
}

function asHeaders(value: unknown): Record<string, string> | undefined {
  const obj = asObject(value)
  if (!obj) return undefined
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') out[k] = v
  }
  return Object.keys(out).length > 0 ? out : undefined
}

/** A server that never answers must not hold up the others. */
const ANSWER_TIMEOUT_MS = 30_000

async function askForModels(remote: ClientRemote, provider: ExistingEndpoint): Promise<RefreshAnswer> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<RefreshAnswer>((resolve) => {
    timer = setTimeout(() => resolve({ error: `No answer after ${ANSWER_TIMEOUT_MS / 1000} seconds.` }), ANSWER_TIMEOUT_MS)
  })
  try {
    const asked = remote.llm.discoverModels(ENDPOINTS_NS, discoveryRequest(provider))
      .then((answer): RefreshAnswer => answer.ok ? { served: answer.value } : { error: answer.error.message })
    return await Promise.race([asked, late])
  } catch (cause) {
    return { error: cause instanceof Error ? cause.message : String(cause) }
  } finally {
    clearTimeout(timer)
  }
}

function SearchIcon() {
  return (
    <svg className="bpv-search-icon" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" aria-hidden="true">
      <circle cx="7" cy="7" r="4.5" />
      <path d="m10.5 10.5 3 3" />
    </svg>
  )
}

export function ProvidersCatalogApp({ ctx, ui, remote, configForms, t }: ProvidersCatalogAppProps) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [entries, setEntries] = useState<readonly ProviderCatalogEntry[]>([])
  const [directory, setDirectory] = useState<readonly ConfigurableProvider[]>([])
  const [configured, setConfigured] = useState<ReadonlyMap<string, ExistingEndpoint>>(new Map())
  const [needsDefault, setNeedsDefault] = useState<boolean>(false)
  const [writable, setWritable] = useState<boolean>(true)
  const [catalogLoaded, setCatalogLoaded] = useState<boolean>(false)
  const [stateLoaded, setStateLoaded] = useState<boolean>(false)
  const [catalogError, setCatalogError] = useState<string | undefined>()
  const [stateError, setStateError] = useState<string | undefined>()
  const [toast, setToast] = useState<string | undefined>()
  const catalogSeqRef = useRef(0)
  const stateSeqRef = useRef(0)
  const loadError = catalogError ?? stateError
  const status: 'loading' | 'ready' | 'error' = loadError !== undefined ? 'error' : (catalogLoaded && stateLoaded ? 'ready' : 'loading')

  const [query, setQuery] = useState<string>('')
  const [tab, setTab] = useState<ProviderFilterTab>('all')
  const [hideUnofficial, setHideUnofficial] = useState<boolean>(false)
  const [expandedGroups, setExpandedGroups] = useState<Readonly<Partial<Record<ProviderGroup, boolean>>>>({})
  const [activeTarget, setActiveTarget] = useState<
    | { readonly kind: 'entry'; readonly entry: ProviderCatalogEntry }
    | { readonly kind: 'custom' }
    | { readonly kind: 'existing'; readonly existing: ExistingEndpoint }
    | undefined
  >()
  const [removal, setRemoval] = useState<{ readonly existing: ExistingEndpoint; readonly busy: boolean; readonly error?: string } | undefined>()

  /** Providers whose servers have not answered yet. */
  const [asking, setAsking] = useState<ReadonlySet<string>>(new Set())
  /** The shared list is on its way, which can take longer than the servers. */
  const [listing, setListing] = useState<boolean>(false)
  /** Which subscription grants exist, for the sign-in panels and their status lines. */
  const [oauthStatus, setOauthStatus] = useState<GrantStatus>({})
  const refreshing = asking.size > 0 || listing
  const [refreshed, setRefreshed] = useState<readonly RefreshResult[] | undefined>()

  const loadCatalog = useCallback(async (): Promise<void> => {
    const seq = ++catalogSeqRef.current
    try {
      const res = await fetch('/api/bundsh-providers/catalog', {
        credentials: 'same-origin',
        headers: { accept: 'application/json' },
      })
      if (seq !== catalogSeqRef.current) return
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const body = await res.json() as { ok: boolean; data?: ProviderCatalogEntry[]; error?: string }
      if (seq !== catalogSeqRef.current) return
      if (!body.ok || !Array.isArray(body.data)) throw new Error(body.error ?? 'Failed to load provider catalog.')
      setEntries(body.data)
      setCatalogError(undefined)
      setCatalogLoaded(true)
    } catch (cause) {
      if (seq !== catalogSeqRef.current) return
      setCatalogError(cause instanceof Error ? cause.message : String(cause))
    }
  }, [])

  const loadState = useCallback(async (): Promise<void> => {
    const seq = ++stateSeqRef.current
    try {
      const [dirRes, modelCatRes] = await Promise.all([
        remote.llm.listConfigurableProviders(),
        remote.models.catalog(),
        configForms.ensure(),
      ])
      if (seq !== stateSeqRef.current) return
      if (!dirRes.ok) throw new Error(dirRes.error.message)
      if (!modelCatRes.ok) throw new Error(modelCatRes.error.message)
      const view = configForms.getSnapshot().view
      const nsRow = view?.namespaces.find(n => n.ns === ENDPOINTS_NS)
      const providersObj = asObject(asObject(nsRow?.value)?.providers)
      const ownedObj = asObject(asObject(nsRow?.user)?.providers)
      const inheritedObj = asObject(asObject(nsRow?.base)?.providers)

      const saved = dirRes.value.flatMap((dir) => {
        const profile = dir.settingsNs === ENDPOINTS_NS ? asObject(providersObj?.[dir.provider]) : undefined
        if (!profile) return []
        return [{ dir, profile, keyRef: asString(profile.apiKeyEnv) }]
      })

      const keyRefs = [...new Set(saved.flatMap(s => (s.keyRef ? [s.keyRef] : [])))]
      const keyStates: Record<string, CredentialInfo> = {}
      for (let i = 0; i < keyRefs.length; i += 64) {
        const resp = await remote.credentials.describe(keyRefs.slice(i, i + 64))
        if (seq !== stateSeqRef.current) return
        if (resp.ok) Object.assign(keyStates, resp.value)
      }

      const map = new Map<string, ExistingEndpoint>()
      for (const { dir, profile, keyRef } of saved) {
        const ownedProfile = asObject(ownedObj?.[dir.provider])
        map.set(dir.provider, {
          id: dir.provider,
          displayName: asString(profile.displayName) ?? dir.displayName,
          api: asString(profile.api),
          baseURL: asString(profile.baseURL) ?? '',
          models: savedModels(nsRow, dir.provider) ?? [],
          headers: asHeaders(ownedProfile?.headers ?? profile.headers),
          keyRef,
          keyless: profile.keyless === true,
          key: keyRef ? keyStates[keyRef] : undefined,
          removable: Boolean(ownedObj && Object.hasOwn(ownedObj, dir.provider) && !(inheritedObj && Object.hasOwn(inheritedObj, dir.provider))),
          error: dir.error,
          declared: dir.declared,
          liveListing: dir.liveListing,
        })
      }

      const { default: def, groups } = modelCatRes.value
      const usableDefault = groups.some(g => g.id === def.provider && g.models.some(m => m.id === def.model))

      setDirectory(dirRes.value)
      setConfigured(map)
      setNeedsDefault(!usableDefault)
      setWritable(Boolean(view?.writable && nsRow))
      setStateError(undefined)
      setStateLoaded(true)
    } catch (cause) {
      if (seq !== stateSeqRef.current) return
      setStateError(cause instanceof Error ? cause.message : String(cause))
    }
  }, [remote, configForms])

  useEffect(() => {
    void Promise.all([loadCatalog(), loadState()])
  }, [loadCatalog, loadState])

  // Subscription grants are read only while one of their setup views is open:
  // the route answers from the local store, but the page has no reason to ask
  // before then.
  const loadOauthStatus = useCallback(async (): Promise<void> => {
    setOauthStatus(await grantStatus())
  }, [])
  useEffect(() => {
    const target = activeTarget?.kind === 'entry' ? activeTarget.entry : undefined
    if (target?.oauth === undefined) return
    void loadOauthStatus()
  }, [activeTarget, loadOauthStatus])

  useEffect(() => {
    const refresh = (): void => { void loadState() }
    const onReconnect = (): void => {
      void loadState()
      if (entries.length === 0 || catalogError !== undefined) void loadCatalog()
    }
    const disposers = [
      remote.$on('settings/document-updated', refresh),
      remote.$on('credentials/record-updated', refresh),
      remote.$on('credentials/reference-updated', refresh),
      remote.$on('llm/adapters-updated', refresh),
      ctx.on('connection/reset', onReconnect),
    ]
    return () => { for (const d of disposers) d() }
  }, [ctx, remote, loadState, loadCatalog, entries.length, catalogError])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(undefined), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const setupKey = activeTarget === undefined ? undefined : activeTarget.kind === 'entry'
    ? `entry:${activeTarget.entry.provider}`
    : activeTarget.kind === 'existing'
      ? `existing:${activeTarget.existing.id}`
      : 'custom'
  // Back from a provider, the keyboard goes on from its card.
  const cameFrom = useRef<string | undefined>(undefined)
  const pageRef = useRef<HTMLElement>(null)
  useEffect(() => {
    const card = cameFrom.current
    cameFrom.current = setupKey
    if (setupKey !== undefined || card === undefined) return
    const { activeElement } = document
    if (activeElement === null || activeElement === document.body) [...pageRef.current?.querySelectorAll<HTMLElement>('[data-card]') ?? []].find(({ dataset }) => dataset['card'] === card)?.focus()
  }, [setupKey])

  // Press `/` on the catalog view to jump directly to the search box.
  useEffect(() => {
    if (activeTarget || refreshed) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const target = event.target as HTMLElement | null
      const tag = target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return
      event.preventDefault()
      searchInputRef.current?.focus()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [activeTarget, refreshed])

  const configuredIds = useMemo(() => new Set(configured.keys()), [configured])

  const customConfigured = useMemo(() => {
    const catalogIds = new Set(entries.map(e => e.provider))
    return [...configured.values()].filter(e => !catalogIds.has(e.id))
  }, [configured, entries])

  const filteredCustomConfigured = useMemo(() => {
    const tokens = query.trim().toLowerCase().split(/\s+/u).filter(Boolean)
    if (tokens.length === 0) return customConfigured
    return customConfigured.filter((e) => {
      const hay = `${e.displayName} ${e.id} ${e.baseURL} ${e.api ?? ''}`.toLowerCase()
      return tokens.every(t => hay.includes(t))
    })
  }, [customConfigured, query])

  const counts = useMemo(
    () => countByTab(entries, configuredIds, customConfigured.length),
    [entries, configuredIds, customConfigured.length],
  )
  const filtered = useMemo(
    () => filterProviders(entries, { query, tab, configuredIds, hideUnofficial }),
    [entries, query, tab, configuredIds, hideUnofficial],
  )
  const sections = useMemo(() => groupProviders(filtered), [filtered])

  /** The subscriptions that this plugin signs in to. The engine asks for a list without their sign-in. */
  const ours = useMemo(() => new Set(entries.filter(entry => entry.oauth?.kind === 'plugin').map(entry => entry.provider)), [entries])
  const reservedIds = useMemo(() => entries.map(entry => entry.provider), [entries])
  const refreshable = useMemo(() => [...configured.values()].filter(provider => canRefresh(provider) && !ours.has(provider.id)), [configured, ours])

  const handleRefresh = async (providers: readonly ExistingEndpoint[]): Promise<void> => {
    if (refreshing) return
    setAsking(new Set(providers.map(p => p.id)))
    const entryOf = (id: string): ProviderCatalogEntry | undefined => entries.find(e => e.provider === id)
    // Someone who only uses models of their own must not go online for this.
    const wanted = providers.some(({ id, baseURL }) => servesInFull(entryOf(id), baseURL) && !isLoopback(baseURL))
    setListing(wanted)
    const list = wanted ? refreshList() : undefined
    const answers = new Map<string, RefreshAnswer>()
    await askAll(providers, REFRESH_LIMIT, async (provider) => {
      answers.set(provider.id, await askForModels(remote, provider))
      setAsking((prev) => {
        const next = new Set(prev)
        next.delete(provider.id)
        return next
      })
    })
    await list
    const results = await Promise.all(providers.map(async ({ id, displayName, declared, api, baseURL }): Promise<RefreshResult> => {
      const entry = entryOf(id)
      const answer = answers.get(id)!
      const about = await aboutModels(id, baseURL ? normalizeBaseURL(api ?? '', baseURL) : '', 'served' in answer ? answer.served.map(model => model.id) : [])
      return {
        id,
        displayName,
        // What the form gives a new model. The engine knows the models of the providers it ships.
        newModels: declared === false
          ? { contextFallback: undefined, about }
          : { contextFallback: entry?.contextWindow ?? UNKNOWN_CONTEXT_WINDOW, known: servesInFull(entry, baseURL), api, about },
        answer,
      }
    }))
    setListing(false)
    setRefreshed(results)
  }

  const refreshControl = (provider: ExistingEndpoint) => (
    <div className="bpv-cell-foot">
      {ours.has(provider.id) ? <span className="bpv-hint">{tr('ourListNote')}</span> : canRefresh(provider) ? (
        <ui.Button
          variant="ghost"
          size="sm"
          disabled={!writable || refreshing}
          aria-label={tr('refreshOneAria', { name: provider.displayName })}
          onClick={() => void handleRefresh([provider])}
        >
          {asking.has(provider.id) ? tr('refreshing') : tr('refresh')}
        </ui.Button>
      ) : <span className="bpv-hint">{tr('engineListNote')}</span>}
    </div>
  )

  const handleConfirmRemove = async (): Promise<void> => {
    if (!removal || removal.busy) return
    const { existing } = removal
    setRemoval({ existing, busy: true })
    try {
      if (existing.keyRef === keyRefFor(existing.id) && existing.key?.configured && existing.key.writable) {
        const res = await remote.credentials.unset(existing.keyRef)
        if (!res.ok) throw new Error(res.error.message)
      }
      const res = await remote.settings.mutate(ENDPOINTS_NS, [{ op: 'unset', path: ['providers', existing.id] }], undefined)
      if (!res.ok) throw new Error(res.error.message)
      configForms.acceptView(res.value)
      if (ours.has(existing.id)) await signOut(existing.id)
      setRemoval(undefined)
      setActiveTarget(undefined)
      setToast(tr('removedToast', { name: existing.displayName }))
      await loadState()
    } catch (cause) {
      setRemoval({ existing, busy: false, error: cause instanceof Error ? cause.message : String(cause) })
    }
  }

  const removalModal = removal ? (
    <ui.Modal
      open
      tone="warning"
      backdropBlur={false}
      title={tr('removeTitle', { name: removal.existing.displayName })}
      closeLabel={tr('close')}
      description={ours.has(removal.existing.id)
        ? tr('removeSignsOut')
        : tr('removeDeletesKey')}
      onClose={() => { if (!removal.busy) setRemoval(undefined) }}
      footer={(
        <div className="bpv-footer-right">
          <ui.Button variant="outline" size="sm" disabled={removal.busy} onClick={() => setRemoval(undefined)}>
            {tr('cancel')}
          </ui.Button>
          <ui.Button variant="primary" size="sm" disabled={removal.busy} onClick={() => void handleConfirmRemove()}>
            {removal.busy ? tr('removing') : tr('remove')}
          </ui.Button>
        </div>
      )}
    >
      {removal.error && <div className="bpv-banner bpv-banner-err" role="alert">{removal.error}</div>}
    </ui.Modal>
  ) : null

  if (activeTarget && setupKey) {
    return (
      <>
        <ProviderSetupView
          key={setupKey}
          ui={ui}
          remote={remote}
          configForms={configForms}
          t={t}
          directory={directory}
          reservedIds={reservedIds}
          entry={activeTarget.kind === 'entry' ? activeTarget.entry : undefined}
          existing={
            activeTarget.kind === 'existing'
              ? activeTarget.existing
              : activeTarget.kind === 'entry'
                ? configured.get(activeTarget.entry.provider)
                : undefined
          }
          needsDefault={needsDefault}
          writable={writable}
          modalOpen={Boolean(removal)}
          oauthStatus={oauthStatus}
          onOauthChanged={() => { void loadOauthStatus(); void loadState() }}
          onClose={() => setActiveTarget(undefined)}
          onSaved={(msg) => {
            setActiveTarget(undefined)
            setToast(msg)
            void loadState()
          }}
          onAskRemove={existing => setRemoval({ existing, busy: false })}
        />
        {removalModal}
      </>
    )
  }

  if (refreshed) {
    return (
      <RefreshView
        ui={ui}
        remote={remote}
        configForms={configForms}
        t={t}
        results={refreshed}
        onClose={() => setRefreshed(undefined)}
        onSaved={(msg) => {
          setRefreshed(undefined)
          setToast(msg)
          void loadState()
        }}
      />
    )
  }

  const progressive = tab === 'all' && query.trim() === ''

  return (
    <section ref={pageRef} className="bpv-root">
      <header className="bpv-header">
        <div className="bpv-title-block">
          <h2 className="bpv-title">{tr('title')}</h2>
          <p className="bpv-subtitle">
            {tr('subtitle', { count: entries.length || '300+' })}
          </p>
        </div>
        <div className="bpv-header-actions">
          {tab === 'configured' && refreshable.length > 0 && (
            <ui.Button
              variant="outline"
              size="sm"
              disabled={!writable || refreshing}
              aria-describedby="bundsh-providers-refresh"
              onClick={() => void handleRefresh(refreshable)}
            >
              {asking.size > 0 ? tr('refreshingLeft', { count: asking.size }) : listing ? tr('updatingPrices') : tr('refreshAll', { count: refreshable.length })}
            </ui.Button>
          )}
          <ui.Button variant="outline" size="sm" data-card="custom" disabled={!writable} onClick={() => setActiveTarget({ kind: 'custom' })}>
            {tr('addCustom')}
          </ui.Button>
        </div>
      </header>
      {tab === 'configured' && refreshable.length > 0 && <p id="bundsh-providers-refresh" className="bpv-hint">{tr('refreshAllTitle')}</p>}

      <div role="status" style={{ display: 'contents' }}>{toast && <div className="bpv-banner bpv-banner-ok">{toast}</div>}</div>
      {loadError && (
        <div className="bpv-banner bpv-banner-err" role="alert">
          <span>{hostText(loadError, tr)}</span>{' '}
          <ui.Button variant="outline" size="sm" onClick={() => { void Promise.all([loadCatalog(), loadState()]) }}>
            {tr('retry')}
          </ui.Button>
        </div>
      )}

      <div className="bpv-toolbar">
        <div className="bpv-search-wrap">
          <SearchIcon />
          <input
            ref={searchInputRef}
            type="text"
            className="bpv-search"
            placeholder={tr('searchPlaceholder')}
            aria-label={tr('searchAria')}
            value={query}
            onChange={e => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && filtered.length === 1) {
                e.preventDefault()
                setActiveTarget({ kind: 'entry', entry: filtered[0]! })
              } else if (e.key === 'Escape' && query) {
                e.stopPropagation()
                setQuery('')
              }
            }}
          />
          {query ? (
            <button
              type="button"
              className="bpv-search-clear"
              aria-label={tr('clearSearchAria')}
              onClick={() => { setQuery(''); searchInputRef.current?.focus() }}
            >
              ×
            </button>
          ) : (
            <span className="bpv-search-kbd" aria-hidden="true">/</span>
          )}
        </div>
        <div className="bpv-tabs" role="group" aria-label={tr('tabsAria')}>
          {FILTER_TABS.map(({ id, key }) => {
            const count = counts[id]
            const active = tab === id
            return (
              <button
                key={id}
                type="button"
                aria-pressed={active}
                className={active ? 'bpv-tab bpv-tab-active' : 'bpv-tab'}
                onClick={() => setTab(id)}
              >
                <span>{tr(key)}</span>
                <span className="bpv-tab-count">{count}</span>
              </button>
            )
          })}
          <button
            type="button"
            className={hideUnofficial ? 'bpv-toggle-pill bpv-toggle-pill-on' : 'bpv-toggle-pill'}
            aria-pressed={hideUnofficial}
            onClick={() => setHideUnofficial(v => !v)}
          >
            {hideUnofficial ? tr('officialOnly') : tr('hideUnofficial')}
          </button>
        </div>
      </div>

      {status === 'loading' && (
        <div className="bpv-empty">{tr('loading')}</div>
      )}

      {status === 'ready' && sections.length === 0 && (tab !== 'configured' || filteredCustomConfigured.length === 0) && (
        <div className="bpv-empty">
          {tab === 'configured' && customConfigured.length === 0
            ? tr('emptyConfigured')
            : tr('emptyMatch', { query })}
        </div>
      )}

      {/* Not `hidden`, which the style of this list overrides. Before that, a saved provider would open as a new one. */}
      {stateLoaded && <div className="bpv-sections">
        {tab === 'configured' && filteredCustomConfigured.length > 0 && (
          <div className="bpv-section">
            <div className="bpv-section-head">
              <div className="bpv-section-title-row">
                <h3 className="bpv-section-title">{tr('customEndpoints')}</h3>
                <span className="bpv-section-count">{filteredCustomConfigured.length}</span>
              </div>
            </div>
            <div className="bpv-grid">
              {filteredCustomConfigured.map(item => (
                <div key={item.id} className="bpv-cell">
                  <button
                    type="button"
                    className="bpv-card bpv-card-configured"
                    data-card={`existing:${item.id}`}
                    onClick={() => setActiveTarget({ kind: 'existing', existing: item })}
                  >
                    <div className="bpv-card-top">
                      <ProviderIcon textIcon={item.displayName.slice(0, 2).toUpperCase()} color="#475569" />
                      <div className="bpv-card-title-wrap">
                        <span className="bpv-card-name">{item.displayName}</span>
                        <span className="bpv-card-id">{item.id}</span>
                      </div>
                    </div>
                    <div className="bpv-card-badges">
                      <span className="bpv-badge bpv-badge-ok">{tr('badgeConfigured')}</span>
                      {item.key?.configured === false && <span className="bpv-badge bpv-badge-warn">{tr('badgeKeyMissing')}</span>}
                      {item.api && <span className="bpv-badge">{item.api}</span>}
                    </div>
                    <div className="bpv-card-foot">
                      <span className="bpv-card-host">{hostOf(item.baseURL) || tr('hostCustom')}</span>
                      <span className="bpv-card-cta">{tr('edit')}</span>
                    </div>
                  </button>
                  {refreshControl(item)}
                </div>
              ))}
            </div>
          </div>
        )}

        {sections.map((section) => {
          const limit = progressive && !expandedGroups[section.group]
            ? ALL_TAB_GROUP_LIMIT[section.group]
            : undefined
          const visibleEntries = limit !== undefined && section.entries.length > limit
            ? section.entries.slice(0, limit)
            : section.entries
          const hiddenCount = section.entries.length - visibleEntries.length
          return (
            <div key={section.group} className="bpv-section">
              <div className="bpv-section-head">
                <div className="bpv-section-title-row">
                  <h3 className="bpv-section-title">{sectionCopy(section.group, tr).title}</h3>
                  <span className="bpv-section-count">{section.entries.length}</span>
                </div>
                <p className="bpv-section-sub">{sectionCopy(section.group, tr).subtitle}</p>
              </div>
              <div className="bpv-grid">
                {visibleEntries.map((entry) => {
                  const saved = configured.get(entry.provider)
                  const isChina = entry.tags.includes('china')
                  const isFree = entry.hasFree === true || entry.tags.includes('free')
                  const note = entry.freeNote ?? (entry.authHint !== undefined ? hostText(entry.authHint, tr) : entry.label && labelText(entry.label, tr))
                  return (
                    <div key={entry.provider} className="bpv-cell">
                      <button
                        type="button"
                        className={saved ? 'bpv-card bpv-card-configured' : 'bpv-card'}
                        data-card={`entry:${entry.provider}`}
                        onClick={() => setActiveTarget({ kind: 'entry', entry })}
                      >
                        <div className="bpv-card-top">
                          <ProviderIcon icon={entry.icon} textIcon={entry.textIcon} color={entry.color} />
                          <div className="bpv-card-title-wrap">
                            <span className="bpv-card-name">{entry.displayName}</span>
                            <span className="bpv-card-id">
                              {entry.provider}
                              {entry.alias ? ` · ${entry.alias}` : ''}
                            </span>
                          </div>
                        </div>
                        <div className="bpv-card-badges">
                          {saved && <span className="bpv-badge bpv-badge-ok">{tr('badgeConfigured')}</span>}
                          {saved?.key?.configured === false && <span className="bpv-badge bpv-badge-warn">{tr('badgeKeyMissing')}</span>}
                          {entry.group === 'local' && <span className="bpv-badge bpv-badge-local">{tr('badgeLocal')}</span>}
                          {isFree && <span className="bpv-badge bpv-badge-free">{tr('badgeFree')}</span>}
                          {isChina && <span className="bpv-badge bpv-badge-china">{tr('badgeChina')}</span>}
                          {entry.api === 'anthropic-messages' && <span className="bpv-badge">Anthropic</span>}
                          {entry.api === 'openai-responses' && <span className="bpv-badge">Responses</span>}
                          {entry.api === 'google-generative-ai' && <span className="bpv-badge">Gemini</span>}
                          {entry.headers && Object.keys(entry.headers).length > 0 && (
                            <span className="bpv-badge">{tr('badgeHeaders')}</span>
                          )}
                        </div>
                        {note && <p className="bpv-card-note">{note}</p>}
                        <div className="bpv-card-foot">
                          <span className="bpv-card-host">
                            {hostOf(saved?.baseURL || entry.baseURL || entry.website || entry.keyURL || '') || (entry.shipped ? tr('builtIn') : '')}
                          </span>
                          <span className="bpv-card-cta">{saved ? tr('edit') : tr('configure')}</span>
                        </div>
                      </button>
                      {saved && refreshControl(saved)}
                    </div>
                  )
                })}
              </div>
              {hiddenCount > 0 && (
                <button
                  type="button"
                  className="bpv-show-more"
                  onClick={() => setExpandedGroups(prev => ({ ...prev, [section.group]: true }))}
                >
                  {tr('showMore', {
                    count: section.entries.length,
                    kind: section.group === 'gateway' ? tr('kindGateways') : tr('kindHosted'),
                    more: hiddenCount,
                  })}
                </button>
              )}
            </div>
          )
        })}
      </div>}

      {removalModal}
    </section>
  )
}
