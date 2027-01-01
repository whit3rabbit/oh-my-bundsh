/** The SSH keys of this computer, agent keys, host aliases, and read-only view of existing SSH config hosts. */
import { useState } from 'react'
import { Button, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  hostOf, HOSTS_ROUTE, isHostKeyRef, isKeyName, isSshAlias, isSshUser, isValidPort, KEY_ROUTE, sshBlock, STATE_ROUTE, TEST_ROUTE,
  type HostKey, type SshKey, type State,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import css from './GitPage.module.css'

type Note = { readonly text: string; readonly bad?: boolean } | null

function cleanHostEntry(entry: HostKey): HostKey {
  const hasAlias = entry.hostName !== undefined && entry.hostName.trim() !== ''
  const rawHost = entry.host.trim()
  const host = hasAlias ? rawHost : (hostOf(rawHost) ?? '')
  const hostName = hasAlias ? (hostOf(entry.hostName!) ?? '') : undefined
  const user = entry.user?.trim() || undefined
  const port = entry.port !== undefined && !Number.isNaN(entry.port) ? entry.port : undefined
  return {
    host,
    key: entry.key,
    ...(hostName !== undefined ? { hostName } : {}),
    ...(user !== undefined ? { user } : {}),
    ...(port !== undefined ? { port } : {}),
  }
}

function hostErrorOf(entry: HostKey): string | undefined {
  const hasAlias = entry.hostName !== undefined && entry.hostName.trim() !== ''
  if (hasAlias) {
    if (!isSshAlias(entry.host.trim())) return `"${entry.host}" is not a valid SSH alias.`
    if (!hostOf(entry.hostName!)) return `"${entry.hostName}" is not a valid HostName.`
  } else if (entry.host.trim() !== '' && !hostOf(entry.host)) {
    return `"${entry.host}" is not a valid host name.`
  }
  if (entry.user !== undefined && entry.user.trim() !== '' && !isSshUser(entry.user.trim())) {
    return `"${entry.user}" is not a valid SSH user.`
  }
  if (!isValidPort(entry.port)) return 'Port must be 1 to 65535.'
  if (entry.key !== '' && !isHostKeyRef(entry.key)) return 'Choose a valid key file.'
  return undefined
}

const selectableFileKeys = (keys: readonly SshKey[]): readonly SshKey[] => keys.filter(entry => entry.source !== 'agent')

export function SshSection({ state, onChange }: { state: State; onChange: (more: Partial<State>) => void }) {
  const { keys, sshFile, sshRevision, sshError, sshAgent, externalHosts = [] } = state
  const [name, setName] = useState('')
  const [comment, setComment] = useState('')
  const [draft, setDraft] = useState<readonly HostKey[] | null>(null)
  const [expanded, setExpanded] = useState<ReadonlySet<number>>(new Set())
  const [note, setNote] = useState<Note>(null)
  const [busy, setBusy] = useState(false)

  const fileKeys = selectableFileKeys(keys)
  const hosts = draft ?? state.hosts
  const clean = hosts.map(cleanHostEntry)
  const hostErrors = hosts.map(hostErrorOf)
  const duplicateHosts = new Set<string>()
  const seenHosts = new Set<string>()
  for (const { host } of clean) {
    if (!host) continue
    const lower = host.toLowerCase()
    if (seenHosts.has(lower)) duplicateHosts.add(lower)
    seenHosts.add(lower)
  }
  const valid = clean.every(({ host, key }, index) => host !== '' && key !== '' && hostErrors[index] === undefined) && duplicateHosts.size === 0
  const changed = draft !== null && JSON.stringify(clean) !== JSON.stringify(state.hosts)

  const defaultComment = (comment.trim() || state.effective['user.email'] || 'bundsh')
  const keyNameInvalid = name !== '' && !isKeyName(name)
  const keyNameTaken = name !== '' && keys.some(key => key.name === name)
  const commentInvalid = !/^[^\p{Cc}-][^\p{Cc}]{0,99}$/u.test(defaultComment)

  const run = async (task: () => Promise<Note>): Promise<void> => {
    setBusy(true)
    setNote(null)
    try { setNote(await task()) } catch (cause) { setNote({ text: messageOf(cause), bad: true }) } finally { setBusy(false) }
  }
  const create = (): Promise<void> => run(async () => {
    onChange(await ask<Partial<State>>(KEY_ROUTE, { name, comment: defaultComment }))
    setName('')
    setComment('')
    return { text: `${name} is ready. Copy its public key into your account on GitHub, GitLab or Gitea.` }
  })
  const save = (): Promise<void> => run(async () => {
    try {
      onChange(await ask<Partial<State>>(HOSTS_ROUTE, { hosts: clean, revision: sshRevision }))
    } catch (cause) {
      // The draft stays, but over the file as it is now. Otherwise no later try could succeed.
      const fresh = await ask<State>(STATE_ROUTE).catch(() => null)
      if (fresh !== null) onChange({
        keys: fresh.keys, hosts: fresh.hosts,
        ...(fresh.externalHosts !== undefined ? { externalHosts: fresh.externalHosts } : {}),
        sshFile: fresh.sshFile, sshRevision: fresh.sshRevision, sshError: fresh.sshError,
      })
      throw cause
    }
    setDraft(null)
    setExpanded(new Set())
    return { text: 'Saved.' }
  })
  const test = (host: string, options?: { user?: string; port?: number }): Promise<void> => run(async () => {
    const { ok, message } = await ask<{ ok: boolean; message: string }>(TEST_ROUTE, { host, ...options })
    return { text: ok ? `Signed in to ${host}. It said: ${message || 'nothing'}` : `Not signed in to ${host}. ${message}`, bad: !ok }
  })
  const edit = (index: number, more: { [K in keyof HostKey]?: HostKey[K] | undefined }): void => {
    setDraft(hosts.map((entry, at) => {
      if (at !== index) return entry
      const merged: Record<string, unknown> = { ...entry, ...more }
      for (const [key, value] of Object.entries(more)) {
        if (value === undefined) delete merged[key]
      }
      return merged as unknown as HostKey
    }))
  }
  const toggleExpand = (index: number): void => {
    const next = new Set(expanded)
    if (next.has(index)) next.delete(index)
    else next.add(index)
    setExpanded(next)
  }

  if (!state.ssh) return null
  return (
    <section className={css.part}>
      <div className={css.row}>
        <h3 className={css.subtitle}>SSH keys</h3>
        {sshAgent && <span className={`${css.badge} ${css.badgeOk}`}>ssh-agent running</span>}
      </div>
      {keys.length === 0 && <p className={css.hint}>There is no key in ~/.ssh yet.</p>}
      {keys.map(key => (
        <div key={`${key.source ?? 'file'}:${key.fingerprint}:${key.name}`} className={css.row}>
          <div className={css.grow}>
            <div className={css.badges}>
              <span>{key.name}</span>
              {key.source === 'pub-only' && <span className={css.badge}>Public key only</span>}
              {key.source === 'agent' && <span className={css.badge}>ssh-agent only</span>}
              {key.inAgent && key.source !== 'agent' && <span className={`${css.badge} ${css.badgeOk}`}>In ssh-agent</span>}
            </div>
            <div className={css.hint}>{`${key.type}, ${key.fingerprint}${key.comment === '' ? '' : `, ${key.comment}`}`}</div>
          </div>
          <Button variant="outline" size="sm" aria-label={`Copy the public key of ${key.name}`} onClick={() => { void writeClipboard(key.publicKey).then((copied) => { setNote(copied ? { text: `Copied the public key of ${key.name}.` } : { text: 'Not copied: the browser refused.', bad: true }) }) }}>Copy public key</Button>
        </div>
      ))}
      <div className={css.actions}>
        <input className={css.input} aria-label="Name of a new key" aria-invalid={keyNameInvalid || keyNameTaken || undefined} aria-describedby={keyNameInvalid || keyNameTaken ? 'bundsh-git-key-error' : undefined} placeholder="id_ed25519_github" value={name} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setName(event.currentTarget.value.trim()) }} />
        <input className={css.input} aria-label="Comment for the new key" aria-invalid={commentInvalid || undefined} aria-describedby={commentInvalid ? 'bundsh-git-comment-error' : undefined} placeholder={state.effective['user.email'] ?? 'bundsh'} value={comment} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setComment(event.currentTarget.value) }} />
        <Button variant="outline" size="sm" disabled={busy || !isKeyName(name) || keyNameTaken || commentInvalid} onClick={() => { void create() }}>Create key</Button>
      </div>
      {keyNameInvalid && <p id="bundsh-git-key-error" className={css.error}>Use letters, digits, &quot;.&quot;, &quot;_&quot; and &quot;-&quot;. Avoid names like config, known_hosts, or *.pub.</p>}
      {keyNameTaken && <p id="bundsh-git-key-error" className={css.error}>{`A key named "${name}" already exists.`}</p>}
      {commentInvalid && <p id="bundsh-git-comment-error" className={css.error}>Key comment must be one line (max 100 chars) and cannot start with &quot;-&quot;. Enter a custom comment above.</p>}
      <p className={css.hint}>
        A key made here has no passphrase, so whoever can read your files can use it, the agent included. For one with a passphrase, run <code>ssh-keygen -t ed25519</code> in a terminal, and <code>ssh-add</code> before you use it here.
      </p>

      <h4 className={css.label}>Which host gets which key</h4>
      {sshError !== null && <p className={css.error}>{sshError}</p>}
      {sshError === null && hosts.length === 0 && <p className={css.hint}>SSH tries your usual keys. Add a host or alias (such as github-work) to choose a key for it.</p>}
      {hosts.map((entry, index) => {
        const { host, key, hostName, port, user } = entry
        const isOpen = expanded.has(index) || hostName !== undefined || port !== undefined || user !== undefined
        const rowError = hostErrors[index] ?? (duplicateHosts.has((clean[index]?.host ?? '').toLowerCase()) ? `Duplicate host "${clean[index]?.host}".` : undefined)
        const canTest = !changed && clean[index]?.host !== '' && rowError === undefined
        return (
          <div key={index} className={css.card}>
            <div className={css.row}>
              <input className={css.input} aria-label="SSH host" aria-invalid={rowError !== undefined || undefined} aria-describedby={rowError === undefined ? undefined : `bundsh-git-host-${index}-error`} placeholder="github.com" value={host} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { host: event.currentTarget.value }) }} />
              <select className={css.input} aria-label={`Key for ${host || 'the new host'}`} value={key} disabled={busy} onChange={(event) => { edit(index, { key: event.currentTarget.value }) }}>
                <option value="" disabled>Choose a key</option>
                {[...new Set([...fileKeys.map(item => item.name), ...key === '' ? [] : [key]])].map(item => <option key={item} value={item}>{item}</option>)}
              </select>
              <Button variant="ghost" size="sm" disabled={busy} aria-expanded={isOpen} onClick={() => { toggleExpand(index) }}>Options</Button>
              <Button variant="ghost" size="sm" disabled={busy || !canTest} aria-label={`Test ${host}`} onClick={() => {
                const opts = { ...(clean[index]!.user !== undefined ? { user: clean[index]!.user } : {}), ...(clean[index]!.port !== undefined ? { port: clean[index]!.port } : {}) }
                void test(clean[index]!.host, opts)
              }}>Test</Button>
              <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${host || 'the new host'}`} onClick={() => { setDraft(hosts.filter((_, at) => at !== index)) }}>Remove</Button>
            </div>
            {isOpen && (
              <div className={css.row}>
                <input className={css.input} aria-label="HostName (optional alias target)" placeholder="HostName (e.g. github.com)" value={hostName ?? ''} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { hostName: event.currentTarget.value || undefined }) }} />
                <input className={css.input} aria-label="SSH user (optional)" placeholder="User (default: git)" value={user ?? ''} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { user: event.currentTarget.value || undefined }) }} />
                <input className={`${css.input} ${css.inputSmall}`} aria-label="SSH port (optional)" placeholder="Port" inputMode="numeric" value={port === undefined ? '' : String(port)} disabled={busy} onChange={(event) => { const raw = event.currentTarget.value.trim(); edit(index, { port: raw === '' ? undefined : (/^\d+$/u.test(raw) ? Number(raw) : NaN) }) }} />
              </div>
            )}
            {rowError && <p id={`bundsh-git-host-${index}-error`} className={css.error}>{rowError}</p>}
          </div>
        )
      })}
      {changed && valid && (
        <div className={css.changes}>
          {clean.length === 0 ? <p>Save removes what bundsh wrote to <code>{sshFile}</code>.</p> : <><p>Save puts this at the top of <code>{sshFile}</code>, and keeps the rest:</p><pre>{sshBlock(clean)}</pre></>}
        </div>
      )}
      {sshError === null && <div className={css.actions}>
        <Button variant="outline" size="sm" disabled={busy || fileKeys.length === 0} onClick={() => { setDraft([...hosts, { host: '', key: fileKeys[0]?.name ?? '' }]) }}>Add host</Button>
        {draft !== null && <Button variant="primary" size="sm" disabled={busy || !changed || !valid} onClick={() => { void save() }}>Save hosts</Button>}
        {draft !== null && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft(null); setExpanded(new Set()) }}>Undo changes</Button>}
      </div>}

      {externalHosts.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>Other hosts in ~/.ssh/config (read-only)</span>
          <ul className={css.list}>
            {externalHosts.map(entry => (
              <li key={entry.host} className={css.row}>
                <div className={css.hostMeta}>
                  <div className={css.badges}>
                    <code>{entry.host}</code>
                    {entry.shadowed && <span className={`${css.badge} ${css.badgeWarn}`}>Shadowed by bundsh entry</span>}
                  </div>
                  <div className={css.hint}>
                    {[entry.hostName && `HostName ${entry.hostName}`, entry.user && `User ${entry.user}`, entry.port && `Port ${entry.port}`, entry.identityFile && `IdentityFile ${entry.identityFile}`].filter(Boolean).join(' · ') || 'No options listed'}
                  </div>
                </div>
                <Button variant="ghost" size="sm" disabled={busy} aria-label={`Test ${entry.host}`} onClick={() => { void test(entry.host) }}>Test</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div role="status" style={{ display: 'contents' }}>{note !== null && <p className={note.bad ? css.error : css.hint}>{note.text}</p>}</div>
    </section>
  )
}
