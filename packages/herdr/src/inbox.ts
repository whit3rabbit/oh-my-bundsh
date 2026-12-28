/** Messages typed or pasted into the terminal, by the user or by another agent, go to one session of the Web UI. */
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import { Keyboard, START, STOP, printable } from './keyboard.ts'

/** The parts of two engine services used here. Their packages would add some 60 dependencies for the sake of these types. */
declare module '@deepseek-ai/cordis' {
  interface Context {
    sessionController: {
      create(request: { cwd: string }): Promise<{ sessionId: string }>
      prompt(request: { sessionId: string; requestId: string; mode: 'queue'; content: { type: 'text'; text: string }[] }, signal: AbortSignal): Promise<unknown>
    }
    workspaceRegistry: { archivedSessionIds: readonly string[] }
  }
}

/** Whether this terminal is ours to read. The system would suspend bundsh for changing its settings after `bundsh &`. */
export function ownsTerminal(): boolean {
  if (!process.stdin.isTTY || !process.stdout.isTTY) return false
  if (process.platform === 'win32') return true
  try {
    if (process.platform === 'linux') {
      // After the command's name, which may contain anything: state, parent, process group, session, terminal, its foreground group.
      const fields = readFileSync('/proc/self/stat', 'utf8').split(') ').at(-1)?.split(' ')
      return Boolean(fields && fields.length > 5 && fields[2] && fields[2] === fields[5])
    }
    return Bun.spawnSync(['/bin/ps', '-o', 'stat=', '-p', String(process.pid)]).stdout.includes('+')
  } catch {
    return false
  }
}

/** Needs `sessionController` and `workspaceRegistry`. */
export function openInbox(ctx: Context): void {
  const { stdin, stdout } = process
  const lifecycle = new AbortController()
  /** Created with the first message, and again when the user archived or deleted it. */
  let session: string | undefined
  const say = (text: string): void => {
    if (lifecycle.signal.aborted) return
    try { stdout.write(`${printable(text)}\n`) } catch { /* closed tty */ }
  }

  async function deliver(text: string): Promise<void> {
    if (lifecycle.signal.aborted) return
    if (session && ctx.workspaceRegistry.archivedSessionIds.includes(session)) session = undefined
    const hadSession = session !== undefined
    try {
      session ??= (await ctx.sessionController.create({ cwd: process.cwd() })).sessionId
      if (lifecycle.signal.aborted) return
      // `queue`: a message that arrives during a turn starts the next one.
      await ctx.sessionController.prompt({
        sessionId: session, requestId: randomUUID(), mode: 'queue', content: [{ type: 'text', text }],
      }, lifecycle.signal)
    } catch (error) {
      if (lifecycle.signal.aborted) return
      const message = error instanceof Error ? error.message : String(error)
      if (!hadSession || /not found|archived|deleted|unknown session/iu.test(message)) session = undefined
      say(`Not delivered: ${message}`)
    }
  }

  // Messages can arrive while the engine still starts.
  let delivering = new Promise<void>((resolve) => {
    const ready = ctx.get('appReady')
    if (ready) ctx.effect(() => ready.onReady(resolve), 'bundsh-herdr.ready')
    else resolve()
  })
  void delivering.then(() => { say('Type a message here to work in a new session. Other agents in Herdr can do the same.') })

  const keyboard = new Keyboard({
    submit: (message) => { delivering = delivering.then(() => deliver(message)) },
    echo: (text) => { try { stdout.write(text) } catch { /* closed tty */ } },
    interrupt: () => { process.kill(process.pid, 'SIGINT') },
  })

  ctx.on('session/event', ({ id }, event) => {
    if (id !== session) return
    if (event.type === 'assistant/message') {
      const text = event.data.message.content.flatMap(block => block.type === 'text' ? [block.text] : []).join('\n').trim()
      if (text) say(text)
    } else if (event.type === 'turn/end' && event.data.reason.kind === 'error') {
      say(`The turn failed: ${event.data.reason.error.message}`)
    }
  })
  ctx.on('agent/paused', ({ agent }) => {
    if (agent.id === session) say('Waiting for an answer in the Web UI.')
  })

  ctx.effect(() => {
    const read = (chunk: string): void => { keyboard.feed(chunk) }
    try {
      stdin.setEncoding('utf8').setRawMode(true).on('data', read)
    } catch {
      return () => { lifecycle.abort() }
    }
    try { stdout.write(START) } catch { /* closed tty */ }
    return () => {
      lifecycle.abort()
      stdin.off('data', read)
      try { stdin.setRawMode(false) } catch { /* tty already closed */ }
      stdin.pause()
      try { stdout.write(STOP) } catch { /* closed tty */ }
    }
  }, 'bundsh-herdr.inbox')
}
