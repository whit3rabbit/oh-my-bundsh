/** Multi-source authentication: CLI (`gh`/`glab`/`gt`), saved PATs in bundsh, opt-in env vars, and Git credential store. */
import { useMemo, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  AUTH_ENV_ROUTE, AUTH_LOGOUT_ROUTE, AUTH_PAT_ROUTE, AUTH_STATUS_ROUTE, gitHelperPreview, hostOf, TOKEN_ROUTE,
  type EnvTokenStatus, type ForgeKind, type HostAuthStatus, type SavedAccount, type State, type TokenKind, type TokenMode,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import { en, type Key as LocaleKey, type Translate } from './locales.ts'
import css from './GitPage.module.css'

const KINDS: Record<TokenKind, { label: string; host: string; scopes: string }> = {
  github: { label: 'GitHub', host: 'github.com', scopes: 'repo, read:org, gist' },
  gitlab: { label: 'GitLab', host: 'gitlab.com', scopes: 'api, write_repository' },
  gitea: { label: 'Gitea', host: 'gitea.com', scopes: 'read:user, repository' },
  other: { label: 'Other, only for Git', host: '', scopes: 'HTTPS clone/push' },
}

const programFor = (kind: ForgeKind): 'gh' | 'glab' | 'gt' => kind === 'github' ? 'gh' : kind === 'gitlab' ? 'glab' : 'gt'

export function TokenSection({ state, onChange, t }: { state: State; onChange?: (more: Partial<State>) => void; t?: Translate }) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: LocaleKey, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const kindLabel = (kind: TokenKind): string => kind === 'other' ? tr('kindOther') : KINDS[kind].label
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
    ? state.store === null ? tr('noStore') : null
    : effectiveMode === 'cli' && !cliAvailable
      ? tr('cliMissing', { program: program ?? '' })
      : null

  const hostError = host.trim() !== '' && wanted === undefined
    ? (/^http:\/\//iu.test(host.trim()) ? tr('httpRejected') : tr('badHost', { host: host.trim() }))
    : undefined
  const tokenTrimmed = token.trim()
  const tokenError = tokenTrimmed !== '' && !/^[\x21-\x7E]{8,4096}$/u.test(tokenTrimmed)
    ? tr('tokenError')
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
      setNote({ text: allowed ? tr('envAllowedNote', { kind: envKind }) : tr('envDisallowedNote', { kind: envKind }), bad: false })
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
      <h3 className={css.subtitle}>{tr('tabTokens')}</h3>
      <p className={css.hint}>
        {tr('tokenIntro1')}
        <code>gh</code>
        {tr('sep')}
        <code>glab</code>
        {tr('sep')}
        <code>gt</code>
        {tr('tokenIntro2')}
      </p>

      {presentEnv.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>{tr('envDetected')}</span>
          <p className={css.hint}>
            {tr('envSource1')}<code>~/.bundsh/.env</code>{tr('envSource2')}<code>.env</code>{tr('envSource3')}
          </p>
          <ul className={css.list}>
            {presentEnv.map((entry) => {
              const showToggle = !envKindsSeen.has(entry.kind)
              envKindsSeen.add(entry.kind)
              return (
                <li key={`${entry.kind}:${entry.envVar}`} className={css.row}>
                  <div className={css.hostMeta}>
                    <div className={css.badges}>
                      <code>{entry.envVar}</code>
                      <span className={css.badge}>{kindLabel(entry.kind)}</span>
                      {entry.allowed && entry.host !== undefined && <span className={`${css.badge} ${css.badgeOk}`}>{tr('allowed')}</span>}
                    </div>
                    <div className={css.hint}>
                      {entry.host !== undefined ? tr('goesOnlyTo', { host: entry.host }) : `${tr('notUsed1')}${{ github: 'GH_HOST', gitlab: 'GITLAB_HOST', gitea: 'GITEA_CLI_HOST' }[entry.kind]}${tr('notUsed2')}`}
                    </div>
                  </div>
                  {showToggle && (
                    <Button variant="outline" size="sm" disabled={busy} aria-label={`${entry.allowed ? tr('stopEnv') : tr('allowEnv')}: ${entry.envVar}`} onClick={() => { void toggleEnv(entry.kind, !entry.allowed) }}>
                      {entry.allowed ? tr('stopEnv') : tr('allowEnv')}
                    </Button>
                  )}
                  {entry.host !== undefined && (
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={`${tr('importFor', { host: entry.host })}: ${entry.envVar}`} onClick={() => { void importEnv(entry.kind, entry.host!) }}>
                      {tr('importFor', { host: entry.host })}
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
                <label className={css.label} htmlFor="bundsh-git-kind">{tr('kindLabel')}</label>
                <select id="bundsh-git-kind" className={css.input} value={kind} disabled={busy} onChange={(event) => { const next = event.currentTarget.value as TokenKind; setKind(next); setHost(KINDS[next].host); setNote(null) }}>
                  {(Object.keys(KINDS) as TokenKind[]).map(name => <option key={name} value={name}>{kindLabel(name)}</option>)}
                </select>
              </div>
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-host">{tr('hostLabel')}</label>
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
                <label className={css.label} htmlFor="bundsh-git-token-mode">{tr('storeIn')}</label>
                <select id="bundsh-git-token-mode" className={css.input} value={mode} disabled={busy} onChange={(event) => { setMode(event.currentTarget.value as TokenMode) }}>
                  <option value="cli">{tr('cliKeychain', { program: program ?? '' })}</option>
                  <option value="pat">{tr('patOption')}</option>
                  <option value="both">{tr('bothOption', { program: program ?? '' })}</option>
                </select>
                <p className={css.hint}>{tr('scopesHint', { scopes: KINDS[kind].scopes })}</p>
              </div>
            )}
            <div className={css.pair}>
              {kind === 'other' && (
                <div className={css.field}>
                  <label className={css.label} htmlFor="bundsh-git-username">{tr('usernameLabel')}</label>
                  <input id="bundsh-git-username" className={css.input} value={username} spellCheck={false} autoComplete="off" disabled={busy} onChange={(event) => { setUsername(event.currentTarget.value) }} />
                </div>
              )}
              <div className={css.field}>
                <label className={css.label} htmlFor="bundsh-git-token">{tr('tokenLabel')}</label>
                <input id="bundsh-git-token" className={css.input} aria-invalid={Boolean(tokenError) || undefined} aria-describedby={tokenError ? 'bundsh-git-token-error' : undefined} type="password" value={token} spellCheck={false} autoComplete="off" disabled={busy || missing !== null} onChange={(event) => { setToken(event.currentTarget.value) }} />
                {tokenError && <p id="bundsh-git-token-error" className={css.error}>{tokenError}</p>}
              </div>
            </div>
            {isForge && missing === null && (effectiveMode === 'cli' || (effectiveMode === 'both' && cliAvailable)) && program && (
              <>
                <label className={css.check}>
                  <input type="checkbox" checked={git} disabled={busy} onChange={(event) => { setGit(event.currentTarget.checked) }} />
                  <span>
                    {tr('gitMayUse1')}<code>{`credential.https://${wanted ?? '...'}.helper`}</code>{tr('gitMayUse2')}
                  </span>
                </label>
                {git && wanted && (
                  <div className={css.changes}>
                    <p>{tr('configLines1')}<code>{state.userConfigFile || '~/.gitconfig'}</code>{tr('configLines2')}</p>
                    <pre>{gitHelperPreview(wanted, program)}</pre>
                  </div>
                )}
              </>
            )}
            {missing !== null && <p className={css.notice}>{missing}</p>}
            {kind === 'other' && state.store !== null && <p className={css.hint}>{tr('keepsWith1')}<code>{state.store}</code>{tr('keepsWith2')}{/^store\b/u.test(state.store) && tr('plainFile')}</p>}
            <div className={css.actions}>
              <Button variant="primary" size="sm" disabled={busy || missing !== null || wanted === undefined || tokenTrimmed === '' || tokenError !== undefined || (kind === 'other' && username.trim() === '')} onClick={() => { void send() }}>{busy ? tr('signingIn') : tr('signIn')}</Button>
            </div>
          </>
        )
        : <p className={css.notice}>{tr('insecure')}</p>}

      {knownHosts.length > 0 && (
        <div className={css.card}>
          <span className={css.label}>{tr('configuredHosts')}</span>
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
                      <span className={css.badge}>{kindLabel(entry.kind)}</span>
                      {entry.source === 'pat' && <span className={`${css.badge} ${css.badgeOk}`}>{tr('savedPat')}</span>}
                      {entry.login && <span className={css.hint}>{`@${entry.login}`}</span>}
                    </div>
                    {status && (
                      <div className={css.hint}>
                        {status.cliInstalled
                          ? (status.cliSignedIn ? (status.cliUser ? tr('cliSignedInAs', { user: status.cliUser }) : tr('cliSignedIn')) : (status.cliError ? tr('cliSignedOutErr', { error: status.cliError }) : tr('cliSignedOut')))
                          : tr('cliNotInstalled')}
                        {status.patSaved && (status.patValid ? (status.patUser ? tr('patValidAs', { user: status.patUser }) : tr('patValid')) : tr('patInvalid', { reason: status.patError ?? tr('rejected') }))}
                        {status.envVar && status.envAllowed && (status.envValid ? (status.envUser ? tr('envValidAs', { name: status.envVar, user: status.envUser }) : tr('envValid', { name: status.envVar })) : tr('envInvalid', { name: status.envVar }))}
                        {status.gitHelper && tr('gitHelperStatus', { helper: status.gitHelper })}
                      </div>
                    )}
                    {status?.cliSignedIn && <div className={css.hint}>{`${tr('signOutHint1')}${programFor(entry.kind)}${hasPat ? tr('signOutPat') : ''}${tr('signOutHint2')}${programFor(entry.kind)}${tr('signOutHint3')}`}</div>}
                  </div>
                  <Button variant="outline" size="sm" disabled={busy || isChecking} aria-label={`${isChecking ? tr('checking') : tr('checkStatus')}: ${entry.host}`} onClick={() => { void checkHost(entry.kind, entry.host) }}>
                    {isChecking ? tr('checking') : tr('checkStatus')}
                  </Button>
                  {hasPat && (
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={`${tr('forgetPat')}: ${entry.host}`} onClick={() => { void forgetPat(entry.kind, entry.host) }}>{tr('forgetPat')}</Button>
                  )}
                  {status?.cliSignedIn && (
                    <Button variant="ghost" size="sm" disabled={busy} aria-label={`${tr('signOut')}: ${entry.host}`} onClick={() => { void logout(entry.kind, entry.host, hasPat) }}>{tr('signOut')}</Button>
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
