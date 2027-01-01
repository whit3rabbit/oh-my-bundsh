/** Marketplace tab: catalogs, plugins (with approval modal), and Git-installed skills. */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { MarketplaceSnapshot, PluginPreview } from '../types.ts'
import { apiGet, apiPost } from './api.ts'
import { localDay } from './date.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { trOf, type Translate } from './locales.ts'
import { AddRepoSkillsModal, PluginApprovalModal } from './Modals.tsx'
import { serverState } from './text.ts'

interface MarketplaceResponse extends MarketplaceSnapshot {
  available: boolean
}

export function MarketplaceTab({
  ui,
  t,
  onMutated,
  onNotice,
  refreshNonce,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  onMutated: () => void
  /** Without `ok`, it is not known yet: the action still runs. */
  onNotice: (text: string, ok?: boolean) => void
  refreshNonce?: number
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  const [data, setData] = useState<MarketplaceResponse | null>(null)
  const [loading, setLoading] = useState(true)
  const [catalogInput, setCatalogInput] = useState('')
  const [search, setSearch] = useState('')
  const [pluginFilter, setPluginFilter] = useState<'all' | 'installed' | 'available'>('all')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [preview, setPreview] = useState<{ data: PluginPreview; upgrade: boolean } | null>(null)
  const [showAddSkills, setShowAddSkills] = useState(false)

  const loadSeqRef = useRef(0)

  const load = useCallback(async () => {
    const seq = ++loadSeqRef.current
    setLoading(true)
    try {
      const res = await apiGet<MarketplaceResponse>('/marketplace')
      if (seq === loadSeqRef.current) setData(res)
    } catch (err) {
      if (seq === loadSeqRef.current) onNotice(err instanceof Error ? err.message : String(err), false)
    } finally {
      if (seq === loadSeqRef.current) setLoading(false)
    }
  }, [onNotice])

  useEffect(() => { void load() }, [load])
  useEffect(() => {
    if (refreshNonce === undefined || refreshNonce === 0) return
    void load()
  }, [refreshNonce, load])

  const run = async (id: string, task: () => Promise<void>): Promise<void> => {
    setBusyId(id)
    try {
      await task()
      await load()
      onMutated()
    } catch (err) {
      onNotice(err instanceof Error ? err.message : String(err), false)
    } finally {
      setBusyId(null)
    }
  }

  const addCatalog = (): void => {
    if (busyId !== null || !catalogInput.trim()) return
    void run('catalog-add', async () => {
      const res = await apiPost<{ name: string; count: number; skipped: { name: string; reason: string }[] }>('/marketplace/catalog-add', { source: catalogInput.trim() })
      setCatalogInput('')
      const skipped = res.skipped.map(({ name, reason }) => `${name} (${reason})`).join(', ')
      onNotice(tr('addedCatalog', { name: res.name, count: res.count }) + (skipped.length > 0 ? ` ${tr('notSupported', { list: skipped })}.` : ''), true)
    })
  }

  /** The answer comes when the plugin's servers are connected, which can take some seconds. */
  const announce = (doing: string, id: string, starts: boolean): void => {
    onNotice(starts ? tr('announceStart', { doing, id }) : tr('announce', { doing, id }))
  }

  const doingOf = (upgrade: boolean): string => upgrade ? tr('doingUpgrade') : tr('doingInstall')
  const doneOf = (upgrade: boolean): string => upgrade ? tr('doneUpgrade') : tr('doneInstall')

  const startInstall = (id: string, upgrade = false): void => {
    void run(id, async () => {
      const info = await apiPost<PluginPreview>('/marketplace/plugin-preview', { id, ...(upgrade ? { upgrade: true } : {}) })
      if (info.needsApproval) {
        setPreview({ data: info, upgrade })
        return
      }
      announce(doingOf(upgrade), id, info.alreadyApproved && info.programs.length > 0)
      const res = await apiPost<{ upToDate?: boolean; leftOut: string[] }>('/marketplace/plugin-install', {
        id,
        mode: info.inVm ? 'vm' : info.alreadyApproved ? 'all' : 'text-only',
        expectedDigest: info.digest,
        upgrade,
      })
      onNotice(res.upToDate
        ? tr('upToDate', { id })
        : tr('doneNotice', { done: doneOf(upgrade), id, left: res.leftOut.length > 0 ? ` ${tr('notLoaded', { list: res.leftOut.join('; ') })}` : '' }), true)
    })
  }

  const confirmInstall = (mode: 'all' | 'vm' | 'text-only'): void => {
    if (!preview) return
    const { data: info, upgrade } = preview
    setPreview(null)
    void run(info.id, async () => {
      announce(doingOf(upgrade), info.id, mode !== 'text-only')
      const res = await apiPost<{ upToDate?: boolean; approved: boolean; leftOut: string[] }>('/marketplace/plugin-install', {
        id: info.id,
        mode,
        expectedDigest: info.digest,
        upgrade,
      })
      // From the answer, not from `mode`: the user must not believe that programs run, or do not, when it is not so.
      onNotice(res.upToDate
        ? tr('upToDatePrograms', { id: info.id, state: res.approved && mode === 'vm' ? tr('nowInVm') : res.approved ? tr('nowAllowed') : tr('blocked') })
        : tr('installedNotice', {
            done: doneOf(upgrade),
            id: info.id,
            suffix: res.approved && mode === 'vm' ? tr('vmSuffix') : res.approved ? '' : tr('textOnlySuffix'),
            left: res.leftOut.length > 0 ? ` ${tr('notLoaded', { list: res.leftOut.join('; ') })}` : '',
          }), true)
    })
  }

  if (loading && !data) return <div className="bsm-empty">{tr('loadingMarketplace')}</div>
  if (!data?.available) {
    return (
      <div className="bsm-empty">
        <div style={{ marginBottom: 6, color: 'var(--dsw-alias-label-primary)', fontWeight: 600 }}>
          {tr('integrationOff')}
        </div>
        {tr('integrationBefore')}<code>@bundsh/marketplace</code>{tr('integrationAfter')}
        <div style={{ marginTop: 8 }}><code>bundsh plugin enable marketplace</code></div>
      </div>
    )
  }

  const installedById = new Map(data.plugins.map(p => [p.id, p]))
  const q = search.trim().toLowerCase()
  const catalogEntries = data.catalogs.flatMap(c => c.plugins)
  const filteredCatalog = catalogEntries.filter((entry) => {
    if (pluginFilter === 'installed' && !entry.installed) return false
    if (pluginFilter === 'available' && entry.installed) return false
    if (!q) return true
    return `${entry.id} ${entry.description}`.toLowerCase().includes(q)
  })

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      {/* Catalogs */}
      <section className="bsm-section">
        <div className="bsm-section-head">
          <h3 className="bsm-section-title">{tr('catalogsCount', { count: data.catalogs.length })}</h3>
          {data.catalogs.length > 0 && (
            <ui.Button
              variant="outline"
              size="sm"
              disabled={busyId !== null}
              onClick={() => void run('catalog-update-all', async () => {
                const res = await apiPost<{ results: { name: string; ok: boolean; message: string }[] }>('/marketplace/catalog-update', {})
                const failed = res.results.filter(r => !r.ok)
                if (failed.length > 0) {
                  onNotice(tr('failedUpdateAll', { list: failed.map(r => `${r.name} (${r.message})`).join('; ') }), false)
                } else {
                  onNotice(tr('refreshedAll'), true)
                }
              })}
            >
              {tr('updateAll')}
            </ui.Button>
          )}
        </div>
        <div className="bsm-inline-form">
          <input
            className="bsm-input"
            aria-label={tr('catalogAria')}
            placeholder={tr('catalogPlaceholder')}
            value={catalogInput}
            onChange={e => setCatalogInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') addCatalog() }}
          />
          <ui.Button variant="primary" size="sm" disabled={busyId !== null || !catalogInput.trim()} onClick={addCatalog}>
            {tr('addCatalog')}
          </ui.Button>
        </div>
        {data.catalogs.length === 0 ? (
          <div className="bsm-empty">{tr('noCatalogsBefore')}<code>anthropics/claude-plugins-official</code>{tr('noCatalogsAfter')}</div>
        ) : (
          <div className="bsm-group">
            {data.catalogs.map(cat => (
              <div key={cat.name} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{cat.name}</span>
                    <ui.Tag tone="neutral">{tr('pluginsCount', { count: cat.plugins.length })}</ui.Tag>
                  </div>
                  <div className="bsm-group-path">{tr('catalogUpdated', { source: cat.source, date: localDay(cat.updated) })}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    aria-label={`${tr('refresh')}: ${cat.name}`}
                    disabled={busyId !== null}
                    onClick={() => void run(`cat-upd-${cat.name}`, async () => {
                      const res = await apiPost<{ results: { name: string; ok: boolean; message: string }[] }>('/marketplace/catalog-update', { name: cat.name })
                      const failed = res.results.find(r => !r.ok)
                      if (failed) onNotice(tr('failedUpdateOne', { name: cat.name, reason: failed.message }), false)
                      else onNotice(tr('updatedCatalog', { name: cat.name }), true)
                    })}
                  >
                    {tr('refresh')}
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${tr('remove')}: ${cat.name}`}
                    disabled={busyId !== null}
                    onClick={() => void run(`cat-rm-${cat.name}`, async () => {
                      await apiPost('/marketplace/catalog-remove', { name: cat.name })
                      onNotice(tr('removedCatalog', { name: cat.name }), true)
                    })}
                  >
                    {tr('remove')}
                  </ui.Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Installed plugins */}
      <section className="bsm-section">
        <div className="bsm-section-head">
          <h3 className="bsm-section-title">{tr('installedPlugins', { count: data.plugins.length })}</h3>
        </div>
        {data.plugins.length === 0 ? (
          <div className="bsm-empty">{tr('noPluginsInstalled')}</div>
        ) : (
          <div className="bsm-group">
            {data.plugins.map(plugin => (
              <div key={plugin.id} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{plugin.id}</span>
                    {plugin.version && <ui.Tag tone="outline">{plugin.version}</ui.Tag>}
                    <ui.Tag tone="neutral">{tr('skillsCount', { count: plugin.skills.length })}</ui.Tag>
                    {plugin.programs.length > 0 && (
                      <ui.Tag tone={plugin.approved ? 'success' : 'warning'}>
                        {plugin.vm ? tr('programsInVm') : plugin.approved ? tr('programsAllowed', { count: plugin.programs.length }) : tr('programsBlocked', { count: plugin.programs.length })}
                      </ui.Tag>
                    )}
                  </div>
                  <div className="bsm-group-path">{tr('commitLine', { hash: plugin.commit.slice(0, 12) })}</div>
                  {plugin.servers.length > 0 && (
                    <div className="bsm-row-top" style={{ marginTop: 2 }}>
                      {plugin.servers.map(srv => (
                        <ui.Tag key={srv.name} tone={srv.error ? 'danger' : srv.state === 'connected' ? 'success' : 'outline'}>
                          {tr('mcpState', { name: srv.name, state: srv.error ?? serverState(tr, srv.state) })}
                        </ui.Tag>
                      ))}
                    </div>
                  )}
                  {plugin.leftOut.length > 0 && (
                    <div className="bsm-detail-meta" style={{ margin: 0 }}>{tr('notLoaded', { list: plugin.leftOut.join('; ') })}</div>
                  )}
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    aria-label={`${busyId === plugin.id ? tr('upgrading') : tr('upgrade')}: ${plugin.id}`}
                    disabled={busyId !== null}
                    onClick={() => startInstall(plugin.id, true)}
                  >
                    {busyId === plugin.id ? tr('upgrading') : tr('upgrade')}
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${tr('uninstall')}: ${plugin.id}`}
                    disabled={busyId !== null}
                    onClick={() => void run(`uninst-${plugin.id}`, async () => {
                      await apiPost('/marketplace/plugin-uninstall', { id: plugin.id })
                      onNotice(tr('uninstalled', { id: plugin.id }), true)
                    })}
                  >
                    {tr('uninstall')}
                  </ui.Button>
                  <ui.Switch
                    checked={plugin.enabled}
                    disabled={busyId !== null}
                    label={tr('toggleLabel', { name: plugin.id })}
                    onChange={next => void run(`tog-${plugin.id}`, async () => {
                      if (next) announce(tr('doingEnable'), plugin.id, plugin.approved && plugin.programs.length > 0)
                      await apiPost('/marketplace/plugin-toggle', { id: plugin.id, enabled: next })
                      onNotice(next ? tr('enabledNotice', { name: plugin.id }) : tr('disabledNotice', { name: plugin.id }), true)
                    })}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Catalog browser */}
      {catalogEntries.length > 0 && (
        <section className="bsm-section">
          <div className="bsm-section-head">
            <h3 className="bsm-section-title">{tr('discoverPlugins', { count: filteredCatalog.length })}</h3>
            <ui.SegmentedControl
              id="bsm-mp-plugin-filter"
              value={pluginFilter}
              label={tr('filterPlugins')}
              options={[
                { value: 'all', label: tr('mpAll') },
                { value: 'available', label: tr('mpAvailable') },
                { value: 'installed', label: tr('mpInstalled') },
              ]}
              onChange={setPluginFilter}
            />
          </div>
          <input
            type="search"
            className="bsm-input bsm-search"
            placeholder={tr('mpSearchPlaceholder')}
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label={tr('mpSearchAria')}
          />
          <div className="bsm-group" role="tabpanel" id={`bsm-mp-plugin-filter-${pluginFilter}-panel`} aria-labelledby={`bsm-mp-plugin-filter-${pluginFilter}`}>
            {filteredCatalog.slice(0, 60).map((entry) => {
              const installed = installedById.get(entry.id)
              return (
                <div key={entry.id} className="bsm-row">
                  <div className="bsm-row-main">
                    <div className="bsm-row-top">
                      <span className="bsm-skill-name">{entry.id}</span>
                      {entry.version && <ui.Tag tone="outline">{entry.version}</ui.Tag>}
                      {installed && <ui.Tag tone="success">{tr('installedTag')}</ui.Tag>}
                    </div>
                    <div className="bsm-skill-desc">{entry.description || tr('noDescription')}</div>
                  </div>
                  <div className="bsm-row-actions">
                    <ui.Button
                      variant={installed ? 'outline' : 'primary'}
                      size="sm"
                      aria-label={`${busyId === entry.id ? (installed ? tr('upgrading') : tr('installing')) : installed ? tr('upgrade') : tr('install')}: ${entry.id}`}
                      disabled={busyId !== null}
                      onClick={() => startInstall(entry.id, Boolean(installed))}
                    >
                      {busyId === entry.id ? (installed ? tr('upgrading') : tr('installing')) : installed ? tr('upgrade') : tr('install')}
                    </ui.Button>
                  </div>
                </div>
              )
            })}
            {filteredCatalog.length === 0 && <div className="bsm-empty" style={{ border: 'none' }}>{tr('noMatchingPlugins')}</div>}
          </div>
        </section>
      )}

      {/* Git-installed skills */}
      <section className="bsm-section">
        <div className="bsm-section-head">
          <h3 className="bsm-section-title">{tr('gitSkills', { count: data.skills.length })}</h3>
          <div className="bsm-actions">
            {data.skills.length > 0 && (
              <ui.Button
                variant="outline"
                size="sm"
                disabled={busyId !== null}
                onClick={() => void run('skill-update-all', async () => {
                  const res = await apiPost<{ results: { name: string; status: string; message: string }[] }>('/marketplace/skill-update', {})
                  const updated = res.results.filter(r => r.status === 'updated').length
                  const failed = res.results.filter(r => r.status === 'error')
                  if (failed.length > 0) {
                    onNotice(tr('updateAllSummary', { ok: updated, failed: failed.map(r => `${r.name} (${r.message})`).join('; ') }), false)
                  } else {
                    onNotice(tr('checkedAll', { count: res.results.length, ok: updated }), true)
                  }
                })}
              >
                {tr('updateAll')}
              </ui.Button>
            )}
            <ui.Button variant="primary" size="sm" onClick={() => setShowAddSkills(true)}>
              {tr('addFromGit')}
            </ui.Button>
          </div>
        </div>
        {data.skills.length === 0 ? (
          <div className="bsm-empty">{tr('noGitSkillsBefore')}<code>/skills add</code>{tr('noGitSkillsAfter')}</div>
        ) : (
          <div className="bsm-group">
            {data.skills.map(skill => (
              <div key={skill.name} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{skill.name}</span>
                    {skill.edited && <ui.Tag tone="warning">{tr('locallyEdited')}</ui.Tag>}
                  </div>
                  <div className="bsm-group-path">{skill.source} · {skill.commit.slice(0, 12)}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    aria-label={`${tr('update')}: ${skill.name}`}
                    disabled={busyId !== null}
                    onClick={() => void run(`sk-upd-${skill.name}`, async () => {
                      const res = await apiPost<{ results: { status?: string; message: string }[] }>('/marketplace/skill-update', { name: skill.name })
                      const first = res.results[0]
                      onNotice(tr('skillNotice', { name: skill.name, message: first?.message ?? tr('done') }), first?.status !== 'error')
                    })}
                  >
                    {tr('update')}
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    aria-label={`${tr('remove')}: ${skill.name}`}
                    disabled={busyId !== null}
                    onClick={() => void run(`sk-rm-${skill.name}`, async () => {
                      const res = await apiPost<{ removed: boolean; needsConfirm?: boolean; message: string }>('/marketplace/skill-remove', { name: skill.name })
                      if (res.needsConfirm) {
                        if (window.confirm(res.message)) {
                          await apiPost('/marketplace/skill-remove', { name: skill.name, force: true })
                          onNotice(tr('removedSkill', { name: skill.name }), true)
                        }
                        return
                      }
                      onNotice(res.message, true)
                    })}
                  >
                    {tr('remove')}
                  </ui.Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PluginApprovalModal
        ui={ui}
        t={t}
        preview={preview?.data ?? null}
        upgrade={preview?.upgrade}
        onClose={() => setPreview(null)}
        onDecide={confirmInstall}
      />
      {showAddSkills && (
        <AddRepoSkillsModal
          ui={ui}
          t={t}
          onClose={() => setShowAddSkills(false)}
          onDone={(msg) => {
            onNotice(msg, true)
            void load()
            onMutated()
          }}
        />
      )}
    </div>
  )
}
