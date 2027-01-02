/** Unified Settings > Git page: General & Profiles, SSH, Accounts & tokens, GitHub/GitLab/Gitea, and Worktrees. */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import {
  CONFIG_ROUTE, GIT_NS, keyBaseName, parseHosts, PROGRAMS_ROUTE, pruneOf, PUBLIC, pullChanges, pullOf,
  signingChanges, signingOf, STATE_ROUTE, wrongValue,
  type AuthSummaryEntry, type Changes, type Installed, type Key, type ProgramsResponse, type State, type Values,
} from '../shared.ts'
import { INSTALL } from '../view.ts'
import { ask, messageOf } from './api.ts'
import { hostText } from './host-text.ts'
import { en, type Key as LocaleKey, type Translate } from './locales.ts'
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
  readonly t?: Translate
}

type Choice = readonly [value: string, label: string]

const TABS: readonly { readonly id: GitTab; readonly key: LocaleKey }[] = [
  { id: 'general', key: 'tabGeneral' },
  { id: 'ssh', key: 'tabSsh' },
  { id: 'tokens', key: 'tabTokens' },
  { id: 'forge', key: 'tabForge' },
  { id: 'worktrees', key: 'tabWorktrees' },
]

const PULL_KEYS: Record<string, LocaleKey> = {
  merge: 'pullMerge',
  rebase: 'pullRebase',
  only: 'pullOnly',
  other: 'setUpElsewhere',
}
const PRUNE_KEYS: Record<string, LocaleKey> = {
  true: 'pruneTrue',
  false: 'pruneFalse',
  other: 'setUpElsewhere',
}

