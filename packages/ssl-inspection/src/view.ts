/** Small things that the page and the engine both need. */
import type { CaInfo, Detail, Edit, Exchange, Paused, Shell } from './shared.ts'

const MAX_HOSTS = 200

/** A host as people write it: without the brackets of an IPv6 address or a dot at the end. */
export const bare = (host: string): string => host.replace(/^\[|\]$/gu, '').replace(/\.$/u, '').slice(0, 253).toLowerCase()

/** Names and patterns such as `*.example.com`, each once. */
export const cleanHosts = (hosts: readonly string[]): string[] => [...new Set(hosts.map(host => bare(host.trim())).filter(Boolean))].slice(0, MAX_HOSTS)

/** From a text field. */
export const parseHosts = (text: string): string[] => cleanHosts(text.split(/[\s,]+/u))

/** `*.example.com` is also `example.com`. */
export function matchesHost(host: string, patterns: readonly string[]): boolean {
  const name = bare(host)
  return patterns.some(pattern => pattern.startsWith('*.') ? name === pattern.slice(2) || name.endsWith(pattern.slice(1)) : name === pattern)
}

export type { Shell }

export function shellOf(platform: string, path: string | undefined): Shell {
  if (platform === 'win32') return 'powershell'
  return path?.endsWith('/fish') ? 'fish' : 'posix'
}

const posix = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
const fish = (value: string): string => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
const powershell = (value: string): string => `'${value.replaceAll("'", "''")}'`

/**
 * One line that sets the variables in a shell. fish leaves a line with a space in front out of its history, and bash and
 * zsh can. The password would otherwise stay in a file.
 */
export function setVariables(env: Record<string, string>, shell: Shell): string {
  const rows = Object.entries(env)
  if (shell === 'fish') return ` ${rows.map(([name, value]) => `set -gx ${name} ${fish(value)}`).join('; ')}`
  if (shell === 'powershell') return rows.map(([name, value]) => `$env:${name} = ${powershell(value)}`).join('; ')
  return ` export ${rows.map(([name, value]) => `${name}=${posix(value)}`).join(' ')}`
}

/** Starts Chrome with an empty profile. With the user's own, it would only open a window and ignore the flags. bundsh never runs it. */
export function browserCommand(flags: string, platform: string, shell: Shell): string {
  if (platform === 'win32') return `Start-Process chrome "--no-first-run --user-data-dir=\`"$env:TEMP\\bundsh-chrome-$(Get-Random)\`" ${flags}"`
  const profile = shell === 'fish' ? '(mktemp -d)' : '"$(mktemp -d)"'
  return `${platform === 'darwin' ? "open -na 'Google Chrome' --args" : 'google-chrome'} --no-first-run --user-data-dir=${profile} ${flags}`
}

/** For the login keychain of a Mac and for Debian or Ubuntu. bundsh never runs them. */
export function trustCommands({ certificatePath, fingerprint }: CaInfo): { mac: string; macUndo: string; linux: string; linuxUndo: string } {
  const file = '/usr/local/share/ca-certificates/bundsh-ssl-inspection.crt'
  return {
    mac: `security add-trusted-cert -r trustRoot -p ssl -k ~/Library/Keychains/login.keychain-db ${posix(certificatePath)}`,
    // By its hash: a name could match an older one.
    macUndo: `security delete-certificate -t -Z ${fingerprint.replaceAll(':', '')} ~/Library/Keychains/login.keychain-db`,
    // Our file is only for the user, and `cp` would keep that.
    linux: `sudo install -m 644 ${posix(certificatePath)} ${file} && sudo update-ca-certificates`,
    linuxUndo: `sudo rm -f ${file} && sudo update-ca-certificates --fresh`,
  }
}

/** The host, with the port where the protocol does not say it. */
export function targetOf({ protocol, host, port }: Pick<Exchange, 'protocol' | 'host' | 'port'>): string {
  const name = host.includes(':') ? `[${host}]` : host
  return port === (protocol === 'https' ? 443 : 80) ? name : `${name}:${port}`
}

/** Error codes of our own, in words. */
const ERRORS: Record<string, string> = {
  CERTIFICATE_REJECTED: 'certificate refused', DROPPED: 'dropped', ABORTED: 'given up by the program', TOO_MANY_PAUSED: 'refused: too many are paused', CA_DELETED: 'certificate was deleted',
}

