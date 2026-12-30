/** When a session deserves a notification, the committed page code in jsdom with a stand-in for the browser's notifications, and the real engine. */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { Watcher, type Status } from '../packages/notify/src/watcher.ts'
import { buildClient } from '../scripts/build-notify.ts'
import { freshEnv, open, packages, temp } from './helpers.ts'

const lib = join(packages, 'notify/lib')
const approval = (key: string): Status => ({ running: true, pendingInteraction: { key, kind: 'approval' } })
const working: Status = { running: true }
const ended: Status = { running: false, completionUnread: true }
/** Longer than any tab waits. */
const SOON = 1_500

describe('a session', () => {
  beforeEach(() => { jest.useFakeTimers() })
  afterEach(() => { jest.useRealTimers() })

  /** One tab. `log` holds what it showed and took back. */
  function tab(first: Record<string, Status> = {}) {
    const log: string[] = []
    const told: string[] = []
    const state = { viewing: '', shows: true, onTell: (_id: string) => {} }
    const watcher = new Watcher<string>(new Map(Object.entries(first)), {
      viewing: id => id === state.viewing,
      isChild: id => id.startsWith('child'),
      show: (id, reason) => {
        if (!state.shows) return undefined
        log.push(`${id}: ${reason}`)
        return () => { log.push(`${id} closed`) }
      },
      tell: (id) => { told.push(id); state.onTell(id) },
    })
    return { log, told, state, watcher, become: (next: Record<string, Status>) => { watcher.update(new Map(Object.entries(next))) } }
  }

  test('is reported when it finishes or fails, once', () => {
    const { log, become } = tab()
    become({ a: working, b: working })
    become({ a: ended, b: { ...ended, completionFailed: true } })
    expect(log).toEqual([])
    jest.advanceTimersByTime(SOON)
    expect(log.sort()).toEqual(['a: Finished', 'b: Failed'])
    become({ a: { ...ended }, b: { ...ended, completionFailed: true } })
    jest.advanceTimersByTime(60_000)
    expect(log).toHaveLength(2)
  })

  test('is reported whichever comes first, the end of its work or the unread mark', () => {
    const { log, become } = tab({ a: working })
    become({ a: { running: true, completionUnread: true } })
    become({ a: ended })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual(['a: Finished'])
    become({ a: { running: true } })
    become({ a: { running: false } })
    become({ a: ended })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual(['a: Finished', 'a closed', 'a: Finished'])
  })

  test('is reported for each kind of request, and taken back once that is answered', () => {
    for (const [kind, reason] of [['approval', 'Needs your approval'], ['question', 'Has a question'], ['plan-review', 'Has a plan to review'], ['constructor', 'Needs you']] as const) {
      const { log, become } = tab({ a: working })
      become({ a: { running: true, pendingInteraction: { key: '1', kind } } })
      jest.advanceTimersByTime(SOON)
      become({ a: working })
      expect(log).toEqual([`a: ${reason}`, 'a closed'])
    }
  })

  test('is reported again for the next request', () => {
    const { log, become } = tab({ a: working })
    become({ a: approval('1') })
    jest.advanceTimersByTime(SOON)
    become({ a: approval('2') })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual(['a: Needs your approval', 'a closed', 'a: Needs your approval'])
  })

  test('is not reported when something else answered at once, or it went on with a queued message', () => {
    const { log, become } = tab({ a: working, b: working })
    become({ a: approval('1'), b: ended })
    become({ a: working, b: { running: true, completionUnread: true } })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual([])
  })

  test('is reported once at its final end, also while an earlier end is still unread', () => {
    const { log, become } = tab({ a: working, b: working, c: working })
    const again: Status = { running: true, completionUnread: true }
    const failed: Status = { ...ended, completionFailed: true }
    // The status of c never says that it rested in between.
    become({ a: ended, b: ended, c: again })
    become({ a: again, b: ended, c: again })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual(['b: Finished'])
    become({ a: again, b: again, c: again })
    jest.advanceTimersByTime(60_000)
    expect(log).toEqual(['b: Finished', 'b closed'])
    log.length = 0
    become({ a: ended, b: failed, c: ended })
    jest.advanceTimersByTime(60_000)
    expect(log.sort()).toEqual(['a: Finished', 'b: Failed', 'c: Finished'])
  })

  test('is not reported when the user saw the final end, although an earlier one was unread', () => {
    const { log, state, become } = tab({ a: working })
    become({ a: { running: true, completionUnread: true } })
    jest.advanceTimersByTime(SOON)
    state.viewing = 'a'
    become({ a: ended })
    state.viewing = ''
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual([])
  })

  test('is not reported while the user looks at it, nor when they leave or mark it as unread later', () => {
    const { log, told, state, become } = tab({ a: working })
    state.viewing = 'a'
    become({ a: approval('1') })
    expect(told).toEqual(['a'])
    become({ a: working })
    become({ a: { running: false } })
    state.viewing = ''
    become({ a: ended })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual([])
  })

  test('is not reported for what was so before the page opened, or was never running', () => {
    const { log, become } = tab({ a: ended, b: approval('1'), c: { running: false } })
    become({ a: { ...ended }, b: approval('1'), c: ended })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual([])
  })

  test('that is a child agent is reported only when it needs an answer', () => {
    const { log, become } = tab({ child1: working, child2: working })
    become({ child1: ended, child2: approval('1') })
    jest.advanceTimersByTime(SOON)
    expect(log).toEqual(['child2: Needs your approval'])
  })

  test('is taken back when it is read, deleted, or the plugin stops, and nothing comes after that', () => {
    const { log, watcher, become } = tab({ a: working, b: working, c: working, d: working })
    become({ a: ended, b: ended, c: ended, d: working })
    jest.advanceTimersByTime(SOON)
    log.length = 0
    become({ a: { running: false }, c: ended, d: approval('1') })
    // Each waited for a random time, so they were shown, and are closed, in any order.
    expect(log.sort()).toEqual(['a closed', 'b closed'])
    watcher.stop()
    jest.advanceTimersByTime(SOON)
    expect(log.sort()).toEqual(['a closed', 'b closed', 'c closed'])
  })

  test('is reported by one of several tabs, and by none while the user looks at it in one', () => {
    const tabs = [tab({ a: working }), tab({ a: working }), tab({ a: working })]
    for (const from of tabs) from.state.onTell = (id) => { for (const to of tabs) if (to !== from) to.watcher.told(id) }
    // The keys of requests are counted in each tab, so they do not agree.
    tabs.forEach(({ become }, index) => { become({ a: approval(`approval:${index}`) }) })
    jest.advanceTimersByTime(SOON)
    expect(tabs.flatMap(({ log }) => log)).toEqual(['a: Needs your approval'])

    for (const { become } of tabs) become({ a: working })
    jest.advanceTimersByTime(5_000)
    for (const { log } of tabs) log.length = 0
    tabs[1]!.state.viewing = 'a'
    for (const { become } of tabs) become({ a: approval('next') })
    jest.advanceTimersByTime(SOON)
    expect(tabs.flatMap(({ log }) => log)).toEqual([])
  })

  test('is not hidden from other tabs by one that cannot show it', () => {
    const { told, state, become } = tab({ a: working })
    state.shows = false
    become({ a: ended })
    jest.advanceTimersByTime(SOON)
    expect(told).toEqual([])
  })
})

