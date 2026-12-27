import { describe, expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildEffortChoices,
  cycleEffortChoice,
  effectiveEffortOf,
  effortLabelOf,
  parseEffortArg,
  type ReasoningSpec,
} from '../packages/thinking/src/effort.ts'
import {
  indexFromPos,
  magneticDetent,
  tierAlpha,
  tierBurst,
  tierColor,
  tierInk,
  tierLightInk,
  tierMid,
} from '../packages/thinking/src/client/tiers.ts'
import { cycleDefaults } from '../packages/thinking/src/client/shortcut.ts'
import { buildClient } from '../scripts/build-thinking.ts'
import { bundsh, freshEnv, open, packages, runAgents, temp } from './helpers.ts'

const lib = join(packages, 'thinking/lib')
const clientBundle = readFileSync(join(lib, 'client.js'), 'utf8')

const REASONING: ReasoningSpec = {
  efforts: [
    { id: 'low', name: 'Low' },
    { id: 'medium', name: 'Medium' },
    { id: 'high', name: 'High' },
  ],
  defaultEffort: 'medium',
}

describe('effort helpers', () => {
  test('buildEffortChoices handles provider default and off filtering', () => {
    expect(buildEffortChoices(undefined, 'openai')).toEqual([])

    const withDefault = buildEffortChoices(REASONING, 'openai')
    expect(withDefault.map(choice => choice.effort)).toEqual(['low', 'medium', 'high'])

    const withoutDefault = buildEffortChoices({ efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] }, 'openai')
    expect(withoutDefault.map(choice => choice.effort)).toEqual([undefined, 'off', 'high'])
    expect(withoutDefault[0]?.label).toBe('Provider default')

    const deepseek = buildEffortChoices({ efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }], defaultEffort: 'high' }, 'deepseek-official')
    expect(deepseek.map(choice => choice.effort)).toEqual(['high'])

    const deepseekDefaultOff = buildEffortChoices({ efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }], defaultEffort: 'off' }, 'deepseek-account')
    expect(deepseekDefaultOff.map(choice => choice.effort)).toEqual(['off', 'high'])
  })

  test('effectiveEffortOf and effortLabelOf resolve active label', () => {
    const choices = buildEffortChoices(REASONING, 'openai')
    expect(effectiveEffortOf(undefined, REASONING)).toBe('medium')
    expect(effectiveEffortOf('high', REASONING)).toBe('high')
    expect(effortLabelOf(choices, 'high')).toBe('High')
    expect(effortLabelOf(choices, undefined)).toBe('Provider default')
  })

  test('cycleEffortChoice wraps forward, backward, and handles unset', () => {
    const choices = buildEffortChoices(REASONING, 'openai')
    expect(cycleEffortChoice([], undefined)).toBeUndefined()
    expect(cycleEffortChoice(choices, 'high', 1)?.effort).toBe('low')
    expect(cycleEffortChoice(choices, 'low', -1)?.effort).toBe('high')
    expect(cycleEffortChoice(choices, undefined, 1)?.effort).toBe('low')
    expect(cycleEffortChoice(choices, undefined, -1)?.effort).toBe('high')
  })

  test('parseEffortArg handles status, aliases, labels, and invalid values', () => {
    const choices = buildEffortChoices(REASONING, 'openai')
    expect(parseEffortArg('   ', choices, 'medium', 'medium')).toEqual({ kind: 'status' })
    expect(parseEffortArg('next', choices, 'high', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'low' } })
    expect(parseEffortArg('prev', choices, 'low', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'high' } })
    expect(parseEffortArg('default', choices, 'high', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'medium' } })
    expect(parseEffortArg('HIGH', choices, 'medium', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'high' } })
    expect(parseEffortArg('Low', choices, 'medium', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'low' } })
    expect(parseEffortArg('bogus', choices, 'medium', 'medium')).toEqual({ kind: 'invalid', valid: ['low', 'medium', 'high'] })
    const withAuto = [...choices, { key: 'auto', effort: 'auto', label: 'Auto' }]
    expect(parseEffortArg('auto', withAuto, 'high', 'medium')).toMatchObject({ kind: 'select', choice: { effort: 'auto' } })
  })
})

