/** Settings > GitHub & GitLab: hosts other than github.com and gitlab.com. */
import { useCallback, useEffect, useRef, useState } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { FORGE_NS, parseHosts, PUBLIC } from '../shared.ts'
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
}

const FIELDS = [
  { key: 'githubHosts', label: 'GitHub Enterprise hosts', example: 'github.example.com', command: 'gh', standard: PUBLIC.github },
  { key: 'gitlabHosts', label: 'Self-managed GitLab hosts', example: 'gitlab.example.com', command: 'glab', standard: PUBLIC.gitlab },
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
  return { githubHosts: list('githubHosts'), gitlabHosts: list('gitlabHosts') }
}

/** Says what is wrong, or gives the lists to save. */
function check(texts: Texts): string | Record<Key, string[]> {
  const lists = { githubHosts: parseHosts(texts.githubHosts), gitlabHosts: parseHosts(texts.gitlabHosts) }
  for (const { key, label } of FIELDS) {
    const [wrong] = lists[key].wrong
    if (wrong !== undefined) return `${label}: "${wrong}" is not a host name.`
  }
  const github = lists.githubHosts.hosts.filter(host => host !== PUBLIC.github)
  const gitlab = lists.gitlabHosts.hosts.filter(host => host !== PUBLIC.gitlab)
  const both = [PUBLIC.github, ...github].find(host => gitlab.includes(host)) ?? github.find(host => host === PUBLIC.gitlab)
  return both === undefined ? { githubHosts: github, gitlabHosts: gitlab } : `${both} cannot be a GitHub and a GitLab host.`
}

export function HostsPage({ remote, onChanged }: PropsRuntime<'settings.section'> & Partial<HostsPageInjected>) {
  const [saved, setSaved] = useState<Texts | null>(null)
  /** What the user has typed since. Not set without a change, so that the fields follow what is saved elsewhere. */
  const [draft, setDraft] = useState<Partial<Texts>>({})
  const [writable, setWritable] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const revision = useRef<number | undefined>(undefined)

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

  return (
    <div className={css.section}>
      <h2 className={css.title}>GitHub &amp; GitLab</h2>
      <p className={css.intro}>
        github.com and gitlab.com work without settings. Add the hosts of your company here, one on each line, and sign in to each in a terminal.
        bundsh uses the sign-in of <code>gh</code> and <code>glab</code>, and stores no token.
      </p>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}
      {saved !== null && (
        <>
          {FIELDS.map(({ key, label, example, command, standard }) => (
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
              <p className={css.hint}>Sign in with <code>{`${command} auth login --hostname ${example}`}</code>. {standard} is always included.</p>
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
