/** Settings > Git. Nothing is written before the user has seen the change and pressed a button. */
import { useCallback, useEffect, useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  CONFIG_ROUTE, STATE_ROUTE, pruneOf, pullChanges, pullOf, signingChanges, signingOf, wrongValue,
  type Changes, type Key, type State, type Values,
} from '../shared.ts'
import { ask, messageOf } from './api.ts'
import { ProfilesSection } from './ProfilesSection.tsx'
import { SshSection } from './SshSection.tsx'
import { TokenSection } from './TokenSection.tsx'
import css from './GitPage.module.css'

type Choice = readonly [value: string, label: string]

const PULL_LABELS: Record<string, string> = {
  merge: 'Merge',
  rebase: 'Rebase my commits',
  only: 'Stop if both sides have new commits',
  other: 'Set up elsewhere',
}
const PRUNE_LABELS: Record<string, string> = {
  true: 'Forget them on fetch',
  false: 'Keep them in the list',
  other: 'Set up elsewhere',
}
const PULL_CHOICES: readonly Choice[] = [
  ['merge', 'Merge'],
  ['rebase', 'Rebase my commits'],
  ['only', 'Stop if both sides have new commits'],
]

export function GitPage() {
  const [folder, setFolder] = useState<string | undefined>(undefined)
  const [state, setState] = useState<State | null>(null)
  const [draft, setDraft] = useState<Changes>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(async (of: string | undefined): Promise<void> => {
    // Until the answer is here, nothing can be typed that it would replace, and no other one can overtake it.
    setBusy(true)
    try {
      setState(await ask<State>(of === undefined ? STATE_ROUTE : `${STATE_ROUTE}?folder=${encodeURIComponent(of)}`))
      setFolder(of)
      setDraft({})
      setError(null)
    } catch (cause) {
      setError(messageOf(cause))
    } finally {
      setBusy(false)
    }
  }, [])
  useEffect(() => { void load(undefined) }, [load])

  const page = ({ git, own, effective, file, keys, repositories, home }: State) => {
    const now = { ...own, ...draft }
    const value = (key: Key): string => now[key] ?? ''
    const changes = (Object.entries(draft) as [Key, string | null][]).filter(([key, wanted]) => wanted !== (own[key] ?? null))
    const wrong = Object.fromEntries(changes.flatMap(([key, wanted]) => wanted === null ? [] : [[key, wrongValue(key, wanted)]])) as Partial<Record<Key, string>>
    const beaten = (Object.keys(own) as Key[]).filter(key => effective[key] !== own[key])
    const set = (more: Changes): void => { setDraft({ ...draft, ...more }) }
    const current = Object.fromEntries(Object.entries(now).filter(([, entry]) => entry !== null)) as Values

    const save = async (): Promise<void> => {
      setBusy(true)
      setError(null)
      try {
        setState(await ask<State>(CONFIG_ROUTE, {
          folder, file, changes: Object.fromEntries(changes), seen: Object.fromEntries(changes.flatMap(([key]) => own[key] === undefined ? [] : [[key, own[key]]])),
        }))
        setDraft({})
      } catch (cause) {
        // The draft stays, but over what is in the file now.
        const fresh = await ask<State>(folder === undefined ? STATE_ROUTE : `${STATE_ROUTE}?folder=${encodeURIComponent(folder)}`).catch(() => null)
        if (fresh !== null) setState(fresh)
        setError(messageOf(cause))
      } finally {
        setBusy(false)
      }
    }

    const inheritedLabel = (derived: string, labels: Record<string, string>): string => {
      if (derived === '' || !labels[derived]) return 'Not set here'
      return `Not set here (currently: ${labels[derived]})`
    }

    const text = (key: Key, label: string, example: string) => (
      <div className={css.field}>
        <label className={css.label} htmlFor={`bundsh-git-${key}`}>{label}</label>
        <input
          id={`bundsh-git-${key}`}
          className={css.input}
          value={value(key)}
          placeholder={own[key] === undefined && effective[key] !== undefined ? `${effective[key]} (from another file)` : example}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => { set({ [key]: event.currentTarget.value === '' ? null : event.currentTarget.value }) }}
        />
        {wrong[key] !== undefined && <p className={css.error}>{wrong[key]}</p>}
      </div>
    )
    const menu = (id: string, label: string, chosen: string, choices: readonly Choice[], choose: (value: string) => void, unset = 'Not set here') => (
      <div className={css.field}>
        <label className={css.label} htmlFor={`bundsh-git-${id}`}>{label}</label>
        <select id={`bundsh-git-${id}`} className={css.input} value={chosen} disabled={busy} onChange={(event) => { choose(event.currentTarget.value) }}>
          <option value="">{unset}</option>
          {choices.map(([choice, name]) => <option key={choice} value={choice}>{name}</option>)}
          {chosen === 'other' && <option value="other" disabled>Set up elsewhere</option>}
        </select>
      </div>
    )

    if (!git) return <p className={css.error}>Git was not found. Install it, then restart bundsh.</p>
    const nobody = effective['user.name'] === undefined || effective['user.email'] === undefined
    const signChoices: Choice[] = [
      ['off', 'No'],
      ...keys.map((entry): Choice => {
        if (entry.source === 'agent') return [`agent:${entry.fingerprint}`, `With ssh-agent key ${entry.name}`]
        if (entry.source === 'pub-only') return [`key:${entry.name.replace(/\.pub$/u, '')}`, `With public key ${entry.name} (agent/hardware)`]
        return [`key:${entry.name}`, `With the SSH key ${entry.name}`]
      }),
    ]
    const inheritedPull = folder !== undefined ? inheritedLabel(pullOf(effective), PULL_LABELS) : 'Not set here'
    const inheritedPrune = folder !== undefined ? inheritedLabel(pruneOf(effective), PRUNE_LABELS) : 'Not set here'

    return (
      <>
        <div className={css.field}>
          <label className={css.label} htmlFor="bundsh-git-where">Applies to</label>
          <select
            id="bundsh-git-where"
            className={css.input}
            value={folder ?? ''}
            disabled={busy || changes.length > 0}
            onChange={(event) => { void load(event.currentTarget.value || undefined) }}
          >
            <option value="">All repositories</option>
            {repositories.map(({ path, label }) => <option key={path} value={path}>{`Only ${label} (${path})`}</option>)}
          </select>
          <p className={css.hint}>
            {folder === undefined ? 'Git in your terminal and the agent use these too.' : 'These win over those for all repositories.'}
            {' File: '}
            <code>{file}</code>
            {changes.length > 0 && ' — Save or undo changes before switching scope.'}
          </p>
        </div>

        {nobody && <p className={css.notice}>Git does not know who you are. Without a name and an email, it can make them up from your login and the name of this computer, and everyone who gets your commits sees that.</p>}
        <div className={css.pair}>
          {text('user.name', 'Name', 'Ada Lovelace')}
          {text('user.email', 'Email', 'ada@example.com')}
        </div>
        <div className={css.pair}>
          {menu('pull', 'When you pull', pullOf(current), PULL_CHOICES, (choice) => { set(pullChanges(choice, folder !== undefined)) }, inheritedPull)}
          {menu('prune', 'Branches deleted on the server', pruneOf(current), [['true', 'Forget them on fetch'], ['false', 'Keep them in the list']], (choice) => { set({ 'fetch.prune': choice || null }) }, inheritedPrune)}
        </div>
        <div className={css.pair}>
          {menu('signing', 'Sign commits', signingOf(current, keys, home), signChoices, (choice) => { set(signingChanges(choice, own, keys)) })}
          {folder === undefined && text('init.defaultbranch', 'First branch of a new repository', 'main')}
        </div>
        <p className={css.hint}>The sidebar&apos;s Pull button always stops if both sides have new commits, whatever you choose here. To show signed commits as verified, add the key to your account as a signing key.</p>

        {beaten.length > 0 && <p className={css.notice}>{`Another file has other values for ${beaten.join(', ')}, and Git uses those.`}</p>}
        {changes.length > 0 && (
          <div className={css.changes} role="status">
            <p>Save writes this to <code>{file}</code>:</p>
            <ul>
              {changes.map(([key, wanted]) => (
                <li key={key}><code>{wanted === null ? `${key}: ${own[key]} → removed` : own[key] === undefined ? `${key}: ${wanted}` : `${key}: ${own[key]} → ${wanted}`}</code></li>
              ))}
            </ul>
          </div>
        )}
        <div className={css.actions}>
          <Button variant="primary" size="sm" disabled={busy || changes.length === 0 || Object.values(wrong).some(Boolean)} onClick={() => { void save() }}>Save</Button>
          {changes.length > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft({}) }}>Undo changes</Button>}
        </div>
      </>
    )
  }

  return (
    <div className={css.section}>
      <h2 className={css.title}>Git</h2>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {state !== null && page(state)}
      {state !== null && state.git && (
        <>
          <ProfilesSection state={state} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
          <SshSection state={state} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
          <TokenSection state={state} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
        </>
      )}
    </div>
  )
}
