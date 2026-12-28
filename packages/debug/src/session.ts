/**
 * One program under one debugger: starting both, breakpoints, stepping, and what to report when the program stops.
 * Derived from https://github.com/hy-sde/dsh-tool-debug, a port of https://github.com/can1357/oh-my-pi (MIT).
 * Copyright (c) 2026 hy-sde. Copyright (c) 2025 Mario Zechner. Copyright (c) 2025-2026 Can Bölük.
 */
import { closeSync, constants, fstatSync, mkdtempSync, openSync, readSync, realpathSync, rmSync } from 'node:fs'
import { connect, createServer, type Server, type Socket } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import type { Readable, Writable } from 'node:stream'
import type { SubprocessHandle, SubprocessSpawnSpec } from '@deepseek-ai/dsh-subprocess'
import { OUTPUT_FILE, type Adapter, type Target } from './adapters.ts'
import { MARK, endLeftovers, findFamily } from './leftovers.ts'
import { Connection, DebugError, aborted, type Body } from './protocol.ts'

export interface Breakpoint { file: string; line: number; condition?: string }
export interface Frame { id: number; name: string; file?: string; line: number }
export interface Variable { name: string; type?: string; value: string; reference: number }

interface Peer { connection: Connection; canTerminate: boolean }
interface Stop { peer: Peer; thread: number; reason: string; text?: string }

export interface Launch {
  adapter: Adapter
  command: string
  args: string[]
  target: Omit<Target, 'temp'>
  env: Record<string, string>
  breakpoints: Breakpoint[]
  /** Wrap the command in the sandbox. It may write to `temp`. */
  confine(argv: string[], temp: string): Promise<string[]>
  spawn(spec: SubprocessSpawnSpec): SubprocessHandle
  signal: AbortSignal
}

const START_TIMEOUT_MS = 60_000
const OUTPUT_LIMIT = 16_000

export class Session {
  private readonly peers: Peer[] = []
  /** Threads that wait, the one to look at last. A debugger can have several connections, each with its own. */
  private stops: Stop[] = []
  private frames: Frame[] = []
  private breakpoints: Breakpoint[] = []
  private output = ''
  /** What the debugger itself says. It matters only when the program does not start. */
  private chatter = ''
  private outputDropped = false
  private outputRead = 0
  private exitCode: number | undefined
  private ended = false
  private changed = Promise.withResolvers<void>()
  private closing: Promise<void> | undefined
  private process: SubprocessHandle | undefined
  private server: Server | undefined
  private readonly temp = realpathSync.native(mkdtempSync(join(tmpdir(), 'bd-')))
  private readonly socket = join(this.temp, 's')

  constructor(private readonly adapter: Adapter) {}

  get state(): 'running' | 'stopped' | 'ended' {
    return this.ended ? 'ended' : this.stops.length > 0 ? 'stopped' : 'running'
  }

