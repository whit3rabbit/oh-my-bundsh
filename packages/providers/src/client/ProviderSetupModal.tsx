/** In-panel setup / edit view for catalog providers and custom OpenAI/Anthropic/Gemini-compatible endpoints. */
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ProviderCatalogEntry } from '../types.ts'
import type {
  ClientRemote,
  ConfigFormsDescribe,
  ConfigurableProvider,
  CredentialInfo,
  DiscoveredModel,
  DshPrimitives,
} from './dsh-types.ts'
import {
  buildEndpointOps,
  COMPATIBLE_APIS,
  DEFAULT_MODEL_NS,
  defaultModelOps,
  ENDPOINTS_NS,
  formatTokensShort,
  headersFromRecord,
  hostOf,
  httpUrl,
  keyRefFor,
  modelFromListing,
  normalizeBaseURL,
  parseTokens,
  REASONING_EFFORTS,
  recordFromHeaders,
  routeIdFor,
  servesInFull,
  splitLabelChips,
  UNKNOWN_CONTEXT_WINDOW,
  validateApiKey,
  type EditableModel,
  type EndpointSignIn,
  type HeaderRow,
} from './filter.ts'
import { aboutModels, NOTHING_KNOWN, type AboutModels } from './model-list.ts'
import { ModelPrice } from './ModelPrice.tsx'
import { OAuthSignIn } from './OAuthSignIn.tsx'
import { ProviderIcon } from './ProviderIcon.tsx'
import { ENGINE_LIST_NOTE, OUR_LIST_NOTE } from './refresh.ts'
import type { GrantStatus } from './oauth.ts'

export interface ExistingEndpoint {
  readonly id: string
  readonly displayName: string
  readonly api?: string
  readonly baseURL: string
  readonly models: readonly EditableModel[]
  readonly headers?: Readonly<Record<string, string>>
  readonly keyRef?: string
  readonly keyless?: boolean
  readonly key?: CredentialInfo
  readonly removable: boolean
  readonly error?: string
  readonly declared?: boolean
  readonly liveListing?: boolean
}

export interface ProviderSetupViewProps {
  readonly ui: DshPrimitives
  readonly remote: ClientRemote
  readonly configForms: ConfigFormsDescribe
  /** Ids of the catalog. A provider of the user's own must not take one, or it would count as that provider. */
  readonly reservedIds: readonly string[]
  readonly directory: readonly ConfigurableProvider[]
  readonly entry: ProviderCatalogEntry | undefined
  readonly existing: ExistingEndpoint | undefined
  readonly needsDefault: boolean
  readonly writable: boolean
  readonly modalOpen: boolean
  /** Which subscription grants exist, for the sign-in panel's status line. */
  readonly oauthStatus?: GrantStatus
  /** Reload the page state, called after a sign-in or sign-out. */
  readonly onOauthChanged?: () => void
  readonly onClose: () => void
  readonly onSaved: (message: string) => void
  readonly onAskRemove?: (existing: ExistingEndpoint) => void
}

function acceptsImages(model: EditableModel): boolean {
  return Array.isArray(model.input) && model.input.includes('image')
}

function hasReasoning(model: EditableModel): boolean {
  return typeof model.reasoningEfforts === 'object' && model.reasoningEfforts !== null && Object.keys(model.reasoningEfforts).length > 0
}

function chipClass(chip: string): string {
  const lower = chip.toLowerCase()
  if (lower.includes('china')) return 'bpv-badge bpv-badge-china'
  // Before "free", because a warning can be about free models.
  if (/unofficial|logged|training|need the opencode app/u.test(lower)) return 'bpv-badge bpv-badge-warn'
  if (lower.includes('free')) return 'bpv-badge bpv-badge-free'
  return 'bpv-badge'
}

