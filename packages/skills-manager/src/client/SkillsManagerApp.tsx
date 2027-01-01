/** Main Skills Manager view shared by the sidebar panel and Settings section. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { EntryLocation, ManagerStateView, NpxRemoveResult, NpxSkill, SkillDetail, SkillItem, TrashItem } from '../types.ts'
import { apiGet, apiPost } from './api.ts'
import { localDay } from './date.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { trOf, type Translate } from './locales.ts'
import { MarketplaceTab } from './MarketplaceTab.tsx'
import { AddNpxSkillsModal, canTrash, CreateSkillModal, ImportSkillModal, SkillDetailModal } from './Modals.tsx'
import { SourceIcon } from './SourceIcon.tsx'
import { ensureStyles } from './styles.ts'
import { sourceName } from './text.ts'

type TabKey = 'global' | 'project' | 'marketplace' | 'trash'
type StatusFilter = 'all' | 'enabled' | 'disabled' | 'invalid'

/** The other apps that use the same copy of a skill, through a link. */
function LinkedApps({ labels, tr }: { labels: { key: string; label: string }[]; tr: Translate }) {
  const text = tr('alsoIn', { list: labels.map(({ label }) => sourceName(tr, label)).join(', ') })
  return (
    <span className="bsm-linked" role="img" aria-label={text} title={text}>
      {labels.map(({ key, label }) => <SourceIcon key={key} source={key} label={label} size={13} />)}
    </span>
  )
}

