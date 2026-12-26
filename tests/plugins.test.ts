/** The rules every plugin must meet. It covers a new package in packages/ without a change here. */
import { describe, expect, test } from 'bun:test'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { withOverride } from '../packages/launcher/src/plugins.ts'
import { bundsh, freshEnv, launch, packages } from './helpers.ts'

interface Manifest {
  name: string; description?: string; license?: string; files: string[]
  engines: Record<string, string>; exports: Record<string, string>; scripts?: Record<string, string>
  dependencies?: Record<string, string>; optionalDependencies?: Record<string, string>
  peerDependencies?: Record<string, string>; peerDependenciesMeta?: Record<string, { optional?: boolean }>
}
const manifest = (name: string): Manifest => JSON.parse(readFileSync(join(packages, name, 'package.json'), 'utf8')) as Manifest
const bundle = manifest('bundle')
const rows = (Bun.YAML.parse(readFileSync(join(packages, 'bundle/cordis.patch.yml'), 'utf8')) as { insert: { id: string; name: string }[] }[]).flatMap(entry => entry.insert)
const plugins = readdirSync(packages).filter(name => !['launcher', 'bundle'].includes(name) && existsSync(join(packages, name, 'package.json')))

describe.each(plugins)('%s', (name) => {
  const { description, dependencies = {}, engines, exports, files, license, optionalDependencies = {}, peerDependencies = {}, peerDependenciesMeta = {}, scripts = {}, ...rest } = manifest(name)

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

  test('takes engine packages from the running engine and installs nothing by script', () => {
    const own = Object.keys({ ...dependencies, ...optionalDependencies })
    expect(own.filter(dependency => /^@(?:deepseek-ai|bundsh)\//u.test(dependency))).toEqual([])
    expect(Object.keys(peerDependencies).filter(peer => !peerDependenciesMeta[peer]?.optional)).toEqual([])
    expect(Object.keys(scripts).filter(script => /^(?:pre|post)?install$|^prepare$/u.test(script))).toEqual([])
  })

  test.concurrent('starts in the real engine with every other plugin off', async () => {
    const env = freshEnv()
    for (const other of [...plugins.filter(plugin => plugin !== name), 'browser']) await bundsh(env, 'plugin', 'disable', other)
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

  test('can turn on a plugin that ships switched off', () => {
    expect(withOverride('', 'bundsh-a', true, false)).toBe('- id: bundsh-a\n  disabled: false\n')
    expect(withOverride('- id: bundsh-a\n  disabled: false\n', 'bundsh-a', false, false)).toBe('')
  })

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
