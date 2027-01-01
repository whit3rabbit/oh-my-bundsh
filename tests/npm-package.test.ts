/** What the npm package adds to the launcher. `scripts/check-install.mjs` installs the real package. */
import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { engineDir, packagedEngine, writeAnchor } from '../packages/launcher/src/engine.ts'
import { pluginHint } from '../packages/launcher/src/plugins.ts'
import { prepareProfile, profileDir } from '../packages/launcher/src/profile.ts'
import { purge, purgeable, removeInstallation } from '../packages/launcher/src/uninstall.ts'
import upstream from '../packages/launcher/upstream.json' with { type: 'json' }
import { MODELS } from '../packages/speech/src/models.generated.ts'
import { engineMismatch, newestPin, type Release, submoduleCommit } from '../scripts/engine.ts'
import { engineReadme, engineVersion, modelsVersion, replaceLinks } from '../scripts/pack-npm.ts'
import { bundsh, freshEnv, packages, temp } from './helpers.ts'

const exe = process.platform === 'win32' ? '.exe' : ''
const platform = `${process.platform}-${process.arch}`

function plant(files: Record<string, string>): string {
  const dir = temp()
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true })
    writeFileSync(join(dir, name), text)
  }
  return dir
}

describe('the engine that npm installed', () => {
  const engine = `node_modules/@bundsh/engine-${platform}`
  test('is found beside bundsh, and only when it is complete', () => {
    const dir = plant({ [`${engine}/package.json`]: '{}', [`${engine}/engine/dsh${exe}`]: '', 'src/cli.ts': '' })
    expect(packagedEngine(join(dir, 'src'))).toBe(join(dir, engine, 'engine', `dsh${exe}`))
    expect(packagedEngine(join(plant({ [`${engine}/package.json`]: '{}', 'src/cli.ts': '' }), 'src'))).toBeUndefined()
    expect(packagedEngine()).toBeUndefined()
  })

  test('missing, it gives a reason and a way out instead of a stack trace', async () => {
    // A copy, because a clone could have an engine above it.
    const dir = plant(Object.fromEntries(['bin/bundsh.cjs', 'upstream.json'].map(name => [name, readFileSync(join(packages, 'launcher', name), 'utf8')])))
    const child = Bun.spawn(['node', join(dir, 'bin/bundsh.cjs')], { stdout: 'pipe', stderr: 'pipe' })
    const text = await new Response(child.stderr).text()
    expect(await child.exited).toBe(1)
    expect(text).toStartWith(`bundsh: npm did not install @bundsh/engine-${platform}`)
    expect(text).toContain('--include=optional')
  })

  test('missing, bundsh --version still names the version of bundsh', async () => {
    const dir = plant({ ...Object.fromEntries(['bin/bundsh.cjs', 'upstream.json'].map(name => [name, readFileSync(join(packages, 'launcher', name), 'utf8')])), 'package.json': '{ "version": "1.2.3" }' })
    const child = Bun.spawn(['node', join(dir, 'bin/bundsh.cjs'), '--version'], { stdout: 'pipe', stderr: 'pipe' })
    const [stdout, stderr] = await Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
    expect(stdout).toBe('bundsh 1.2.3\n')
    expect(stderr).toContain('npm did not install')
  })

  test('its version comes from the release, and only from a privacy release', () => {
    expect(engineVersion('v0.4.0-alpha.2-bun1.5.0-r2-privacy')).toBe('0.4.0-alpha.2-bun1.5.0-r2')
    expect(() => engineVersion('v0.4.0-alpha.2-bun1.5.0-r2')).toThrow('not a privacy release')
  })

  test.each(Object.keys(upstream.platforms) as (keyof typeof upstream.platforms)[])('its page on npm for %s sends people to bundsh', (name) => {
    const readme = engineReadme(name)
    expect(readme).toStartWith(`# @bundsh/engine-${name}\n`)
    expect(readme).toContain('```sh\nnpm install -g bundsh\n')
    expect(readme).toContain(upstream.platforms[name].sha256)
    expect(readme).not.toContain('undefined')
  })

  test('is pinned to the newest privacy release that has every file for every platform', () => {
    const engines = Object.values(upstream.platforms).map(({ asset }) => asset)
    const windows = ['aarch64-apple-darwin', 'x86_64-apple-darwin', 'x86_64-unknown-linux-gnu', 'x86_64-pc-windows-msvc.exe'].map(target => `dsh-desktop-${target}`)
    const names = [...engines, ...windows]
    const release = (tag_name: string, day: number, assets = names, draft = false): Release =>
      ({ tag_name, draft, published_at: `2026-12-${day}T00:00:00Z`, assets: assets.map(name => ({ name, digest: `sha256:${tag_name}/${name}` })) })
    const pin = newestPin([
      release('v1-privacy', 10), release('v2-privacy', 12), release('v3', 13),
      release('v4-privacy', 14, names.slice(1)), release('v5-privacy', 15, names, true), release('v6-privacy', 16, engines),
    ])
    expect(pin.tag).toBe('v2-privacy')
    expect(pin.repository).toBe('whit3rabbit/dsh-bun')
    const pinned = (assets: { asset: string; sha256: string }[]) => assets.map(({ asset, sha256 }) => `${asset} ${sha256}`)
    expect(pinned(Object.values(pin.platforms))).toEqual(engines.map(name => `${name} v2-privacy/${name}`))
    expect(pinned(Object.values(pin.platforms).flatMap(({ desktop }) => desktop ?? []))).toEqual(windows.map(name => `${name} v2-privacy/${name}`))
    expect(Object.entries(pin.platforms).filter(([, { desktop }]) => !desktop).map(([name]) => name)).toEqual(['linux-arm64'])
    expect(() => newestPin([release('v3', 13)])).toThrow('no finished privacy release')
  })

  test('must be built from the commit that the tests run with', () => {
    const [shipped, tested] = ['a'.repeat(40), 'b'.repeat(40)]
    expect(submoduleCommit(`160000 commit ${tested}\tupstream/dsh-bun\n`)).toBe(tested)
    // Nothing there, or a folder in its place.
    for (const tree of ['', `040000 tree ${tested}\tupstream/dsh-bun\n`]) expect(() => submoduleCommit(tree)).toThrow('no submodule')
    expect(engineMismatch('v2-privacy', shipped, shipped)).toBeUndefined()
    const problem = engineMismatch('v2-privacy', shipped, tested)
    expect(problem).toContain(`upstream/dsh-bun is at ${tested}`)
    expect(problem).toContain(`v2-privacy is ${shipped}`)
    expect(problem).toContain(`checkout --detach ${shipped}`)
    expect(problem).toContain('bun run engine:pin')
  })

  test.skipIf(process.platform === 'win32')('its links become files, and an unknown kind of link stops the packing', () => {
    const dir = plant({ 'a/package.json': '{"type":"commonjs"}', 'a/lib/index.js': 'module.exports = 7', 'a/index.cjs': 'module.exports = 8' })
    symlinkSync('lib/index.js', join(dir, 'a/lib.js'))
    symlinkSync('index.cjs', join(dir, 'a/native.node'))
    replaceLinks(dir)
    expect(require(join(dir, 'a/lib.js'))).toBe(7)
    expect(require(join(dir, 'a/native.node.js'))).toBe(8)
    symlinkSync('lib/other.so', join(dir, 'a/other.js'))
    expect(() => { replaceLinks(dir) }).toThrow('Cannot replace the link')
  })
})

