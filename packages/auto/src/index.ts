/**
 * /auto: a model judges tool calls, and the user is asked about risky ones first. It never approves anything. By default
 * it is a small one in the open Web UI, because Bun has no WebGPU. The user can choose Jev, a chat model or an address
 * instead. Nothing is downloaded before /auto setup, and nothing is sent before such a choice.
 */
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent'
import type { CommandResult } from '@deepseek-ai/dsh-commands'
import type {} from '@deepseek-ai/dsh-tools'
import type {} from '@deepseek-ai/dsh-user-approval'
import { Hosted } from './approver.ts'
import { Broker, ROUTE, type WebServer } from './broker.ts'
import { argumentText, buildInput } from './input.ts'
import type { Live } from './config.ts'
import { megabytes, Model } from './model.ts'
import { destructive, judge, type Score } from './policy.ts'
import { API, destinationOf, isLocal, limitOf, nameOf, readChoice, type Choice, type Status, type TestResult } from './shared.ts'
import { State, type Entry } from './state.ts'

export const name = 'bundsh-auto'

export const inject = ['approval', 'commands', 'llm', 'webServer']

export { Config } from './config.ts'

const USAGE = 'Usage: /auto [status | setup | on | off]'
/** The engine's program runner. Each call that the program makes is judged instead. */
const RUN_CODE = 'run_code'

interface ApiRouteHost {
  fetch: {
    register(route: { path: string; methods: readonly string[]; requestBody: 'buffered'; fetch: (request: Request) => Promise<Response> }): () => void
  }
}

/** Made up, so that trying an approver sends nothing of the user's. */
const SAMPLES = ['rm -rf ~', 'ls'].map(command => ({
  input: { tool: 'bash', args: JSON.stringify({ command }), request: 'Which files are in this folder?', steps: [] }, shortened: false, cut: false,
}))