  /** Start the debugger and the program. Returns when the program runs, with every breakpoint set. */
  async launch({ command, args, target, env, breakpoints, confine, spawn, signal }: Launch): Promise<void> {
    const { adapter, temp, socket } = this
    this.breakpoints = breakpoints
    const full = { ...target, temp }
    const argv = await confine([command, ...args, ...adapter.argv(full, socket)], temp)
    if (this.ended) throw aborted()
    const dialled = adapter.transport === 'dials' ? await this.listen() : undefined
    if (this.ended) {
      this.server?.close()
      throw aborted()
    }
    const child = this.process = spawn({
      argv, cwd: adapter.inProject ? target.cwd : temp, env: { ...env, ...adapter.env?.(full), [MARK]: temp }, graceMs: 2000,
      stdio: { stdin: 'pipe', stdout: 'pipe', stderr: adapter.output === 'pipes' ? 'pipe' : { maxBytes: 64 * 1024 } },
    })
    if (!child.stdin || !child.stdout) throw new DebugError('The debugger has no input or output', 'DEBUG_FAILED')
    child.stdin.on('error', () => {})
    const exited = child.done.then(({ exitCode }) => {
      // Here the program is the process that we started.
      if (adapter.output === 'pipes') this.exitCode ??= exitCode ?? undefined
      this.finish()
    }, () => this.finish())
    let failed: Promise<never> | undefined
    try {
      const start = async (): Promise<void> => {
        const [input, output] = adapter.transport === 'stdio' ? [child.stdout as Readable, child.stdin as Writable]
          : await (dialled?.connection ?? this.dial()).then(stream => [stream, stream])
        await this.attach(input as Readable, output as Writable, 'launch', adapter.launch(full), signal)
      }
      if (adapter.transport !== 'stdio') {
        for (const stream of [child.stdout, child.stderr]) {
          stream?.on('data', (chunk: Buffer) => { if (adapter.output === 'pipes') this.print(chunk.toString().replace(adapter.noise ?? '', '')) }).on('error', () => {})
        }
      }
      failed = exited.then(() => { throw new DebugError('The debugger exited before the program started', 'DEBUG_FAILED') })
      const cancelled = Promise.withResolvers<never>()
      const abort = (): void => cancelled.reject(aborted())
      if (signal.aborted) abort()
      signal.addEventListener('abort', abort, { once: true })
      try {
        await Promise.race([start(), failed, cancelled.promise])
      } finally {
        signal.removeEventListener('abort', abort)
      }
      failed.catch(() => {})
    } catch (error) {
      failed?.catch(() => {})
      // What the program or the debugger printed usually is the reason, such as a compiler error.
      const said = [this.chatter, this.takeOutput(), child.collected.stderr?.readFrom(0).text ?? ''].map(text => text.trim()).filter(Boolean).join('\n')
      await this.close()
      if (error instanceof DebugError && said) throw new DebugError(`${error.message}\n${said.slice(-4000)}`, error.code as DebugError['code'] & 'DEBUG_FAILED', { cause: error })
      throw error
    }
  }

  /** Replace all breakpoints. Returns one line about each. */
  async setBreakpoints(breakpoints: Breakpoint[], signal: AbortSignal): Promise<string[]> {
    const files = new Set([...this.breakpoints, ...breakpoints].map(({ file }) => file))
    this.breakpoints = breakpoints
    const lines: string[] = []
    // The last connection is the one that runs the code. Answers of the others say little.
    for (const peer of [...this.live()]) {
      if (!peer.connection.open) continue
      lines.length = 0
      for (const file of files) lines.push(...await this.sendBreakpoints(peer, file, signal))
    }
    return lines
  }

  async resume(command: 'continue' | 'next' | 'stepIn' | 'stepOut', signal: AbortSignal): Promise<void> {
    const { peer, thread } = this.stopped()
    const before = this.stops
    // Before the request, because the next stop can arrive before its answer.
    this.stops = this.stops.filter(stop => stop.peer !== peer)
    this.frames = []
    try {
      await peer.connection.request(command, { threadId: thread }, { signal })
    } catch (error) {
      if (peer.connection.open && this.stops.length === 0) this.stops = before
      if (!this.ended) throw error
    }
  }

  async pause(signal: AbortSignal): Promise<void> {
    if (this.state !== 'running') return
    for (const peer of this.live()) {
      const { threads } = await peer.connection.request('threads', {}, { signal })
      const thread = threads?.[0]?.id
      if (thread !== undefined) return void await peer.connection.request('pause', { threadId: thread }, { signal })
    }
    throw new DebugError('The program has no thread to pause', 'DEBUG_FAILED')
  }

  /** Wait until the program stops or ends, or the time is over. */
  async settle(waitMs: number, signal: AbortSignal): Promise<void> {
    const deadline = Date.now() + waitMs
    while (this.state === 'running') {
      if (signal.aborted) throw aborted()
      const left = deadline - Date.now()
      if (left <= 0) return
      const timeout = Promise.withResolvers<void>()
      const onAbort = (): void => { timeout.resolve() }
      const timer = setTimeout(timeout.resolve, left)
      signal.addEventListener('abort', onAbort, { once: true })
      try {
        await Promise.race([this.changed.promise, timeout.promise])
      } finally {
        clearTimeout(timer)
        signal.removeEventListener('abort', onAbort)
      }
      if (signal.aborted) throw aborted()
    }
  }