const HOST_FIELDS = [
  { key: 'githubHosts', label: 'hostsGithub' as const, example: 'github.example.com', program: 'gh', signIn: 'gh auth login --hostname', product: 'GitHub', standard: PUBLIC.github },
  { key: 'gitlabHosts', label: 'hostsGitlab' as const, example: 'gitlab.example.com', program: 'glab', signIn: 'glab auth login --hostname', product: 'GitLab', standard: PUBLIC.gitlab },
  { key: 'giteaHosts', label: 'hostsGitea' as const, example: 'gitea.example.com', program: 'gt', signIn: 'gt auth login --host', product: 'Gitea', standard: PUBLIC.gitea },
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
function checkHosts(texts: HostTexts, tr: Translate): string | Record<HostKeyField, string[]> {
  const lists = { githubHosts: parseHosts(texts.githubHosts), gitlabHosts: parseHosts(texts.gitlabHosts), giteaHosts: parseHosts(texts.giteaHosts) }
  const result: Record<HostKeyField, string[]> = { githubHosts: [], gitlabHosts: [], giteaHosts: [] }
  const owner = new Map<string, string>(HOST_FIELDS.map(({ product, standard }) => [standard, product]))
  for (const { key, label, product, standard } of HOST_FIELDS) {
    const { hosts, wrong: [wrong] } = lists[key]
    if (wrong !== undefined) return tr('notHostName', { label: tr(label), wrong })
    for (const host of hosts) {
      const other = owner.get(host)
      if (other !== undefined && other !== product) return tr('hostClash', { host, other, product })
      owner.set(host, product)
    }
    result[key] = hosts.filter(host => host !== standard)
  }
  return result
}

export function GitPage({ remote, onChanged, subscribeTab, t }: Partial<PropsRuntime<'settings.section'>> & Partial<GitPageInjected> = {}) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: LocaleKey, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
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
      if (view === undefined) throw new Error(tr('noSettings'))
      revision.current = view.revision
      setWritable(settings.writable)
      setPluginSettings(pluginSettingsIn(view.value))
      setSettingsError(null)
    } catch (cause) {
      if (seq === settingsSeq.current) setSettingsError(messageOf(cause))
    }
  }, [remote, tr])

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
    settingsSeq.current++
    setSettingsBusy(true)
    setSettingsError(null)
    try {
      const view = valueOf(await remote.settings.mutate(GIT_NS, ops, revision.current))
      const next = pluginSettingsIn(view.value)
      // The change event of this write may have loaded the page already, or even something newer.
      if (revision.current === undefined || view.revision >= revision.current) {
        revision.current = view.revision
        setPluginSettings(next)
      }
      onSuccess?.(next)
    } catch (cause) {
      await loadSettings()
      setSettingsError(tr('notSaved', { reason: messageOf(cause) }))
    } finally {
      setSettingsBusy(false)
    }
  }

  const toggleWorktrees = (next: boolean): void => {
    void mutate([{ op: 'set', path: ['worktrees'], value: next }])
  }

  const toggleForge = (next: boolean): void => {
    void mutate([{ op: 'set', path: ['forge'], value: next }], () => {
      setForgeNotice(next ? tr('forgeOn') : tr('forgeOff'))
    })
  }

  const saveHosts = (texts: HostTexts): void => {
    const lists = checkHosts(texts, tr)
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
    if (!git) return <p className={css.error}>{tr('gitNotFound')}</p>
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

    const inheritedLabel = (derived: string, labels: Record<string, LocaleKey>): string => {
      if (derived === '' || !labels[derived]) return tr('notSetHere')
      return tr('notSetHereCurrent', { current: tr(labels[derived]) })
    }

    const text = (key: Key, label: LocaleKey, example: string) => (
      <div className={css.field}>
        <label className={css.label} htmlFor={`bundsh-git-${key}`}>{tr(label)}</label>
        <input
          id={`bundsh-git-${key}`}
          className={css.input}
          aria-invalid={wrong[key] !== undefined || undefined}
          aria-describedby={wrong[key] === undefined ? undefined : `bundsh-git-${key}-error`}
          value={value(key)}
          placeholder={own[key] === undefined && effective[key] !== undefined ? tr('fromOtherFile', { value: String(effective[key] ?? '') }) : example}
          autoComplete="off"
          spellCheck={false}
          disabled={busy}
          onChange={(event) => { set({ [key]: event.currentTarget.value === '' ? null : event.currentTarget.value }) }}
        />
        {wrong[key] !== undefined && <p id={`bundsh-git-${key}-error`} className={css.error}>{hostText(wrong[key], tr)}</p>}
      </div>
    )
    const menu = (id: string, label: LocaleKey, chosen: string, choices: readonly Choice[], choose: (value: string) => void, unset?: string) => (
      <div className={css.field}>
        <label className={css.label} htmlFor={`bundsh-git-${id}`}>{tr(label)}</label>
        <select id={`bundsh-git-${id}`} className={css.input} value={chosen} disabled={busy} onChange={(event) => { choose(event.currentTarget.value) }}>
          <option value="">{unset ?? tr('notSetHere')}</option>
          {choices.map(([choice, name]) => <option key={choice} value={choice}>{name}</option>)}
          {chosen === 'other' && <option value="other" disabled>{tr('setUpElsewhere')}</option>}
        </select>
      </div>
    )

    const nobody = effective['user.name'] === undefined || effective['user.email'] === undefined
    const signChoices: Choice[] = [
      ['off', tr('signOff')],
      ...keys.map((entry): Choice => {
        if (entry.source === 'agent') return [`agent:${entry.fingerprint}`, tr('signAgent', { name: entry.name })]
        if (entry.source === 'pub-only') return [`key:${keyBaseName(entry.name)}`, tr('signPubOnly', { name: entry.name })]
        return [`key:${entry.name}`, tr('signKey', { name: entry.name })]
      }),
    ]
    const inheritedPull = folder !== undefined ? inheritedLabel(pullOf(effective), PULL_KEYS) : tr('notSetHere')
    const inheritedPrune = folder !== undefined ? inheritedLabel(pruneOf(effective), PRUNE_KEYS) : tr('notSetHere')
    const pullChoices: Choice[] = [
      ['merge', tr('pullMerge')],
      ['rebase', tr('pullRebase')],
      ['only', tr('pullOnly')],
    ]

    return (
      <>
        <div className={css.field}>
          <label className={css.label} htmlFor="bundsh-git-where">{tr('appliesTo')}</label>
          <select
            id="bundsh-git-where"
            className={css.input}
            value={folder ?? ''}
            disabled={busy || changes.length > 0}
            onChange={(event) => { void loadGit(event.currentTarget.value || undefined) }}
          >
            <option value="">{tr('allRepos')}</option>
            {repositories.map(({ path, label }) => <option key={path} value={path}>{tr('onlyRepo', { label, path })}</option>)}
          </select>
          <p className={css.hint}>
            {folder === undefined ? tr('hintGlobal') : tr('hintRepo')}
            {tr('filePrefix')}
            <code>{file}</code>
            {changes.length > 0 && tr('saveBeforeSwitch')}
          </p>
        </div>

        {nobody && <p className={css.notice}>{tr('gitUnknown')}</p>}
        <div className={css.pair}>
          {text('user.name', 'fieldName', 'Ada Lovelace')}
          {text('user.email', 'fieldEmail', 'ada@example.com')}
        </div>
        <div className={css.pair}>
          {menu('pull', 'pullLabel', pullOf(current), pullChoices, (choice) => { set(pullChanges(choice, folder !== undefined)) }, inheritedPull)}
          {menu('prune', 'pruneLabel', pruneOf(current), [['true', tr('pruneTrue')], ['false', tr('pruneFalse')]], (choice) => { set({ 'fetch.prune': choice || null }) }, inheritedPrune)}
        </div>
        <div className={css.pair}>
          {menu('signing', 'signLabel', signingOf(current, keys, home), signChoices, (choice) => { set(signingChanges(choice, own, keys)) })}
          {folder === undefined && text('init.defaultbranch', 'defaultBranchLabel', 'main')}
        </div>
        <p className={css.hint}>{tr('sidebarPullHint')}</p>

        {beaten.length > 0 && <p className={css.notice}>{tr('beatenNotice', { keys: beaten.join(', ') })}</p>}
        {changes.length > 0 && (
          <div className={css.changes}>
            <p>{tr('saveWrites')}<code>{file}</code>{tr('saveWritesEnd')}</p>
            <ul>
              {changes.map(([key, wanted]) => (
                <li key={key}><code>{wanted === null ? tr('changeRemoved', { key, old: String(own[key] ?? '') }) : own[key] === undefined ? tr('changeSet', { key, value: wanted }) : tr('changeFromTo', { key, old: String(own[key]), value: wanted })}</code></li>
              ))}
            </ul>
          </div>
        )}
        <div className={css.actions}>
          <Button variant="primary" size="sm" disabled={busy || changes.length === 0 || Object.values(wrong).some(Boolean)} onClick={() => { void save() }}>{tr('save')}</Button>
          {changes.length > 0 && <Button variant="ghost" size="sm" disabled={busy} onClick={() => { setDraft({}); setError(null) }}>{tr('undoChanges')}</Button>}
        </div>
        <ProfilesSection state={loaded} t={tr} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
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
            <h3 className={css.subtitle}>{tr('forgeTitle')}</h3>
            <p className={css.hint}>
              {tr('forgeIntro1')}
              <code>change_request_read</code>
              {tr('sep')}
              <code>change_request_create</code>
              {tr('sep')}
              <code>change_request_comment</code>
              {tr('forgeIntro2')}
            </p>
          </div>
          <label className={css.check}>
            <input
              type="checkbox"
              aria-label={tr('enableForge')}
              checked={pluginSettings?.forge ?? false}
              disabled={remote === undefined || settingsBusy || !writable || pluginSettings === null}
              onChange={(event) => { toggleForge(event.currentTarget.checked) }}
            />
            <span>{pluginSettings?.forge ? tr('on') : tr('off')}</span>
          </label>
        </div>
        <div role="status" style={{ display: 'contents' }}>{forgeNotice !== null && <p className={css.ok}>{forgeNotice}</p>}</div>
      </div>

      <p className={css.hint}>{tr('hostsHint')}</p>
      <div className={css.actions}>
        <Button variant="outline" size="sm" onClick={() => { setTab('tokens') }}>{tr('manageTokens')}</Button>
      </div>
      {configuredAuth.length > 0 && (
        <div className={css.card}>
          <strong>{tr('configuredAuth')}</strong>
          {configuredAuth.map(entry => (
            <div key={`${entry.kind}:${entry.host}`} className={css.row}>
              <code>{entry.host}</code>
              {entry.hasPat && <span className={css.badge}>{entry.login ? tr('savedPatLogin', { login: entry.login }) : tr('savedPat')}</span>}
              {entry.envAllowed && <span className={css.badge}>{entry.envVar ? tr('envBadgeVar', { name: entry.envVar }) : tr('envBadge')}</span>}
            </div>
          ))}
        </div>
      )}
      {settingsError !== null && <p className={css.error} role="alert">{settingsError}</p>}
      {!writable && <p className={css.hint}>{tr('readOnly')}</p>}
      {pluginSettings !== null && (
        <>
          {HOST_FIELDS.map(({ key, label, example, program, signIn, standard }) => (
            <div key={key} className={css.field}>
              <label className={css.label} htmlFor={`${GIT_NS}-${key}`}>{tr(label)}</label>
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
                  <code>{program}</code>
                  {tr('notInstalled1')}
                  <a href={INSTALL[program].page} target="_blank" rel="noreferrer">{INSTALL[program].page}</a>
                  {tr('notInstalled2')}
                  {program === 'gt' && tr('gtExtra')}
                </p>
              )}
              <p className={css.hint}>{tr('signInWith')}<code>{`${signIn} ${example}`}</code>{tr('signInAfter')}{standard}{tr('alwaysIncluded')}</p>
            </div>
          ))}
          <div className={css.actions}>
            <Button variant="primary" size="sm" disabled={settingsBusy || !writable || !hostsChanged} onClick={() => { saveHosts({ ...pluginSettings.hosts, ...hostDraft }) }}>{tr('saveHosts')}</Button>
            {hostsChanged && <Button variant="ghost" size="sm" disabled={settingsBusy} onClick={() => { setHostDraft({}); setSettingsError(null) }}>{tr('undoChanges')}</Button>}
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
            <h3 className={css.subtitle}>{tr('worktreesTitle')}</h3>
            <p className={css.hint}>
              {tr('wtIntro1')}<code>.agents/worktrees</code>{tr('wtIntro2')}<code>enter_worktree</code>{tr('wtIntro3')}<code>exit_worktree</code>{tr('wtIntro4')}<code>dispatch_code_task</code>{tr('wtIntro5')}<code>/fork --worktree</code>{tr('wtIntro6')}
            </p>
          </div>
          <label className={css.check}>
            <input
              type="checkbox"
              aria-label={tr('enableWorktrees')}
              checked={pluginSettings?.worktrees ?? true}
              disabled={remote === undefined || settingsBusy || !writable || pluginSettings === null}
              onChange={(event) => { toggleWorktrees(event.currentTarget.checked) }}
            />
            <span>{pluginSettings?.worktrees !== false ? tr('on') : tr('off')}</span>
          </label>
        </div>
      </div>
      {settingsError !== null && <p className={css.error} role="alert">{settingsError}</p>}
      <div className={css.card}>
        <span className={css.label}>{tr('requiredPrograms')}</span>
        <div className={css.row}>
          <code>git</code>
          <span className={`${css.badge} ${installed.git === false ? css.badgeBad : installed.git === true ? css.badgeOk : ''}`}>
            {installed.git === true ? tr('found') : installed.git === false ? tr('notFound') : tr('checking')}
          </span>
          {installed.git === false && <a href="https://git-scm.com/downloads" target="_blank" rel="noreferrer" className={css.hint}>{tr('installGit')}</a>}
        </div>
        <div className={css.row}>
          <code>node</code>
          <span className={`${css.badge} ${installed.node === false ? css.badgeBad : installed.node === true ? css.badgeOk : ''}`}>
            {installed.node === true ? tr('found') : installed.node === false ? tr('notFound') : tr('checking')}
          </span>
          {installed.node === false && <a href="https://nodejs.org" target="_blank" rel="noreferrer" className={css.hint}>{tr('installNode')}</a>}
        </div>
      </div>
      <div className={css.notice}>
        <p>
          <strong>{tr('wtNeverRemoved')}</strong>
          {tr('wtNotice1')}<code>project-picker</code>{tr('wtNotice2')}<code>worktrees</code>{tr('wtNotice3')}<code>retainOnArchive: true</code>{tr('wtNotice4')}<strong>{tr('wtNewWorktree')}</strong>{tr('wtNotice5')}<code>enter_worktree</code>{tr('wtNotice6')}<code>exit_worktree</code>{tr('wtNotice7')}<code>dispatch_code_task</code>{tr('wtNotice8')}<strong>{tr('wtMenuPath')}</strong>{tr('wtNotice9')}<code>{'git worktree remove .agents/worktrees/<name>'}</code>{tr('wtNotice10')}
        </p>
      </div>
      <p className={css.hint}>
        {tr('wtHint1')}<code>project-picker</code>{tr('wtHint2')}<code>git</code>{tr('wtHint3')}<code>worktrees</code>{tr('wtHint4')}
      </p>
    </section>
  )

  /** The arrow keys, Home and End open another tab, as everywhere else. */
  const moveTab = (event: KeyboardEvent<HTMLElement>): void => {
    const at = TABS.findIndex(({ id }) => id === tab)
    const to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: TABS.length - 1 }[event.key]
    if (to === undefined) return
    event.preventDefault()
    const { id } = TABS.at(to % TABS.length)!
    setTab(id)
    event.currentTarget.querySelector<HTMLElement>(`#bundsh-git-tab-${id}`)?.focus()
  }

  const panel = (id: GitTab, content: ReactNode) => (
    <div id={`bundsh-git-panel-${id}`} role="tabpanel" aria-labelledby={`bundsh-git-tab-${id}`} className={css.panel} hidden={tab !== id}>
      {content}
    </div>
  )

  const gitBadge = state?.git === true || installed.git === true ? 'ok' : state?.git === false || installed.git === false ? 'bad' : 'wait'

  return (
    <div className={css.section}>
      <div className={css.header}>
        <h2 className={css.title}>{tr('title')}</h2>
        <div className={css.badges} aria-label={tr('statusAria')}>
          <span className={`${css.badge} ${gitBadge === 'ok' ? css.badgeOk : gitBadge === 'bad' ? css.badgeBad : ''}`}>
            {gitBadge === 'ok' ? tr('gitReady') : gitBadge === 'bad' ? tr('gitMissingBadge') : tr('gitWait')}
          </span>
          {pluginSettings !== null && (
            <>
              <span className={`${css.badge} ${pluginSettings.worktrees ? css.badgeOk : ''}`}>
                {tr('worktreesBadge', { state: pluginSettings.worktrees ? tr('on') : tr('off') })}
              </span>
              <span className={`${css.badge} ${pluginSettings.forge ? css.badgeOk : ''}`}>
                {tr('forgesBadge', { state: pluginSettings.forge ? tr('on') : tr('off') })}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Not the engine's tabs, which all have the same width: the longer names do not fit. */}
      <div className={css.tabs} role="tablist" aria-label={tr('tabsAria')} onKeyDown={moveTab}>
        {TABS.map(({ id, key }) => (
          <button
            key={id}
            id={`bundsh-git-tab-${id}`}
            type="button"
            role="tab"
            className={`${css.tab} ${tab === id ? css.tabActive : ''}`}
            aria-selected={tab === id}
            // The panel may not be there: see below.
            aria-controls={(id === 'forge' || id === 'worktrees' ? tab === id : state !== null) ? `bundsh-git-panel-${id}` : undefined}
            tabIndex={tab === id ? 0 : -1}
            onClick={() => { setTab(id) }}
          >
            {tr(key)}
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
            ? <SshSection state={state} t={tr} onChange={(more) => { setState(now => now && { ...now, ...more }) }} />
            : <p className={css.error}>{tr('gitNotFound')}</p>)}
          {panel('tokens', <TokenSection
            state={state}
            t={tr}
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
