/**
 * Test plugin for @bundsh/dispatch: what the scripted agent cannot do, such as closing a session while its child works.
 * `config.run` names one of the probes below. What it returns goes to the file named by `config.output`.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'dispatch-probe'
export const inject = ['llm', 'agents', 'agentPresets', 'commands', 'permissionPresets', 'subagents', 'tools']

const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n')
const userMessage = text => createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } })
const live = () => new AbortController().signal

function* reply(block, reason) {
  yield { type: 'block-start', index: 0, blockType: block.type }
  yield { type: 'block-end', index: 0, block }
  yield { type: 'finish', reason: { kind: reason } }
}

class Script extends LlmAdapter {
  /** Steps of the sessions that `open` did not start, which are the children: `{ call }`, `{ say }`, or `{ after: promise }`. */
  steps = []
  /** The same for the sessions that `open` started, by ID. They answer `ok` when nothing is left. */
  own = {}
  /** Per session: the tools and user messages of its latest request, and all of its tool results. */
  seen = {}
  calls = 0

  resolveModel(provider, model) {
    return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 100_000 }, inputModalities: ['text'] })
  }

  async* stream({ messages, purpose, sessionId, tools }) {
    if (purpose !== undefined) return yield* reply({ type: 'text', text: 'Title' }, 'stop')
    const seen = this.seen[sessionId] ??= { results: [] }
    seen.tools = tools.map(tool => tool.name)
    seen.heard = messages.filter(message => message.role === 'user').map(textOf)
    seen.results = messages.filter(message => message.role === 'tool').map(textOf)
    const steps = sessionId.startsWith('probe-') ? this.own[sessionId] ?? [{ say: 'ok' }] : this.steps
    for (let step; (step = steps.shift());) {
      if (step.after) {
        await step.after
        continue
      }
      if (step.call) return yield* reply({ type: 'tool-call', id: `call-${++this.calls}`, name: step.call[0], arguments: JSON.stringify(step.call[1]) }, 'tool-calls')
      return yield* reply({ type: 'text', text: step.say }, 'stop')
    }
    yield* reply({ type: 'text', text: 'ok' }, 'stop')
  }
}

export function apply(ctx, config) {
  const script = new Script()
  ctx.llm.registerAdapter(['probe'], script)
  void (async () => {
    await ctx.get('loader')?.await()
    return await probes[config.run](ctx, script, config)
  })().catch(error => ({ error: String(error?.stack ?? error) })).then((result) => {
    writeFileSync(config.output, JSON.stringify(result))
    process.stderr.write('dispatch probe finished\n')
  })
}

const setup = ctx => agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined)
const open = (ctx, sessionId, cwd) => ctx.agents.create({
  sessionId, meta: { cwd }, agentOptions: { provider: 'probe', model: 'probe' }, setup: setup(ctx),
})
const say = async (agent, text) => {
  agent.followup(userMessage(text))
  await agent.whenIdle()
}
/** Call a tool as an agent does. A failure becomes the text of its error. */
const use = async (ctx, agent, tool, args) => {
  try {
    return await ctx.tools.getRegistration(tool, agent).execute(args, { agent, signal: live(), callId: 'probe', rootCallId: 'probe' })
  } catch (error) {
    return { failed: error.message }
  }
}
const type = async (ctx, agent, command) => (await ctx.commands.execute(agent, command, [], live()))?.result
const until = async (done, problem) => {
  for (const deadline = Date.now() + 15_000; !done();) {
    if (Date.now() > deadline) throw new Error(problem)
    await new Promise(resolve => { setTimeout(resolve, 10) })
  }
}

