/**
 * Tells Herdr (https://herdr.dev) whether bundsh is idle, working or waiting for the user.
 * Derived from https://github.com/TheRealHaoLiu/dsh-herdr (MIT). Changed: see README.md.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent, AgentPauseId } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-cmdline'
import { Pane } from './pane.ts'

export const name = 'bundsh-herdr'

export const inject = ['agents']

export function apply(ctx: Context): void {
  // Herdr sets these in every pane it opens. Anywhere else this plugin does nothing.
  const { HERDR_ENV, HERDR_PANE_ID, HERDR_SOCKET_PATH } = process.env
  if (HERDR_ENV !== '1' || !HERDR_PANE_ID || !HERDR_SOCKET_PATH) return

  const pane = new Pane(HERDR_SOCKET_PATH, HERDR_PANE_ID, resumeCommand(ctx.get('cmdlineArgs')?.get() ?? []))
  /** Approvals and questions that wait for the user. */
  const waits = new Map<AgentPauseId, Agent>()
  // One pane stands for every session of the Web UI, child agents included, so the state is that of all agents together.
  const update = (): void => {
    pane.report(waits.size > 0 ? 'blocked' : ctx.agents.list().some(agent => agent.status === 'running') ? 'working' : 'idle')
  }

  ctx.on('agent/status', update)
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
  ctx.effect(() => () => pane.release(), 'bundsh-herdr.release')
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
