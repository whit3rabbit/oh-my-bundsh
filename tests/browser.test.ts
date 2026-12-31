/** The engine's own features that bundsh gives another default: the browser is on, Computer Use is off. */
import { expect, test } from 'bun:test'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { programsOf } from '../packages/launcher/src/plugins.ts'
import { presetSetting } from '../packages/launcher/src/profile.ts'
import { browserProgramLines, findInstalledBrowser } from '../packages/launcher/src/programs.ts'
import { bundsh, freshEnv, runAgents, temp } from './helpers.ts'

const BUNDLE = '@deepseek-ai/dsh-browser-bundle'
const OURS = ['@deepseek-ai/dsh-base', '@deepseek-ai/dsh-web-app', '@bundsh/bundle']

test.concurrent('opens a local page, and asks before it opens another site', async () => {
  using site = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => new Response('<title>Shop</title><p>fresh pears', { headers: { 'content-type': 'text/html' } }) })
  const outcomes = await runAgents({ buyer: { cwd: temp(), answers: ['Deny'], steps: [
    { call: ['browser_navigate', { url: `http://localhost:${site.port}/` }] },
    { call: ['browser_get_page_text', { tabId: 't1' }] },
    { call: ['browser_navigate', { url: 'https://example.com/' }] },
    { call: ['browser_request_access', { url: 'https://example.com/', reason: 'to compare prices' }] },
  ] } })
  const [opened, text, refused, asked] = outcomes.buyer?.results ?? []
  expect(opened).toContain('Shop')
  expect(text).toContain('fresh pears')
  expect(refused).toContain('Call browser_request_access')
  expect(outcomes.buyer?.asked).toHaveLength(1)
  expect(outcomes.buyer?.asked[0]?.question).toContain('example.com')
  expect(asked).toMatch(/refused|not allow/iu)
}, 60_000)

test.concurrent('is added once to an existing profile, and stays off when turned off', async () => {
  const env = freshEnv()
  const dir = join(env.BUNDSH_HOME as string, 'profiles/bundsh')
  mkdirSync(dir, { recursive: true })
  const file = join(dir, 'package.json')
  const bundles = (): string[] => (JSON.parse(readFileSync(file, 'utf8')) as { dsh: { profile: { bundles: string[] } } }).dsh.profile.bundles
  writeFileSync(file, JSON.stringify({ name: 'dsh-profile-bundsh', private: true, dependencies: { mine: '1.0.0' }, dsh: { profile: { bundles: OURS } } }))
  writeFileSync(join(dir, 'cordis.patch.yml'), '# mine\n[]\n')

  expect((await bundsh(env, 'plugin', 'disable', 'browser')).stdout).toContain('browser is now off')
  expect(readFileSync(join(dir, 'cordis.patch.yml'), 'utf8')).toBe('# mine\n- id: browser-cdp\n  config:\n    localOnly: false\n- id: ui-cua\n  config:\n    enabled: false\n')
  expect(bundles()).toEqual(OURS)
  expect((await bundsh(env, 'plugin', 'disable', 'browser')).stdout).toContain('already off')
  expect(bundles()).toEqual(OURS)
  expect((await bundsh(env, 'plugin', 'enable', 'browser')).stdout).toContain('browser is now on')
  expect(bundles()).toEqual([...OURS, BUNDLE])
  expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ dependencies: { mine: '1.0.0' } })
}, 60_000)

test.skipIf(process.platform !== 'darwin').concurrent('Computer Use is off in a new profile, and stays on once the user turns it on', async () => {
  const home = temp()
  const offered = async (name: string): Promise<string[]> => (await runAgents({ [name]: { cwd: temp(), steps: [{ say: 'Hi' }] } }, { BUNDSH_HOME: home }))[name]?.tools ?? []
  expect(await offered('first')).not.toContain('cua_run_code')
  const patch = join(home, 'profiles/bundsh/cordis.patch.yml')
  // What the switch on the engine's plugin page changes.
  writeFileSync(patch, readFileSync(patch, 'utf8').replace('enabled: false', 'enabled: true'))
  expect(await offered('second')).toContain('cua_run_code')
}, 60_000)

