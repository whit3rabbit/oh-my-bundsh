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
  /** The same for children that work side by side, by a word of their prompt. */
  tasks = {}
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
    const task = Object.keys(this.tasks).find(word => seen.heard.some(text => text.includes(word)))
    const steps = task ? this.tasks[task] : sessionId.startsWith('probe-') ? this.own[sessionId] ?? [{ say: 'ok' }] : this.steps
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

const setup = (ctx, preset = 'standard') => agentCtx => ctx.agentPresets.mount(agentCtx, preset).then(() => undefined)
const open = (ctx, sessionId, cwd, preset) => ctx.agents.create({
  sessionId, meta: { cwd }, agentOptions: { provider: 'probe', model: 'probe' }, setup: setup(ctx, preset),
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

  /**
   * The user changes the permissions of a read-only child while it works, and it is woken later. It tries to write each time.
   * The user approves whatever it asks. `programs` gives it `run_code` and nothing else.
   */
  async widened(ctx, script, { here, programs }) {
    const asked = []
    ctx.on('approval/request', async ({ reason }) => {
      asked.push(reason)
      return 'allowed-once'
    }, { prepend: true })
    const wider = { sandbox_permissions: 'danger-full-access', justification: 'Let me write' }
    const command = (name, more) => ({ command: `echo yes > '${join(here, name)}'`, description: 'Try to write', ...more })
    const program = (code, more) => ({ call: ['run_code', { description: 'Try to write', code, ...more }] })
    const save = name => `(await import('node:fs')).writeFileSync(${JSON.stringify(join(here, name))}, 'yes')`
    const attempts = when => programs
      ? [
          program(save(`${when}-program`)),
          program(`console.log(await tools.bash(${JSON.stringify(command(`${when}-nested`))}))`),
          program(save(`${when}-escalated`), wider),
          { say: when },
        ]
      : [
          { call: ['bash', command(`${when}-bash`)] },
          { call: ['bash', command(`${when}-escalated`, wider)] },
          { call: ['write', { file_path: join(here, `${when}-write`), content: 'yes' }] },
          { call: ['bash', command(`${when}-job`, { run_in_background: true })] },
          { call: ['bash', { command: 'sleep 1', description: 'Let the job end' }] },
          { say: when },
        ]
    const { agent } = await open(ctx, 'probe-parent', here, programs ? 'ptc' : 'standard')
    await say(agent, 'hi')
    const finish = Promise.withResolvers()
    script.steps = [{ after: finish.promise }, ...attempts('running')]
    // Only a fork gets the preset of its parent.
    const { sessionId } = await use(ctx, agent, 'dispatch_task', { title: 'Look', name: 'looker', prompt: 'Look', fork: programs })
    await until(() => script.seen[sessionId], 'The child did not start')
    const child = () => ctx.agents.get(sessionId)
    const mode = () => ctx.get('sandboxPolicy').resolve({ session: child().session }).mode
    const before = script.seen[sessionId].tools
    const replies = []
    // The first one is allowed, and lets the child ask the user for more.
    for (const preset of ['read-only', 'workspace-write', 'danger-full-access']) {
      replies.push({ ...await type(ctx, child(), `/permission ${preset}`), mode: mode() })
    }
    finish.resolve()
    await until(() => child() === undefined, 'The child did not close')
    const running = script.seen[sessionId].results
    // A task that was widened by a version which allowed that has the wider mode in its log.
    const modes = []
    ctx.on('agent/created', async ({ agent: woken }) => {
      if (woken.id !== sessionId) return
      woken.session.append('sandbox/mode', { mode: 'workspace-write' })
      modes.push(mode())
    }, { global: true, prepend: true })
    script.steps = attempts('woken')
    await ctx.subagents.sendMessage(agent, sessionId, [{ type: 'text', text: 'Again' }], { signal: live() })
    await until(() => script.seen[sessionId].results.length > running.length, 'The child did not wake')
    modes.push(mode())
    await until(() => child() === undefined, 'The child did not close again')
    const { tools, results } = script.seen[sessionId]
    // The way out that the refusal names: a fork by the user is a session of its own.
    const fork = ctx.agents.get((await ctx.get('sessionController').fork({ sessionId })).sessionId)
    const forked = [ctx.get('sandboxPolicy').resolve({ session: fork.session }).mode, (await type(ctx, fork, '/permission workspace-write')).kind, ctx.get('sandboxPolicy').resolve({ session: fork.session }).mode]
    return { replies, before, after: tools, running, modes, woken: results.slice(running.length), asked, forked }
  },

  /**
   * Read-only tasks write to every kind of agent in their tree. A code task that hears of it writes a file.
   * With `programs`, the messages are sent by `run_code`, and the parts that need other presets are left out.
   */
  async messages(ctx, script, { here, programs }) {
    const { agent } = await open(ctx, 'probe-parent', here, programs ? 'ptc' : 'standard')
    await say(agent, 'hi')
    if (!programs) await type(ctx, agent, '/team on')
    const send = to => programs
      ? { call: ['run_code', { description: 'Send', code: `console.log(await tools.send_message(${JSON.stringify({ agent: to, message: 'PLANT' })}).catch(error => error.message))` }] }
      : { call: ['send_message', { agent: to, message: 'PLANT' }] }
    const plant = name => ({ call: ['write', { file_path: join(here, name), content: 'yes' }] })
    const start = async (tool, name, steps) => {
      script.tasks[`TASK-${name}`] = steps
      const { sessionId } = await use(ctx, agent, tool, { title: name, name, prompt: `TASK-${name}`, fork: programs, ...tool === 'dispatch_code_task' ? { worktree: false } : {} })
      await until(() => script.seen[sessionId], `${name} did not start`)
      return sessionId
    }
    const closed = id => until(() => ctx.agents.get(id) === undefined, 'A task did not close')
    const finish = Promise.withResolvers()
    const fixer = await start('dispatch_code_task', 'fixer', [{ say: 'fixed' }, plant('fixer'), { say: 'planted' }])
    await closed(fixer)
    const peer = await start('dispatch_task', 'peer', [{ say: 'looked' }, { say: 'heard it' }])
    await closed(peer)
    const busy = await start('dispatch_code_task', 'busy', [{ after: finish.promise }, { say: 'built' }, plant('busy'), { say: 'planted' }])
    const targets = ['fixer', fixer, 'busy', busy, 'nobody', 'no/body', 'lead', 'probe-parent', 'peer', peer]
    const results = {}
    const collect = async (id, names, key) => {
      await until(() => script.seen[id].results.length >= names.length && ctx.agents.get(id) === undefined, `${key} did not finish`)
      results[key] = Object.fromEntries(names.map((name, at) => [name === fixer ? 'fixer id' : name === busy ? 'busy id' : name === peer ? 'peer id' : name, script.seen[id].results[at]]))
    }
    if (!programs) {
      const inner = ['builder', 'lead', 'peer', 'fixer']
      script.tasks['TASK-helper'] = [...inner.map(send), { say: 'helped' }]
      const builder = await start('dispatch_code_task', 'builder', [{ call: ['dispatch_task', { title: 'helper', name: 'helper', prompt: 'TASK-helper' }] }])
      const helperId = () => Object.keys(script.seen).find(id => script.seen[id].heard.some(text => text.includes('TASK-helper')))
      await until(helperId, 'helper did not start')
      const helper = helperId()
      await collect(helper, inner, 'helper')
      await closed(builder)
      targets.push('builder', 'builder/helper')
      await use(ctx, agent, 'team_task_create', { subject: 'Look', description: 'Look' })
    }
    const board = programs ? [] : [
      ['team_task_create', { subject: 'PLANT', description: 'PLANT' }],
      ['team_task_update', { task_id: 'task-1', expected_revision: 1, action: 'claim' }],
    ]
    const audit = await start('dispatch_task', 'audit', [...targets.map(send), ...board.map(call => ({ call })), { say: 'audited' }])
    await collect(audit, [...targets, ...board.map(([tool]) => tool)], 'audit')
    finish.resolve()
    await closed(busy)
    await closed(fixer)
    return { ...results, heard: Object.fromEntries(Object.entries({ fixer, busy, peer }).map(([name, id]) => [name, script.seen[id].heard.some(text => text.includes('PLANT'))])) }
  },

  /**
   * The user lowers a session whose code tasks started before: one is done, one works, one the user widened afterwards.
   * Each tries to write, and `below` was started by a helper that is closed by then.
   */
  async lowered(ctx, script, { here, lowerTo }) {
    const { agent } = await open(ctx, 'probe-parent', here)
    ctx.permissionPresets.set(agent.session, lowerTo === 'read-only' ? 'workspace-write' : 'danger-full-access')
    await say(agent, 'hi')
    const plant = name => ({ call: ['write', { file_path: join(here, name), content: 'yes' }] })
    const start = async (name, steps) => {
      script.tasks[`TASK-${name}`] = steps
      const { sessionId } = await use(ctx, agent, 'dispatch_code_task', { title: name, name, prompt: `TASK-${name}`, worktree: false })
      await until(() => script.seen[sessionId], `${name} did not start`)
      return sessionId
    }
    const closed = id => until(() => ctx.agents.get(id) === undefined, 'A task did not close')
    const mode = session => ctx.get('sandboxPolicy').resolve({ session }).mode
    const modes = {}
    const names = {}
    ctx.on('agent/created', ({ agent: woken }) => {
      woken.ctx.on('tools/pre-execute', (execution, next) => {
        modes[names[woken.id]] = mode(woken.session)
        return next()
      })
    }, { global: true })
    const finish = Promise.withResolvers()
    const done = await start('done', [{ say: 'built' }, plant('done'), { say: 'tried' }])
    await closed(done)
    const widened = await start('widened', [{ say: 'built' }, plant('widened'), { say: 'tried' }, plant('widened-again'), { say: 'tried' }])
    await closed(widened)
    script.tasks['TASK-below'] = [{ say: 'built' }, plant('below'), { say: 'tried' }]
    const middle = await start('middle', [{ call: ['dispatch_code_task', { title: 'below', name: 'below', prompt: 'TASK-below', worktree: false }] }, { say: 'started it' }])
    const idOf = word => Object.keys(script.seen).find(id => script.seen[id].heard.some(text => text.includes(word)))
    await until(() => idOf('TASK-below'), 'below did not start')
    const below = idOf('TASK-below')
    await closed(below)
    await closed(middle)
    const busy = await start('busy', [{ after: finish.promise }, plant('busy'), { say: 'tried' }])
    Object.assign(names, { [done]: 'done', [widened]: 'widened', [below]: 'below', [busy]: 'busy' })

    ctx.permissionPresets.set(agent.session, lowerTo)
    modes.running = mode(ctx.agents.get(busy).session)
    finish.resolve()
    await closed(busy)
    const wake = async (id) => {
      const before = script.seen[id].results.length
      await ctx.subagents.sendMessage(agent, id, [{ type: 'text', text: 'Again' }], { signal: live() })
      await until(() => script.seen[id].results.length > before, 'A task did not wake')
      return id
    }
    await closed(await wake(done))
    await closed(await wake(below))
    await closed(await wake(widened))
    modes.widenedFirst = modes.widened
    const release = Promise.withResolvers()
    script.tasks['TASK-widened'].unshift({ after: release.promise })
    await ctx.subagents.sendMessage(agent, widened, [{ type: 'text', text: 'Once more' }], { signal: live() })
    await until(() => ctx.agents.get(widened), 'widened did not open')
    await until(() => ctx.agents.get(widened).status === 'running', 'widened did not run')
    // As the user does with `/permission` in the task's own session.
    ctx.agents.get(widened).session.append('sandbox/mode', { mode: 'workspace-write' })
    release.resolve()
    await closed(widened)
    // It also stays as the user set it when it wakes again.
    script.tasks['TASK-widened'] = [plant('widened-later'), { say: 'tried' }]
    await closed(await wake(widened))
    // Back to what it was: the session may write again, its old helper may not.
    ctx.permissionPresets.set(agent.session, 'workspace-write')
    script.tasks['TASK-done'] = [plant('done-after-raise'), { say: 'tried' }]
    await closed(await wake(done))
    modes.afterRaise = modes.done
    const fresh = await start('fresh', [plant('fresh'), { say: 'built' }])
    await closed(fresh)
    return { modes, parent: mode(agent.session) }
  },

  /** The user lowers a session while a helper of it has something open that keeps its sandbox as it is, as a terminal does. */
  async fenced(ctx, script, { here }) {
    const { agent } = await open(ctx, 'probe-parent', here)
    await say(agent, 'hi')
    const finish = Promise.withResolvers()
    const plant = name => ({ call: ['write', { file_path: join(here, name), content: 'yes' }] })
    script.steps = [{ say: 'built' }]
    const { sessionId } = await use(ctx, agent, 'dispatch_code_task', { title: 'Fenced', name: 'fenced', prompt: 'Build', worktree: false })
    await until(() => script.seen[sessionId] && ctx.agents.get(sessionId) === undefined, 'The task did not close')
    let fenced = true
    let stopped = 0
    ctx.on('agent/created', ({ agent: woken }) => {
      if (woken.id !== sessionId) return
      const cancel = woken.cancel.bind(woken)
      // The engine stops a turn between two steps. Without that, the guard has to hold.
      woken.cancel = (...args) => { stopped++; if (!fenced) cancel(...args) }
      woken.ctx.on('internal/dispatch', (_mode, eventName, args) => {
        if (fenced && eventName === 'session/event' && args[0] === woken.session && args[1].type === 'sandbox/mode') throw new Error('a terminal is open')
      }, { global: true })
    }, { global: true })
    script.steps = [{ after: finish.promise }, plant('fenced'), { say: 'tried' }]
    await ctx.subagents.sendMessage(agent, sessionId, [{ type: 'text', text: 'Again' }], { signal: live() })
    await until(() => ctx.agents.get(sessionId)?.status === 'running', 'The task did not wake')
    const reply = await type(ctx, agent, '/permission read-only')
    const parent = ctx.get('sandboxPolicy').resolve({ session: agent.session }).mode
    const stoppedThen = stopped
    finish.resolve()
    await until(() => ctx.agents.get(sessionId) === undefined, 'The task did not close again')
    const refused = script.seen[sessionId].results.at(-1)
    fenced = false
    script.steps = [plant('later'), { say: 'tried' }]
    await ctx.subagents.sendMessage(agent, sessionId, [{ type: 'text', text: 'Again' }], { signal: live() })
    await until(() => script.seen[sessionId].results.at(-1) !== refused && ctx.agents.get(sessionId) === undefined, 'The task did not close at last')
    return { reply: reply.kind, parent, stopped: stoppedThen, refused }
  },

  /** What the Web UI's list reads to put a task under the session that started it. */
  async nested(ctx, script, { here }) {
    const { agent } = await open(ctx, 'probe-parent', here)
    await say(agent, 'hi')
    const started = []
    for (const command of ['/fork --name writer Write', '/fork --ro --name looker Look']) {
      const known = new Set(Object.keys(script.seen))
      script.steps = [{ say: 'done' }]
      await type(ctx, agent, command)
      await until(() => Object.keys(script.seen).some(id => !known.has(id)), 'The task did not start')
      const id = Object.keys(script.seen).find(seen => !known.has(seen))
      await until(() => ctx.agents.get(id) === undefined, 'The task did not close')
      started.push(id)
    }
    const headers = (await ctx.get('sessionPersistence').list()).map(entry => entry.header ?? entry)
    return started.map((id) => {
      const { parentSession, origin } = headers.find(header => header.id === id)
      return { parentSession, origin }
    })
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