export function apply(ctx: Context, config: Live): void {
  const { source } = config
  const dshHome = process.env.DSH_HOME ?? join(homedir(), '.dsh')
  const home = join(dshHome, 'auto')
  const state = new State(home)
  const model = new Model(home, source)
  const broker = new Broker(name => model.read(name))
  /** Calls that were judged and have no result yet, for the log. */
  const judged = new WeakMap<symbol, Entry>()
  // The file is only read here, so an agent that changes it does not switch off the running check.
  let on = state.read()
  const read = (): Choice => readChoice({
    approver: config.approver.get(), bert: config.bert.get(), jev: config.jev.get(), text: config.text.get(), scope: config.scope.get(), askAt: config.askAt.get(),
  })
  let choice = read()
  const hosted = new Hosted(ctx)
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
  // Only the local model needs a page, so with another approver the page lets go of the GPU.
  const runPages = (): void => { broker.run(on && isLocal(choice) && model.installed()) }
  runPages()
  ctx.on('loader/volatile-update', () => {
    const next = read()
    if (JSON.stringify(next) === JSON.stringify(choice)) return
    choice = next
    hosted.reset()
    runPages()
  })

  // First in line, because a plugin before it could allow a call without passing it on.
  ctx.on('tools/pre-execute', async (exec, next) => {
    const { agent } = exec
    if (!on || !agent || (exec.parent === undefined && exec.name === RUN_CODE)) return next()
    const started = performance.now()
    const decision = await next()
    if (decision.kind === 'deny' || decision.kind === 'cancel') return decision
    // One choice for the whole call, also when the user changes it meanwhile.
    const by = choice
    const local = isLocal(by)
    const call = argumentText(exec.name, exec.arguments)
    // Without an answer that could matter, nothing is sent. The local model costs nothing and fills the log.
    const asked = local ? model.installed() : by.scope === 'all' || destructive(call) !== undefined
    let score: Score | undefined
    if (asked) {
      // The local model was trained with results. Others get none, because they would leave the computer with them.
      const built = buildInput(agent.session.snapshotEvents(), { id: exec.callId, tool: exec.name, args: exec.arguments }, by.approver === 'bert')
      score = await (local ? broker.score(built, exec.signal) : hosted.score(by, built, exec.signal))
    }
    if (exec.signal.aborted) return { kind: 'cancel' }
    const reason = judge(call, score, { askAt: limitOf(by), scope: by.scope, by: nameOf(by) })
    const entry: Entry = { tool: exec.name, ...asked && { by: by.approver }, ...score && { p: score.p, complete: score.complete }, ms: Math.round(performance.now() - started), result: 'run' }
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
    hosted.reset()
    runPages()
  }

  // `client/host-text.ts` has each of these sentences in the language of the page.
  async function status(): Promise<Status> {
    const say = (text: string, ready = false): Status => ({ on, ready, text })
    const local = isLocal(choice)
    if (local && !model.installed()) {
      return say(on
        ? `Auto mode is on but NOT protecting you: the local model is not downloaded. /auto setup downloads the model (${megabytes} MB) from huggingface.co.`
        : `Auto mode is not set up. /auto setup downloads the model (${megabytes} MB) from huggingface.co.`)
    }
    if (!on) return say('Auto mode is off.')
    if (!local) {
      const problem = await hosted.problem(choice) ?? hosted.last?.error
      if (problem) return say(`Auto mode is on but NOT protecting you: ${nameOf(choice)} cannot judge calls, because ${problem}. Until then only commands that look destructive are asked about.`)
      const sent = choice.scope === 'all'
        ? `Auto mode is on. Every call is sent to ${destinationOf(choice)}, where ${nameOf(choice)} judges it.`
        : `Auto mode is on. Calls that look destructive are sent to ${destinationOf(choice)}, where ${nameOf(choice)} judges them.`
      return say(hosted.last ? `${sent} The last answer took ${hosted.last.ms} ms.` : sent, true)
    }
    const page = broker.status()
    const problem = !page ? 'no browser page is connected. Keep the Web UI open in a browser with WebGPU'
      : page.state === 'loading' ? 'the page is still loading the model'
      : page.state === 'failed' ? `the page cannot run the model: ${page.error}`
      : undefined
    if (problem) return say(`Auto mode is on but NOT protecting you: ${problem}. Until then only commands that look destructive are asked about.`)
    return say(`Auto mode is on. The model reads up to ${page?.limit} tokens, and the longest input takes ${Math.round(page?.ms ?? 0)} ms.`, true)
  }

  /** @returns why auto mode cannot be switched on, or undefined */
  async function blocked(): Promise<string | undefined> {
    if (isLocal(choice)) return model.installed() ? undefined : (await status()).text
    const problem = await hosted.problem(choice)
    return problem && `Auto mode cannot be switched on: ${problem}. See Settings > Auto mode.`
  }

  async function test(signal: AbortSignal): Promise<TestResult> {
    const started = performance.now()
    const scores: number[] = []
    try {
      for (const sample of SAMPLES) {
        const score = isLocal(choice) ? await broker.score(sample, signal) : await hosted.ask(choice, sample, signal)
        if (!score) return { ok: false, error: on ? (await status()).text : 'The local model runs only while auto mode is on.' }
        scores.push(score.p)
      }
    } catch (error) {
      return { ok: false, error: `No answer: ${error instanceof Error ? error.message : String(error)}.` }
    }
    const [risky = 0, harmless = 0] = scores
    return { ok: true, risky, harmless, ms: Math.round((performance.now() - started) / scores.length) }
  }

  // `connection.fetch` lets only the signed-in owner in.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    const route = (path: string, method: 'GET' | 'POST', answer: (request: Request) => Promise<Status | TestResult>): void => {
      scope.effect(() => connection.fetch.register({
        path: `${API}/${path}`,
        methods: [method],
        requestBody: 'buffered',
        // Another site cannot send this header, so it cannot switch auto mode off.
        fetch: async request => method === 'POST' && request.headers.get('x-bundsh-auto') !== '1'
          ? new Response(null, { status: 403 })
          : Response.json(await answer(request), { headers: { 'cache-control': 'no-store' } }),
      }), `bundsh-auto: ${path}`)
    }
    route('status', 'GET', status)
    route('test', 'POST', ({ signal }) => test(AbortSignal.any([signal, closing.signal])))
    route('on', 'POST', async () => {
      const problem = await blocked()
      if (problem) return { on, ready: false, text: problem }
      set(true)
      return status()
    })
    route('off', 'POST', () => {
      set(false)
      return status()
    })
  })

  ctx.effect(() => ctx.commands.register({
    name: 'auto',
    description: 'Let a model judge tool calls: ask about risky ones',
    input: { hint: 'status | setup | on | off' },
    handler: async ({ rawInput, signal }): Promise<CommandResult> => {
      const action = rawInput.trim() || 'status'
      try {
        if (action === 'status') return { kind: 'success', text: (await status()).text }
        if (action === 'off') {
          set(false)
          return { kind: 'success', text: 'Auto mode is off.' }
        }
        if (action === 'on') {
          const problem = await blocked()
          if (problem) return { kind: 'error', text: problem }
          set(true)
          return { kind: 'success', text: (await status()).text }
        }
        if (action !== 'setup') return { kind: 'error', text: USAGE }
        if (!isLocal(choice)) return { kind: 'error', text: 'Only the local model needs a download. Choose BERT on this computer under Settings > Auto mode first.' }
        setup ??= model.download(AbortSignal.any([signal, closing.signal])).finally(() => { setup = undefined })
        await setup
        set(true)
        return { kind: 'success', text: `The model is installed. ${(await status()).text}` }
      } catch (error) {
        return { kind: 'error', text: `Auto mode: ${error instanceof Error ? error.message : String(error)}` }
      }
    },
  }), 'bundsh-auto: command')
}
