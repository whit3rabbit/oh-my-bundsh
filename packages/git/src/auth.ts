/**
 * Multi-source Forge authentication: saved PATs in the engine's credential store (`ctx.credentials`),
 * explicit opt-in environment variables (from bundsh's launch env or `~/.bundsh/.env`, never from a repo's `.env`),
 * zero-network local CLI host discovery, and on-demand per-host status checks.
 */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { RefusedError } from './git-config.ts'
import { said, type Programs } from './run.ts'
import { hostOf, type EnvTokenStatus, type ForgeKind, type HostAuthStatus, type SavedAccount } from './shared.ts'

export interface Credentials {
  resolve(ref: string): Promise<{ value: string } | undefined>
  set(ref: string, value: string): Promise<unknown>
  unset(ref: string): Promise<unknown>
}

export interface TokenMatch {
  readonly token: string
  readonly source: 'pat' | 'env'
  readonly envVar?: string
}

export interface GitAuthService {
  tokenFor(kind: ForgeKind, host: string): Promise<TokenMatch | undefined>
  describe(kind: ForgeKind, host: string): Promise<{ hasPat: boolean; login?: string; envVar?: string; envAllowed: boolean }>
}

interface AuthPrefs {
  readonly version: 1
  readonly allowEnv: Record<ForgeKind, boolean>
  readonly savedHosts: readonly { readonly kind: ForgeKind; readonly host: string; readonly login?: string }[]
}

const DEFAULT_PREFS: AuthPrefs = {
  version: 1,
  allowEnv: { github: false, gitlab: false, gitea: false },
  savedHosts: [],
}

const prefsFile = (stateDir: string): string => join(stateDir, 'git-auth.json')

/** Distinct credential store key per (kind, host), strictly separate from `BUNDSH_BOT_*`. */
export const patKeyOf = (kind: ForgeKind, host: string): string =>
  `BUNDSH_GIT_PAT_${kind.toUpperCase()}_${host.toLowerCase().replaceAll(/[^a-z0-9]/gu, char => `_${char.codePointAt(0)!.toString(16)}_`)}`

/** Trusted environment variables checked per provider. */
export const ENV_VARS: Record<ForgeKind, readonly string[]> = {
  github: ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_ENTERPRISE_TOKEN'],
  gitlab: ['GITLAB_TOKEN', 'GLAB_TOKEN'],
  gitea: ['GITEA_TOKEN'],
}

/**
 * The host that a token in the environment belongs to, as `gh`, `glab` and `gt` see it. Every other host would get the
 * secret of this one, so there is no guess: `undefined` means that nothing says where it belongs, and it is not used.
 */
export function envHostOf(envVar: string, env: Readonly<Record<string, string | undefined>>): string | undefined {
  const named = (...names: readonly string[]): string | undefined => names.map(name => env[name]?.trim()).find(Boolean)
  switch (envVar) {
    case 'GH_TOKEN':
    case 'GITHUB_TOKEN': {
      const host = hostOf(named('GH_HOST') ?? '', true)
      return host?.endsWith('.ghe.com') ? host : 'github.com'
    }
    case 'GH_ENTERPRISE_TOKEN': {
      const host = hostOf(named('GH_HOST') ?? '', true)
      return host === 'github.com' || host?.endsWith('.ghe.com') ? undefined : host
    }
    case 'GITLAB_TOKEN':
    case 'GLAB_TOKEN': return hostOf(named('GITLAB_HOST', 'GITLAB_URI', 'GL_HOST') ?? 'gitlab.com', true)
    case 'GITEA_TOKEN': return hostOf(named('GITEA_CLI_HOST', 'GITEA_INSTANCE_URL') ?? '', true)
    default: return undefined
  }
}

function apiRoot(kind: ForgeKind, host: string): string {
  if (kind === 'gitlab') return `https://${host}/api/v4`
  if (kind === 'gitea') return `https://${host}/api/v1`
  return host === 'github.com' || host.endsWith('.ghe.com') ? `https://api.${host}` : `https://${host}/api/v3`
}

function authHeader(kind: ForgeKind, token: string): Record<string, string> {
  if (kind === 'gitlab') return { 'PRIVATE-TOKEN': token }
  if (kind === 'gitea') return { authorization: `token ${token}` }
  return { authorization: `Bearer ${token}` }
}

