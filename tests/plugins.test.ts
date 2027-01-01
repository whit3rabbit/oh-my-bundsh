/** The rules every plugin must meet. It covers a new package in packages/ without a change here. */
import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withOverride } from '../packages/launcher/src/plugins.ts'
import { bundsh, freshEnv, launch, packages } from './helpers.ts'

interface Manifest {
  name: string; description?: string; icon?: string; license?: string; files: string[]
  engines: Record<string, string>; exports: Record<string, string>; scripts?: Record<string, string>
  dependencies?: Record<string, string>; optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>; peerDependenciesMeta?: Record<string, { optional?: boolean }>
}
const manifest = (name: string): Manifest => JSON.parse(readFileSync(join(packages, name, 'package.json'), 'utf8')) as Manifest
const bundle = manifest('bundle')
const rows = (Bun.YAML.parse(readFileSync(join(packages, 'bundle/cordis.patch.yml'), 'utf8')) as { insert: { id: string; name: string; disabled?: boolean }[] }[]).flatMap(entry => entry.insert)
const mainReadme = readFileSync(join(import.meta.dir, '../README.md'), 'utf8')
const plugins = readdirSync(packages).filter(name => !['launcher', 'bundle'].includes(name) && existsSync(join(packages, name, 'package.json')))

describe.each(plugins)('%s', (name) => {
  const { description, dependencies = {}, engines, exports, files, icon, license, optionalDependencies = {}, peerDependencies = {}, peerDependenciesMeta = {}, scripts = {}, ...rest } = manifest(name)

  test('has a test file of its own that uses the real engine', () => {
    expect(readFileSync(join(import.meta.dir, `${name}.test.ts`), 'utf8')).toMatch(/\b(?:runAgents|launch|open)\(/u)
  })

  test('is in the bundle, as a dependency and as a row', () => {
    expect(rest.name).toBe(`@bundsh/${name}`)
    expect(Object.keys(bundle.dependencies ?? {})).toContain(rest.name)
    expect(rows.filter(row => row.id === `bundsh-${name}`)).toMatchObject([{ name: rest.name }])
  })

  test('is packaged so that the engine can load it from a read-only install', () => {
    expect(exports).toMatchObject({ '.': './index.js', './package.json': './package.json' })
    expect(files).toEqual(expect.arrayContaining(['index.js', 'src']))
    for (const file of ['index.js', 'LICENSE']) expect(existsSync(join(packages, name, file))).toBe(true)
    // `bundsh plugin list` shows the description.
    expect(description).toBeTruthy()
    expect(license).toBeTruthy()
    // The engine skips a package whose range does not match, with only a warning.
    expect(engines.dsh).toBe(bundle.engines.dsh as string)
  })

  test('has a title, a short explanation, an icon and a picture for the Plugins page, all in the package', () => {
    expect(icon).toBe('./icon.svg')
    expect(exports).toMatchObject({ './locale/*.json': './locale/*.json' })
    expect(files).toEqual(expect.arrayContaining(['icon.svg', 'preview.svg', 'locale']))
    const { meta } = JSON.parse(readFileSync(join(packages, name, 'locale/en.json'), 'utf8')) as { meta: { title: string; description: string } }
    // The list cuts off a longer title.
    expect(meta.title).toMatch(/^[A-Z].{2,19}$/u)
    expect(meta.description).toMatch(/^[A-Z][^\n]{40,240}\.$/u)
    // Each language we ship says the same with the same keys, so no page ever falls back.
    // A zero-width space or a byte order mark would hide in the words and break searches.
    for (const [language, end] of [['zh', '。'], ['ja', '。'], ['es', '.'], ['fr', '.'], ['de', '.'], ['ru', '.'], ['pt', '.']] as const) {
      const other = JSON.parse(readFileSync(join(packages, name, `locale/${language}.json`), 'utf8')) as { meta: Record<string, string> }
      expect(Object.keys(other.meta).sort()).toEqual(['description', 'title'])
      const { title, description } = other.meta as { title: string; description: string }
      expect(title.length).toBeLessThanOrEqual(20)
      expect(description).toMatch(new RegExp(`^[^\\n]{20,240}${end.replace('.', '\\.')}$`, 'u'))
      expect(title + description).not.toMatch(/[\u200b\ufeff]/u)
    }
    for (const file of ['icon.svg', 'preview.svg']) {
      const svg = readFileSync(join(packages, name, file), 'utf8')
      expect(svg).toMatch(/^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/u)
      // Showing a picture must contact nobody and run nothing. The namespace above is a name, and words on the picture load nothing.
      expect(svg.replace('http://www.w3.org/2000/svg', '').replaceAll(/>[^<]*<\/text>/gu, '')).not.toMatch(/\/\/|href|data:|@import|@font-face|url\((?!#)|<(?:script|image|foreignObject|use|iframe|!)|\son\w+\s*=/iu)
      expect(svg.length).toBeLessThan(10_000)
    }
    expect(readFileSync(join(packages, name, 'preview.svg'), 'utf8')).toContain(' width="640" height="360" viewBox="0 0 640 360"')
  })

  test('has a README, which the table in the main README links to', () => {
    expect(readFileSync(join(packages, name, 'README.md'), 'utf8')).toStartWith(`# @bundsh/${name}\n`)
    const linked = [...mainReadme.matchAll(/^\| \[[^\]]+\]\(packages\/([a-z\d-]+)\/README\.md\) \|/gmu)].map(match => match[1])
    expect(linked.filter(plugin => plugin === name)).toHaveLength(1)
  })

  test('takes engine packages from the running engine and installs nothing by script', () => {
    const own = Object.keys({ ...dependencies, ...optionalDependencies })
    expect(own.filter(dependency => /^@(?:deepseek-ai|bundsh)\//u.test(dependency))).toEqual([])
    expect(Object.keys(peerDependencies).filter(peer => !peerDependenciesMeta[peer]?.optional)).toEqual([])
    expect(Object.keys(scripts).filter(script => /^(?:pre|post)?install$|^prepare$/u.test(script))).toEqual([])
  })

  test.concurrent('starts in the real engine with every other plugin off', async () => {
    const env = freshEnv()
    await bundsh(env, 'plugin', 'disable', 'browser')
    // The others at once, as the command would write them. Starting it for each of them took a third of the time of all tests.
    const file = join(env.BUNDSH_HOME as string, 'profiles/bundsh/cordis.patch.yml')
    writeFileSync(file, rows.reduce((text, { id, disabled }) => withOverride(text, id, false, disabled !== true), readFileSync(file, 'utf8')))
    await bundsh(env, 'plugin', 'enable', name)
    const { stdout } = await bundsh(env, 'plugin', 'list')
    expect(stdout.split('\n').flatMap(line => /^on +(\S+)/u.exec(line)?.[1] ?? [])).toEqual([name])
    const app = launch({ env })
    await app.until('dsh web:')
    expect(await app.stop()).toBe(0)
    // The engine reports a plugin that threw, waits for a service or cannot be imported on a line that starts with its id.
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
  }, 60_000)
})

// Not in the block above: the launcher and the bundle need one too.
test.each(['launcher', 'bundle'])('%s has a README with its npm name as the title', (name) => {
  expect(readFileSync(join(packages, name, 'README.md'), 'utf8').split('\n')[0]?.replaceAll('`', '')).toBe(`# ${manifest(name).name}`)
})

test('no row in the bundle is without a package', () => {
  expect(rows.map(row => row.id).sort()).toEqual(plugins.map(name => `bundsh-${name}`).sort())
})

describe('turning a plugin on or off', () => {
  const off = '- id: bundsh-a\n  disabled: true\n'
  test('replaces only its own two lines', () => {
    const mine = '# mine\n- id: llm\n  disabled: true\n'
    expect(withOverride(mine, 'bundsh-a', false, true)).toBe(mine + off)
    expect(withOverride(mine + off, 'bundsh-a', true, true)).toBe(mine)
    expect(withOverride(mine.trimEnd(), 'bundsh-a', false, true)).toBe(mine + off)
    expect(withOverride(`${off}- id: bundsh-ab\n  disabled: true\n`, 'bundsh-a', true, true)).toBe('- id: bundsh-ab\n  disabled: true\n')
    // An entry that also sets something else belongs to the user.
    const more = '- id: bundsh-a\n  disabled: true\n  config: {}\n'
    expect(withOverride(more, 'bundsh-a', true, true)).toBe(more)
  })

  test('always leaves a file the engine accepts', () => {
    expect(withOverride(off, 'bundsh-a', true, true)).toBe('')
    expect(withOverride(`# mine\n${off}`, 'bundsh-a', true, true)).toBe('# mine\n[]\n')
    expect(withOverride('# mine\n[]\n', 'bundsh-a', false, true)).toBe(`# mine\n${off}`)
  })

  test('undoes a switch from the Plugins page, which writes one list on a line into an empty file', () => {
    const page = '[ { id: bundsh-a, disabled: true }, { id: llm, disabled: false } ]\n'
    expect(withOverride(page, 'bundsh-a', true, true)).toBe('- id: llm\n  disabled: false\n')
    expect(withOverride(`# mine\n${page}`, 'bundsh-b', false, true)).toBe(`# mine\n${off}- id: llm\n  disabled: false\n- id: bundsh-b\n  disabled: true\n`)
    // Rewriting a list that says more could lose something.
    const more = '[ { id: bundsh-a, disabled: true, config: {} } ]\n'
    expect(withOverride(more, 'bundsh-a', true, true)).toBe(more)
  })

  test('can turn on a plugin that ships switched off', () => {
    expect(withOverride('', 'bundsh-a', true, false)).toBe('- id: bundsh-a\n  disabled: false\n')
    expect(withOverride('- id: bundsh-a\n  disabled: false\n', 'bundsh-a', false, false)).toBe('')
  })

  test.concurrent('forgets a plugin that is part of another one now, and nothing else', async () => {
    const env = freshEnv()
    await bundsh(env, 'plugin', 'list')
    const profile = join(env.BUNDSH_HOME as string, 'profiles/bundsh')
    const file = join(profile, 'cordis.patch.yml')
    const scope = join(profile, 'node_modules/@bundsh')
    const mine = '# mine\n- id: bundsh-banner\n  disabled: true\n'
    writeFileSync(file, `${mine}- id: bundsh-rewind\n  disabled: true\n- id: bundsh-speed\n  disabled: true\n- id: bundsh-stats\n  disabled: true\n- id: bundsh-git-settings\n  disabled: true\n- id: bundsh-forge\n  disabled: true\n- id: bundsh-worktree\n  disabled: true\n`)
    symlinkSync(join(profile, 'gone'), join(scope, 'speed'), 'junction')
    // The user's own package of that name.
    mkdirSync(join(scope, 'stats'))
    const { stdout, stderr } = await bundsh(env, 'plugin', 'list')
    expect(stdout).toMatch(/^on +commands /mu)
    expect(stdout).toMatch(/^on +context /mu)
    expect(stdout).toMatch(/^on +session-info /mu)
    expect(stdout).toMatch(/^on +git /mu)
    expect(stdout).toMatch(/^off +banner /mu)
    expect(stderr).not.toContain('not found')
    expect(readFileSync(file, 'utf8')).toBe(mine)
    expect(readdirSync(scope)).not.toContain('speed')
    expect(existsSync(join(scope, 'stats'))).toBe(true)
    for (const [name, target] of [['speed', 'context'], ['bundsh-speed', 'context'], ['@bundsh/speed', 'context'], ['git-settings', 'git'], ['forge', 'git'], ['worktree', 'git']] as const) {
      const { code, stderr } = await bundsh(env, 'plugin', 'disable', name)
      expect([name, code, stderr]).toEqual([name, 1, expect.stringContaining(`${name.replace(/^(?:@bundsh\/|bundsh-)/u, '')} is part of ${target} now`)])
    }
    expect((await bundsh(env, 'plugin', 'disable', 'constructor')).stderr).toContain('no plugin named "constructor"')
    expect(readFileSync(file, 'utf8')).toBe(mine)
    // The Plugins page writes one list on a line.
    writeFileSync(file, '[ { id: bundsh-stats, disabled: true } ]\n')
    await bundsh(env, 'plugin', 'list')
    expect(existsSync(file)).toBe(false)
    // An entry that says more is the user's.
    const more = '- id: bundsh-stats\n  disabled: true\n  config: {}\n'
    writeFileSync(file, more)
    await bundsh(env, 'plugin', 'list')
    expect(readFileSync(file, 'utf8')).toBe(more)
  }, 60_000)

  test.concurrent('refuses, and changes nothing, when the user wrote another override', async () => {
    const env = freshEnv()
    await bundsh(env, 'plugin', 'list')
    const file = join(env.BUNDSH_HOME as string, 'profiles/bundsh/cordis.patch.yml')
    const mine = '- id: bundsh-banner\n  config: {}\n  disabled: true\n'
    writeFileSync(file, mine)
    const { code, stderr } = await bundsh(env, 'plugin', 'enable', 'banner')
    expect(code).toBe(1)
    expect(stderr).toContain('Nothing was changed')
    expect(readFileSync(file, 'utf8')).toBe(mine)
  }, 30_000)
})
