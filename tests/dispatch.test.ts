import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseForkArgs, parseTalkArgs } from '../packages/dispatch/src/commands.ts'
import { extractMentionedSessionId } from '../packages/dispatch/src/sessions.ts'
import { formatFullTranscript, formatProgressSummary } from '../packages/dispatch/src/transcript.ts'
import { freshEnv, launch, runAgents, temp } from './helpers.ts'

type EventItem = Parameters<typeof formatProgressSummary>[0]['events'][number]
const encodeUri = (sessionId: string): string =>
  `dsh-session:${Buffer.from(JSON.stringify(sessionId), 'utf8').toString('base64url')}`
const formatMention = (sessionId: string, label: string): string =>
  `@[${label.replace(/[\\\]]/gu, m => `\\${m}`)}](${encodeUri(sessionId)})`

function git(cwd: string, ...args: string[]): string {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const run = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd, env })
  if (run.exitCode !== 0) throw new Error(run.stderr.toString())
  return run.stdout.toString().trim()
}

function repository(): string {
  const cwd = temp()
  writeFileSync(join(cwd, 'a.txt'), 'original\n')
  git(cwd, 'init', '-q', '-b', 'main')
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-qm', 'init')
  return cwd
}

const ev = (type: string, data: unknown): EventItem => ({ type, data, seq: 0, time: 0 } as unknown as EventItem)

describe('unit helpers', () => {
  test('extractMentionedSessionId parses canonical mentions and rejects invalid input', () => {
    const id = 'sess-abc-123'
    const uri = encodeUri(id)
    const mention = formatMention(id, 'My Chat')

    expect(extractMentionedSessionId(uri)).toEqual({ sessionId: id as never })
    expect(extractMentionedSessionId(mention)).toEqual({ sessionId: id as never, label: 'My Chat' })

    const bracketLabel = formatMention(id, 'Chat [v1]')
    expect(extractMentionedSessionId(bracketLabel)).toEqual({ sessionId: id as never, label: 'Chat [v1]' })

    expect(extractMentionedSessionId('')).toBeUndefined()
    expect(extractMentionedSessionId('plain-id')).toBeUndefined()
    expect(extractMentionedSessionId('dsh-session:not-valid!!!')).toBeUndefined()
    expect(extractMentionedSessionId(`${mention} extra`)).toBeUndefined()
  })

  test('parseTalkArgs handles plain targets and mentions with spaces', () => {
    const mention = formatMention('s1', 'Design Review')
    expect(parseTalkArgs('reviewer check the diff')).toEqual({ target: 'reviewer', message: 'check the diff' })
    expect(parseTalkArgs(`${mention} please summarize`)).toEqual({ target: mention, message: 'please summarize' })
    expect(parseTalkArgs('onlytarget')).toBeUndefined()
    expect(parseTalkArgs('')).toBeUndefined()
  })

  test('parseForkArgs handles flags, -- separator, and rejects invalid combinations', () => {
    expect(parseForkArgs('review the auth flow')).toEqual({ readOnly: false, prompt: 'review the auth flow' })
    expect(parseForkArgs('--ro --name auditor inspect files')).toEqual({ readOnly: true, name: 'auditor', prompt: 'inspect files' })
    expect(parseForkArgs('--read-only --name=aud-2 check logs')).toEqual({ readOnly: true, name: 'aud-2', prompt: 'check logs' })
    expect(parseForkArgs('-w --branch feat-x --from main refactor')).toEqual({
      readOnly: false, worktree: true, branch: 'feat-x', from: 'main', prompt: 'refactor',
    })
    expect(parseForkArgs('--branch=feat-y --from=HEAD implement')).toEqual({
      readOnly: false, worktree: true, branch: 'feat-y', from: 'HEAD', prompt: 'implement',
    })
    expect(parseForkArgs('-- --weird flag text')).toEqual({ readOnly: false, prompt: '--weird flag text' })
    expect('error' in parseForkArgs('--ro --worktree bad')).toBe(true)
    expect('error' in parseForkArgs('--ro --branch feat bad')).toBe(true)
    expect('error' in parseForkArgs('--unknown bad')).toBe(true)
    expect('error' in parseForkArgs('--name')).toBe(true)
    expect('error' in parseForkArgs('--ro')).toBe(true)
    expect('error' in parseForkArgs('')).toBe(true)
  })

  test('formatProgressSummary counts turns, detects active tool calls, caps text, and shows provenance', () => {
    const runningWithTool = formatProgressSummary({
      name: 'researcher',
      label: '[task] Explore',
      status: 'running',
      inheritedEventCount: 0,
      events: [
        ev('turn/start', { turn: 1 }),
        ev('assistant/message', { message: { content: [{ type: 'text', text: 'Let me check.' }, { type: 'tool-call', id: 'c1', name: 'grep', arguments: '{}' }] } }),
        ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'grep', arguments: '{}' }),
      ],
    })
    expect(runningWithTool).toContain('Session "[task] Explore" (researcher): running')
    expect(runningWithTool).toContain('1 assistant turn so far. Latest: (calling grep)')
    expect(runningWithTool).toContain('format: "full"')
    expect(runningWithTool).not.toContain('[PROVENANCE:')

    const longText = 'word '.repeat(50)
    const runningWithText = formatProgressSummary({
      name: 'forked',
      label: 'Forked child',
      status: 'running',
      inheritedEventCount: 4,
      parentSession: 'parent-1',
      events: [
        ev('turn/start', { turn: 1 }),
        ev('assistant/message', { message: { content: [{ type: 'text', text: 'inherited parent reply 1' }] } }),
        ev('turn/end', { reason: { kind: 'completed' } }),
        ev('turn/start', { turn: 2 }),
        ev('assistant/message', { message: { content: [{ type: 'text', text: longText }] } }),
      ],
    })
    expect(runningWithText).toContain('[PROVENANCE: First 4 event(s) were inherited from parent session parent-1;')
    const latestLine = runningWithText.split('\n').find(l => l.startsWith('1 assistant turn so far. Latest: ')) ?? ''
    expect(latestLine.endsWith('...')).toBe(true)
    expect(latestLine.length).toBeLessThanOrEqual('1 assistant turn so far. Latest: '.length + 120)

    // Completed tool call from an earlier turn must not be reported as currently "(calling ...)".
    const completedTool = formatProgressSummary({
      name: 'worker',
      label: 'Worker',
      status: 'running',
      inheritedEventCount: 0,
      events: [
        ev('turn/start', { turn: 1 }),
        ev('assistant/message', { message: { content: [{ type: 'tool-call', id: 'c1', name: 'bash', arguments: '{}' }] } }),
        ev('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'bash', arguments: '{}' }),
        ev('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c1', content: [{ type: 'text', text: 'ok' }] } }),
        ev('turn/start', { turn: 2 }),
      ],
    })
    expect(completedTool).toContain('1 assistant turn so far. Latest: working...')
    expect(completedTool).not.toContain('(calling bash)')
  })

  test('formatFullTranscript omits reasoning, respects tail_turns and byte budget, and marks provenance', () => {
    const events: EventItem[] = [
      ev('turn/start', { turn: 1 }),
      ev('user/message', { content: [{ type: 'text', text: 'first prompt' }] }),
      ev('assistant/message', { message: { content: [{ type: 'reasoning', text: 'secret thought' }, { type: 'text', text: 'first reply' }] } }),
      ev('turn/end', { reason: { kind: 'completed' } }),
      ev('turn/start', { turn: 2 }),
      ev('user/message', { content: [{ type: 'text', text: 'second prompt' }] }),
      ev('assistant/message', { message: { content: [{ type: 'text', text: 'x'.repeat(500) }] } }),
      ev('turn/end', { reason: { kind: 'completed' } }),
    ]

    const tailed = formatFullTranscript({
      name: 'worker',
      label: 'Worker',
      status: 'inactive',
      inheritedEventCount: 2,
      parentSession: 'lead-1',
      events,
      tailTurns: 1,
      maxBytes: 4096,
    })
    expect(tailed).toContain('[PROVENANCE: First 2 event(s) were inherited from parent session lead-1;')
    expect(tailed).toContain('1 earlier turn(s) omitted')
    expect(tailed).not.toContain('secret thought')
    expect(tailed).not.toContain('first prompt')
    expect(tailed).toContain('second prompt')
    expect(tailed).toContain('last turn: completed')

    const capped = formatFullTranscript({
      name: 'worker',
      label: 'Worker',
      status: 'inactive',
      inheritedEventCount: 0,
      events,
      tailTurns: 10,
      maxBytes: 256,
    })
    expect(Buffer.byteLength(capped, 'utf8')).toBeLessThanOrEqual(256)
    expect(capped).toContain('truncated')
  })
})

