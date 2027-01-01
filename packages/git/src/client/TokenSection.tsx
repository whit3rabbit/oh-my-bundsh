/** Multi-source authentication: CLI (`gh`/`glab`/`gt`), saved PATs in bundsh, opt-in env vars, and Git credential store. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  AUTH_ENV_ROUTE, AUTH_LOGOUT_ROUTE, AUTH_PAT_ROUTE, AUTH_STATUS_ROUTE, gitHelperPreview, hostOf, TOKEN_ROUTE,
  type EnvTokenStatus, type ForgeKind, type HostAuthStatus, type SavedAccount, type State, type TokenKind, type TokenMode,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import css from './GitPage.module.css'

const KINDS: Record<TokenKind, { label: string; host: string; scopes: string }> = {
  github: { label: 'GitHub', host: 'github.com', scopes: 'repo, read:org, gist' },
  gitlab: { label: 'GitLab', host: 'gitlab.com', scopes: 'api, write_repository' },
  gitea: { label: 'Gitea', host: 'gitea.com', scopes: 'read:user, repository' },
  other: { label: 'Other, only for Git', host: '', scopes: 'HTTPS clone/push' },
}

const programFor = (kind: ForgeKind): 'gh' | 'glab' | 'gt' => kind === 'github' ? 'gh' : kind === 'gitlab' ? 'glab' : 'gt'

export function TokenSection({ state, onChange }: { state: State; onChange?: (more: Partial<State>) => void }) {
  const [kind, setKind] = useState<TokenKind>('github')
  const [host, setHost] = useState(KINDS.github.host)
  const [username, setUsername] = useState('')
  const [token, setToken] = useState('')
  const [mode, setMode] = useState<TokenMode>('cli')
  const [git, setGit] = useState(true)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ text: string; bad: boolean } | null>(null)
  const [statuses, setStatuses] = useState<Record<string, HostAuthStatus>>({})
  const [checking, setChecking] = useState<string | null>(null)

  const wanted = hostOf(host, true)
  const isForge = kind !== 'other'
  const program = isForge ? programFor(kind) : undefined
  const cliAvailable = program === 'gh' ? state.gh : program === 'glab' ? state.glab : program === 'gt' ? (state.gt ?? false) : false
  const effectiveMode: TokenMode = isForge ? mode : 'cli'
  const missing = kind === 'other'
    ? state.store === null ? 'Git has no credential store here, so it would forget the token at once. Set up a credential helper, or use an SSH key.' : null
    : effectiveMode === 'cli' && !cliAvailable
      ? `${program} is not installed. Install it and open this page again, choose "Saved PAT in bundsh", or choose "Other" to give the token only to Git.`
      : null

  const hostError = host.trim() !== '' && wanted === undefined
    ? (/^http:\/\//iu.test(host.trim()) ? 'Use https:// or a bare hostname (plain HTTP is not accepted for tokens).' : `"${host.trim()}" is not a valid host name.`)
    : undefined
  const tokenTrimmed = token.trim()
  const tokenError = tokenTrimmed !== '' && !/^[\x21-\x7E]{8,4096}$/u.test(tokenTrimmed)
    ? 'Token must be 8 to 4096 printable characters with no spaces.'
    : undefined

  const send = async (): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const answer = await ask<{ message: string; knownHosts?: SavedAccount[] }>(TOKEN_ROUTE, {
        kind, host: wanted, username: username.trim(), token: tokenTrimmed, git: isForge && git && (effectiveMode === 'cli' || (effectiveMode === 'both' && cliAvailable)),
        ...(isForge ? { mode: effectiveMode } : {}),
      })
      if (answer.knownHosts) onChange?.({ knownHosts: answer.knownHosts })
      setNote({ text: answer.message, bad: false })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      // Also after a mistake: a secret should not stay on the page.
      setToken('')
      setBusy(false)
    }
  }

  const toggleEnv = async (envKind: ForgeKind, allowed: boolean): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const result = await ask<{ envTokens: EnvTokenStatus[] }>(AUTH_ENV_ROUTE, { action: 'allow', kind: envKind, allowed })
      onChange?.({ envTokens: result.envTokens })
      setNote({ text: allowed ? `bundsh may now use trusted ${envKind} environment tokens.` : `bundsh will no longer use ${envKind} environment tokens.`, bad: false })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  // Leaves Git's settings alone: the page shows no line here that it would write.
  const importEnv = async (envKind: ForgeKind, targetHost: string): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const targetMode: TokenMode = (envKind === 'github' ? state.gh : envKind === 'gitlab' ? state.glab : Boolean(state.gt)) ? 'cli' : 'pat'
      const result = await ask<{ message: string; knownHosts?: SavedAccount[] }>(AUTH_ENV_ROUTE, { action: 'import', kind: envKind, host: targetHost, mode: targetMode, git: false })
      if (result.knownHosts) onChange?.({ knownHosts: result.knownHosts })
      setNote({ text: result.message, bad: false })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  const checkHost = async (targetKind: ForgeKind, targetHost: string): Promise<void> => {
    const key = `${targetKind}:${targetHost}`
    setChecking(key)
    setNote(null)
    try {
      const status = await ask<HostAuthStatus>(AUTH_STATUS_ROUTE, { kind: targetKind, host: targetHost })
      setStatuses(prev => ({ ...prev, [key]: status }))
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setChecking(null)
    }
  }

  const forgetPat = async (targetKind: ForgeKind, targetHost: string): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const result = await ask<{ message: string; knownHosts?: SavedAccount[] }>(AUTH_PAT_ROUTE, { action: 'forget', kind: targetKind, host: targetHost })
      if (result.knownHosts) onChange?.({ knownHosts: result.knownHosts })
      setStatuses(prev => { const next = { ...prev }; delete next[`${targetKind}:${targetHost}`]; return next })
      setNote({ text: result.message, bad: false })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  const logout = async (targetKind: ForgeKind, targetHost: string, removePat: boolean): Promise<void> => {
    setBusy(true)
    setNote(null)
    try {
      const result = await ask<{ message: string; knownHosts?: SavedAccount[] }>(AUTH_LOGOUT_ROUTE, { kind: targetKind, host: targetHost, cli: true, gitHelper: true, pat: removePat })
      if (result.knownHosts) onChange?.({ knownHosts: result.knownHosts })
      setStatuses(prev => { const next = { ...prev }; delete next[`${targetKind}:${targetHost}`]; return next })
      setNote({ text: result.message, bad: false })
    } catch (cause) {
      setNote({ text: messageOf(cause), bad: true })
    } finally {
      setBusy(false)
    }
  }

  const envTokens = state.envTokens ?? []
  const presentEnv = envTokens.filter(entry => entry.present)
  const knownHosts = state.knownHosts ?? []
  const envKindsSeen = new Set<ForgeKind>()

  return (
    <section className={css.part}>
      <h3 className={css.subtitle}>Accounts &amp; tokens</h3>
      <p className={css.hint}>
        Sign in with a personal access token (stored in <code>gh</code>, <code>glab</code>, <code>gt</code>, bundsh&apos;s credential store, or Git&apos;s credential helper).
        The agent has a shell, so it can use every sign-in that you can: make a token for only the repositories you need.
      </p>

      {presentEnv.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>Environment tokens detected (values are never shown)</span>
          <p className={css.hint}>Only variables from bundsh&apos;s launch environment or <code>~/.bundsh/.env</code> are read, never from a repository&apos;s <code>.env</code>.</p>
          <ul className={css.list}>
            {presentEnv.map((entry) => {
              const showToggle = !envKindsSeen.has(entry.kind)
              envKindsSeen.add(entry.kind)
              return (
                <li key={`${entry.kind}:${entry.envVar}`} className={css.row}>
                  <div className={css.hostMeta}>
                    <div className={css.badges}>
                      <code>{entry.envVar}</code>
                      <span className={css.badge}>{KINDS[entry.kind].label}</span>
                      {entry.allowed && entry.host !== undefined && <span className={`${css.badge} ${css.badgeOk}`}>Allowed</span>}
                    </div>
                    <div className={css.hint}>
                      {entry.host !== undefined ? `Goes only to ${entry.host}.` : `Not used, because nothing says which host it belongs to. Set ${{ github: 'GH_HOST', gitlab: 'GITLAB_HOST', gitea: 'GITEA_CLI_HOST' }[entry.kind]} to that host and restart bundsh.`}
                    </div>
                  </div>
                  {showToggle && (
                    <Button variant="outline" size="sm" disabled={busy} onClick={() => { void toggleEnv(entry.kind, !entry.allowed) }}>
                      {entry.allowed ? 'Stop using env' : 'Allow env token'}
                    </Button>
                  )}
                  {entry.host !== undefined && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void importEnv(entry.kind, entry.host!) }}>
                      {`Import for ${entry.host}`}
                    </Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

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
                <input id="bundsh-git-host" className={css.input} aria-invalid={Boolean(hostError) || undefined} aria-describedby={hostError ? 'bundsh-git-host-error' : undefined} list="bundsh-git-host-list" value={host} placeholder="git.example.com" spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setHost(event.currentTarget.value) }} />
                {knownHosts.length > 0 && (
                  <datalist id="bundsh-git-host-list">
                    {[...new Set(knownHosts.map(item => item.host))].map(item => <option key={item} value={item} />)}
                  </datalist>
                )}
                {hostError && <p id="bundsh-git-host-error" className={css.error}>{hostError}</p>}
              </div>
            </div>
            {isForge && (
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-token-mode">Store token in</label>
                <select id="bundsh-git-token-mode" className={css.input} value={mode} disabled={busy} onChange={(event) => { setMode(event.currentTarget.value as TokenMode) }}>
                  <option value="cli">{`${program} CLI keychain`}</option>
                  <option value="pat">Saved PAT in bundsh (works without CLI / in Docker)</option>
                  <option value="both">{`Both ${program} CLI and bundsh PAT`}</option>
                </select>
                <p className={css.hint}>{`Recommended scopes: ${KINDS[kind].scopes}.`}</p>
              </div>
            )}
            <div className={css.pair}>
              {kind === 'other' && (
                <div className={css.field}>
                  <label className={css.label} htmlFor="bundsh-git-username">User name</label>
                  <input id="bundsh-git-username" className={css.input} value={username} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setUsername(event.currentTarget.value) }} />
                </div>
              )}
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-token">Token</label>
                <input id="bundsh-git-token" className={css.input} aria-invalid={Boolean(tokenError) || undefined} aria-describedby={tokenError ? 'bundsh-git-token-error' : undefined} type="password" value={token} spellCheck={false} autoComplete="off" disabled={busy || missing !== null} onChange={(event) => { setToken(event.currentTarget.value) }} />
                {tokenError && <p id="bundsh-git-token-error" className={css.error}>{tokenError}</p>}
              </div>
            </div>
            {isForge && missing === null && (effectiveMode === 'cli' || (effectiveMode === 'both' && cliAvailable)) && program && (
              <>
                <label className={css.check}>
                  <input type="checkbox" checked={git} disabled={busy} onChange={(event) => { setGit(event.currentTarget.checked) }} />
                  <span>
                    Git may use it too, to push and pull. This writes <code>{`credential.https://${wanted ?? '...'}.helper`}</code> to your Git settings for all repositories.
                  </span>
                </label>
                {git && wanted && (
                  <div className={css.changes}>
                    <p>Git config lines that will be written to <code>{state.userConfigFile || '~/.gitconfig'}</code>:</p>
                    <pre>{gitHelperPreview(wanted, program)}</pre>
                  </div>
                )}
              </>
            )}
            {missing !== null && <p className={css.notice}>{missing}</p>}
            {kind === 'other' && state.store !== null && <p className={css.hint}>Git keeps it with <code>{state.store}</code>.{/^store\b/u.test(state.store) && ' That is a file without encryption.'}</p>}
            <div className={css.actions}>
              <Button variant="primary" size="sm" disabled={busy || missing !== null || wanted === undefined || tokenTrimmed === '' || tokenError !== undefined || (kind === 'other' && username.trim() === '')} onClick={() => { void send() }}>{busy ? 'Signing in' : 'Sign in'}</Button>
            </div>
          </>
        )
        : <p className={css.notice}>This page came over a connection without encryption, where others could read a token. Open bundsh over HTTPS or on the computer it runs on.</p>}

      {knownHosts.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>Configured hosts</span>
          <ul className={css.list}>
            {knownHosts.map((entry) => {
              const id = `${entry.kind}:${entry.host}`
              const status = statuses[id]
              const isChecking = checking === id
              const hasPat = entry.source === 'pat' || status?.patSaved === true
              return (
                <li key={id} className={css.row}>
                  <div className={css.hostMeta}>
                    <div className={css.badges}>
                      <code>{entry.host}</code>
                      <span className={css.badge}>{KINDS[entry.kind].label}</span>
                      {entry.source === 'pat' && <span className={`${css.badge} ${css.badgeOk}`}>Saved PAT</span>}
                      {entry.login && <span className={css.hint}>{`@${entry.login}`}</span>}
                    </div>
                    {status && (
                      <div className={css.hint}>
                        {status.cliInstalled
                          ? (status.cliSignedIn ? `CLI: signed in${status.cliUser ? ` as @${status.cliUser}` : ''}` : `CLI: signed out${status.cliError ? ` (${status.cliError})` : ''}`)
                          : 'CLI: not installed'}
                        {status.patSaved && (status.patValid ? ` · PAT: valid${status.patUser ? ` (@${status.patUser})` : ''}` : ` · PAT: invalid (${status.patError ?? 'rejected'})`)}
                        {status.envVar && status.envAllowed && (status.envValid ? ` · ${status.envVar}: valid${status.envUser ? ` (@${status.envUser})` : ''}` : ` · ${status.envVar}: invalid`)}
                        {status.gitHelper && ` · Git helper: ${status.gitHelper}`}
                      </div>
                    )}
                    {status?.cliSignedIn && <div className={css.hint}>{`Sign out ends the sign-in of ${programFor(entry.kind)}${hasPat ? ', forgets the saved PAT' : ''}, and Git stops asking ${programFor(entry.kind)} for this host.`}</div>}
                  </div>
                  <Button variant="outline" size="sm" disabled={busy || isChecking} onClick={() => { void checkHost(entry.kind, entry.host) }}>
                    {isChecking ? 'Checking…' : 'Check status'}
                  </Button>
                  {hasPat && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void forgetPat(entry.kind, entry.host) }}>Forget PAT</Button>
                  )}
                  {status?.cliSignedIn && (
                    <Button variant="ghost" size="sm" disabled={busy} onClick={() => { void logout(entry.kind, entry.host, hasPat) }}>Sign out</Button>
                  )}
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div role="status" style={{ display: 'contents' }}>{note !== null && <p className={note.bad ? css.error : css.hint}>{note.text}</p>}</div>
    </section>
  )
}