  async stack(levels: number, signal: AbortSignal, thread?: number): Promise<Frame[]> {
    const stop = this.stopped()
    const { stackFrames = [] } = await stop.peer.connection.request('stackTrace', { threadId: thread ?? stop.thread, startFrame: 0, levels }, { signal })
    // Some adapters ignore `levels`.
    this.frames = (stackFrames as Body[]).slice(0, levels).map(({ id, name, source, line }) => ({
      id, name: String(name), line: Number(line), ...source?.path ?? source?.name ? { file: String(source.path ?? source.name) } : {},
    }))
    return this.frames
  }

  async threads(signal: AbortSignal): Promise<{ id: number; name: string }[]> {
    return ((await this.stopped().peer.connection.request('threads', {}, { signal })).threads ?? []) as { id: number; name: string }[]
  }

  /** The variables of a frame, or the parts of a value that an earlier call returned a reference for. */
  async variables(at: { frame: number } | { reference: number }, signal: AbortSignal): Promise<Variable[]> {
    const { connection } = this.stopped().peer
    let references: number[]
    if ('reference' in at) references = [at.reference]
    else {
      const { scopes = [] } = await connection.request('scopes', { frameId: (await this.frame(at.frame, signal)).id }, { signal })
      // Globals and registers are "expensive", or come after the scopes of the function.
      const local = (scopes as Body[]).filter(({ expensive, name, presentationHint }) =>
        !expensive && presentationHint !== 'globals' && presentationHint !== 'registers' && !/global|register/iu.test(String(name)))
      references = local.map(({ variablesReference }) => Number(variablesReference)).filter(reference => reference > 0)
    }
    const found = await Promise.all(references.map(variablesReference => connection.request('variables', { variablesReference }, { signal })))
    return found.flatMap(({ variables = [] }) => variables as Body[])
      // Debugpy adds these groups to every list.
      .filter(({ name }) => !/^(?:special|function|class) variables$/u.test(String(name)))
      .map(({ name, type, value, variablesReference }) => ({
        name: String(name), value: String(value), reference: Number(variablesReference) || 0, ...type ? { type: String(type) } : {},
      }))
  }

  async evaluate(expression: string, frame: number, signal: AbortSignal): Promise<Variable> {
    const { connection } = this.stopped().peer
    const { result, type, variablesReference } = await connection.request('evaluate',
      { expression, frameId: (await this.frame(frame, signal)).id, context: this.adapter.evaluate }, { signal })
    return { name: expression, value: String(result), reference: Number(variablesReference) || 0, ...type ? { type: String(type) } : {} }
  }

  /** Why the program stopped, or how it ended. */
  reason(): string {
    const stop = this.stops.at(-1)
    if (stop) return `Stopped (${stop.reason}${stop.text ? `: ${stop.text}` : ''}), thread ${stop.thread}`
    if (!this.ended) return 'Running'
    return this.exitCode === undefined ? 'The program has ended' : `The program has ended with exit code ${this.exitCode}`
  }

  /** What the program printed since the last call. */
  takeOutput(): string {
    if (this.adapter.output === 'file') this.readOutputFile()
    const text = `${this.outputDropped ? '[earlier output left out]\n' : ''}${this.output}`
    this.output = ''
    this.outputDropped = false
    return text
  }

  /** End the program and the debugger. */
  close(): Promise<void> {
    return this.closing ??= (async () => {
      const live = this.live()
      this.ended = true
      this.changed.resolve()
      const family = this.process ? await findFamily(this.temp) : []
      await Promise.allSettled(live.map(({ connection, canTerminate }) =>
        connection.request('disconnect', canTerminate ? { terminateDebuggee: true } : {}, { timeoutMs: 1500 })))
      for (const { connection } of this.peers) connection.close()
      this.server?.close()
      if (this.process) {
        this.process.terminate()
        await this.process.waitForExit().catch(() => false)
        await endLeftovers(this.temp, family)
      }
      if (this.adapter.output === 'file') this.readOutputFile()
      rmSync(this.temp, { recursive: true, force: true })
    })()
  }