export function SkillsManagerApp({
  ui,
  t,
  entryLocation,
  onLocationChange,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat for the panel's locale namespace, when it arrived. */
  t?: Translate
  entryLocation: EntryLocation
  onLocationChange: (next: EntryLocation) => void
}) {
  ensureStyles()
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])

  const [tab, setTab] = useState<TabKey>('global')
  const [workspace, setWorkspace] = useState<string>('')
  const [state, setState] = useState<ManagerStateView | null>(null)
  const [trash, setTrash] = useState<TrashItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all')
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const [notice, setNotice] = useState<{ text: string; ok?: boolean } | null>(null)
  const [detail, setDetail] = useState<SkillDetail | null>(null)
  const [showCreate, setShowCreate] = useState(false)
  const [showImport, setShowImport] = useState(false)
  const [busyKey, setBusyKey] = useState<string | null>(null)
  const [refreshNonce, setRefreshNonce] = useState(0)
  const loadSeqRef = useRef(0)
  /** What `npx skills` installed. Empty until it is known, and when it cannot be: the page works without it. */
  const [npx, setNpx] = useState<NpxSkill[]>([])
  const [showAdd, setShowAdd] = useState(false)
  const npxSeqRef = useRef(0)

  const notify = useCallback((text: string, ok?: boolean) => {
    setNotice({ text, ok })
  }, [])

  const initWorkspaceRef = useRef<string | undefined>(undefined)
  const detailSeqRef = useRef(0)

  const loadState = useCallback(async (targetTab: TabKey, targetWorkspace?: string) => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    try {
      const scope = targetTab === 'project' ? 'project' : 'global'
      const ws = targetWorkspace ?? workspace
      const qs = scope === 'project' && ws ? `?scope=project&workspace=${encodeURIComponent(ws)}` : `?scope=${scope}`
      const view = await apiGet<ManagerStateView>(`/state${qs}`)
      if (seq !== loadSeqRef.current) return
      setState(view)
      if (scope === 'project' && !targetWorkspace && !workspace && view.workspace) {
        initWorkspaceRef.current = view.workspace
        setWorkspace(view.workspace)
      }
      if (targetTab === 'trash') {
        const res = await apiGet<{ items: TrashItem[] }>('/trash')
        if (seq !== loadSeqRef.current) return
        setTrash(res.items)
      }
    } catch (err) {
      if (seq !== loadSeqRef.current) return
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [workspace, notify])

  useEffect(() => {
    if (tab === 'marketplace') return
    if (initWorkspaceRef.current !== undefined && initWorkspaceRef.current === workspace) {
      initWorkspaceRef.current = undefined
      return
    }
    void loadState(tab)
  }, [tab, workspace, loadState])

  const project = tab === 'project' ? workspace || state?.workspace : undefined
  const loadNpx = useCallback(async () => {
    const seq = ++npxSeqRef.current
    setNpx([])
    if (tab !== 'global' && project === undefined) return
    const place = project === undefined ? { scope: 'global' } : { scope: 'project', workspace: project }
    const { skills } = await apiPost<{ skills: NpxSkill[] }>('/npx/list', place).catch(() => ({ skills: [] }))
    if (seq === npxSeqRef.current) setNpx(skills)
  }, [tab, project])
  useEffect(() => { void loadNpx() }, [loadNpx])

  const refresh = useCallback(() => {
    if (tab === 'marketplace') setRefreshNonce(n => n + 1)
    else {
      void loadState(tab)
      void loadNpx()
    }
  }, [tab, loadState, loadNpx])

  const toggleGroup = (key: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }

  const toggleSkill = async (item: SkillItem, next: boolean): Promise<void> => {
    setBusyKey(item.id)
    try {
      await apiPost('/toggle-skill', { name: item.name, enabled: next })
      notify(next ? tr('enabledNotice', { name: item.name }) : tr('disabledNotice', { name: item.name }), true)
      await loadState(tab)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const toggleSource = async (rootKey: string, label: string, next: boolean): Promise<void> => {
    setBusyKey(`src:${rootKey}`)
    try {
      await apiPost('/toggle-source', { rootKey, enabled: next })
      notify(next ? tr('enabledNotice', { name: label }) : tr('disabledNotice', { name: label }), true)
      await loadState(tab)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const openDetail = async (item: SkillItem): Promise<void> => {
    const seq = ++detailSeqRef.current
    try {
      const data = await apiPost<SkillDetail>('/detail', {
        rootKey: item.rootKey,
        name: item.name,
        id: item.id,
        ...(item.scope === 'project' && state?.workspace ? { workspace: state.workspace } : {}),
      })
      if (seq === detailSeqRef.current) setDetail(data)
    } catch (err) {
      if (seq === detailSeqRef.current) notify(err instanceof Error ? err.message : String(err), false)
    }
  }

  const moveToTrash = async (item: SkillItem): Promise<void> => {
    setBusyKey(`trash:${item.id}`)
    try {
      await apiPost('/trash', {
        rootKey: item.rootKey,
        name: item.name,
        id: item.id,
        ...(item.scope === 'project' && state?.workspace ? { workspace: state.workspace } : {}),
      })
      setDetail(null)
      notify(tr('movedToTrash', { name: item.name }), true)
      await loadState(tab)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const removeNpx = async (skill: NpxSkill): Promise<void> => {
    if (!window.confirm([
      tr('removeNpxTitle', { name: skill.name, source: skill.source }),
      skill.apps.length > 0 ? tr('removeNpxApps', { apps: skill.apps.join(', ') }) : '',
      skill.edited ? tr('removeNpxEdited') : '',
      tr('removeNpxPermanent'),
    ].filter(Boolean).join('\n\n'))) return
    setBusyKey(`npx:${skill.name}`)
    try {
      await apiPost<NpxRemoveResult>('/npx/remove', { ...project === undefined ? { scope: 'global' } : { scope: 'project', workspace: project }, name: skill.name })
      setDetail(null)
      notify(tr('removedNpx', { name: skill.name }), true)
      await Promise.all([loadState(tab), loadNpx()])
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const restoreTrash = async (item: TrashItem): Promise<void> => {
    setBusyKey(`restore:${item.id}`)
    try {
      await apiPost('/trash/restore', { id: item.id })
      notify(tr('restored', { name: item.name }), true)
      await loadState('trash')
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const deleteTrash = async (item: TrashItem): Promise<void> => {
    if (!window.confirm(tr('confirmDelete', { name: item.name }))) return
    setBusyKey(`del:${item.id}`)
    try {
      await apiPost('/trash/delete', { id: item.id })
      notify(tr('deletedForever', { name: item.name }), true)
      await loadState('trash')
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const q = search.trim().toLowerCase()
  const filteredSkills = (state?.skills ?? []).filter((item) => {
    if (statusFilter === 'enabled' && item.status !== 'enabled') return false
    if (statusFilter === 'disabled' && item.status !== 'disabled') return false
    if (statusFilter === 'invalid' && item.status !== 'invalid') return false
    if (!q) return true
    return `${item.name} ${item.description} ${sourceName(tr, item.rootLabel)} ${item.provenance?.source ?? ''}`.toLowerCase().includes(q)
  })

  const groups = (state?.roots ?? [])
    .map(root => ({
      root,
      skills: filteredSkills.filter(s => s.rootKey === root.key),
    }))
    .filter(({ root, skills }) => skills.length > 0 || (root.exists && !q && statusFilter === 'all') || root.writable)

  const labelOf = (key: string): string => state?.roots.find(root => root.key === key)?.label ?? key
  const sharedLabel = sourceName(tr, labelOf(tab === 'project' ? 'project-agents' : 'agents'))
  const summary = state?.summary
  const workspaces = state?.workspaces ?? []

  return (
    <div className="bsm-root">
      <div className="bsm-header">
        <div className="bsm-title-block">
          <h2 className="bsm-title">{tr('title')}</h2>
          <p className="bsm-subtitle">
            {tr('subtitle')}
          </p>
        </div>
        <div className="bsm-actions">
          <label className="bsm-placement">
            {tr('entryPlacement')}
            <select className="bsm-select" value={entryLocation} onChange={e => onLocationChange(e.target.value as typeof entryLocation)}>
              <option value="both">{tr('placeBoth')}</option>
              <option value="sidebar">{tr('placeSidebar')}</option>
              <option value="settings">{tr('placeSettings')}</option>
            </select>
          </label>
          <ui.Button variant="outline" size="sm" onClick={refresh} disabled={loading && tab !== 'marketplace'}>{tr('refresh')}</ui.Button>
          <ui.Button variant="outline" size="sm" onClick={() => setShowImport(true)}>{tr('importButton')}</ui.Button>
          {(tab === 'global' || project !== undefined) && (
            <ui.Button variant="outline" size="sm" onClick={() => setShowAdd(true)}>{tr('addSkills')}</ui.Button>
          )}
          <ui.Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>{tr('createSkill')}</ui.Button>
        </div>
      </div>

      <div className="bsm-tabs-row">
        <ui.SegmentedTabs
          label={tr('viewsAria')}
          value={tab}
          onChange={next => setTab(next as TabKey)}
          items={[
            { value: 'global', label: tr('tabGlobal'), id: 'bsm-tab-global', panelId: 'bsm-panel-global' },
            { value: 'project', label: tr('tabProject'), id: 'bsm-tab-project', panelId: 'bsm-panel-project' },
            { value: 'marketplace', label: tr('tabMarketplace'), id: 'bsm-tab-marketplace', panelId: 'bsm-panel-marketplace' },
            { value: 'trash', label: tr('tabTrash', { more: state?.trashCount ? tr('trashCountSuffix', { count: state.trashCount }) : '' }), id: 'bsm-tab-trash', panelId: 'bsm-panel-trash' },
          ]}
        />
        {tab === 'project' && workspaces.length > 0 && (
          <select
            className="bsm-select"
            value={workspace || state?.workspace || ''}
            onChange={e => setWorkspace(e.target.value)}
            aria-label={tr('selectWorkspaceAria')}
          >
            {workspaces.map(w => (
              <option key={w.path} value={w.path}>{w.label}</option>
            ))}
          </select>
        )}
      </div>

      {/* Without a button to dismiss it: it says why the list is not what the user chose. */}
      {state?.stateProblem && (
        <div className="bsm-banner bsm-banner-err" role="alert">
          <span>
            {tr('stateProblem', { file: state.stateProblem.file, reason: state.stateProblem.reason })}
            {state.stateProblem.lastKnown
              ? tr('stateProblemKept')
              : tr('stateProblemReset')}
          </span>
        </div>
      )}

      {/* Always there, because screen readers ignore a status that comes with its text. */}
      <span className="bsm-spoken" role="status">{notice?.ok === false ? '' : notice?.text}</span>
      {notice && (
        <div className={`bsm-banner ${notice.ok === undefined ? '' : notice.ok ? 'bsm-banner-ok' : 'bsm-banner-err'}`}>
          <span role={notice.ok === false ? 'alert' : undefined}>{notice.text}</span>
          <ui.Button variant="ghost" size="sm" onClick={() => setNotice(null)}>{tr('dismiss')}</ui.Button>
        </div>
      )}

      <div className="bsm-panel" role="tabpanel" id={`bsm-panel-${tab}`} aria-labelledby={`bsm-tab-${tab}`}>
      {tab === 'marketplace' && (
        <MarketplaceTab ui={ui} t={t} refreshNonce={refreshNonce} onMutated={() => void loadState('global')} onNotice={notify} />
      )}

      {tab === 'trash' && (
        trash.length === 0 ? (
          <div className="bsm-empty">{tr('trashEmpty')}</div>
        ) : (
          <div className="bsm-group">
            {trash.map(item => (
              <div key={item.id} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{item.name}</span>
                    <SourceIcon source={item.rootKey} label={item.rootLabel} size={14} />
                    <ui.Tag tone="neutral">{sourceName(tr, item.rootLabel)}</ui.Tag>
                    <ui.Tag tone="outline">{localDay(item.deletedAt)}</ui.Tag>
                  </div>
                  <div className="bsm-skill-desc">{item.description || item.originalPath}</div>
                  <div className="bsm-group-path">{item.originalPath}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    aria-label={`${tr('restore')}: ${item.name}`}
                    disabled={busyKey !== null}
                    onClick={() => void restoreTrash(item)}
                  >
                    {tr('restore')}
                  </ui.Button>
                  <ui.Button
                    variant="outline"
                    size="sm"
                    className="bsm-btn-danger"
                    aria-label={`${tr('deleteForever')}: ${item.name}`}
                    disabled={busyKey !== null}
                    onClick={() => void deleteTrash(item)}
                  >
                    {tr('deleteForever')}
                  </ui.Button>
                </div>
              </div>
            ))}
          </div>
        )
      )}

      {(tab === 'global' || tab === 'project') && (
        <>
          {tab === 'project' && workspaces.length === 0 && (
            <div className="bsm-empty">{tr('noWorkspaces')}</div>
          )}

          {(tab === 'global' || workspaces.length > 0) && (
            <>
              {summary && (
                <div className="bsm-summary">
                  <span><strong>{summary.active}</strong> {tr('summaryActive')}</span>
                  <span>~<strong>{summary.activePromptTokens}</strong> {tr('summaryTokens')}</span>
                  {summary.manualOnly > 0 && <span><strong>{summary.manualOnly}</strong> {tr('summaryManualOnly')}</span>}
                  {summary.disabled > 0 && <span><strong>{summary.disabled}</strong> {tr('summaryDisabled')}</span>}
                  {summary.shadowed > 0 && <span><strong>{summary.shadowed}</strong> {tr('summaryShadowed')}</span>}
                  {summary.invalid > 0 && <span style={{ color: 'var(--dsw-alias-state-error-primary,#ef4444)' }}><strong>{summary.invalid}</strong> {tr('summaryInvalid')}</span>}
                  {state?.marketplaceAvailable && <ui.Tag tone="info">{tr('marketplaceSynced')}</ui.Tag>}
                </div>
              )}

              <div className="bsm-toolbar">
                <input
                  type="search"
                  className="bsm-input bsm-search"
                  placeholder={tr('searchPlaceholder')}
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  aria-label={tr('searchAria')}
                />
                <ui.SegmentedControl
                  id="bsm-status-filter"
                  value={statusFilter}
                  label={tr('filterLabel')}
                  options={[
                    { value: 'all', label: tr('filterAll') },
                    { value: 'enabled', label: tr('filterActive') },
                    { value: 'disabled', label: tr('filterDisabled') },
                    { value: 'invalid', label: tr('filterInvalid') },
                  ]}
                  onChange={setStatusFilter}
                />
              </div>

              {loading && !state ? (
                <div className="bsm-empty">{tr('loadingSkills')}</div>
              ) : groups.length === 0 ? (
                <div className="bsm-empty" role="tabpanel" id={`bsm-status-filter-${statusFilter}-panel`} aria-labelledby={`bsm-status-filter-${statusFilter}`}>{tr('noMatch')}</div>
              ) : (
                <div className="bsm-groups" role="tabpanel" id={`bsm-status-filter-${statusFilter}-panel`} aria-labelledby={`bsm-status-filter-${statusFilter}`}>
                  {groups.map(({ root, skills }) => {
                    const isCollapsed = collapsed.has(root.key)
                    return (
                      <div key={root.key} className="bsm-group">
                        <div className={`bsm-group-head${isCollapsed ? ' bsm-group-head-collapsed' : ''}`}>
                          <button type="button" className="bsm-group-toggle" aria-expanded={!isCollapsed} onClick={() => toggleGroup(root.key)}>
                            <span className={`bsm-chev${isCollapsed ? '' : ' bsm-chev-open'}`} aria-hidden="true">▸</span>
                            <SourceIcon source={root.key} label={root.label} />
                            <span className="bsm-group-title">{sourceName(tr, root.label)}</span>
                            <ui.Tag tone="neutral">{skills.length}</ui.Tag>
                            {root.linked > 0 && <ui.Tag tone="outline">{tr('linkedFrom', { count: root.linked, label: sharedLabel })}</ui.Tag>}
                            {!root.writable && <ui.Tag tone="outline">{tr('readOnlyTag')}</ui.Tag>}
                            <span className="bsm-group-path">{root.path}</span>
                          </button>
                          <div className="bsm-group-meta">
                            {/* Marketplace plugins are switched one by one, on their own tab. */}
                            {root.key !== 'marketplace' && (
                              <ui.Switch
                                checked={root.enabled}
                                disabled={busyKey !== null}
                                label={tr('toggleLabel', { name: sourceName(tr, root.label) })}
                                onChange={next => void toggleSource(root.key, sourceName(tr, root.label), next)}
                              />
                            )}
                          </div>
                        </div>
                        {!isCollapsed && (
                          <div className="bsm-list">
                            {/* Why the switches below are off */}
                            {skills.some(item => !item.sourceEnabled) && <div className="bsm-row bsm-skill-desc">{tr('sourceDisabledTitle', { name: sourceName(tr, root.label) })}</div>}
                            {skills.length === 0 ? (
                              <div className="bsm-row" style={{ color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 }}>
                                {tr('noSkillsInFolder')}
                              </div>
                            ) : skills.map((item) => {
                              const added = npx.find(skill => item.kind === 'bundle' && skill.folders.includes(item.folder))
                              return (
                              <div key={item.id} className="bsm-row">
                                <div className="bsm-row-main">
                                  <div className="bsm-row-top">
                                    <span className={`bsm-skill-name${item.status === 'disabled' ? ' bsm-skill-name-muted' : ''}`}>
                                      {item.name}
                                    </span>
                                    <span className="bsm-tok">{tr('tokCount', { count: item.descriptionTokens })}</span>
                                    {item.status === 'shadowed' && item.shadowedBy && (
                                      <ui.Tag tone="warning">{tr('shadowedBy', { name: sourceName(tr, item.shadowedBy) })}</ui.Tag>
                                    )}
                                    {item.status === 'invalid' && <ui.Tag tone="danger">{tr('invalidTag')}</ui.Tag>}
                                    {!item.invocation.modelInvocable && <ui.Tag tone="info">{tr('manualOnly')}</ui.Tag>}
                                    {item.kind === 'flat' && <ui.Tag tone="outline">{tr('flatMd')}</ui.Tag>}
                                    {item.provenance && <ui.Tag tone="outline">{item.provenance.source}</ui.Tag>}
                                    {item.provenance?.edited && <ui.Tag tone="warning">{tr('editedTag')}</ui.Tag>}
                                    {added && <ui.Tag tone="outline">{added.source}</ui.Tag>}
                                    {added?.edited && <ui.Tag tone="warning">{tr('editedTag')}</ui.Tag>}
                                    {item.linkedFrom && <LinkedApps tr={tr} labels={item.linkedFrom.map(key => ({ key, label: labelOf(key) }))} />}
                                  </div>
                                  <div className="bsm-skill-desc">{item.description}</div>
                                  {item.error && <div className="bsm-skill-err">{item.error}</div>}
                                </div>
                                <div className="bsm-row-actions">
                                  <ui.Button variant="ghost" size="sm" aria-label={`${tr('details')}: ${item.name}`} onClick={() => void openDetail(item)}>
                                    {tr('details')}
                                  </ui.Button>
                                  {added && (
                                    <ui.Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyKey !== null}
                                      aria-label={`${busyKey === `npx:${added.name}` ? tr('removing') : tr('remove')}: ${item.name}`}
                                      onClick={() => void removeNpx(added)}
                                    >
                                      {busyKey === `npx:${added.name}` ? tr('removing') : tr('remove')}
                                    </ui.Button>
                                  )}
                                  {canTrash(item) && (
                                    <ui.Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyKey !== null}
                                      aria-label={`${tr('trashButton')}: ${item.name}`}
                                      onClick={() => void moveToTrash(item)}
                                    >
                                      {tr('trashButton')}
                                    </ui.Button>
                                  )}
                                  {item.status !== 'invalid' && (
                                    <ui.Switch
                                      checked={item.enabled}
                                      disabled={busyKey !== null || !item.sourceEnabled}
                                      label={tr('toggleLabel', { name: item.name })}
                                      onChange={next => void toggleSkill(item, next)}
                                    />
                                  )}
                                </div>
                              </div>
                              )
                            })}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}
      </div>

      <SkillDetailModal
        ui={ui}
        t={t}
        detail={detail}
        onClose={() => setDetail(null)}
        onTrash={item => void moveToTrash(item)}
      />
      {showAdd && (
        <AddNpxSkillsModal
          ui={ui}
          t={t}
          workspace={project === undefined ? undefined : workspaces.find(item => item.path === project) ?? { path: project, label: project }}
          onClose={() => setShowAdd(false)}
          onDone={(message, ok) => {
            notify(message, ok)
            void loadState(tab)
            void loadNpx()
          }}
        />
      )}
      {/* Mounted only while open: each takes its start values from the current tab. */}
      {showCreate && (
        <CreateSkillModal
          ui={ui}
          t={t}
          workspaces={workspaces}
          defaultRootKey={tab === 'project' && workspaces.length > 0 ? 'project-dsh' : 'dsh'}
          defaultWorkspace={workspace || state?.workspace}
          onClose={() => setShowCreate(false)}
          onCreated={(name) => {
            notify(tr('createdSkill', { name }), true)
            void loadState(tab)
          }}
        />
      )}
      {showImport && (
        <ImportSkillModal
          ui={ui}
          t={t}
          workspaces={workspaces}
          defaultRootKey={tab === 'project' && workspaces.length > 0 ? 'project-dsh' : 'dsh'}
          defaultWorkspace={workspace || state?.workspace}
          onClose={() => setShowImport(false)}
          onImported={(name) => {
            notify(tr('importedSkill', { name }), true)
            void loadState(tab)
          }}
        />
      )}
    </div>
  )
}
