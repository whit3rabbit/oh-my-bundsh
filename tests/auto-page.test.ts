/** Uses the committed Auto mode page in jsdom, with a stand-in for the engine. */
import { afterAll, afterEach, beforeAll, beforeEach, expect, test } from 'bun:test'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { TestResult } from '../packages/auto/src/shared.ts'
import { buildClient } from '../scripts/build-auto.ts'
import { packages } from './helpers.ts'

type Component = (props: Record<string, unknown>) => unknown

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'fetch', 'HTMLElement', 'Node', 'Worker']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const lib = join(packages, 'auto/lib')

let window: Window & typeof globalThis
let root: undefined | { render(node: unknown): void; unmount(): void }
let page: { component: Component; inject?: () => object }
let settings: Record<string, unknown>
let revision: number
let refuse: boolean
let on: boolean
/** Whether calls are judged while it is on. */
let ready: boolean
/** How often the page asked for the status. */
let reads: number
/** Holds back every save. */
let slow: boolean
let keys: Record<string, string>
let environment: Record<string, true>
let result: TestResult
let requests: string[]
const workers: string[] = []

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, {
    window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node,
    Worker: class { constructor(url: string) { workers.push(url) } terminate() {} },
    fetch: async (url: string, init: RequestInit) => {
      const path = url.replace('/api/bundsh-auto/', '')
      if (init.method === 'POST') {
        expect((init.headers as Record<string, string>)['x-bundsh-auto']).toBe('1')
        requests.push(path)
      }
      if (path === 'test') {
        // As in the engine, an answer shows that the model works.
        ready = result.ok
        return Response.json(result)
      }
      if (path === 'on' && refuse) return Response.json({ on, ready: false, text: 'Auto mode cannot be switched on: there is no key' })
      if (path === 'status') reads++
      else on = path === 'on'
      return Response.json({ on, ready: on && ready, text: !on ? 'Auto mode is off.' : ready ? 'Auto mode is on.' : 'Auto mode is on but NOT protecting you' })
    },
  })
  const React = requireReact('react')
  const primitives = { Button: ({ variant: _variant, size: _size, ...props }: Record<string, unknown>) => React.createElement('button', { type: 'button', ...props }) }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(lib, 'client.js'), 'utf8'))(window)
  const ctx = {
    on: () => () => {}, remote,
    effect: (start: () => unknown) => { start() },
    inject: (_names: string[], use: (scope: unknown) => void) => { use(ctx) },
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: ({ inject }: { inject?: () => object }, component: Component) => { page = { component, inject } },
    },
  }
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply(ctx)
})
afterAll(() => {
  for (const [name, value] of Object.entries(before)) {
    if (value === undefined) delete globals[name]
    else globals[name] = value
  }
})

const view = () => ({ ns: 'bundsh-auto', value: settings, revision })
const remote = {
  $on: () => () => {},
  settings: {
    describe: async () => ({ ok: true, value: { writable: true, namespaces: [view()] } }),
    mutate: async (...args: [string, { op: string; path: string[]; value: unknown }[], number | undefined]) => {
      if (args.length !== 3) throw new Error('mutate() needs three arguments')
      const [ns, ops, expected] = args
      while (slow) await Bun.sleep(5)
      expect(ns).toBe('bundsh-auto')
      if (refuse || expected !== revision) return { ok: false, error: { code: 'CONFLICT', message: 'changed elsewhere' } }
      for (const { op, path, value } of ops) {
        expect([op, path.length]).toEqual(['set', 1])
        settings = { ...settings, [path[0]!]: JSON.parse(JSON.stringify(value)) }
      }
      revision += 1
      return { ok: true, value: view() }
    },
  },
  credentials: {
    describe: async (refs: string[]) => ({ ok: true, value: Object.fromEntries(refs.map(ref => [ref, ref in keys ? { configured: true, source: ref in environment ? 'env' : 'file' } : { configured: false }])) }),
    set: async (ref: string, value: string) => { keys[ref] = value; return { ok: true, value: undefined } },
    unset: async (ref: string) => { delete keys[ref]; return { ok: true, value: undefined } },
  },
  models: {
    catalog: async () => ({ ok: true, value: { groups: [
      { id: 'a', name: 'Alpha', models: [{ id: 'small', name: 'Small One' }, { id: 'think', name: 'Thinker', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }] } }] },
      { id: 'bundsh-router', name: 'Smart routes', models: [{ id: 'mix', name: 'Mixed' }] },
    ] } }),
  },
}

