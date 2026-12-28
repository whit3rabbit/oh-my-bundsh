/**
 * Tells Herdr (https://herdr.dev) whether bundsh is idle, working or waiting for the user, and takes messages in its terminal.
 * Derived from https://github.com/TheRealHaoLiu/dsh-herdr (MIT). Changed: see README.md.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentPauseId } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-cmdline'
import type {} from '@deepseek-ai/dsh-subagent'
import { desktopTerminal, herdrPane } from './displays.ts'
import { openInbox, ownsTerminal } from './inbox.ts'
import { Reporter } from './reporter.ts'

export const name = 'bundsh-herdr'

export const inject = ['agents']

export function apply(ctx: Context): void {
  // Herdr sets these in every terminal it opens. Anywhere else this plugin does nothing.
  const { HERDR_ENV, HERDR_PANE_ID, HERDR_SOCKET_PATH, HC_TERMINAL_ID } = process.env
  const reporters: Reporter[] = []
  if (HERDR_ENV === '1' && HERDR_PANE_ID && HERDR_SOCKET_PATH) {
    reporters.push(new Reporter(herdrPane(HERDR_SOCKET_PATH, HERDR_PANE_ID, resumeCommand(ctx.get('cmdlineArgs')?.get() ?? []))))
  }
  // A container that was given only HERDR_ENV has the terminal but not the socket, which would let it type into every pane.
  // Herdr's terminal program ignores the sequence, but messages work.
  const withoutSocket = HERDR_ENV === '1' && !HERDR_SOCKET_PATH
  if ((HC_TERMINAL_ID || withoutSocket) && process.stdout.isTTY) reporters.push(new Reporter(desktopTerminal()))
  if (reporters.length === 0) return

  // Before the first state, which tells other agents that they can send messages.
  if (ownsTerminal()) ctx.inject(['sessionController', 'workspaceRegistry'], openInbox)

  /** Approvals and questions that wait for the user. */
  const waits = new Map<AgentPauseId, Agent>()
  /** Child agents from their start until the engine has closed them, by run. */
  const children = new Map<string, Agent | 'external'>()
  // The engine saves and closes a child after its last turn, and only then hands its result over. That can take longer
  // than a reporter waits. A child with messages left is not being closed: it stays idle until something wakes it.
  const handingOver = (child: Agent | 'external'): boolean => child === 'external' || (child.inbox.nextTurn.length === 0 && child.inbox.nextStep.length === 0)
  const working = (): boolean => ctx.agents.list().some(agent => agent.status === 'running') || [...children.values()].some(handingOver)
  // One terminal stands for every session of the Web UI, child agents included, so the state is that of all agents together.
  const update = (): void => {
    const state = waits.size > 0 ? 'blocked' : working() ? 'working' : 'idle'
    for (const reporter of reporters) reporter.report(state)
  }

  ctx.on('agent/status', update)
  // Such a message can also arrive after the child's last status.
  ctx.on('agent/inbox/inserted', update)
  ctx.on('session/event', (_session, event) => {
    if (event.type === 'agent/inbox/spliced') update()
  })
  ctx.on('subagent/start', ({ id, runId }) => {
    const child = ctx.agents.get(id)
    children.set(runId, child ?? 'external')
    update()
  }, { global: true })
  ctx.on('subagent/end', ({ runId }) => {
    children.delete(runId)
    update()
  }, { global: true })
  ctx.on('agent/paused', ({ agent, id }) => {
    waits.set(id, agent)
    update()
  })
  ctx.on('agent/resumed', ({ id }) => {
    waits.delete(id)
    update()
  })
  ctx.on('agent/disposed', ({ agent }) => {
    for (const [id, waiting] of waits) if (waiting === agent) waits.delete(id)
    update()
  })
  ctx.effect(() => async () => { await Promise.all(reporters.map(reporter => reporter.release())) }, 'bundsh-herdr.release')
  update()
}

/** What Herdr types into this pane after its server restarted. Undefined when that would not bring back this bundsh. */
function resumeCommand(args: readonly string[]): string[] | undefined {
  // The new shell does not get variables that were set for this run only, and would open other sessions or another engine.
  if (process.env.BUNDSH_HOME || process.env.BUNDSH_DSH_BIN || !Bun.which('bundsh')) return undefined
  const command = ['bundsh', ...args]
  // Herdr's limits. It drops the state along with a command that breaks them.
  const accepted = command.length <= 64 && Buffer.byteLength(command.join('')) <= 8192 && !command.some(arg => /['\p{Cc}]/u.test(arg))
  return accepted ? command : undefined
}
