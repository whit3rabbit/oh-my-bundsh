/** The `debug` tool: run a program in a real debugger, inside the same sandbox as the shell tool. */
import { stat } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { SandboxExecutionPolicy } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import type {} from '@deepseek-ai/dsh-subprocess'
import type {} from '@deepseek-ai/dsh-working-directory'
import { ToolArgsError, defineTool, type ToolExecution } from '@deepseek-ai/dsh-tools'
import z from '@deepseek-ai/schemastery'
import { ADAPTERS, adapterFor, adapters, developerDir, trustedPath, type AdapterName, type Command } from './adapters.ts'
import { DebugError } from './protocol.ts'
import { Session, type Breakpoint, type Variable } from './session.ts'

export const name = 'bundsh-debug'

export const inject = ['sandbox', 'sandboxPolicy', 'subprocess', 'tools', 'workingDirectory']

export interface Config {
  /** Commands that replace the default ones, by debugger. */
  adapters: Partial<Record<AdapterName, Command>>
  /** Debuggers to leave out. */
  disable: AdapterName[]
  /** A program that nobody looks at for this long is ended. */
  idleMinutes: number
}

const command = z.object({ command: z.string().required(), args: z.array(String).default([]) })

export const Config: z<Partial<Config>, Config> = z.object({
  adapters: z.dict(command, z.union(ADAPTERS)).default({}) as unknown as z<Config['adapters']>,
  disable: z.array(z.union(ADAPTERS)).default([]),
  idleMinutes: z.number().min(0.01).max(35_000).default(30),
})

const ACTIONS = ['launch', 'breakpoints', 'continue', 'step_over', 'step_in', 'step_out', 'pause', 'stack', 'variables', 'evaluate', 'stop'] as const
const STEPS = { continue: 'continue', step_over: 'next', step_in: 'stepIn', step_out: 'stepOut' } as const

interface Args {
  action: (typeof ACTIONS)[number]
  program?: string
  module?: string
  args?: string[]
  cwd?: string
  debugger?: AdapterName
  breakpoints?: Breakpoint[]
  wait_seconds?: number
  frame?: number
  reference?: number
  expression?: string
  thread?: number
}

interface Running {
  session: Session
  /** The sandbox that the program runs in. */
  sandbox: string
  inFlight: number
  idle?: ReturnType<typeof setTimeout>
  detach(): void
}

const TOOL_TIMEOUT_MS = 150_000
const MAX_VARIABLES = 100
/** Shown at every stop. The rest is one `variables` call away. */
const MAX_VARIABLES_AT_STOP = 20
const MAX_VALUE = 200

const clip = (text: string, length: number): string => text.length <= length ? text : `${text.slice(0, length)}… (${text.length} characters)`

function describe({ name, type, value, reference }: Variable): string {
  // The value of a function can be its source.
  const shown = clip(value.replace(/\s*\n\s*/gu, ' '), MAX_VALUE)
  return `${name}${type === undefined ? '' : `: ${clip(type, 100)}`} = ${shown}${reference > 0 ? ` [reference ${reference}]` : ''}`
}

const list = (variables: Variable[], limit = MAX_VARIABLES): string => variables.length === 0 ? '(none)'
  : [...variables.slice(0, limit).map(describe), ...variables.length > limit ? [`… and ${variables.length - limit} more`] : []].join('\n')

