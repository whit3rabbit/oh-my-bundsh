import { describe, expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { ConfigStore, type ConfigSettingsRemote } from '../packages/model-switch/src/client/config-store.ts'
import { filterModelGroups } from '../packages/model-switch/src/client/picker-filter.ts'
import { isQuestionCarrier, planReviewOf } from '../packages/model-switch/src/client/plan-review.ts'
import { formatContextWindow, formatModelLabel, PLAN_EXECUTION_ROUTE, SESSION_LABELS_ROUTE } from '../packages/model-switch/src/label.ts'
import { mergeAgentOptions } from '../packages/model-switch/src/merge.ts'
import {
  AUXILIARY_NS,
  DEFAULT_MODEL_NS,
  MODEL_SWITCH_NS,
  resolveCustomSelection,
  resolveRuntimeConfig,
  sameModelSelection,
} from '../packages/model-switch/src/shared.ts'
import { installPlanModelRouting, PlanExecutions } from '../packages/model-switch/src/plan-routing.ts'
import { PlanPriorRegistry } from '../packages/model-switch/src/session-labels.ts'
import { buildClient } from '../scripts/build-model-switch.ts'
import { bundsh, freshEnv, launch, open, packages, temp } from './helpers.ts'

const lib = join(packages, 'model-switch/lib')

describe('shared config helpers', () => {
  test('unwraps volatile config values and trims selections', () => {
    const resolved = resolveRuntimeConfig({
      subagent: { get: () => ({ mode: 'custom' as const, selection: { provider: ' openai ', model: ' gpt-5 ', reasoningEffort: ' high ' } }) },
      planning: { mode: 'custom', selection: { provider: 'anthropic', model: '  ' } },
      planExecute: { mode: 'follow-main' },
    })
    expect(resolveCustomSelection(resolved.subagent)).toEqual({
      provider: 'openai',
      model: 'gpt-5',
      reasoningEffort: 'high',
    })
    expect(resolveCustomSelection(resolved.planning)).toBeUndefined()
    expect(resolveCustomSelection(resolved.planExecute)).toBeUndefined()
  })

  test('sameModelSelection compares provider, model, and effort', () => {
    expect(sameModelSelection({ provider: 'a', model: 'b' }, { provider: 'a', model: 'b' })).toBe(true)
    expect(sameModelSelection({ provider: 'a', model: 'b', reasoningEffort: 'low' }, { provider: 'a', model: 'b' })).toBe(false)
    expect(sameModelSelection(undefined, { provider: 'a', model: 'b' })).toBe(false)
  })
})

describe('mergeAgentOptions', () => {
  test('applies custom route when caller omits provider and model', () => {
    const merged = mergeAgentOptions(undefined, { provider: 'p', model: 'm', reasoningEffort: 'high' })
    expect(merged.provider).toBe('p')
    expect(merged.model).toBe('m')
    expect(String(merged.reasoningEffort)).toBe('high')
  })

  test('leaves explicit caller route untouched and does not leak reasoningEffort', () => {
    const requested = { provider: 'other', model: 'other-model' }
    expect(mergeAgentOptions(requested, { provider: 'p', model: 'm', reasoningEffort: 'high' }))
      .toBe(requested)
  })
})

describe('labels and picker helpers', () => {
  test('formats context windows and model labels', () => {
    expect(formatContextWindow(512)).toBe('512')
    expect(formatContextWindow(128_000)).toBe('128K')
    expect(formatContextWindow(1_000_000)).toBe('1M')
    expect(formatContextWindow(1_500_000)).toBe('1.5M')
    expect(formatModelLabel({ modelName: 'Claude Sonnet 4', contextWindow: 200_000, effortName: 'High' }))
      .toBe('Claude Sonnet 4 200K High')
  })

  test('filters catalog groups by provider, model, and description', () => {
    const groups = [
      { id: 'openai', name: 'OpenAI', models: [{ id: 'gpt-5', name: 'GPT-5', description: 'Reasoning' }] },
      { id: 'anthropic', name: 'Anthropic', models: [{ id: 'claude-4', name: 'Claude 4', description: 'Coding' }] },
    ]
    expect(filterModelGroups(groups, 'openai').map(g => g.id)).toEqual(['openai'])
    expect(filterModelGroups(groups, 'coding').map(g => g.id)).toEqual(['anthropic'])
    expect(filterModelGroups(groups, 'nope')).toEqual([])
  })
})

describe('plan review narrowing', () => {
  test('narrows valid plan review carriers and ignores generic questions', () => {
    const carrier = {
      kind: 'plan-review',
      key: 'k1',
      sessionId: 's1',
      questions: [{
        id: 'plan-review',
        question: 'Approve?',
        detail: '# Plan\n\nSteps',
        options: [{ label: 'Approve' }, { label: 'Keep planning' }],
        intent: { kind: 'plan-review', approve: 'Approve' },
      }],
      answer: async () => {},
      dismiss: async () => {},
    }
    expect(isQuestionCarrier(carrier)).toBe(true)
    expect(planReviewOf(carrier.questions)).toMatchObject({
      id: 'plan-review',
      plan: '# Plan\n\nSteps',
      approve: { label: 'Approve' },
      decline: { label: 'Keep planning' },
    })
    expect(planReviewOf([{ id: 'q', question: 'Pick one', options: [{ label: 'A' }] }])).toBeUndefined()
  })
})

describe('ConfigStore', () => {
  test('reads and updates bundsh-model-switch, agent-default-model, and auxiliary-model', async () => {
    const calls: string[] = []
    const namespaces = new Map<string, { ns: string; value: Record<string, unknown>; revision: number }>([
      [MODEL_SWITCH_NS, { ns: MODEL_SWITCH_NS, value: { subagent: { mode: 'follow-main' } }, revision: 1 }],
      [DEFAULT_MODEL_NS, { ns: DEFAULT_MODEL_NS, value: { provider: 'p', model: 'm1' }, revision: 2 }],
      [AUXILIARY_NS, { ns: AUXILIARY_NS, value: { model: 'automatic' }, revision: 3 }],
    ])
    const remote: ConfigSettingsRemote = {
      settings: {
        async describe() {
          return {
            ok: true,
            value: {
              writable: true,
              namespaces: [...namespaces.values()] as never,
            },
          }
        },
        async update(ns, patch, rev) {
          calls.push(`update:${ns}:${rev}`)
          const cur = namespaces.get(ns)!
          const next = { ns, value: { ...cur.value, ...patch }, revision: cur.revision + 1 }
          namespaces.set(ns, next)
          return { ok: true, value: next as never }
        },
        async mutate(ns, ops, rev) {
          calls.push(`mutate:${ns}:${rev}:${ops.map(op => `${op.op}:${op.path.join('.')}`).join(',')}`)
          const cur = namespaces.get(ns)!
          const value = { ...cur.value }
          for (const op of ops) {
            if (op.op === 'set') value[op.path[0]!] = op.value
            else delete value[op.path[0]!]
          }
          const next = { ns, value, revision: cur.revision + 1 }
          namespaces.set(ns, next)
          return { ok: true, value: next as never }
        },
      },
    }

    const store = new ConfigStore(remote)
    await store.refresh()
    expect(store.getSnapshot()).toMatchObject({
      status: 'ready',
      hasMainDefault: true,
      hasAuxiliary: true,
      mainDefault: { provider: 'p', model: 'm1' },
      auxiliary: { mode: 'follow-main' },
    })

    await store.saveRoute('planning', { mode: 'custom', selection: { provider: 'p', model: 'plan', reasoningEffort: 'high' } })
    await store.saveRoute('planning', { mode: 'custom', selection: { provider: 'p', model: 'plan' } })
    await store.saveMainDefault({ provider: 'p', model: 'm2', reasoningEffort: 'high' })
    await store.saveAuxiliary({ mode: 'custom', selection: { provider: 'p', model: 'aux' } })
    await store.saveAuxiliary({ mode: 'follow-main' })

    expect(calls).toEqual([
      `mutate:${MODEL_SWITCH_NS}:1:set:planning`,
      `mutate:${MODEL_SWITCH_NS}:2:set:planning`,
      `mutate:${DEFAULT_MODEL_NS}:2:set:provider,set:model,set:reasoningEffort`,
      `mutate:${AUXILIARY_NS}:3:set:model,unset:reasoningEffort`,
      `mutate:${AUXILIARY_NS}:4:set:model,unset:reasoningEffort`,
    ])
    expect(store.getSnapshot().value.planning).toEqual({ mode: 'custom', selection: { provider: 'p', model: 'plan' } })
    expect(store.getSnapshot().auxiliary).toEqual({ mode: 'follow-main' })
  })
})

describe('committed browser build', () => {
  test('lib/client.js matches the current source', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) {
        throw new Error(`lib/${name} is out of date. Run: bun scripts/build-model-switch.ts`)
      }
    }
  }, 60_000)
})

