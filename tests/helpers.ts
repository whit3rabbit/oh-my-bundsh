/** What every plugin's test uses. The engine under test is the one from `bun run engine:build`, or the one BUNDSH_DSH_BIN names. */
import { afterAll } from 'bun:test'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

export const packages = resolve(import.meta.dir, '../packages')
export const cli = join(packages, 'launcher/src/cli.ts')
export const engine = resolve(process.env.BUNDSH_DSH_BIN || resolve(import.meta.dir, `../dist/engine/dsh-bun${process.platform === 'win32' ? '.exe' : ''}`))
if (!existsSync(engine)) throw new Error(`No engine at ${engine}. Run: bun run engine:build`)

const temps: string[] = []
export function temp(): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'bundsh-test-')))
  temps.push(dir)
  return dir
}
afterAll(() => { for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) })

/** A user who has never run bundsh, without the tester's own harness settings. Also without their Herdr terminal, which bundsh would report to. The language is pinned, so the launcher's words stay the same on every computer. */
export function freshEnv(extra: Record<string, string> = {}): Record<string, string | undefined> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:DSH_|BUNDSH_|DEEPSEEK_|HERDR_|HC_|no_proxy$|LANG$|LC_ALL$|LC_MESSAGES$)/iu.test(key)))
  return { ...inherited, LANG: 'en', BUNDSH_HOME: temp(), BUNDSH_DSH_BIN: engine, ...extra }
}

export interface App {
  stdout(): string
  stderr(): string
  /** Wait until it has printed `text`, or fail with what it did print once it ended or printed nothing more for 40 seconds. */
  until(text: string): Promise<void>
  stop(): Promise<number>
}

/** What a person has: a real terminal instead of pipes. `stdout` holds everything it was sent. */
export interface TerminalApp extends App {
  type(keys: string): void
  /** Resolves when bundsh ended by itself. */
  exited: Promise<number>
  /** Whether the terminal again takes lines and shows them, as a shell expects. */
  restored(): boolean
}