/** Verify a token against the host's `/user` endpoint without following redirects. */
export async function verifyHostToken(
  kind: ForgeKind,
  host: string,
  token: string,
  fetcher: typeof fetch = fetch,
): Promise<{ login?: string }> {
  const response = await fetcher(`${apiRoot(kind, host)}/user`, {
    headers: { ...authHeader(kind, token), accept: 'application/json', 'user-agent': 'bundsh' },
    redirect: 'manual',
    signal: AbortSignal.timeout(20_000),
  }).catch((error: unknown) => {
    throw new RefusedError(`${host} did not answer: ${error instanceof Error ? error.message : String(error)}`)
  })
  if (response.status === 401) {
    await response.body?.cancel()
    throw new RefusedError(`${host} does not accept this token.`)
  }
  if (response.status === 403) {
    await response.body?.cancel()
    const scopes = kind === 'github' ? 'repo, read:org, gist' : kind === 'gitlab' ? 'api and write_repository' : 'read:user and repository'
    throw new RefusedError(`${host} knows this token, but it may not read your user. Check that it has the scopes ${scopes}.`)
  }
  if (response.status !== 200) {
    await response.body?.cancel()
    const name = kind === 'github' ? 'GitHub' : kind === 'gitlab' ? 'GitLab' : 'Gitea'
    throw new RefusedError(`${host} answered ${response.status}. Is it a ${name}?`)
  }
  const body = await response.json().catch(() => ({})) as Record<string, unknown>
  const login = typeof body.login === 'string' && body.login ? body.login : typeof body.username === 'string' && body.username ? body.username : undefined
  return login ? { login } : {}
}

function atomicWrite(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const partial = join(dirname(path), `.bundsh-${randomUUID()}`)
  try {
    writeFileSync(partial, content, { mode: 0o600, flag: 'wx' })
    renameSync(partial, path)
  } finally {
    rmSync(partial, { force: true })
  }
}

