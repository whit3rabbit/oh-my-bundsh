/**
 * Test fixture plugin: records the exact provider/model/reasoningEffort seen on
 * each LLM request for subagent routing and planning mode transitions.
 */
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'model-switch-probe'
export const inject = ['llm', 'agents', 'agentPresets', 'subagents', 'commands']

function* call(name, input) {
  yield { type: 'block-start', index: 0, blockType: 'tool-call' }
  yield { type: 'block-end', index: 0, block: { type: 'tool-call', id: `call-${name}`, name, arguments: JSON.stringify(input) } }
  yield { type: 'finish', reason: { kind: 'tool-calls' } }
}

function* reply(text) {
  yield { type: 'block-start', index: 0, blockType: 'text' }
  yield { type: 'block-end', index: 0, block: { type: 'text', text } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

class ProbeAdapter extends LlmAdapter {
  calls = []
  /** Sessions that plan, then carry out their plan in two steps: what each does next. */
  planned = new Map()

  resolveModel(provider, model) {
    return Promise.resolve({
      provider,
      id: model,
      name: model,
      context: { contextWindow: 128_000 },
      inputModalities: ['text'],
      reasoning: {
        efforts: [
          { id: 'low', name: 'Low' },
          { id: 'high', name: 'High' },
        ],
        defaultEffort: 'low',
      },
    })
  }

  async* stream(options) {
    if (options.purpose !== undefined) {
      yield* reply('Title')
      return
    }
    this.calls.push({
      sessionId: options.sessionId,
      provider: options.provider,
      model: options.model,
      reasoningEffort: options.reasoningEffort,
    })
    const step = this.planned.get(options.sessionId)?.shift()
    if (step === undefined) yield* reply('OK')
    else yield* step()
  }
}

export function apply(ctx, config) {
  const adapter = new ProbeAdapter()
  ctx.llm.registerAdapter(['probe'], adapter)

  void run()
    .catch(error => ({ error: String(error?.stack ?? error) }))
    .then((result) => {
      writeFileSync(config.output, JSON.stringify(result))
      process.stderr.write('model-switch probe finished\n')
    })

  /** Plan, wait until the test approves the plan, carry it out, and send one more message. */
  async function review(sessionId) {
    const { agent, dispose } = await ctx.agents.create({
      sessionId,
      meta: { cwd: config.cwd },
      agentOptions: { provider: 'probe', model: 'main-model' },
      setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
    })
    adapter.planned.set(sessionId, [
      () => call('exit_plan_mode', { plan: '# Plan' }),
      () => {
        if (sessionId === 'probe-picked') agent.model.select({ provider: 'probe', model: 'picked' })
        return call('glob', { pattern: '*' })
      },
    ])
    const stop = ctx.on('user-questions/request', async ({ questions }) => {
      process.stderr.write(`probe asks about ${sessionId}\n`)
      while (!existsSync(join(config.answers, sessionId))) await new Promise(resolve => { setTimeout(resolve, 20) })
      return { answers: questions.map(({ id, intent }) => ({ id, selected: [intent.approve] })) }
    }, { prepend: true })
    const say = async (text) => {
      agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      await agent.whenIdle()
    }
    await agent.whenIdle()
    await ctx.commands.execute(agent, '/plan', [], new AbortController().signal)
    await say('make a plan')
    await say('next')
    stop()
    await dispose?.()
  }

  async function run() {
    await ctx.get('loader')?.await()
    const settingsNamespaces = ctx.get('settings')
      ?.describe({ redactSecrets: true })
      .map(ns => ns.ns) ?? []

    const { agent, dispose } = await ctx.agents.create({
      sessionId: 'probe-main',
      meta: { cwd: config.cwd },
      agentOptions: { provider: 'probe', model: 'main-model' },
      setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
    })

    try {
      await agent.whenIdle()
      const signal = new AbortController().signal

      // 1. Default subagent activation (should pick up custom subagent route).
      const defaultChild = await ctx.subagents.startActivation({
        provider: 'spawn',
        label: 'default child',
        prompt: [{ type: 'text', text: 'hello' }],
        parent: agent,
        signal,
        delivery: 'caller',
      })
      await defaultChild.result
      await defaultChild.dispose()

      // 2. Explicit subagent activation (caller route must win without leaking effort).
      const explicitChild = await ctx.subagents.startActivation({
        provider: 'spawn',
        label: 'explicit child',
        prompt: [{ type: 'text', text: 'hello' }],
        parent: agent,
        agentOptions: { provider: 'probe', model: 'explicit-model' },
        signal,
        delivery: 'caller',
      })
      await explicitChild.result
      await explicitChild.dispose()

      // 3. Enter plan mode -> should switch to planning model.
      await ctx.commands.execute(agent, '/plan', [], signal)
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'make a plan' }], source: { kind: 'user' } }))
      await agent.whenIdle()

      // 4. Exit plan mode -> should restore main-model.
      await ctx.commands.execute(agent, '/plan off', [], signal)
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'back to main' }], source: { kind: 'user' } }))
      await agent.whenIdle()

      for (const sessionId of ['probe-other', 'probe-same', 'probe-picked']) await review(sessionId)

      return {
        settingsNamespaces,
        defaultChildId: defaultChild.childId,
        explicitChildId: explicitChild.childId,
        defaultModel: ctx.get('settings')?.describe({ redactSecrets: true }).find(({ ns }) => ns === 'agent-default-model')?.value,
        calls: adapter.calls,
      }
    } finally {
      await dispose?.()
    }
  }
}
