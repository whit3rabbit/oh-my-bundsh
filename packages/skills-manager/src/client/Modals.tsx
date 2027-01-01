/** Modals for skill details, creation, import, plugin approval, and Git skill selection. */
import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react'
import type { NpxAddResult, NpxPreview, PluginPreview, SkillDetail, SkillItem, UploadFilePayload, WorkspaceInfo } from '../types.ts'
import { apiPost, fileToBase64 } from './api.ts'
import type { DshPrimitives } from './dsh-types.ts'
import { trOf, type Key, type Translate } from './locales.ts'
import { SourceIcon } from './SourceIcon.tsx'
import { sourceName } from './text.ts'

const KEBAB_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

/** The host refuses the rest: a single file has no folder to move, and the marketplace removes what it installed. */
export const canTrash = (item: SkillItem): boolean => item.writable && item.kind === 'bundle' && !item.provenance

/** The status word of a skill, in the page's language. */
function statusCopy(status: string, tr: Translate): string {
  const keys: Readonly<Record<string, Key>> = { enabled: 'statusEnabled', disabled: 'statusDisabled', invalid: 'statusInvalid', shadowed: 'statusShadowed' }
  const key = keys[status]
  return key !== undefined ? tr(key) : status
}

export function SkillDetailModal({
  ui,
  t,
  detail,
  onClose,
  onTrash,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  detail: SkillDetail | null
  onClose: () => void
  onTrash: (detail: SkillDetail) => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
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
      closeLabel={tr('close')}
      description={detail.description}
      className="bsm-modal-wide"
      footer={(
        <div className="bsm-modal-footer">
          {canTrash(detail) && (
            <ui.Button variant="outline" className="bsm-btn-danger" onClick={() => onTrash(detail)}>{tr('moveToTrash')}</ui.Button>
          )}
          <ui.Button variant="outline" onClick={copyBody}>{copied ? tr('copied') : tr('copyBody')}</ui.Button>
          <ui.Button variant="primary" onClick={onClose}>{tr('close')}</ui.Button>
        </div>
      )}
    >
      <div className="bsm-detail-grid">
        <ui.Tag tone="neutral">{sourceName(tr, detail.rootLabel)}</ui.Tag>
        <ui.Tag tone={detail.status === 'enabled' ? 'success' : detail.status === 'invalid' ? 'danger' : 'warning'}>
          {statusCopy(detail.status, tr)}
        </ui.Tag>
        {!detail.invocation.modelInvocable && <ui.Tag tone="info">{tr('manualOnly')}</ui.Tag>}
        {!detail.invocation.userInvocable && <ui.Tag tone="info">{tr('modelOnly')}</ui.Tag>}
        <span className="bsm-tok">{tr('promptTok', { count: detail.descriptionTokens })}</span>
        <span className="bsm-tok">{tr('bodyTok', { count: detail.bodyTokens })}</span>
        {detail.provenance && (
          <ui.Tag tone="outline">{detail.provenance.source}</ui.Tag>
        )}
      </div>
      <div className="bsm-detail-meta">{detail.path}</div>
      {detail.error && <div className="bsm-banner bsm-banner-err" style={{ marginBottom: 10 }}>{detail.error}</div>}
      {detail.files.length > 1 && (
        <div className="bsm-field">
          <span className="bsm-label">{tr('filesCount', { count: detail.files.length })}</span>
          <div className="bsm-detail-meta" style={{ marginBottom: 0 }}>{detail.files.join(', ')}</div>
        </div>
      )}
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <span className="bsm-label">{tr('instructions')}</span>
        <pre className="bsm-pre">{detail.body || tr('emptyBody')}</pre>
      </div>
    </ui.Modal>
  )
}