test('presetSetting expands flow-style YAML and ignores substring or comment matches', () => {
  const home = temp()
  const dir = join(home, 'profiles/bundsh')
  mkdirSync(dir, { recursive: true })
  const patch = join(dir, 'cordis.patch.yml')
  writeFileSync(patch, '[{id: bundsh-banner, disabled: true}]\n')
  presetSetting(home, 'browser-cdp', 'localOnly: false')
  const expanded = readFileSync(patch, 'utf8')
  expect(Bun.YAML.parse(expanded)).toEqual([
    { id: 'bundsh-banner', disabled: true },
    { id: 'browser-cdp', config: { localOnly: false } },
  ])

  writeFileSync(patch, '# mentions browser-cdp\n- id: ui-browser-cdp\n  disabled: true\n')
  presetSetting(home, 'browser-cdp', 'localOnly: false')
  const withComment = readFileSync(patch, 'utf8')
  expect(Bun.YAML.parse(withComment)).toEqual([
    { id: 'ui-browser-cdp', disabled: true },
    { id: 'browser-cdp', config: { localOnly: false } },
  ])

  presetSetting(home, 'browser-cdp', 'localOnly: true')
  expect(readFileSync(patch, 'utf8')).toBe(withComment)
})

test('a default goes into a list in brackets without breaking it or changing what the user wrote', () => {
  const dir = join(temp(), 'profiles/bundsh')
  mkdirSync(dir, { recursive: true })
  const patch = join(dir, 'cordis.patch.yml')
  const preset = (text: string): string => {
    writeFileSync(patch, text)
    presetSetting(join(dir, '../..'), 'browser-cdp', 'localOnly: false')
    return readFileSync(patch, 'utf8')
  }
  const added = { id: 'browser-cdp', config: { localOnly: false } }
  for (const text of [
    '[{ id: pet, disabled: false }] # mine\n',
    '[{ id: pet, disabled: false }] # not [this] one ]\n',
    '[{ id: pet, config: { sizes: [1, 2] } }]',
    '# mine\n---\n[{ id: pet, config: { note: "a ] b" } }]\r\n',
    '[\n  { id: pet, disabled: false }, # a ] here\n]\n',
    '[\n  { id: pet, disabled: false } # no comma\n]\n',
    '[] # none yet\n',
    '[ ]\n',
  ]) {
    const result = preset(text)
    expect([text, Bun.YAML.parse(result)]).toEqual([text, [...Bun.YAML.parse(text) as unknown[], added]])
    for (const comment of text.match(/#.*/gu) ?? []) expect(result).toContain(comment)
  }
  // Nothing fits into a file that is broken already, so it stays as the user left it.
  expect(preset('[{ id: pet, disabled: false }\n')).toBe('[{ id: pet, disabled: false }\n')
})

test('browser detection ignores relative PATH entries and reports status for bundsh plugin enable browser', () => {
  expect(findInstalledBrowser({ PATH: '.:bin' }, 'linux', '/home/u', path => path === 'chromium' || path === 'bin/chromium')).toBeUndefined()
  expect(findInstalledBrowser({ PATH: '/nix/bin' }, 'linux', '/home/u', path => path === '/nix/bin/brave-browser')).toBe('/nix/bin/brave-browser')
  expect(findInstalledBrowser({}, 'darwin', '/home/u', path => path === '/home/u/Applications/Chromium.app/Contents/MacOS/Chromium'))
    .toBe('/home/u/Applications/Chromium.app/Contents/MacOS/Chromium')
  // The names of the programs are compared below, but not the folders. Flatpak has its own.
  expect(findInstalledBrowser({}, 'linux', '/home/u', path => path === '/home/u/.local/share/flatpak/exports/bin/com.google.Chrome'))
    .toBe('/home/u/.local/share/flatpak/exports/bin/com.google.Chrome')
  expect(browserProgramLines('/usr/bin/chromium').join('\n')).toContain('found (/usr/bin/chromium)')
  expect(browserProgramLines(null).join('\n')).toContain('not found')
  expect(programsOf('browser').join('\n')).toContain('Chromium-based browser')
})

test('the browsers that the launcher looks for are those that the pinned engine can find', () => {
  const lists = (file: string): string[] => {
    const source = readFileSync(join(import.meta.dir, '..', file), 'utf8')
    return ['MAC_APPS', 'WINDOWS_PATHS', 'UNIX_COMMANDS'].map((name) => {
      const list = source.split(`const ${name} = `)[1]?.split('] as const')[0]
      return `${name} ${list?.replaceAll(/\s+/gu, ' ')}`
    })
  }
  const ours = lists('packages/launcher/src/programs.ts')
  expect(ours.join()).toContain('google-chrome-stable')
  expect(ours).toEqual(lists('upstream/dsh-bun/packages/experimental/browser-cdp/src/executable.ts'))
})