export async function apply(ctx: Context, config: Config): Promise<void> {
  // Sockets, the sandbox and the cleanup all work differently there, and none of it was tried.
  if (process.platform === 'win32') return
  const PATH = trustedPath(process.env.PATH ?? '', process.cwd())
  const found: Partial<Record<AdapterName, Command>> = {}
  await Promise.all(ADAPTERS.filter(name => !config.disable.includes(name)).map(async (name) => {
    const own = config.adapters[name]
    const command = await find(ctx, own ? [own] : adapters[name].commands, PATH)
    if (command) found[name] = command
    else if (own) ctx.logger.warn(`${name}: ${own.command} is not installed`)
  }))
  const ready = ADAPTERS.filter(name => found[name])
  // The model should not see a tool that can only fail.
  if (ready.length === 0) return

  /** Each agent has its own program, which ends with it. */
  const running = new Map<Agent, Running>()
  ctx.effect(() => () => Promise.allSettled([...running.keys()].map(end)).then(() => undefined), 'debug sessions')

  async function end(agent: Agent): Promise<void> {
    const current = running.get(agent)
    if (!current) return
    running.delete(agent)
    clearTimeout(current.idle)
    current.detach()
    await current.session.close()
  }

  function touch(agent: Agent): void {
    const current = running.get(agent)
    if (!current || current.inFlight > 0) return
    clearTimeout(current.idle)
    current.idle = setTimeout(() => { void end(agent) }, Math.min(config.idleMinutes * 60_000, 2_147_483_647))
  }

  /** The files the shell tool may write to in this call. A program under the debugger gets the same. */
  function policyFor(agent: Agent, exec: ToolExecution): SandboxExecutionPolicy {
    return ctx.sandboxPolicy.resolve({ session: agent.session, ...exec.parent === undefined ? {} : { parent: exec.parent.token } })
  }

  const launching = new Set<Agent>()

  async function launch(agent: Agent, args: Args, exec: ToolExecution): Promise<Session> {
    if (running.has(agent) || launching.has(agent)) throw new DebugError('A program is already being debugged. Stop it first', 'DEBUG_FAILED')
    if ((args.program === undefined) === (args.module === undefined)) throw new ToolArgsError(['launch needs either program or module'])
    const policy = policyFor(agent, exec)
    if (policy.mode === 'read-only') {
      throw new DebugError('Debuggers need to write temporary files, which the read-only permission does not allow. The user can change the permission', 'DEBUG_NOT_ALLOWED')
    }
    launching.add(agent)
    let session: Session | undefined
    try {
      const workdir = await ctx.workingDirectory.ensure(agent, exec.signal)
      const cwd = resolve(workdir, args.cwd ?? '.')
      const program = args.module ?? resolve(workdir, args.program as string)
      const stats = args.module === undefined ? await stat(program).catch(() => undefined) : undefined
      if (args.module === undefined && !stats) throw new DebugError(`${program} does not exist`, 'DEBUG_FAILED')
      const directory = stats?.isDirectory() ?? false
      const kind = args.debugger ?? (args.module === undefined ? adapterFor(program, directory) : 'python')
      if (args.module !== undefined && kind !== 'python') throw new ToolArgsError(['module works only for python'])
      const command = found[kind]
      if (!command) throw new DebugError(`There is no debugger for ${kind} programs. The user can install ${adapters[kind].install} and restart bundsh`, 'DEBUG_UNAVAILABLE')

      session = new Session(adapters[kind])
      // Registered before it starts, so that it ends with the agent even while it is starting.
      const detach = agent.ctx.effect(() => () => end(agent), 'debug session')
      running.set(agent, { session, sandbox: boundary(policy), inFlight: 0, detach: () => { void detach() } })
      const pythonBin = kind === 'python' ? await python(ctx, cwd, workdir, PATH) : undefined
      if (running.get(agent)?.session !== session) throw new DebugError('Debug session was closed before launch', 'DEBUG_FAILED')
      await session.launch({
        adapter: adapters[kind], command: command.command, args: command.args ?? [],
        target: { program, directory, module: args.module !== undefined, args: args.args ?? [], cwd, python: pythonBin },
        env: { PATH }, breakpoints: locate(args.breakpoints, workdir), signal: exec.signal,
        confine: async (argv, temp) => policy.mode === 'danger-full-access' ? argv : (await ctx.sandbox.confine(argv, {
          ...policy, mode: 'workspace-write', additionalWritableRoots: [...policy.additionalWritableRoots ?? [], temp],
        }, exec.signal)).argv,
        spawn: spec => ctx.subprocess.spawn(spec),
      })
      return session
    } catch (error) {
      if (session !== undefined) {
        if (running.get(agent)?.session === session) await end(agent)
        else await session.close().catch(() => {})
      }
      throw error
    } finally {
      launching.delete(agent)
    }
  }

  /** What the model needs after the program ran: why it stopped, where, with which values, and what it printed. */
  async function report(agent: Agent, session: Session, signal: AbortSignal): Promise<string> {
    // The exit code can arrive last.
    if (session.state === 'ended') await end(agent)
    const parts = [session.reason()]
    if (session.state === 'stopped') {
      const frames = await session.stack(5, signal)
      parts.push(frames.map(({ name, file, line }, index) => `#${index} ${name}${file === undefined ? '' : ` at ${file}:${line}`}`).join('\n'))
      // Not every place has variables, such as a stop inside of the C library.
      const variables = await session.variables({ frame: 0 }, signal).catch(() => [])
      if (variables.length > 0) parts.push(`Variables of #0:\n${list(variables, MAX_VARIABLES_AT_STOP)}`)
    }
    const output = session.takeOutput().trimEnd()
    if (output) parts.push(`Output:\n${output}`)
    return parts.join('\n\n')
  }

  ctx.tools.register(defineTool({
    name: 'debug',
    guidance: {
      order: 'TOOL_LSP',
      text: 'Use debug when reading the code does not explain what a program does: it runs the program in a real debugger, and shows the stack and variables where it stops. For a simple question, a test or a print is faster.',
      retirement: 'The debug tool is no longer available. Its guidance no longer applies.',
    },
    description: `Run a program in a debugger. Available for: ${ready.map(name => adapters[name].extensions[0] ? `${name} (${adapters[name].extensions.join(', ')})` : `${name} (compiled programs with debug information)`).join(', ')}. `
      + 'Start with `launch` and breakpoints: the program runs until a breakpoint, a crash or its end. Every action that moves the program returns where it stopped, the stack, the variables of the innermost frame, and new output. '
      + 'One program at a time. It runs in the same sandbox as shell commands, and cannot read input.',
    parameters: {
      action: { type: 'string', required: true, enum: [...ACTIONS], description: '`breakpoints` replaces all breakpoints. `stop` ends the program.' },
      program: { type: 'string', description: 'For launch: the script, compiled executable, or Go file, `_test.go` file or package directory.' },
      module: { type: 'string', description: 'For launch, instead of program: a Python module, such as pytest.' },
      args: { type: 'array', items: { type: 'string' }, description: 'For launch: arguments of the program.' },
      cwd: { type: 'string', description: 'For launch: the directory to run in. Defaults to the session workspace.' },
      debugger: { type: 'string', enum: ready, description: 'For launch: overrides the choice by file extension. For example go for a compiled Go program.' },
      breakpoints: {
        type: 'array', description: 'For launch and breakpoints.',
        items: { type: 'object', additionalProperties: false, properties: {
          file: { type: 'string', required: true }, line: { type: 'integer', required: true },
          condition: { type: 'string', description: 'Stop only if this expression is true.' },
        } },
      },
      wait_seconds: { type: 'integer', description: 'How long to wait for the program to stop, 1 to 120. Defaults to 20. After that it keeps running.' },
      frame: { type: 'integer', description: 'For variables and evaluate: the number of the stack frame. Defaults to 0, the innermost.' },
      reference: { type: 'integer', description: 'For variables: shows the parts of the value that was listed with this reference. It is valid until the program moves.' },
      expression: { type: 'string', description: 'For evaluate: an expression in the language of the program. It can change the program.' },
      thread: { type: 'integer', description: 'For stack: another thread.' },
    },
    output: {
      schema: { type: 'object', additionalProperties: false, properties: { text: { type: 'string', required: true } } },
      render: (_args, { text }) => [{ type: 'text', text }],
    },
    timeoutMs: TOOL_TIMEOUT_MS,
    async execute(raw, exec): Promise<{ text: string }> {
      const args = raw as Args
      const { agent, signal } = exec
      if (!agent) throw new DebugError('debug works only in an agent session', 'DEBUG_UNAVAILABLE')
      const wait = Math.min(120, Math.max(1, args.wait_seconds ?? 20)) * 1000
      let active: Running | undefined
      try {
        if (args.action === 'launch') {
          const session = await launch(agent, args, exec)
          active = running.get(agent)
          if (active) {
            active.inFlight += 1
            clearTimeout(active.idle)
            active.idle = undefined
          }
          await session.settle(wait, signal)
          return { text: await report(agent, session, signal) }
        }
        const current = running.get(agent)
        if (!current) throw new DebugError('No program is being debugged. Use launch first', 'DEBUG_NO_SESSION')
        active = current
        active.inFlight += 1
        clearTimeout(current.idle)
        current.idle = undefined
        const { session } = current
        if (args.action === 'stop') {
          await end(agent)
          return { text: ['The program was stopped.', session.takeOutput().trimEnd()].filter(Boolean).join('\n\nOutput:\n') }
        }
        // `evaluate` and `continue` run code, which must not keep a permission that the user has taken back.
        if (current.sandbox !== boundary(policyFor(agent, exec))) {
          await end(agent)
          throw new DebugError('The permissions changed since the program was started, so it was stopped. Launch it again', 'DEBUG_NOT_ALLOWED')
        }
        // It can have ended, or stopped, since the last call.
        if (session.state === 'ended') return { text: await report(agent, session, signal) }
        switch (args.action) {
          case 'breakpoints':
            return { text: (await session.setBreakpoints(locate(args.breakpoints, await ctx.workingDirectory.ensure(agent, signal)), signal)).join('\n') || 'There are no breakpoints now.' }
          case 'pause':
            await session.pause(signal)
            await session.settle(10_000, signal)
            return { text: await report(agent, session, signal) }
          case 'stack': {
            const frames = await session.stack(50, signal, args.thread)
            const threads = await session.threads(signal)
            return { text: [
              frames.map(({ name, file, line }, index) => `#${index} ${name}${file === undefined ? '' : ` at ${file}:${line}`}`).join('\n'),
              ...threads.length > 1 ? [`Threads:\n${threads.slice(0, 50).map(({ id, name }) => `${id} ${name}`).join('\n')}`] : [],
            ].join('\n\n') }
          }
          case 'variables':
            return { text: list(await session.variables(args.reference === undefined ? { frame: args.frame ?? 0 } : { reference: args.reference }, signal)) }
          case 'evaluate': {
            if (!args.expression?.trim()) throw new ToolArgsError(['evaluate needs an expression'])
            const result = describe(await session.evaluate(args.expression, args.frame ?? 0, signal))
            const output = session.takeOutput().trimEnd()
            return { text: output ? `${result}\n\nOutput:\n${output}` : result }
          }
          default:
            await session.resume(STEPS[args.action], signal)
            await session.settle(wait, signal)
            return { text: await report(agent, session, signal) }
        }
      } finally {
        if (active) active.inFlight = Math.max(0, active.inFlight - 1)
        touch(agent)
      }
    },
    presentCall: ({ action, program, module, expression }) => ({
      card: 'generic', kind: 'execute', title: ['debug', action, program ?? module ?? expression].filter(Boolean).join(' '),
      ...program === undefined ? {} : { locations: [{ path: program }] },
    }),
  }))
}