export function CreateSkillModal({
  ui,
  t,
  workspaces,
  defaultRootKey,
  defaultWorkspace,
  onClose,
  onCreated,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  workspaces: WorkspaceInfo[]
  defaultRootKey: 'dsh' | 'project-dsh'
  defaultWorkspace?: string
  onClose: () => void
  onCreated: (name: string) => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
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
      setError(tr('errKebab'))
      return
    }
    if (!description.trim()) {
      setError(tr('errDescription'))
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
      title={tr('createSkill')}
      closeLabel={tr('close')}
      className="bsm-modal-wide"
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>{tr('cancel')}</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy}>
            {busy ? tr('creating') : tr('createSkill')}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-root">{tr('destination')}</label>
        <select
          id="bsm-create-root"
          className="bsm-select"
          value={rootKey}
          onChange={e => setRootKey(e.target.value as 'dsh' | 'project-dsh')}
        >
          <option value="dsh">{tr('destGlobal')}</option>
          {workspaces.length > 0 && <option value="project-dsh">{tr('destProject')}</option>}
        </select>
      </div>
      {rootKey === 'project-dsh' && (
        <div className="bsm-field">
          <label className="bsm-label" htmlFor="bsm-create-workspace">{tr('workspace')}</label>
          <select id="bsm-create-workspace" className="bsm-select" value={workspace || workspaces[0]?.path || ''} onChange={e => setWorkspace(e.target.value)}>
            {workspaces.map(w => <option key={w.path} value={w.path}>{w.label} ({w.path})</option>)}
          </select>
        </div>
      )}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-name">{tr('nameKebab')}</label>
        <input
          id="bsm-create-name"
          className="bsm-input"
          aria-invalid={!validName || undefined}
          aria-describedby={validName ? undefined : 'bsm-create-name-error'}
          placeholder="my-new-skill"
          value={name}
          onChange={e => setName(e.target.value)}
        />
        {!validName && <span id="bsm-create-name-error" className="bsm-skill-err">{tr('kebabHint')}</span>}
      </div>
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-create-description">{tr('description')}</label>
        <input
          id="bsm-create-description"
          className="bsm-input"
          placeholder={tr('descPlaceholder')}
          value={description}
          onChange={e => setDescription(e.target.value)}
        />
      </div>
      <div className="bsm-checkbox-row">
        <label className="bsm-check-label">
          <input type="checkbox" checked={modelInvocable} onChange={e => setModelInvocable(e.target.checked)} />
          {tr('modelInvocable')}
        </label>
        <label className="bsm-check-label">
          <input type="checkbox" checked={userInvocable} onChange={e => setUserInvocable(e.target.checked)} />
          {tr('userInvocable')}
        </label>
      </div>
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <label className="bsm-label" htmlFor="bsm-create-body">{tr('instructionsMd')}</label>
        <textarea
          id="bsm-create-body"
          className="bsm-textarea"
          placeholder={tr('bodyPlaceholder')}
          value={body}
          onChange={e => setBody(e.target.value)}
        />
      </div>
    </ui.Modal>
  )
}

