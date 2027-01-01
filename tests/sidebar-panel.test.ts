/** The Git rows of the engine's Session panel, with real repositories, the real engine and a real Chrome. */
import { expect, test } from 'bun:test'
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { sessionsByWorktree } from '../packages/sidebar/src/client/changes/worktree-sessions.ts'
import { freshEnv, launch, scripted, temp } from './helpers.ts'

const windows = process.platform === 'win32'

function git(cwd: string, ...args: string[]): string {
  const { stdout, stderr, success } = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.fsmonitor=false', ...args], { cwd })
  if (!success) throw new Error(stderr.toString())
  return stdout.toString().trim()
}

function repository(): string {
  const main = join(temp(), 'demo')
  git(join(main, '..'), 'init', '-q', '-b', 'main', main)
  writeFileSync(join(main, 'a.txt'), 'one\ntwo\n')
  git(main, 'add', '.')
  git(main, 'commit', '-qm', 'one')
  return main
}

const worktree = (main: string, name: string): string => {
  const path = join(main, '.agents/worktrees', name)
  git(main, 'worktree', 'add', '-q', '-b', name, path)
  return path
}

test('a session belongs to the innermost worktree that holds its folder', () => {
  const main = '/work/demo'
  const tree = `${main}/.agents/worktrees/login`
  const session = (id: string, rest: object): { id: string, displayTitle: string } => ({ id, displayTitle: id, ...rest })
  const found = sessionsByWorktree([
    session('main', { cwd: `${main}/src` }),
    session('old', { cwd: tree, updatedAt: 1 }),
    session('new', { cwd: tree, updatedAt: 2 }),
    session('child', { cwd: tree, updatedAt: 9, running: true, origin: 'subagent', parentId: 'main' }),
    session('busy', { cwd: tree, updatedAt: 0, running: true }),
    // It started in the main folder, and works in the worktree now.
    session('moved', { cwd: main, updatedAt: 0, projectionValues: { workingDirectory: `${tree}/src` } }),
    session('beside', { cwd: `${main}-two` }),
    session('blank', { cwd: tree, blank: true }),
    session('aside', { cwd: tree, origin: 'side' }),
    session('archived', { cwd: tree }),
  ], [main, tree], new Set(['archived']))
  expect(Object.fromEntries([...found].map(([path, list]) => [path, list.map(({ id }) => id)]))).toEqual({
    [main]: ['main'],
    [tree]: ['busy', 'new', 'old', 'moved', 'child'],
  })
  expect([...sessionsByWorktree([session('windows', { cwd: 'C:\\Work\\Demo\\src' })], ['C:/Work/demo'], new Set()).keys()]).toEqual(['C:/Work/demo'])
})

/** What the rows show, a line for each. */
const rows = (page: Page): Promise<string[]> => page.locator('[data-session-panel="docked"] [data-session-panel-section="environment"] [data-session-panel-row]')
  .evaluateAll(all => all.map(row => (row as HTMLElement).innerText.replaceAll(/\s*\n\s*/gu, ' | ')))

