/** What the model gets as its system prompt, with the real engine. tests/system-prompt-page.test.ts has the settings page. */
import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { DEFAULT_ROUTE, MODEL_LINE, formatDate, render } from '../packages/system-prompt/src/shared.ts'
import { freshEnv, open, runAgents, temp, type Outcome, type Scenario } from './helpers.ts'

const presets = join(import.meta.dir, '../upstream/dsh-bun/packages/bundle/web-app/presets')
const PI = 'You are a coding assistant running inside pi'
const STOCK = MODEL_LINE.replace('{{model}}', 'scripted')

const scenarios = (): Record<string, Scenario> => {
  const cwd = temp()
  return {
    standard: { cwd },
    ptc: { cwd, preset: 'ptc' },
    creator: { cwd, preset: 'cordis' },
    chat: { cwd, preset: 'chat' },
    minimal: { cwd, preset: 'minimal' },
    parent: { cwd, steps: [{ call: ['dispatch_task', { title: 'Look', name: 'looker', prompt: 'Look around' }] }, { call: ['read_transcript', { agent: 'looker', max_wait_seconds: 10 }] }], child: [{ say: 'Looked' }] },
  }
}
const withText = (text: string): object[] => [{ id: 'bundsh-system-prompt', config: { text } }]
/** Each run has folders of its own. */
const prompts = (outcomes: Record<string, Outcome>): Record<string, string> => Object.fromEntries(Object.entries(outcomes).map(([id, { system }]) => [id, system]))

test('nothing changes until a text is saved', async () => {
  const [on, off] = await Promise.all([runAgents(scenarios()), runAgents(scenarios(), {}, [{ id: 'bundsh-system-prompt', disabled: true }])])
  expect(prompts(on)).toEqual(prompts(off))
  expect(on.standard!.system).toStartWith(PI)
  expect(on.standard!.system).toContain(STOCK)
}, 120_000)

test('a text replaces the opener and the model line, and leaves everything else', async () => {
  const before = await runAgents(scenarios())
  const day = formatDate(new Date())
  // `bun test` runs in UTC, and the engine in the zone of the computer, where it can be another day.
  const zone = { TZ: Intl.DateTimeFormat().resolvedOptions().timeZone }
  const outcomes = await runAgents(scenarios(), zone, withText('You are Ada, on {{model}}. Today is {{date}}.\nKeep {{other}}, {{ x }} and {{ as they are.'))
  // The test may run over midnight.
  const text = [day, formatDate(new Date())].map(date => `You are Ada, on scripted. Today is ${date}.\nKeep {{other}}, {{ x }} and {{ as they are.`).find(candidate => outcomes.standard!.system.startsWith(candidate))
  expect(text).toBeDefined()
  /** The default prompt without its first two parts. */
  const rest = (system: string): string => system.slice(system.indexOf(STOCK) + STOCK.length)
  for (const mode of ['standard', 'ptc']) {
    const { system } = outcomes[mode]!
    expect(system).not.toContain(PI)
    expect(system).not.toContain(STOCK)
    expect(rest(before[mode]!.system).length).toBeGreaterThan(500)
    expect(system).toBe(text + rest(before[mode]!.system))
  }
  // Creator says more than the stock line, so that stays.
  expect(outcomes.creator!.system).toStartWith(text!)
  expect(outcomes.creator!.system).toContain('You help the user customize this agent harness itself.')
  // These two modes have a complete prompt of their own.
  for (const mode of ['chat', 'minimal']) expect(outcomes[mode]!.system).toBe(before[mode]!.system)

  expect(before.parent!.child.system).toStartWith(PI)
  expect(outcomes.parent!.child.system).toStartWith(text!)
}, 120_000)

test('an empty text removes the opening', async () => {
  const { standard } = await runAgents({ standard: { cwd: temp() } }, {}, withText(''))
  expect(standard!.system).not.toContain(PI)
  expect(standard!.system).not.toContain(STOCK)
  expect(standard!.system.length).toBeGreaterThan(500)
}, 60_000)

test('the page gets the default of the running engine, after its sign-in', async () => {
  await open(freshEnv(), async (_page, get) => {
    const { text } = await (await get(DEFAULT_ROUTE)).json() as { text: string }
    expect(text).toStartWith(PI)
    expect(text).toEndWith(`\n\n${MODEL_LINE}`)
    const { url } = await get(DEFAULT_ROUTE)
    expect((await fetch(url)).status).toBe(401)
  })
}, 60_000)

test('the stock model line is the one in the modes of the engine', () => {
  for (const mode of ['standard', 'ptc']) expect(readFileSync(join(presets, `${mode}.patch.yml`), 'utf8')).toContain(`prefix: ${MODEL_LINE}\n`)
})

test('placeholders', () => {
  const now = new Date(2026, 0, 5, 23, 59)
  expect(render('{{date}} {{date}} {{model}} {{Date}} {{', 'a$&b', now)).toBe('2026-01-05 (Monday) 2026-01-05 (Monday) a$&b {{Date}} {{')
  expect(render('{{model}}', undefined, now)).toBe('unknown')
  const start = performance.now()
  render('{'.repeat(200_000), 'm', now)
  expect(performance.now() - start).toBeLessThan(200)
})