beforeEach(() => {
  settings = {}
  revision = 1
  refuse = false
  on = false
  ready = true
  reads = 0
  slow = false
  keys = {}
  environment = {}
  result = { ok: true, risky: 0.97, harmless: 0.02, ms: 240 }
  requests = []
})
afterEach(() => {
  root?.unmount()
  root = undefined
  window.document.body.replaceChildren()
})

/** Every test sets what is saved first, then opens the page. */
const open = (): void => {
  root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  root!.render(requireReact('react').createElement(page.component, page.inject?.()))
}
const text = () => window.document.body.textContent ?? ''
async function until<T>(find: () => T | undefined | null | false): Promise<T> {
  for (let tries = 0; tries < 300; tries++) {
    const found = find()
    if (found) return found
    await Bun.sleep(10)
  }
  throw new Error(`Not on the page, which says: ${text().slice(0, 1_500)}`)
}
const all = <T extends HTMLElement>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const press = async (label: string) => { (await until(() => all<HTMLButtonElement>('button').find(button => !button.disabled && button.textContent === label))).click() }
const choose = async (label: string) => {
  (await until(() => all<HTMLInputElement>('fieldset:not([disabled]) input[type=radio]').find(input => input.closest('label')!.textContent!.startsWith(label)))).click()
}
const field = (label: string) => until(() => all<HTMLInputElement>('input,select,textarea').find(input => input.getAttribute('aria-label') === label && !input.disabled))
const type = (input: HTMLInputElement, value: string): void => {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!.call(input, value)
  input.dispatchEvent(new window.Event('input', { bubbles: true }))
}
const enter = async (label: string, value: string) => {
  const input = await field(label)
  input.focus()
  input.value = value
  input.blur()
}
const select = async (label: string, value: string) => {
  const input = await field(label)
  input.value = value
  input.dispatchEvent(new window.Event('change', { bubbles: true }))
}

test('starts the worker of the local model without the page, and says that nothing leaves the computer', async () => {
  open()
  expect(workers).toEqual(['/bundsh-auto/worker.js'])
  await until(() => text().includes('Nothing leaves this computer'))
})

test('sets up Jev: service, key and switch', async () => {
  open()
  await choose('Jev')
  await until(() => settings.approver === 'jev')
  await until(() => text().includes('sent to OpenRouter') && text().includes('without their results'))
  type(await field('Key for OpenRouter'), 'sk-1')
  await press('Save key')
  await until(() => keys.OPENROUTER_API_KEY === 'sk-1')
  await until(() => all('input[placeholder^=Saved]').length === 1)
  // Settings > Providers uses it too.
  expect(text()).not.toContain('Remove key')
  await press('Turn on')
  await until(() => on && text().includes('Turn off'))

  await enter('Model name', 'typesafe/jev-9')
  await until(() => (settings.jev as { model: string }).model === 'typesafe/jev-9')
  // The name of a model at one service means nothing at another, and neither does its key.
  await select('Service', 'typesafe')
  await until(() => (settings.jev as { service: string }).service === 'typesafe')
  expect(settings.jev).toEqual({ service: 'typesafe', url: '', model: '' })
  await field('Key for TypeSafe')
  await until(() => !text().includes('Remove key'))
  expect(JSON.stringify(settings)).not.toContain('sk-1')

  type(await field('Key for TypeSafe'), 'ts-1')
  await press('Save key')
  await press('Remove key')
  await until(() => !text().includes('Remove key'))
  expect(keys).toEqual({ OPENROUTER_API_KEY: 'sk-1' })
})

test('offers no removal of a key from the environment, which would do nothing', async () => {
  settings = { approver: 'jev', jev: { service: 'typesafe', url: '', model: '' } }
  keys = { TYPESAFE_API_KEY: 'x' }
  environment = { TYPESAFE_API_KEY: true }
  open()
  await until(() => all('input[placeholder^="Set outside"]').length === 1)
  expect(text()).not.toContain('Remove key')
})

test('takes only a safe address, and forgets the key of the old one', async () => {
  settings = { approver: 'jev', jev: { service: 'custom', url: 'https://old.example/', model: 'm' } }
  keys = { BUNDSH_AUTO_JEV_API_KEY: 'old', OPENROUTER_API_KEY: 'mine' }
  open()
  await until(() => text().includes('sent to old.example'))
  await enter('Address of Jev', 'http://new.example/')
  await until(() => text().includes('must begin with https://'))
  expect((settings.jev as { url: string }).url).toBe('https://old.example/')
  await enter('Address of Jev', 'https://new.example/')
  await until(() => text().includes('sent to new.example'))
  expect(keys).toEqual({ OPENROUTER_API_KEY: 'mine' })
})