describe('tier palette and detent helpers', () => {
  test('tierColor interpolates across stops and clamps bounds', () => {
    expect(tierColor(-0.5)).toBe('#8a93a3')
    expect(tierColor(0)).toBe('#8a93a3')
    expect(tierColor(0.25)).toBe('#2dd4a7')
    expect(tierColor(0.5)).toBe('#38bdf8')
    expect(tierColor(1)).toBe('#ff5b8c')
    expect(tierColor(1.5)).toBe('#ff5b8c')
    expect(tierColor(0.125)).toMatch(/^#[0-9a-f]{6}$/u)
  })

  test('tierAlpha, tierInk, tierLightInk, tierMid, and tierBurst produce expected values', () => {
    expect(tierAlpha('#ff5b8c', 0.5)).toBe('rgba(255, 91, 140, 0.5)')
    expect(tierInk('#5b8cff')).toMatch(/^#[0-9a-f]{6}$/u)
    expect(tierLightInk('#5b8cff')).toMatch(/^#[0-9a-f]{6}$/u)
    expect(tierMid('#5b8cff')).toMatch(/^#[0-9a-f]{6}$/u)
    expect(tierInk('#5b8cff')).not.toBe(tierLightInk('#5b8cff'))
    expect(tierBurst(0)).toBeCloseTo(0.7, 5)
    expect(tierBurst(1)).toBeCloseTo(1.8, 5)
    expect(tierBurst(2)).toBeCloseTo(1.8, 5)
  })

  test('magneticDetent gently pulls near stops and indexFromPos clamps', () => {
    expect(magneticDetent(-1, 5)).toBe(0)
    expect(magneticDetent(2, 5)).toBe(1)
    expect(magneticDetent(0.52, 5)).toBeCloseTo(0.511, 5)
    expect(magneticDetent(0.37, 5)).toBe(0.37)
    expect(indexFromPos(0, 1)).toBe(0)
    expect(indexFromPos(-0.2, 4)).toBe(0)
    expect(indexFromPos(0.5, 5)).toBe(2)
    expect(indexFromPos(1.5, 4)).toBe(3)
  })
})

// The engine throws on a default that it refuses, on any platform, and then nothing of the browser half works.
test('the engine accepts the default shortcut on every platform', async () => {
  // Through a variable: the submodule has its own type check.
  const source = join(import.meta.dir, '../upstream/dsh-bun/packages/client/shortcuts/src')
  const { isWebBindingAllowed, normalizeBinding } = await import(join(source, 'binding.ts'))
  const { bindingIssue } = await import(join(source, 'configuration.ts'))
  for (const [profile, binding] of Object.entries(cycleDefaults)) {
    const [runtime, platform] = profile.split(':')
    const keys = normalizeBinding(binding, platform)
    expect([profile, bindingIssue(keys, runtime, platform)]).toEqual([profile, null])
    if (runtime === 'web') expect([profile, isWebBindingAllowed(keys, platform)]).toEqual([profile, true])
  }
})

describe('in the real engine', () => {
  test.concurrent('/effort inspects, changes, cycles, resets, and validates thinking effort', async () => {
    const outcomes = await runAgents({
      withReasoning: {
        cwd: temp(),
        reasoning: REASONING,
        steps: [{ say: 'ok' }, { say: 'ok' }, { say: 'ok' }],
        commands: [
          '/effort',
          '/effort high',
          { send: 'First' },
          '/effort next',
          { send: 'Second' },
          '/effort default',
          '/effort bogus',
          { send: 'Third' },
        ],
      },
      withoutReasoning: {
        cwd: temp(),
        commands: ['/effort high'],
      },
    })

    const withReasoning = outcomes.withReasoning!
    expect(withReasoning.replies[0]).toMatchObject({ kind: 'success', text: expect.stringContaining('Medium') })
    expect(withReasoning.replies[0]?.text).toContain('low, medium, high')
    expect(withReasoning.replies[1]).toMatchObject({ kind: 'success', text: expect.stringContaining('High') })
    expect(withReasoning.replies[2]).toMatchObject({ kind: 'success', text: expect.stringContaining('Low') })
    expect(withReasoning.replies[3]).toMatchObject({ kind: 'success', text: expect.stringContaining('Medium') })
    expect(withReasoning.replies[4]).toMatchObject({ kind: 'error', text: expect.stringContaining('Unknown effort "bogus"') })
    expect(withReasoning.efforts).toEqual(['high', 'low', 'medium'])

    const withoutReasoning = outcomes.withoutReasoning!
    expect(withoutReasoning.replies[0]).toMatchObject({
      kind: 'error',
      text: expect.stringContaining('does not advertise thinking effort levels'),
    })
  }, 60_000)

  test.concurrent('the Web UI loads the plugin alongside ModelSelect and removes it when disabled', async () => {
    await open(freshEnv(), async (page, get) => {
      expect(page).toContain('@deepseek-ai/dsh-client-ui-model-selection')
      const [, url] = /"id":"@bundsh\/thinking","url":"([^"]+)"/u.exec(page) ?? []
      expect(url).toBeTruthy()
      const served = await (await get(`/${url}`)).text()
      expect(served.startsWith(clientBundle)).toBe(true)
    })

    const disabledEnv = freshEnv()
    expect((await bundsh(disabledEnv, 'plugin', 'disable', 'thinking')).code).toBe(0)
    await open(disabledEnv, async (page) => {
      expect(page).toContain('@deepseek-ai/dsh-client-ui-model-selection')
      expect(page).not.toContain('@bundsh/thinking')
    })
  }, 60_000)
})

describe('what is committed', () => {
  test('lib is the build of the current source', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) {
        throw new Error(`lib/${name} is out of date. Run: bun scripts/build-thinking.ts`)
      }
    }
  }, 60_000)
})