/** The host names in a YAML file of `gh`, `glab` or `gt`: the keys at the top, or those right below `hosts:`. Reads no other line. */
function hostKeys(file: string, below: boolean): string[] {
  let lines: string[]
  try { lines = readFileSync(file, 'utf8').split(/\r?\n/u) } catch { return [] }
  const found: string[] = []
  // How far the names are indented. Below `hosts:` the first one says so, because each program chooses for itself.
  let depth: number | undefined = below ? undefined : 0
  let inside = !below
  for (const line of lines) {
    if (/^\s*(?:#|$)/u.test(line)) continue
    const indent = line.length - line.trimStart().length
    if (below && indent === 0) {
      inside = line.trimEnd() === 'hosts:'
      depth = undefined
      continue
    }
    if (!inside) continue
    depth ??= indent
    const [, name] = indent === depth ? /^["']?([a-z0-9][a-z0-9.:-]*)["']?:(?:\s|$)/iu.exec(line.trim()) ?? [] : []
    if (name !== undefined) found.push(name)
  }
  return found
}

/** The hosts that `gh`, `glab` and `gt` know, from their own files. Asks no host, and reads no token. */
export function localCliHosts(home: string, env: Readonly<Record<string, string | undefined>>, platform = process.platform): SavedAccount[] {
  const dot = join(home, '.config')
  const config = env.XDG_CONFIG_HOME || dot
  // `glab` and `gt` use the folder of the system instead.
  const system = env.XDG_CONFIG_HOME || (platform === 'darwin' ? join(home, 'Library/Application Support') : platform === 'win32' ? env.LOCALAPPDATA || join(home, 'AppData/Local') : dot)
  const glab = env.GLAB_CONFIG_DIR ? [env.GLAB_CONFIG_DIR] : [join(dot, 'glab-cli'), join(system, 'glab-cli')]
  const gh = env.GH_CONFIG_DIR || (platform === 'win32' && !env.XDG_CONFIG_HOME && env.APPDATA ? join(env.APPDATA, 'GitHub CLI') : join(config, 'gh'))
  const gtDir = env.GITEA_CLI_CONFIG_DIR || join(system, 'gitea-cli')
  const names: Record<ForgeKind, string[]> = {
    github: hostKeys(join(gh, 'hosts.yml'), false),
    // It uses only the first file that is there.
    gitlab: hostKeys(join(glab.find(folder => existsSync(join(folder, 'config.yml'))) ?? glab[0]!, 'config.yml'), true),
    gitea: hostKeys(join(gtDir, 'hosts.yml'), true),
  }
  return (['github', 'gitlab', 'gitea'] as const).flatMap(kind =>
    [...new Set(names[kind].flatMap(name => hostOf(name, true) ?? []))].map((host): SavedAccount => ({ kind, host, source: 'cli' })))
}

export class GitAuthManager implements GitAuthService {
  constructor(
    private readonly stateDir: string,
    private readonly env: Readonly<Record<string, string | undefined>>,
    private readonly credentials: () => Credentials | undefined,
    private readonly fetcher: typeof fetch = fetch,
  ) {}

  #prefsCache: { mtimeMs: number; size: number; value: AuthPrefs } | undefined

  #load(): AuthPrefs {
    const file = prefsFile(this.stateDir)
    let info
    try {
      info = statSync(file)
    } catch {
      this.#prefsCache = undefined
      return DEFAULT_PREFS
    }
    if (this.#prefsCache !== undefined && this.#prefsCache.mtimeMs === info.mtimeMs && this.#prefsCache.size === info.size) {
      return this.#prefsCache.value
    }
    try {
      const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<AuthPrefs>
      const allow = raw.allowEnv
      const savedHosts = Array.isArray(raw.savedHosts)
        ? raw.savedHosts.filter((entry): entry is { kind: ForgeKind; host: string; login?: string } =>
          typeof entry === 'object' && entry !== null
          && (entry.kind === 'github' || entry.kind === 'gitlab' || entry.kind === 'gitea')
          && typeof entry.host === 'string' && hostOf(entry.host, true) === entry.host)
        : []
      const value: AuthPrefs = {
        version: 1,
        allowEnv: {
          github: allow?.github === true,
          gitlab: allow?.gitlab === true,
          gitea: allow?.gitea === true,
        },
        savedHosts,
      }
      this.#prefsCache = { mtimeMs: info.mtimeMs, size: info.size, value }
      return value
    } catch {
      this.#prefsCache = undefined
      return DEFAULT_PREFS
    }
  }

  #save(prefs: AuthPrefs): void {
    const file = prefsFile(this.stateDir)
    atomicWrite(file, `${JSON.stringify(prefs, undefined, 2)}\n`)
    try {
      const info = statSync(file)
      this.#prefsCache = { mtimeMs: info.mtimeMs, size: info.size, value: prefs }
    } catch {
      this.#prefsCache = undefined
    }
  }

  /** Non-secret list of env vars detected in bundsh's own launch env. Never exposes values. */
  detectEnv(): EnvTokenStatus[] {
    const prefs = this.#load()
    const result: EnvTokenStatus[] = []
    for (const kind of ['github', 'gitlab', 'gitea'] as const) {
      for (const envVar of ENV_VARS[kind]) {
        const present = typeof this.env[envVar] === 'string' && this.env[envVar]!.trim() !== ''
        const host = envHostOf(envVar, this.env)
        result.push({ kind, envVar, present, allowed: prefs.allowEnv[kind], ...host !== undefined && { host } })
      }
    }
    return result
  }

  setAllowEnv(kind: ForgeKind, allowed: boolean): EnvTokenStatus[] {
    const prefs = this.#load()
    this.#save({ ...prefs, allowEnv: { ...prefs.allowEnv, [kind]: allowed } })
    return this.detectEnv()
  }

  /** The token in the environment that belongs to this host. It stays on this side. */
  envTokenOf(kind: ForgeKind, host: string): { envVar: string; token: string } | undefined {
    for (const envVar of ENV_VARS[kind]) {
      if (envHostOf(envVar, this.env) !== host.toLowerCase()) continue
      const value = this.env[envVar]?.trim()
      if (value) return { envVar, token: value }
    }
    return undefined
  }

  async savePat(kind: ForgeKind, host: string, token: string, verify = true): Promise<{ login?: string }> {
    if (hostOf(host, true) !== host) throw new RefusedError(`"${host}" is not a host name.`)
    if (!/^[\x21-\x7E]{8,4096}$/u.test(token)) throw new RefusedError('This does not look like a token. It must be one line without spaces.')
    const store = this.credentials()
    if (!store) throw new RefusedError('The credential store is not ready yet. Try again in a moment.')
    const login = verify ? (await verifyHostToken(kind, host, token, this.fetcher)).login : undefined
    await store.set(patKeyOf(kind, host), token)
    const prefs = this.#load()
    const rest = prefs.savedHosts.filter(entry => !(entry.kind === kind && entry.host === host))
    this.#save({ ...prefs, savedHosts: [...rest, { kind, host, ...(login ? { login } : {}) }] })
    return { ...(login ? { login } : {}) }
  }

  async forgetPat(kind: ForgeKind, host: string): Promise<void> {
    if (hostOf(host, true) !== host) throw new RefusedError(`"${host}" is not a host name.`)
    const store = this.credentials()
    if (store) await store.unset(patKeyOf(kind, host))
    const prefs = this.#load()
    this.#save({ ...prefs, savedHosts: prefs.savedHosts.filter(entry => !(entry.kind === kind && entry.host === host)) })
  }

  async savedHosts(): Promise<SavedAccount[]> {
    const prefs = this.#load()
    const store = this.credentials()
    if (!store) return []
    const verified = await Promise.all(prefs.savedHosts.map(async (entry): Promise<SavedAccount | undefined> => {
      const has = await store.resolve(patKeyOf(entry.kind, entry.host))
      return has ? { kind: entry.kind, host: entry.host, ...(entry.login ? { login: entry.login } : {}), source: 'pat' } : undefined
    }))
    return verified.filter((entry): entry is SavedAccount => entry !== undefined)
  }

  async tokenFor(kind: ForgeKind, host: string): Promise<TokenMatch | undefined> {
    const store = this.credentials()
    if (store) {
      const saved = await store.resolve(patKeyOf(kind, host))
      if (saved?.value) return { token: saved.value, source: 'pat' }
    }
    const prefs = this.#load()
    if (prefs.allowEnv[kind]) {
      const envMatch = this.envTokenOf(kind, host)
      if (envMatch) return { token: envMatch.token, source: 'env', envVar: envMatch.envVar }
    }
    return undefined
  }

  async describe(kind: ForgeKind, host: string): Promise<{ hasPat: boolean; login?: string; envVar?: string; envAllowed: boolean }> {
    const lower = host.toLowerCase()
    const prefs = this.#load()
    const store = this.credentials()
    const hasPat = store ? await store.resolve(patKeyOf(kind, lower)) !== undefined : false
    const entry = prefs.savedHosts.find(other => other.kind === kind && other.host === lower)
    const envMatch = this.envTokenOf(kind, lower)
    return {
      hasPat,
      ...(hasPat && entry?.login ? { login: entry.login } : {}),
      ...(envMatch ? { envVar: envMatch.envVar } : {}),
      envAllowed: prefs.allowEnv[kind],
    }
  }

  /** On-demand live status check for one host across CLI, Saved PAT, env token, and Git credential helper. */
  async checkStatus(programs: Programs, kind: ForgeKind, host: string): Promise<HostAuthStatus> {
    if (hostOf(host, true) !== host) throw new RefusedError(`"${host}" is not a host name.`)
    const cli = kind === 'github' ? 'gh' : kind === 'gitlab' ? 'glab' : 'gt'
    const prefs = this.#load()
    const cliInstalled = await programs.find(cli) !== undefined
    const store = this.credentials()

    const helperRan = await programs.run('git', ['config', '--includes', '--get-all', `credential.https://${host}.helper`]).catch(() => undefined)
    const gitHelper = helperRan?.code === 0
      ? helperRan.stdout.split('\n').slice(0, -1).reduce<string[]>((all, h) => h === '' ? [] : [...all, h], []).at(-1) ?? null
      : null

    let cliSignedIn = false
    let cliUser: string | undefined
    let cliError: string | undefined
    if (cliInstalled) {
      const args = kind === 'gitea'
        ? ['--no-input', '--host', host, 'api', 'user']
        : ['api', '--hostname', host, 'user']
      const ran = await programs.run(cli, args, { timeout: 15_000 }).catch((error: unknown) => ({ code: null, stdout: '', stderr: String(error) }))
      if (ran.code === 0) {
        try {
          const parsed = JSON.parse(ran.stdout) as Record<string, unknown>
          cliSignedIn = true
          cliUser = typeof parsed.login === 'string' ? parsed.login : typeof parsed.username === 'string' ? parsed.username : undefined
        } catch {
          cliSignedIn = true
        }
      } else {
        cliError = said(ran) || `${cli} is not signed in to ${host}.`
      }
    }

    const saved = store ? await store.resolve(patKeyOf(kind, host)) : undefined
    let patValid: boolean | undefined
    let patUser: string | undefined
    let patError: string | undefined
    if (saved?.value) {
      try {
        const verified = await verifyHostToken(kind, host, saved.value, this.fetcher)
        patValid = true
        patUser = verified.login
      } catch (error) {
        patValid = false
        patError = error instanceof Error ? error.message : String(error)
      }
    }

    const envMatch = this.envTokenOf(kind, host)
    let envValid: boolean | undefined
    let envUser: string | undefined
    let envError: string | undefined
    if (envMatch && prefs.allowEnv[kind]) {
      try {
        const verified = await verifyHostToken(kind, host, envMatch.token, this.fetcher)
        envValid = true
        envUser = verified.login
      } catch (error) {
        envValid = false
        envError = error instanceof Error ? error.message : String(error)
      }
    }

    return {
      kind,
      host,
      cliInstalled,
      cliSignedIn,
      ...(cliUser ? { cliUser } : {}),
      ...(cliError ? { cliError } : {}),
      patSaved: saved?.value !== undefined,
      ...(patValid !== undefined ? { patValid } : {}),
      ...(patUser ? { patUser } : {}),
      ...(patError ? { patError } : {}),
      ...(envMatch ? { envVar: envMatch.envVar } : {}),
      envAllowed: prefs.allowEnv[kind],
      ...(envValid !== undefined ? { envValid } : {}),
      ...(envUser ? { envUser } : {}),
      ...(envError ? { envError } : {}),
      gitHelper,
    }
  }
}
