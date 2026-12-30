/**
 * Finds keys and tokens in what a request holds, and hides them. `@bundsh/ssl-proxy` has the same file, because plugins
 * may not import each other; tests/ssl-proxy.test.ts compares the two, so change both.
 */
export type Headers = [string, string][]

export const MASK = '[masked]'
const SECRET_NAME = /auth|cookie|token|secret|passw|api-?_?key|credential|signature|session|^(?:key|code|sig)$|[-_]key$/iu
/** Of a header or a parameter in an address. */
export const isSecretName = (name: string): boolean => SECRET_NAME.test(name)
/** Narrower, because a body has many names that only look like these, such as `max_tokens`. */
const SECRET_FIELD = /(?:token|secret|password|passwd|api-?_?key|access-?_?key|private-?_?key|signing-?_?key|encryption-?_?key|credentials?|authorization|cookie|auth|bearer|jwt|session-?_?id)$/iu
/** Shorter ones would also hide ordinary words. */
const MIN_SECRET = 8
/** Keys that show what they are, wherever they stand. */
const KNOWN_KEY = /\b(?:sk-ant-[\w-]{16,}|sk-(?:proj-)?[\w-]{20,}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|AKIA[0-9A-Z]{16}|AIza[0-9A-Za-z_-]{30,})/gu
/** Keys have a digit or a sign, which tells them from words such as `Basic understanding`. */
const AUTH_SCHEME = /\b(Bearer|Basic) (?=[A-Za-z._~-]{0,400}[\d+/=])([\w.~+/=-]{8,})/gu
const PEM_START = '-----BEGIN '
/** Looked for only right after `PEM_START`, and short, so that a file full of those takes linear time. */
const PEM_PRIVATE = /^-----BEGIN ([A-Z0-9 ]{0,40}PRIVATE KEY(?: BLOCK)?)-----/u

/** Gets what is hidden, and returns what stands there instead. */
export type Hide = (secret: string) => string

function hidePrivateKeys(text: string, hide: Hide): string {
  let out = ''
  let done = 0
  for (let start = text.indexOf(PEM_START); start !== -1;) {
    const label = PEM_PRIVATE.exec(text.slice(start, start + 80))?.[1]
    if (label === undefined) {
      // Not one, or cut off before its end. The next can still be one.
      start = text.indexOf(PEM_START, start + PEM_START.length)
      continue
    }
    const from = start + PEM_START.length + label.length + 5
    const end = text.indexOf(`-----END ${label}-----`, from)
    out += text.slice(done, from) + hide(text.slice(from, end === -1 ? undefined : end))
    if (end === -1) return out
    done = end
    start = text.indexOf(PEM_START, end)
  }
  return out + text.slice(done)
}

/** Every pattern has a length limit where two could compete, so that a long text takes linear time. */
export function maskText(text: string, secrets: Iterable<string> = [], hide: Hide = () => MASK): string {
  let result = text
  for (const secret of secrets) result = result.replaceAll(secret, hide)
  return hidePrivateKeys(result, hide)
    .replaceAll(AUTH_SCHEME, (_, scheme: string, value: string) => `${scheme} ${hide(value)}`)
    .replaceAll(KNOWN_KEY, hide)
    .replaceAll(/"([\w.-]{1,64})"(\s{0,8}:\s{0,8})"((?:[^"\\]|\\.)+)/gu, (all, name: string, between: string, value: string) => SECRET_FIELD.test(name) ? `"${name}"${between}"${hide(value)}` : all)
    .replaceAll(/([?&]|^)([\w.%-]{1,64})=([^&\s"'<>]+)/gmu, (all, before: string, name: string, value: string) => SECRET_NAME.test(name) ? `${before}${name}=${hide(value)}` : all)
    // Telegram has the key in the path.
    .replaceAll(/\/bot(\d{1,20}:[\w-]+)/gu, (_, key: string) => `/bot${hide(key)}`)
}

/** What must not be seen anywhere else in the same request either. */
export function secretsOf(url: string, headers: Headers): Set<string> {
  const values = headers.flatMap(([name, value]) => {
    if (!SECRET_NAME.test(name)) return []
    // The rest of a new cookie are plain words, such as `HttpOnly`.
    return name.toLowerCase() === 'set-cookie' ? [value.split(';')[0]!] : value.split(/[\s;,]+/u)
  })
  try {
    for (const [name, value] of new URL(url).searchParams) {
      if (SECRET_NAME.test(name)) values.push(value, encodeURIComponent(value))
    }
  } catch { /* Then it has none that we could name. */ }
  return new Set(values.flatMap(value => [value, value.slice(value.indexOf('=') + 1)]).filter(value => value.length >= MIN_SECRET))
}
