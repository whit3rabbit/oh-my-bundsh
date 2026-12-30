/** What the page and the engine half both know. Runs in the browser too. */
export const STATE_ROUTE = '/api/bundsh-git-settings/state'
export const CONFIG_ROUTE = '/api/bundsh-git-settings/config'
export const KEY_ROUTE = '/api/bundsh-git-settings/key'
export const HOSTS_ROUTE = '/api/bundsh-git-settings/hosts'
export const TEST_ROUTE = '/api/bundsh-git-settings/test'
export const TOKEN_ROUTE = '/api/bundsh-git-settings/token'

/** The settings of Git that the page may write. No other: some of the rest name programs that Git starts. */
export const KEYS = [
  'user.name', 'user.email', 'init.defaultbranch', 'pull.rebase', 'pull.ff', 'fetch.prune', 'gpg.format', 'user.signingkey', 'commit.gpgsign',
] as const
export type Key = typeof KEYS[number]
export type Values = Partial<Record<Key, string>>
/** `null` removes a setting. */
export type Changes = Partial<Record<Key, string | null>>

/** What a choice for "When you pull" writes. */
export function pullChanges(choice: string, repository: boolean): Changes {
  if (choice === 'only') return { 'pull.rebase': null, 'pull.ff': 'only' }
  if (choice === '') return { 'pull.rebase': null, 'pull.ff': null }
  // In a repository, `only` of the user's file would still stop the pull. `true` is what Git does without the setting.
  return { 'pull.rebase': choice === 'rebase' ? 'true' : 'false', 'pull.ff': repository ? 'true' : null }
}

export interface SshKey { readonly name: string; readonly type: string; readonly fingerprint: string; readonly comment: string; readonly publicKey: string }
/** Which key of `~/.ssh` a host gets. */
export interface HostKey { readonly host: string; readonly key: string }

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
}

export type TokenKind = 'github' | 'gitlab' | 'other'

const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/u
/** A host as the user types it, also out of an address. `undefined` if it is none. */
export function hostOf(text: string, port = false): string | undefined {
  const [, name = '', number] = /^(?:https:\/\/)?([^/:@\s]+)(?::(\d{1,5}))?(?:\/\S*)?$/iu.exec(text.trim()) ?? []
  const host = name.toLowerCase()
  if (!HOST.test(host) || (number !== undefined && (!port || Number(number) < 1 || Number(number) > 65_535))) return undefined
  return number === undefined ? host : `${host}:${number}`
}

/** A name for a new key. The others in that folder have a meaning of their own to SSH. */
export function isKeyName(name: string): boolean {
  return /^[a-z0-9_][\w.-]{0,63}$/iu.test(name) && !/\.pub$/iu.test(name) && !/^(?:config|environment|rc|known_hosts|authorized_keys)/iu.test(name)
}

const START = '# bundsh: start. Written by Settings > Git, which replaces all of it.'
const END = '# bundsh: end'
// An editor may have changed the line ends or the indentation.
const ENTRY = /^Host (\S+)\r?\n[ \t]+IdentityFile ~\/\.ssh\/(\S+)$/gmu

/** What goes to the top of `~/.ssh/config`, where it comes before all else. */
export function sshBlock(hosts: readonly HostKey[]): string {
  if (hosts.length === 0) return ''
  // `Match all` ends the last host, or what the user wrote below for every host would count only for that one.
  return `${START}\n${hosts.map(({ host, key }) => `Host ${host}\n  IdentityFile ~/.ssh/${key}\n  IdentitiesOnly yes\n`).join('')}Match all\n${END}\n`
}

/** Our part of the file, and the rest of it. Throws if our part is damaged, because the next save replaces all of it. */
export function readSsh(text: string): { hosts: HostKey[]; rest: string } {
  const start = text.indexOf(START)
  if (start < 0) return { hosts: [], rest: text }
  const end = text.indexOf(END, start)
  if (end < 0) throw new Error(`The line "${END}" is missing in the SSH configuration. Put it back, or delete the part that bundsh wrote.`)
  const part = text.slice(start, end)
  const hosts = [...part.matchAll(ENTRY)].map(([, host = '', key = '']) => ({ host, key }))
  if (hosts.length !== (part.match(/^[ \t]*Host[ \t=]/gimu) ?? []).length) throw new Error(`The part between "${START}" and "${END}" in the SSH configuration was changed. Put your own hosts below it, or delete it.`)
  const [above, below] = [text.slice(0, start), text.slice(end + END.length).replace(/^\r?\n/u, '')]
  // Our `Match all` ended the last host above. Without it, what is below would count only for that one.
  return { hosts, rest: above.trim() === '' || below.trim() === '' ? above + below : `${above}Match all\n${below}` }
}

/** What is wrong with a value, in words. */
export function wrongValue(key: Key, value: string): string | undefined {
  // eslint-disable-next-line no-control-regex
  if (value === '' || value.length > 300 || /[\u0000-\u001F\u007F]/u.test(value) || value.startsWith('-') || value.trim() !== value) return 'It must be one line of text, and not start with "-".'
  switch (key) {
    case 'user.name': return /[<>]/u.test(value) ? 'A name cannot contain < or >.' : undefined
    case 'user.email': return /^[^\s<>@]+@[^\s<>@]+$/u.test(value) ? undefined : 'This is not an email address.'
    case 'init.defaultbranch': return /^[\w./-]+$/u.test(value) && !/\.\.|\/\/|\/$|\.$|\.lock$|(?:^|\/)\./u.test(value) ? undefined : 'Git does not allow this name for a branch.'
    case 'user.signingkey': return /^~\/\.ssh\/[\w.-]+\.pub$/u.test(value) ? undefined : 'Choose one of your SSH keys.'
    case 'gpg.format': return value === 'ssh' ? undefined : 'Only SSH keys can be set here.'
    case 'pull.ff': return value === 'only' || value === 'true' ? undefined : 'It can only be "only" or "true".'
    default: return value === 'true' || value === 'false' ? undefined : 'It must be true or false.'
  }
}
