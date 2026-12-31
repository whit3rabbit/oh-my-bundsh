/** Settings > GitHub & GitLab: hosts other than github.com, gitlab.com and gitea.com. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { FORGE_NS, parseHosts, PROGRAMS_ROUTE, PUBLIC, type AuthSummaryEntry, type Installed, type ProgramsResponse } from '../shared.ts'
import { INSTALL } from '../view.ts'
import css from './HostsPage.module.css'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
type Op = { op: 'set'; path: string[]; value: unknown } | { op: 'unset'; path: string[] }
interface View { readonly ns: string; readonly value: unknown; readonly revision: number }

export interface HostsRemote {
  settings: {
    describe(): Promise<Result<{ writable: boolean; namespaces: readonly View[] }>>
    mutate(ns: string, ops: Op[], revision: number | undefined): Promise<Result<View>>
  }
}

export interface HostsPageInjected {
  readonly remote: HostsRemote
  readonly onChanged: (listener: () => void) => () => void
  readonly openGitSettings?: () => void
}

const FIELDS = [
  { key: 'githubHosts', label: 'GitHub Enterprise hosts', example: 'github.example.com', program: 'gh', signIn: 'gh auth login --hostname', product: 'GitHub', standard: PUBLIC.github },
  { key: 'gitlabHosts', label: 'Self-managed GitLab hosts', example: 'gitlab.example.com', program: 'glab', signIn: 'glab auth login --hostname', product: 'GitLab', standard: PUBLIC.gitlab },
  { key: 'giteaHosts', label: 'Gitea hosts', example: 'gitea.example.com', program: 'gt', signIn: 'gt auth login --host', product: 'Gitea', standard: PUBLIC.gitea },
] as const
type Key = (typeof FIELDS)[number]['key']
type Texts = Record<Key, string>

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)

function textsIn(value: unknown): Texts {
  const list = (key: Key): string => {
    const hosts = (value as Partial<Record<Key, unknown>> | null | undefined)?.[key]
    return Array.isArray(hosts) ? hosts.join('\n') : ''
  }
  return { githubHosts: list('githubHosts'), gitlabHosts: list('gitlabHosts'), giteaHosts: list('giteaHosts') }
}

/** Says what is wrong, or gives the lists to save. */
function check(texts: Texts): string | Record<Key, string[]> {
  const lists = { githubHosts: parseHosts(texts.githubHosts), gitlabHosts: parseHosts(texts.gitlabHosts), giteaHosts: parseHosts(texts.giteaHosts) }
  const result: Record<Key, string[]> = { githubHosts: [], gitlabHosts: [], giteaHosts: [] }
  const owner = new Map<string, string>(FIELDS.map(({ product, standard }) => [standard, product]))
  for (const { key, label, product, standard } of FIELDS) {
    const { hosts, wrong: [wrong] } = lists[key]
    if (wrong !== undefined) return `${label}: "${wrong}" is not a host name.`
    for (const host of hosts) {
      const other = owner.get(host)
      if (other !== undefined && other !== product) return `${host} cannot be a ${other} and a ${product} host.`
      owner.set(host, product)
    }
    result[key] = hosts.filter(host => host !== standard)
  }
  return result
}

