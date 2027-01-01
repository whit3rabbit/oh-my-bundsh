/** The SSH keys of this computer, agent keys, host aliases, and read-only view of existing SSH config hosts. */
import { useMemo, useState } from 'react'
import { Button, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  hostOf, HOSTS_ROUTE, isHostKeyRef, isKeyName, isSshAlias, isSshUser, isValidPort, KEY_ROUTE, sshBlock, STATE_ROUTE, TEST_ROUTE,
  type HostKey, type SshKey, type State,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import { hostText } from './host-text.ts'
import { en, type Key as LocaleKey, type Translate } from './locales.ts'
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

function hostErrorOf(entry: HostKey, tr: Translate): string | undefined {
  const hasAlias = entry.hostName !== undefined && entry.hostName.trim() !== ''
  if (hasAlias) {
    if (!isSshAlias(entry.host.trim())) return tr('badAlias', { host: entry.host })
    if (!hostOf(entry.hostName!)) return tr('badHostName', { host: entry.hostName })
  } else if (entry.host.trim() !== '' && !hostOf(entry.host)) {
    return tr('badHost', { host: entry.host })
  }
  if (entry.user !== undefined && entry.user.trim() !== '' && !isSshUser(entry.user.trim())) {
    return tr('badUser', { user: entry.user })
  }
  if (!isValidPort(entry.port)) return tr('badPort')
  if (entry.key !== '' && !isHostKeyRef(entry.key)) return tr('badKeyFile')
  return undefined
}

const selectableFileKeys = (keys: readonly SshKey[]): readonly SshKey[] => keys.filter(entry => entry.source !== 'agent')

export function SshSection({ state, onChange, t }: { state: State; onChange: (more: Partial<State>) => void; t?: Translate }) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: LocaleKey, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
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
  const hostErrors = hosts.map(entry => hostErrorOf(entry, tr))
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
    return { text: tr('keyReady', { name }) }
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
    return { text: tr('savedNote') }
  })
  const test = (host: string, options?: { user?: string; port?: number }): Promise<void> => run(async () => {
    const { ok, message } = await ask<{ ok: boolean; message: string }>(TEST_ROUTE, { host, ...options })
    return { text: ok ? tr('testOk', { host, message: message || tr('nothing') }) : tr('testFail', { host, message }), bad: !ok }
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
        <h3 className={css.subtitle}>{tr('sshKeys')}</h3>
        {sshAgent && <span className={`${css.badge} ${css.badgeOk}`}>{tr('agentRunning')}</span>}
      </div>
      {keys.length === 0 && <p className={css.hint}>{tr('noKeys')}</p>}
      {keys.map(key => (
        <div key={`${key.source ?? 'file'}:${key.fingerprint}:${key.name}`} className={css.row}>
          <div className={css.grow}>
            <div className={css.badges}>
              <span>{key.name}</span>
              {key.source === 'pub-only' && <span className={css.badge}>{tr('pubOnlyBadge')}</span>}
              {key.source === 'agent' && <span className={css.badge}>{tr('agentOnlyBadge')}</span>}
              {key.inAgent && key.source !== 'agent' && <span className={`${css.badge} ${css.badgeOk}`}>{tr('inAgentBadge')}</span>}
            </div>
            <div className={css.hint}>{`${key.type}, ${key.fingerprint}${key.comment === '' ? '' : `, ${key.comment}`}`}</div>
          </div>
          <Button variant="outline" size="sm" aria-label={tr('ariaCopyPub', { name: key.name })} onClick={() => { void writeClipboard(key.publicKey).then((copied) => { setNote(copied ? { text: tr('copiedPub', { name: key.name }) } : { text: tr('notCopiedBrowser'), bad: true }) }) }}>{tr('copyPub')}</Button>
        </div>
      ))}
      <div className={css.actions}>
        <input className={css.input} aria-label={tr('ariaNewKeyName')} aria-invalid={keyNameInvalid || keyNameTaken || undefined} aria-describedby={keyNameInvalid || keyNameTaken ? 'bundsh-git-key-error' : undefined} placeholder="id_ed25519_github" value={name} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setName(event.currentTarget.value.trim()) }} />
        <input className={css.input} aria-label={tr('ariaNewKeyComment')} aria-invalid={commentInvalid || undefined} aria-describedby={commentInvalid ? 'bundsh-git-comment-error' : undefined} placeholder={state.effective['user.email'] ?? 'bundsh'} value={comment} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setComment(event.currentTarget.value) }} />
        <Button variant="outline" size="sm" disabled={busy || !isKeyName(name) || keyNameTaken || commentInvalid} onClick={() => { void create() }}>{tr('createKey')}</Button>
      </div>
      {keyNameInvalid && <p id="bundsh-git-key-error" className={css.error}>{tr('keyNameInvalid')}</p>}
      {keyNameTaken && <p id="bundsh-git-key-error" className={css.error}>{tr('keyNameTaken', { name })}</p>}
      {commentInvalid && <p id="bundsh-git-comment-error" className={css.error}>{tr('commentInvalid')}</p>}
      <p className={css.hint}>
        {tr('noPass1')}<code>ssh-keygen -t ed25519</code>{tr('noPass2')}<code>ssh-add</code>{tr('noPass3')}
      </p>

      <h4 className={css.label}>{tr('whichHostKey')}</h4>
      {sshError !== null && <p className={css.error}>{hostText(sshError, tr)}</p>}
      {sshError === null && hosts.length === 0 && <p className={css.hint}>{tr('addHostHint')}</p>}
      {hosts.map((entry, index) => {
        const { host, key, hostName, port, user } = entry
        const isOpen = expanded.has(index) || hostName !== undefined || port !== undefined || user !== undefined
        const rowError = hostErrors[index] ?? (duplicateHosts.has((clean[index]?.host ?? '').toLowerCase()) ? tr('dupHost', { host: clean[index]?.host ?? '' }) : undefined)
        const canTest = !changed && clean[index]?.host !== '' && rowError === undefined
        return (
          <div key={index} className={css.card}>
            <div className={css.row}>
              <input className={css.input} aria-label={tr('ariaSshHost')} aria-invalid={rowError !== undefined || undefined} aria-describedby={rowError === undefined ? undefined : `bundsh-git-host-${index}-error`} placeholder="github.com" value={host} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { host: event.currentTarget.value }) }} />
              <select className={css.input} aria-label={host ? tr('keyFor', { host }) : tr('keyForNew')} value={key} disabled={busy} onChange={(event) => { edit(index, { key: event.currentTarget.value }) }}>
                <option value="" disabled>{tr('chooseKey')}</option>
                {[...new Set([...fileKeys.map(item => item.name), ...key === '' ? [] : [key]])].map(item => <option key={item} value={item}>{item}</option>)}
              </select>
              <Button variant="ghost" size="sm" disabled={busy} aria-expanded={isOpen} aria-label={host ? `${tr('options')}: ${host}` : undefined} onClick={() => { toggleExpand(index) }}>{tr('options')}</Button>
              <Button variant="ghost" size="sm" disabled={busy || !canTest} aria-label={tr('ariaTestHost', { host })} onClick={() => {
                const opts = { ...(clean[index]!.user !== undefined ? { user: clean[index]!.user } : {}), ...(clean[index]!.port !== undefined ? { port: clean[index]!.port } : {}) }
                void test(clean[index]!.host, opts)
              }}>{tr('test')}</Button>
              <Button variant="ghost" size="sm" disabled={busy} aria-label={host ? tr('removeHost', { host }) : tr('removeHostNew')} onClick={() => { setDraft(hosts.filter((_, at) => at !== index)) }}>{tr('remove')}</Button>
            </div>
            {isOpen && (
              <div className={css.row}>
                <input className={css.input} aria-label={host ? `${tr('ariaHostName')}: ${host}` : tr('ariaHostName')} placeholder={tr('phHostName')} value={hostName ?? ''} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { hostName: event.currentTarget.value || undefined }) }} />
                <input className={css.input} aria-label={host ? `${tr('ariaSshUser')}: ${host}` : tr('ariaSshUser')} placeholder={tr('phUser')} value={user ?? ''} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { user: event.currentTarget.value || undefined }) }} />
                <input className={`${css.input} ${css.inputSmall}`} aria-label={host ? `${tr('ariaSshPort')}: ${host}` : tr('ariaSshPort')} placeholder={tr('phPort')} inputMode="numeric" value={port === undefined ? '' : String(port)} disabled={busy} onChange={(event) => { const raw = event.currentTarget.value.trim(); edit(index, { port: raw === '' ? undefined : (/^\d+$/u.test(raw) ? Number(raw) : NaN) }) }} />
              </div>
            )}
            {rowError && <p id={`bundsh-git-host-${index}-error`} className={css.error}>{rowError}</p>}
          </div>
        )
      })}
      {changed && valid && (
        <div className={css.changes}>
          {clean.length === 0 ? <p>{tr('saveRemoves')}<code>{sshFile}</code>{tr('saveRemovesEnd')}</p> : <><p>{tr('savePuts')}<code>{sshFile}</code>{tr('savePutsEnd')}</p><pre>{sshBlock(clean)}</pre></>}
        </div>
      )}
      {sshError === null && <div className={css.actions}>
        <Button variant="outline" size="sm" disabled={busy || fileKeys.length === 0} onClick={() => { setDraft([...hosts, { host: '', key: fileKeys[0]?.name ?? '' }]) }}>{tr('addHost')}</Button>
        {draft !== null && <Button variant="primary" size="sm" disabled={busy || !changed || !valid} onClick={() => { void save() }}>{tr('saveHosts')}</Button>}
        {draft !== null && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft(null); setExpanded(new Set()) }}>{tr('undoChanges')}</Button>}
      </div>}

      {externalHosts.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>{tr('externalHosts')}</span>
          <ul className={css.list}>
            {externalHosts.map(entry => (
              <li key={entry.host} className={css.row}>
                <div className={css.hostMeta}>
                  <div className={css.badges}>
                    <code>{entry.host}</code>
                    {entry.shadowed && <span className={`${css.badge} ${css.badgeWarn}`}>{tr('shadowed')}</span>}
                  </div>
                  <div className={css.hint}>
                    {[entry.hostName && `HostName ${entry.hostName}`, entry.user && `User ${entry.user}`, entry.port && `Port ${entry.port}`, entry.identityFile && `IdentityFile ${entry.identityFile}`].filter(Boolean).join(' · ') || tr('noOptions')}
                  </div>
                </div>
                <Button variant="ghost" size="sm" disabled={busy} aria-label={tr('ariaTestHost', { host: entry.host })} onClick={() => { void test(entry.host) }}>{tr('test')}</Button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div role="status" style={{ display: 'contents' }}>{note !== null && <p className={note.bad ? css.error : css.hint}>{note.text}</p>}</div>
    </section>
  )
}
