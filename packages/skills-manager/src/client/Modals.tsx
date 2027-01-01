/** Modals for skill details, creation, import, plugin approval, and Git skill selection. */
import { useEffect, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import type { NpxAddResult, NpxPreview, PluginPreview, SkillDetail, SkillItem, UploadFilePayload, WorkspaceInfo } from '../types.ts'
import { apiPost, fileToBase64 } from './api.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { SourceIcon } from './SourceIcon.tsx'

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The host refuses the rest: a single file has no folder to move, and the marketplace removes what it installed. */
export const canTrash = (item: SkillItem): boolean => item.writable && item.kind === 'bundle' && !item.provenance

export function SkillDetailModal({
  ui,
  detail,
  onClose,
  onTrash,
}: {
  ui: DshPrimitives
  detail: SkillDetail | null
  onClose: () => void
  onTrash: (detail: SkillDetail) => void
}) {
  const [copied, setCopied] = useState(false)
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  useEffect(() => () => {
    if (copyTimerRef.current !== undefined) clearTimeout(copyTimerRef.current)
  }, [])

  useEffect(() => {
    if (copyTimerRef.current !== undefined) {
      clearTimeout(copyTimerRef.current)
      copyTimerRef.current = undefined
    }
    setCopied(false)
  }, [detail?.id])

  if (!detail) return null

  const copyBody = (): void => {
    void navigator.clipboard?.writeText(detail.body).then(() => {
      setCopied(true)
      if (copyTimerRef.current !== undefined) clearTimeout(copyTimerRef.current)
      copyTimerRef.current = setTimeout(() => {
        copyTimerRef.current = undefined
        setCopied(false)
      }, 1500)
    }).catch(() => {})
  }

  return (
    <ui.Modal
      open
      onClose={onClose}
      title={detail.name}
      closeLabel="Close"
      description={detail.description}
      className="bsm-modal-wide"
      footer={(
        <div className="bsm-modal-footer">
          {canTrash(detail) && (
            <ui.Button variant="outline" className="bsm-btn-danger" onClick={() => onTrash(detail)}>Move to Trash</ui.Button>
          )}
          <ui.Button variant="outline" onClick={copyBody}>{copied ? 'Copied' : 'Copy body'}</ui.Button>
          <ui.Button variant="primary" onClick={onClose}>Close</ui.Button>
        </div>
      )}
    >
      <div className="bsm-detail-grid">
        <ui.Tag tone="neutral">{detail.rootLabel}</ui.Tag>
        <ui.Tag tone={detail.status === 'enabled' ? 'success' : detail.status === 'invalid' ? 'danger' : 'warning'}>
          {detail.status}
        </ui.Tag>
        {!detail.invocation.modelInvocable && <ui.Tag tone="info">Manual only</ui.Tag>}
        {!detail.invocation.userInvocable && <ui.Tag tone="info">Model only</ui.Tag>}
        <span className="bsm-tok">prompt ~{detail.descriptionTokens} tok</span>
        <span className="bsm-tok">body ~{detail.bodyTokens} tok</span>
        {detail.provenance && (
          <ui.Tag tone="outline">{detail.provenance.source}</ui.Tag>
        )}
      </div>
      <div className="bsm-detail-meta">{detail.path}</div>
      {detail.error && <div className="bsm-banner bsm-banner-err" style={{ marginBottom: 10 }}>{detail.error}</div>}
      {detail.files.length > 1 && (
        <div className="bsm-field">
          <span className="bsm-label">Files ({detail.files.length})</span>
          <div className="bsm-detail-meta" style={{ marginBottom: 0 }}>{detail.files.join(', ')}</div>
        </div>
      )}
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <span className="bsm-label">Instructions</span>
        <pre className="bsm-pre">{detail.body || '(empty body)'}</pre>
      </div>
    </ui.Modal>
  )
}

export function CreateSkillModal({
  ui,
  workspaces,
  defaultRootKey,
  defaultWorkspace,
  onClose,
  onCreated,
}: {
  ui: DshPrimitives
  workspaces: WorkspaceInfo[]
  defaultRootKey: 'dsh' | 'project-dsh'
  defaultWorkspace?: string
  onClose: () => void
  onCreated: (name: string) => void
}) {
  const [rootKey, setRootKey] = useState<'dsh' | 'project-dsh'>(defaultRootKey)
  const [workspace, setWorkspace] = useState(defaultWorkspace ?? workspaces[0]?.path ?? '')
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [body, setBody] = useState('')
  const [modelInvocable, setModelInvocable] = useState(true)
  const [userInvocable, setUserInvocable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const validName = name.trim() === '' || KEBAB_RE.test(name.trim())

  const submit = async (): Promise<void> => {
    setError(null)
    if (!KEBAB_RE.test(name.trim())) {
      setError('Skill name must be kebab-case (lowercase letters, digits, single dashes).')
      return
    }
    if (!description.trim()) {
      setError('Description is required.')
      return
    }
    setBusy(true)
    try {
      const targetWorkspace = workspace || workspaces[0]?.path || ''
      await apiPost('/create', {
        rootKey,
        ...(rootKey === 'project-dsh' ? { workspace: targetWorkspace } : {}),
        name: name.trim(),
        description: description.trim(),
        body,
        modelInvocable,
        userInvocable,
      })
      onCreated(name.trim())
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ui.Modal
      open
      onClose={onClose}
      title="Create skill"
      closeLabel="Close"
      className="bsm-modal-wide"
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>Cancel</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy ? 'Creating…' : 'Create skill'}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-root">Destination</label>
        <select
          id="bsm-create-root"
          className="bsm-select"
          value={rootKey}
          onChange={e => setRootKey(e.target.value as 'dsh' | 'project-dsh')}
        >
          <option value="dsh">Global — ~/.bundsh/skills</option>
          {workspaces.length > 0 && <option value="project-dsh">Project — .dsh/skills</option>}
        </select>
      </div>
      {rootKey === 'project-dsh' && (
        <div className="bsm-field">
          <label className="bsm-label" htmlFor="bsm-create-workspace">Workspace</label>
          <select id="bsm-create-workspace" className="bsm-select" value={workspace || workspaces[0]?.path || ''} onChange={e => setWorkspace(e.target.value)}>
            {workspaces.map(w => <option key={w.path} value={w.path}>{w.label} ({w.path})</option>)}
          </select>
        </div>
      )}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-name">Name (kebab-case)</label>
        <input
          id="bsm-create-name"
          className="bsm-input"
          aria-invalid={!validName || undefined}
          aria-describedby={validName ? undefined : 'bsm-create-name-error'}
          placeholder="my-new-skill"
          value={name}
          onChange={e => setName(e.target.value)}
        />
        {!validName && <span id="bsm-create-name-error" className="bsm-skill-err">Use lowercase letters, digits, and single dashes.</span>}
      </div>
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-description">Description</label>
        <input
          id="bsm-create-description"
          className="bsm-input"
          placeholder="Short description telling the agent when to use this skill"
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
      </div>
      <div className="bsm-checkbox-row">
        <label className="bsm-check-label">
          <input type="checkbox" checked={modelInvocable} onChange={e => setModelInvocable(e.target.checked)} />
          Model invocable
        </label>
        <label className="bsm-check-label">
          <input type="checkbox" checked={userInvocable} onChange={e => setUserInvocable(e.target.checked)} />
          User invocable (/name)
        </label>
      </div>
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <label className="bsm-label" htmlFor="bsm-create-body">Instructions (Markdown)</label>
        <textarea
          id="bsm-create-body"
          className="bsm-textarea"
          placeholder="# Instructions&#10;&#10;Explain what steps the agent should follow…"
          value={body}
          onChange={e => setBody(e.target.value)}
        />
      </div>
    </ui.Modal>
  )
}

export function ImportSkillModal({
  ui,
  workspaces,
  defaultRootKey,
  defaultWorkspace,
  onClose,
  onImported,
}: {
  ui: DshPrimitives
  workspaces: WorkspaceInfo[]
  defaultRootKey: 'dsh' | 'project-dsh'
  defaultWorkspace?: string
  onClose: () => void
  onImported: (name: string) => void
}) {
  const [rootKey, setRootKey] = useState<'dsh' | 'project-dsh'>(defaultRootKey)
  const [workspace, setWorkspace] = useState(defaultWorkspace ?? workspaces[0]?.path ?? '')
  const [mode, setMode] = useState<'file' | 'folder' | 'zip'>('file')
  const [selectedName, setSelectedName] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const onFileChange = (e: ChangeEvent<HTMLInputElement>): void => {
    setError(null)
    const list = e.target.files ? Array.from(e.target.files) : []
    setFiles(list)
    if (list[0]) setSelectedName(list[0].name.replace(/\.(md|zip)$/iu, ''))
  }

  const onDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    setError(null)
    const list = Array.from(e.dataTransfer.files)
    setFiles(list)
    if (list[0]) {
      if (/\.zip$/iu.test(list[0].name)) setMode('zip')
      else if (list.length > 1) setMode('folder')
      else setMode('file')
      setSelectedName(list[0].name.replace(/\.(md|zip)$/iu, ''))
    }
  }

  const submit = async (): Promise<void> => {
    if (files.length === 0) {
      setError('Select a file, folder, or ZIP archive first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      let payload: Record<string, unknown>
      const targetWorkspace = workspace || workspaces[0]?.path || ''
      if (mode === 'zip') {
        payload = {
          rootKey,
          ...(rootKey === 'project-dsh' ? { workspace: targetWorkspace } : {}),
          kind: 'zip',
          name: selectedName,
          zipBase64: await fileToBase64(files[0]!),
        }
      } else if (mode === 'file') {
        payload = {
          rootKey,
          ...(rootKey === 'project-dsh' ? { workspace: targetWorkspace } : {}),
          kind: 'file',
          name: selectedName,
          files: [{ path: 'SKILL.md', contentBase64: await fileToBase64(files[0]!) }],
        }
      } else {
        const uploaded: UploadFilePayload[] = []
        for (const f of files) {
          const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name
          uploaded.push({ path: rel, contentBase64: await fileToBase64(f) })
        }
        payload = {
          rootKey,
          ...(rootKey === 'project-dsh' ? { workspace: targetWorkspace } : {}),
          kind: 'folder',
          name: selectedName,
          files: uploaded,
        }
      }
      const res = await apiPost<{ name: string }>('/import', payload)
      onImported(res.name)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ui.Modal
      open
      onClose={onClose}
      title="Import skill"
      closeLabel="Close"
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>Cancel</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || files.length === 0}>
            {busy ? 'Importing…' : 'Import'}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-import-root">Destination</label>
        <select id="bsm-import-root" className="bsm-select" value={rootKey} onChange={e => setRootKey(e.target.value as 'dsh' | 'project-dsh')}>
          <option value="dsh">Global — ~/.bundsh/skills</option>
          {workspaces.length > 0 && <option value="project-dsh">Project — .dsh/skills</option>}
        </select>
      </div>
      {rootKey === 'project-dsh' && (
        <div className="bsm-field">
          <label className="bsm-label" htmlFor="bsm-import-workspace">Workspace</label>
          <select id="bsm-import-workspace" className="bsm-select" value={workspace || workspaces[0]?.path || ''} onChange={e => setWorkspace(e.target.value)}>
            {workspaces.map(w => <option key={w.path} value={w.path}>{w.label}</option>)}
          </select>
        </div>
      )}
      <div className="bsm-field">
        <ui.SegmentedControl
          id="bsm-import-mode"
          value={mode}
          label="Import format"
          options={[
            { value: 'file', label: 'SKILL.md' },
            { value: 'folder', label: 'Folder' },
            { value: 'zip', label: 'ZIP archive' },
          ]}
          onChange={next => { setMode(next); setFiles([]); setError(null) }}
        />
      </div>
      <div className="bsm-dropzone" onDragOver={e => e.preventDefault()} onDrop={onDrop}>
        <div>
          {files.length === 0
            ? (mode === 'zip' ? 'Drop a .zip archive here or choose one below'
              : mode === 'folder' ? 'Choose a skill folder containing SKILL.md'
                : 'Drop a SKILL.md file here or choose one below')
            : `${files.length} file(s) selected${files[0] ? ` — ${files[0].name}` : ''}`}
        </div>
        <input
          key={mode}
          type="file"
          aria-label={mode === 'zip' ? 'ZIP archive' : mode === 'folder' ? 'Skill folder' : 'SKILL.md file'}
          accept={mode === 'zip' ? '.zip,application/zip' : mode === 'file' ? '.md,text/markdown' : undefined}
          {...(mode === 'folder' ? { webkitdirectory: '', directory: '', multiple: true } as any : {})}
          onChange={onFileChange}
        />
      </div>
    </ui.Modal>
  )
}

export function PluginApprovalModal({
  ui,
  preview,
  upgrade,
  onClose,
  onDecide,
}: {
  ui: DshPrimitives
  preview: PluginPreview | null
  upgrade?: boolean
  onClose: () => void
  onDecide: (mode: 'all' | 'text-only') => void
}) {
  if (!preview) return null
  return (
    <ui.Modal
      open
      onClose={onClose}
      title={upgrade ? `Approve update for ${preview.id}` : `Approve programs in ${preview.id}`}
      closeLabel="Cancel"
      tone="warning"
      className="bsm-modal-wide"
      description={`Commit ${preview.commit.slice(0, 12)}. Hooks run with the session's shell permissions. MCP servers run without a sandbox and start with bundsh.`}
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose}>Cancel</ui.Button>
          {preview.skills.length > 0 && (
            <ui.Button variant="outline" onClick={() => onDecide('text-only')}>Skills & commands only</ui.Button>
          )}
          <ui.Button variant="primary" onClick={() => onDecide('all')}>Allow everything</ui.Button>
        </div>
      )}
    >
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <span className="bsm-label">Programs to approve</span>
        <pre className="bsm-pre">{preview.programs.join('\n')}</pre>
      </div>
      {preview.leftOut.length > 0 && (
        <div className="bsm-detail-meta" style={{ marginTop: 10 }}>
          Not loaded: {preview.leftOut.join('; ')}
        </div>
      )}
    </ui.Modal>
  )
}

