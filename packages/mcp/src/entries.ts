/**
 * Reads one MCP server as other apps write it, into the draft of the form. Used for their files and for pasted JSON, so
 * it runs in the engine and in the browser. What it reads is untrusted: it starts nothing and looks nothing up.
 */
import { emptyDraft } from './engine/server-form.ts'
import type { DraftRow, ServerDraft } from './engine/types.ts'

export type Table = Readonly<Record<string, unknown>>

export type Entry = { readonly name: string; readonly disabled: boolean } & (
  /** Every value of a header or variable is marked as a secret, because nothing says which of them is one. */
  | { readonly draft: ServerDraft; readonly blocked?: undefined }
  | { readonly draft?: undefined; readonly blocked: string })

export const isTable = (value: unknown): value is Table => typeof value === 'object' && value !== null && !Array.isArray(value)

const text = (value: unknown): string => typeof value === 'string' ? value : ''
const scalar = (value: unknown): value is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof value)

/** `${NAME}`, `${env:NAME}`, `{env:NAME}`, `{file:PATH}` and `$NAME`: each app fills these in by rules of its own. */
const REFERENCE = /\$\{[^}]*\}|\{(?:env|file):[^}]*\}|^\$[A-Za-z_]\w*$/u
/** The engine puts a stored secret where a text says `${…}`. An entry of another app must never name one of ours. */
const TEMPLATE = /\$\{/u

/** A value that only the other app can fill in is left empty, and the form then asks for it. */
const known = (value: unknown): string => scalar(value) && !REFERENCE.test(String(value)) ? String(value) : ''

function rows(value: unknown): DraftRow[] | undefined {
  if (value === undefined || value === null) return []
  if (!isTable(value) || !Object.values(value).every(item => scalar(item) || item === null)) return undefined
  // An empty value is one too, and not a secret that is missing.
  return Object.entries(value).map(([key, item]) => ({ key, value: known(item), secret: item !== '' }))
}

/** Those whose value the other app takes from its environment. A row that has a value already wins. */
function empty(names: readonly string[], present: readonly DraftRow[]): DraftRow[] {
  return names.filter(name => !present.some(row => row.key === name)).map(key => ({ key, value: '', secret: true }))
}

/** The form accepts only these characters. */
export const nameOf = (name: string): string => name.trim().replace(/[^A-Za-z0-9_-]+/gu, '-').replace(/^-+|-+$/gu, '').slice(0, 32)

export function readEntry(name: string, value: unknown): Entry {
  if (!isTable(value)) return { name, disabled: false, blocked: 'Its settings are not valid.' }
  const disabled = value.disabled === true || value.enabled === false
  const blocked = (reason: string): Entry => ({ name, disabled, blocked: reason })
  const type = text(value.type ?? value.transport).toLowerCase()
  if (type === 'sse') return blocked('It uses SSE, which the engine does not support. Many such servers also have an address for streamable HTTP.')
  if (type === 'ws' || type === 'websocket') return blocked('It uses WebSocket, which the engine does not support.')
  const place = value.environment_id
  if (place !== undefined && place !== 'local') return blocked('It runs in another environment, not on this computer.')

  const parts = Array.isArray(value.command) ? value.command : [value.command, ...Array.isArray(value.args) ? value.args : []]
  const [command] = parts
  if (typeof command === 'string' && command.trim() !== '') {
    if (!parts.every(scalar) || (value.args !== undefined && !Array.isArray(value.args))) return blocked('Its arguments are not valid.')
    const args = parts.slice(1).map(String)
    const env = rows(value.env ?? value.environment)
    if (env === undefined) return blocked('Its variables are not valid.')
    if ([command, ...args].some(part => TEMPLATE.test(part))) return blocked('Its command has a placeholder, such as ${NAME}, that only the other app can fill in.')
    const inherited = (Array.isArray(value.env_vars) ? value.env_vars : []).map(item => isTable(item) ? text(item.name) : text(item)).filter(item => item !== '')
    const cwd = text(value.cwd)
    return {
      name, disabled,
      // A relative folder means one of the other app, and a placeholder nothing at all. Without one, it is the home folder.
      draft: { ...emptyDraft(), name: nameOf(name), transport: 'stdio', command, args, env: [...env, ...empty(inherited, env)], cwd: /^(?:\/|[A-Za-z]:[\\/])/u.test(cwd) && !TEMPLATE.test(cwd) ? cwd : '' },
    }
  }

  const url = text(value.url ?? value.httpUrl ?? value.serverUrl)
  if (url === '') return blocked('It has neither a command nor an address.')
  if (REFERENCE.test(url)) return blocked('Its address has a placeholder, such as ${NAME}, that only the other app can fill in.')
  if (value.http_headers_helper !== undefined || value.headersHelper !== undefined) return blocked('A program makes its headers, which bundsh does not support.')
  const all = rows(value.headers ?? value.http_headers)
  if (all === undefined) return blocked('Its headers are not valid.')
  const named = isTable(value.env_http_headers) ? Object.keys(value.env_http_headers) : []
  const headers = [...all, ...empty(named, all)]
  const authorization = headers.find(row => row.key.trim().toLowerCase() === 'authorization')
  const raw = [value.headers, value.http_headers].flatMap(table => isTable(table) ? Object.entries(table) : []).find(([key]) => key === authorization?.key)?.[1]
  const bearer = /^Bearer\s+(.*)$/iu.exec(text(raw))
  const remote = { ...emptyDraft(), name: nameOf(name), url }
  if (bearer !== null) return { name, disabled, draft: { ...remote, headers: headers.filter(row => row !== authorization), auth: 'token', token: known(bearer[1]) } }
  if (typeof value.bearer_token_env_var === 'string') return { name, disabled, draft: { ...remote, headers, auth: 'token' } }
  const { oauth } = value
  if (isTable(oauth) && authorization === undefined) {
    const scope = oauth.scope ?? oauth.scopes ?? value.scopes
    return { name, disabled, draft: { ...remote, name: remote.name.toLowerCase().replaceAll('_', '-'), headers, auth: 'oauth', clientId: known(oauth.clientId ?? oauth.client_id), scope: Array.isArray(scope) ? scope.filter(item => typeof item === 'string').join(' ') : known(scope) } }
  }
  return { name, disabled, draft: { ...remote, headers } }
}

const looksLikeServer = (value: Table): boolean => ['command', 'url', 'httpUrl', 'serverUrl'].some(key => key in value && !isTable(value[key]))

/** The table of servers in a document of any app: under the key it uses, or the document itself. */
function serversIn(document: Table): Table {
  const mcp = isTable(document.mcp) ? document.mcp : undefined
  const nested = mcp !== undefined && isTable(mcp.servers) && !looksLikeServer(mcp.servers) ? mcp.servers : mcp
  const found = [document.mcpServers, document.mcp_servers, document.servers, nested].find(isTable)
  return found ?? (looksLikeServer(document) ? { '': document } : document)
}

/** What people leave in an example for the reader to replace. */
const EXAMPLE = /^<.*>$|^\.{3}$|^x{3,}$|^your[-_ ]|[-_ ]here$/iu

/** The servers in pasted JSON. Throws with what is wrong. */
export function readPasted(pasted: string): Entry[] {
  const trimmed = pasted.trim().replace(/,$/u, '')
  const document = [trimmed, `{${trimmed}}`].map((candidate): unknown => {
    try { return JSON.parse(candidate) } catch { return undefined }
  }).find(isTable)
  if (document === undefined) throw new Error('This is not JSON. Paste the whole block, with its braces.')
  const entries = Object.entries(serversIn(document)).filter(([, value]) => isTable(value)).map(([name, value]) => readEntry(name, value))
  if (entries.length === 0) throw new Error('There is no MCP server in this.')
  const ask = (row: DraftRow): DraftRow => EXAMPLE.test(row.value) ? { ...row, value: '' } : row
  return entries.map(entry => entry.draft === undefined ? entry
    : { ...entry, draft: { ...entry.draft, env: entry.draft.env.map(ask), headers: entry.draft.headers.map(ask), token: EXAMPLE.test(entry.draft.token) ? '' : entry.draft.token } })
}