export function ProviderSetupView({
  ui,
  remote,
  configForms,
  directory,
  reservedIds,
  entry,
  existing,
  needsDefault,
  writable,
  modalOpen,
  oauthStatus,
  onOauthChanged,
  onClose,
  onSaved,
  onAskRemove,
}: ProviderSetupViewProps) {
  const isCustom = !entry && !existing
  /** Signed in to instead of used with a key. */
  const isSubscription = entry?.oauth !== undefined && entry.oauth.besideKey !== true
  /** This plugin signs in and adds the token, which only goes to the address in the catalog. */
  const isOurs = entry?.oauth?.kind === 'plugin'
  const signedIn = entry?.oauth !== undefined && oauthStatus?.[entry.provider]?.signedIn === true
  const dirEntry = useMemo(
    () => directory.find(d => d.provider === (existing?.id ?? entry?.provider)),
    [directory, existing, entry],
  )
  const isShipped = Boolean(
    entry?.shipped && !existing?.api && dirEntry && dirEntry.declared !== true,
  )
  const isLiveShipped = isShipped && dirEntry?.liveListing === true
  const fetchesLive = !isOurs && (!isShipped || isLiveShipped)

  const initialApi = existing?.api ?? entry?.api ?? 'openai-completions'
  const initialBaseURL = (isOurs ? undefined : existing?.baseURL) ?? entry?.baseURL ?? ''
  const initialName = existing?.displayName && existing.displayName !== existing.id
    ? existing.displayName
    : entry?.displayName ?? ''
  const initialHeaders = headersFromRecord(existing?.headers ?? entry?.headers)

  const [api, setApi] = useState<string>(initialApi)
  const [baseURL, setBaseURL] = useState<string>(initialBaseURL)
  const [displayName, setDisplayName] = useState<string>(initialName)
  const [apiKey, setApiKey] = useState<string>('')
  const [headerRows, setHeaderRows] = useState<HeaderRow[]>(initialHeaders)
  // Keep Custom Headers collapsed by default so Base URL, API Key, and Models fit cleanly on open.
  const [headersOpen, setHeadersOpen] = useState<boolean>(false)
  // The list of a subscription is in the catalog: a fetch would carry no sign-in.
  const [listedModels, setListedModels] = useState<EditableModel[]>(() =>
    (entry?.oauth?.models ?? []).map(({ input, ...model }) =>
      modelFromListing({ ...model, ...(input ? { inputModalities: input } : {}) }, entry?.contextWindow ?? UNKNOWN_CONTEXT_WINDOW, true)))
  const [selectedModels, setSelectedModels] = useState<EditableModel[]>(() => [...(existing?.models ?? listedModels)])
  const [modelFilter, setModelFilter] = useState<string>('')
  const [manualModel, setManualModel] = useState<string>('')
  /** What the shared list says, and for which address: another host has other prices. */
  const [learned, setLearned] = useState<{ readonly address: string; readonly about: AboutModels }>({ address: '', about: NOTHING_KNOWN })
  const [adding, setAdding] = useState<boolean>(false)
  const [listing, setListing] = useState<'idle' | 'loading' | 'loaded'>('idle')
  const [listingError, setListingError] = useState<string | undefined>()
  const [defaultModel, setDefaultModel] = useState<string>('')
  const [saving, setSaving] = useState<boolean>(false)
  const [error, setError] = useState<string | undefined>()
  const [storedId, setStoredId] = useState<string | undefined>()
  const [revision, setRevision] = useState<number | undefined>(() =>
    configForms.getSnapshot().view?.namespaces.find(n => n.ns === ENDPOINTS_NS)?.revision)
  const fetchSeqRef = useRef(0)
  const mountedRef = useRef(true)
  /** Something would be lost: what the user typed or chose, or a sign-in that is under way. */
  const changedRef = useRef(false)
  const signingInRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => { mountedRef.current = false }
  }, [])

  const keyOptional = Boolean(
    (existing && (existing.keyRef === undefined || existing.key?.configured !== false))
      || entry?.keyless === true
      || isSubscription
      || signedIn
      || (isCustom && api !== 'google-generative-ai'),
  )

  const contextFallback = entry?.contextWindow ?? UNKNOWN_CONTEXT_WINDOW
  // The engine has the facts of the models it ships.
  const knowsModels = !isShipped && servesInFull(entry, baseURL)

  const address = httpUrl(baseURL) ? normalizeBaseURL(api, baseURL) : ''
  const about = learned.address === address ? learned.about : NOTHING_KNOWN
  const learn = async (ids: readonly string[]): Promise<AboutModels> => {
    const found = await aboutModels(existing?.id ?? entry?.provider ?? 'custom', address, ids)
    if (mountedRef.current) setLearned(prev => ({ address, about: prev.address === address ? { ...prev.about, ...found } : found }))
    return found
  }
  useEffect(() => {
    void learn((existing?.models ?? []).map(model => model.id))
    // Only for the models that are saved. Others are looked up as they come.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Escape returns to the catalog list (unless a confirmation modal is currently open above us). It is also pressed by
  // accident and to leave a field, so it never throws work away: that takes the Back or Cancel button.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !modalOpen && !saving && !changedRef.current && !signingInRef.current) {
        event.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  }, [modalOpen, saving, onClose])

  const fetchModels = async (silent = false): Promise<void> => {
    if (isOurs) return
    if (!isShipped) {
      if (!baseURL.trim() || !httpUrl(baseURL)) {
        if (!silent) setListingError('Enter a valid Base URL before fetching models.')
        return
      }
      const keyErr = validateApiKey(apiKey, !keyOptional)
      if (keyErr) {
        if (!silent) setListingError(keyErr)
        return
      }
    }
    const seq = ++fetchSeqRef.current
    setListing('loading')
    setListingError(undefined)
    try {
      const trimmedKey = apiKey.trim()
      const request: Record<string, unknown> = isShipped
        ? {
            provider: existing?.id ?? entry!.provider,
            ...(isLiveShipped && baseURL.trim() && httpUrl(baseURL) ? { baseURL: normalizeBaseURL(api, baseURL) } : {}),
            ...(isLiveShipped && trimmedKey ? { apiKey: trimmedKey } : {}),
          }
        : {
            baseURL: normalizeBaseURL(api, baseURL),
            api,
            ...(trimmedKey ? { apiKey: trimmedKey } : {}),
            ...(existing ? { provider: existing.id } : {}),
          }
      const answer = await remote.llm.discoverModels(ENDPOINTS_NS, request)
      if (!mountedRef.current || seq !== fetchSeqRef.current) return
      if (!answer.ok) {
        setListing('idle')
        if (!silent) setListingError(answer.error.message)
        return
      }
      const found = await learn(answer.value.map(model => model.id))
      if (!mountedRef.current || seq !== fetchSeqRef.current) return
      const mapped: EditableModel[] = isShipped && !isLiveShipped
        ? answer.value.map((m: DiscoveredModel) => ({
            id: m.id,
            ...(m.name && m.name !== m.id ? { name: m.name } : {}),
          }))
        : answer.value.map((m: DiscoveredModel) => modelFromListing(m, isShipped ? undefined : contextFallback, knowsModels, found))
      setListedModels(mapped)
      setListing('loaded')
    } catch (cause) {
      if (!mountedRef.current || seq !== fetchSeqRef.current) return
      setListing('idle')
      if (!silent) setListingError(cause instanceof Error ? cause.message : String(cause))
    }
  }

  // Offline installed catalogs load automatically with zero network requests.
  useEffect(() => {
    if (isShipped && !isLiveShipped) {
      void fetchModels(true)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isShipped, isLiveShipped])

  const allModelChoices = useMemo(() => {
    const byId = new Map<string, EditableModel>()
    for (const m of listedModels) byId.set(m.id, m)
    for (const m of selectedModels) {
      const prev = byId.get(m.id)
      byId.set(m.id, prev ? { ...prev, ...m } : m)
    }
    const q = modelFilter.trim().toLowerCase()
    const items = [...byId.values()]
    return q ? items.filter(m => m.id.toLowerCase().includes(q) || String(m.name ?? '').toLowerCase().includes(q)) : items
  }, [listedModels, selectedModels, modelFilter])

  const selectedIds = useMemo(() => new Set(selectedModels.map(m => m.id)), [selectedModels])

  const toggleModel = (model: EditableModel): void => {
    const exists = selectedModels.some(m => m.id === model.id)
    const next = exists ? selectedModels.filter(m => m.id !== model.id) : [...selectedModels, model]
    setSelectedModels(next)
    const kept = next.some(m => m.id === defaultModel) ? defaultModel : ''
    if (kept !== defaultModel || (needsDefault && !kept && next.length > 0)) {
      setDefaultModel(needsDefault && !kept ? next[0]?.id ?? '' : kept)
    }
  }

  const addManualModel = async (): Promise<void> => {
    const id = manualModel.trim()
    if (!id || adding) return
    setManualModel('')
    if (selectedIds.has(id)) return
    // Save waits for this too, or it would leave the model out.
    setAdding(true)
    const found = await learn([id])
    if (!mountedRef.current) return
    setAdding(false)
    setSelectedModels(prev => prev.some(m => m.id === id) ? prev : [...prev, modelFromListing({ id }, isShipped ? undefined : contextFallback, knowsModels, found)])
    if (needsDefault && !defaultModel) setDefaultModel(id)
  }

  const updateModel = (id: string, patch: Partial<EditableModel>): void => {
    setSelectedModels(prev => prev.map(m => (m.id === id ? { ...m, ...patch } : m)))
  }

  const offeredDefaults = !fetchesLive && selectedModels.length === 0 ? listedModels : selectedModels
  // The model may have been dropped from the list after it was chosen.
  const offeredDefault = offeredDefaults.some(m => m.id === defaultModel) ? defaultModel : ''

  const handleSave = async (): Promise<void> => {
    if (!writable || saving || adding) return
    setError(undefined)

    if (!isShipped) {
      if (!baseURL.trim()) { setError('Enter a Base URL.'); return }
      if (!httpUrl(baseURL)) { setError('Base URL must start with http:// or https://.'); return }
    } else if (baseURL.trim() && !httpUrl(baseURL)) {
      setError('Base URL must start with http:// or https://.'); return
    }

    const keyError = validateApiKey(apiKey, !keyOptional)
    if (keyError) { setError(keyError); return }

    const parsedHeaders = recordFromHeaders(headerRows)
    if (parsedHeaders.error) { setError(parsedHeaders.error); return }

    if (!isShipped && selectedModels.length === 0) {
      setError('Select or add at least one model.'); return
    }

    if (selectedModels.some(m => Number.isNaN(m.contextWindow) || Number.isNaN(m.maxTokens))) {
      setError('Model token limits must be positive integers (e.g. 32768, 128K, 1M).'); return
    }

    setSaving(true)
    try {
      const takenIds = [...directory.map(d => d.provider), ...reservedIds]
      const targetId = existing?.id
        ?? storedId
        ?? (entry ? entry.provider : routeIdFor(displayName.trim() || hostOf(baseURL) || 'custom', takenIds))

      const isAlreadySaved = Boolean(existing)
      const keyRef = existing?.keyRef ?? keyRefFor(targetId)
      const trimmedKey = apiKey.trim()
      let signIn: EndpointSignIn | undefined

      if (isSubscription) {
        // The sign-in is the credential, so the profile names no key. It is not `keyless` either, which would make
        // the engine ignore a sign-in of its own.
        signIn = undefined
      } else if (trimmedKey) {
        const stored = await remote.credentials.set(keyRef, trimmedKey)
        if (!stored.ok) throw new Error(stored.error.message)
        // An earlier, half-finished save of a new provider may have recorded that it needs no key.
        signIn = { keyRef, wasKeyless: existing ? existing.keyless === true : storedId !== undefined }
      } else if (!isAlreadySaved) {
        // Only reuse an existing stored credential for a known catalog entry; never silently attach one to a custom URL.
        const desc = await remote.credentials.describe([keyRef])
        const held = entry !== undefined && desc.ok && desc.value[keyRef]?.configured === true
        signIn = held ? { keyRef, wasKeyless: storedId !== undefined } : signedIn ? undefined : 'keyless'
      } else if (!existing?.keyless && existing?.key?.configured === false && entry?.keyless === true) {
        signIn = 'keyless'
      }

      const apiChanged = Boolean(existing && existing.api && api !== existing.api)
      const compat = !isAlreadySaved
        ? entry?.compat ?? (!isShipped && api === 'openai-completions' ? { supportsStore: false } : undefined)
        : apiChanged
          ? (api === 'openai-completions' ? { supportsStore: false } : undefined)
          : undefined

      const ops = buildEndpointOps({
        id: targetId,
        isCatalog: isShipped,
        api,
        baseURL,
        displayName,
        signIn,
        compat,
        clearCompat: apiChanged && api !== 'openai-completions',
        headers: parsedHeaders.record,
        clearHeaders: Boolean(existing?.headers && !parsedHeaders.record),
        models: selectedModels,
        about,
        defaultContextWindow: contextFallback,
      })

      const written = await remote.settings.mutate(ENDPOINTS_NS, ops, revision)
      if (!written.ok) {
        if (written.error.code === 'settings/conflict') {
          await configForms.ensure({ refresh: true }).catch(() => {})
          setRevision(configForms.getSnapshot().view?.namespaces.find(n => n.ns === ENDPOINTS_NS)?.revision)
        }
        throw new Error(written.error.code === 'settings/conflict'
          ? 'Settings changed elsewhere. Go back and reopen this provider to retry.'
          : written.error.message)
      }
      configForms.acceptView(written.value)
      if (typeof written.value.revision === 'number') setRevision(written.value.revision)
      setStoredId(targetId)

      const name = displayName.trim() || entry?.displayName || targetId
      const chosenDefault = offeredDefault || (needsDefault ? offeredDefaults[0]?.id ?? '' : '')
      if (chosenDefault) {
        const defRes = await remote.settings.mutate(DEFAULT_MODEL_NS, defaultModelOps(targetId, chosenDefault), undefined)
        if (!defRes.ok) throw new Error(`${name} was saved, but the default model was not changed: ${defRes.error.message}`)
        configForms.acceptView(defRes.value)
      }

      onSaved(`${name} saved.`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      setSaving(false)
    }
  }

  const title = existing
    ? existing.displayName
    : entry
      ? entry.displayName
      : 'Add custom provider'

  const apiInfo = COMPATIBLE_APIS.find(a => a.id === api)
  const labelChips = splitLabelChips(entry?.label)
  const prefilledNames = headerRows.map(r => r.name.trim()).filter(Boolean)

  return (
    <section className="bpv-detail" onInputCapture={() => { changedRef.current = true }}>
      <div className="bpv-back-bar">
        <button type="button" className="bpv-back-btn" disabled={saving} onClick={onClose}>
          <span aria-hidden="true">←</span>
          <span>Back to Providers</span>
        </button>
        {entry?.keyURL && (
          <a className="bpv-link" href={entry.keyURL} target="_blank" rel="noreferrer">
            {isSubscription ? 'Website' : 'Get API key'} ({hostOf(entry.keyURL) || 'website'}) ↗
          </a>
        )}
      </div>

      <div className="bpv-detail-head">
        <div className="bpv-detail-id-wrap">
          {entry
            ? <ProviderIcon icon={entry.icon} textIcon={entry.textIcon} color={entry.color} size={38} />
            : <ProviderIcon textIcon={isCustom ? 'CP' : title.slice(0, 2).toUpperCase()} color="#475569" size={38} />}
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <h2 className="bpv-detail-title">{title}</h2>
            <span className="bpv-detail-sub">
              {entry ? entry.provider : existing?.id ?? 'custom endpoint'}
              {entry?.alias ? ` (alias: ${entry.alias})` : ''}
              {entry?.api ? ` · ${entry.api}` : isShipped ? ' · built-in catalog' : ` · ${api}`}
            </span>
          </div>
        </div>
        {existing && (
          <span className="bpv-badge bpv-badge-ok">Configured</span>
        )}
      </div>

      {labelChips.length > 0 && (
        <div className="bpv-chip-row">
          {labelChips.map(chip => (
            <span key={chip} className={chipClass(chip)}>{chip}</span>
          ))}
        </div>
      )}

      {entry?.freeNote && (
        <div className="bpv-banner">
          <strong>Free tier:</strong> {entry.freeNote}
        </div>
      )}
      {entry?.authHint && (
        <p className="bpv-hint">{entry.authHint}</p>
      )}
      {existing?.error && (
        <div className="bpv-banner bpv-banner-err">{existing.error}</div>
      )}
      {!writable && (
        <div className="bpv-banner bpv-banner-warn">Settings are read-only in this profile.</div>
      )}

      {entry?.oauth !== undefined && (
        <OAuthSignIn ui={ui} entry={entry} status={oauthStatus ?? {}} saved={existing !== undefined} onChanged={() => onOauthChanged?.()} onActive={(active) => { signingInRef.current = active }} />
      )}

      <form
        className="bpv-form"
        onSubmit={(e) => { e.preventDefault(); void handleSave() }}
      >
        {(isCustom || (existing && !isShipped)) && (
          <div className="bpv-field">
            <label className="bpv-label" htmlFor="bpv-api">Protocol</label>
            <select
              id="bpv-api"
              className="bpv-select"
              value={api}
              disabled={saving || isOurs}
              onChange={(e) => { setApi(e.target.value); setListedModels([]); setListing('idle') }}
            >
              {COMPATIBLE_APIS.map(item => (
                <option key={item.id} value={item.id}>{item.label}</option>
              ))}
            </select>
            {apiInfo && <p className="bpv-hint">{apiInfo.hint}</p>}
          </div>
        )}

        <div className="bpv-field">
          <label className="bpv-label" htmlFor="bpv-url">Base URL</label>
          <input
            id="bpv-url"
            className="bpv-input"
            type="url"
            autoComplete="off"
            spellCheck={false}
            disabled={saving || isOurs}
            placeholder={isShipped ? 'Uses built-in endpoint' : 'https://api.example.com/v1'}
            value={baseURL}
            onChange={e => setBaseURL(e.target.value)}
          />
          <p className="bpv-hint">
            {isOurs
              ? 'Your sign-in is only sent to this address.'
              : isShipped
              ? 'Leave blank to use the built-in endpoint, or enter a custom proxy URL.'
              : entry?.group === 'local'
                ? 'Default local server address. Change it if your server runs on another host or port.'
                : api === 'anthropic-messages'
                  ? 'API root without trailing /v1.'
                  : 'Include the API version path (usually /v1).'}
          </p>
        </div>

        {!isSubscription && (
        <div className="bpv-field">
          <label className="bpv-label" htmlFor="bpv-key">API Key</label>
          <input
            id="bpv-key"
            className="bpv-input"
            type="password"
            autoComplete="new-password"
            spellCheck={false}
            disabled={saving}
            placeholder={
              existing?.key?.configured
                ? 'Stored — leave blank to keep existing key'
                : (entry?.keyless || (isCustom && keyOptional))
                  ? 'Optional'
                  : 'Paste API key'
            }
            value={apiKey}
            onChange={e => setApiKey(e.target.value)}
          />
          <p className="bpv-hint">
            {existing?.keyless
              ? 'This provider is used without a key. Enter one if it needs it.'
              : existing?.keyRef === undefined && existing
              ? 'This endpoint does not reference a stored key.'
              : existing?.key?.configured
                ? `Stored under ${existing.keyRef}. Enter a new value to replace it.`
                : (entry?.keyless || (isCustom && keyOptional))
                  ? 'Leave empty to use it without a key.'
                  : 'Stored securely in the harness credential store.'}
          </p>
        </div>
        )}

        <div className="bpv-field">
          <label className="bpv-label" htmlFor="bpv-name">Display Name</label>
          <input
            id="bpv-name"
            className="bpv-input"
            autoComplete="off"
            disabled={saving}
            placeholder={entry?.displayName ?? 'My provider'}
            value={displayName}
            onChange={e => setDisplayName(e.target.value)}
          />
        </div>

        <div className="bpv-field">
          <div className="bpv-field-head">
            <span className="bpv-label">Models</span>
            {!fetchesLive && existing && <span className="bpv-hint">{isOurs ? OUR_LIST_NOTE : ENGINE_LIST_NOTE}</span>}
            {fetchesLive && (
              <ui.Button
                variant="outline"
                size="sm"
                type="button"
                disabled={saving || listing === 'loading'}
                onClick={() => void fetchModels(false)}
              >
                {listing === 'loading' ? 'Fetching…' : 'Fetch models'}
              </ui.Button>
            )}
          </div>
          {entry?.group === 'local' && (
            <p className="bpv-hint">
              Load the model with a context of at least 32K, because the agent's first message needs about 15,000 tokens.
              The number under Context must match the server. It does not change it.
              {entry.provider === 'ollama' && (
                <>
                  {' '}Ollama often loads only 4K. Raise it with the context length slider in the settings of its app, or start it with{' '}
                  <code>OLLAMA_CONTEXT_LENGTH=32768 ollama serve</code>.
                </>
              )}
            </p>
          )}
          <div className="bpv-models-box">
            <div className="bpv-model-add">
              <input
                className="bpv-input bpv-input-sm"
                aria-label="Model ID to add"
                placeholder="Add model ID manually (e.g. llama3.2, gpt-4o)"
                value={manualModel}
                disabled={saving}
                onChange={e => setManualModel(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') { e.preventDefault(); void addManualModel() }
                }}
              />
              <ui.Button variant="outline" size="sm" type="button" disabled={saving || adding || !manualModel.trim()} onClick={() => void addManualModel()}>
                Add
              </ui.Button>
            </div>
            {(listedModels.length > 5 || selectedModels.length > 5) && (
              <input
                className="bpv-input bpv-input-sm"
                aria-label="Filter models"
                placeholder="Filter models…"
                value={modelFilter}
                onChange={e => setModelFilter(e.target.value)}
              />
            )}
            {listingError && <p className="bpv-error" role="alert">{listingError}</p>}
            {listing === 'loaded' && listedModels.length === 0 && (
              <p className="bpv-hint">No models returned by the endpoint. Add model IDs manually above.</p>
            )}
            <div className="bpv-model-list">
              {allModelChoices.map((model) => {
                const checked = selectedIds.has(model.id)
                const selectedItem = selectedModels.find(m => m.id === model.id) ?? model
                return (
                  <div key={model.id} className="bpv-model-item">
                    <label className="bpv-model-row">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={saving}
                        onChange={() => toggleModel(selectedItem)}
                      />
                      <span className="bpv-model-id" title={model.id}>
                        {model.name ? `${model.name} (${model.id})` : model.id}
                      </span>
                      <ModelPrice about={about} model={model.id} />
                    </label>
                    {checked && (
                      <div className="bpv-model-controls">
                        <label>
                          Context{' '}
                          <input
                            className="bpv-input bpv-model-num"
                            aria-label={`Context, ${model.id}`}
                            placeholder="128K"
                            defaultValue={formatTokensShort(selectedItem.contextWindow)}
                            onChange={(e) => {
                              const parsed = parseTokens(e.target.value)
                              updateModel(model.id, { contextWindow: parsed })
                            }}
                          />
                        </label>
                        <label>
                          Max out{' '}
                          <input
                            className="bpv-input bpv-model-num"
                            aria-label={`Max out, ${model.id}`}
                            placeholder="auto"
                            defaultValue={formatTokensShort(selectedItem.maxTokens)}
                            onChange={(e) => {
                              const parsed = parseTokens(e.target.value)
                              updateModel(model.id, { maxTokens: parsed })
                            }}
                          />
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            aria-label={`Vision, ${model.id}`}
                            checked={acceptsImages(selectedItem)}
                            onChange={e => updateModel(model.id, { input: e.target.checked ? ['text', 'image'] : ['text'] })}
                          />{' '}
                          Vision
                        </label>
                        <label>
                          <input
                            type="checkbox"
                            aria-label={`Reasoning, ${model.id}`}
                            checked={hasReasoning(selectedItem)}
                            onChange={e => updateModel(model.id, {
                              reasoningEfforts: e.target.checked ? REASONING_EFFORTS : false,
                            })}
                          />{' '}
                          Reasoning
                        </label>
                      </div>
                    )}
                  </div>
                )
              })}
              {allModelChoices.length === 0 && (
                <p className="bpv-hint">
                  {isShipped && !isLiveShipped
                    ? 'Leave empty to offer every model in the built-in catalog.'
                    : fetchesLive
                      ? 'Click "Fetch models" or type a model ID above.'
                      : 'Type a model ID above.'}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="bpv-field">
          <button
            type="button"
            className="bpv-toggle-btn"
            aria-expanded={headersOpen}
            onClick={() => setHeadersOpen(open => !open)}
          >
            <span>{headersOpen ? '▾' : '▸'} Custom Headers</span>
            {prefilledNames.length > 0 && (
              <span className="bpv-badge">
                {prefilledNames.length} prefilled: {prefilledNames.join(', ')}
              </span>
            )}
          </button>
          {headersOpen && (
            <div className="bpv-headers-box">
              <p className="bpv-hint">
                Optional HTTP headers sent on every inference request (for example provider routing flags).
                Do not store API keys here — use the API Key field above.
              </p>
              {headerRows.map((row, index) => (
                <div key={row.id} className="bpv-header-row">
                  <input
                    className="bpv-input bpv-input-sm"
                    aria-label={`Name of header ${index + 1}`}
                    placeholder="Header-Name"
                    value={row.name}
                    disabled={saving}
                    onChange={e => setHeaderRows(prev => prev.map(r => (r.id === row.id ? { ...r, name: e.target.value } : r)))}
                  />
                  <input
                    className="bpv-input bpv-input-sm"
                    aria-label={`Value of header ${row.name.trim() || index + 1}`}
                    placeholder="value"
                    value={row.value}
                    disabled={saving}
                    onChange={e => setHeaderRows(prev => prev.map(r => (r.id === row.id ? { ...r, value: e.target.value } : r)))}
                  />
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    type="button"
                    aria-label={`Remove header ${row.name.trim() || index + 1}`}
                    disabled={saving}
                    onClick={() => {
                      changedRef.current = true
                      setHeaderRows(prev => prev.filter(r => r.id !== row.id))
                    }}
                  >
                    ✕
                  </ui.Button>
                </div>
              ))}
              <div>
                <ui.Button
                  variant="outline"
                  size="sm"
                  type="button"
                  disabled={saving}
                  onClick={() => setHeaderRows(prev => [...prev, { id: `h-${Date.now()}-${prev.length}`, name: '', value: '' }])}
                >
                  + Add header
                </ui.Button>
              </div>
            </div>
          )}
        </div>

        {offeredDefaults.length > 0 && (
          <div className="bpv-field">
            <label className="bpv-label" htmlFor="bpv-default">Default Model</label>
            <select
              id="bpv-default"
              className="bpv-select"
              value={offeredDefault}
              disabled={saving}
              onChange={e => setDefaultModel(e.target.value)}
            >
              <option value="">{needsDefault ? 'Pick first model automatically' : 'Keep current default'}</option>
              {offeredDefaults.map(m => (
                <option key={m.id} value={m.id}>{m.name ?? m.id}</option>
              ))}
            </select>
          </div>
        )}

        {error && <div className="bpv-banner bpv-banner-err" role="alert">{error}</div>}

        <div className="bpv-action-bar">
          <div>
            {existing?.removable && onAskRemove && (
              <ui.Button variant="ghost" size="sm" type="button" disabled={saving} onClick={() => onAskRemove(existing)}>
                Remove
              </ui.Button>
            )}
          </div>
          <div className="bpv-footer-right">
            <ui.Button variant="outline" size="sm" type="button" disabled={saving} onClick={onClose}>
              Cancel
            </ui.Button>
            <ui.Button variant="primary" size="sm" type="submit" disabled={saving || adding || !writable}>
              {saving ? 'Saving…' : 'Save'}
            </ui.Button>
          </div>
        </div>
      </form>
    </section>
  )
}
