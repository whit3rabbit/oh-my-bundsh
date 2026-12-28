/**
 * /auto: the user's own GPU judges every tool call. A risky and destructive one asks the user first. It never approves
 * anything. The model runs in the open Web UI, because Bun has no WebGPU. Nothing is downloaded before /auto setup.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-user-approval'
import z from '@deepseek-ai/schemastery'
import { Broker, ROUTE, type WebServer } from './broker.ts'
import { argumentText, buildInput } from './input.ts'
import { megabytes, Model, SOURCE } from './model.ts'
import { ASK_AT, judge } from './policy.ts'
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
  askAt: z.number().min(0).max(1).default(ASK_AT),
})

const USAGE = 'Usage: /auto [status | setup | on | off]'
/** The engine's program runner. Each call that the program makes is judged instead. */
const RUN_CODE = 'run_code'

export function apply(ctx: Context, { source, askAt }: Config): void {
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const home = join(dshHome, 'auto')
  const state = new State(home)
  const model = new Model(home, source)
  const broker = new Broker(name => model.read(name))
  /** Calls that were judged and have no result yet, for the log. */
  const judged = new WeakMap<symbol, Entry>()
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
    const started = performance.now()
    const decision = await next()
    if (decision.kind === 'deny' || decision.kind === 'cancel') return decision
    const score = await broker.score(buildInput(agent.session.snapshotEvents(), { id: exec.callId, tool: exec.name, args: exec.arguments }), exec.signal)
    if (exec.signal.aborted) return { kind: 'cancel' }
    const reason = judge(argumentText(exec.name, exec.arguments), score, askAt)
    const entry: Entry = { tool: exec.name, ...score && { p: score.p, complete: score.complete }, ms: Math.round(performance.now() - started), result: 'run' }
    judged.set(exec.token, entry)
    if (!reason || decision.kind === 'ask') return decision
    // The engine would report that the user refused, although nobody was asked.
    if (ctx.approval.overrideOf(agent.session) === 'never' || (ctx.approval.overrideOf(agent.session) === undefined && (ctx.approval as unknown as { config?: { policy?: string } }).config?.policy === 'never')) {
      entry.result = 'refuse'
      return { kind: 'deny', reason: `${reason}. This session cannot ask the user, so it was not run. Do not work around this. Explain what you wanted to run and why.` }
    }
    entry.result = 'ask'
    return { kind: 'ask', reason }
  }, { prepend: true })

  ctx.on('tools/result', (exec) => {
    const entry = judged.get(exec.token)
    if (!entry) return
    judged.delete(exec.token)
    try { state.log(entry) } catch (error) { ctx.logger.warn(`auto: could not write the log: ${String(error)}`) }
  })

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
    description: 'Let a local model judge tool calls: ask about destructive ones',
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
        setup ??= model.download(closing.signal).finally(() => { setup = undefined })
        if (signal.aborted) return { kind: 'error', text: 'Auto mode: setup cancelled.' }
        await new Promise<void>((resolve, reject) => {
          const onAbort = (): void => { reject(signal.reason ?? new Error('setup cancelled')) }
          signal.addEventListener('abort', onAbort, { once: true })
          setup!.then(() => {
            signal.removeEventListener('abort', onAbort)
            resolve()
          }, (err: unknown) => {
            signal.removeEventListener('abort', onAbort)
            reject(err)
          })
        })
        if (closing.signal.aborted) return { kind: 'error', text: 'Auto mode is shutting down.' }
        set(true)
        return { kind: 'success', text: `The model is installed. ${status()}` }
      } catch (error) {
        return { kind: 'error', text: `Auto mode: ${error instanceof Error ? error.message : String(error)}` }
      }
    },
  }), 'bundsh-auto: command')
}