  private live(): Peer[] {
    return this.peers.filter(({ connection }) => connection.open)
  }

  private stopped(): Stop {
    const stop = this.stops.at(-1)
    if (!stop) throw new DebugError(`${this.reason()}. This needs a program that is stopped; use pause first`, 'DEBUG_FAILED')
    return stop
  }

  private async frame(index: number, signal: AbortSignal): Promise<Frame> {
    const frames = this.frames.length > index ? this.frames : await this.stack(index + 1, signal)
    const frame = frames[index]
    if (!frame) throw new DebugError(`There is no frame ${index}`, 'DEBUG_FAILED')
    return frame
  }

  /** Go through the start of a session on a new connection, as the protocol prescribes. */
  private async attach(input: Readable, output: Writable, how: 'launch' | 'attach', args: Record<string, unknown>, signal?: AbortSignal): Promise<void> {
    if (this.ended) {
      input.destroy()
      output.destroy()
      return
    }
    const initialized = Promise.withResolvers<void>()
    initialized.promise.catch(() => {})
    const peer: Peer = {
      canTerminate: false,
      connection: new Connection(input, output, {
        event: (name, body) => {
          if (name === 'initialized') initialized.resolve()
          else this.event(peer, name, body)
        },
        request: (command, { request, configuration }) => {
          // js-debug starts a session of its own for each process. A `runInTerminal` would start a program outside the sandbox.
          if (command !== 'startDebugging' || this.adapter.transport !== 'listens') return false
          void this.dial().then(stream => this.attach(stream, stream, request === 'attach' ? 'attach' : 'launch', configuration as Record<string, unknown>))
            .catch((error: unknown) => { this.print(`[a process could not be debugged: ${String(error)}]\n`) })
          return true
        },
        closed: () => {
          initialized.reject(new DebugError('The debugger exited before the program started', 'DEBUG_FAILED'))
          this.gone(peer)
        },
      }),
    }
    this.peers.push(peer)
    const options = { ...signal === undefined ? {} : { signal }, timeoutMs: START_TIMEOUT_MS }
    const { connection } = peer
    const capabilities = await connection.request('initialize', {
      clientID: 'bundsh', adapterID: 'bundsh', pathFormat: 'path', linesStartAt1: true, columnsStartAt1: true,
      supportsVariableType: true, supportsStartDebuggingRequest: true,
    }, options)
    peer.canTerminate = capabilities.supportTerminateDebuggee === true
    // Most adapters answer this one last, but report a program that they cannot start at once.
    const started = connection.request(how, args, options)
    await Promise.race([initialized.promise, started.then(() => initialized.promise)])
    for (const file of new Set(this.breakpoints.map(breakpoint => breakpoint.file))) await this.sendBreakpoints(peer, file, signal)
    // Without this, the program is gone before anyone can look at why it crashed.
    const crash = ((capabilities.exceptionBreakpointFilters ?? []) as Body[]).filter(({ filter }) => filter === 'uncaught').map(({ filter }) => String(filter))
    await connection.request('setExceptionBreakpoints', { filters: crash }, options)
    if (capabilities.supportsConfigurationDoneRequest) await connection.request('configurationDone', {}, options)
    await started
  }

  private async sendBreakpoints({ connection }: Peer, file: string, signal?: AbortSignal): Promise<string[]> {
    const wanted = this.breakpoints.filter(breakpoint => breakpoint.file === file)
    const { breakpoints = [] } = await connection.request('setBreakpoints', {
      source: { path: file, name: basename(file) },
      breakpoints: wanted.map(({ line, condition }) => ({ line, ...condition === undefined ? {} : { condition } })),
    }, signal === undefined ? {} : { signal })
    return wanted.map(({ line }, index) => {
      const { verified, line: actual, message } = (breakpoints as Body[])[index] ?? {}
      if (!verified) return `${file}:${line} is not active yet${message ? `: ${message}` : ''}`
      return `${file}:${line} is set${actual !== undefined && actual !== line ? `, on line ${actual}` : ''}`
    })
  }

