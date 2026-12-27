/** Main Skills Manager view shared by the sidebar panel and Settings section. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { EntryLocation, ManagerStateView, SkillDetail, SkillItem, TrashItem } from '../types.ts'
import { apiGet, apiPost } from './api.ts'
import { localDay } from './date.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { MarketplaceTab } from './MarketplaceTab.tsx'
import { canTrash, CreateSkillModal, ImportSkillModal, SkillDetailModal } from './Modals.tsx'
import { ensureStyles } from './styles.ts'

type TabKey = 'global' | 'project' | 'marketplace' | 'trash'
type StatusFilter = 'all' | 'enabled' | 'disabled' | 'invalid'

export function SkillsManagerApp({
  ui,
  entryLocation,
  onLocationChange,
}: {
  ui: DshPrimitives
  entryLocation: EntryLocation
  onLocationChange: (next: EntryLocation) => void
}) {
  ensureStyles()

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

  const notify = useCallback((text: string, ok?: boolean) => {
    setNotice({ text, ok })
  }, [])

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
    if (tab !== 'marketplace') void loadState(tab)
  }, [tab, workspace, loadState])

  const refresh = useCallback(() => {
    if (tab === 'marketplace') setRefreshNonce(n => n + 1)
    else void loadState(tab)
  }, [tab, loadState])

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
      notify(`${item.name} ${next ? 'enabled' : 'disabled'}.`, true)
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
      notify(`${label} ${next ? 'enabled' : 'disabled'}.`, true)
      await loadState(tab)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const openDetail = async (item: SkillItem): Promise<void> => {
    try {
      const data = await apiPost<SkillDetail>('/detail', {
        rootKey: item.rootKey,
        name: item.name,
        id: item.id,
        ...(item.scope === 'project' && state?.workspace ? { workspace: state.workspace } : {}),
      })
      setDetail(data)
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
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
      notify(`Moved "${item.name}" to Trash.`, true)
      await loadState(tab)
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
      notify(`Restored "${item.name}".`, true)
      await loadState('trash')
    } catch (err) {
      notify(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyKey(null)
    }
  }

  const deleteTrash = async (item: TrashItem): Promise<void> => {
    if (!window.confirm(`Permanently delete "${item.name}" from Trash? This cannot be undone.`)) return
    setBusyKey(`del:${item.id}`)
    try {
      await apiPost('/trash/delete', { id: item.id })
      notify(`Permanently deleted "${item.name}".`, true)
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
    return `${item.name} ${item.description} ${item.rootLabel} ${item.provenance?.source ?? ''}`.toLowerCase().includes(q)
  })

  const groups = (state?.roots ?? [])
    .map(root => ({
      root,
      skills: filteredSkills.filter(s => s.rootKey === root.key),
    }))
    .filter(({ root, skills }) => skills.length > 0 || (root.exists && !q && statusFilter === 'all') || root.writable)

  const summary = state?.summary
  const workspaces = state?.workspaces ?? []

  return (
    <div className="bsm-root">
      <div className="bsm-header">
        <div className="bsm-title-block">
          <h2 className="bsm-title">Skills</h2>
          <p className="bsm-subtitle">
            Browse, toggle, create, import, and organize local, project, external-agent, and marketplace skills.
          </p>
        </div>
        <div className="bsm-actions">
          <ui.SegmentedControl
            id="bsm-entry-location"
            value={entryLocation}
            label="Entry placement"
            options={[
              { value: 'both', label: 'Both' },
              { value: 'sidebar', label: 'Sidebar' },
              { value: 'settings', label: 'Settings' },
            ]}
            onChange={onLocationChange}
          />
          <ui.Button variant="outline" size="sm" onClick={refresh} disabled={loading && tab !== 'marketplace'}>Refresh</ui.Button>
          <ui.Button variant="outline" size="sm" onClick={() => setShowImport(true)}>Import</ui.Button>
          <ui.Button variant="primary" size="sm" onClick={() => setShowCreate(true)}>Create skill</ui.Button>
        </div>
      </div>

      <div className="bsm-tabs-row">
        <ui.SegmentedTabs
          label="Skills manager views"
          value={tab}
          onChange={next => setTab(next as TabKey)}
          items={[
            { value: 'global', label: 'Global', id: 'bsm-tab-global', panelId: 'bsm-panel-global' },
            { value: 'project', label: 'Project', id: 'bsm-tab-project', panelId: 'bsm-panel-project' },
            { value: 'marketplace', label: 'Marketplace', id: 'bsm-tab-marketplace', panelId: 'bsm-panel-marketplace' },
            { value: 'trash', label: `Trash${state?.trashCount ? ` (${state.trashCount})` : ''}`, id: 'bsm-tab-trash', panelId: 'bsm-panel-trash' },
          ]}
        />
        {tab === 'project' && workspaces.length > 0 && (
          <select
            className="bsm-select"
            value={workspace || state?.workspace || ''}
            onChange={e => setWorkspace(e.target.value)}
            aria-label="Select workspace"
          >
            {workspaces.map(w => (
              <option key={w.path} value={w.path}>{w.label}</option>
            ))}
          </select>
        )}
      </div>

      {notice && (
        <div className={`bsm-banner ${notice.ok === undefined ? '' : notice.ok ? 'bsm-banner-ok' : 'bsm-banner-err'}`}>
          <span>{notice.text}</span>
          <ui.Button variant="ghost" size="sm" onClick={() => setNotice(null)}>Dismiss</ui.Button>
        </div>
      )}

      {tab === 'marketplace' && (
        <MarketplaceTab ui={ui} refreshNonce={refreshNonce} onMutated={() => void loadState('global')} onNotice={notify} />
      )}

      {tab === 'trash' && (
        trash.length === 0 ? (
          <div className="bsm-empty">Trash is empty.</div>
        ) : (
          <div className="bsm-group">
            {trash.map(item => (
              <div key={item.id} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{item.name}</span>
                    <ui.Tag tone="neutral">{item.rootLabel}</ui.Tag>
                    <ui.Tag tone="outline">{localDay(item.deletedAt)}</ui.Tag>
                  </div>
                  <div className="bsm-skill-desc">{item.description || item.originalPath}</div>
                  <div className="bsm-group-path">{item.originalPath}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    disabled={busyKey !== null}
                    onClick={() => void restoreTrash(item)}
                  >
                    Restore
                  </ui.Button>
                  <ui.Button
                    variant="outline"
                    size="sm"
                    className="bsm-btn-danger"
                    disabled={busyKey !== null}
                    onClick={() => void deleteTrash(item)}
                  >
                    Delete forever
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
            <div className="bsm-empty">No registered workspaces found. Open a project session in bundsh first.</div>
          )}

          {(tab === 'global' || workspaces.length > 0) && (
            <>
              {summary && (
                <div className="bsm-summary">
                  <span><strong>{summary.active}</strong> active</span>
                  <span>~<strong>{summary.activePromptTokens}</strong> prompt tokens</span>
                  {summary.manualOnly > 0 && <span><strong>{summary.manualOnly}</strong> manual-only</span>}
                  {summary.disabled > 0 && <span><strong>{summary.disabled}</strong> disabled</span>}
                  {summary.shadowed > 0 && <span><strong>{summary.shadowed}</strong> shadowed</span>}
                  {summary.invalid > 0 && <span style={{ color: 'var(--dsw-alias-state-error-primary,#ef4444)' }}><strong>{summary.invalid}</strong> invalid</span>}
                  {state?.marketplaceAvailable && <ui.Tag tone="info">Marketplace synced</ui.Tag>}
                </div>
              )}

              <div className="bsm-toolbar">
                <input
                  type="search"
                  className="bsm-input bsm-search"
                  placeholder="Search skills by name, description, or source…"
                  value={search}
                  onChange={e => setSearch(e.target.value)}
                  aria-label="Search skills"
                />
                <ui.SegmentedControl
                  id="bsm-status-filter"
                  value={statusFilter}
                  label="Filter by status"
                  options={[
                    { value: 'all', label: 'All' },
                    { value: 'enabled', label: 'Active' },
                    { value: 'disabled', label: 'Disabled' },
                    { value: 'invalid', label: 'Invalid' },
                  ]}
                  onChange={setStatusFilter}
                />
              </div>

              {loading && !state ? (
                <div className="bsm-empty">Loading skills…</div>
              ) : groups.length === 0 ? (
                <div className="bsm-empty">No skills match your filter.</div>
              ) : (
                <div className="bsm-groups">
                  {groups.map(({ root, skills }) => {
                    const isCollapsed = collapsed.has(root.key)
                    return (
                      <div key={root.key} className="bsm-group">
                        <div className={`bsm-group-head${isCollapsed ? ' bsm-group-head-collapsed' : ''}`}>
                          <button type="button" className="bsm-group-toggle" onClick={() => toggleGroup(root.key)}>
                            <span className={`bsm-chev${isCollapsed ? '' : ' bsm-chev-open'}`}>▸</span>
                            <span className="bsm-group-title">{root.label}</span>
                            <ui.Tag tone="neutral">{skills.length}</ui.Tag>
                            {!root.writable && <ui.Tag tone="outline">Read-only</ui.Tag>}
                            <span className="bsm-group-path">{root.path}</span>
                          </button>
                          <div className="bsm-group-meta">
                            {/* Marketplace plugins are switched one by one, on their own tab. */}
                            {root.key !== 'marketplace' && (
                              <ui.Switch
                                checked={root.enabled}
                                disabled={busyKey !== null}
                                label={`Toggle ${root.label}`}
                                onChange={next => void toggleSource(root.key, root.label, next)}
                              />
                            )}
                          </div>
                        </div>
                        {!isCollapsed && (
                          <div className="bsm-list">
                            {skills.length === 0 ? (
                              <div className="bsm-row" style={{ color: 'var(--dsw-alias-label-tertiary)', fontSize: 12 }}>
                                No skills in this folder yet.
                              </div>
                            ) : skills.map(item => (
                              <div key={item.id} className="bsm-row">
                                <div className="bsm-row-main">
                                  <div className="bsm-row-top">
                                    <span className={`bsm-skill-name${item.status === 'disabled' ? ' bsm-skill-name-muted' : ''}`}>
                                      {item.name}
                                    </span>
                                    <span className="bsm-tok">~{item.descriptionTokens} tok</span>
                                    {item.status === 'shadowed' && item.shadowedBy && (
                                      <ui.Tag tone="warning">Shadowed by {item.shadowedBy}</ui.Tag>
                                    )}
                                    {item.status === 'invalid' && <ui.Tag tone="danger">Invalid</ui.Tag>}
                                    {!item.invocation.modelInvocable && <ui.Tag tone="info">Manual only</ui.Tag>}
                                    {item.kind === 'flat' && <ui.Tag tone="outline">Flat .md</ui.Tag>}
                                    {item.provenance && <ui.Tag tone="outline">{item.provenance.source}</ui.Tag>}
                                    {item.provenance?.edited && <ui.Tag tone="warning">Edited</ui.Tag>}
                                  </div>
                                  <div className="bsm-skill-desc">{item.description}</div>
                                  {item.error && <div className="bsm-skill-err">{item.error}</div>}
                                </div>
                                <div className="bsm-row-actions">
                                  <ui.Button variant="ghost" size="sm" onClick={() => void openDetail(item)}>
                                    Details
                                  </ui.Button>
                                  {canTrash(item) && (
                                    <ui.Button
                                      variant="ghost"
                                      size="sm"
                                      disabled={busyKey !== null}
                                      onClick={() => void moveToTrash(item)}
                                    >
                                      Trash
                                    </ui.Button>
                                  )}
                                  {item.status !== 'invalid' && (
                                    <ui.Switch
                                      checked={item.enabled}
                                      disabled={busyKey !== null || !item.sourceEnabled}
                                      title={!item.sourceEnabled ? `Source "${item.rootLabel}" is disabled` : undefined}
                                      label={`Toggle ${item.name}`}
                                      onChange={next => void toggleSkill(item, next)}
                                    />
                                  )}
                                </div>
                              </div>
                            ))}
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

      <SkillDetailModal
        ui={ui}
        detail={detail}
        onClose={() => setDetail(null)}
        onTrash={item => void moveToTrash(item)}
      />
      {/* Mounted only while open: each takes its start values from the current tab. */}
      {showCreate && (
        <CreateSkillModal
          ui={ui}
          workspaces={workspaces}
          defaultRootKey={tab === 'project' && workspaces.length > 0 ? 'project-dsh' : 'dsh'}
          defaultWorkspace={workspace || state?.workspace}
          onClose={() => setShowCreate(false)}
          onCreated={(name) => {
            notify(`Created skill "${name}".`, true)
            void loadState(tab)
          }}
        />
      )}
      {showImport && (
        <ImportSkillModal
          ui={ui}
          workspaces={workspaces}
          defaultRootKey={tab === 'project' && workspaces.length > 0 ? 'project-dsh' : 'dsh'}
          defaultWorkspace={workspace || state?.workspace}
          onClose={() => setShowImport(false)}
          onImported={(name) => {
            notify(`Imported skill "${name}".`, true)
            void loadState(tab)
          }}
        />
      )}
    </div>
  )
}
