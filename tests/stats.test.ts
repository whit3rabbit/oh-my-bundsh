/** What runs here has no browser: what the tab shows is checked by hand. */
import { expect, test } from 'bun:test'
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

test.concurrent('turned off, it leaves the page', async () => {
  const env = freshEnv()
  expect((await bundsh(env, 'plugin', 'disable', 'stats')).code).toBe(0)
  await open(env, async (page) => {
    expect(page).toContain('@deepseek-ai/dsh-client-ui-conversation')
    expect(page).not.toContain(TAB)
  })
}, 40_000)
