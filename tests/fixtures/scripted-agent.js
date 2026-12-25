/**
 * Test plugin: runs agents in the real engine with a model that follows a script.
 * Each scenario gets its own agent with the Web UI's standard preset. Its steps are tool calls, or file writes that
 * stand for the user changing a file in between. The outcome goes to the file named by config.output.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'scripted-agent'
export const inject = ['llm', 'agents', 'agentPresets', 'permissionPresets', 'fs', 'tools', 'workingDirectory']

function* reply(block, reason) {
  yield { type: 'block-start', index: 0, blockType: block.type }
  yield { type: 'block-end', index: 0, block }
  yield { type: 'finish', reason: { kind: reason } }
}

class Script extends LlmAdapter {
  scenario
  outcome
  calls = 0

  resolveModel(provider, model) {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 1_000_000 }, inputModalities: ['text'] })
  }

  async* stream(options) {
    if (options.purpose !== undefined) return yield* reply({ type: 'text', text: 'Title' }, 'stop')
    this.outcome.tools = options.tools.map(tool => tool.name)
    const last = options.messages.at(-1)
    if (last?.role === 'tool' || options.messages.findLast(message => message.role !== 'user' && message.role !== 'system')?.role === 'tool') {
      const result = options.messages.findLast(message => message.role === 'tool')
      this.outcome.results.push(result.content.filter(block => block.type === 'text').map(block => block.text).join('\n'))
    }
    for (let step; (step = this.scenario.steps.shift());) {
      if (step.write) {
        mkdirSync(dirname(step.write[0]), { recursive: true })
        writeFileSync(...step.write)
        continue
      }
      const id = `call-${++this.calls}`
      return yield* reply({ type: 'tool-call', id, name: step.call[0], arguments: JSON.stringify(step.call[1]) }, 'tool-calls')
    }
    yield* reply({ type: 'text', text: 'Done' }, 'stop')
  }
}

export function apply(ctx, config) {
  const script = new Script()
  ctx.llm.registerAdapter(['scripted'], script)
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((outcomes) => {
    writeFileSync(`${config.output}.partial`, JSON.stringify(outcomes))
    renameSync(`${config.output}.partial`, config.output)
  })

  async function run() {
    await ctx.get('loader')?.await()
    const outcomes = {}
    for (const [id, scenario] of Object.entries(JSON.parse(readFileSync(config.scenarios, 'utf8')))) {
      script.scenario = scenario
      script.outcome = outcomes[id] = { tools: [], results: [], cards: [] }
      const { agent, dispose } = await ctx.agents.create({
        sessionId: `scripted-${id}`,
        meta: { cwd: scenario.cwd },
        agentOptions: { provider: 'scripted', model: 'scripted' },
        setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
      })
      const stop = ctx.on('session/event', (session, event) => {
        if (session === agent.session && event.type === 'tool/result') script.outcome.cards.push(event.data)
      })
      await agent.whenIdle()
      if (scenario.permissions) ctx.permissionPresets.set(agent.session, scenario.permissions)
      agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Go' }], source: { kind: 'user' } }))
      await agent.whenIdle()
      stop()
      await dispose?.()
    }
    return outcomes
  }
}
