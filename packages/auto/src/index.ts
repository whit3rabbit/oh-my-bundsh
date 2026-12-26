/**
 * /auto: the user's own GPU judges every tool call. A risky and destructive one asks the user first, and a harmless request to leave
 * the sandbox is approved. The model runs in the open Web UI, because Bun has no WebGPU. Nothing is downloaded before
 * /auto setup.
 */
import { realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-user-approval'
import z from '@deepseek-ai/schemastery'
import { Broker, ROUTE, type WebServer } from './broker.ts'
import { argumentText, buildInput } from './input.ts'
import { megabytes, Model, SOURCE } from './model.ts'
import { ASK_AT, GRANT_BELOW, judge, namesState } from './policy.ts'
import { State, type Entry } from './state.ts'

export const name = 'bundsh-auto'

export const inject = ['approval', 'commands', 'webServer']

export interface Config {
  /** Where /auto setup downloads from. The files must still have the hashes in model.ts. */
  source: string
  /** The score from which a call that looks destructive is asked about, up to 1. A higher one misses more. */
  askAt: number
}

export const Config: z<Partial<Config>, Config> = z.object({
  source: z.string().default(SOURCE),
  // Below the limit for approvals, one score would mean both.
  askAt: z.number().min(GRANT_BELOW).max(1).default(ASK_AT),
})

const USAGE = 'Usage: /auto [status | setup | on | off]'
/** How the engine's sandbox starts its question. Other questions, such as a plugin's, always stay with the user. */
const LEAVE_SANDBOX = 'escalate sandbox to '
/** The engine's program runner. Each call that the program makes is judged instead. */
const RUN_CODE = 'run_code'

/** A call that was judged and has no result yet. It may only be approved while it runs. */
interface Judged { token: unknown; grant: boolean; running: boolean; entry: Entry }
/** One agent's calls by id. An id that two open calls shared says nothing about either, so it never gets an approval again. */
interface Calls { open: Map<string, Judged>; shared: Set<string> }

export function apply(ctx: Context, { source, askAt }: Config): void {
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const home = join(dshHome, 'auto')
  const state = new State(home)
  const model = new Model(home, source)
  const broker = new Broker(name => model.read(name))
  const statePaths = [dshHome, realHome(dshHome)]
  const judged = new WeakMap<Agent, Calls>()
  // The file is only read here, so an agent that changes it does not switch off the running check.
  let on = state.read() && model.installed()
  let setup: Promise<void> | undefined
  const closing = new AbortController()

  ctx.effect(() => () => {
    closing.abort()
    broker.close()
  }, 'bundsh-auto: pages')
  ctx.effect(() => (ctx as unknown as { webServer: WebServer }).webServer.register({
    kind: 'prefix', auth: 'required', path: ROUTE,
    handler: (req, res, peer) => broker.handle(req, res, peer).catch((error: unknown) => {
      ctx.logger.warn(`auto: ${String(error)}`)
      if (!res.headersSent) res.writeHead(500)
      res.end()
    }),
  }), 'bundsh-auto: routes')
  broker.run(on)

  // First in line, because a plugin before it could allow a call without passing it on.
  ctx.on('tools/pre-execute', async (exec, next) => {
    const { agent } = exec
    if (!on || !agent || (exec.parent === undefined && exec.name === RUN_CODE)) return next()
    const calls = judged.get(agent) ?? { open: new Map<string, Judged>(), shared: new Set<string>() }
    judged.set(agent, calls)
    if (calls.open.has(exec.callId)) calls.shared.add(exec.callId)

    const started = performance.now()
    const decision = await next()
    if (decision.kind === 'deny' || decision.kind === 'cancel') return decision
    const score = await broker.score(buildInput(agent.session.snapshotEvents(), { id: exec.callId, tool: exec.name, args: exec.arguments }), exec.signal)
    const verdict = judge(argumentText(exec.name, exec.arguments), score, namesState(JSON.stringify(exec.arguments) ?? '', statePaths), askAt)
    const entry: Entry = { tool: exec.name, ...score && { p: score.p, complete: score.complete }, ms: Math.round(performance.now() - started), result: 'run' }
    calls.open.set(exec.callId, {
      token: exec.token, running: false, entry,
      // The model knows nothing about other computers, and another plugin's question means that a person should look.
      grant: verdict.grant && exec.host === undefined && decision.kind === 'allow',
    })
    if (!verdict.ask || decision.kind === 'ask') return decision
    // The engine would report that the user refused, although nobody was asked.
    if (ctx.approval.overrideOf(agent.session) === 'never') {
      entry.result = 'refuse'
      return { kind: 'deny', reason: `${verdict.ask}. This session cannot ask the user, so it was not run. Do not work around this. Explain what you wanted to run and why.` }
    }
    entry.result = 'ask'
    return { kind: 'ask', reason: verdict.ask }
  }, { prepend: true })

  const find = (agent: Agent | undefined, id: string): Judged | undefined => agent && judged.get(agent)?.open.get(id)

  ctx.on('tools/execute', (exec, next) => {
    const call = find(exec.agent, exec.callId)
    if (call?.token === exec.token) call.running = true
    return next()
  })

  ctx.on('tools/result', (exec) => {
    const call = find(exec.agent, exec.callId)
    if (!exec.agent || call?.token !== exec.token) return
    judged.get(exec.agent)?.open.delete(exec.callId)
    try { state.log(call.entry) } catch (error) { ctx.logger.warn(`auto: could not write the log: ${String(error)}`) }
  })

  ctx.on('approval/request', (request, next) => {
    const id = request.callId
    const call = id === undefined ? undefined : find(request.agent, id)
    if (!on || !call?.running || !call.grant || !request.reason?.startsWith(LEAVE_SANDBOX)) return next()
    if (id !== undefined && judged.get(request.agent)?.shared.has(id)) return next()
    call.grant = false
    call.entry.result = 'approve'
    return Promise.resolve('allowed-once' as const)
  }, { prepend: true })

  function set(value: boolean): void {
    state.write(value)
    on = value
    broker.run(value)
  }

  function status(): string {
    if (!model.installed()) return `Auto mode is not set up. /auto setup downloads the model (${megabytes} MB) from huggingface.co.`
    if (!on) return 'Auto mode is off.'
    const page = broker.status()
    const problem = !page ? 'no browser page is connected. Keep the Web UI open in a browser with WebGPU'
      : page.state === 'loading' ? 'the page is still loading the model'
      : page.state === 'failed' ? `the page cannot run the model: ${page.error}`
      : undefined
    if (problem) return `Auto mode is on but NOT protecting you: ${problem}. Until then only commands that look destructive are asked about.`
    return `Auto mode is on. The model reads up to ${page?.limit} tokens, and the longest input takes ${Math.round(page?.ms ?? 0)} ms.`
  }

  ctx.effect(() => ctx.commands.register({
    name: 'auto',
    description: 'Let a local model judge tool calls: ask about destructive ones, approve harmless ones',
    input: { hint: 'status | setup | on | off' },
    handler: async ({ rawInput, signal }): Promise<CommandResult> => {
      const action = rawInput.trim() || 'status'
      try {
        if (action === 'status') return { kind: 'success', text: status() }
        if (action === 'off') {
          set(false)
          return { kind: 'success', text: 'Auto mode is off.' }
        }
        if (action === 'on') {
          if (!model.installed()) return { kind: 'error', text: status() }
          set(true)
          return { kind: 'success', text: status() }
        }
        if (action !== 'setup') return { kind: 'error', text: USAGE }
        setup ??= model.download(AbortSignal.any([signal, closing.signal])).finally(() => { setup = undefined })
        await setup
        set(true)
        return { kind: 'success', text: `The model is installed. ${status()}` }
      } catch (error) {
        return { kind: 'error', text: `Auto mode: ${error instanceof Error ? error.message : String(error)}` }
      }
    },
  }), 'bundsh-auto: command')
}

/** The same directory under its real name, which a command can use as well. */
function realHome(path: string): string {
  try { return realpathSync(path) } catch { return path }
}
