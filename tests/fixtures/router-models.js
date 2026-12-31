/**
 * Test plugin: providers that answer or fail as told, and conversations with agents that use a route. Each model takes
 * its next step from `plans`, or says "Done". The requests that reached a model go to the file named by config.output.
 */
import { writeFileSync } from 'node:fs'
import { LlmAdapter, LlmError, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'router-models'
export const inject = ['llm', 'agents', 'agentPresets', 'subagents']

const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n')

class Models extends LlmAdapter {
  requests = []
  calls = 0

  constructor(models, plans) {
    super()
    this.models = models
    this.plans = plans
  }

  resolveModel(provider, model) {
    const info = this.models[provider][model]
    if (!info) throw new LlmError('No such model', 'UNKNOWN_MODEL')
    return Promise.resolve({ provider, id: model, name: `${provider} ${model}`, inputModalities: ['text'], context: { contextWindow: 1_000_000 }, ...info })
  }

  async* stream({ provider, model, messages, purpose, reasoningEffort, maxTokens }) {
    const to = `${provider}/${model}`
    this.requests.push({
      to, purpose, effort: reasoningEffort, maxTokens,
      heard: textOf(messages.findLast(message => message.role === 'user' && ['user', 'agent-message'].includes(message.source?.kind)) ?? { content: [] }),
      authors: messages.filter(message => message.role === 'assistant').map(({ source }) => ({ by: `${source.provider}/${source.model}`, state: source.replayState })),
    })
    const step = purpose === undefined ? this.plans[to]?.shift() ?? {} : {}
    if (step.fail && !step.late) {
      throw new LlmError(step.message ?? `${to} failed`, step.fail, {
        ...(step.status ? { status: step.status } : {}), ...(step.wait ? { providerRetryAfterMs: step.wait } : {}),
      })
    }
    const block = step.call
      ? { type: 'tool-call', id: `call-${++this.calls}`, name: step.call[0], arguments: JSON.stringify(step.call[1]) }
      : { type: 'text', text: step.say ?? 'Done' }
    yield { type: 'block-start', index: 0, blockType: block.type }
    if (step.fail) {
      yield { type: 'text-delta', index: 0, text: 'Half an ans' }
      throw new LlmError(`${to} failed`, step.fail)
    }
    yield { type: 'block-end', index: 0, block }
    yield { type: 'usage', usage: { inputTokens: 100, outputTokens: 10, ...(step.cached ? { cacheReadTokens: step.cached } : {}) } }
    yield { type: 'finish', reason: { kind: step.call ? 'tool-calls' : 'stop' }, replayState: { response: { secret: to }, blocks: [{ of: to }] } }
  }
}

export function apply(ctx, { models, plans, conversations, output }) {
  const adapter = new Models(models, structuredClone(plans))
  ctx.llm.registerAdapter(Object.keys(models), adapter)
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((report) => {
    writeFileSync(output, JSON.stringify(report))
    process.stderr.write('router conversations finished\n')
  })

  async function run() {
    await ctx.get('loader')?.await()
    const report = { providers: ctx.llm.listProviders().map(({ id }) => id), conversations: {} }
    for (const [id, { route, cwd, messages, provider = 'bundsh-router', stays, until }] of Object.entries(conversations)) {
      const start = adapter.requests.length
      const failures = []
      const info = await ctx.llm.resolveModelInfo(provider, route).catch(error => ({ error: error.code }))
      const { agent, dispose } = await ctx.agents.create({
        sessionId: `router-${id}`, meta: { cwd }, agentOptions: { provider, model: route },
        setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
      })
      const stop = ctx.on('agent/request-finish', ({ agent: from, reason }, next) => {
        if (from === agent && reason.kind === 'error') failures.push({ code: reason.failure.code, message: reason.failure.message })
        return next()
      }, { prepend: true })
      for (const text of messages) {
        await agent.whenIdle()
        agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
        await agent.whenIdle()
      }
      // A child agent starts in the background, after its parent is done.
      for (let left = 200; until && left > 0 && !adapter.requests.some(({ heard }) => heard.includes(until)); left--) await new Promise(resolve => { setTimeout(resolve, 50) })
      stop()
      if (!stays) await dispose?.()
      report.conversations[id] = { info, failures, requests: adapter.requests.slice(start) }
    }
    return report
  }
}