export function HostsPage({ remote, onChanged, openGitSettings }: PropsRuntime<'settings.section'> & Partial<HostsPageInjected>) {
  const [saved, setSaved] = useState<Texts | null>(null)
  /** What the user has typed since. Not set without a change, so that the fields follow what is saved elsewhere. */
  const [draft, setDraft] = useState<Partial<Texts>>({})
  const [writable, setWritable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const revision = useRef<number | undefined>(undefined)
  const [installed, setInstalled] = useState<Partial<Installed>>({})
  const [authSummary, setAuthSummary] = useState<readonly AuthSummaryEntry[]>([])
  const [discoveredGlab, setDiscoveredGlab] = useState<readonly string[]>([])

  useEffect(() => {
    // Without an answer the page says nothing about them.
    void fetch(PROGRAMS_ROUTE).then(async (response) => {
      if (!response.ok) return
      const data = await response.json() as ProgramsResponse
      setInstalled({ gh: data.gh, glab: data.glab, gt: data.gt })
      if (Array.isArray(data.authSummary)) setAuthSummary(data.authSummary)
      if (Array.isArray(data.discoveredGlabHosts)) setDiscoveredGlab(data.discoveredGlabHosts)
    }).catch(() => {})
  }, [])

  const load = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    try {
      const settings = valueOf(await remote.settings.describe())
      const view = settings.namespaces.find(({ ns }) => ns === FORGE_NS)
      if (view === undefined) throw new Error('The engine has no settings for this plugin')
      revision.current = view.revision
      setWritable(settings.writable)
      setSaved(textsIn(view.value))
    } catch (cause) {
      setError(messageOf(cause))
    }
  }, [remote])

  useEffect(() => {
    if (onChanged === undefined) return
    void load()
    return onChanged(() => { void load() })
  }, [onChanged, load])

  if (remote === undefined) return null
  const changed = saved !== null && FIELDS.some(({ key }) => draft[key] !== undefined && draft[key] !== saved[key])

  const save = async (texts: Texts): Promise<void> => {
    const lists = check(texts)
    if (typeof lists === 'string') {
      setError(lists)
      return
    }
    setBusy(true)
    setError(null)
    try {
      const ops = FIELDS.map(({ key }): Op => lists[key].length === 0 ? { op: 'unset', path: [key] } : { op: 'set', path: [key], value: lists[key] })
      const view = valueOf(await remote.settings.mutate(FORGE_NS, ops, revision.current))
      revision.current = view.revision
      setSaved(textsIn(view.value))
      setDraft({})
    } catch (cause) {
      // Someone else may have changed the settings. The draft stays, so that Save can be pressed again.
      await load()
      setError(`Not saved: ${messageOf(cause)}`)
    } finally {
      setBusy(false)
    }
  }

  const addDiscoveredHost = (host: string): void => {
    if (!saved) return
    const currentText = draft.gitlabHosts ?? saved.gitlabHosts
    const existing = parseHosts(currentText).hosts
    if (existing.includes(host)) return
    setDraft(old => ({ ...old, gitlabHosts: [...existing, host].join('\n') }))
  }

  const configuredAuth = authSummary.filter(entry => entry.hasPat || entry.envAllowed)

  return (
    <div className={css.section}>
      <h2 className={css.title}>GitHub, GitLab &amp; Gitea</h2>
      <p className={css.intro}>
        github.com, gitlab.com and gitea.com work without settings. Add self-managed or enterprise hosts here, one per line.
        Manage tokens, saved PATs, environment tokens, SSH keys, and folder-based Git profiles under <strong>Settings &gt; Git</strong>.
      </p>
      {openGitSettings && (
        <div className={css.actions}>
          <Button variant="outline" size="sm" onClick={openGitSettings}>Manage tokens, SSH keys &amp; Git profiles</Button>
        </div>
      )}
      {configuredAuth.length > 0 && (
        <div className={css.card}>
          <strong>Configured bundsh auth</strong>
          {configuredAuth.map(entry => (
            <div key={`${entry.kind}:${entry.host}`} className={css.summaryRow}>
              <code>{entry.host}</code>
              {entry.hasPat && <span className={css.badge}>{`Saved PAT${entry.login ? ` (@${entry.login})` : ''}`}</span>}
              {entry.envAllowed && <span className={css.badge}>{`Env allowed${entry.envVar ? ` (${entry.envVar})` : ''}`}</span>}
            </div>
          ))}
        </div>
      )}
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}
      {saved !== null && (
        <>
          {discoveredGlab.length > 0 && (
            <div className={css.card}>
              <span>Detected self-managed GitLab host{discoveredGlab.length === 1 ? '' : 's'} in local <code>glab</code> config (not contacted at startup):</span>
              <div className={css.actions}>
                {discoveredGlab.map(host => (
                  <Button key={host} variant="outline" size="sm" disabled={busy || !writable} onClick={() => { addDiscoveredHost(host) }}>{`Add ${host}`}</Button>
                ))}
              </div>
            </div>
          )}
          {FIELDS.map(({ key, label, example, program, signIn, standard }) => (
            <div key={key} className={css.field}>
              <label className={css.label} htmlFor={`${FORGE_NS}-${key}`}>{label}</label>
              <textarea
                id={`${FORGE_NS}-${key}`}
                className={css.text}
                rows={3}
                spellCheck={false}
                placeholder={example}
                readOnly={busy || !writable}
                value={draft[key] ?? saved[key]}
                onChange={(event) => { const text = event.currentTarget.value; setDraft(old => ({ ...old, [key]: text })) }}
              />
              {installed[program] === false && (
                <p className={css.missing}>
                  <code>{program}</code> is not installed on the computer that runs bundsh. Get it from <a href={INSTALL[program].page} target="_blank" rel="noreferrer">{INSTALL[program].page}</a>, or save a PAT under Settings &gt; Git.
                </p>
              )}
              <p className={css.hint}>Sign in with <code>{`${signIn} ${example}`}</code>. {standard} is always included.</p>
            </div>
          ))}
          <div className={css.actions}>
            <Button variant="primary" size="sm" disabled={busy || !writable || !changed} onClick={() => { void save({ ...saved, ...draft }) }}>Save</Button>
            {changed && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft({}); setError(null) }}>Undo changes</Button>}
          </div>
        </>
      )}
    </div>
  )
}