const stable = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(stable)
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const key of Object.keys(value).sort()) out[key] = stable((value as Record<string, unknown>)[key])
    return out
  }
  return value
}

const boundary = (policy: SandboxExecutionPolicy): string => JSON.stringify(stable(policy))

const locate = (breakpoints: Breakpoint[] = [], workdir: string): Breakpoint[] =>
  breakpoints.map(({ file, ...rest }) => ({ ...rest, file: resolve(workdir, file) }))

/** The first command that is installed, with its absolute path. */
async function find(ctx: Context, commands: Command[], PATH: string): Promise<Command | undefined> {
  for (const candidate of commands) {
    try {
      const path = await ctx.subprocess.resolveExecutable(candidate.command, { PATH })
      if (candidate.check) {
        if (!await runs(ctx, [path, ...candidate.check], PATH)) continue
      }
      return { ...candidate, command: path }
    } catch { /* not installed */ }
  }
  return undefined
}

/** Whether a command succeeds. It starts in the root directory, where a project cannot put modules for Python to load. */
async function runs(ctx: Context, argv: string[], PATH: string): Promise<boolean> {
  if (argv[0]?.startsWith('/usr/bin/') && process.platform === 'darwin' && developerDir() === undefined) return false
  const { exitCode } = await ctx.subprocess.spawn({
    argv, cwd: resolve('/'), env: { PATH }, graceMs: 500, signal: AbortSignal.timeout(10_000),
    stdio: { stdin: 'ignore', stdout: { maxBytes: 1024 }, stderr: { maxBytes: 1024 } },
  }).done
  return exitCode === 0
}

/** The Python for a program: that of its virtual environment, or else the user's. */
async function python(ctx: Context, cwd: string, workdir: string, PATH: string): Promise<string | undefined> {
  const candidates = [cwd, workdir].flatMap(directory => ['.venv', 'venv'].map(name => join(directory, name, 'bin', 'python')))
  for (const path of candidates) {
    if ((await stat(path).catch(() => undefined))?.isFile()) return path
  }
  return (await find(ctx, [{ command: 'python3' }, { command: 'python' }], PATH))?.command
}
