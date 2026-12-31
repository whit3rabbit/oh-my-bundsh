/** What the page and the engine half both know. Runs in the browser too. */

export const GIT_NS = 'bundsh-git'

export const STATE_ROUTE = '/api/bundsh-git/state'
export const CONFIG_ROUTE = '/api/bundsh-git/config'
export const KEY_ROUTE = '/api/bundsh-git/key'
export const HOSTS_ROUTE = '/api/bundsh-git/hosts'
export const TEST_ROUTE = '/api/bundsh-git/test'
export const TOKEN_ROUTE = '/api/bundsh-git/token'
export const PROFILE_SAVE_ROUTE = '/api/bundsh-git/profile/save'
export const PROFILE_DELETE_ROUTE = '/api/bundsh-git/profile/delete'
export const AUTH_STATUS_ROUTE = '/api/bundsh-git/auth/status'
export const AUTH_PAT_ROUTE = '/api/bundsh-git/auth/pat'
export const AUTH_ENV_ROUTE = '/api/bundsh-git/auth/env'
export const AUTH_LOGOUT_ROUTE = '/api/bundsh-git/auth/logout'

/** Which programs are installed, and which hosts have a token of Settings > Git. */
export const PROGRAMS_ROUTE = '/api/bundsh-git/programs'
export const PROGRAMS = ['gh', 'glab', 'gt'] as const
export type Installed = Record<(typeof PROGRAMS)[number], boolean>

export interface AuthSummaryEntry {
  readonly kind: ForgeKind
  readonly host: string
  readonly hasPat: boolean
  readonly login?: string
  readonly envVar?: string
  readonly envAllowed: boolean
}
export interface ProgramsResponse extends Installed {
  readonly git: boolean
  readonly node: boolean
  readonly authSummary: readonly AuthSummaryEntry[]
}

/** A host name with an optional port, as the engine's forge providers accept it. */
export const FORGE_HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d+)?$/iu

export const PUBLIC = { github: 'github.com', gitlab: 'gitlab.com', gitea: 'gitea.com' } as const

export interface Hosts {
  readonly github: readonly string[]
  readonly gitlab: readonly string[]
  readonly gitea: readonly string[]
}

/** What each forge provider serves. A host has one provider, or the engine refuses the later list. */
export function served({ github, gitlab, gitea }: Hosts): Hosts {
  const clean = (hosts: readonly string[], taken: readonly string[]): string[] =>
    [...new Set(hosts.map(host => host.toLowerCase()))].filter(host => !taken.includes(host))
  const first = clean([PUBLIC.github, ...github], [PUBLIC.gitlab, PUBLIC.gitea])
  const second = clean([PUBLIC.gitlab, ...gitlab], [...first, PUBLIC.gitea])
  return { github: first, gitlab: second, gitea: clean([PUBLIC.gitea, ...gitea], [...first, ...second]) }
}

