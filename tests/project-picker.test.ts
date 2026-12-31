/** Where a new session works: the folder without a project, the search for Git, and the whole row above the message box in a real Chrome. */
import { expect, test } from 'bun:test'
import { chmodSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { chromium, type Page } from 'playwright-core'
import { findGit } from '../packages/project-picker/src/git.ts'
import { isNoProject, NO_PROJECT_ROUTE, noProjectOf } from '../packages/project-picker/src/shared.ts'
import { buildClient } from '../scripts/build-project-picker.ts'
import { freshEnv, launch, open, packages, temp } from './helpers.ts'

const windows = process.platform === 'win32'
const off = (id: string): string[] => {
  const patch = join(temp(), 'patch.yml')
  writeFileSync(patch, JSON.stringify([{ id, disabled: true }]))
  return ['--patch', patch]
}

function git(cwd: string, ...args: string[]): string {
  const { stdout, stderr, success } = Bun.spawnSync(['git', '-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd })
  if (!success) throw new Error(stderr.toString())
  return stdout.toString().trim()
}

/** `other` has another a.txt, so a switch with changes in that file must fail. */
function repository(): string {
  const cwd = temp()
  writeFileSync(join(cwd, 'a.txt'), 'original\n')
  git(cwd, 'init', '-q', '-b', 'main')
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-qm', 'one')
  git(cwd, 'switch', '-qc', 'other')
  writeFileSync(join(cwd, 'a.txt'), 'other\n')
  git(cwd, 'commit', '-qam', 'two')
  git(cwd, 'switch', '-q', 'main')
  return cwd
}

test('lib is what the build makes of src', async () => {
  const out = temp()
  await buildClient(out)
  const lib = join(packages, 'project-picker/lib')
  expect(readdirSync(lib).sort()).toEqual(readdirSync(out).sort())
  for (const name of readdirSync(out)) expect(readFileSync(join(lib, name), 'utf8') === readFileSync(join(out, name), 'utf8'), name).toBe(true)
}, 60_000)

test('knows a folder without a project by its name, and prefers its own', () => {
  const [app, engines, ours] = [{ title: 'app' }, { title: 'default-workspace' }, { title: 'No project' }]
  expect([app, engines, ours].map(isNoProject)).toEqual([false, true, true])
  expect(noProjectOf([app, engines, ours])).toBe(ours)
  expect(noProjectOf([app, engines])).toBe(engines)
  expect(noProjectOf([app])).toBeUndefined()
})

test.skipIf(windows)('finds Git without starting the one that opens the installer of Apple', async () => {
  const bin = temp()
  writeFileSync(join(bin, 'git'), '#!/bin/sh\nexit 1\n')
  chmodSync(join(bin, 'git'), 0o755)
  const never = (): Promise<never> => { throw new Error('asked for the developer tools') }
  expect(await findGit(bin, 'darwin', never)).toBe(join(bin, 'git'))
  expect(await findGit(temp(), 'linux', never)).toBeUndefined()
  if (!existsSync('/usr/bin/git')) return
  expect(await findGit('/usr/bin', 'linux', never)).toBe('/usr/bin/git')
  expect(await findGit('/usr/bin', 'darwin', async () => {})).toBe('/usr/bin/git')
  expect(await findGit('/usr/bin', 'darwin', () => Promise.reject(new Error('none')))).toBeUndefined()
})

test('makes the folder only when asked, and only for the signed-in user', async () => {
  const home = temp()
  const folder = join(home, 'bundsh/No project')
  let route = ''
  await open(freshEnv({ HOME: home, USERPROFILE: home }), async (page, get) => {
    // The browser gets the engine's worktree control, although our plugin starts it and no configuration names it.
    expect(page).toContain('@bundsh/project-picker')
    expect(page).toContain('@deepseek-ai/dsh-client-ui-worktree')
    expect(existsSync(folder)).toBe(false)
    const made = await get(NO_PROJECT_ROUTE, { method: 'POST' })
    route = made.url
    expect(await made.json()).toEqual({ path: folder })
    writeFileSync(join(folder, 'kept.txt'), 'kept')
    expect((await get(NO_PROJECT_ROUTE, { method: 'POST' })).status).toBe(200)
    expect(readdirSync(folder)).toEqual(['kept.txt'])
    expect((await fetch(route, { method: 'POST' })).status).toBeGreaterThanOrEqual(400)
  })
  await open(freshEnv({ HOME: home, USERPROFILE: home }), async (page, get) => {
    expect(page).not.toContain('@deepseek-ai/dsh-client-ui-worktree')
    expect((await get(NO_PROJECT_ROUTE, { method: 'POST' })).status).toBeGreaterThanOrEqual(400)
  }, off('bundsh-project-picker'))
}, 60_000)

test.skipIf(windows)('says when the folder cannot be made', async () => {
  const home = temp()
  writeFileSync(join(home, 'bundsh'), 'a file')
  await open(freshEnv({ HOME: home }), async (_, get) => {
    const answer = await get(NO_PROJECT_ROUTE, { method: 'POST' })
    expect(answer.status).toBe(500)
    expect(await answer.text()).toContain(join(home, 'bundsh'))
  })
}, 60_000)

test.skipIf(windows)('without Git there is no worktree control, and the rest still starts', async () => {
  // Only the program that bundsh itself needs. Not `/bin`: on Linux it is a link to `/usr/bin`, which has Git.
  const bin = temp()
  writeFileSync(join(bin, 'bun'), `#!/bin/sh\nexec '${process.execPath}' "$@"\n`)
  chmodSync(join(bin, 'bun'), 0o755)
  const home = temp()
  await open(freshEnv({ HOME: home, PATH: bin }), async (page, get) => {
    expect(page).toContain('@bundsh/project-picker')
    expect(page).not.toContain('@deepseek-ai/dsh-client-ui-worktree')
    expect((await get(NO_PROJECT_ROUTE, { method: 'POST' })).status).toBe(200)
  })
}, 60_000)

/** Adds a project as the page does. */
const addProject = (page: Page, path: string): Promise<unknown> => page.evaluate(async (at) => {
  const method = 'workspace/create'
  const body = JSON.stringify({ type: 'client-request', rpcId: 'test', method, payload: { args: { request: { path: at } } } })
  const response = await fetch(`/api/${method}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body })
  if (!response.ok) throw new Error(await response.text())
}, path)

/** Opens the app in the host's Chrome, like tests/ghostty-browser.test.ts, with `project` added. */
async function inChrome(project: string, work: (page: Page) => Promise<void>): Promise<void> {
  const executablePath = process.platform === 'darwin' ? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
    : Bun.which('google-chrome') ?? Bun.which('chromium') ?? Bun.which('chromium-browser') ?? undefined
  const browser = await chromium.launch({ executablePath })
  const app = launch({ env: freshEnv({ HOME: temp() }) })
  try {
    await app.until('dsh web: http')
    const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())![1]!
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, locale: 'en-US' })
    page.setDefaultTimeout(10_000)
    const errors: string[] = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(url)
    await page.getByText('Later', { exact: true }).click()
    await addProject(page, project)
    await work(page)
    expect(errors).toEqual([])
  } finally {
    await Promise.all([browser.close(), app.stop()])
  }
}

const choose = async (page: Page, name: string): Promise<void> => {
  await page.getByRole('button', { name: 'Choose workspace' }).click()
  await page.getByRole('menu').getByText(name, { exact: true }).click()
}

/** Sends the message, which is what makes the worktree. There is no model, so nothing answers. */
async function send(page: Page, project: string): Promise<string> {
  await page.locator('[contenteditable=true], textarea').last().click()
  await page.keyboard.press('Enter')
  const trees = join(project, '.agents/worktrees')
  const made = (): string | undefined => existsSync(trees) ? readdirSync(trees).find(name => existsSync(join(trees, name, 'a.txt'))) : undefined
  for (let tries = 0; tries < 200 && made() === undefined; tries++) await Bun.sleep(50)
  return join(trees, made()!)
}

test.skipIf(windows)('a new session chooses its project, branch and worktree, or no project', async () => {
  const project = repository()
  await inChrome(project, async (page) => {
    const none = page.getByRole('button', { name: 'No project', exact: true }).and(page.locator('[aria-pressed]'))
    const branch = page.locator('[data-bundsh-branch-switch] button')
    const label = page.locator('[data-forge-current-branch]')
    const base = page.locator('[data-forge-base-branch]')
    const wanted = page.locator('[data-forge-worktree] input')
    const box = page.locator('[contenteditable=true], textarea').last()

    // A new user starts in a folder that is no project.
    await page.waitForFunction(() => document.querySelector('[aria-pressed=true]')?.textContent === 'No project')
    expect(await branch.count()).toBe(0)

    await box.click()
    await page.keyboard.type('A draft')
    await choose(page, basename(project))
    await branch.waitFor()
    expect(await none.getAttribute('aria-pressed')).toBe('false')
    // One branch on the screen, not ours and the engine's.
    expect(await branch.textContent()).toBe('main')
    expect(await label.isVisible()).toBe(false)

    // In place.
    await branch.click()
    await page.getByRole('menu').getByText('other', { exact: true }).click()
    await page.waitForFunction(() => document.querySelector('[data-bundsh-branch-switch] button')?.textContent === 'other')
    expect(git(project, 'branch', '--show-current')).toBe('other')

    // A worktree starts from the branch that was just chosen, and the menu for that takes the place of ours.
    await page.waitForFunction(() => document.querySelector('[data-forge-current-branch]')?.textContent?.includes('other'))
    await wanted.click()
    await base.waitFor()
    expect(await base.textContent()).toContain('other')
    expect(await branch.isVisible()).toBe(false)
    await wanted.click()
    await branch.waitFor()

    // Git refuses, the user sees why, and nothing is lost.
    writeFileSync(join(project, 'a.txt'), 'mine\n')
    await branch.click()
    await page.getByRole('menu').getByText('main', { exact: true }).click()
    await page.getByText(/Your local changes to the following files would be overwritten/u).waitFor()
    expect(git(project, 'branch', '--show-current')).toBe('other')
    expect(readFileSync(join(project, 'a.txt'), 'utf8')).toBe('mine\n')

    // With three controls the row takes a second line in a narrow window, and never leaves the screen.
    await page.setViewportSize({ width: 390, height: 800 })
    const edge = (await page.locator('[data-forge-worktree]').boundingBox())!
    expect(edge.x + edge.width).toBeLessThanOrEqual(390)
    await page.setViewportSize({ width: 1280, height: 900 })

    // Back to no project, with what was typed.
    await none.click()
    await page.waitForFunction(() => document.querySelector('[aria-pressed=true]')?.textContent === 'No project')
    expect(await branch.count()).toBe(0)
    await page.getByText('A draft', { exact: true }).waitFor()

    // Sending is what makes the worktree. There is no model, so nothing answers.
    git(project, 'checkout', '-q', '--', 'a.txt')
    await choose(page, basename(project))
    await wanted.waitFor()
    await wanted.click()
    await base.waitFor()
    expect(existsSync(join(project, '.agents/worktrees'))).toBe(false)
    expect(readFileSync(join(await send(page, project), 'a.txt'), 'utf8')).toBe('other\n')
    expect(git(project, 'branch', '--show-current')).toBe('other')
  })
}, 90_000)

test.skipIf(windows)('looking at a hostile repository and making a worktree of it runs none of its programs', async () => {
  const project = repository()
  const ran = join(project, '.git/ran')
  const plant = (name: string): string => `sh -c 'echo ${name} >> "${ran}"; cat'`
  for (const hook of ['post-checkout', 'reference-transaction', 'post-index-change']) writeFileSync(join(project, '.git/hooks', hook), `#!/bin/sh\necho ${hook} >> '${ran}'\n`, { mode: 0o755 })
  git(project, 'config', 'filter.planted.smudge', plant('smudge'))
  git(project, 'config', 'filter.planted.clean', plant('clean'))
  git(project, 'config', 'core.fsmonitor', plant('fsmonitor'))
  writeFileSync(join(project, '.git/info/attributes'), '* filter=planted\n')
  // Git asks the filter about a file whose time changed.
  writeFileSync(join(project, 'a.txt'), 'original\n')
  // The plants work: a Git without a guard starts them.
  expect(Bun.spawnSync(['git', 'status'], { cwd: project }).exitCode).toBe(0)
  expect(existsSync(ran)).toBe(true)
  rmSync(ran)
  writeFileSync(join(project, 'a.txt'), 'original\n')
  await inChrome(project, async (page) => {
    await choose(page, basename(project))
    await page.locator('[data-forge-worktree] input').click()
    await page.locator('[data-forge-base-branch]').waitFor()
    await page.locator('[contenteditable=true], textarea').last().click()
    await page.keyboard.type('Go')
    expect(readFileSync(join(await send(page, project), 'a.txt'), 'utf8')).toBe('original\n')
  })
  expect(existsSync(ran) ? readFileSync(ran, 'utf8') : '').toBe('')
}, 90_000)