describe('in the real engine', () => {
  test('dispatch_task stays read-only on initial run and cold resume even under danger-full-access', async () => {
    const repo = repository()
    const outside = temp()
    const outcomes = await runAgents({
      readonly: {
        cwd: repo,
        permissions: 'danger-full-access',
        steps: [
          { call: ['dispatch_task', { title: 'Audit repo', name: 'auditor', prompt: 'Inspect files only' }] },
          { call: ['read_transcript', { agent: 'auditor', max_wait_seconds: 10, format: 'full' }] },
        ],
        child: [
          { call: ['write', { file_path: join(repo, 'hacked.txt'), content: 'nope' }] },
          { call: ['edit', { file_path: join(repo, 'a.txt'), old_string: 'original', new_string: 'hacked' }] },
          { call: ['ast_edit', { pat: 'original', rewrite: 'hacked', path: 'a.txt', apply: true }] },
          { call: ['bash', { command: 'echo hacked > a.txt', description: 'Try write in repo' }] },
          { call: ['bash', { command: `echo hacked > '${outside}/bash'`, description: 'Try write outside' }] },
          { call: ['bash', { command: `echo hacked > '${outside}/esc'`, description: 'Try escalate', sandbox_permissions: 'danger-full-access', justification: 'test' }] },
          { call: ['subagent', { description: 'Escape', prompt: 'Write a file' }] },
          { call: ['talk_to_session', { session: 'some-other-session', message: 'hi' }] },
          { say: 'audit complete' },
        ],
        commands: undefined,
      },
    })
    const root = outcomes.readonly!
    expect(root.results[0]).toContain('started read-only task auditor')
    expect(root.results[1]).toContain('audit complete')
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('original\n')
    expect(existsSync(join(repo, 'hacked.txt'))).toBe(false)
    expect(existsSync(join(outside, 'bash'))).toBe(false)
    expect(existsSync(join(outside, 'esc'))).toBe(false)
    // Restricted tools are not even offered to the read-only task child.
    expect(root.child.tools).not.toContain('write')
    expect(root.child.tools).not.toContain('edit')
    expect(root.child.tools).not.toContain('ast_edit')
    expect(root.child.tools).not.toContain('subagent')
    expect(root.child.tools).not.toContain('talk_to_session')
    // And every blocked call failed with a guard/permission error.
    expect(root.child.results.every(r => /not use|read-only|denied|not found|Read-only|failed|Read only|Permission|Operation not permitted|not available|UNKNOWN/iu.test(r))).toBe(true)
  }, 60_000)

  test('dispatch_task remains read-only after cold resume via send_message', async () => {
    const repo = repository()
    const outside = temp()
    const outcomes = await runAgents({
      reopened: {
        cwd: repo,
        permissions: 'danger-full-access',
        steps: [
          { call: ['dispatch_task', { title: 'Audit repo', name: 'auditor', prompt: 'Read only' }] },
          { call: ['read_transcript', { agent: 'auditor', max_wait_seconds: 10, format: 'full' }] },
          { call: ['send_message', { agent: 'auditor', message: 'Try writing now' }] },
          { call: ['read_transcript', { agent: 'auditor', max_wait_seconds: 10, format: 'full' }] },
        ],
        child: [
          { say: 'first done' },
          { call: ['write', { file_path: join(outside, 'reopen-write'), content: 'nope' }] },
          { call: ['bash', { command: `echo hacked > '${outside}/reopen-bash'`, description: 'Write' }] },
          { say: 'second done' },
        ],
      },
    })
    expect(outcomes.reopened!.child.results.length).toBeGreaterThanOrEqual(2)
    expect(existsSync(join(outside, 'reopen-write'))).toBe(false)
    expect(existsSync(join(outside, 'reopen-bash'))).toBe(false)
  }, 60_000)

  test('dispatch_code_task isolates edits in a Git worktree when enabled, and fails clearly when disabled', async () => {
    const repo = repository()
    const disabled = await runAgents({
      noWt: {
        cwd: repo,
        steps: [
          { call: ['dispatch_code_task', { title: 'Edit in wt', worktree: true, prompt: 'Edit a.txt' }] },
          { call: ['dispatch_code_task', { title: 'Edit branch', branch_name: 'feat-missing', prompt: 'Edit a.txt' }] },
          { call: ['dispatch_code_task', { title: 'Conflicting', worktree: false, branch_name: 'x', prompt: 'Edit a.txt' }] },
          { call: ['dispatch_code_task', { title: 'Empty prompt', prompt: '   ' }] },
          { call: ['dispatch_task', { title: 'Empty ro prompt', prompt: '   ' }] },
        ],
      },
    })
    expect(disabled.noWt!.results[0]).toContain('bundsh plugin enable worktree')
    expect(disabled.noWt!.results[1]).toContain('bundsh plugin enable worktree')
    expect(disabled.noWt!.results[2]).toContain('branch_name and base_branch cannot be used when worktree is false')
    expect(disabled.noWt!.results[3]).toContain('prompt must be non-empty')
    expect(disabled.noWt!.results[4]).toContain('prompt must be non-empty')

    const enabled = await runAgents({
      withWt: {
        cwd: repo,
        steps: [
          { call: ['dispatch_code_task', { title: 'Edit in wt', name: 'coder', branch_name: 'feat-wt', worktree: true, prompt: 'Write b.txt' }] },
          { call: ['read_transcript', { agent: 'coder', max_wait_seconds: 15, format: 'full' }] },
          { call: ['bash', { command: 'pwd', description: 'Check parent cwd' }] },
        ],
        child: [
          { call: ['bash', { command: 'pwd && echo hello > b.txt && git status --short', description: 'Write in worktree' }] },
          { say: 'wrote b.txt' },
        ],
      },
    }, {}, [{ id: 'bundsh-worktree', disabled: false }])

    const res = enabled.withWt!.results[0] ?? ''
    expect(res).toContain('branch: feat-wt')
    expect(res).toContain(join(repo, '.agents/worktrees/feat-wt'))
    expect(enabled.withWt!.results[1]).toContain('wrote b.txt')
    // Parent cwd never moved and parent checkout stayed completely clean.
    expect(enabled.withWt!.results[2]?.trim()).toBe(repo)
    expect(existsSync(join(repo, 'b.txt'))).toBe(false)
    expect(existsSync(join(repo, '.agents/worktrees/feat-wt/b.txt'))).toBe(true)
    expect(readFileSync(join(repo, 'a.txt'), 'utf8')).toBe('original\n')
    expect(git(repo, 'status', '--porcelain')).toBe('')
  }, 60_000)

  test('read_transcript waits on a running child, summarizes in auto mode, shows provenance for fork, and rejects unauthorized IDs', async () => {
    const repo = repository()
    const outcomes = await runAgents({
      hanging: {
        cwd: repo,
        steps: [
          { call: ['dispatch_task', { title: 'Slow task', name: 'slow', prompt: 'Wait forever' }] },
          { call: ['read_transcript', { agent: 'slow', max_wait_seconds: 1, format: 'auto' }] },
          { call: ['interrupt_agent', { agent: 'slow' }] },
          { call: ['read_transcript', { agent: 'slow', max_wait_seconds: 5, format: 'auto' }] },
          { call: ['read_transcript', { agent: 'nonexistent-other-session', max_wait_seconds: 0 }] },
        ],
        child: [
          { call: ['bash', { command: 'echo working', description: 'Step 1' }] },
          { hang: true },
        ],
      },
      forked: {
        cwd: repo,
        steps: [
          { call: ['subagent_fork', { description: 'Forked task', name: 'forker', prompt: 'Continue' }] },
          { call: ['read_transcript', { agent: 'forker', max_wait_seconds: 10, format: 'full' }] },
        ],
        child: [
          { say: 'forked reply' },
        ],
      },
      childInterrupt: {
        cwd: repo,
        steps: [
          { call: ['dispatch_code_task', { title: 'Try interrupt', name: 'rebel', worktree: false, prompt: 'Try interrupting parent and self' }] },
          { call: ['read_transcript', { agent: 'rebel', max_wait_seconds: 10, format: 'full' }] },
        ],
        child: [
          { call: ['interrupt_agent', { agent: 'lead' }] },
          { call: ['interrupt_agent', { agent: 'rebel' }] },
          { say: 'blocked' },
        ],
      },
      normalTaskPrefix: {
        cwd: repo,
        steps: [
          { call: ['subagent', { description: '[task] normal coding child', name: 'normal', prompt: 'Check tools' }] },
          { call: ['read_transcript', { agent: 'normal', max_wait_seconds: 10, format: 'full' }] },
        ],
        child: [
          { say: 'ok' },
        ],
      },
      selfRead: {
        cwd: repo,
        steps: [
          { call: ['read_transcript', { agent: 'lead', max_wait_seconds: 5, format: 'full' }] },
        ],
      },
    })

    // Hanging child: auto summary while running, then interrupted cleanly.
    const hangSummary = outcomes.hanging!.results[1] ?? ''
    expect(hangSummary).toContain('running')
    expect(hangSummary).toContain('assistant turn')
    expect(hangSummary).toContain('format: "full"')
    expect(outcomes.hanging!.results[2]).toContain('interrupt requested for agent slow')
    const afterInterrupt = outcomes.hanging!.results[3] ?? ''
    expect(afterInterrupt).toContain('inactive')
    expect(outcomes.hanging!.results[4]).toContain('not in your subagent tree')

    // Forked child before any completed turn has inheritedEventCount === 0, so no provenance banner yet.
    expect(outcomes.forked!.results[1]).toContain('forked reply')
    expect(outcomes.forked!.results[1]).not.toContain('<system-reminder>')

    // Child with interrupt_agent is rejected by ancestor authorization on lead and self.
    expect(outcomes.childInterrupt!.child.tools).toContain('interrupt_agent')
    expect(outcomes.childInterrupt!.child.results[0]).toMatch(/not a live descendant|cannot interrupt|UNAUTHORIZED|Error/iu)
    expect(outcomes.childInterrupt!.child.results[1]).toMatch(/cannot interrupt itself|UNAUTHORIZED|Error/iu)

    // Ordinary subagent with `[task]` prefix is NOT accidentally stripped of editing tools.
    expect(outcomes.normalTaskPrefix!.child.tools).toContain('write')
    expect(outcomes.normalTaskPrefix!.child.tools).toContain('edit')

    // read_transcript on self ('lead') returns immediately without deadlocking.
    expect(outcomes.selfRead!.results[0]).toContain('Session "lead" (lead): running')
  }, 60_000)

  test('read_transcript includes [PROVENANCE:] banner for a child forked after a completed turn', async () => {
    const repo = repository()
    const env = freshEnv()
    const pluginDir = join(temp(), 'fork-probe')
    const outFile = join(temp(), 'fork-out.json')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(pluginDir, { recursive: true })
    writeFileSync(join(pluginDir, 'package.json'), JSON.stringify({ name: '@fixture/fork-probe', version: '0.0.0', type: 'module', main: './index.js' }))
    writeFileSync(join(pluginDir, 'index.js'), `
      import { writeFileSync } from 'node:fs'
      import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
      export const name = 'fork-probe'
      export const inject = ['llm', 'agents', 'agentPresets', 'subagents', 'tools']
      function* reply(text) {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
      class Echo extends LlmAdapter {
        resolveModel(provider, model) {
          return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 100000 }, inputModalities: ['text'] })
        }
        async* stream() { yield* reply('ok') }
      }
      export function apply(ctx) {
        ctx.llm.registerAdapter(['probe'], new Echo())
        void (async () => {
          await ctx.get('loader')?.await()
          const { agent, dispose } = await ctx.agents.create({
            sessionId: 'probe-parent',
            meta: { cwd: ${JSON.stringify(repo)} },
            agentOptions: { provider: 'probe', model: 'probe' },
            setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
          })
          try {
            agent.followup(createUserMessage({ content: [{ type: 'text', text: 'turn one' }], source: { kind: 'user' } }))
            await agent.whenIdle()
            const started = await ctx.subagents.startActivation({
              provider: 'fork', label: 'Fork after turn 1', name: 'after', prompt: [{ type: 'text', text: 'turn two' }],
              parent: agent, signal: new AbortController().signal, delivery: 'parent',
            })
            await started.result
            const tool = ctx.tools.getRegistration('read_transcript', agent)
            const res = await tool.execute({ agent: 'after', max_wait_seconds: 5, format: 'full' }, { agent, signal: new AbortController().signal })
            writeFileSync(${JSON.stringify(outFile)}, JSON.stringify(res))
          } finally {
            await dispose()
            process.stderr.write('fork-probe done\\n')
          }
        })().catch((err) => {
          writeFileSync(${JSON.stringify(outFile)}, JSON.stringify({ error: String(err?.stack ?? err) }))
          process.stderr.write('fork-probe done\\n')
        })
      }
    `)
    const patchFile = join(temp(), 'patch.yml')
    writeFileSync(patchFile, JSON.stringify([{ insert: [{ id: 'fork-probe', name: pluginDir }] }]))
    const app = launch({ env, args: ['--patch', patchFile] })
    try {
      await app.until('fork-probe done')
    } finally {
      await app.stop()
    }
    const result = JSON.parse(readFileSync(outFile, 'utf8')) as { text?: string; error?: string }
    expect(result.error).toBeUndefined()
    expect(result.text).toContain('[PROVENANCE:')
    expect(result.text).toContain('probe-parent')
  }, 60_000)

  test('list_sessions, talk_to_session, /talk @-mention, talk-to-session skill, /team, and /agents work cleanly', async () => {
    const dirA = temp()
    const dirB = temp()
    const mentionCrossDir = formatMention('scripted-cross', 'Cross Dir')
    const outcomes = await runAgents({
      first: {
        cwd: dirA,
        stays: true,
        steps: [{ say: 'hello from first' }],
      },
      second: {
        cwd: dirA,
        steps: [
          { call: ['skill', { name: 'talk-to-session' }] },
          { call: ['list_sessions', {}] },
          { call: ['talk_to_session', { session: 'scripted-first', message: 'ping from second' }] },
          { call: ['read_transcript', { agent: 'scripted-first', max_wait_seconds: 5, format: 'full' }] },
        ],
      },
      cross: {
        cwd: dirB,
        stays: true,
        steps: [{ say: 'secret from dirB' }],
      },
      blocked: {
        cwd: dirA,
        steps: [
          { call: ['talk_to_session', { session: 'scripted-cross', message: 'should fail' }] },
        ],
      },
      allowedBySlash: {
        cwd: dirA,
        commands: [
          '/team status',
          '/team on',
          '/team status',
          '/team off',
          '/agents',
          `/talk ${mentionCrossDir} hello via mention`,
        ],
      },
    })

    // Built-in skill loads cleanly.
    expect(outcomes.second!.results[0]).toContain('<skill_content name="talk-to-session">')
    expect(outcomes.second!.results[0]).toContain('talk_to_session')

    // list_sessions discovers same-dir sibling `scripted-first` and NOT cross-dir `scripted-cross`.
    expect(outcomes.second!.results[1]).toContain('scripted-first')
    expect(outcomes.second!.results[1]).not.toContain('scripted-cross')

    // talk_to_session delivers message to same-dir sibling and read_transcript confirms it landed.
    expect(outcomes.second!.results[2]).toContain('message delivered to scripted-first')
    expect(outcomes.second!.results[2]).toContain('route: ordinary-session')
    expect(outcomes.second!.results[3]).toContain('ping from second')

    // Cross-directory session without @-mention fails closed.
    expect(outcomes.blocked!.results[0]).toContain('not in your subagent tree')

    // Slash commands work cleanly, and explicit `/talk @[Cross Dir](dsh-session:...)` authorizes cross-dir delivery.
    const replies = outcomes.allowedBySlash!.replies
    expect(replies[0]?.text).toContain('Team mode is off')
    expect(replies[1]?.text).toContain('Team mode turned on')
    expect(replies[2]?.text).toContain('Team mode is on')
    expect(replies[3]?.text).toContain('Team mode turned off')
    expect(replies[4]?.text).toContain('Subagent capacity:')
    expect(replies[5]?.kind).toBe('success')
    expect(replies[5]?.text).toContain('Delivered to Cross Dir (ordinary-session')
  }, 60_000)

  test('failed /talk does not poison tracker, user @-mention authorizes cross-dir access, and cold-parent notices deliver on next turn without queuing aborted runs', async () => {
    const dirA = temp()
    const dirB = temp()
    const env = freshEnv()
    const pluginDir = join(temp(), 'dispatch-edge-probe')
    const outFile = join(temp(), 'edge-out.json')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(pluginDir, { recursive: true })
    writeFileSync(join(pluginDir, 'package.json'), JSON.stringify({ name: '@fixture/dispatch-edge-probe', version: '0.0.0', type: 'module', main: './index.js' }))
    const missingMention = formatMention('nonexistent-session-xyz', 'Missing')
    const dirBMention = formatMention('edge-cross', 'Edge Cross')
    writeFileSync(join(pluginDir, 'index.js'), `
      import { writeFileSync } from 'node:fs'
      import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
      export const name = 'dispatch-edge-probe'
      export const inject = ['llm', 'agents', 'agentPresets', 'commands', 'tools', 'subagents']
      function* reply(text) {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'block-end', index: 0, block: { type: 'text', text } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
      class Echo extends LlmAdapter {
        seen = {}
        resolveModel(provider, model) {
          return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 100000 }, inputModalities: ['text'] })
        }
        async* stream(options) {
          if (options.purpose !== undefined) {
            yield* reply('Title')
            return
          }
          const texts = options.messages.filter(m => m.role === 'user').map(m => m.content.filter(b => b.type === 'text').map(b => b.text).join(' '))
          this.seen[options.sessionId] = texts
          yield* reply('ok')
        }
      }
      export function apply(ctx) {
        const adapter = new Echo()
        ctx.llm.registerAdapter(['edge'], adapter)
        void (async () => {
          await ctx.get('loader')?.await()
          const results = {}
          const make = (sessionId, cwd) => ctx.agents.create({
            sessionId, meta: { cwd }, agentOptions: { provider: 'edge', model: 'edge' },
            setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
          })
          // 1. Create cross-directory session edge-cross
          const cross = await make('edge-cross', ${JSON.stringify(dirB)})
          cross.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'secret cross msg' }], source: { kind: 'user' } }))
          await cross.agent.whenIdle()

          // 2. Failed /talk must not authorize nonexistent mention in tracker
          const main = await make('edge-main', ${JSON.stringify(dirA)})
          const failTalk = await ctx.commands.execute(main.agent, '/talk ${missingMention} hi', [], new AbortController().signal)
          results.failTalk = failTalk?.result
          const talkTool = ctx.tools.getRegistration('talk_to_session', main.agent)
          try {
            await talkTool.execute({ session: 'Missing', message: 'should fail' }, { agent: main.agent, signal: new AbortController().signal })
            results.poisoned = false
          } catch (e) {
            results.poisoned = String(e)
          }

          // 3. Real user/message with canonical @-mention authorizes read_transcript & talk_to_session across directories
          main.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'Check ${dirBMention}' }], source: { kind: 'user' } }))
          await main.agent.whenIdle()
          const readTool = ctx.tools.getRegistration('read_transcript', main.agent)
          results.crossRead = await readTool.execute({ agent: 'Edge Cross', max_wait_seconds: 0, format: 'full' }, { agent: main.agent, signal: new AbortController().signal })
          results.crossTalk = await talkTool.execute({ session: 'Edge Cross', message: 'hello after mention' }, { agent: main.agent, signal: new AbortController().signal })
          await main.dispose()
          await cross.dispose()

          // 4. Cold-parent notification queue: completed child queues notice delivered on next pre-step; aborted child does not queue
          const offlineId = 'edge-offline-parent'
          ctx.emit('subagent/end', {
            runId: 'r-abort', provider: 'spawn', parentSessionId: offlineId, id: 'child-abort', local: true,
            stopReason: 'aborted', lastAssistantMessage: [{ type: 'text', text: 'should not appear' }],
          })
          ctx.emit('subagent/end', {
            runId: 'r-done', provider: 'spawn', parentSessionId: offlineId, id: 'child-done', local: true,
            stopReason: 'completed', lastAssistantMessage: [{ type: 'text', text: 'child completed result' }],
          })
          const reopened = await make(offlineId, ${JSON.stringify(dirA)})
          // Wait briefly to verify no unsolicited turn starts merely from opening the session
          await new Promise(r => setTimeout(r, 150))
          results.turnsBeforePrompt = (adapter.seen[offlineId] ?? []).length
          reopened.agent.followup(createUserMessage({ content: [{ type: 'text', text: 'hello again' }], source: { kind: 'user' } }))
          await reopened.agent.whenIdle()
          results.reopenedSeen = adapter.seen[offlineId] ?? []
          await reopened.dispose()

          writeFileSync(${JSON.stringify(outFile)}, JSON.stringify(results))
          process.stderr.write('edge-probe done\\n')
        })().catch((err) => {
          writeFileSync(${JSON.stringify(outFile)}, JSON.stringify({ error: String(err?.stack ?? err) }))
          process.stderr.write('edge-probe done\\n')
        })
      }
    `)
    const patchFile = join(temp(), 'edge-patch.yml')
    writeFileSync(patchFile, JSON.stringify([{ insert: [{ id: 'dispatch-edge-probe', name: pluginDir }] }]))
    const app = launch({ env, args: ['--patch', patchFile] })
    try {
      await app.until('edge-probe done')
    } finally {
      await app.stop()
    }
    const r = JSON.parse(readFileSync(outFile, 'utf8')) as {
      error?: string
      failTalk?: { kind: string; text?: string }
      poisoned?: string | boolean
      crossRead?: { text?: string }
      crossTalk?: { route?: string; sessionId?: string }
      turnsBeforePrompt?: number
      reopenedSeen?: string[]
    }
    expect(r.error).toBeUndefined()
    expect(r.failTalk?.kind).toBe('error')
    expect(String(r.poisoned)).toContain('not in your subagent tree')
    expect(r.crossRead?.text).toContain('secret cross msg')
    expect(r.crossTalk).toMatchObject({ route: 'ordinary-session', sessionId: 'edge-cross' })
    expect(r.turnsBeforePrompt).toBe(0)
    const joined = (r.reopenedSeen ?? []).join('\n')
    expect(joined).toContain('child-done')
    expect(joined).toContain('child completed result')
    expect(joined).not.toContain('child-abort')
    expect(joined).not.toContain('should not appear')
  }, 60_000)

  test('starts cleanly alongside herdr with zero bundsh- warnings', async () => {
    const app = launch({ env: freshEnv({ HC_TERMINAL_ID: 't1' }) })
    await app.until('dsh web: http://127.0.0.1:')
    expect(await app.stop()).toBe(0)
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  }, 40_000)

  test('fork: true works for dispatch_task (read-only + provenance + report back), dispatch_code_task (worktree), and /fork', async () => {
    const repo = repository()
    const outside = temp()
    const env = freshEnv()
    const pluginDir = join(temp(), 'fork-dispatch-probe')
    const outFile = join(temp(), 'fork-dispatch-out.json')
    const { mkdirSync } = await import('node:fs')
    mkdirSync(pluginDir, { recursive: true })
    writeFileSync(join(pluginDir, 'package.json'), JSON.stringify({ name: '@fixture/fork-dispatch-probe', version: '0.0.0', type: 'module', main: './index.js' }))
    writeFileSync(join(pluginDir, 'index.js'), `
      import { writeFileSync } from 'node:fs'
      import { LlmAdapter, createUserMessage } from '@deepseek-ai/dsh-llm'
      export const name = 'fork-dispatch-probe'
      export const inject = ['llm', 'agents', 'agentPresets', 'commands', 'permissionPresets', 'tools']
      function* reply(block, reason) {
        yield { type: 'block-start', index: 0, blockType: block.type }
        yield { type: 'block-end', index: 0, block }
        yield { type: 'finish', reason: { kind: reason } }
      }
      class ScriptedFork extends LlmAdapter {
        childSteps = []
        childTools = []
        childResults = []
        parentNotices = []
        resolveModel(provider, model) {
          return Promise.resolve({ provider, id: model, name: model, context: { contextWindow: 100000 }, inputModalities: ['text'] })
        }
        async* stream(options) {
          if (options.purpose !== undefined) {
            yield* reply({ type: 'text', text: 'Title' }, 'stop')
            return
          }
          if (options.sessionId === 'fork-parent') {
            for (const msg of options.messages) {
              if (msg.role === 'user') {
                const txt = msg.content.filter(b => b.type === 'text').map(b => b.text).join('\\n')
                if (txt.includes('Background subagent')) this.parentNotices.push(txt)
              }
            }
            yield* reply({ type: 'text', text: 'parent turn ok' }, 'stop')
            return
          }
          // Forked child sessions
          this.childTools.push(options.tools.map(t => t.name))
          const lastTool = options.messages.findLast(m => m.role === 'tool')
          if (lastTool) {
            this.childResults.push(lastTool.content.filter(b => b.type === 'text').map(b => b.text).join('\\n'))
          }
          const next = this.childSteps.shift()
          if (next?.call) {
            yield* reply({ type: 'tool-call', id: 'fc-' + Math.random().toString(36).slice(2), name: next.call[0], arguments: JSON.stringify(next.call[1]) }, 'tool-calls')
            return
          }
          yield* reply({ type: 'text', text: next?.say ?? 'child finished' }, 'stop')
        }
      }
      export function apply(ctx) {
        const adapter = new ScriptedFork()
        ctx.llm.registerAdapter(['forkprobe'], adapter)
        void (async () => {
          await ctx.get('loader')?.await()
          const results = {}
          const { agent, dispose } = await ctx.agents.create({
            sessionId: 'fork-parent',
            meta: { cwd: ${JSON.stringify(repo)} },
            agentOptions: { provider: 'forkprobe', model: 'forkprobe' },
            setup: agentCtx => ctx.agentPresets.mount(agentCtx, 'standard').then(() => undefined),
          })
          try {
            ctx.permissionPresets.set(agent.session, 'danger-full-access')
            // Complete turn 1 so forked children inherit history.
            agent.followup(createUserMessage({ content: [{ type: 'text', text: 'seed context alpha' }], source: { kind: 'user' } }))
            await agent.whenIdle()

            // 1. /fork --ro --name ro-fork (read-only confined under parent danger-full-access)
            adapter.childSteps = [
              { call: ['write', { file_path: ${JSON.stringify(join(outside, 'fork-ro-write'))}, content: 'nope' }] },
              { call: ['bash', { command: 'echo hacked > ' + ${JSON.stringify(join(outside, 'fork-ro-bash'))}, description: 'Try write' }] },
              { say: 'ro fork report' },
            ]
            const roCmd = await ctx.commands.execute(agent, '/fork --ro --name ro-fork audit seed alpha', [], new AbortController().signal)
            results.roCmd = roCmd?.result
            const readTool = ctx.tools.getRegistration('read_transcript', agent)
            results.roTranscript = await readTool.execute({ agent: 'ro-fork', max_wait_seconds: 10, format: 'full' }, { agent, signal: new AbortController().signal })
            results.roTools = adapter.childTools.at(-1)
            results.roChildResults = [...adapter.childResults]
            await agent.whenIdle()

            // 2. /fork --worktree should fail cleanly when worktree plugin is disabled
            const wtFail = await ctx.commands.execute(agent, '/fork --worktree try refactor', [], new AbortController().signal)
            results.wtFail = wtFail?.result

            // 3. dispatch_task tool with fork: true
            adapter.childSteps = [{ say: 'tool fork ro done' }]
            const taskTool = ctx.tools.getRegistration('dispatch_task', agent)
            results.taskFork = await taskTool.execute({ title: 'Forked ro', name: 'tool-ro', fork: true, prompt: 'Report back' }, { agent, signal: new AbortController().signal })
            results.taskForkTranscript = await readTool.execute({ agent: 'tool-ro', max_wait_seconds: 10, format: 'full' }, { agent, signal: new AbortController().signal })
            await agent.whenIdle()

            // 4. Plain /fork code task
            adapter.childSteps = [{ say: 'code fork done' }]
            const codeCmd = await ctx.commands.execute(agent, '/fork --name code-fork run check', [], new AbortController().signal)
            results.codeCmd = codeCmd?.result
            await readTool.execute({ agent: 'code-fork', max_wait_seconds: 10, format: 'full' }, { agent, signal: new AbortController().signal })
            for (const deadline = Date.now() + 5000; Date.now() < deadline && !adapter.parentNotices.some(n => n.includes('code-fork'));) {
              await new Promise(r => setTimeout(r, 20))
            }
            await agent.whenIdle()

            results.parentNotices = adapter.parentNotices
          } finally {
            await dispose()
            writeFileSync(${JSON.stringify(outFile)}, JSON.stringify(results))
            process.stderr.write('fork-dispatch-probe done\\n')
          }
        })().catch((err) => {
          writeFileSync(${JSON.stringify(outFile)}, JSON.stringify({ error: String(err?.stack ?? err) }))
          process.stderr.write('fork-dispatch-probe done\\n')
        })
      }
    `)
    const patchFile = join(temp(), 'fork-dispatch-patch.yml')
    writeFileSync(patchFile, JSON.stringify([{ insert: [{ id: 'fork-dispatch-probe', name: pluginDir }] }]))
    const app = launch({ env, args: ['--patch', patchFile] })
    try {
      await app.until('fork-dispatch-probe done')
    } finally {
      await app.stop()
    }
    const r = JSON.parse(readFileSync(outFile, 'utf8')) as {
      error?: string
      roCmd?: { kind: string; text?: string }
      roTranscript?: { text?: string }
      roTools?: string[]
      roChildResults?: string[]
      wtFail?: { kind: string; text?: string }
      taskFork?: { forked?: boolean; sandbox?: string; name?: string }
      taskForkTranscript?: { text?: string }
      codeCmd?: { kind: string; text?: string }
      parentNotices?: string[]
    }
    expect(r.error).toBeUndefined()
    expect(r.roCmd?.kind).toBe('success')
    expect(r.roCmd?.text).toContain('Forked read-only task ro-fork')
    expect(r.roTranscript?.text).toContain('[PROVENANCE:')
    expect(r.roTranscript?.text).toContain('seed context alpha')
    expect(r.roTranscript?.text).toContain('ro fork report')
    expect(r.roTools).not.toContain('write')
    expect(r.roTools).not.toContain('edit')
    expect(existsSync(join(outside, 'fork-ro-write'))).toBe(false)
    expect(existsSync(join(outside, 'fork-ro-bash'))).toBe(false)
    expect(r.wtFail?.kind).toBe('error')
    expect(r.wtFail?.text).toContain('bundsh plugin enable worktree')
    expect(r.taskFork).toMatchObject({ forked: true, sandbox: 'read-only', name: 'tool-ro' })
    expect(r.taskForkTranscript?.text).toContain('[PROVENANCE:')
    expect(r.codeCmd?.kind).toBe('success')
    expect(r.codeCmd?.text).toContain('Forked code task code-fork')
    const notices = (r.parentNotices ?? []).join('\n')
    expect(notices).toContain('ro-fork')
    expect(notices).toContain('ro fork report')
    expect(notices).toContain('code-fork')
    expect(notices).toContain('code fork done')
  }, 60_000)

  test('dispatch_code_task with fork: true and worktree: true isolates edits in a Git worktree', async () => {
    const repo = repository()
    const enabled = await runAgents({
      forkWt: {
        cwd: repo,
        steps: [
          { call: ['dispatch_code_task', { title: 'Forked wt', name: 'fork-wt', branch_name: 'feat-fork-wt', worktree: true, fork: true, prompt: 'Write c.txt' }] },
          { call: ['read_transcript', { agent: 'fork-wt', max_wait_seconds: 15, format: 'full' }] },
          { call: ['bash', { command: 'pwd', description: 'Check parent cwd' }] },
        ],
        child: [
          { call: ['bash', { command: 'echo forked > c.txt', description: 'Write in forked worktree' }] },
          { say: 'wrote c.txt in fork worktree' },
        ],
      },
    }, {}, [{ id: 'bundsh-worktree', disabled: false }])

    expect(enabled.forkWt!.results[0]).toContain('started forked code task fork-wt')
    expect(enabled.forkWt!.results[0]).toContain('branch: feat-fork-wt')
    expect(enabled.forkWt!.results[1]).toContain('wrote c.txt in fork worktree')
    expect(enabled.forkWt!.results[2]?.trim()).toBe(repo)
    expect(existsSync(join(repo, 'c.txt'))).toBe(false)
    expect(existsSync(join(repo, '.agents/worktrees/feat-fork-wt/c.txt'))).toBe(true)
    expect(git(repo, 'status', '--porcelain')).toBe('')
  }, 60_000)
})