export function ImportSkillModal({
  ui,
  t,
  workspaces,
  defaultRootKey,
  defaultWorkspace,
  onClose,
  onImported,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  workspaces: WorkspaceInfo[]
  defaultRootKey: 'dsh' | 'project-dsh'
  defaultWorkspace?: string
  onClose: () => void
  onImported: (name: string) => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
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
      setError(tr('errSelectFile'))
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
      title={tr('importTitle')}
      closeLabel={tr('close')}
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>{tr('cancel')}</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || files.length === 0}>
            {busy ? tr('importing') : tr('importButton')}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-import-root">{tr('destination')}</label>
        <select id="bsm-import-root" className="bsm-select" value={rootKey} onChange={e => setRootKey(e.target.value as 'dsh' | 'project-dsh')}>
          <option value="dsh">{tr('destGlobal')}</option>
          {workspaces.length > 0 && <option value="project-dsh">{tr('destProject')}</option>}
        </select>
      </div>
      {rootKey === 'project-dsh' && (
        <div className="bsm-field">
          <label className="bsm-label" htmlFor="bsm-import-workspace">{tr('workspace')}</label>
          <select id="bsm-import-workspace" className="bsm-select" value={workspace || workspaces[0]?.path || ''} onChange={e => setWorkspace(e.target.value)}>
            {workspaces.map(w => <option key={w.path} value={w.path}>{w.label}</option>)}
          </select>
        </div>
      )}
      <div className="bsm-field">
        <ui.SegmentedControl
          id="bsm-import-mode"
          value={mode}
          label={tr('importFormat')}
          options={[
            { value: 'file', label: 'SKILL.md' },
            { value: 'folder', label: tr('fmtFolder') },
            { value: 'zip', label: tr('fmtZip') },
          ]}
          onChange={next => { setMode(next); setFiles([]); setError(null) }}
        />
      </div>
      <div className="bsm-dropzone" role="tabpanel" id={`bsm-import-mode-${mode}-panel`} aria-labelledby={`bsm-import-mode-${mode}`} onDragOver={e => e.preventDefault()} onDrop={onDrop}>
        <div>
          {files.length === 0
            ? (mode === 'zip' ? tr('dropZip')
              : mode === 'folder' ? tr('dropFolder')
                : tr('dropFile'))
            : tr('filesSelected', { count: files.length, first: files[0] ? ` (${files[0].name})` : '' })}
        </div>
        <input
          key={mode}
          type="file"
          aria-label={mode === 'zip' ? tr('fmtZip') : mode === 'folder' ? tr('fmtFolder') : 'SKILL.md'}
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
  t,
  preview,
  upgrade,
  onClose,
  onDecide,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  preview: PluginPreview | null
  upgrade?: boolean
  onClose: () => void
  onDecide: (mode: 'all' | 'vm' | 'text-only') => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  if (!preview) return null
  return (
    <ui.Modal
      open
      onClose={onClose}
      title={upgrade ? tr('approveUpdate', { id: preview.id }) : tr('approvePrograms', { id: preview.id })}
      closeLabel={tr('cancel')}
      tone="warning"
      className="bsm-modal-wide"
      description={tr('approvalDesc', { hash: preview.commit.slice(0, 12) })}
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose}>{tr('cancel')}</ui.Button>
          {preview.skills.length > 0 && (
            <ui.Button variant="outline" onClick={() => onDecide('text-only')}>{tr('skillsOnly')}</ui.Button>
          )}
          {preview.vmOffered && <ui.Button variant="outline" onClick={() => onDecide('vm')}>{tr('vmServers')}</ui.Button>}
          <ui.Button variant="primary" onClick={() => onDecide('all')}>{tr('allowEverything')}</ui.Button>
        </div>
      )}
    >
      <div className="bsm-field" style={{ marginBottom: 0 }}>
        <span className="bsm-label">{tr('programsToApprove')}</span>
        <pre className="bsm-pre">{preview.programs.join('\n')}</pre>
      </div>
      {preview.vmOffered && <p className="bsm-settings-desc" style={{ margin: '10px 0 0' }}>{tr('vmAbout')}</p>}
      {preview.leftOut.length > 0 && (
        <div className="bsm-detail-meta" style={{ marginTop: 10 }}>
          {tr('notLoaded', { list: preview.leftOut.join('; ') })}
        </div>
      )}
    </ui.Modal>
  )
}

