/** Marketplace tab: catalogs, plugins (with approval modal), and Git-installed skills. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { MarketplaceSnapshot, PluginPreview } from '../types.ts'
import { apiGet, apiPost } from './api.ts'
import { localDay } from './date.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { AddRepoSkillsModal, PluginApprovalModal } from './Modals.tsx'

interface MarketplaceResponse extends MarketplaceSnapshot {
  available: boolean
}

/** What bundsh does not load of a plugin, in the words of the approval dialog. */
const notLoaded = (leftOut: string[]): string => leftOut.length > 0 ? `Not loaded: ${leftOut.join('; ')}` : ''

export function MarketplaceTab({
  ui,
  onMutated,
  onNotice,
  refreshNonce,
}: {
  ui: DshPrimitives
  onMutated: () => void
  /** Without `ok`, it is not known yet: the action still runs. */
  onNotice: (text: string, ok?: boolean) => void
  refreshNonce?: number
}) {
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
      onNotice(`Added catalog "${res.name}" (${res.count} plugins).${skipped && ` Not supported: ${skipped}.`}`, true)
    })
  }

  /** The answer comes when the plugin's servers are connected, which can take some seconds. */
  const announce = (doing: string, id: string, starts: boolean): void => {
    onNotice(starts ? `${doing} ${id} and starting its programs…` : `${doing} ${id}…`)
  }

  const startInstall = (id: string, upgrade = false): void => {
    void run(id, async () => {
      const info = await apiPost<PluginPreview>('/marketplace/plugin-preview', { id, ...(upgrade ? { upgrade: true } : {}) })
      if (info.needsApproval) {
        setPreview({ data: info, upgrade })
        return
      }
      announce(upgrade ? 'Upgrading' : 'Installing', id, info.alreadyApproved && info.programs.length > 0)
      const res = await apiPost<{ upToDate?: boolean; leftOut: string[] }>('/marketplace/plugin-install', {
        id,
        mode: info.alreadyApproved ? 'all' : 'text-only',
        expectedDigest: info.digest,
        upgrade,
      })
      onNotice(res.upToDate ? `${id} is already up to date.` : `${upgrade ? 'Upgraded' : 'Installed'} ${id}. ${notLoaded(res.leftOut)}`.trim(), true)
    })
  }

  const confirmInstall = (mode: 'all' | 'text-only'): void => {
    if (!preview) return
    const { data: info, upgrade } = preview
    setPreview(null)
    void run(info.id, async () => {
      announce(upgrade ? 'Upgrading' : 'Installing', info.id, mode === 'all')
      const res = await apiPost<{ upToDate?: boolean; approved: boolean; leftOut: string[] }>('/marketplace/plugin-install', {
        id: info.id,
        mode,
        expectedDigest: info.digest,
        upgrade,
      })
      // From the answer, not from `mode`: the user must not believe that programs run, or do not, when it is not so.
      onNotice(res.upToDate
        ? `${info.id} is already up to date. Its programs are ${res.approved ? 'now allowed' : 'blocked'}.`
        : `${upgrade ? 'Upgraded' : 'Installed'} ${info.id}${res.approved ? '' : ' (skills & commands only)'}. ${notLoaded(res.leftOut)}`.trim(), true)
    })
  }

  if (loading && !data) return <div className="bsm-empty">Loading marketplace…</div>
  if (!data?.available) {
    return (
      <div className="bsm-empty">
        <div style={{ marginBottom: 6, color: 'var(--dsw-alias-label-primary)', fontWeight: 600 }}>
          Marketplace integration is off
        </div>
        Enable <code>@bundsh/marketplace</code> to browse catalogs, install Claude Code plugins, and manage Git-installed skills here.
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
          <h3 className="bsm-section-title">Catalogs ({data.catalogs.length})</h3>
          {data.catalogs.length > 0 && (
            <ui.Button
              variant="outline"
              size="sm"
              disabled={busyId !== null}
              onClick={() => void run('catalog-update-all', async () => {
                const res = await apiPost<{ results: { name: string; ok: boolean; message: string }[] }>('/marketplace/catalog-update', {})
                const failed = res.results.filter(r => !r.ok)
                if (failed.length > 0) {
                  onNotice(`Failed to update: ${failed.map(r => `${r.name} (${r.message})`).join('; ')}`, false)
                } else {
                  onNotice('Refreshed all catalogs.', true)
                }
              })}
            >
              Update all
            </ui.Button>
          )}
        </div>
        <div className="bsm-inline-form">
          <input
            className="bsm-input"
            placeholder="owner/repo, Git URL, marketplace.json URL, or local folder"
            value={catalogInput}
            onChange={e => setCatalogInput(e.target.value)}
            onKeyDown={e => { if (e.key === 'Enter') addCatalog() }}
          />
          <ui.Button variant="primary" size="sm" disabled={busyId !== null || !catalogInput.trim()} onClick={addCatalog}>
            Add catalog
          </ui.Button>
        </div>
        {data.catalogs.length === 0 ? (
          <div className="bsm-empty">No catalogs added yet. Try <code>anthropics/claude-plugins-official</code>.</div>
        ) : (
          <div className="bsm-group">
            {data.catalogs.map(cat => (
              <div key={cat.name} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{cat.name}</span>
                    <ui.Tag tone="neutral">{cat.plugins.length} plugins</ui.Tag>
                  </div>
                  <div className="bsm-group-path">{cat.source} · updated {localDay(cat.updated)}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void run(`cat-upd-${cat.name}`, async () => {
                      const res = await apiPost<{ results: { name: string; ok: boolean; message: string }[] }>('/marketplace/catalog-update', { name: cat.name })
                      const failed = res.results.find(r => !r.ok)
                      if (failed) onNotice(`Failed to update "${cat.name}": ${failed.message}`, false)
                      else onNotice(`Updated catalog "${cat.name}".`, true)
                    })}
                  >
                    Refresh
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void run(`cat-rm-${cat.name}`, async () => {
                      await apiPost('/marketplace/catalog-remove', { name: cat.name })
                      onNotice(`Removed catalog "${cat.name}".`, true)
                    })}
                  >
                    Remove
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
          <h3 className="bsm-section-title">Installed plugins ({data.plugins.length})</h3>
        </div>
        {data.plugins.length === 0 ? (
          <div className="bsm-empty">No marketplace plugins installed yet.</div>
        ) : (
          <div className="bsm-group">
            {data.plugins.map(plugin => (
              <div key={plugin.id} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{plugin.id}</span>
                    {plugin.version && <ui.Tag tone="outline">{plugin.version}</ui.Tag>}
                    <ui.Tag tone="neutral">{plugin.skills.length} skills</ui.Tag>
                    {plugin.programs.length > 0 && (
                      <ui.Tag tone={plugin.approved ? 'success' : 'warning'}>
                        {plugin.approved ? `${plugin.programs.length} programs allowed` : `${plugin.programs.length} programs blocked`}
                      </ui.Tag>
                    )}
                  </div>
                  <div className="bsm-group-path">commit {plugin.commit.slice(0, 12)}</div>
                  {plugin.servers.length > 0 && (
                    <div className="bsm-row-top" style={{ marginTop: 2 }}>
                      {plugin.servers.map(srv => (
                        <ui.Tag key={srv.name} tone={srv.error ? 'danger' : srv.state === 'connected' ? 'success' : 'outline'}>
                          MCP {srv.name}: {srv.error ?? srv.state}
                        </ui.Tag>
                      ))}
                    </div>
                  )}
                  {plugin.leftOut.length > 0 && (
                    <div className="bsm-detail-meta" style={{ margin: 0 }}>{notLoaded(plugin.leftOut)}</div>
                  )}
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => startInstall(plugin.id, true)}
                  >
                    {busyId === plugin.id ? 'Upgrading…' : 'Upgrade'}
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void run(`uninst-${plugin.id}`, async () => {
                      await apiPost('/marketplace/plugin-uninstall', { id: plugin.id })
                      onNotice(`Uninstalled ${plugin.id}.`, true)
                    })}
                  >
                    Uninstall
                  </ui.Button>
                  <ui.Switch
                    checked={plugin.enabled}
                    disabled={busyId !== null}
                    label={`Toggle ${plugin.id}`}
                    onChange={next => void run(`tog-${plugin.id}`, async () => {
                      if (next) announce('Enabling', plugin.id, plugin.approved && plugin.programs.length > 0)
                      await apiPost('/marketplace/plugin-toggle', { id: plugin.id, enabled: next })
                      onNotice(`${plugin.id} ${next ? 'enabled' : 'disabled'}.`, true)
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
            <h3 className="bsm-section-title">Discover plugins ({filteredCatalog.length})</h3>
            <ui.SegmentedControl
              id="bsm-mp-plugin-filter"
              value={pluginFilter}
              label="Filter plugins"
              options={[
                { value: 'all', label: 'All' },
                { value: 'available', label: 'Available' },
                { value: 'installed', label: 'Installed' },
              ]}
              onChange={setPluginFilter}
            />
          </div>
          <input
            type="search"
            className="bsm-input bsm-search"
            placeholder="Search plugins across catalogs…"
            value={search}
            onChange={e => setSearch(e.target.value)}
            aria-label="Search plugins"
          />
          <div className="bsm-group">
            {filteredCatalog.slice(0, 60).map((entry) => {
              const installed = installedById.get(entry.id)
              return (
                <div key={entry.id} className="bsm-row">
                  <div className="bsm-row-main">
                    <div className="bsm-row-top">
                      <span className="bsm-skill-name">{entry.id}</span>
                      {entry.version && <ui.Tag tone="outline">{entry.version}</ui.Tag>}
                      {installed && <ui.Tag tone="success">Installed</ui.Tag>}
                    </div>
                    <div className="bsm-skill-desc">{entry.description || 'No description provided.'}</div>
                  </div>
                  <div className="bsm-row-actions">
                    <ui.Button
                      variant={installed ? 'outline' : 'primary'}
                      size="sm"
                      disabled={busyId !== null}
                      onClick={() => startInstall(entry.id, Boolean(installed))}
                    >
                      {busyId === entry.id ? (installed ? 'Upgrading…' : 'Installing…') : installed ? 'Upgrade' : 'Install'}
                    </ui.Button>
                  </div>
                </div>
              )
            })}
            {filteredCatalog.length === 0 && <div className="bsm-empty" style={{ border: 'none' }}>No matching plugins.</div>}
          </div>
        </section>
      )}

      {/* Git-installed skills */}
      <section className="bsm-section">
        <div className="bsm-section-head">
          <h3 className="bsm-section-title">Git-installed skills ({data.skills.length})</h3>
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
                    onNotice(`Updated ${updated}; failed: ${failed.map(r => `${r.name} (${r.message})`).join('; ')}`, false)
                  } else {
                    onNotice(`Checked ${res.results.length} skill(s); ${updated} updated.`, true)
                  }
                })}
              >
                Update all
              </ui.Button>
            )}
            <ui.Button variant="primary" size="sm" onClick={() => setShowAddSkills(true)}>
              Add from Git
            </ui.Button>
          </div>
        </div>
        {data.skills.length === 0 ? (
          <div className="bsm-empty">No skills installed with <code>/skills add</code> yet.</div>
        ) : (
          <div className="bsm-group">
            {data.skills.map(skill => (
              <div key={skill.name} className="bsm-row">
                <div className="bsm-row-main">
                  <div className="bsm-row-top">
                    <span className="bsm-skill-name">{skill.name}</span>
                    {skill.edited && <ui.Tag tone="warning">Locally edited</ui.Tag>}
                  </div>
                  <div className="bsm-group-path">{skill.source} · {skill.commit.slice(0, 12)}</div>
                </div>
                <div className="bsm-row-actions">
                  <ui.Button
                    variant="outline"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void run(`sk-upd-${skill.name}`, async () => {
                      const res = await apiPost<{ results: { status?: string; message: string }[] }>('/marketplace/skill-update', { name: skill.name })
                      const first = res.results[0]
                      onNotice(`${skill.name}: ${first?.message ?? 'Done'}`, first?.status !== 'error')
                    })}
                  >
                    Update
                  </ui.Button>
                  <ui.Button
                    variant="ghost"
                    size="sm"
                    disabled={busyId !== null}
                    onClick={() => void run(`sk-rm-${skill.name}`, async () => {
                      const res = await apiPost<{ removed: boolean; needsConfirm?: boolean; message: string }>('/marketplace/skill-remove', { name: skill.name })
                      if (res.needsConfirm) {
                        if (window.confirm(res.message)) {
                          await apiPost('/marketplace/skill-remove', { name: skill.name, force: true })
                          onNotice(`Removed "${skill.name}".`, true)
                        }
                        return
                      }
                      onNotice(res.message, true)
                    })}
                  >
                    Remove
                  </ui.Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <PluginApprovalModal
        ui={ui}
        preview={preview?.data ?? null}
        upgrade={preview?.upgrade}
        onClose={() => setPreview(null)}
        onDecide={confirmInstall}
      />
      {showAddSkills && (
        <AddRepoSkillsModal
          ui={ui}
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
