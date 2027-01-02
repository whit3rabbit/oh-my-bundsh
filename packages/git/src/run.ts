/** Starts the user's own `git`, `ssh`, `gh` and `glab`: never one that a repository planted, and without the user's keys and tokens. */
import { execFile, spawn } from 'node:child_process'
import { homedir } from 'node:os'
import { parse } from 'node:path'
import { promisify } from 'node:util'

const execFileAsync = promisify(execFile)
let xcodeCache: { ok: boolean; expires: number } | undefined
async function hasXcodeTools(): Promise<boolean> {
  const now = Date.now()
  if (xcodeCache !== undefined && xcodeCache.expires > now) return xcodeCache.ok
  const ok = await execFileAsync('/usr/bin/xcode-select', ['-p'], { timeout: 5_000 }).then(() => true, () => false)
  xcodeCache = { ok, expires: now + (ok ? 60_000 : 10_000) }
  return ok
}

export type Name = 'git' | 'ssh' | 'ssh-keygen' | 'ssh-add' | 'gh' | 'glab' | 'gt'
export interface Ran { readonly code: number | null; readonly stdout: string; readonly stderr: string }
export interface Programs {
  /** The home folder of the user. Everything that reads or writes there takes it from here, so that a test can never reach the real one. */
  readonly home: string
  readonly env: Readonly<Record<string, string | undefined>>
  find(name: Name): Promise<string | undefined>
  run(name: Name, args: readonly string[], options?: { input?: string; cwd?: string; timeout?: number }): Promise<Ran>
}

const MAX = 1024 * 1024
/** Variables that would point Git at another repository, or add settings to it. `GIT_CONFIG_GLOBAL` only says where the user's file is. */
const GIT = /^GIT_(?!CONFIG_GLOBAL$|CONFIG_SYSTEM$|CONFIG_NOSYSTEM$|SSL_|EXEC_PATH$)/u
/** Tokens in variables would win over the one that the user enters. */
const SECRET = /TOKEN|SECRET|PASSWORD|API_?KEY/iu

/** @param trustedPath - `PATH` without the folders that a repository can fill. Asked at each start. */
export function programs(trustedPath: () => Promise<string>, { home = homedir(), env: outer = process.env }: Partial<Pick<Programs, 'home' | 'env'>> = {}): Programs {
  const find = async (name: Name): Promise<string | undefined> => {
    const file = Bun.which(name, { PATH: await trustedPath() }) ?? undefined
    // A Mac without Apple's developer tools has this file too, but starting it only opens an installer.
    if (file === '/usr/bin/git' && process.platform === 'darwin' && !(await hasXcodeTools())) return undefined
    return file
  }
  return {
    home,
    env: outer,
    find,
    async run(name, args, { input, cwd = parse(home).root, timeout = 30_000 } = {}) {
      const PATH = await trustedPath()
      const file = Bun.which(name, { PATH })
      if (file === null) throw new Error(`${name} was not found. Install it first.`)
      const env = {
        ...Object.fromEntries(Object.entries(outer).filter(([key]) => !GIT.test(key) && !SECRET.test(key) && key.toUpperCase() !== 'PATH')),
        PATH, HOME: home, USERPROFILE: home,
        LC_ALL: 'C', NO_COLOR: '1',
        // Nobody could answer a question.
        GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never',
        GH_PROMPT_DISABLED: '1', GLAB_NO_PROMPT: '1', GLAB_PAGER: 'cat', GH_PAGER: '',
        GITEA_CLI_NO_UPDATE_NOTIFIER: '1', GITEA_CLI_NO_EXTENSIONS: '1',
        // Neither may report its use, or look for a new version of itself.
        GH_TELEMETRY: 'false', GH_NO_UPDATE_NOTIFIER: '1', GLAB_SEND_TELEMETRY: 'false', GLAB_CHECK_UPDATE: 'false',
      }
      return new Promise<Ran>((resolve, reject) => {
        // A group of its own, so that the helpers it started can be stopped with it.
        const group = process.platform !== 'win32'
        const child = spawn(file, args, { cwd, env, detached: group, windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
        const text = { stdout: '', stderr: '' }
        for (const stream of ['stdout', 'stderr'] as const) child[stream].setEncoding('utf8').on('data', (chunk: string) => { if (text[stream].length < MAX) text[stream] += chunk })
        // Not the option of `spawn`: that stops only the program, and a helper which holds its output would keep us waiting.
        const timer = setTimeout(() => {
          try { if (group) process.kill(-child.pid!, 'SIGKILL'); else child.kill() } catch { /* It just ended. */ }
          child.stdout.destroy()
          child.stderr.destroy()
          resolve({ code: null, stdout: text.stdout, stderr: `${text.stderr}\n${name} did not finish within ${timeout / 1000} seconds.` })
        }, timeout)
        child.on('error', (error) => { clearTimeout(timer); reject(error) })
        child.on('close', (code) => { clearTimeout(timer); resolve({ code, ...text }) })
        // It may have ended without reading.
        child.stdin.on('error', () => {})
        child.stdin.end(input ?? '')
      })
    },
  }
}

/** The last lines of what a program said, for the page. */
export function said({ stdout, stderr }: Ran): string {
  return (stderr.trim() || stdout.trim()).split('\n').slice(-4).join('\n').slice(0, 600)
}
