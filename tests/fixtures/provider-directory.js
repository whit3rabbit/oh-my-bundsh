/**
 * Test plugin: writes what the Models page can list to `config.output`. With `config.ask`, an agent of the Web UI's
 * standard preset first sends `messages`, or one greeting, to that provider and model.
 */
import { writeFileSync } from 'node:fs'
import { createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'provider-directory'
export const inject = ['llm', 'piAiProviders', 'agents', 'agentPresets']

export function apply(ctx, { ask, output }) {
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((result) => {
    writeFileSync(output, JSON.stringify(result))
    process.stderr.write('provider directory written\n')
  })

  async function run() {
    // The plugins of this layer may still be starting.
    await ctx.get('loader')?.await()
    if (ask) {
      const { agent, dispose } = await ctx.agents.create({
        sessionId: 'provider-directory', meta: { cwd: ask.cwd }, agentOptions: { provider: ask.provider, model: ask.model },
        setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
      })
      await agent.whenIdle()
      for (const text of ask.messages ?? ['Hello']) {
        agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
        await agent.whenIdle()
      }
      await dispose?.()
    }
    return { supported: 'offer' in ctx.piAiProviders, directory: ctx.llm.listConfigurableProviders() }
  }
}
