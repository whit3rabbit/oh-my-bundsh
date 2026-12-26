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
  })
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