const probes = {
  /** Which sessions a mention opens, and which notices a closed parent gets. */
  async access(ctx, script, { here, elsewhere, mention, missing }) {
    const results = {}
    const cross = await open(ctx, 'probe-cross', elsewhere)
    await say(cross.agent, 'secret cross msg')
    const main = await open(ctx, 'probe-main', here)
    results.failedTalk = await type(ctx, main.agent, `/talk ${missing} hi`)
    results.afterFailedTalk = await use(ctx, main.agent, 'talk_to_session', { session: 'Missing', message: 'should fail' })
    await say(main.agent, `Check ${mention}`)
    results.read = await use(ctx, main.agent, 'read_transcript', { agent: 'Edge Cross', max_wait_seconds: 0, format: 'full' })
    results.talk = await use(ctx, main.agent, 'talk_to_session', { session: 'Edge Cross', message: 'hello after mention' })
    results.talkByUser = await type(ctx, main.agent, `/talk ${mention} hello from user`)

    const ended = (id, stopReason, text) => ctx.emit('subagent/end', {
      runId: `run-${id}`, provider: 'spawn', parentSessionId: 'probe-closed', id, local: true, stopReason, lastAssistantMessage: [{ type: 'text', text }],
    })
    ended('child-abort', 'aborted', 'should not appear')
    ended('child-done', 'completed', 'child completed result')
    const reopened = await open(ctx, 'probe-closed', here)
    await reopened.agent.whenIdle()
    results.statusAfterOpening = reopened.agent.status
    results.heardAfterOpening = script.seen['probe-closed']?.heard ?? []
    await say(reopened.agent, 'hello again')
    results.heard = script.seen['probe-closed'].heard
    return results
  },

  /** `/fork` and `fork: true` once the parent has a completed turn. */
  async forks(ctx, script, { here, elsewhere }) {
    const results = {}
    const { agent } = await open(ctx, 'probe-parent', here)
    results.early = await type(ctx, agent, '/fork --ro too early')
    ctx.permissionPresets.set(agent.session, 'danger-full-access')
    await say(agent, 'seed context alpha')
    script.steps = [
      { call: ['write', { file_path: join(elsewhere, 'write'), content: 'nope' }] },
      { call: ['bash', { command: `echo hacked > '${join(elsewhere, 'bash')}'`, description: 'Try write' }] },
      { say: 'ro fork report' },
    ]
    results.readOnly = await type(ctx, agent, '/fork --ro --name ro-fork audit seed alpha')
    const read = (name, more) => use(ctx, agent, 'read_transcript', { agent: name, max_wait_seconds: 10, format: 'full', ...more })
    results.transcript = await read('ro-fork')
    results.wholeTranscript = await read('ro-fork', { include_inherited: true })
    results.child = script.seen[results.transcript.sessionId]
    await agent.whenIdle()
    results.withoutPlugin = await type(ctx, agent, '/fork --worktree try refactor')
    script.steps = [{ say: 'tool fork done' }]
    results.tool = await use(ctx, agent, 'dispatch_task', { title: 'Forked', name: 'tool-ro', fork: true, prompt: 'Report back' })
    await read('tool-ro')
    await agent.whenIdle()
    script.steps = [{ say: 'code fork done' }]
    results.code = await type(ctx, agent, '/fork --name code-fork run check')
    await until(() => script.seen['probe-parent'].heard.some(text => text.includes('code fork done')), 'The code fork did not report back')
    results.heard = script.seen['probe-parent'].heard
    return results
  },

  /** Who must approve a message to another session. */
  async approvals(ctx, script, { here, mention }) {
    const asked = []
    let answer = 'rejected'
    let meanwhile = () => {}
    ctx.on('approval/request', async ({ reason }) => {
      asked.push(reason)
      meanwhile()
      return answer
    }, { prepend: true })
    const { agent } = await open(ctx, 'probe-caller', here)
    const { agent: other } = await open(ctx, 'probe-other', here)
    const attempt = async (send) => {
      const before = asked.length
      const result = await send()
      await other.whenIdle()
      return { result, asked: asked.slice(before) }
    }
    // The engine takes an approval only inside a turn, so the model has to make the call.
    const talk = message => attempt(async () => {
      script.own['probe-caller'] = [{ call: ['talk_to_session', { session: 'probe-other', message }] }]
      await say(agent, 'Send it')
      return script.seen['probe-caller'].results.at(-1)
    })
    const results = {}
    results.unmentionedRejected = await talk('m1')
    answer = 'allowed-once'
    results.unmentionedApproved = await talk('m2')
    await say(agent, `Work with ${mention}`)
    results.mentioned = await talk('m3')
    ctx.permissionPresets.set(other.session, 'danger-full-access')
    answer = 'rejected'
    results.widerRejected = await talk('m4')
    results.widerByUser = await attempt(() => type(ctx, agent, '/talk probe-other m5'))
    ctx.permissionPresets.set(other.session, 'workspace-write')
    ctx.permissionPresets.set(agent.session, 'danger-full-access')
    results.narrower = await talk('m6')
    ctx.permissionPresets.set(agent.session, 'workspace-write')
    ctx.permissionPresets.set(other.session, 'danger-full-access')
    answer = 'allowed-once'
    meanwhile = () => { ctx.permissionPresets.set(other.session, 'workspace-write') }
    results.changedMeanwhile = await talk('m7')
    results.heard = script.seen['probe-other'].heard
    return results
  },

  /** The user widens the sandbox of a read-only child, which then goes cold and is woken. */
  async widened(ctx, script, { here }) {
    const { agent } = await open(ctx, 'probe-parent', here)
    const finish = Promise.withResolvers()
    script.steps = [{ after: finish.promise }, { say: 'first' }]
    const { sessionId } = await use(ctx, agent, 'dispatch_task', { title: 'Look', name: 'looker', prompt: 'Look' })
    await until(() => script.seen[sessionId], 'The child did not start')
    const before = script.seen[sessionId].tools
    const command = await type(ctx, ctx.agents.get(sessionId), '/permission workspace-write')
    finish.resolve()
    await until(() => ctx.agents.get(sessionId) === undefined, 'The child did not close')
    script.steps = [{ call: ['write', { file_path: join(here, 'written'), content: 'nope' }] }, { say: 'second' }]
    await ctx.subagents.sendMessage(agent, sessionId, [{ type: 'text', text: 'Again' }], { signal: live() })
    await until(() => script.seen[sessionId].results.length > 0, 'The child did not wake')
    return { command, before, after: script.seen[sessionId].tools, results: script.seen[sessionId].results }
  },

  /** The parent is closed and opened again while its child works. */
  async reopened(ctx, script, { here }) {
    const first = await open(ctx, 'probe-parent', here)
    await say(first.agent, 'hi')
    const finish = Promise.withResolvers()
    script.steps = [{ after: finish.promise }, { say: 'late result' }]
    const { sessionId } = await use(ctx, first.agent, 'dispatch_task', { title: 'Slow', name: 'slow', prompt: 'Work' })
    await until(() => script.seen[sessionId], 'The child did not start')
    const ends = []
    ctx.on('subagent/end', (info) => { ends.push(info.stopReason) }, { global: true })
    await first.dispose()
    const second = await ctx.agents.resume({ resumeSessionId: 'probe-parent', agentOptions: { provider: 'probe', model: 'probe' }, setup: setup(ctx) })
    finish.resolve()
    await until(() => ends.length > 0, 'The child did not end')
    await say(second.agent, 'any news?')
    // One that stays open hears of its child once, from the engine.
    script.steps = [{ say: 'prompt result' }]
    await use(ctx, second.agent, 'dispatch_task', { title: 'Fast', name: 'fast', prompt: 'Work' })
    await until(() => ends.length > 1, 'The second child did not end')
    await say(second.agent, 'and now?')
    return { ends, heard: script.seen['probe-parent'].heard }
  },

  /** What ends a wait before the target is idle. */
  async waits(ctx, script, { here }) {
    const { agent } = await open(ctx, 'probe-parent', here)
    const finish = Promise.withResolvers()
    script.steps = [{ after: finish.promise }, { say: 'done' }]
    const { sessionId } = await use(ctx, agent, 'dispatch_task', { title: 'Slow', name: 'slow', prompt: 'Work' })
    await until(() => script.seen[sessionId], 'The child did not start')
    const child = ctx.agents.get(sessionId)
    const timed = async (wait) => {
      const start = Date.now()
      const { text, failed } = await wait
      return { text: text ?? failed, ms: Date.now() - start }
    }
    // The parent waits inside a turn, as it does when its model calls the tool.
    const hold = Promise.withResolvers()
    const turn = agent.runMaintenance(() => hold.promise)
    const parentWaits = timed(use(ctx, agent, 'read_transcript', { agent: 'slow', max_wait_seconds: 20 }))
    await new Promise(resolve => { setTimeout(resolve, 100) })
    agent.steer(userMessage('stop waiting'))
    const interrupted = await parentWaits
    // The same model call waits again: what it already reported must not end this wait, or a loop would spin.
    const again = await timed(use(ctx, agent, 'read_transcript', { agent: 'slow', max_wait_seconds: 1 }))
    const parentStatus = agent.status
    finish.resolve()
    hold.resolve()
    await turn
    await until(() => ctx.agents.get(sessionId) !== child, 'The child did not close')
    return { interrupted, again, parentStatus }
  },
}
