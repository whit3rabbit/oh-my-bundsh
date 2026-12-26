/**
 * Test fixture plugin: records the exact provider/model/reasoningEffort seen on
 * each LLM request for subagent routing and planning mode transitions.
 */
import { writeFileSync } from 'node:fs'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'model-switch-probe'
export const inject = ['llm', 'agents', 'agentPresets', 'subagents', 'commands']

function* reply(text) {
  yield { type: 'block-start', index: 0, blockType: 'text' }
  yield { type: 'block-end', index: 0, block: { type: 'text', text } }
  yield { type: 'finish', reason: { kind: 'stop' } }
}

class ProbeAdapter extends LlmAdapter {
  calls = []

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
    yield* reply('OK')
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

      const labelsRes = await fetch(`http://127.0.0.1:${config.port ?? ''}`)
        .catch(() => undefined)
      void labelsRes

      return {
        settingsNamespaces,
        defaultChildId: defaultChild.childId,
        explicitChildId: explicitChild.childId,
        calls: adapter.calls,
      }
    } finally {
      await dispose?.()
    }
  }
}
