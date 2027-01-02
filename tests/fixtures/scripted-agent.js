/**
 * Test plugin: runs agents in the real engine with a model that follows a script.
 * Each scenario gets its own agent with the Web UI's standard preset, unless it names another. Its steps are tool calls, answers, or file writes
 * and permission changes that stand for what the user does in between. Child agents follow `child` instead.
 * A session that no scenario started, because there is none, repeats each message, or makes the tool call that it holds.
 * `Archive this` makes it name itself, and the user archives it after that. The engine does not accept `Refuse this`.
 * With `commands`, the user types slash commands, not a message. The outcome goes to the file named by config.output.
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'

export const name = 'scripted-agent'
export const inject = ['llm', 'agents', 'agentPresets', 'permissionPresets', 'fs', 'tools', 'workingDirectory', 'commands', 'subagents']

/** One reply. `usage`, when a step gives it, is what the provider counted. */
function* reply(block, reason, usage) {
  yield { type: 'block-start', index: 0, blockType: block.type }
  yield { type: 'block-end', index: 0, block }
  if (usage) yield { type: 'usage', usage }
  yield { type: 'finish', reason: { kind: reason } }
}

const textOf = message => message.content.filter(block => block.type === 'text').map(block => block.text).join('\n')

class Script extends LlmAdapter {
  /** The scenario's agent and its children: the steps left, and what each saw. */
  root
  child
  calls = 0

  resolveModel(provider, model) {
    return Promise.resolve({
      provider,
      id: model,
      name: model,
      context: { contextWindow: 1_000_000 },
      inputModalities: ['text'],
      ...(this.reasoning ? { reasoning: this.reasoning } : {}),
    })
  }

  * obey(messages, sessionId, offered) {
    const said = message => message.role === 'user' && !textOf(message).startsWith('<system-reminder>')
    const heard = textOf(messages.findLast(said))
    if (heard === 'Archive this') {
      this.archive(sessionId)
      return yield* reply({ type: 'text', text: `This is ${sessionId}.` }, 'stop')
    }
    const answered = messages.findLastIndex(message => message.role === 'tool') > messages.findLastIndex(said)
    if (answered || !heard.startsWith('[')) return yield* reply({ type: 'text', text: `You said ${heard}` }, 'stop')
    let [tool, input] = JSON.parse(heard)
    // The engine's default mode offers only this tool. Its programs call the others.
    if (offered.length === 1 && offered[0] === 'run_code') {
      [tool, input] = ['run_code', { description: 'Call a tool', code: `console.log(await tools[${JSON.stringify(tool)}](${JSON.stringify(input)}))` }]
    }
    yield* reply({ type: 'tool-call', id: `call-${++this.calls}`, name: tool, arguments: JSON.stringify(input) }, 'tool-calls')
  }

  async* stream(options) {
    // As the approver of @bundsh/auto, it answers with the probability that the call names as `p=`.
    if (options.purpose === 'bundsh-auto') {
      const { pending_call: call } = JSON.parse(textOf(options.messages.at(-1)))
      return yield* reply({ type: 'text', text: call.arguments.includes('chatty') ? 'Looks safe. 0' : String(100 * Number(/p=([\d.]+)/u.exec(call.arguments)?.[1] ?? 0)) }, 'stop')
    }
    // The background pass of @bundsh/memory.
    if (options.purpose === 'bundsh-memory' && options.sessionId === this.root?.id) {
      this.root.outcome.learned.push(textOf(options.messages.at(-1)))
      return yield* reply({ type: 'text', text: this.root.learns.shift() ?? '{"notes": []}' }, 'stop')
    }
    if (options.purpose !== undefined) return yield* reply({ type: 'text', text: 'Title' }, 'stop')
    if (!this.root) return yield* this.obey(options.messages, options.sessionId, options.tools.map(tool => tool.name))
    const { steps, outcome } = options.sessionId === this.root.id ? this.root : this.child
    if (outcome === this.child.outcome) this.child.id = options.sessionId
    outcome.tools = options.tools.map(tool => tool.name)
    outcome.system = options.messages.filter(message => message.role === 'system').map(textOf).join('\n')
    outcome.efforts.push(options.reasoningEffort)
    outcome.reminders = options.messages.filter(message => message.role === 'user' && textOf(message).startsWith('<system-reminder>')).map(textOf)
    const last = options.messages.at(-1)
    if (last?.role === 'tool' || options.messages.findLast(message => message.role !== 'user' && message.role !== 'system')?.role === 'tool') {
      outcome.results.push(textOf(options.messages.findLast(message => message.role === 'tool')))
    } else {
      // The engine adds messages of its own to a turn, such as the time.
      outcome.heard.push(textOf(options.messages.findLast(message => message.role === 'user' && !textOf(message).startsWith('<system-reminder>'))))
    }
    for (let step; (step = steps.shift());) {
      if (step.write) {
        mkdirSync(dirname(step.write[0]), { recursive: true })
        writeFileSync(...step.write)
        continue
      }
      if (step.permissions) {
        this.allow(step.permissions)
        continue
      }
      if (step.say !== undefined) return yield* reply({ type: 'text', text: step.say }, 'stop', step.usage)
      if (step.hang) await new Promise((_, reject) => { options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true }) })
      const id = step.id ?? `call-${++this.calls}`
      return yield* reply({ type: 'tool-call', id, name: step.call[0], arguments: JSON.stringify(step.call[1]) }, 'tool-calls', step.usage)
    }
    yield* reply({ type: 'text', text: 'Done' }, 'stop')
  }
}