export function outcomeOf({ state, status, error, intercept, answer, passthrough }: Exchange): { text: string; tone: 'open' | 'done' | 'failed' } {
  if (state === 'failed') return { text: ERRORS[error ?? ''] ?? error ?? 'failed', tone: 'failed' }
  if (state === 'open') return { text: intercept === 'paused' || answer === 'paused' ? 'paused' : status === undefined ? 'open' : `${status}, open`, tone: 'open' }
  if (status !== undefined) return { text: String(status), tone: status >= 400 ? 'failed' : 'done' }
  return { text: passthrough ? 'not opened up' : 'closed', tone: 'done' }
}

/** What the list can be narrowed down to. The numbers are the first one of a status. */
export const OUTCOMES = ['all', 'open', '2', '3', '4', '5', 'failed', 'passed', 'changed'] as const
export type Outcome = typeof OUTCOMES[number]
export interface Filters { text: string; method: string; outcome: Outcome }

function hasOutcome({ state, status, passthrough, intercept, answer }: Exchange, outcome: Outcome): boolean {
  if (outcome === 'all') return true
  if (outcome === 'open' || outcome === 'failed') return state === outcome
  if (outcome === 'passed') return passthrough === true
  return outcome === 'changed' ? intercept === 'changed' || answer === 'changed' : state !== 'failed' && String(status).startsWith(outcome)
}

/** Every word has to be somewhere in the row, in any order. */
export function matchesFilter(exchange: Exchange, { text, method, outcome }: Filters): boolean {
  if ((method !== '' && exchange.method !== method) || !hasOutcome(exchange, outcome)) return false
  const words = text.toLowerCase().split(/\s+/u).filter(Boolean)
  if (words.length === 0) return true
  const row = [exchange.method, `${exchange.protocol}://${targetOf(exchange)}${exchange.path ?? ''}`, exchange.address, exchange.status, exchange.type, exchange.error].join(' ').toLowerCase()
  return words.every(word => row.includes(word))
}

/** The request as a command for bash or zsh, still masked. Undefined when what was sent is not known as it was sent. */
export function curlOf({ method, url, requestHeaders, sent }: Detail): string | undefined {
  if (!sent || sent.cut || (sent.bytes > 0 && sent.text === undefined)) return undefined
  if (requestHeaders.some(([name]) => name.toLowerCase() === 'content-encoding')) return undefined
  return [
    // Without `-g`, curl takes `[masked]` for a range. With `--compressed` it asks for what it can unpack itself.
    `curl -g --compressed -X ${posix(method)} ${posix(url)}`,
    ...requestHeaders.filter(([name]) => !/^(?:accept-encoding|content-length|host)$/iu.test(name)).map(([name, value]) => `-H ${posix(`${name}: ${value}`)}`),
    ...sent.text ? [`--data-raw ${posix(sent.text)}`] : [],
  ].join(' ')
}

type Words = (key: 'sizeBytes' | 'sizeKb' | 'sizeMb' | 'durMs' | 'durS', params: Record<string, string | number>) => string

/** A size: 840 bytes, 12.5 KB, 1.2 MB. */
export function size(bytes: number, tr: Words): string {
  if (bytes < 1_024) return tr('sizeBytes', { size: bytes })
  return bytes < 1_048_576 ? tr('sizeKb', { size: (bytes / 1_024).toFixed(1) }) : tr('sizeMb', { size: (bytes / 1_048_576).toFixed(1) })
}

/** 840 ms, 2.4 s. */
export const duration = (ms: number, tr: Words): string => ms < 1_000 ? tr('durMs', { count: ms }) : tr('durS', { count: (ms / 1_000).toFixed(1) })

/** `status` is empty for a request. */
export interface Draft { status: string; method: string; path: string; headers: { key: number; name: string; value: string; from?: number }[]; body: string }

export const draftOf = ({ status, method, path, headers, body }: Paused): Draft => ({
  status: String(status ?? ''), method, path, headers: headers.map(([name, value], from) => ({ key: from, name, value, from })), body: body.text ?? '',
})

/** Only what the user changed, so that everything else goes out as it came. */
export function editOf(draft: Draft, paused: Paused): Edit {
  const before = draftOf(paused)
  const headers = draft.headers.map(({ name, value, from }) => ({ name, value, ...from !== undefined && { from } }))
  return {
    // What is no number is refused like a wrong one.
    ...draft.status !== before.status && { status: Number(draft.status) || 0 },
    ...draft.method !== before.method && { method: draft.method },
    ...draft.path !== before.path && { path: draft.path },
    ...JSON.stringify(draft.headers) !== JSON.stringify(before.headers) && { headers },
    ...draft.body !== before.body && { body: draft.body },
  }
}