/** Start the Web UI through the launcher. It is ready, with every plugin activated or reported, at `dsh web:`. */
export function launch({ env = freshEnv(), cwd = temp(), args = [] as string[] } = {}): App {
  const child = Bun.spawn([cli, ...args, '--no-open', '--port', '0'], { cwd, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
  const text = { stdout: '', stderr: '' }
  const read = Promise.all((['stdout', 'stderr'] as const).map(async (name) => {
    const decoder = new TextDecoder()
    for await (const chunk of child[name]) text[name] += decoder.decode(chunk, { stream: true })
  }))
  return control(child, text, read)
}

/** Like `launch`, in a terminal. Windows has none here. */
export function launchInTerminal({ env = freshEnv(), cwd = temp(), args = [] as string[] } = {}): TerminalApp {
  const text = { stdout: '', stderr: '' }
  const decoder = new TextDecoder()
  const child = Bun.spawn([cli, ...args, '--no-open', '--port', '0'], {
    cwd, env, terminal: { cols: 200, rows: 50, data: (_, data) => { text.stdout += decoder.decode(data, { stream: true }) } },
  })
  const terminal = child.terminal as Bun.Terminal
  const usual = terminal.localFlags
  return {
    ...control(child, text),
    type: (keys) => { terminal.write(keys) },
    exited: child.exited,
    restored: () => terminal.localFlags === usual,
  }
}

function control(child: Bun.Subprocess, text: { stdout: string; stderr: string }, read?: Promise<unknown>): App {
  const all = (): string => `${text.stdout}\n${text.stderr}`
  return {
    stdout: () => text.stdout,
    stderr: () => text.stderr,
    async until(wanted) {
      // Not from the start: what a fixture does one after another takes longer with each plugin and scenario that we add.
      let deadline = Date.now() + 40_000
      let printed = all().length
      while (!all().includes(wanted)) {
        if (all().length > printed) [printed, deadline] = [all().length, Date.now() + 40_000]
        if (child.exitCode !== null || Date.now() > deadline) throw new Error(`Never printed "${wanted}":\n${all().replace(/token=\S+/gu, 'token=…')}`)
        await Bun.sleep(25)
      }
    },
    async stop() {
      child.kill('SIGTERM')
      const code = await child.exited
      await read
      return code
    },
  }
}

/** Open the Web UI as a browser does: the printed address trades its token for a cookie. */
export async function open(env: Record<string, string | undefined>, use: (page: string, get: (path: string, init?: RequestInit) => Promise<Response>) => Promise<void>, args: string[] = [], cwd?: string): Promise<void> {
  const app = launch({ env, args, cwd })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const get = (path: string, init?: RequestInit): Promise<Response> => fetch(new URL(path, url), { ...init, headers: { ...init?.headers as Record<string, string>, cookie } })
    await use(await (await get('/')).text(), get)
  } finally {
    await app.stop()
  }
}

/** Run a launcher command that ends by itself. */
export async function bundsh(env: Record<string, string | undefined>, ...args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  const child = Bun.spawn([cli, ...args], { cwd: temp(), env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
  const [stdout, stderr, code] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text(), child.exited])
  return { code, stdout, stderr }
}

/** What one agent's model was offered and given. `heard` holds the user messages that started a turn, and `reminders` what the engine and plugins added, as the last request had it. */
export interface Seen { tools: string[]; results: string[]; cards: unknown[]; heard: string[]; system: string; efforts?: (string | undefined)[]; reminders?: string[]; /** What the background pass of @bundsh/memory was given. */ learned?: string[] }
export interface Outcome extends Seen {
  child: Seen & { widened?: string }
  /** Results of the slash commands. */
  replies: { kind: string; text?: string }[]
  asked: { question: string; options: string[] }[]
  /** What the user was asked to approve, with `approve` or `refuse`. */
  approvals: { toolName: string; reason?: string; result: string }[]
}
/** What a provider counted for one reply of the scripted model. */
export interface Usage { inputTokens: number; outputTokens: number; cacheReadTokens?: number; cacheWriteTokens?: number; reasoningTokens?: number }
export type Step = { call: [string, Record<string, unknown>]; id?: string; usage?: Usage } | { write: [string, string] } | { say: string; usage?: Usage } | { hang: true } | { permissions: string }
export interface Scenario {
  cwd: string
  /** The agent is still open when bundsh ends. */
  stays?: boolean
  /** The user archives the session once it is done. */
  archive?: boolean
  preset?: string
  permissions?: string
  /** Optional reasoning efforts advertised by the scripted model. */
  reasoning?: { readonly efforts: readonly { readonly id: string; readonly name: string; readonly description?: string }[]; readonly defaultEffort?: string }
  steps?: Step[]
  /** What the user writes next, each time the agent is done. */
  then?: string[]
  /** What child agents do. */
  child?: Step[]
  /**
   * Slash commands to type instead of a message. `until` waits for a message to reach the agent, or for its child to
   * start, or for the MCP servers, which connect in the background. `reopen` wakes the finished child again and gives it more steps, which must end with `say`.
   * With `widen`, the user also tries to give the child full access, and `child.widened` is the answer.
   * `send` sends a user message and waits for the agent to become idle. `learned` waits for the background pass of
   * @bundsh/memory, and `nothing` for as long as that would take in a test.
   */
  commands?: (string | { until: 'agent' | 'child' | 'servers' | 'learned' | 'nothing' } | { reopen: Step[]; widen?: boolean } | { send: string })[]
  /** What the model answers to the background pass of @bundsh/memory. */
  learns?: string[]
  /** Answers to the questions the user is asked, in order: an option's label, or text to type. */
  answers?: string[]
  /** Allow (once) or reject every request to the user for approval. Without it, a request waits for an answer in the Web UI. */
  approve?: boolean
  /** Refuse them instead, unless a plugin answers first. */
  refuse?: boolean
  /** Another program writes this file, with this text, after a tool has read it and right before the tool writes. */
  meddle?: [string, string]
  /** How long the engine takes to close a child agent, in milliseconds. */
  closes?: number
  /** A message that wakes nobody reaches a child as it stops, so the engine keeps it open. It is woken after this time, in milliseconds. */
  parks?: number
  /** How long the code review plugin takes to save a report, in milliseconds. */
  saves?: number
  /** How long the user takes for each answer or approval, in milliseconds. */
  thinks?: number
}

/** Install the plugin that runs `scenarios` with a scripted model. Returns the arguments that turn it on, and its output file. */
export function scripted(env: Record<string, string | undefined>, scenarios: Record<string, Scenario>, rows: object[] = []): { args: string[]; output: string } {
  const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/scripted-agent')
  mkdirSync(plugin, { recursive: true })
  copyFileSync(join(import.meta.dir, 'fixtures/scripted-agent.js'), join(plugin, 'index.js'))
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/scripted-agent", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  const files = temp()
  const [input, output, patch] = [join(files, 'in.json'), join(files, 'out.json'), join(files, 'patch.yml')]
  writeFileSync(input, JSON.stringify(scenarios))
  writeFileSync(patch, JSON.stringify([...rows, { insert: [{ id: 'scripted-agent', name: '@fixture/scripted-agent', config: { scenarios: input, output, reports: join(packages, 'code-review/src/saved.ts') } }] }]))
  return { args: ['--patch', patch], output }
}

/** Start the Web UI once and let one agent after another work in it, each with a scripted model instead of a real one. It starts in `cwd`, if given. */
export async function runAgents(scenarios: Record<string, Scenario>, extra: Record<string, string> = {}, rows: object[] = [], cwd?: string): Promise<Record<string, Outcome>> {
  const env = freshEnv(extra)
  const { args, output } = scripted(env, scenarios, rows)
  const app = launch({ env, args, cwd })
  try {
    await app.until('scripted agents finished')
  } finally {
    await app.stop()
  }
  const outcomes = JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome> & { error?: string }
  if (outcomes.error) throw new Error(outcomes.error as string)
  return outcomes
}