/** Reads what the user typed: names between spaces, commas or lines. An address is cut down to its host. */
export function parseHosts(text: string): { hosts: string[]; wrong: string[] } {
  const names = text.split(/[\s,]+/u).filter(Boolean).map(name => name.replace(/^https?:\/\//iu, '').replace(/\/.*$/u, '').toLowerCase())
  return { hosts: [...new Set(names.filter(name => FORGE_HOST.test(name)))], wrong: names.filter(name => !FORGE_HOST.test(name)) }
}

/** The settings of Git that the page may write. No other: some of the rest name programs that Git starts. */
export const KEYS = [
  'user.name', 'user.email', 'init.defaultbranch', 'pull.rebase', 'pull.ff', 'fetch.prune', 'gpg.format', 'user.signingkey', 'commit.gpgsign',
] as const
export type Key = typeof KEYS[number]
export type Values = Partial<Record<Key, string>>
/** `null` removes a setting. */
export type Changes = Partial<Record<Key, string | null>>

/** Parse Git's boolean syntax: true/yes/on/1, false/no/off/0 (case-insensitive). */
export function parseBool(value: string | undefined): boolean | 'other' | undefined {
  if (value === undefined) return undefined
  const lower = value.toLowerCase()
  if (lower === 'true' || lower === 'yes' || lower === 'on' || lower === '1') return true
  if (lower === 'false' || lower === 'no' || lower === 'off' || lower === '0') return false
  return 'other'
}

/** What a choice for "When you pull" writes. */
export function pullChanges(choice: string, repository: boolean): Changes {
  if (choice === 'only') return { 'pull.rebase': null, 'pull.ff': 'only' }
  if (choice === '') return { 'pull.rebase': null, 'pull.ff': null }
  // In a repository, `only` of the user's file would still stop the pull. `true` is what Git does without the setting.
  return { 'pull.rebase': choice === 'rebase' ? 'true' : 'false', 'pull.ff': repository ? 'true' : null }
}

/** What the pull menu shows for the settings behind it. */
export function pullOf(values: Values): string {
  const ff = values['pull.ff']?.toLowerCase()
  if (ff === 'false') return 'other'
  const rebase = parseBool(values['pull.rebase'])
  if (ff === 'only') return rebase === true ? 'other' : 'only'
  if (rebase === true) return 'rebase'
  if (rebase === false) return 'merge'
  return rebase === 'other' ? 'other' : ''
}

/** What the prune menu shows for the setting behind it. */
export function pruneOf(values: Values): string {
  const parsed = parseBool(values['fetch.prune'])
  if (parsed === true) return 'true'
  if (parsed === false) return 'false'
  return parsed === 'other' ? 'other' : ''
}

/** Normalize a path for comparing SSH key files across platforms. */
const normPath = (path: string): string => path.replaceAll('\\', '/').replace(/\/+$/u, '')

/** Core `type blob` of an SSH public key, ignoring its trailing comment. */
const pubBody = (publicKey: string): string => publicKey.trim().split(/\s+/u).slice(0, 2).join(' ')

/** Strip trailing `.pub` so pub-only keys and file keypairs share one option value. */
export const keyBaseName = (name: string): string => name.replace(/\.pub$/u, '')

/** What the signing menu shows for the settings behind it. */
export function signingOf(values: Values, keys: readonly SshKey[], home?: string): string {
  const enabled = parseBool(values['commit.gpgsign'])
  if (enabled === undefined) return ''
  if (enabled === false) return 'off'
  if (enabled === 'other') return 'other'
  if (values['gpg.format']?.toLowerCase() !== 'ssh') return 'other'
  const raw = values['user.signingkey']
  if (raw === undefined || raw === '') return 'other'
  if (raw.startsWith('key::')) {
    const body = pubBody(raw.slice(5))
    const match = keys.find(key => pubBody(key.publicKey) === body)
    if (match === undefined) return 'other'
    return match.source === 'agent' ? `agent:${match.fingerprint}` : `key:${keyBaseName(match.name)}`
  }
  const normalized = normPath(raw)
  const homeNorm = home ? normPath(home) : undefined
  const match = keys.find((key) => {
    if (key.source === 'agent') return false
    const base = keyBaseName(key.name)
    const candidates = [`~/.ssh/${base}.pub`, `~/.ssh/${base}`]
    if (homeNorm) candidates.push(`${homeNorm}/.ssh/${base}.pub`, `${homeNorm}/.ssh/${base}`)
    return candidates.includes(normalized)
  })
  return match === undefined ? 'other' : `key:${keyBaseName(match.name)}`
}

/** Draft changes for a signing menu selection, preventing orphaned SSH signing settings. */
export function signingChanges(choice: string, own: Values, keys: readonly SshKey[] = []): Changes {
  const ownSsh = own['gpg.format']?.toLowerCase() === 'ssh'
  if (choice === '') {
    return {
      'commit.gpgsign': null,
      'gpg.format': ownSsh ? null : (own['gpg.format'] ?? null),
      'user.signingkey': ownSsh ? null : (own['user.signingkey'] ?? null),
    }
  }
  if (choice === 'off') {
    return {
      'commit.gpgsign': 'false',
      'gpg.format': own['gpg.format'] ?? null,
      'user.signingkey': own['user.signingkey'] ?? null,
    }
  }
  if (choice.startsWith('agent:')) {
    const fingerprint = choice.slice(6)
    const found = keys.find(entry => entry.fingerprint === fingerprint)
    if (!found) return { 'commit.gpgsign': null }
    return { 'gpg.format': 'ssh', 'user.signingkey': `key::${found.publicKey}`, 'commit.gpgsign': 'true' }
  }
  const base = keyBaseName(choice.slice(4))
  return { 'gpg.format': 'ssh', 'user.signingkey': `~/.ssh/${base}.pub`, 'commit.gpgsign': 'true' }
}

export interface SshKey {
  readonly name: string
  readonly type: string
  readonly fingerprint: string
  readonly comment: string
  readonly publicKey: string
  readonly source?: 'file' | 'pub-only' | 'agent'
  readonly inAgent?: boolean
}
/** Which key of `~/.ssh` a host or alias gets. */
export interface HostKey {
  readonly host: string
  readonly key: string
  readonly hostName?: string
  readonly port?: number
  readonly user?: string
}

/** A read-only Host entry parsed from outside bundsh's block in `~/.ssh/config`. */
export interface ExternalSshHost {
  readonly host: string
  readonly hostName?: string
  readonly user?: string
  readonly port?: number
  readonly identityFile?: string
  readonly shadowed: boolean
}

/** A directory-scoped Git identity profile backed by `[includeIf "gitdir:..."]`. */
export interface GitProfile {
  readonly id: string
  readonly label: string
  readonly directory: string
  readonly file: string
  readonly active: boolean
  readonly values: Values
}

export type ForgeKind = 'github' | 'gitlab' | 'gitea'
export type TokenKind = ForgeKind | 'other'
export type TokenMode = 'cli' | 'pat' | 'both'

export interface EnvTokenStatus {
  readonly kind: ForgeKind
  readonly envVar: string
  readonly present: boolean
  readonly allowed: boolean
  /** The only host that gets it. Missing when no variable says which one that is. */
  readonly host?: string
}

export interface SavedAccount {
  readonly kind: ForgeKind
  readonly host: string
  readonly login?: string
  readonly source: 'pat' | 'forge' | 'cli'
}

export interface HostAuthStatus {
  readonly kind: ForgeKind
  readonly host: string
  readonly cliInstalled: boolean
  readonly cliSignedIn: boolean
  readonly cliUser?: string
  readonly cliError?: string
  readonly patSaved: boolean
  readonly patValid?: boolean
  readonly patUser?: string
  readonly patError?: string
  readonly envVar?: string
  readonly envAllowed: boolean
  readonly envValid?: boolean
  readonly envUser?: string
  readonly envError?: string
  readonly gitHelper?: string | null
}

export interface State {
  readonly git: boolean
  readonly ssh: boolean
  /** Where a change goes: the user's file, or the one of the chosen repository. */
  readonly file: string
  /** What that file says, and what Git uses in the end. */
  readonly own: Values
  readonly effective: Values
  readonly repositories: readonly { readonly path: string; readonly label: string }[]
  readonly keys: readonly SshKey[]
  readonly hosts: readonly HostKey[]
  readonly sshFile: string
  /** Changes when the file of SSH does. */
  readonly sshRevision: string
  /** Why the hosts cannot be read or changed. */
  readonly sshError: string | null
  readonly gh: boolean
  readonly glab: boolean
  /** Git has a program that can keep a token. */
  readonly store: string | null
  readonly home?: string
  readonly gt?: boolean
  readonly sshAgent?: boolean
  readonly externalHosts?: readonly ExternalSshHost[]
  readonly profiles?: readonly GitProfile[]
  readonly envTokens?: readonly EnvTokenStatus[]
  readonly knownHosts?: readonly SavedAccount[]
  readonly userConfigFile?: string
  /** Where the files of the profiles are. */
  readonly profilesFolder?: string
}

const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/u
const ALIAS = /^[a-z0-9][a-z0-9._-]{0,127}$/iu
const SSH_USER = /^[a-zA-Z0-9._-]{1,64}$/u

/** A host as the user types it, also out of an address. `undefined` if it is none. */
export function hostOf(text: string, port = false): string | undefined {
  const [, name = '', number] = /^(?:https:\/\/)?([^/:@\s]+)(?::(\d{1,5}))?(?:\/\S*)?$/iu.exec(text.trim()) ?? []
  const host = name.toLowerCase()
  if (!HOST.test(host) || (number !== undefined && (!port || Number(number) < 1 || Number(number) > 65_535))) return undefined
  return number === undefined ? host : `${host}:${number}`
}

/** Validate an SSH Host alias (supports hostnames and short names like `github-work`). */
export function isSshAlias(alias: string): boolean {
  return ALIAS.test(alias) && !alias.startsWith('-') && !alias.includes('..')
}

export function isSshUser(user: string): boolean {
  return SSH_USER.test(user) && !user.startsWith('-')
}

export function isValidPort(port: number | undefined): boolean {
  return port === undefined || (Number.isInteger(port) && port >= 1 && port <= 65_535)
}

/** A name for a new key. The others in that folder have a meaning of their own to SSH. */
export function isKeyName(name: string): boolean {
  return /^[a-z0-9_][\w.-]{0,63}$/iu.test(name) && !/\.pub$/iu.test(name) && !/^(?:config|environment|rc|known_hosts|authorized_keys)/iu.test(name)
}

/** Whether a key reference in a Host block is valid (either private key name or `.pub`-only file name). */
export function isHostKeyRef(name: string): boolean {
  const base = name.endsWith('.pub') ? name.slice(0, -4) : name
  return isKeyName(base)
}

/** Validate a Git identity profile id. */
export function isProfileId(id: string): boolean {
  return /^[a-z0-9][a-z0-9-]{0,47}$/u.test(id)
}

/** Normalize a `gitdir:` directory rule so it uses forward slashes and ends with `/`. */
export function normalizeProfileDir(raw: string): string | undefined {
  const trimmed = raw.trim().replaceAll('\\', '/')
  // eslint-disable-next-line no-control-regex
  if (trimmed === '' || trimmed.length > 500 || /[\u0000-\u001F\u007F"]/u.test(trimmed)) return undefined
  if (!/^(?:~\/|\/|[A-Za-z]:\/)/u.test(trimmed)) return undefined
  return trimmed.endsWith('/') ? trimmed : `${trimmed}/`
}

/** Preview lines for saving a Git identity profile. */
export function profilePreview(directory: string, file: string, values: Values): string {
  const lines = [`[includeIf "gitdir:${directory}"]`, `  path = ${file}`]
  const body = (Object.entries(values) as [Key, string | undefined][])
    .filter((entry): entry is [Key, string] => entry[1] !== undefined && entry[1] !== '')
    .map(([key, value]) => `${key} = ${value}`)
  return [...lines, '', `# ${file}`, ...body].join('\n')
}

/** Preview lines that `credential.https://<host>.helper` adds to the user's Git config. */
export function gitHelperPreview(host: string, program: 'gh' | 'glab' | 'gt'): string {
  const key = `credential.https://${host}.helper`
  return `${key} =\n${key} = !'${program}' auth git-credential`
}

const START = '# bundsh: start. Written by Settings > Git, which replaces all of it.'
const END = '# bundsh: end'

/** What goes to the top of `~/.ssh/config`, where it comes before all else. */
export function sshBlock(hosts: readonly HostKey[]): string {
  if (hosts.length === 0) return ''
  const entries = hosts.map(({ host, key, hostName, port, user }) => {
    const lines = [`Host ${host}`]
    if (hostName !== undefined && hostName !== '') lines.push(`  HostName ${hostName}`)
    if (user !== undefined && user !== '') lines.push(`  User ${user}`)
    if (port !== undefined) lines.push(`  Port ${port}`)
    lines.push(`  IdentityFile ~/.ssh/${key}`, '  IdentitiesOnly yes')
    return `${lines.join('\n')}\n`
  })
  // `Match all` ends the last host, or what the user wrote below for every host would count only for that one.
  return `${START}\n${entries.join('')}Match all\n${END}\n`
}

/** Our part of the file, and the rest of it. Throws if our part is damaged, because the next save replaces all of it. */
export function readSsh(text: string): { hosts: HostKey[]; rest: string } {
  const start = text.indexOf(START)
  if (start < 0) return { hosts: [], rest: text }
  const end = text.indexOf(END, start)
  if (end < 0) throw new Error(`The line "${END}" is missing in the SSH configuration. Put it back, or delete the part that bundsh wrote.`)
  const part = text.slice(start + START.length, end)
  const hosts: HostKey[] = []
  let current: { host: string; key?: string; hostName?: string; port?: number; user?: string } | undefined
  const damaged = (): never => {
    throw new Error(`The part between "${START}" and "${END}" in the SSH configuration was changed. Put your own hosts below it, or delete it.`)
  }
  const flush = (): void => {
    if (!current) return
    if (current.key === undefined) throw damaged()
    const entry: HostKey = {
      host: current.host,
      key: current.key,
      ...(current.hostName !== undefined ? { hostName: current.hostName } : {}),
      ...(current.port !== undefined ? { port: current.port } : {}),
      ...(current.user !== undefined ? { user: current.user } : {}),
    }
    hosts.push(entry)
    current = undefined
  }
  for (const rawLine of part.split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    if (/^Match[ \t]+all$/iu.test(line)) {
      flush()
      continue
    }
    const hostMatch = /^Host[ \t]+(\S+)$/u.exec(line)
    if (hostMatch) {
      flush()
      current = { host: hostMatch[1]! }
      continue
    }
    if (!current) throw damaged()
    const kv = /^([A-Za-z]+)[ \t]+(.+)$/u.exec(line)
    if (!kv) throw damaged()
    const [, directive = '', val = ''] = kv
    switch (directive.toLowerCase()) {
      case 'hostname':
        if (!hostOf(val)) throw damaged()
        current.hostName = val
        break
      case 'user':
        if (!isSshUser(val)) throw damaged()
        current.user = val
        break
      case 'port': {
        const num = /^\d+$/u.test(val) ? Number(val) : NaN
        if (!isValidPort(num)) throw damaged()
        current.port = num
        break
      }
      case 'identityfile': {
        const keyMatch = /^~\/\.ssh\/(\S+)$/u.exec(val)
        if (!keyMatch) throw damaged()
        current.key = keyMatch[1]!
        break
      }
      case 'identitiesonly':
        if (val.toLowerCase() !== 'yes') throw damaged()
        break
      default:
        throw damaged()
    }
  }
  flush()
  const [above, below] = [text.slice(0, start), text.slice(end + END.length).replace(/^\r?\n/u, '')]
  // Our `Match all` ended the last host above. Without it, what is below would count only for that one.
  return { hosts, rest: above.trim() === '' || below.trim() === '' ? above + below : `${above}Match all\n${below}` }
}

/** Read non-wildcard Host entries outside bundsh's block for display only. */
export function readExternalSshHosts(rest: string, bundshHosts: readonly HostKey[]): ExternalSshHost[] {
  const taken = new Set(bundshHosts.map(({ host }) => host.toLowerCase()))
  const found: ExternalSshHost[] = []
  let current: { host: string; hostName?: string; user?: string; port?: number; identityFile?: string } | undefined
  const flush = (): void => {
    if (!current) return
    found.push({ ...current, shadowed: taken.has(current.host.toLowerCase()) })
    current = undefined
  }
  for (const rawLine of rest.split(/\r?\n/u)) {
    const line = rawLine.trim()
    if (line === '' || line.startsWith('#')) continue
    if (/^Match\b/iu.test(line)) {
      flush()
      continue
    }
    const hostMatch = /^Host[ \t]+(.+)$/iu.exec(line)
    if (hostMatch) {
      flush()
      const names = hostMatch[1]!.trim().split(/\s+/u)
      // Skip wildcard patterns and multi-host stanzas with patterns.
      const single = names.length === 1 ? names[0] : undefined
      if (single && !/[*?!]/u.test(single) && isSshAlias(single)) current = { host: single }
      continue
    }
    if (!current) continue
    const kv = /^([A-Za-z]+)[ \t]+(.+)$/u.exec(line)
    if (!kv) continue
    const [, directive = '', val = ''] = kv
    switch (directive.toLowerCase()) {
      case 'hostname': current.hostName = val.trim(); break
      case 'user': current.user = val.trim(); break
      case 'port': {
        const num = /^\d+$/u.test(val.trim()) ? Number(val.trim()) : NaN
        if (isValidPort(num)) current.port = num
        break
      }
      case 'identityfile': current.identityFile = val.trim(); break
    }
  }
  flush()
  return found
}

const SSH_PUB_KEY_INLINE = /^key::(?:ssh|ecdsa|sk)-[\w@.-]+ [A-Za-z0-9+/=]+(?: [^\p{Cc}]{0,100})?$/u

/** What is wrong with a value, in words. */
export function wrongValue(key: Key, value: string): string | undefined {
  const max = key === 'user.signingkey' ? 2000 : 300
  // eslint-disable-next-line no-control-regex
  if (value === '' || value.length > max || /[\u0000-\u001F\u007F]/u.test(value) || value.startsWith('-') || value.trim() !== value) return 'It must be one line of text, and not start with "-".'
  switch (key) {
    case 'user.name': return /[<>]/u.test(value) ? 'A name cannot contain < or >.' : undefined
    case 'user.email': return /^[^\s<>@]+@[^\s<>@]+$/u.test(value) ? undefined : 'This is not an email address.'
    case 'init.defaultbranch': return /^[\w./-]+$/u.test(value) && !/\.\.|\/\/|\/$|\.$|\.lock$|(?:^|\/)\./u.test(value) ? undefined : 'Git does not allow this name for a branch.'
    case 'user.signingkey':
      return /^~\/\.ssh\/[\w.-]+\.pub$/u.test(value) || SSH_PUB_KEY_INLINE.test(value)
        ? undefined
        : 'Choose one of your SSH keys.'
    case 'gpg.format': return value === 'ssh' ? undefined : 'Only SSH keys can be set here.'
    case 'pull.ff': return value === 'only' || value === 'true' ? undefined : 'It can only be "only" or "true".'
    default: return value === 'true' || value === 'false' ? undefined : 'It must be true or false.'
  }
}
