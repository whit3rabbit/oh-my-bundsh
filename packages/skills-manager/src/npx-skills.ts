/**
 * Runs lib/skills-runner.js, which holds a pinned copy of the `skills` package, on the engine's own executable. `npx`
 * itself would fetch code that nobody checked, and would need Node.
 */
import { existsSync, realpathSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { devNull, homedir } from 'node:os'
import { delimiter, isAbsolute, join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { resolvePaths } from './discovery.ts'
import { isWithin } from './paths.ts'
import type { RunnerRequest } from './runner/skills-runner.ts'
import type { ManagerStore } from './store.ts'
import type { NpxAddResult, NpxPreview, NpxRemoveResult, NpxSkill } from './types.ts'

const RUNNER = join(import.meta.dir, '..', 'lib', 'skills-runner.js')
const MAX_OUTPUT = 16 * 1024 * 1024
const LOCAL_MS = 30_000
/** A clone of a large repository over a slow line. */
const NETWORK_MS = 300_000

/** All that the runner, and the Git that it starts, get from the environment. Keys and tokens stay out. */
const PASSED = [
  'HOME', 'USERPROFILE', 'HOMEDRIVE', 'HOMEPATH', 'USER', 'LOGNAME', 'LANG', 'SHELL',
  'SystemRoot', 'windir', 'ComSpec', 'PATHEXT', 'APPDATA', 'LOCALAPPDATA', 'ProgramFiles', 'ProgramFiles(x86)', 'ProgramData',
  'HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'all_proxy', 'no_proxy', 'SSL_CERT_FILE', 'SSL_CERT_DIR', 'NODE_EXTRA_CA_CERTS',
  'SSH_AUTH_SOCK', 'GIT_SSH', 'GIT_SSH_COMMAND',
]
/** Where the lock file and the folders of some apps are, as `npx skills` in a terminal finds them. */
const LOCATIONS = ['XDG_STATE_HOME', 'XDG_CONFIG_HOME', 'CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'HERMES_HOME', 'GROK_HOME', 'VIBE_HOME', 'AUTOHAND_HOME', 'REASONIX_HOME', 'SARVAM_HOME']

function canonical(path: string): string {
  try { return realpathSync(path) } catch { return resolve(path) }
}

/**
 * PATH without the entries a repository can fill: relative ones, those inside `directories`, and `node_modules/.bin`,
 * which package scripts add. The same rule as in the other plugins that start programs from PATH.
 */
export function trustedPath(path: string, directories: string[], home = homedir()): string {
  // In the home directory or above, everything the user installed would count as inside.
  const repositories = directories.map(canonical).filter(directory => !isWithin(directory, canonical(home)))
  return path.split(delimiter).filter((entry) => {
    if (!isAbsolute(entry)) return false
    const real = canonical(entry)
    return !repositories.some(repository => isWithin(repository, entry) || isWithin(repository, real))
      && ![entry, real].some(item => /[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(item))
    // An empty PATH would mean the working directory.
  }).join(delimiter) || devNull
}

/** The sources that this page takes. The library knows more, and starts another program for some of them. */
export function checkSource(input: string): string {
  const source = input.trim()
  if (/[\p{Cc}]/u.test(source)) throw new Error('The source has characters that do not belong there.')
  if (source.startsWith('~/')) return join(resolvePaths().userHome, source.slice(2))
  if (isAbsolute(source)) return source
  if (/^[a-z0-9][a-z0-9-]*\/[\w.-]+(?:@[a-z0-9][\w.-]*)?(?:#[\w][\w./-]*)?$/iu.test(source) && !/\/\.{1,2}(?:[@#]|$)/u.test(source)) return source
  if (/^https:\/\//iu.test(source)) {
    const url = URL.parse(source)
    // The library would hand these to Notion's program.
    if (!url || /(?:^|\.)notion\.(?:so|site|com)$/iu.test(url.hostname)) throw new Error(`"${source}" is not a source that this page can use.`)
    // It would be stored and shown.
    if (url.username || url.password) throw new Error('Leave the password out of the URL. Git uses the one it has for that server.')
    return url.href
  }
  if (/^ssh:\/\/(?:[\w][\w.-]*@)?[a-z0-9][\w.-]*(?::\d+)?\/[^\s]+$/iu.test(source) || /^[\w][\w.-]*@[a-z0-9][\w.-]*:[^\s-][^\s]*$/iu.test(source)) return source
  throw new Error('Use owner/repo, an https:// or SSH Git URL, or a folder that starts with ~/ or /.')
}

type Where = { scope: 'global' } | { scope: 'project'; workspace: string }

export class NpxSkills {
  private last: Promise<unknown> = Promise.resolve()

  constructor(private readonly ctx: Context, private readonly store: ManagerStore) {}

  async list(where: Where, signal: AbortSignal): Promise<{ skills: NpxSkill[] }> {
    return this.run(where, { op: 'list' }, AbortSignal.any([signal, AbortSignal.timeout(LOCAL_MS)]))
  }

  async preview(where: Where, source: string, signal: AbortSignal): Promise<NpxPreview> {
    this.refuseOtherHome(where)
    return this.run(where, { op: 'preview', source: checkSource(source) }, AbortSignal.any([signal, AbortSignal.timeout(NETWORK_MS)]))
  }

  async add(where: Where, source: string, skills: string[], apps: string[]): Promise<NpxAddResult> {
    this.refuseOtherHome(where)
    return this.change(where, { op: 'add', source: checkSource(source), skills, apps }, NETWORK_MS)
  }

  async remove(where: Where, name: string): Promise<NpxRemoveResult> {
    return this.change(where, { op: 'remove', name }, LOCAL_MS)
  }

  /** One after another. Leaving the page does not stop a change halfway. */
  private change<T>(where: Where, request: Request, ms: number): Promise<T> {
    const next = this.last.then(() => this.run<T>(where, request, AbortSignal.timeout(ms)))
    this.last = next.catch(() => {})
    return next
  }

  private refuseOtherHome({ scope }: Where): void {
    const { agentsHome, userHome } = resolvePaths()
    if (scope === 'global' && canonical(agentsHome) !== canonical(join(userHome, '.agents'))) {
      throw new Error(`npx skills installs into ${join(userHome, '.agents')}, but DSH_AGENTS_HOME is ${agentsHome}, so bundsh would not see the skills.`)
    }
  }

  private async run<T>(where: Where, request: Request, signal: AbortSignal): Promise<T> {
    if (!existsSync(RUNNER)) throw new Error(`${RUNNER} is missing. Install bundsh again.`)
    const { userHome } = resolvePaths()
    const scratch = this.store.stagingDir()
    const workspace = where.scope === 'project' ? where.workspace : undefined
    // Tests set another home, and then nothing may lead back to the real one.
    const names = process.env.BUNDSH_SKILLS_USER_HOME ? PASSED : [...PASSED, ...LOCATIONS]
    const env: Record<string, string | undefined> = {
      // The engine adds these to its own environment, so each one that is left out must be named.
      ...Object.fromEntries(Object.keys(process.env).map(key => [key, undefined])),
      ...Object.fromEntries(names.flatMap(key => process.env[key] === undefined ? [] : [[key, process.env[key]]])),
      HOME: userHome, ...process.platform === 'win32' && { USERPROFILE: userHome },
      PATH: trustedPath(process.env.PATH ?? '', [process.cwd(), ...workspace === undefined ? [] : [workspace]]),
      // Its downloads and clones, which go with the folder also when it is stopped.
      TMPDIR: scratch, TMP: scratch, TEMP: scratch,
      BUN_BE_BUN: '1', DISABLE_TELEMETRY: '1', DO_NOT_TRACK: '1',
      // Nobody sees a prompt.
      GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never', GH_PROMPT_DISABLED: '1',
      ...!process.env.GIT_SSH && !process.env.GIT_SSH_COMMAND && { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' },
    }
    try {
      const handle = this.ctx.subprocess.spawn({
        argv: [process.execPath, '--no-env-file', `--config=${devNull}`, RUNNER],
        // Never the workspace: Git and Bun read files of the folder they start in.
        cwd: scratch, env, signal, graceMs: 1000,
        stdio: {
          stdin: { data: JSON.stringify({ ...request, scope: where.scope, cwd: workspace ?? scratch } satisfies RunnerRequest) },
          stdout: { maxBytes: MAX_OUTPUT }, stderr: { maxBytes: 4096 },
        },
      })
      const { exitCode } = await handle.done
      if (signal.aborted) throw new Error((signal.reason as Error | undefined)?.name === 'TimeoutError' ? 'It took too long and was stopped.' : 'Stopped.')
      const output = handle.collected.stdout?.readFrom(0)
      if (exitCode !== 0 || !output?.text || output.lossy) {
        throw new Error(`The skills runner failed: ${handle.collected.stderr?.readFrom(0).text.trim() || `exit code ${exitCode}`}`)
      }
      const answer = JSON.parse(output.text) as { data?: T; error?: string }
      if (answer.error !== undefined) throw new Error(answer.error)
      return answer.data as T
    } finally {
      await rm(scratch, { recursive: true, force: true }).catch(() => {})
    }
  }
}

type WithoutPlace<T> = T extends unknown ? Omit<T, 'scope' | 'cwd'> : never
type Request = WithoutPlace<RunnerRequest>
