/** Uses the committed browser half of SSL inspection in jsdom, with a stand-in for the engine. */
import { afterAll, beforeAll, beforeEach, expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import type { Detail, Exchange, Paused, State } from '../packages/ssl-inspection/src/shared.ts'
import { packages } from './helpers.ts'

type Props = Record<string, unknown>
type Component = (props: Props) => unknown
interface Registration { name: string; key?: string; id?: string; inject?: () => object }

const { JSDOM } = createRequire(join(import.meta.dir, '../upstream/dsh-bun/package.json'))('jsdom')
// The sidebar has a React with a matching React DOM.
const requireReact = createRequire(join(packages, 'sidebar/package.json'))
const names = ['window', 'document', 'HTMLElement', 'Node', 'fetch']
const globals = globalThis as Record<string, unknown>
const before = Object.fromEntries(names.map(name => [name, globals[name]]))
const slots = new Map<string, { options: Registration; component: Component }>()
const selected: string[] = []
let window: Window & typeof globalThis

const idle: State = { running: false, waiting: 0, revision: 1, platform: 'darwin', shell: 'posix', wantedPort: 0, autoStart: false, mode: 'memory', passthrough: [], intercepting: false, interceptingAnswers: false, interceptHosts: [], exchanges: [], whole: true, oldest: 1, queue: [] }
const running: State = {
  ...idle, running: true, port: 5_000, env: { HTTPS_PROXY: 'http://bundsh:word@127.0.0.1:5000' }, browserFlags: '--flags', login: { user: 'bundsh', password: 'word' },
  ca: { mode: 'memory', subject: 'CN=Test', fingerprint: 'AB:CD', notAfter: '2030-01-01T00:00:00.000Z', certificatePath: '/ca.pem', bundlePath: '/bundle.pem' },
}
let state = idle
let details: Record<string, Detail> = {}
let waits: Paused[] = []
let sent: { route: string; body: Record<string, unknown> }[] = []
let refuse: string | undefined
/** What the page copied. Undefined when the browser refuses. */
let clipboard: string[] | undefined = []

beforeAll(() => {
  window = new JSDOM('', { pretendToBeVisual: true, url: 'http://127.0.0.1/' }).window
  Object.assign(globals, { window, document: window.document, HTMLElement: window.HTMLElement, Node: window.Node })
  globals.fetch = async (url: string, init: RequestInit = {}): Promise<Response> => {
    const [route, query] = url.split('/api/bundsh-ssl-inspection/')[1]!.split('?') as [string, string | undefined]
    if (init.method === 'POST') {
      sent.push({ route, body: JSON.parse(String(init.body)) as Record<string, unknown> })
      return refuse === undefined ? Response.json(state) : Response.json({ error: refuse }, { status: 400 })
    }
    if (route === 'detail') return Response.json(details[query!] ?? { error: 'Not kept.' }, { status: details[query!] ? 200 : 404 })
    if (route === 'paused' || route === 'repeat') {
      const paused = waits.find(({ id, at, kind }) => query === (route === 'paused' ? `id=${id}&kind=${kind}` : `id=${id}&at=${at}`))
      return Response.json(paused ?? { error: 'Gone.' }, { status: paused ? 200 : 404 })
    }
    if (query === 'brief=1') return Response.json({ running: state.running, waiting: state.waiting })
    return query === `since=${state.revision}` ? new Response(null, { status: 204 }) : Response.json(state)
  }
  Object.defineProperty(globals.navigator, 'clipboard', { configurable: true, value: { writeText: async (text: string): Promise<void> => {
    if (!clipboard) throw new Error('NotAllowedError')
    clipboard.push(text)
  } } })
  const { createElement: h } = requireReact('react')
  const primitives = {
    Tooltip: ({ children }: Props) => children,
    IconShieldOutlineRegular: () => h('svg'),
    Button: ({ variant: _, size: __, ...rest }: Props) => h('button', { type: 'button', ...rest }),
    Input: (props: Props) => h('input', props),
    Tag: ({ children }: Props) => h('span', null, children),
    Switch: ({ checked, onChange, label, disabled }: Props) => h('button', { role: 'switch', 'aria-checked': checked, 'aria-label': label, disabled, onClick: () => { (onChange as (next: boolean) => void)(!checked) } }),
    SegmentedControl: ({ options, onChange }: Props) => (options as { value: string; label: string }[]).map(({ value, label }) => h('button', { key: value, role: 'tab', onClick: () => { (onChange as (next: string) => void)(value) } }, label)),
    Modal: ({ open, title, children, footer }: Props) => open ? h('div', { role: 'dialog', 'aria-label': title }, children, footer) : null,
  }
  let load: { factory(require: (name: string) => unknown): { apply(ctx: unknown): void } } | undefined
  Object.assign(window, { __ModuleLoader__: { load: (module: typeof load) => { load = module } } })
  new Function('window', readFileSync(join(packages, 'ssl-inspection/lib/client.js'), 'utf8'))(window)
  load!.factory(name => name.startsWith('@deepseek-ai/') ? primitives : requireReact(name)).apply({
    layout: { selectPanel: (id: string) => { selected.push(id) } },
    slots: {
      inject: (_name: string, add: () => void) => { add() },
      register: (options: Registration, component: Component) => { slots.set(options.name, { options, component }) },
    },
  })
})
beforeEach(() => {
  state = idle
  details = {}
  waits = []
  sent = []
  refuse = undefined
  clipboard = []
})
afterAll(() => {
  delete (globals.navigator as { clipboard?: unknown }).clipboard
  for (const [name, old] of Object.entries(before)) {
    if (old === undefined) delete globals[name]
    else globals[name] = old
  }
})

const settle = (ms = 30): Promise<void> => Bun.sleep(ms)
const all = <T extends Element>(selector: string): T[] => [...window.document.querySelectorAll<T>(selector)]
const labelled = <T extends HTMLElement = HTMLButtonElement>(label: string): T => all<T>('[aria-label]').find(element => element.getAttribute('aria-label') === label)!
const button = (text: string): HTMLButtonElement | undefined => all<HTMLButtonElement>('button').find(({ textContent }) => textContent === text)
async function click(element: HTMLElement | undefined): Promise<void> {
  element!.click()
  await settle()
}
async function type(element: HTMLInputElement | HTMLTextAreaElement, value: string): Promise<void> {
  // React listens to the setter of the element itself.
  Object.getOwnPropertyDescriptor(Object.getPrototypeOf(element), 'value')!.set!.call(element, value)
  element.dispatchEvent(new window.Event('input', { bubbles: true }))
  await settle(5)
}
async function choose(label: string, value: string): Promise<void> {
  const select = labelled<HTMLElement>(label) as unknown as HTMLSelectElement
  select.value = value
  select.dispatchEvent(new window.Event('change', { bubbles: true }))
  await settle(5)
}
/** What waits, as the list and the page for one of them have it. */
function pause(...list: Paused[]): Pick<State, 'intercepting' | 'waiting' | 'queue'> {
  waits = list
  return { intercepting: true, waiting: list.length, queue: list.map(({ headers: _, body: __, editable: ___, ...one }) => one) }
}
const row = (id: number, more: Partial<Exchange> = {}): Exchange => ({ id, at: id, protocol: 'https', method: 'GET', host: 'a.example', port: 443, path: `/${id}`, sent: 0, received: 0, state: 'done', status: 200, ...more })
/** The paths in the list. */
const paths = (): (string | null)[] => all('[data-row]').map(({ textContent }) => textContent)
async function shown(slot: string, props: Props, use: () => Promise<void>): Promise<void> {
  const root = requireReact('react-dom/client').createRoot(window.document.body.appendChild(window.document.createElement('div')))
  const { options, component } = slots.get(slot)!
  root.render(requireReact('react').createElement(component, { ...options.inject?.(), ...props }))
  await settle(50)
  try { await use() } finally { root.unmount() }
}
const page = (use: () => Promise<void>): Promise<void> => shown('main', {}, use)

test('is an icon at the foot of the sidebar that says when the proxy is on', async () => {
  const props = { wide: true, usePanelInfo: (select: (info: object) => unknown) => select({ activePanelId: null }) }
  await shown('sidebar.footer.action', props, async () => {
    await click(labelled('SSL inspection'))
    expect(selected).toEqual([slots.get('main')!.options.key!])
  })
  state = { ...running, waiting: 2 }
  await shown('sidebar.footer.action', props, async () => {
    expect(labelled('SSL inspection, 2 paused').textContent).toBe('2')
    expect(all('[role=status]').map(item => item.textContent)).toEqual(['SSL inspection: 2 paused, waiting for you'])
  })
})

test('turns the proxy on only on a click, and shows why it did not work', async () => {
  await page(async () => {
    expect([sent, labelled('Proxy').getAttribute('aria-checked')]).toEqual([[], 'false'])
    refuse = 'Another program uses this port.'
    await click(labelled('Proxy'))
    expect(sent).toEqual([{ route: 'settings', body: { running: true } }])
    expect(all('[role=alert]').map(({ textContent }) => textContent)).toEqual(['Another program uses this port.'])
  })
})

test('turns the proxy on and copies the line for the shell with one click', async () => {
  state = { ...idle, shell: 'fish' }
  await page(async () => {
    expect([sent, clipboard]).toEqual([[], []])
    state = running
    await click(button('Turn on and copy'))
    expect([sent, clipboard]).toEqual([[{ route: 'settings', body: { running: true } }], [` set -gx HTTPS_PROXY 'http://bundsh:word@127.0.0.1:5000'`]])
    expect(window.document.body.textContent).toContain('Copied. Paste it into a terminal')
    // It runs now, so only copying is left.
    await click(button('bash and zsh'))
    await click(button('Copy the line'))
    expect([sent.length, clipboard!.at(-1)]).toEqual([1, ` export HTTPS_PROXY='http://bundsh:word@127.0.0.1:5000'`])
    clipboard = undefined
    await click(button('Copy the line'))
    expect(window.document.body.textContent).toContain('The browser did not allow copying.')
    expect(all('pre').map(({ textContent }) => textContent)).toEqual([` export HTTPS_PROXY='http://bundsh:word@127.0.0.1:5000'`])
  })
})

test('copies nothing when the proxy does not start', async () => {
  await page(async () => {
    refuse = 'Another program uses this port.'
    await click(button('Turn on and copy'))
    expect([clipboard, all('[role=alert]').map(({ textContent }) => textContent)]).toEqual([[], ['Another program uses this port.']])
    expect(window.document.body.textContent).not.toContain('did not allow')
  })
})

test('opens where a request waits, and keeps what was typed during a look at another tab', async () => {
  const paused: Paused = { kind: 'request', id: 7, at: 1, protocol: 'https', host: 'a.example', port: 443, method: 'POST', path: '/v1', headers: [['b', '2']], body: { text: '{}', bytes: 2 }, editable: true }
  const older: Paused = { ...paused, id: 6, headers: [['a', '1']] }
  state = { ...running, ...pause(older, paused), exchanges: [row(7, { at: 1, state: 'open', status: undefined, intercept: 'paused' })] }
  await page(async () => {
    // The oldest is shown until the user chooses another.
    expect(labelled<HTMLInputElement>('Value of a').value).toBe('1')
    expect(all('li [aria-pressed]').map(item => [item.textContent, item.getAttribute('aria-pressed')])).toEqual([['POST a.example/v1', 'true'], ['POST a.example/v1', 'false']])
    await click(all<HTMLButtonElement>('li [aria-pressed]')[1])
    await type(labelled<HTMLInputElement>('Value of b'), '3')
    await click(button('Requests'))
    expect(all('[aria-label="Value of b"]')).toHaveLength(0)
    await click(labelled('Show it: a.example'))
    expect(labelled<HTMLInputElement>('Value of b').value).toBe('3')
  })
})

test('sends only what the user changed in a request that waits, and keeps it while the engine is asked again', async () => {
  const paused: Paused = { kind: 'request', id: 7, at: 1, protocol: 'https', host: 'a.example', port: 443, method: 'POST', path: '/v1?key=[masked]', headers: [['x-token', '[masked]'], ['x-token', '[masked]'], ['b', '2']], body: { text: '{}', bytes: 2 }, editable: true }
  state = { ...running, ...pause(paused) }
  await page(async () => {
    await click(button('Paused (1)'))
    await click(all<HTMLButtonElement>('button').find(element => element.getAttribute('aria-label') === 'Remove x-token'))
    await type(labelled<HTMLInputElement>('Value of b'), '3')
    state = { ...state, revision: 2, ...pause(paused, { ...paused, id: 8 }) }
    await settle(1_200)
    expect(labelled<HTMLInputElement>('Value of b').value).toBe('3')
    refuse = 'This cannot be sent.'
    await click(button('Forward'))
    expect(sent).toEqual([{ route: 'decide', body: { action: 'forward', kind: 'request', id: 7, edit: { headers: [{ name: 'x-token', value: '[masked]', from: 1 }, { name: 'b', value: '3', from: 2 }] } } }])
    // It still waits, with what the user typed.
    expect([labelled<HTMLInputElement>('Value of b').value, all('[role=alert]').length]).toEqual(['3', 1])
    refuse = undefined
    state = { ...state, revision: 3, ...pause({ ...paused, id: 8 }) }
    await click(button('Drop'))
    expect(sent.at(-1)).toEqual({ route: 'decide', body: { action: 'drop', kind: 'request', id: 7 } })
    expect(labelled<HTMLInputElement>('Value of b').value).toBe('2')
    await click(button('Forward'))
    expect(sent.at(-1)!.body).toEqual({ action: 'forward', kind: 'request', id: 8, edit: {} })
  })
})

test('asks before it deletes a key, and tells how to stop trusting it', async () => {
  state = { ...running, mode: 'saved', ca: { ...running.ca!, mode: 'saved' } }
  await page(async () => {
    await click(button('Setup'))
    expect(window.document.body.textContent).toContain(` export HTTPS_PROXY='http://bundsh:word@127.0.0.1:5000'`)
    expect(all('code').map(({ textContent }) => textContent)).toEqual(['bundsh', 'word'])
    for (const [open, yes, route, body] of [
      [labelled('Save the certificate'), 'Delete the saved key', 'settings', { mode: 'memory' }], [button('Replace'), 'Replace', 'ca', { action: 'replace' }], [button('Delete'), 'Delete', 'ca', { action: 'delete' }],
    ] as const) {
      const already = sent.length
      await click(open)
      const dialog = all<HTMLElement>('[role=dialog]')[0]!
      expect([dialog.textContent!.includes('delete-certificate -t -Z ABCD'), sent.length]).toEqual([true, already])
      await click([...dialog.querySelectorAll('button')].find(({ textContent }) => textContent === yes))
      expect(sent.at(-1)).toEqual({ route, body })
      expect(all('[role=dialog]')).toHaveLength(0)
    }
  })
})

test('offers to leave a host alone whose program refuses our certificate, and keeps the others', async () => {
  const failed = { id: 1, at: 1, protocol: 'https' as const, host: 'pinned.example', port: 443, sent: 0, received: 0, state: 'failed' as const, error: 'CERTIFICATE_REJECTED', rejected: true as const }
  state = { ...running, passthrough: ['bank.example'], exchanges: [failed] }
  await page(async () => {
    expect(window.document.body.textContent).toContain('certificate refused')
    await click(button('Do not open up this host'))
    expect(sent).toEqual([{ route: 'settings', body: { passthrough: ['bank.example', 'pinned.example'] } }])
  })
  state = { ...state, passthrough: ['*.example'] }
  await page(async () => { expect(button('Do not open up this host')).toBeUndefined() })
})

test('narrows the list down by words, method and result', async () => {
  state = { ...running, exchanges: [
    row(5, { protocol: 'http', port: 80, method: undefined, path: undefined, status: undefined, passthrough: true }), row(4, { status: 503 }), row(3, { state: 'failed', status: undefined, error: 'ECONNREFUSED', address: '192.0.2.7' }),
    row(2, { method: 'POST', path: '/v1/messages', type: 'application/json', intercept: 'changed' }), row(1),
  ] }
  await page(async () => {
    expect([paths(), all('tbody tr').length]).toEqual([['/4', '/3', '/v1/messages', '/1'], 5])
    for (const [words, expected] of [['json messages', ['/v1/messages']], ['post A.EXAMPLE/v1', ['/v1/messages']], ['192.0.2', ['/3']], ['503', ['/4']], ['messages 503', []]] as const) {
      await type(labelled<HTMLInputElement>('Filter'), words)
      expect([words, paths()]).toEqual([words, [...expected]])
    }
    expect(window.document.body.textContent).toContain('Nothing matches the filter.')
    await type(labelled<HTMLInputElement>('Filter'), '')
    for (const [result, expected] of [['2', ['/v1/messages', '/1']], ['5', ['/4']], ['failed', ['/3']], ['passed', []], ['changed', ['/v1/messages']]] as const) {
      await choose('Result', result)
      expect([result, paths()]).toEqual([result, [...expected]])
    }
    await choose('Method', 'GET')
    expect(paths()).toEqual([])
    // Another tab does not reset it.
    await click(button('Setup'))
    await click(button('Requests'))
    await choose('Result', 'all')
    expect([paths(), window.document.body.textContent!.includes('3 of 5')]).toEqual([['/4', '/3', '/1'], true])
  })
})

test('adds what changed to the list, and draws a long one in parts', async () => {
  state = { ...running, revision: 10, exchanges: Array.from({ length: 1_000 }, (_, index) => row(1_000 - index)) }
  await page(async () => {
    expect([paths().length, paths()[0]]).toEqual([300, '/1000'])
    await click(button('Show more'))
    expect(paths()).toHaveLength(600)
    // The filter looks at all of them, not only at those that are drawn.
    await type(labelled<HTMLInputElement>('Filter'), 'a.example/3')
    expect([paths().length, paths().at(-1)]).toEqual([111, '/3'])
    await type(labelled<HTMLInputElement>('Filter'), '')
    state = { ...state, revision: 11, whole: false, oldest: 2, exchanges: [row(1_001), row(999, { status: 404 })] }
    await settle(1_200)
    expect([paths().slice(0, 3), all('tbody tr')[2]!.textContent!.includes('404'), window.document.body.textContent!.includes('1,000 of 1,000')]).toEqual([['/1001', '/1000', '/999'], true, true])
    state = { ...state, revision: 12, whole: true, exchanges: [row(1_002)] }
    await settle(1_200)
    expect(paths()).toEqual(['/1002'])
  })
})

test('shows what is inside beside the list, for the keyboard too, and copies it as curl', async () => {
  state = { ...running, exchanges: [row(2, { received: 5, address: '192.0.2.7', tls: { version: 'TLSv1.3' } }), row(1, { state: 'open', status: undefined })] }
  details = {
    'id=2&at=2': { method: 'GET', url: "https://a.example/2?q='x'&key=[masked]", requestHeaders: [['host', 'a.example'], ['x-key', '[masked]']], sent: { text: '', bytes: 0 }, responseHeaders: [['content-type', 'text/plain']], received: { text: 'hello', bytes: 5 } },
    'id=1&at=1': { method: 'GET', url: 'https://a.example/1', requestHeaders: [['a', 'b']], sent: { bytes: 3 } },
  }
  await page(async () => {
    await click(all<HTMLElement>('[data-row]')[0])
    const inside = (): string => labelled('Inside the request').textContent!
    expect([inside().includes('x-key[masked]'), inside().includes('hello')]).toEqual([true, false])
    await click(button('Answer'))
    expect(inside()).toContain('hello')
    await click(button('Connection'))
    expect([inside().includes('192.0.2.7'), inside().includes('TLSv1.3')]).toEqual([true, true])
    await click(button('Copy as curl'))
    expect(clipboard).toEqual([`curl -g --compressed -X 'GET' 'https://a.example/2?q='\\''x'\\''&key=[masked]' -H 'x-key: [masked]'`])
    const press = async (key: string): Promise<void> => {
      window.document.activeElement!.dispatchEvent(new window.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
      await settle()
    }
    all<HTMLElement>('[data-row]')[0]!.focus()
    await press('ArrowDown')
    expect([window.document.activeElement!.textContent, inside().includes('https://a.example/1'), button('Copy as curl')]).toEqual(['/1', true, undefined])
    await press('ArrowDown')
    expect(window.document.activeElement!.textContent).toBe('/1')
    await click(button('Answer'))
    expect(inside()).toContain('There is no answer yet')
    await click(button('Close'))
    expect([labelled('Inside the request'), window.document.activeElement!.textContent]).toEqual([undefined, '/1'] as never)
  })
})

test('sends a request again after the user changed it, once, and opens the new one', async () => {
  state = { ...running, exchanges: [row(3)] }
  waits = [{ kind: 'request', id: 3, at: 3, protocol: 'https', host: 'a.example', port: 443, method: 'GET', path: '/3?key=[masked]', headers: [['b', '2']], body: { text: '', bytes: 0 }, editable: true }]
  await page(async () => {
    await click(all<HTMLElement>('[data-row]')[0])
    await click(button('Edit and send again'))
    await type(labelled<HTMLInputElement>('Value of b'), '3')
    // Neither another tab nor Cancel loses it.
    await click(button('Setup'))
    await click(button('Requests'))
    expect(labelled<HTMLInputElement>('Value of b').value).toBe('3')
    await click(button('Cancel'))
    await click(button('Edit and send again'))
    expect([labelled<HTMLInputElement>('Value of b').value, sent]).toEqual(['3', []])
    refuse = 'This cannot be sent.'
    await click(button('Send'))
    expect([labelled<HTMLInputElement>('Value of b').value, all('[role=alert]').map(({ textContent }) => textContent)]).toEqual(['3', ['This cannot be sent.']])
    refuse = undefined
    sent = []
    state = { ...state, revision: 2, opened: 4, exchanges: [row(4, { repeated: true }), row(3)] }
    await click(button('Send'))
    expect(sent).toEqual([{ route: 'send', body: { id: 3, at: 3, edit: { headers: [{ name: 'b', value: '3', from: 0 }] } } }])
    expect([all('[data-row][aria-pressed=true]').map(({ textContent }) => textContent), all('tbody tr')[0]!.textContent!.includes('sent again')]).toEqual([['/4'], true])
    // Without the proxy nothing is kept to send.
    state = { ...state, revision: 3, running: false }
    await settle(1_200)
    expect(button('Edit and send again')).toBeUndefined()
  })
})

test('shows an answer that waits as a form of its own, and sends only what the user changed', async () => {
  const request: Paused = { kind: 'request', id: 5, at: 1, protocol: 'https', host: 'a.example', port: 443, method: 'GET', path: '/v1', headers: [['a', '1']], body: { text: '', bytes: 0 }, editable: true }
  const answer: Paused = { ...request, kind: 'answer', status: 200, headers: [['content-type', 'text/plain']], body: { text: 'hello', bytes: 5 } }
  state = { ...running, ...pause(request) }
  await page(async () => {
    await click(labelled('Pause answers'))
    expect(sent).toEqual([{ route: 'settings', body: { interceptingAnswers: true } }])
    expect(labelled<HTMLInputElement>('Path').value).toBe('/v1')
    // The answer has the same number as the request that the form was for.
    state = { ...state, revision: 2, ...pause(answer), interceptingAnswers: true }
    await click(button('Forward'))
    expect([labelled('Path'), labelled<HTMLInputElement>('Value of content-type').value]).toEqual([undefined, 'text/plain'] as never)
    expect(window.document.body.textContent).toContain('The server has already handled the request.')
    const status = all<HTMLLabelElement>('label').find(({ textContent }) => textContent === 'Status code')!.querySelector('input')!
    await type(status, '5o3')
    await type(labelled<HTMLInputElement>('Body'), 'bye')
    await click(button('Forward'))
    expect(sent.at(-1)).toEqual({ route: 'decide', body: { action: 'forward', kind: 'answer', id: 5, edit: { status: 0, body: 'bye' } } })
    state = { ...state, revision: 3, exchanges: [row(5, { state: 'open', answer: 'paused' }), row(4, { answer: 'changed' })] }
    await settle(1_200)
    await click(button('Requests'))
    expect(all('tbody tr').map(({ textContent }) => /paused|This waits|answer changed/u.exec(textContent!)?.[0])).toEqual(['paused', 'This waits', 'answer changed'])
  })
})