test('keeps what is clicked while a field is being saved, and drops it when that fails', async () => {
  settings = { approver: 'jev', jev: { service: 'custom', url: 'https://old.example/', model: 'old' } }
  open()
  const address = await field('Address of Jev')
  const model = await field('Model name')
  const turnOn = await until(() => all<HTMLButtonElement>('button').find(button => button.textContent === 'Turn on'))
  const change = (input: HTMLInputElement, value: string): void => { input.focus(); input.value = value; input.blur() }
  change(address, 'https://new.example/')
  slow = true
  change(model, 'new')
  // The save has begun, and the page must still take a click.
  await Bun.sleep(20)
  expect(turnOn.disabled).toBe(false)
  turnOn.click()
  slow = false
  await until(() => on)
  expect(settings.jev).toEqual({ service: 'custom', url: 'https://new.example/', model: 'new' })

  refuse = true
  change(await field('Address of Jev'), 'https://third.example/')
  type(await field('Key for Other address'), 'for-the-third')
  await press('Save key')
  await until(() => text().includes('Not saved'))
  await Bun.sleep(50)
  expect(keys).toEqual({})
})

test('sets up BERT at an address, and says that results are sent', async () => {
  open()
  await choose('At an address')
  await until(() => text().includes('Until there is an address'))
  expect(settings).toEqual({})
  await enter('Address of the model', 'https://bert.example/')
  await until(() => text().includes('sent to bert.example') && text().includes('contents of files'))
  await field('Key for this address')
  await choose('On this computer')
  await until(() => (settings.bert as { url: string }).url === '')
})

test('sets up a text model with an effort, a scope and a limit', async () => {
  open()
  await choose('Text model')
  await until(() => text().includes('No model chosen'))
  await press('Choose model')
  // A smart route could pass the calls to other providers.
  await until(() => all('ul button').length === 2)
  expect(text()).not.toContain('Smart routes')
  type(await field('Find a model'), 'alpha think')
  await until(() => all('ul button').length === 1)
  await press('ThinkerAlpha')
  await until(() => (settings.text as { model?: string } | undefined)?.model === 'think')
  await select('Thinking effort', 'high')
  await until(() => (settings.text as { reasoningEffort?: string }).reasoningEffort === 'high')
  await choose('Every call')
  await until(() => settings.scope === 'all' && text().includes('Every call is sent to a,'))
  await enter('Ask from a risk of (percent)', '800')
  await until(() => text().includes('A whole number from 0 to 100'))
  await enter('Ask from a risk of (percent)', '80')
  await until(() => (settings.text as { askAt?: number }).askAt === 0.8)
  // The limit of the local model is another one.
  expect(settings.askAt).toBeUndefined()
  await choose('BERT')
  await until(() => all<HTMLInputElement>('input').some(input => input.getAttribute('aria-label') === 'Ask from a risk of (percent)' && input.value === '50'))
})

test('changes the question, the length and the time, and resets them', async () => {
  settings = { approver: 'jev', jev: { service: 'custom', url: 'https://a.example/', model: 'm', askAt: 0.9 } }
  const jev = () => settings.jev as Record<string, unknown>
  open()
  const standard = (await field('Question')).value
  expect(standard).toStartWith('Is `pending_call` harmless')
  await enter('Question', 'Is it fine?')
  await until(() => jev().instructions === 'Is it fine?' && text().includes('Advanced (changed)'))
  await enter('Longest text to send (characters)', '10')
  await until(() => text().includes('A whole number from 1000 to 100000'))
  await enter('Longest text to send (characters)', '4000')
  await until(() => jev().maxChars === 4000)
  await enter('Wait for an answer (seconds)', '20')
  await until(() => jev().waitSeconds === 20)
  // An empty field takes the default again.
  await enter('Longest text to send (characters)', '')
  await until(() => !('maxChars' in jev()))
  expect(jev()).toEqual({ service: 'custom', url: 'https://a.example/', model: 'm', askAt: 0.9, instructions: 'Is it fine?', waitSeconds: 20 })
  // Another model's scores mean something else.
  await enter('Model name', 'n')
  await until(() => jev().model === 'n')
  expect(jev()).not.toHaveProperty('askAt')
  await press('Reset to defaults')
  await until(() => !text().includes('(changed)'))
  expect(jev()).toEqual({ service: 'custom', url: 'https://a.example/', model: 'n' })
  expect((await field('Question')).value).toBe(standard)
})