test('the first start says which plugins are off, and only the first', async () => {
  const env = freshEnv()
  expect(pluginHint()).toContain('inbox')
  expect((await bundsh(env, '--dump-config')).stderr).toContain(pluginHint())
  expect((await bundsh(env, '--dump-config')).stderr).not.toContain(pluginHint())
}, 30_000)

test('the speech models have a version that npm takes, and that changes with them', () => {
  expect(modelsVersion).toBe(`1.0.0-m${MODELS['en-ru-uk']!.sha256.slice(0, 8)}${MODELS.zh!.sha256.slice(0, 8)}`)
  expect(Bun.semver.satisfies(modelsVersion, modelsVersion)).toBe(true)
})

describe('uninstall', () => {
  const banner = join(packages, 'banner/index.js')
  function used(): string {
    const home = join(temp(), 'state')
    prepareProfile(home)
    mkdirSync(engineDir(home), { recursive: true })
    writeAnchor(engineDir(home))
    writeFileSync(join(home, '.credentials.yaml'), 'key')
    return home
  }

  test('removes engines and links, and keeps what belongs to the user', () => {
    const home = used()
    const own = join(profileDir(home), 'node_modules/@bundsh/own')
    mkdirSync(own)
    removeInstallation(home)
    expect(existsSync(join(home, 'engine'))).toBe(false)
    expect(existsSync(join(profileDir(home), 'node_modules/@bundsh/banner'))).toBe(false)
    for (const kept of [own, join(home, '.credentials.yaml'), join(profileDir(home), 'package.json'), banner]) expect(existsSync(kept)).toBe(true)
    prepareProfile(home)
    expect(existsSync(join(profileDir(home), 'node_modules/@bundsh/banner'))).toBe(true)
  })

  test('keeps what else is in a folder named engine', () => {
    const home = used()
    const engines = join(home, 'engine')
    const old = join(engines, 'v0.4.0-alpha.1-bun1.5.0-r1-privacy')
    mkdirSync(old)
    writeFileSync(join(old, 'dsh'), '')
    mkdirSync(join(engines, `${upstream.tag}.123.partial`))
    writeFileSync(join(engines, `${upstream.tag}.123.partial.tar.gz`), '')
    mkdirSync(join(engines, 'src'))
    writeFileSync(join(engines, 'src/main.c'), 'mine')
    removeInstallation(home)
    expect(readdirSync(engines)).toEqual(['src'])
    expect(readFileSync(join(engines, 'src/main.c'), 'utf8')).toBe('mine')
  })

  test('leaves an engine folder that is a link or a file, and says so', () => {
    const home = used()
    const engines = join(home, 'engine')
    const elsewhere = join(temp(), 'engines')
    renameSync(engines, elsewhere)
    symlinkSync(elsewhere, engines, 'junction')
    expect(removeInstallation(home)).toBe(engines)
    expect(readdirSync(elsewhere)).toEqual([upstream.tag])
    expect(existsSync(join(engines, upstream.tag, 'package.json'))).toBe(true)
    // The rest is still removed.
    expect(existsSync(join(profileDir(home), 'node_modules/@bundsh/banner'))).toBe(false)
    unlinkSync(engines)
    writeFileSync(engines, 'mine')
    expect(removeInstallation(home)).toBe(engines)
    expect(readFileSync(engines, 'utf8')).toBe('mine')
    unlinkSync(engines)
    expect(removeInstallation(home)).toBeUndefined()
  })

  test('--purge deletes everything, also behind a link, but not the plugins the profile links to', () => {
    const home = used()
    const link = join(temp(), 'link')
    symlinkSync(home, link, 'junction')
    purge(link)
    expect([existsSync(home), existsSync(link), existsSync(banner)]).toEqual([false, false, true])
    purge(home)
  })

  test('--purge refuses a directory that holds something else', () => {
    expect(() => purgeable(homedir())).toThrow('contains your home directory')
    expect(() => purgeable('/')).toThrow('contains your home directory')
    expect(() => purgeable(plant({ 'notes.txt': '' }))).toThrow('does not look like a bundsh directory')
    const home = used()
    mkdirSync(join(home, '.git'))
    expect(() => { purge(home) }).toThrow('is a Git repository')
    expect(existsSync(join(home, '.credentials.yaml'))).toBe(true)
  })

  test('--purge needs a confirmation', async () => {
    const env = freshEnv()
    prepareProfile(env.BUNDSH_HOME as string)
    const asked = await bundsh(env, 'uninstall', '--purge')
    expect(asked.code).toBe(1)
    expect(asked.stderr).toContain('add --yes to confirm')
    expect(existsSync(env.BUNDSH_HOME as string)).toBe(true)
    expect((await bundsh(env, 'uninstall', '--purge', '--yes')).code).toBe(0)
    expect(existsSync(env.BUNDSH_HOME as string)).toBe(false)
    expect((await bundsh(env, 'uninstall', '--all')).code).toBe(1)
  })
})
