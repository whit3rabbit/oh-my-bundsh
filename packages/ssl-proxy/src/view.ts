/** What the page shows, worked out from what the engine sends. */
import type { Detail, ProxyEvent, State, StreamMessage } from './shared.ts'

const MAX_KEPT = 5_000

export const receive = (known: ReadonlyMap<number, ProxyEvent>, { reset, events }: Pick<StreamMessage, 'reset' | 'events'>): Map<number, ProxyEvent> => {
  const next = new Map(reset ? [] : known)
  for (const event of events) next.set(event.id, event)
  while (next.size > MAX_KEPT) next.delete(next.keys().next().value!)
  return next
}

export interface Outcome { text: string; tone: 'open' | 'done' | 'failed' }

export function outcomeOf({ state, status, error, held }: ProxyEvent): Outcome {
  if (held === 'waiting') return { text: 'waits for you', tone: 'open' }
  if (state === 'failed') return { text: error ?? 'failed', tone: 'failed' }
  if (state === 'open') return { text: status === undefined ? 'open' : `${status}, open`, tone: 'open' }
  return status === undefined ? { text: 'closed', tone: 'done' } : { text: String(status), tone: status >= 400 ? 'failed' : 'done' }
}

export const targetOf = ({ protocol, host, port }: Pick<ProxyEvent, 'protocol' | 'host' | 'port'>): string =>
  `${host.includes(':') ? `[${host}]` : host}${port === (protocol === 'https' ? 443 : 80) ? '' : `:${port}`}`

export function size(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`
  return bytes < 1_000_000 ? `${(bytes / 1_000).toFixed(1)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`
}

export const duration = (ms: number): string => ms < 1_000 ? `${ms} ms` : `${(ms / 1_000).toFixed(1)} s`

const quoted = (value: string): string => `'${value.replaceAll("'", "'\\''")}'`

/** The request as a command for a shell. What was masked stays masked, so the user puts the key in. */
export function curlOf({ method, url, requestHeaders, sent }: Detail): string {
  return [
    // Without the first, curl takes the brackets of an IPv6 address or a mask for a range.
    `curl --globoff -X ${quoted(method)} ${quoted(url)}`,
    ...requestHeaders.filter(([name]) => !/^(?:host|content-length|connection)$/iu.test(name)).map(([name, value]) => `-H ${quoted(`${name}: ${value}`)}`),
    ...sent?.text && !sent.cut ? [`--data-raw ${quoted(sent.text)}`] : [],
  ].join(' ')
}

export type Shell = 'posix' | 'fish' | 'powershell'

export function envFor(env: Record<string, string>, shell: Shell): string {
  const entries = Object.entries(env)
  if (shell === 'fish') return entries.map(([name, value]) => `set -gx ${name} ${quoted(value).replaceAll("'\\''", "\\'")}`).join('\n')
  // Windows does not tell apart small and capital letters here.
  if (shell === 'powershell') return entries.filter(([name]) => name === name.toUpperCase()).map(([name, value]) => `$env:${name} = '${value.replaceAll("'", "''")}'`).join('\n')
  return entries.map(([name, value]) => `export ${name}=${quoted(value)}`).join('\n')
}

export const testCommand = (env: Record<string, string>): string =>
  `curl -sS -I --proxy ${quoted(env.HTTPS_PROXY ?? '')} --cacert ${quoted(env.CURL_CA_BUNDLE ?? '')} https://example.com`

export const chromiumFlags = ({ port, ca }: State): string | undefined =>
  port === undefined || !ca ? undefined : `--proxy-server=http://127.0.0.1:${port} --ignore-certificate-errors-spki-list=${ca.spkiSha256}`

const LINUX_FILE = '/usr/local/share/ca-certificates/bundsh-local-ca.crt'

/** For the user to run. The plugin never does. */
export const trustCommands = (certPath: string): { mac: string; linux: string } => ({
  mac: `security add-trusted-cert -r trustRoot -k ~/Library/Keychains/login.keychain-db ${quoted(certPath)}`,
  linux: `sudo cp ${quoted(certPath)} ${LINUX_FILE} && sudo update-ca-certificates`,
})

export const untrustCommands = (names: readonly string[]): { mac: string; linux: string } => ({
  mac: names.map(name => `security delete-certificate -c ${quoted(name)} ~/Library/Keychains/login.keychain-db`).join('\n'),
  linux: `sudo rm -f ${LINUX_FILE} && sudo update-ca-certificates --fresh`,
})

export const splitHosts = (text: string): string[] => [...new Set(text.split(/[\s,]+/u).filter(Boolean))]