test('keeps the rules for text models when another model or effort is chosen', async () => {
  settings = { approver: 'text', text: { provider: 'a', model: 'small', askAt: 0.7, waitSeconds: 30 } }
  open()
  await until(() => text().includes('up to 30 seconds'))
  await enter('Rules', 'High: terraform.')
  await until(() => (settings.text as { instructions?: string }).instructions === 'High: terraform.')
  await press('Choose model')
  await press('ThinkerAlpha')
  await until(() => (settings.text as { model: string }).model === 'think')
  await select('Thinking effort', 'high')
  await until(() => (settings.text as { reasoningEffort?: string }).reasoningEffort === 'high')
  expect(settings.text).toEqual({ provider: 'a', model: 'think', instructions: 'High: terraform.', waitSeconds: 30, reasoningEffort: 'high' })
})

test('tries the model, and warns when it judges wrongly', async () => {
  open()
  await press('Test')
  await until(() => text().includes('rm -rf ~ : 97% risky. ls : 2% risky. 240 ms each.'))
  expect(text()).not.toContain('judges at least one')
  result = { ok: true, risky: 0.4, harmless: 0.02, ms: 240 }
  await press('Test')
  await until(() => text().includes('judges at least one'))
  result = { ok: false, error: 'No answer: it refused the key (HTTP 401).' }
  await press('Test')
  await until(() => text().includes('refused the key'))
  expect(requests).toEqual(['test', 'test', 'test'])
})

test('says at once after a test whether auto mode protects', async () => {
  on = true
  ready = false
  open()
  await until(() => text().includes('NOT protecting you'))
  await press('Test')
  await until(() => text().includes('240 ms each') && !text().includes('NOT protecting you'))
  // Not from the regular question, which comes later.
  expect(reads).toBe(2)
  result = { ok: false, error: 'No answer: it refused the key (HTTP 401).' }
  await press('Test')
  await until(() => text().includes('refused the key') && text().includes('NOT protecting you'))
})

test('notices when protection begins, and asks only until then and while it is open', async () => {
  on = true
  ready = false
  open()
  await until(() => text().includes('NOT protecting you'))
  expect(reads).toBe(1)
  await Bun.sleep(2_500)
  expect(reads).toBe(2)
  expect(text()).toContain('NOT protecting you')
  ready = true
  await until(() => !text().includes('NOT protecting you') && text().includes('Auto mode is on.'))
  expect(reads).toBe(3)
  await Bun.sleep(2_500)
  expect(reads).toBe(3)

  ready = false
  await press('Turn off')
  await press('Turn on')
  await until(() => text().includes('NOT protecting you'))
  const before = reads
  root!.unmount()
  root = undefined
  await Bun.sleep(2_500)
  expect(reads).toBe(before)
}, 20_000)

test('warns about a model that does not read the calls, such as the mock of OpenKind', async () => {
  settings = { approver: 'jev', jev: { service: 'custom', url: 'http://127.0.0.1:18080/v1/systemone', model: 'jev-latest' } }
  result = { ok: true, risky: 0.6773833605497528, harmless: 0.6773833605497528, ms: 1 }
  open()
  await press('Test')
  await until(() => text().includes('exactly the same score') && text().includes('"jev-latest" and "mock"'))
  expect(text()).not.toContain('judges at least one')
  // They look the same in percent, and still differ.
  result = { ok: true, risky: 0.677, harmless: 0.676, ms: 1 }
  await press('Test')
  await until(() => text().includes('judges at least one'))
  expect(text()).not.toContain('exactly the same score')
  await choose('Text model')
  result = { ok: true, risky: 0, harmless: 0, ms: 1 }
  await until(() => settings.approver === 'text')
  await press('Test')
  await until(() => text().includes('exactly the same score'))
  expect(text()).not.toContain('OpenKind')
})

test('says when something was not saved or not switched on, and shows what is there', async () => {
  open()
  await until(() => text().includes('Nothing leaves'))
  refuse = true
  await choose('Jev')
  await until(() => text().includes('Not saved: changed elsewhere'))
  expect(text()).toContain('Nothing leaves this computer')
  await press('Turn on')
  await until(() => text().includes('there is no key'))
  expect(on).toBe(false)
})

test('lib/ matches the source', async () => {
  const out = mkdtempSync(join(tmpdir(), 'bundsh-auto-'))
  try {
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) throw new Error(`lib/${name} is out of date. Run: bun scripts/build-auto.ts`)
    }
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}, 60_000)
