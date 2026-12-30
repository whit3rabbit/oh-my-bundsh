/** The SSH keys of this computer, and which host gets which. */
import { useState } from 'react'
import { Button, writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { hostOf, HOSTS_ROUTE, isKeyName, KEY_ROUTE, sshBlock, STATE_ROUTE, TEST_ROUTE, type HostKey, type State } from '../shared.ts'
import { ask, messageOf } from './api.ts'
import css from './GitPage.module.css'

type Note = { readonly text: string; readonly bad?: boolean } | null

export function SshSection({ state, onChange }: { state: State; onChange: (more: Partial<State>) => void }) {
  const { keys, sshFile, sshRevision, sshError } = state
  const [name, setName] = useState('')
  const [draft, setDraft] = useState<readonly HostKey[] | null>(null)
  const [note, setNote] = useState<Note>(null)
  const [busy, setBusy] = useState(false)
  const hosts = draft ?? state.hosts
  const clean = hosts.map(({ host, key }) => ({ host: hostOf(host) ?? '', key }))
  const valid = clean.every(({ host, key }) => host !== '' && key !== '') && new Set(clean.map(({ host }) => host)).size === clean.length
  const changed = draft !== null && JSON.stringify(clean) !== JSON.stringify(state.hosts)

  const run = async (task: () => Promise<Note>): Promise<void> => {
    setBusy(true)
    setNote(null)
    try { setNote(await task()) } catch (cause) { setNote({ text: messageOf(cause), bad: true }) } finally { setBusy(false) }
  }
  const create = (): Promise<void> => run(async () => {
    onChange(await ask<Partial<State>>(KEY_ROUTE, { name, comment: state.effective['user.email'] ?? 'bundsh' }))
    setName('')
    return { text: `${name} is ready. Copy its public key into your account on GitHub, GitLab or the like.` }
  })
  const save = (): Promise<void> => run(async () => {
    try {
      onChange(await ask<Partial<State>>(HOSTS_ROUTE, { hosts: clean, revision: sshRevision }))
    } catch (cause) {
      // The draft stays, but over the file as it is now. Otherwise no later try could succeed.
      const fresh = await ask<State>(STATE_ROUTE).catch(() => null)
      if (fresh !== null) onChange({ keys: fresh.keys, hosts: fresh.hosts, sshFile: fresh.sshFile, sshRevision: fresh.sshRevision, sshError: fresh.sshError })
      throw cause
    }
    setDraft(null)
    return { text: 'Saved.' }
  })
  const test = (host: string): Promise<void> => run(async () => {
    const { ok, message } = await ask<{ ok: boolean; message: string }>(TEST_ROUTE, { host })
    return { text: ok ? `Signed in to ${host}. It said: ${message || 'nothing'}` : `Not signed in to ${host}. ${message}`, bad: !ok }
  })
  const edit = (index: number, more: Partial<HostKey>): void => { setDraft(hosts.map((entry, at) => at === index ? { ...entry, ...more } : entry)) }

  if (!state.ssh) return null
  return (
    <section className={css.part}>
      <h3 className={css.subtitle}>SSH keys</h3>
      {keys.length === 0 && <p className={css.hint}>There is no key in ~/.ssh yet.</p>}
      {keys.map(key => (
        <div key={key.name} className={css.row}>
          <div className={css.grow}>
            <div>{key.name}</div>
            <div className={css.hint}>{`${key.type}, ${key.fingerprint}${key.comment === '' ? '' : `, ${key.comment}`}`}</div>
          </div>
          <Button variant="outline" size="sm" aria-label={`Copy the public key of ${key.name}`} onClick={() => { void writeClipboard(key.publicKey).then((copied) => { setNote(copied ? { text: `Copied the public key of ${key.name}.` } : { text: 'Not copied: the browser refused.', bad: true }) }) }}>Copy public key</Button>
        </div>
      ))}
      <div className={css.actions}>
        <input className={css.input} aria-label="Name of a new key" placeholder="id_ed25519_github" value={name} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setName(event.currentTarget.value.trim()) }} />
        <Button variant="outline" size="sm" disabled={busy || !isKeyName(name) || keys.some(key => key.name === name)} onClick={() => { void create() }}>Create key</Button>
      </div>
      <p className={css.hint}>
        A key made here has no passphrase, so whoever can read your files can use it, the agent included. For one with a passphrase, run <code>ssh-keygen -t ed25519</code> in a terminal, and <code>ssh-add</code> before you use it here.
      </p>

      <h4 className={css.label}>Which host gets which key</h4>
      {sshError !== null && <p className={css.error}>{sshError}</p>}
      {sshError === null && hosts.length === 0 && <p className={css.hint}>SSH tries your usual keys. Add a host to choose one for it.</p>}
      {hosts.map(({ host, key }, index) => (
        <div key={index} className={css.row}>
          <input className={css.input} aria-label="SSH host" placeholder="github.com" value={host} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { edit(index, { host: event.currentTarget.value }) }} />
          <select className={css.input} aria-label={`Key for ${host || 'the new host'}`} value={key} disabled={busy} onChange={(event) => { edit(index, { key: event.currentTarget.value }) }}>
            <option value="" disabled>Choose a key</option>
            {[...new Set([...keys.map(entry => entry.name), ...key === '' ? [] : [key]])].map(entry => <option key={entry} value={entry}>{entry}</option>)}
          </select>
          <Button variant="ghost" size="sm" disabled={busy || changed || hostOf(host) !== host} aria-label={`Test ${host}`} onClick={() => { void test(host) }}>Test</Button>
          <Button variant="ghost" size="sm" disabled={busy} aria-label={`Remove ${host || 'the new host'}`} onClick={() => { setDraft(hosts.filter((_, at) => at !== index)) }}>Remove</Button>
        </div>
      ))}
      {changed && valid && (
        <div className={css.changes} role="status">
          {clean.length === 0 ? <p>Save removes what bundsh wrote to <code>{sshFile}</code>.</p> : <><p>Save puts this at the top of <code>{sshFile}</code>, and keeps the rest:</p><pre>{sshBlock(clean)}</pre></>}
        </div>
      )}
      {sshError === null && <div className={css.actions}>
        <Button variant="outline" size="sm" disabled={busy || keys.length === 0} onClick={() => { setDraft([...hosts, { host: '', key: keys[0]?.name ?? '' }]) }}>Add host</Button>
        {draft !== null && <Button variant="primary" size="sm" disabled={busy || !changed || !valid} onClick={() => { void save() }}>Save hosts</Button>}
        {draft !== null && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft(null) }}>Undo changes</Button>}
      </div>}
      {note !== null && <p className={note.bad ? css.error : css.hint} role="status">{note.text}</p>}
    </section>
  )
}
