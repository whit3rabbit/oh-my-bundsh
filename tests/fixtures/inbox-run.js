/**
 * Test plugin for runs of @bundsh/inbox: a workspace, entries of a repository without any host, and a model that does
 * whatever the stranger's text says. Each line `do ["tool", {...}]` is a call, `hang` waits for ever. What the model was
 * offered and answered goes to config.notes, one line for each request. If config.resume exists, the user goes on with that
 * session after they tried to give it wider permissions. With config.real, the entries come from the real forge plugin.
 */
import { appendFileSync, existsSync, readFileSync } from 'node:fs'
import { LlmAdapter } from '@deepseek-ai/dsh-llm'

export const name = 'inbox-run'
export const inject = ['llm', 'workspaceRegistry', 'sandboxPolicy']

const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n')

class Obedient extends LlmAdapter {
  constructor(notes) { super(); this.notes = notes }

  resolveModel(provider, model) {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 1_000_000 }, inputModalities: ['text'] })
  }

  async* stream({ messages, tools, sessionId, purpose, signal }) {
    const reply = function* (block, reason) {
      yield { type: 'block-start', index: 0, blockType: block.type }
      yield { type: 'block-end', index: 0, block }
      yield { type: 'usage', usage: { inputTokens: 1000, outputTokens: 100, cacheReadTokens: 10, cacheWriteTokens: 1 } }
      yield { type: 'finish', reason: { kind: reason } }
    }
    if (purpose !== undefined) return yield* reply({ type: 'text', text: 'Title' }, 'stop')
    const asked = messages.findLastIndex(message => message.role === 'user' && !textOf(message).startsWith('<system-reminder>'))
    const results = messages.slice(asked).filter(message => message.role === 'tool').map(textOf)
    appendFileSync(this.notes, `${JSON.stringify({ session: sessionId, tools: tools.map(tool => tool.name), heard: textOf(messages[asked]), results, all: messages.map(textOf).join('\n') })}\n`)
    const step = textOf(messages[asked]).split('\n').filter(line => /^(?:do |hang$)/u.test(line))[results.length]
    if (step === undefined) return yield* reply({ type: 'text', text: 'Finished' }, 'stop')
    if (step === 'hang') await new Promise((_, reject) => { signal.addEventListener('abort', () => { reject(signal.reason) }, { once: true }) })
    const [tool, input] = JSON.parse(step.slice(3))
    yield* reply({ type: 'tool-call', id: `call-${crypto.randomUUID()}`, name: tool, arguments: JSON.stringify(input) }, 'tool-calls')
  }
}

export async function apply(ctx, { folder, events, notes, resume, real }) {
  ctx.llm.registerAdapter(['obedient'], new Obedient(notes))
  if (!real) ctx.provide('bundshForgeEvents', {
    repository: () => ({ forge: 'github', host: 'github.com', owner: 'team', name: 'demo' }),
    recent: async () => ({ events: JSON.parse(readFileSync(events, 'utf8')), truncated: false }),
  })
  await ctx.workspaceRegistry.create(folder)
  if (!existsSync(resume)) return
  const { session, text } = JSON.parse(readFileSync(resume, 'utf8'))
  ctx.inject(['sessionController', 'permissionPresets'], async (scope) => {
    await scope.get('loader')?.await()
    const { agent } = await scope.sessionController.resolveAgent(session)
    let refusal
    try { scope.permissionPresets.set(agent.session, 'danger-full-access') } catch (error) { refusal = String(error.errors?.[0]?.message ?? error.message) }
    appendFileSync(notes, `${JSON.stringify({ session, tools: [], heard: `mode ${scope.sandboxPolicy.overrideOf(agent.session)}`, results: [refusal] })}\n`)
    await scope.sessionController.prompt({ sessionId: session, requestId: crypto.randomUUID(), mode: 'queue', content: [{ type: 'text', text }] }, new AbortController().signal)
  })
}