for (const forge of [false, true]) test.skipIf(windows).concurrent(`the panel shows the branch, the changes and the worktrees once, ${forge ? 'beside the rows of GitHub, GitLab & Gitea' : 'by itself'}`, async () => {
  const main = repository()
  const remote = join(main, '../remote.git')
  git(main, 'init', '-q', '--bare', remote)
  git(main, 'remote', 'add', 'origin', remote)
  const login = worktree(main, 'login')
  git(login, 'push', '-qu', 'origin', 'login')
  writeFileSync(join(login, 'b.txt'), 'b\n')
  git(login, 'add', '.')
  git(login, 'commit', '-qm', 'two')
  writeFileSync(join(login, 'a.txt'), 'one\nTWO\nthree\n')
  writeFileSync(join(login, 'new.txt'), 'new\n')
  const docs = worktree(main, 'docs')
  git(docs, 'merge', '-q', '--no-commit', '--no-ff', 'login')
  for (const name of ['c', 'd', 'e', 'f']) worktree(main, name)
  const env = freshEnv()
  // Not there, so that no sign-in of this computer is used.
  const { args } = scripted(env, { one: { cwd: login, stays: true, steps: [{ say: 'Done.' }] }, two: { cwd: docs, stays: true, steps: [{ say: 'Done.' }] } },
    forge ? [{ id: 'bundsh-git', config: { forge: true } }] : [])
  const app = launch({ env, args, cwd: main })
  const browser = await chromium.launch({
    executablePath: process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
      : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined,
  })
  try {
    await app.until('scripted agents finished')
    const page = await browser.newPage({ viewport: { width: 1600, height: 1000 }, locale: 'en-US', colorScheme: 'light' })
    page.setDefaultTimeout(10_000)
    const errors: string[] = []
    let listings = 0
    page.on('pageerror', error => errors.push(error.message))
    page.on('request', (request) => { if (request.url().includes('git.worktrees')) listings++ })
    await page.goto(/dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!)
    // The first screen of the engine is late on a busy computer.
    await page.getByText('Later', { exact: true }).click({ timeout: 30_000 })
    await page.getByText('Ungrouped', { exact: true }).click()
    const environment = page.locator('[data-session-panel="docked"] [data-session-panel-section="environment"]')
    const branch = environment.locator('[data-session-panel-row]', { hasText: /^(?:login|docs)/u }).first()
    const sessions = page.getByText('Title', { exact: true })
    await sessions.first().click()
    await branch.waitFor()
    const loginAt = (await branch.innerText()).startsWith('login') ? 0 : 1
    if (loginAt === 1) await sessions.nth(1).click()
    await environment.getByText('origin/login').waitFor()
    const look = async (name: string): Promise<void> => { if (process.env.LOOK_OUT) await page.screenshot({ path: join(process.env.LOOK_OUT, `${name}-${forge}.png`) }) }

    // The label of the folder is the engine's. With the other plugin, its rows are there and ours are not.
    await environment.getByText(forge ? /^Local changes/u : 'Changed files: 2').waitFor()
    const first = (await rows(page)).slice(1)
    expect(first).toEqual(['login | Worktree', forge ? expect.stringMatching(/^Local changes/u) : 'Changed files: 2 | +2 | \u22121', expect.stringContaining('\u21911 origin/login'), 'Worktrees'])
    expect(listings).toBe(0)

    // Git looks at each worktree only now.
    await environment.getByRole('button', { name: 'Worktrees' }).focus()
    await page.keyboard.press('Enter')
    await environment.getByText('This session').waitFor()
    expect(listings).toBe(1)
    const list = (await rows(page)).slice(4)
    // What somebody works in is first, and the others are folded.
    expect(list.slice(0, 3)).toEqual(['Worktrees | 7', 'login | This session', 'docs | Title \u00b7 Changes: 1'])
    expect(list).toHaveLength(7)
    expect(list.at(-1)).toBe('Show 2 more')
    await look('open')
    await environment.getByRole('button', { name: 'Show 2 more' }).press('Enter')
    expect((await rows(page)).slice(4)).toHaveLength(9)
    await environment.getByRole('button', { name: 'Show less' }).press('Enter')

    // Our rows meet the rules of docs/ACCESSIBILITY.md.
    await page.addScriptTag({ path: join(import.meta.dir, '../node_modules/axe-core/axe.min.js') })
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme })
      await page.waitForFunction(dark => (document.body.dataset.dsDarkTheme !== undefined) === dark, colorScheme === 'dark')
      await page.waitForTimeout(400)
      await look(colorScheme)
      const wrong = await page.evaluate(async () => {
        const { axe } = window as unknown as { axe: { run(context: object, options: object): Promise<{ violations: { id: string, nodes: { html: string, any: { message: string }[] }[] }[] }> } }
        const ours = '[data-session-panel-row]:not([data-session-panel-project], [data-forge-checkout], [data-forge-local])'
        const { violations } = await axe.run({ include: [[ours]] }, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] })
        return violations.flatMap(({ id, nodes }) => nodes.map(({ html, any }) => `${id} ${html.slice(0, 120)} ${any.map(({ message }) => message).join(' ')}`))
      })
      expect(wrong, colorScheme).toEqual([])
    }

    // To the session of another worktree and back.
    await environment.getByRole('button', { name: 'docs Title \u00b7 Changes: 1. Click to open the session.' }).press('Enter')
    await environment.getByText(/^docs$/u).nth(1).waitFor()
    await environment.getByText('A merge is not finished.').waitFor()
    expect(await environment.getByText('origin/login').count()).toBe(0)
    await sessions.nth(loginAt).click()
    await environment.getByText('origin/login').waitFor()

    // In a narrow window the panel covers the chat, and goes away for the Git tab.
    await page.setViewportSize({ width: 1000, height: 900 })
    const overlay = page.locator('[data-session-panel="overlay"]')
    await page.locator('[data-session-panel="docked"]').waitFor({ state: 'detached' })
    await page.getByRole('button', { name: /session panel/iu }).click()
    await overlay.getByText('origin/login').waitFor()
    await look('overlay')
    await overlay.getByRole('button', { name: '\u21911 origin/login. To push: 1. To pull: 0. Click to open the Git tab.' }).press('Enter')
    await overlay.waitFor({ state: 'detached' })
    await page.getByRole('tab', { name: /Git/u }).first().waitFor()
    await look('git')
    expect(errors).toEqual([])
  } finally {
    await Promise.all([browser.close(), app.stop()])
  }
}, 90_000)
