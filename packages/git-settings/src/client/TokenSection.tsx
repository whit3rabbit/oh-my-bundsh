/** Takes a token once and hands it on. It never comes back to the page. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { hostOf, TOKEN_ROUTE, type State, type TokenKind } from '../shared.ts'
import { ask, messageOf } from './api.ts'
import css from './GitPage.module.css'

const KINDS: Record<TokenKind, { label: string; host: string }> = {
  github: { label: 'GitHub', host: 'github.com' },
  gitlab: { label: 'GitLab', host: 'gitlab.com' },
  other: { label: 'Other, only for Git', host: '' },
}

export function TokenSection({ state, busy: blocked, onDone }: { state: State; busy: boolean; onDone: () => void }) {
  const [kind, setKind] = useState<TokenKind>('github')
  const [host, setHost] = useState(KINDS.github.host)
  const [username, setUsername] = useState('')
  const [token, setToken] = useState('')
  const [git, setGit] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)

  const wanted = hostOf(host, true)
  const program = kind === 'github' ? 'gh' : 'glab'
  const missing = kind === 'other'
    ? state.store === null ? 'Git has no credential store here, so it would forget the token at once. Set up a credential helper, or use an SSH key.' : null
    : state[program] ? null : `${program} is not installed. Install it and open this page again, or choose "Other" to give the token only to Git.`

  const send = async (): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const { message } = await ask<{ message: string }>(TOKEN_ROUTE, { kind, host: wanted, username: username.trim(), token: token.trim(), git: kind !== 'other' && git })
      setNote({ text: message, bad: false })
      if (!blocked) onDone()
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      // Also after a mistake: a secret should not stay on the page.
      setToken('')
      setBusy(false)
    }
  }

  return (
    <section className={css.part}>
      <h3 className={css.subtitle}>Sign in with a token</h3>
      <p className={css.hint}>
        For addresses that start with https. The token goes to <code>gh</code>, <code>glab</code> or Git&apos;s credential store, and bundsh keeps no copy. The agent has a shell, so it can use every sign-in that you can: make a token for only the repositories you need.
      </p>
      {window.isSecureContext
        ? (
          <>
            <div className={css.pair}>
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-kind">Kind</label>
                <select id="bundsh-git-kind" className={css.input} value={kind} disabled={busy} onChange={(event) => { const next = event.currentTarget.value as TokenKind; setKind(next); setHost(KINDS[next].host); setNote(null) }}>
                  {(Object.keys(KINDS) as TokenKind[]).map(name => <option key={name} value={name}>{KINDS[name].label}</option>)}
                </select>
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-host">Host</label>
                <input id="bundsh-git-host" className={css.input} value={host} placeholder="git.example.com" spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setHost(event.currentTarget.value) }} />
              </div>
            </div>
            <div className={css.pair}>
              {kind === 'other' && (
                <div className={css.field}>
                  <label className={css.label} htmlFor="bundsh-git-username">User name</label>
                  <input id="bundsh-git-username" className={css.input} value={username} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setUsername(event.currentTarget.value) }} />
                </div>
              )}
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-token">Token</label>
                <input id="bundsh-git-token" className={css.input} type="password" value={token} spellCheck={false} autoComplete="off" disabled={busy || missing !== null} onChange={(event) => { setToken(event.currentTarget.value) }} />
              </div>
            </div>
            {kind !== 'other' && missing === null && (
              <label className={css.check}>
                <input type="checkbox" checked={git} disabled={busy} onChange={(event) => { setGit(event.currentTarget.checked) }} />
                <span>
                  Git may use it too, to push and pull. This writes <code>{`credential.https://${wanted ?? '...'}.helper`}</code> to your Git settings for all repositories.
                </span>
              </label>
            )}
            {missing !== null && <p className={css.notice}>{missing}</p>}
            {kind === 'other' && state.store !== null && <p className={css.hint}>Git keeps it with <code>{state.store}</code>.{/^store\b/u.test(state.store) && ' That is a file without encryption.'}</p>}
            <div className={css.actions}>
              <Button variant="primary" size="sm" disabled={busy || missing !== null || wanted === undefined || token.trim() === '' || (kind === 'other' && username.trim() === '')} onClick={() => { void send() }}>{busy ? 'Signing in' : 'Sign in'}</Button>
            </div>
          </>
        )
        : <p className={css.notice}>This page came over a connection without encryption, where others could read a token. Open bundsh over HTTPS or on the computer it runs on.</p>}
      {note !== null && <p className={note.bad ? css.error : css.hint} role="status">{note.text}</p>}
    </section>
  )
}