/** The skills that a source has, with a checkbox each. */
function SkillPicker({ ui, t, available, selected, onChange }: {
  ui: DshPrimitives
  t?: Translate
  available: { name: string; description: string }[]
  selected: Set<string>
  onChange: (next: Set<string>) => void
}) {
  const tr = trOf(t)
  const toggle = (name: string): void => {
    const next = new Set(selected)
    if (!next.delete(name)) next.add(name)
    onChange(next)
  }
  return (
    <div className="bsm-field" style={{ marginBottom: 0 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <span className="bsm-label">{tr('selectSkills', { count: available.length })}</span>
        <ui.Button
          variant="ghost"
          size="sm"
          onClick={() => onChange(selected.size === available.length ? new Set() : new Set(available.map(a => a.name)))}
        >
          {selected.size === available.length ? tr('clearAll') : tr('selectAll')}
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
export function AddNpxSkillsModal({ ui, t, workspace, onClose, onDone }: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  /** Install into this project. Without it, for all projects. */
  workspace?: WorkspaceInfo
  onClose: () => void
  onDone: (message: string, ok: boolean) => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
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
      setError(tr('errSource'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      if (!found) {
        const next = await apiPost<NpxPreview>('/npx/preview', { ...place, source: from })
        if (next.available.length === 0) {
          setError(tr('errNoSkills', { source: from }) + (next.unusable.length > 0 ? tr('unusableNames', { list: next.unusable.join(', ') }) : ''))
          return
        }
        setFound(next)
        setSelected(new Set(next.available.length === 1 ? [next.available[0]!.name] : []))
        return
      }
      const { installed, failed } = await apiPost<NpxAddResult>('/npx/add', { ...place, source: from, skills: [...selected], apps: [...apps] })
      const problems = failed.map(({ name, error: reason }) => `${name}: ${reason}`).join(' ')
      if (installed.length === 0) {
        setError(problems || tr('nothingInstalled'))
        return
      }
      onDone(tr('installedFrom', { list: installed.join(', '), source: from, left: problems.length > 0 ? ` ${tr('notAllWorked')} ${problems}` : '' }), failed.length === 0)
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
      title={workspace ? tr('addSkillsTo', { name: workspace.label }) : tr('addSkillsAll')}
      closeLabel={tr('cancel')}
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>{tr('cancel')}</ui.Button>
          {found && <ui.Button variant="outline" onClick={() => { setFound(null); setError(null) }} disabled={busy}>{tr('back')}</ui.Button>}
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || (found !== null && selected.size === 0)}>
            {busy ? (found ? tr('installing') : tr('loading')) : found ? tr('installCount', { count: selected.size }) : tr('fetchSkills')}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-npx-source">{tr('sourceLabel')}</label>
        <input
          id="bsm-npx-source"
          className="bsm-input"
          placeholder={tr('npxSourcePlaceholder')}
          value={source}
          disabled={busy || found !== null}
          onChange={e => setSource(e.target.value)}
        />
        <span className="bsm-settings-desc">
          {tr('npxTrustNote')}
        </span>
      </div>
      {found && (
        <>
          <SkillPicker ui={ui} t={t} available={found.available} selected={selected} onChange={setSelected} />
          {found.unusable.length > 0 && <div className="bsm-settings-desc">{tr('leftOutNames', { list: found.unusable.join(', ') })}</div>}
          <div className="bsm-field" style={{ margin: '12px 0 0' }}>
            <span className="bsm-label">{tr('apps')}</span>
            <span className="bsm-settings-desc">
              {tr('skillsInto', { folder, sharing: sharing.length > 0 ? tr('sharingToo', { list: sharing.map(app => app.name).join(', ') }) : '' })}
              {linked.length > 0 ? ` ${tr('needLinks')}` : ''}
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
  t,
  onClose,
  onDone,
}: {
  ui: DshPrimitives
  /** The framework's `t` seat, handed down from the panel. */
  t?: Translate
  onClose: () => void
  onDone: (message: string) => void
}) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = useMemo(() => trOf(t), [t])
  const [source, setSource] = useState('')
  const [available, setAvailable] = useState<{ name: string; description: string }[] | null>(null)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const submit = async (): Promise<void> => {
    if (!source.trim()) {
      setError(tr('errSource'))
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
      const suffix = failed.length > 0 ? ` ${tr('failedList', { list: failed.map(f => `${f.name} (${f.error ?? f.status})`).join('; ') })}.` : ''
      onDone(tr('repoInstalled', { ok, source: source.trim(), commit: res.commit.slice(0, 12), left: suffix }))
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
      title={tr('addRepoTitle')}
      closeLabel={tr('cancel')}
      footer={(
        <div className="bsm-modal-footer">
          <ui.Button variant="outline" onClick={onClose} disabled={busy}>{tr('cancel')}</ui.Button>
          <ui.Button variant="primary" onClick={() => void submit()} disabled={busy || (available !== null && selected.size === 0)}>
            {busy ? tr('loading') : available ? tr('installCount', { count: selected.size }) : tr('fetchSkills')}
          </ui.Button>
        </div>
      )}
    >
      {error && <div className="bsm-banner bsm-banner-err" role="alert" style={{ marginBottom: 12 }}>{error}</div>}
      <div className="bsm-field">
        <label className="bsm-label" htmlFor="bsm-repo-source">{tr('sourceLabel')}</label>
        <input
          id="bsm-repo-source"
          className="bsm-input"
          placeholder={tr('repoSourcePlaceholder')}
          value={source}
          disabled={available !== null}
          onChange={e => setSource(e.target.value)}
        />
      </div>
      {available && (
        <SkillPicker ui={ui} t={t} available={available} selected={selected} onChange={setSelected} />
      )}
    </ui.Modal>
  )
}
