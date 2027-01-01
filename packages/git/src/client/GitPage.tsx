/** Unified Settings > Git page: General & Profiles, SSH, Accounts & tokens, GitHub/GitLab/Gitea, and Worktrees. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  CONFIG_ROUTE, GIT_NS, keyBaseName, parseHosts, PROGRAMS_ROUTE, pruneOf, PUBLIC, pullChanges, pullOf,
  signingChanges, signingOf, STATE_ROUTE, wrongValue,
  type AuthSummaryEntry, type Changes, type Installed, type Key, type ProgramsResponse, type State, type Values,
} from '../shared.ts'
import { INSTALL } from '../view.ts'
import { ask, messageOf } from './api.ts'
import { ProfilesSection } from './ProfilesSection.tsx'
import { SshSection } from './SshSection.tsx'
import { TokenSection } from './TokenSection.tsx'
import css from './GitPage.module.css'

export type GitTab = 'general' | 'ssh' | 'tokens' | 'forge' | 'worktrees'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
type Op = { op: 'set'; path: string[]; value: unknown } | { op: 'unset'; path: string[] }
interface View { readonly ns: string; readonly value: unknown; readonly revision: number }

export interface GitRemote {
  settings: {
    describe(): Promise<Result<{ writable: boolean; namespaces: readonly View[] }>>
    mutate(ns: string, ops: Op[], revision: number | undefined): Promise<Result<View>>
  }
}

export interface GitPageInjected {
  readonly remote?: GitRemote
  readonly onChanged?: (listener: () => void) => () => void
  readonly subscribeTab?: (listener: (tab: GitTab) => void) => () => void
}

type Choice = readonly [value: string, label: string]

const TABS: readonly { readonly id: GitTab; readonly label: string }[] = [
  { id: 'general', label: 'General' },
  { id: 'ssh', label: 'SSH' },
  { id: 'tokens', label: 'Accounts & tokens' },
  { id: 'forge', label: 'GitHub, GitLab & Gitea' },
  { id: 'worktrees', label: 'Worktrees' },
]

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

const HOST_FIELDS = [
  { key: 'githubHosts', label: 'GitHub Enterprise hosts', example: 'github.example.com', program: 'gh', signIn: 'gh auth login --hostname', product: 'GitHub', standard: PUBLIC.github },
  { key: 'gitlabHosts', label: 'Self-managed GitLab hosts', example: 'gitlab.example.com', program: 'glab', signIn: 'glab auth login --hostname', product: 'GitLab', standard: PUBLIC.gitlab },
  { key: 'giteaHosts', label: 'Gitea hosts', example: 'gitea.example.com', program: 'gt', signIn: 'gt auth login --host', product: 'Gitea', standard: PUBLIC.gitea },
] as const
type HostKeyField = (typeof HOST_FIELDS)[number]['key']
type HostTexts = Record<HostKeyField, string>

interface PluginSettings {
  readonly worktrees: boolean
  readonly forge: boolean
  readonly hosts: HostTexts
}

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}

function pluginSettingsIn(value: unknown): PluginSettings {
  const obj = (value ?? {}) as Record<string, unknown>
  const list = (key: HostKeyField): string => {
    const hosts = obj[key]
    return Array.isArray(hosts) ? hosts.join('\n') : ''
  }
  return {
    worktrees: typeof obj.worktrees === 'boolean' ? obj.worktrees : true,
    forge: typeof obj.forge === 'boolean' ? obj.forge : false,
    hosts: { githubHosts: list('githubHosts'), gitlabHosts: list('gitlabHosts'), giteaHosts: list('giteaHosts') },
  }
}

/** Says what is wrong, or gives the lists to save. */
function checkHosts(texts: HostTexts): string | Record<HostKeyField, string[]> {
  const lists = { githubHosts: parseHosts(texts.githubHosts), gitlabHosts: parseHosts(texts.gitlabHosts), giteaHosts: parseHosts(texts.giteaHosts) }
  const result: Record<HostKeyField, string[]> = { githubHosts: [], gitlabHosts: [], giteaHosts: [] }
  const owner = new Map<string, string>(HOST_FIELDS.map(({ product, standard }) => [standard, product]))
  for (const { key, label, product, standard } of HOST_FIELDS) {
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

export function GitPage({ remote, onChanged, subscribeTab }: Partial<PropsRuntime<'settings.section'>> & GitPageInjected = {}) {
  const [tab, setTab] = useState<GitTab>('general')
  const [folder, setFolder] = useState<string | undefined>(undefined)
  const [state, setState] = useState<State | null>(null)
  const [draft, setDraft] = useState<Changes>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Engine settings for Worktrees & Forge (volatile).
  const [pluginSettings, setPluginSettings] = useState<PluginSettings | null>(null)
  const [hostDraft, setHostDraft] = useState<Partial<HostTexts>>({})
  const [writable, setWritable] = useState(true)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsBusy, setSettingsBusy] = useState(false)
  const [forgeNotice, setForgeNotice] = useState<string | null>(null)
  const revision = useRef<number | undefined>(undefined)

  // Installed program status & configured auth summary.
  const [installed, setInstalled] = useState<Partial<Installed & { git: boolean; node: boolean }>>({})
  const [authSummary, setAuthSummary] = useState<readonly AuthSummaryEntry[]>([])

  useEffect(() => subscribeTab?.((next) => { setTab(next) }), [subscribeTab])

  const gitSeq = useRef(0)
  const settingsSeq = useRef(0)
  const programsSeq = useRef(0)

  const loadGit = useCallback(async (of: string | undefined): Promise<void> => {
    const seq = ++gitSeq.current
    setBusy(true)
    try {
      const next = await ask<State>(of === undefined ? STATE_ROUTE : `${STATE_ROUTE}?folder=${encodeURIComponent(of)}`)
      if (seq !== gitSeq.current) return
      setState(next)
      setFolder(of)
      setDraft({})
      setError(null)
    } catch (cause) {
      if (seq === gitSeq.current) setError(messageOf(cause))
    } finally {
      if (seq === gitSeq.current) setBusy(false)
    }
  }, [])

  const loadSettings = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    const seq = ++settingsSeq.current
    try {
      const settings = valueOf(await remote.settings.describe())
      if (seq !== settingsSeq.current) return
      const view = settings.namespaces.find(({ ns }) => ns === GIT_NS)
      if (view === undefined) throw new Error('The engine has no settings for this plugin')
      revision.current = view.revision
      setWritable(settings.writable)
      setPluginSettings(pluginSettingsIn(view.value))
      setSettingsError(null)
    } catch (cause) {
      if (seq === settingsSeq.current) setSettingsError(messageOf(cause))
    }
  }, [remote])

  const loadPrograms = useCallback(async (): Promise<void> => {
    const seq = ++programsSeq.current
    try {
      const response = await fetch(PROGRAMS_ROUTE, { credentials: 'same-origin' })
      if (!response.ok || seq !== programsSeq.current) return
      const data = await response.json() as ProgramsResponse
      if (seq !== programsSeq.current) return
      setInstalled({ git: data.git, node: data.node, gh: data.gh, glab: data.glab, gt: data.gt })
      setAuthSummary(data.authSummary ?? [])
    } catch {
      /* Without an answer the page says nothing about them. */
    }
  }, [])

  /** Reads the hosts again after the list changed, and leaves what the user typed alone. */
  const refreshHosts = useCallback(async (): Promise<void> => {
    const { knownHosts } = await ask<Partial<State>>(STATE_ROUTE).catch((): Partial<State> => ({}))
    if (knownHosts !== undefined) setState(now => now && { ...now, knownHosts })
  }, [])

  useEffect(() => {
    void loadGit(undefined)
    void loadPrograms()
  }, [loadGit, loadPrograms])

  useEffect(() => {
    if (remote === undefined) return
    void loadSettings()
    return onChanged?.(() => { void loadSettings() })
  }, [remote, onChanged, loadSettings])

  const mutate = async (ops: Op[], onSuccess?: (next: PluginSettings) => void): Promise<void> => {
    if (remote === undefined) return
    const seq = ++settingsSeq.current
    setSettingsBusy(true)
    setSettingsError(null)
    try {
      const view = valueOf(await remote.settings.mutate(GIT_NS, ops, revision.current))
      if (seq !== settingsSeq.current) return
      revision.current = view.revision
      const next = pluginSettingsIn(view.value)
      setPluginSettings(next)
      onSuccess?.(next)
    } catch (cause) {
      await loadSettings()
      setSettingsError(`Not saved: ${messageOf(cause)}`)
    } finally {
      setSettingsBusy(false)
    }
  }

  const toggleWorktrees = (next: boolean): void => {
    void mutate([{ op: 'set', path: ['worktrees'], value: next }])
  }

  const toggleForge = (next: boolean): void => {
    void mutate([{ op: 'set', path: ['forge'], value: next }], () => {
      setForgeNotice(next
        ? 'GitHub, GitLab & Gitea is enabled. Reload the page if the Code review tab or session panel does not appear yet.'
        : 'GitHub, GitLab & Gitea is disabled. Reload the page to remove its panels.')
    })
  }

  const saveHosts = (texts: HostTexts): void => {
    const lists = checkHosts(texts)
    if (typeof lists === 'string') {
      setSettingsError(lists)
      return
    }
    const ops = HOST_FIELDS.map(({ key }): Op => lists[key].length === 0 ? { op: 'unset', path: [key] } : { op: 'set', path: [key], value: lists[key] })
    void mutate(ops, () => {
      setHostDraft({})
      void loadPrograms()
      void refreshHosts()
    })
  }

  const general = (loaded: State) => {
    const { git, own, effective, file, keys, repositories, home } = loaded
    if (!git) return <p className={css.error}>Git was not found. Install it, then restart bundsh.</p>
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

    const nobody = effective['user.name'] === undefined || effective['user.email'] === undefined
    const signChoices: Choice[] = [
      ['off', 'No'],
      ...keys.map((entry): Choice => {
        if (entry.source === 'agent') return [`agent:${entry.fingerprint}`, `With ssh-agent key ${entry.name}`]
        if (entry.source === 'pub-only') return [`key:${keyBaseName(entry.name)}`, `With public key ${entry.name} (agent/hardware)`]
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
            onChange={(event) => { void loadGit(event.currentTarget.value || undefined) }}
          >
            <option value="">All repositories</option>
            {repositories.map(({ path, label }) => <option key={path} value={path}>{`Only ${label} (${path})`}</option>)}
          </select>
          <p className={css.hint}>
            {folder === undefined ? 'Git in your terminal and the agent use these too.' : 'These win over those for all repositories.'}
            {' File: '}
            <code>{file}</code>
            {changes.length > 0 && '. Save or undo changes before you switch.'}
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
          {changes.length > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft({}); setError(null) }}>Undo changes</Button>}
        </div>
        <ProfilesSection state={loaded} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
      </>
    )
  }

  const hostsChanged = pluginSettings !== null && HOST_FIELDS.some(({ key }) => hostDraft[key] !== undefined && hostDraft[key] !== pluginSettings.hosts[key])
  const configuredAuth = authSummary.filter(entry => entry.hasPat || (entry.envAllowed && entry.envVar !== undefined))

  const forgePanel = () => (
    <section className={css.partTop}>
      <div className={css.card}>
        <div className={css.toggleRow}>
          <div className={css.grow}>
            <h3 className={css.subtitle}>GitHub, GitLab &amp; Gitea</h3>
            <p className={css.hint}>
              Follow, review and merge pull requests on GitHub and Gitea and merge requests on GitLab beside the chat, with checks, the composer label, Fix button, and agent tools (<code>change_request_read</code>, <code>change_request_create</code>, <code>change_request_comment</code>).
              Off by default so launching bundsh makes no outbound network requests.
            </p>
          </div>
          <label className={css.check}>
            <input
              type="checkbox"
              aria-label="Enable GitHub, GitLab & Gitea"
              checked={pluginSettings?.forge ?? false}
              disabled={remote === undefined || settingsBusy || !writable || pluginSettings === null}
              onChange={(event) => { toggleForge(event.currentTarget.checked) }}
            />
            <span>{pluginSettings?.forge ? 'On' : 'Off'}</span>
          </label>
        </div>
        {forgeNotice !== null && <p className={css.ok} role="status">{forgeNotice}</p>}
      </div>

      <p className={css.hint}>
        github.com, gitlab.com and gitea.com work without extra host settings. Add self-managed or enterprise hosts below, one per line.
      </p>
      <div className={css.actions}>
        <Button variant="outline" size="sm" onClick={() => { setTab('tokens') }}>Manage tokens, SSH keys &amp; Git profiles</Button>
      </div>
      {configuredAuth.length > 0 && (
        <div className={css.card}>
          <strong>Configured bundsh auth</strong>
          {configuredAuth.map(entry => (
            <div key={`${entry.kind}:${entry.host}`} className={css.row}>
              <code>{entry.host}</code>
              {entry.hasPat && <span className={css.badge}>{`Saved PAT${entry.login ? ` (@${entry.login})` : ''}`}</span>}
              {entry.envAllowed && <span className={css.badge}>{`Environment${entry.envVar ? ` (${entry.envVar})` : ''}`}</span>}
            </div>
          ))}
        </div>
      )}
      {settingsError !== null && <p className={css.error} role="alert">{settingsError}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}
      {pluginSettings !== null && (
        <>
          {HOST_FIELDS.map(({ key, label, example, program, signIn, standard }) => (
            <div key={key} className={css.field}>
              <label className={css.label} htmlFor={`${GIT_NS}-${key}`}>{label}</label>
              <textarea
                id={`${GIT_NS}-${key}`}
                className={css.textarea}
                rows={3}
                spellCheck={false}
                placeholder={example}
                readOnly={settingsBusy || !writable}
                value={hostDraft[key] ?? pluginSettings.hosts[key]}
                onChange={(event) => { const text = event.currentTarget.value; setHostDraft(old => ({ ...old, [key]: text })) }}
              />
              {installed[program] === false && (
                <p className={css.warnBox}>
                  <code>{program}</code> is not installed on the computer that runs bundsh. Get it from <a href={INSTALL[program].page} target="_blank" rel="noreferrer">{INSTALL[program].page}</a>, then restart bundsh.{program === 'gt' && ' Or save a token for it under Accounts & tokens.'}
                </p>
              )}
              <p className={css.hint}>Sign in with <code>{`${signIn} ${example}`}</code>. {standard} is always included.</p>
            </div>
          ))}
          <div className={css.actions}>
            <Button variant="primary" size="sm" disabled={settingsBusy || !writable || !hostsChanged} onClick={() => { saveHosts({ ...pluginSettings.hosts, ...hostDraft }) }}>Save hosts</Button>
            {hostsChanged && <Button variant="ghost" size="sm" disabled={settingsBusy} onClick={() => { setHostDraft({}); setSettingsError(null) }}>Undo changes</Button>}
          </div>
        </>
      )}
    </section>
  )

  const worktreesPanel = () => (
    <section className={css.partTop}>
      <div className={css.card}>
        <div className={css.toggleRow}>
          <div className={css.grow}>
            <h3 className={css.subtitle}>Git worktrees</h3>
            <p className={css.hint}>
              Lets the agent work in an isolated checkout under <code>.agents/worktrees</code> on its own branch, using <code>enter_worktree</code> and <code>exit_worktree</code>. <code>dispatch_code_task</code> then uses one without being asked. <code>/fork --worktree</code> and Inbox runs work without this switch.
            </p>
          </div>
          <label className={css.check}>
            <input
              type="checkbox"
              aria-label="Enable Git worktrees"
              checked={pluginSettings?.worktrees ?? true}
              disabled={remote === undefined || settingsBusy || !writable || pluginSettings === null}
              onChange={(event) => { toggleWorktrees(event.currentTarget.checked) }}
            />
            <span>{pluginSettings?.worktrees !== false ? 'On' : 'Off'}</span>
          </label>
        </div>
      </div>
      {settingsError !== null && <p className={css.error} role="alert">{settingsError}</p>}
      <div className={css.card}>
        <span className={css.label}>Required programs</span>
        <div className={css.row}>
          <code>git</code>
          <span className={`${css.badge} ${installed.git === false ? css.badgeBad : installed.git === true ? css.badgeOk : ''}`}>
            {installed.git === true ? 'Found' : installed.git === false ? 'Not found' : 'Checking…'}
          </span>
          {installed.git === false && <a href="https://git-scm.com/downloads" target="_blank" rel="noreferrer" className={css.hint}>Install Git 2.34+</a>}
        </div>
        <div className={css.row}>
          <code>node</code>
          <span className={`${css.badge} ${installed.node === false ? css.badgeBad : installed.node === true ? css.badgeOk : ''}`}>
            {installed.node === true ? 'Found' : installed.node === false ? 'Not found' : 'Checking…'}
          </span>
          {installed.node === false && <a href="https://nodejs.org" target="_blank" rel="noreferrer" className={css.hint}>Install Node.js</a>}
        </div>
      </div>
      <div className={css.notice}>
        <p><strong>Worktrees are never removed automatically.</strong> The <code>project-picker</code> plugin provides the safe <code>worktrees</code> service (with <code>retainOnArchive: true</code>) and the <strong>New worktree</strong> checkbox. This toggle controls whether the agent gets <code>enter_worktree</code> and <code>exit_worktree</code> (and whether <code>dispatch_code_task</code> creates a worktree unasked). Remove finished worktrees from the sidebar&apos;s Git tab (<strong>⋯ &gt; Worktree &gt; Remove this worktree</strong>) or with <code>git worktree remove .agents/worktrees/&lt;name&gt;</code>.</p>
      </div>
      <p className={css.hint}>
        Do not enable the engine&apos;s built-in &ldquo;Git worktrees&rdquo; or &ldquo;Change requests &amp; worktrees&rdquo; plugins alongside <code>project-picker</code> and <code>git</code>: they turn archive cleanup back on and clash with the <code>worktrees</code> service.
      </p>
    </section>
  )

  const panel = (id: GitTab, content: ReactNode) => (
    <div id={`bundsh-git-panel-${id}`} role="tabpanel" aria-labelledby={`bundsh-git-tab-${id}`} className={css.panel} hidden={tab !== id}>
      {content}
    </div>
  )

  const gitBadge = state?.git === true || installed.git === true ? 'ok' : state?.git === false || installed.git === false ? 'bad' : 'wait'

  return (
    <div className={css.section}>
      <div className={css.header}>
        <h2 className={css.title}>Git</h2>
        <div className={css.badges} aria-label="Git feature status">
          <span className={`${css.badge} ${gitBadge === 'ok' ? css.badgeOk : gitBadge === 'bad' ? css.badgeBad : ''}`}>
            {gitBadge === 'ok' ? 'Git ready' : gitBadge === 'bad' ? 'Git missing' : 'Git…'}
          </span>
          {pluginSettings !== null && (
            <>
              <span className={`${css.badge} ${pluginSettings.worktrees ? css.badgeOk : ''}`}>
                {`Worktrees: ${pluginSettings.worktrees ? 'On' : 'Off'}`}
              </span>
              <span className={`${css.badge} ${pluginSettings.forge ? css.badgeOk : ''}`}>
                {`Forges: ${pluginSettings.forge ? 'On' : 'Off'}`}
              </span>
            </>
          )}
        </div>
      </div>

      <div className={css.tabs} role="tablist" aria-label="Git settings sections">
        {TABS.map(({ id, label }) => (
          <button
            key={id}
            id={`bundsh-git-tab-${id}`}
            type="button"
            role="tab"
            className={`${css.tab} ${tab === id ? css.tabActive : ''}`}
            aria-selected={tab === id}
            aria-controls={`bundsh-git-panel-${id}`}
            onClick={() => { setTab(id) }}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Without the settings of Git the other two have nothing to show. */}
      {error !== null && (tab === 'general' || (state === null && (tab === 'ssh' || tab === 'tokens'))) && <p className={css.error} role="alert">{error}</p>}

      {/* These three keep what the user typed in fields of their own, so they stay when another tab is open. */}
      {state !== null && (
        <>
          {panel('general', general(state))}
          {panel('ssh', state.git
            ? <SshSection state={state} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
            : <p className={css.error}>Git was not found. Install it, then restart bundsh.</p>)}
          {panel('tokens', <TokenSection
            state={state}
            onChange={(more) => {
              setState(now => now && { ...now, ...more })
              void loadPrograms()
            }}
          />)}
        </>
      )}
      {tab === 'forge' && panel('forge', forgePanel())}
      {tab === 'worktrees' && panel('worktrees', worktreesPanel())}
    </div>
  )
}