describe('in the real engine', () => {
  test.concurrent('loads in the Web UI, serves session-labels, and leaves when disabled', async () => {
    const env = freshEnv()
    await open(env, async (page, get) => {
      const [, url] = /"id":"@bundsh\/model-switch","url":"([^"]+)"/u.exec(page) ?? []
      expect(url).toBeTruthy()
      expect(await (await get(`/${url}`)).text()).toContain('bundsh-model-switch')

      const labelsGet = await get(SESSION_LABELS_ROUTE)
      expect(labelsGet.status).toBe(200)
      expect(await labelsGet.json()).toEqual({ ok: true, value: {}, planPrior: {} })

      const labelsPost = await fetch(new URL(SESSION_LABELS_ROUTE, labelsGet.url), { method: 'POST' })
      expect([401, 405]).toContain(labelsPost.status)
    })

    expect((await bundsh(env, 'plugin', 'disable', 'model-switch')).code).toBe(0)
    await open(env, async (page) => {
      expect(page).not.toContain('@bundsh/model-switch')
    })
  }, 60_000)

  test.concurrent('routes subagents and planning mode through configured models', async () => {
    const env = freshEnv()
    const plugin = join(env.BUNDSH_HOME as string, 'profiles/bundsh/node_modules/@fixture/model-switch-probe')
    mkdirSync(plugin, { recursive: true })
    copyFileSync(join(import.meta.dir, 'fixtures/model-switch-probe.js'), join(plugin, 'index.js'))
    writeFileSync(join(plugin, 'package.json'), '{ "name": "@fixture/model-switch-probe", "version": "0.0.0", "type": "module", "main": "./index.js" }')

    const files = temp()
    const output = join(files, 'out.json')
    const patch = join(files, 'patch.yml')
    writeFileSync(patch, JSON.stringify([
      {
        id: MODEL_SWITCH_NS,
        config: {
          subagent: { mode: 'custom', selection: { provider: 'probe', model: 'sub-custom', reasoningEffort: 'high' } },
          planning: { mode: 'custom', selection: { provider: 'probe', model: 'plan-custom' } },
        },
      },
      { insert: [{ id: 'model-switch-probe', name: '@fixture/model-switch-probe', config: { cwd: temp(), output, answers: files } }] },
    ]))

    const app = launch({ env, args: ['--patch', patch] })
    try {
      await app.until('dsh web: http')
      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(url, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const post = (body: unknown, headers: Record<string, string> = { cookie }): Promise<Response> => fetch(new URL(PLAN_EXECUTION_ROUTE, url), {
        method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body),
      })
      // What the review panel does: name the model, then answer the review.
      const approveWith = async (sessionId: string, model: string): Promise<void> => {
        await app.until(`probe asks about ${sessionId}`)
        expect((await post({ sessionId, selection: { provider: 'probe', model } }, {})).status).toBe(401)
        expect((await post({ sessionId, selection: { provider: 'nobody', model } })).status).toBe(400)
        // An answer that did not arrive: the session goes on planning with its model.
        expect((await post({ sessionId, selection: { provider: 'probe', model: 'lost' } })).status).toBe(200)
        expect((await post({ sessionId, selection: null })).status).toBe(200)
        expect(await (await post({ sessionId, selection: { provider: 'probe', model } })).json()).toEqual({ ok: true })
        writeFileSync(join(files, sessionId), '')
      }
      await approveWith('probe-other', 'exec-custom')
      await approveWith('probe-same', 'plan-custom')
      await approveWith('probe-picked', 'exec-custom')
      await app.until('model-switch probe finished')
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)

    const result = JSON.parse(readFileSync(output, 'utf8')) as {
      error?: string
      settingsNamespaces: string[]
      defaultChildId: string
      explicitChildId: string
      defaultModel: unknown
      calls: { sessionId: string; provider: string; model: string; reasoningEffort?: string }[]
    }
    if (result.error) throw new Error(result.error)

    expect(result.settingsNamespaces).toContain(MODEL_SWITCH_NS)

    const defaultChildCall = result.calls.find(c => c.sessionId === result.defaultChildId)
    expect(defaultChildCall).toMatchObject({ provider: 'probe', model: 'sub-custom', reasoningEffort: 'high' })

    const explicitChildCall = result.calls.find(c => c.sessionId === result.explicitChildId)
    expect(explicitChildCall).toMatchObject({ provider: 'probe', model: 'explicit-model' })
    expect(explicitChildCall?.reasoningEffort).not.toBe('high')

    const mainCalls = result.calls.filter(c => c.sessionId === 'probe-main')
    expect(mainCalls.map(c => c.model)).toEqual(['plan-custom', 'main-model'])

    // The planning turn, the two steps that carry out the plan, and the next message.
    const modelsOf = (id: string): string[] => result.calls.filter(c => c.sessionId === id).map(c => c.model)
    expect(modelsOf('probe-other')).toEqual(['plan-custom', 'exec-custom', 'exec-custom', 'main-model'])
    expect(modelsOf('probe-same')).toEqual(['plan-custom', 'plan-custom', 'plan-custom', 'main-model'])
    // The user picked a model while the plan was carried out.
    expect(modelsOf('probe-picked')).toEqual(['plan-custom', 'exec-custom', 'picked', 'picked'])
    // A model for one plan never becomes the default of new sessions.
    expect(JSON.stringify(result.defaultModel ?? null)).not.toContain('custom')
  }, 60_000)
})

