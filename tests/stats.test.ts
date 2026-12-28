/** The Statistics tab, which `session-info` turns on. What runs here has no browser: what the tab shows is checked by hand. */
import { expect, test } from 'bun:test'
import { apply } from '../packages/session-info/src/statistics.ts'
import { bundsh, freshEnv, open } from './helpers.ts'

const TAB = '@deepseek-ai/dsh-experimental-client-ui-stats'

test.concurrent('the page loads the tab, and the engine serves its code', async () => {
  await open(freshEnv(), async (page, get) => {
    const [, url] = new RegExp(`"id":"${TAB}","url":"([^"]+)"`, 'u').exec(page) ?? []
    const response = await get(`/${url}`)
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('view.stats')
  })
}, 40_000)

test.concurrent('leaves the page when Session info is turned off', async () => {
  const env = freshEnv()
  expect((await bundsh(env, 'plugin', 'disable', 'session-info')).code).toBe(0)
  await open(env, async (page) => {
    expect(page).toContain('@deepseek-ai/dsh-client-ui-conversation')
    expect(page).not.toContain(TAB)
  })
}, 40_000)

test('a tab that the engine cannot load leaves no entry, and only a warning', async () => {
  const store: Record<string, unknown> = {}
  const warnings: string[] = []
  const loader = {
    store,
    create: async () => { store.tab = {}; return 'tab' },
    resolve: () => ({}),
    remove: (id: string) => { delete store[id] },
  }
  const ctx = { loader, effect: (run: () => Promise<unknown>) => run(), logger: { warn: (text: string) => warnings.push(text) } }
  await apply(ctx as unknown as Parameters<typeof apply>[0])
  expect(store).toEqual({})
  expect(warnings).toEqual([expect.stringContaining(`cannot load ${TAB}`)])
  // The package may also be missing altogether.
  loader.create = async () => { throw new Error('not found') }
  await apply(ctx as unknown as Parameters<typeof apply>[0])
  expect(warnings[1]).toContain('not found')
})