export function apply(ctx, config) {
  const script = new Script()
  ctx.llm.registerAdapter(['scripted'], script)
  ctx.inject(['sessionController'], ({ sessionController }) => {
    const { prompt } = sessionController
    sessionController.prompt = function (request, ...rest) {
      if (request.content[0]?.text === 'Refuse this') return Promise.reject(new Error('The engine refused it'))
      return prompt.call(this, request, ...rest)
    }
  })
  script.archive = (id) => {
    const stop = ctx.on('agent/status', ({ agent, status }) => {
      if (agent.id !== id || status !== 'idle') return
      stop()
      void ctx.get('workspaceRegistry').archiveSession(id).then(() => { process.stderr.write(`archived ${id}\n`) })
    })
  }
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((outcomes) => {
    // Tests read the file as soon as it exists, so it must never be there without its text.
    writeFileSync(`${config.output}.tmp`, JSON.stringify(outcomes))
    renameSync(`${config.output}.tmp`, config.output)
    process.stderr.write('scripted agents finished\n')
  })

  async function run() {
    await ctx.get('loader')?.await()
    const outcomes = {}
    for (const [id, scenario] of Object.entries(JSON.parse(readFileSync(config.scenarios, 'utf8')))) {
      const blank = () => ({ tools: [], results: [], cards: [], heard: [], system: '', efforts: [], learned: [] })
      const outcome = outcomes[id] = { ...blank(), child: blank(), replies: [], asked: [], approvals: [] }
      script.reasoning = scenario.reasoning
      script.root = { id: `scripted-${id}`, steps: scenario.steps ?? [], learns: [...scenario.learns ?? []], outcome }
      script.child = { steps: scenario.child ?? [], outcome: outcome.child }
      const { agent, dispose } = await ctx.agents.create({
        sessionId: `scripted-${id}`,
        meta: { cwd: scenario.cwd },
        agentOptions: { provider: 'scripted', model: 'scripted' },
        setup: agentCtx => ctx.agentPresets.mount(agentCtx, scenario.preset ?? 'standard').then(() => undefined),
      })
      const stop = ctx.on('session/event', (session, event) => {
        if (session === agent.session && event.type === 'tool/result') outcome.cards.push(event.data)
      })
      const answers = [...scenario.answers ?? []]
      const think = () => new Promise(resolve => { setTimeout(resolve, scenario.thinks ?? 0) })
      const stopApproving = ctx.on('approval/request', async (request, next) => {
        const { toolName, reason } = request
        if (scenario.refuse) {
          // The Web UI waits for a person as long as it takes, so only a plugin answers within a second.
          const result = await Promise.race([next(), new Promise((resolve) => { setTimeout(resolve, 1_000, 'rejected') })])
          outcome.approvals.push({ toolName, reason, result })
          return result
        }
        if (scenario.approve === undefined) return next()
        outcome.approvals.push({ toolName, reason, result: scenario.approve ? 'allowed-once' : 'rejected' })
        await think()
        return scenario.approve ? 'allowed-once' : 'rejected'
      }, { prepend: true })
      const stopAnswering = ctx.on('user-questions/request', async ({ questions }) => {
        outcome.asked.push(...questions.map(({ question, options }) => ({ question, options: (options ?? []).map(({ label }) => label) })))
        await think()
        return {
          answers: questions.map(({ id, options }) => {
            const answer = answers.shift()
            return options?.some(({ label }) => label === answer) ? { id, selected: [answer] } : { id, selected: [], custom: answer }
          }),
        }
      }, { prepend: true })
      const stopMeddling = ctx.on('fs/edit-intent', async (target, _actor, next) => {
        const intent = await next()
        if (scenario.meddle) writeFileSync(...scenario.meddle)
        return intent
      }, { prepend: true })
      const stopClosing = ctx.on('agent/created', ({ agent: child }) => {
        // The engine waits for this when it closes the child.
        if (scenario.closes) child.ctx.effect(() => () => new Promise((resolve) => { setTimeout(resolve, scenario.closes) }))
      })
      let parked = !scenario.parks
      const stopParking = ctx.on('agent/status', ({ agent: child, status }) => {
        if (parked || child === agent || status !== 'idle') return
        parked = true
        child.inject(createUserMessage({ content: [{ type: 'text', text: 'By the way' }], source: { kind: 'user' } }))
        setTimeout(() => { child.wake() }, scenario.parks)
      })
      if (scenario.saves) {
        // The same class that the plugin uses.
        const { SavedReports } = await import(config.reports)
        const { write } = SavedReports.prototype
        SavedReports.prototype.write = async function (...report) {
          await new Promise((resolve) => { setTimeout(resolve, scenario.saves) })
          return write.apply(this, report)
        }
      }
      await agent.whenIdle()
      script.allow = preset => ctx.permissionPresets.set(agent.session, preset)
      if (scenario.permissions) script.allow(scenario.permissions)
      if (scenario.commands) await type(agent, scenario.commands, outcome)
      else agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Go' }], source: { kind: 'user' } }))
      for (const text of scenario.then ?? []) {
        await agent.whenIdle()
        agent.followup(createUserMessage({ content: [{ type: 'text', text }], source: { kind: 'user' } }))
      }
      await agent.whenIdle()
      stop()
      stopAnswering()
      stopApproving()
      stopMeddling()
      stopClosing()
      stopParking()
      if (scenario.archive) await ctx.get('workspaceRegistry').archiveSession(agent.session.id)
      if (!scenario.stays) await dispose?.()
      // `until` in helpers.ts gives up when nothing is printed for a while.
      process.stderr.write(`finished scripted-${id}\n`)
    }
    return outcomes
  }

  async function type(agent, commands, outcome) {
    const wait = async (done, problem) => {
      for (const deadline = Date.now() + 20_000; !done();) {
        if (Date.now() > deadline) throw new Error(`${problem}: ${JSON.stringify(outcome)}`)
        await new Promise(resolve => { setTimeout(resolve, 10) })
      }
    }
    let heard = 0
    let learned = 0
    for (const command of commands) {
      if (command.send !== undefined) {
        agent.followup(createUserMessage({ content: [{ type: 'text', text: command.send }], source: { kind: 'user' } }))
        await agent.whenIdle()
        continue
      }
      if (command.reopen) {
        script.child.steps.push(...command.reopen)
        await ctx.subagents.sendMessage(agent, script.child.id, [{ type: 'text', text: 'One more thing' }], { signal: new AbortController().signal })
        // As the user does with `/permission` in the child's own session.
        if (command.widen) {
          try {
            ctx.agents.get(script.child.id).session.append('sandbox/mode', { mode: 'danger-full-access' })
            outcome.child.widened = 'yes'
          } catch (error) {
            outcome.child.widened = error.message
          }
        }
        await wait(() => script.child.steps.length === 0, 'The child did not finish')
        continue
      }
      if (command.until === 'servers') {
        const servers = () => ctx.get('mcpManager').list()
        await wait(() => servers().length > 0 && servers().every(({ status }) => status?.state === 'connected'), 'The MCP servers did not connect')
        continue
      }
      if (command.until === 'learned') {
        await wait(() => outcome.learned.length > learned, 'Nobody looked at the session')
        learned = outcome.learned.length
        // It saves after the answer.
        await new Promise((resolve) => { setTimeout(resolve, 200) })
        continue
      }
      if (command.until === 'nothing') {
        await new Promise((resolve) => { setTimeout(resolve, 600) })
        continue
      }
      if (command.until) {
        await wait(() => command.until === 'child' ? outcome.child.heard.length > 0 : outcome.heard.length > heard, `Nothing reached the ${command.until}`)
        heard = outcome.heard.length
        await (command.until === 'agent' && agent.whenIdle())
        continue
      }
      const execution = await ctx.commands.execute(agent, command, [], new AbortController().signal)
      outcome.replies.push(execution?.result ?? { kind: 'unknown' })
    }
  }
}