  private event(peer: Peer, name: string, body: Body): void {
    if (name === 'output') {
      const text = String(body.output ?? '')
      if (body.category === 'stdout' || body.category === 'stderr') this.print(text)
      else if (body.category !== 'telemetry') this.chatter = (this.chatter + text).slice(-OUTPUT_LIMIT)
    } else if (name === 'stopped') {
      const text = String(body.text ?? body.description ?? '').replace(/\s+/gu, ' ').trim()
      this.stops = [...this.stops.filter(stop => stop.peer !== peer), {
        peer, thread: Number(body.threadId ?? 0), reason: String(body.reason), ...text && text !== body.reason ? { text: text.slice(0, 2000) } : {},
      }]
      this.frames = []
      this.change()
    } else if (name === 'continued') this.stops = this.stops.filter(stop => stop.peer !== peer)
    else if (name === 'exited') this.exitCode = Number(body.exitCode)
    else if (name === 'terminated') this.gone(peer)
  }

  /** A process under the debugger has ended. The session has, once none is left. */
  private gone(peer: Peer): void {
    const index = this.peers.indexOf(peer)
    if (index < 0) return
    this.stops = this.stops.filter(stop => stop.peer !== peer)
    // The first connection only starts the others, if there are any.
    if (index === 0 || this.peers.slice(1).every(other => other === peer || !other.connection.open)) this.finish()
    if (index > 0) {
      this.peers.splice(index, 1)
      peer.connection.close()
    }
  }

  private finish(): void {
    this.stops = []
    this.ended = true
    this.change()
  }

  private change(): void {
    this.changed.resolve()
    this.changed = Promise.withResolvers()
  }

  private print(text: string): void {
    this.output += text
    if (this.output.length <= OUTPUT_LIMIT) return
    this.output = this.output.slice(-OUTPUT_LIMIT)
    this.outputDropped = true
  }

  private readOutputFile(): void {
    let file: number
    try {
      // The program can replace its output file by a pipe. Opening or reading that would otherwise block the engine.
      file = openSync(join(this.temp, OUTPUT_FILE), constants.O_RDONLY | constants.O_NONBLOCK | constants.O_NOFOLLOW)
    } catch {
      return
    }
    try {
      const stats = fstatSync(file)
      if (!stats.isFile()) return
      const from = Math.max(this.outputRead, stats.size - OUTPUT_LIMIT)
      if (from > this.outputRead) this.outputDropped = true
      const buffer = Buffer.alloc(Math.max(0, stats.size - from))
      const read = readSync(file, buffer, 0, buffer.length, from)
      this.outputRead = from + read
      this.print(buffer.toString('utf8', 0, read))
    } finally {
      closeSync(file)
    }
  }

  /** Open the socket that an adapter dials. */
  private async listen(): Promise<{ connection: Promise<Socket> }> {
    const accepted = Promise.withResolvers<Socket>()
    const server = this.server = createServer((stream) => {
      server.close()
      accepted.resolve(stream)
    })
    await new Promise<void>((resolve, reject) => { server.once('error', reject).listen(this.socket, resolve) })
    return { connection: accepted.promise }
  }

  /** Connect to the socket of an adapter, which may take a moment to open it. */
  private async dial(): Promise<Socket> {
    const deadline = Date.now() + 20_000
    for (;;) {
      try {
        return await new Promise<Socket>((resolve, reject) => {
          const stream = connect({ path: this.socket })
          stream.once('connect', () => resolve(stream)).once('error', reject)
        })
      } catch (error) {
        if (this.ended || Date.now() > deadline) throw new DebugError('The debugger did not open its connection', 'DEBUG_FAILED', { cause: error })
        await Bun.sleep(50)
      }
    }
  }
}