/** The skills that a source has, with a checkbox each. */
function SkillPicker({ ui, available, selected, onChange }: {
  ui: DshPrimitives
  available: { name: string; description: string }[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
}) {
  const toggle = (name: string): void => {
    const next = new Set(selected)
    if (!next.delete(name)) next.add(name)
    onChange(next)
  }
  return (
    <div className="bsm-field" style={{ marginBottom: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="bsm-label">Select skills to install ({available.length} found)</span>
        <ui.Button
          variant="ghost"
          size="sm"
          onClick={() => onChange(selected.size === available.length ? new Set() : new Set(available.map(a => a.name)))}
        >
          {selected.size === available.length ? 'Clear all' : 'Select all'}
        </ui.Button>
      </div>
      <div className="bsm-group" style={{ maxHeight: 260, overflowY: 'auto' }}>
        {available.map(item => (
          <div key={item.name} className="bsm-row">
            <label className="bsm-check-label" style={{ alignItems: 'flex-start', width: '100%' }}>
              <input type="checkbox" checked={selected.has(item.name)} onChange={() => toggle(item.name)} />
              <div className="bsm-row-main">
                <span className="bsm-skill-name">{item.name}</span>
                <span className="bsm-skill-desc">{item.description}</span>
              </div>
            </label>
          </div>
        ))}
      </div>
    </div>
  )
}

/** The icon of each app that `npx skills` names differently from the sources of this page. */
const APP_ICONS: Record<string, string> = {
  'claude-code': 'claude', 'gemini-cli': 'gemini', 'github-copilot': 'copilot', 'kiro-cli': 'kiro', 'qwen-code': 'qwen', 'hermes-agent': 'hermes',
}

/** Add skills with `npx skills`: a source, then its skills and the apps that get a link. */
export function AddNpxSkillsModal({ ui, workspace, onClose, onDone }: {
  ui: DshPrimitives
  /** Install into this project. Without it, for all projects. */
  workspace?: WorkspaceInfo
  onClose: () => void
  onDone: (message: string, ok: boolean) => void
}) {
  const [source, setSource] = useState('')
  const [found, setFound] = useState<NpxPreview | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [apps, setApps] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const place = workspace ? { scope: 'project', workspace: workspace.path } : { scope: 'global' }
  const folder = workspace ? '.agents/skills' : '~/.agents/skills'

  const submit = async (): Promise<void> => {
    const from = source.trim()
    if (!from) {
      setError('Enter owner/repo, a Git URL, or a local folder path.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (!found) {
        const next = await apiPost<NpxPreview>('/npx/preview', { ...place, source: from })
        if (next.available.length === 0) {
          setError(`${from} has no skill that bundsh can read.${next.unusable.length > 0 ? ` Their names cannot be used: ${next.unusable.join(', ')}.` : ''}`)
          return
        }
        setFound(next)
        setSelected(new Set(next.available.length === 1 ? [next.available[0]!.name] : []))
        return
      }
      const { installed, failed } = await apiPost<NpxAddResult>('/npx/add', { ...place, source: from, skills: [...selected], apps: [...apps] })
      const problems = failed.map(({ name, error: reason }) => `${name}: ${reason}`).join(' ')
      if (installed.length === 0) {
        setError(problems || 'Nothing was installed.')
        return
      }
      onDone(`Installed ${installed.join(', ')} from ${from}.${problems ? ` Not everything worked. ${problems}` : ''}`, failed.length === 0)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  const linked = found?.apps.filter(app => !app.shared) ?? []
  const sharing = found?.apps.filter(app => app.shared) ?? []
  return (
    <ui.Modal
      open
      onClose={onClose}
      title={workspace ? `Add skills to ${workspace.label}` : 'Add skills for all projects'}
      closeLabel="Cancel"
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>Cancel</ui.Button>
          {found && <ui.Button variant="outline" onClick={() => { setFound(null); setError(null) }} disabled={busy}>Back</ui.Button>}
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || (found !== null && selected.size === 0)}>
            {busy ? (found ? 'Installing…' : 'Loading…') : found ? `Install (${selected.size})` : 'Fetch skills'}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-npx-source">Source (owner/repo, Git URL, or local folder)</label>
        <input
          id="bsm-npx-source"
          className="bsm-input"
          placeholder="owner/repo or ~/path/to/skills"
          value={source}
          disabled={busy || found !== null}
          onChange={e => setSource(e.target.value)}
        />
        <span className="bsm-settings-desc">
          The same as npx skills add. A skill is instructions that your agents follow, so add only from authors that you trust.
        </span>
      </div>
      {found && (
        <>
          <SkillPicker ui={ui} available={found.available} selected={selected} onChange={setSelected} />
          {found.unusable.length > 0 && <div className="bsm-settings-desc">Left out, as bundsh cannot read their names: {found.unusable.join(', ')}</div>}
          <div className="bsm-field" style={{ margin: '12px 0 0' }}>
            <span className="bsm-label">Apps</span>
            <span className="bsm-settings-desc">
              Skills go into {folder}, which bundsh reads{sharing.length > 0 ? `, and so do ${sharing.map(app => app.name).join(', ')}` : ''}.
              {linked.length > 0 ? ' These need a link. Choose those that should have the skills too:' : ''}
            </span>
            <div className="bsm-checkbox-row" style={{ margin: 0 }}>
              {linked.map(app => (
                <label key={app.id} className="bsm-check-label">
                  <input
                    type="checkbox"
                    checked={apps.has(app.id)}
                    disabled={busy}
                    onChange={() => {
                      const next = new Set(apps)
                      if (!next.delete(app.id)) next.add(app.id)
                      setApps(next)
                    }}
                  />
                  <SourceIcon source={APP_ICONS[app.id] ?? app.id} label={app.name} />
                  {app.name}
                </label>
              ))}
            </div>
          </div>
        </>
      )}
    </ui.Modal>
  )
}

export function AddRepoSkillsModal({
  ui,
  onClose,
  onDone,
}: {
  ui: DshPrimitives
  onClose: () => void
  onDone: (message: string) => void
}) {
  const [source, setSource] = useState('')
  const [available, setAvailable] = useState<{ name: string; description: string }[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (): Promise<void> => {
    if (!source.trim()) {
      setError('Enter owner/repo, a Git URL, or a local folder path.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const names = available ? [...selected] : undefined
      const res = await apiPost<{
        commit: string
        available: { name: string; description: string }[]
        installed: { name: string; status: string; error?: string }[]
        problems: string[]
        needsSelection: boolean
      }>('/marketplace/skill-add', { source: source.trim(), ...(names ? { names } : {}) })
      if (res.needsSelection) {
        setAvailable(res.available)
        setSelected(new Set(res.available.map(a => a.name)))
        return
      }
      const ok = res.installed.filter(i => i.status === 'installed').length
      const failed = res.installed.filter(i => i.status !== 'installed')
      if (failed.length > 0 && ok === 0) {
        setError(failed.map(f => `${f.name}: ${f.error ?? f.status}`).join('; '))
        return
      }
      const suffix = failed.length > 0 ? ` Failed: ${failed.map(f => `${f.name} (${f.error ?? f.status})`).join('; ')}.` : ''
      onDone(`Installed ${ok} skill(s) from ${source.trim()} (${res.commit.slice(0, 12)}).${suffix}`)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ui.Modal
      open
      onClose={onClose}
      title="Add skills from Git or folder"
      closeLabel="Cancel"
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>Cancel</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || (available !== null && selected.size === 0)}>
            {busy ? 'Loading…' : available ? `Install (${selected.size})` : 'Fetch skills'}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-repo-source">Source (owner/repo, Git URL, or local folder)</label>
        <input
          id="bsm-repo-source"
          className="bsm-input"
          placeholder="owner/repo or /path/to/skills"
          value={source}
          disabled={available !== null}
          onChange={e => setSource(e.target.value)}
        />
      </div>
      {available && (
        <SkillPicker ui={ui} available={available} selected={selected} onChange={setSelected} />
      )}
    </ui.Modal>
  )
}