test('a planning model that is gone leaves the session on its own model', async () => {
  const plan = async (gone: boolean): Promise<{ selected: string[]; current: string; prior: boolean }> => {
    const listeners = new Map<string, (...args: unknown[]) => void>()
    const selected: string[] = []
    let current = { provider: 'p', model: 'main' }
    const session = { id: 's', header: { id: 's' } }
    const agent = { session, model: { current: () => current, select: (next: typeof current) => { current = next; selected.push(next.model) } } }
    const services: Record<string, unknown> = {
      agents: { get: () => agent, list: () => [agent] },
      // The provider is still there. Only the model went.
      llm: { listProviders: () => [{ id: 'p' }], resolveCallConfig: () => gone ? Promise.reject(new Error('UNKNOWN_MODEL')) : Promise.resolve({}) },
    }
    const ctx = { get: (name: string) => services[name], on: (name: string, listener: (...args: unknown[]) => void) => { listeners.set(name, listener) }, logger: { warn: () => {} } } as never
    const priors = new PlanPriorRegistry()
    installPlanModelRouting(ctx, () => ({ provider: 'p', model: 'plan' }), priors, new PlanExecutions(ctx, priors))
    listeners.get('session/event')!(session, { type: 'plan/mode', data: { active: true } })
    await Bun.sleep(5)
    return { selected, current: current.model, prior: priors.has('s') }
  }
  expect(await plan(true)).toEqual({ selected: ['plan', 'main'], current: 'main', prior: false })
  expect(await plan(false)).toEqual({ selected: ['plan'], current: 'plan', prior: true })
})
