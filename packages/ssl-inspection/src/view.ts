/** Small things that the page and the engine both need. */
import type { CaInfo, Edit, Exchange, Paused } from './shared.ts'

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

export type Shell = 'posix' | 'fish' | 'powershell'

const posix = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`
const fish = (value: string): string => `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
const powershell = (value: string): string => `'${value.replaceAll("'", "''")}'`

/** Commands that set the variables in one shell. */
export function setVariables(env: Record<string, string>, shell: Shell): string {
  return Object.entries(env).map(([name, value]) => {
    if (shell === 'fish') return `set -gx ${name} ${fish(value)}`
    return shell === 'powershell' ? `$env:${name} = ${powershell(value)}` : `export ${name}=${posix(value)}`
  }).join('\n')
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

export function outcomeOf({ state, status, error, intercept, passthrough }: Exchange): { text: string; tone: 'open' | 'done' | 'failed' } {
  if (state === 'failed') return { text: ERRORS[error ?? ''] ?? error ?? 'failed', tone: 'failed' }
  if (state === 'open') return { text: intercept === 'paused' ? 'paused' : status === undefined ? 'open' : `${status}, open`, tone: 'open' }
  if (status !== undefined) return { text: String(status), tone: status >= 400 ? 'failed' : 'done' }
  return { text: passthrough ? 'not opened up' : 'closed', tone: 'done' }
}

type Words = (key: 'sizeBytes' | 'sizeKb' | 'sizeMb' | 'durMs' | 'durS', params: Record<string, string | number>) => string

/** A size: 840 bytes, 12.5 KB, 1.2 MB. */
export function size(bytes: number, tr: Words): string {
  if (bytes < 1_024) return tr('sizeBytes', { size: bytes })
  return bytes < 1_048_576 ? tr('sizeKb', { size: (bytes / 1_024).toFixed(1) }) : tr('sizeMb', { size: (bytes / 1_048_576).toFixed(1) })
}

/** 840 ms, 2.4 s. */
export const duration = (ms: number, tr: Words): string => ms < 1_000 ? tr('durMs', { count: ms }) : tr('durS', { count: (ms / 1_000).toFixed(1) })

export interface Draft { method: string; path: string; headers: { key: number; name: string; value: string; from?: number }[]; body: string }

export const draftOf = ({ method, path, headers, body }: Paused): Draft => ({
  method, path, headers: headers.map(([name, value], from) => ({ key: from, name, value, from })), body: body.text ?? '',
})

/** Only what the user changed, so that everything else goes out as the program sent it. */
export function editOf(draft: Draft, paused: Paused): Edit {
  const before = draftOf(paused)
  const headers = draft.headers.map(({ name, value, from }) => ({ name, value, ...from !== undefined && { from } }))
  return {
    ...draft.method !== before.method && { method: draft.method },
    ...draft.path !== before.path && { path: draft.path },
    ...JSON.stringify(draft.headers) !== JSON.stringify(before.headers) && { headers },
    ...draft.body !== before.body && { body: draft.body },
  }
}