describe('in the page', () => {
  const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
  // The sidebar has a React with a matching React DOM.
  const requireReact = createRequire(join(packages, 'sidebar/package.json'))
  const globals = globalThis as Record<string, unknown>
  const names = ['window', 'document', 'localStorage', 'Notification', 'BroadcastChannel', 'HTMLElement', 'Node']
  const before = Object.fromEntries(names.map(name => [name, globals[name]]))

  interface Shown { title: string; options: { body: string; tag: string; silent: boolean }; onclick?: () => void; closed: boolean }
  let window: Window & typeof globalThis
  let plugin: { inject: string[]; apply(ctx: unknown): void }
  let shown: Shown[]
  let asked: number
  let answer: string
  let broken: boolean
  let opened: unknown[]
  let statuses: Map<string, Status>
  let changed: () => void
  let stops: (() => void)[]

  class FakeNotification {
    static permission = 'default'
    static requestPermission = async () => { asked++; return FakeNotification.permission = answer }
    closed = false
    constructor(readonly title: string, readonly options: Shown['options']) {
      if (broken) throw new TypeError('Illegal constructor')
      shown.push(this as Shown)
    }
    close() { this.closed = true }
  }

  beforeAll(() => {
    window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
    Object.defineProperty(window, 'isSecureContext', { value: true, writable: true })
    Object.assign(globals, {
      window, document: window.document, localStorage: window.localStorage, HTMLElement: window.HTMLElement, Node: window.Node,
      BroadcastChannel: class { postMessage() {} close() {} },
    })
    const React = requireReact('react')
    const Switch = ({ checked, label, disabled, onChange }: { checked: boolean; label: string; disabled?: boolean; onChange(next: boolean): void }) =>
      React.createElement('button', { 'aria-label': label, 'aria-checked': checked, disabled, onClick: () => { onChange(!checked) } })
    Object.assign(window, { __ModuleLoader__: { load: (module: { factory(require: (name: string) => unknown): typeof plugin }) => { plugin = module.factory(name => name.startsWith('@deepseek-ai/') ? { Switch } : requireReact(name)) } } })
    new Function('window', readFileSync(join(lib, 'client.js'), 'utf8'))(window)
  })
  afterAll(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete globals[name]
      else globals[name] = value
    }
  })

  beforeEach(() => {
    ;[shown, asked, answer, broken, opened, stops] = [[], 0, 'granted', false, [], []]
    FakeNotification.permission = 'default'
    globals.Notification = FakeNotification
    window.localStorage.clear()
    statuses = new Map([['a', working]])
    const rows: Record<string, object> = { a: { displayTitle: 'Fix the cart', retainedBy: {} }, child: { displayTitle: 'Helper', origin: 'subagent', retainedBy: {} } }
    plugin.apply({
      effect: (run: () => () => void) => { stops.push(run()) },
      slots: {
        inject: (_name: string, add: () => void) => { add() },
        register: ({ name }: { name: string }, component: () => unknown) => {
          expect(name).toBe('settings.general.group.notifications.item')
          const root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
          root.render(requireReact('react').createElement(component))
          stops.push(() => { root.unmount() })
        },
      },
      sessions: { list: { getSnapshot: () => ({ byId: rows }) }, subagentAddress: (id: string) => id === 'child' ? { parent: 'a', id } : undefined },
      uiSession: { sessionStatus: { getSnapshot: () => statuses, subscribe: (listener: () => void) => { changed = listener; return () => { changed = () => {} } } } },
      uiWorkspace: { openSession: (target: unknown) => { opened.push(target) } },
    })
  })
  afterEach(() => {
    for (const stop of stops) stop()
    window.document.body.replaceChildren()
  })

  const control = (label = 'System notifications') => window.document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)
  const text = () => window.document.body.textContent
  async function until(done: () => unknown): Promise<void> {
    const deadline = Date.now() + 3_000
    while (!done()) {
      if (Date.now() > deadline) throw new Error(`Never happened: ${done}\n${text()}`)
      await Bun.sleep(5)
    }
  }
  async function turnOn(): Promise<void> {
    await until(control)
    control()!.click()
    await until(() => control()!.getAttribute('aria-checked') === 'true')
    shown.length = 0
  }
  const become = (next: Record<string, Status>): void => { statuses = new Map(Object.entries(next)); changed() }

  test('nothing is asked or shown before the user switches it on', async () => {
    await until(control)
    expect(control()!.getAttribute('aria-checked')).toBe('false')
    // Allowed for this address, perhaps by an earlier program on this port, is not switched on.
    FakeNotification.permission = 'granted'
    become({ a: ended })
    await Bun.sleep(SOON)
    expect([asked, shown.length]).toEqual([0, 0])
  })

  test('the switch asks the browser, and shows one as a proof', async () => {
    await until(control)
    control()!.click()
    await until(() => shown.length)
    expect([asked, shown[0]!.title]).toEqual([1, 'Notifications are on'])
    await until(() => control('Notification sound'))
    control()!.click()
    await until(() => !control('Notification sound'))
    become({ a: ended })
    await Bun.sleep(SOON)
    expect(shown).toHaveLength(1)
  })

  test('it says why it cannot, and stays off', async () => {
    await until(control)
    answer = 'denied'
    control()!.click()
    await until(() => text()?.includes('Blocked for this address'))
    expect(control()!.getAttribute('aria-checked')).toBe('false')
  })

  test('it stays off in a browser that refuses to show one', async () => {
    await until(control)
    broken = true
    control()!.click()
    await until(() => text()?.includes('cannot show them from a page'))
    expect(control()!.getAttribute('aria-checked')).toBe('false')
  })

  test('a notification holds only the reason and the title, and a click opens the session', async () => {
    await turnOn()
    control('Notification sound')!.click()
    become({ a: { ...working, pendingInteraction: { key: '1', kind: 'approval', toolName: 'bash', reason: 'rm secret' } as Status['pendingInteraction'] } })
    await until(() => shown.length)
    expect(shown[0]).toMatchObject({ title: 'Needs your approval', options: { body: 'Fix the cart', tag: 'bundsh-notify:a', silent: true } })
    expect(JSON.stringify(shown[0])).not.toMatch(/bash|secret/u)
    shown[0]!.onclick!()
    expect(opened).toEqual(['a'])
    expect(shown[0]!.closed).toBe(true)
  })

  test('one of a child agent opens it with its parent', async () => {
    await turnOn()
    become({ a: working, child: approval('1') })
    await until(() => shown.length)
    shown[0]!.onclick!()
    expect(opened).toEqual([{ parent: 'a', id: 'child' }])
  })
})

describe('in the real engine', () => {
  test('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const url = /"id":"@bundsh\/notify","url":"([^"]+)"/u.exec(page)?.[1]
      expect(url).toBeDefined()
      const served = await (await get(`/${url}`)).text()
      expect(served.startsWith(readFileSync(join(lib, 'client.js'), 'utf8').trimEnd().slice(0, 1_000))).toBe(true)
    })
  }, 60_000)

  test('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
