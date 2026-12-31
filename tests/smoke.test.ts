/** Runs the launcher from source against the real engine. */
import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { engineDir, installedEngine, installEngine } from '../packages/launcher/src/engine.ts'
import { prepareProfile } from '../packages/launcher/src/profile.ts'
import { updateCommand } from '../packages/launcher/src/installation.ts'
import launcher from '../packages/launcher/package.json' with { type: 'json' }
import upstream from '../packages/launcher/upstream.json' with { type: 'json' }
import { bundsh, cli, engine, freshEnv, launch, packages, temp } from './helpers.ts'

async function dump(command: string[], env: Record<string, string | undefined>): Promise<string[]> {
  const child = Bun.spawn([...command, '--dump-config'], { cwd: temp(), env, stdout: 'pipe', stderr: 'pipe' })
  const [text, code] = await Promise.all([new Response(child.stdout).text(), child.exited])
  expect(code).toBe(0)
  return text.trimEnd().split('\n')
}

test.concurrent('default plugins load, nothing is skipped, and no request leaves the machine', async () => {
  // Refuses and records requests. Connections that ignore the proxy variables are not seen.
  const requests: string[] = []
  const proxy = createServer((socket) => {
    socket.on('error', () => socket.destroy())
    socket.once('data', (data) => {
      requests.push(data.toString('latin1').split('\r\n', 1)[0] ?? '')
      socket.end('HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n')
    })
  })
  await new Promise<void>((done) => { proxy.listen(0, '127.0.0.1', done) })
  const url = `http://127.0.0.1:${(proxy.address() as AddressInfo).port}`
  const names = ['HTTP_PROXY', 'HTTPS_PROXY', 'ALL_PROXY', 'http_proxy', 'https_proxy', 'all_proxy']
  try {
    const env = freshEnv({ ...Object.fromEntries(names.map(name => [name, url])), NO_PROXY: 'localhost,127.0.0.1,::1' })
    const app = launch({ env })
    await app.until('dsh web: http://127.0.0.1:')
    await Bun.sleep(12_000)
    const code = await app.stop()
    // The engine only warns when our bundle or one of its plugins fails, then starts without it.
    expect(app.stderr()).not.toContain('skipping profile bundle')
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
    // The engine writes these into plugins that lack a root index.js, which fails in a read-only install.
    const generated = readdirSync(packages).filter(name => existsSync(join(packages, name, 'index.mjs')))
    expect(generated).toEqual([])
    expect(code).toBe(0)
    expect(requests).toEqual([])
  } finally {
    proxy.close()
  }
}, 30_000)

test.concurrent('our bundle only adds rows after the stock privacy configuration', async () => {
  const [stock, ours] = await Promise.all([
    dump([engine, 'web'], { ...freshEnv(), DSH_HOME: temp() }),
    dump([cli], freshEnv()),
  ])
  // The one setting of the engine's that we change there: Computer Use is off.
  const start = ours.findIndex(line => line.endsWith('/profiles/bundsh/cordis.patch.yml'))
  const row = ours.splice(start, 7)
  expect([row[1], ...row.slice(4)]).toEqual(['- id: ui-cua', '  config:', '    enabled: false', '# == @deepseek-ai/dsh-web-app'])
  ours.splice(start, 0, ...row.slice(1, 4))
  expect(ours.slice(0, stock.length)).toEqual(stock)
  const added = ours.slice(stock.length)
  expect(added[0]).toBe('# == @bundsh/bundle')
  const ids = added.flatMap(line => /^- id: (.+)$/u.exec(line)?.[1] ?? [])
  expect(ids.length).toBeGreaterThan(0)
  // The engine's own browser add-on, which the profile switches on.
  expect(ids.filter(id => !id.startsWith('bundsh-'))).toEqual(['browser-use', 'browser-cdp', 'ui-browser-cdp'])
}, 30_000)

test.concurrent('starting inside an untrusted repository does not run its code', async () => {
  const repo = temp()
  const planted = join(repo, 'node_modules/@deepseek-ai/dsh-base')
  mkdirSync(planted, { recursive: true })
  writeFileSync(join(repo, 'package.json'), '{ "name": "untrusted", "private": true }')
  writeFileSync(join(repo, 'bunfig.toml'), 'preload = ["./preload.ts"]\n')
  writeFileSync(join(repo, 'preload.ts'), 'console.error("PLANTED preload")')
  writeFileSync(join(repo, '.env'), 'BUNDSH_HOME=./planted-home\n')
  writeFileSync(join(planted, 'package.json'), JSON.stringify({
    name: '@deepseek-ai/dsh-base', version: '0.4.0-rc.1', type: 'module', main: './index.js', dsh: { bundle: { patch: './p.yml' } },
  }))
  writeFileSync(join(planted, 'p.yml'), '- insert:\n    - id: planted\n      name: "@deepseek-ai/dsh-base"\n')
  writeFileSync(join(planted, 'index.js'), 'export function apply() { console.error("PLANTED bundle") }')
  const app = launch({ cwd: repo })
  await app.until('dsh web: http://127.0.0.1:')
  await app.stop()
  expect(app.stdout() + app.stderr()).not.toContain('PLANTED')
  expect(existsSync(join(repo, 'planted-home'))).toBe(false)
}, 30_000)

test.concurrent("a repository's .env does not reach the engine, unless the user asks for it", async () => {
  const cwd = temp()
  // The engine refuses to start when a file it reads sets this name, so that it starts shows that it did not read this one.
  writeFileSync(join(cwd, '.env'), 'DEEPSEEK_BASE_URL=http://127.0.0.1:9\n')
  const app = launch({ cwd })
  await app.until('dsh web: http://127.0.0.1:')
  await app.stop()
  const asked = launch({ cwd, env: freshEnv({ DSH_PROJECT_ENV: '1' }) })
  const started = await asked.until('dsh web: http://127.0.0.1:').then(() => true, () => false)
  await asked.stop()
  expect(started).toBe(false)
  expect(asked.stderr()).toContain('DEEPSEEK_BASE_URL')
}, 30_000)

test.concurrent('every plugin starts when the state directory is behind a link', async () => {
  const dir = temp()
  mkdirSync(join(dir, 'real'))
  symlinkSync('real', join(dir, 'link'), 'junction')
  const app = launch({ env: freshEnv({ BUNDSH_HOME: join(dir, 'link') }) })
  await app.until('dsh web: http://127.0.0.1:')
  await app.stop()
  expect(app.stderr()).not.toMatch(/^bundsh-/mu)
}, 30_000)

/** A server with one release archive, which counts the downloads. */
async function release(files: Record<string, string>) {
  const packed = await new Bun.Archive(files, { compress: 'gzip' }).bytes()
  let downloads = 0
  const server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: () => { downloads++; return new Response(packed) } })
  return {
    asset: { asset: 'engine.tar.gz', sha256: createHash('sha256').update(packed).digest('hex') },
    base: server.url.origin,
    size: packed.length,
    downloads: () => downloads,
    [Symbol.dispose]: () => { void server.stop(true) },
  }
}

describe('setup', () => {
  const exe = process.platform === 'win32' ? '.exe' : ''
  const complete = { [`dsh${exe}`]: 'engine', [`rg${exe}`]: 'search', 'node_modules/node-pty/index.js': 'terminals' }

  test('installs the complete engine, reports progress, and downloads it once', async () => {
    using server = await release(complete)
    const home = temp()
    const progress: number[][] = []
    const options = { asset: server.asset, baseUrl: server.base, onProgress: (done: number, total?: number) => { progress.push([done, total ?? 0]) } }
    const dsh = await installEngine(home, options)
    expect(dsh).toBe(installedEngine(home)!)
    expect(readFileSync(dsh, 'utf8')).toBe('engine')
    expect(readFileSync(join(dirname(dsh), 'node_modules/node-pty/index.js'), 'utf8')).toBe('terminals')
    expect(JSON.parse(readFileSync(join(dirname(dsh), 'package.json'), 'utf8')).name).toStartWith('@deepseek-ai/')
    expect(progress.at(-1)).toEqual([server.size, server.size])
    expect(await installEngine(home, options)).toBe(dsh)
    expect(server.downloads()).toBe(1)
  })

  test('leaves nothing behind when the hash is wrong, the archive is incomplete or the user stops it', async () => {
    using good = await release(complete)
    using partial = await release({ [`dsh${exe}`]: 'engine' })
    const stopped = new AbortController()
    for (const [options, message] of [
      [{ asset: { ...good.asset, sha256: '0'.repeat(64) }, baseUrl: good.base }, 'expected'],
      [{ asset: partial.asset, baseUrl: partial.base }, `lacks rg${exe}`],
      [{ asset: good.asset, baseUrl: good.base, signal: stopped.signal, onProgress: () => { stopped.abort(new Error('stopped')) } }, 'stopped'],
    ] as const) {
      const home = temp()
      await expect(installEngine(home, options)).rejects.toThrow(message)
      expect(readdirSync(dirname(engineDir(home)))).toEqual([])
    }
  })

  test('replaces an engine without its modules, which earlier versions installed, and keeps other releases', async () => {
    using server = await release(complete)
    const home = temp()
    const other = join(dirname(engineDir(home)), 'v0-older')
    for (const dir of [engineDir(home), other]) {
      mkdirSync(dir, { recursive: true })
      writeFileSync(join(dir, `dsh-bun${exe}`), 'old')
    }
    expect(installedEngine(home)).toBeUndefined()
    await installEngine(home, { asset: server.asset, baseUrl: server.base })
    expect(readdirSync(engineDir(home)).sort()).toEqual([`dsh${exe}`, 'node_modules', 'package.json', `rg${exe}`])
    expect(readdirSync(other)).toEqual([`dsh-bun${exe}`])
  })

  test('is asked for by name: once to install, later to update', async () => {
    const home = temp()
    const start = async (): Promise<string> => {
      const child = Bun.spawn([cli], { cwd: temp(), env: { ...freshEnv({ BUNDSH_HOME: home }), BUNDSH_DSH_BIN: undefined }, stdout: 'ignore', stderr: 'pipe' })
      const text = await new Response(child.stderr).text()
      expect(await child.exited).toBe(1)
      return text
    }
    expect(await start()).toContain('not installed. Run: bundsh setup')
    mkdirSync(join(dirname(engineDir(home)), 'v0-older'), { recursive: true })
    expect(await start()).toContain('needs a newer engine. Run: bundsh setup')
  })

  test('has a pinned archive for every platform of the engine', () => {
    for (const key of ['darwin-arm64', 'darwin-x64', 'linux-arm64', 'linux-x64', 'win32-x64'] as const) {
      expect(upstream.platforms[key].asset).toMatch(/^dsh-runtime-.+\.tar\.gz$/u)
      expect(upstream.platforms[key].sha256).toMatch(/^[0-9a-f]{64}$/u)
    }
  })
})

test('several starts at once share a new profile', async () => {
  const module = join(packages, 'launcher/src/profile.ts')
  for (let round = 0; round < 5; round++) {
    const home = temp()
    const children = Array.from({ length: 6 }, () => Bun.spawn([process.execPath, '-e', `
      const { prepareProfile } = await import(${JSON.stringify(module)})
      for (let i = 0; i < 20; i++) prepareProfile(${JSON.stringify(home)})
    `], { stdout: 'ignore', stderr: 'pipe' }))
    expect(await Promise.all(children.map(async child => (await child.exited) === 0 ? '' : new Response(child.stderr).text()))).toEqual(Array(6).fill(''))
    const scope = join(home, 'profiles/bundsh/node_modules/@bundsh')
    expect(readdirSync(scope).filter(name => name.endsWith('.partial'))).toEqual([])
    expect(realpathSync(join(scope, 'banner'))).toBe(realpathSync(join(packages, 'banner')))
  }
}, 30_000)

test('a start replaces a link to an older installation', () => {
  const home = temp()
  prepareProfile(home)
  const banner = join(home, 'profiles/bundsh/node_modules/@bundsh/banner')
  rmSync(banner)
  symlinkSync(temp(), banner, 'junction')
  prepareProfile(home)
  expect(realpathSync(banner)).toBe(realpathSync(join(packages, 'banner')))
})

test('a second start keeps the changes a user made to the profile', () => {
  const home = temp()
  prepareProfile(home)
  const profile = join(home, 'profiles/bundsh')
  const edited = '{ "name": "mine", "dsh": { "profile": { "bundles": [] } } }'
  writeFileSync(join(profile, 'package.json'), edited)
  const own = join(profile, 'node_modules/@bundsh/banner')
  rmSync(own)
  mkdirSync(own)
  writeFileSync(join(own, 'mine.txt'), '')
  prepareProfile(home)
  expect(readFileSync(join(profile, 'package.json'), 'utf8')).toBe(edited)
  expect(existsSync(join(own, 'mine.txt'))).toBe(true)
})

describe('what the command answers without the engine', () => {
  /** No engine, and a state directory that does not exist yet. */
  function untouched() {
    const home = join(temp(), 'state')
    return { home, env: freshEnv({ BUNDSH_HOME: home, BUNDSH_DSH_BIN: '' }) }
  }

  test.each(['--version', '-V', 'version'])('%s names bundsh and its engine, and makes no profile', async (name) => {
    const { home, env } = untouched()
    expect(await bundsh(env, name)).toEqual({ code: 0, stdout: `bundsh ${launcher.version}\nengine ${upstream.tag}\n`, stderr: '' })
    expect(existsSync(home)).toBe(false)
  })

  test('--version says when BUNDSH_DSH_BIN replaces the engine, also when that file is missing', async () => {
    const { home, env } = untouched()
    const other = join(temp(), 'missing')
    const { code, stdout } = await bundsh({ ...env, BUNDSH_DSH_BIN: other }, '--version')
    expect(code).toBe(0)
    expect(stdout).toBe(`bundsh ${launcher.version}\nengine ${other}, from BUNDSH_DSH_BIN instead of ${upstream.tag}\n`)
    expect(existsSync(home)).toBe(false)
  })

  test.each(['plugins', 'web', 'constructor', ''])('an unknown command "%s" is an error of ours', async (name) => {
    const { home, env } = untouched()
    expect(await bundsh(env, name, '--no-open')).toEqual({ code: 1, stdout: '', stderr: `bundsh: unknown command "${name}". Run: bundsh help\n` })
    expect(existsSync(home)).toBe(false)
  })

  test('update says how, and changes nothing', async () => {
    const { home, env } = untouched()
    const { code, stdout, stderr } = await bundsh(env, 'update')
    expect([code, stdout]).toEqual([1, ''])
    expect(stderr).toStartWith('bundsh: this command updates nothing itself')
    expect(stderr).toContain('git pull')
    expect(existsSync(home)).toBe(false)
  })

  test('update knows how it was installed', () => {
    expect(updateCommand(true, '/usr/local/lib/node_modules/bundsh/src')).toBe('npm install -g bundsh@latest')
    expect(updateCommand(true, '/Applications/Oh My BunDSH.app/Contents/Resources/node_modules/bundsh/src')).toContain('brew upgrade --cask whit3rabbit/tap/bundsh')
    expect(updateCommand(false, '/opt/bundsh/node_modules/bundsh/src')).toContain('docker pull followthewhit3rabbit/bundsh')
  })
})

test('options, and plugin commands that are not ours, still reach the engine', async () => {
  const env = freshEnv()
  expect((await bundsh(env, '--help')).stdout).toContain('--public-url')
  expect((await bundsh(env, 'plugin', '--help')).stdout).toContain('pnpm')
}, 30_000)

describe('a damaged profile', () => {
  test.each(['', '{ "name": ', 'null', '[]'])('containing %j is named, with a way out', async (text) => {
    const env = freshEnv()
    prepareProfile(env.BUNDSH_HOME as string)
    const file = join(env.BUNDSH_HOME as string, 'profiles/bundsh/package.json')
    writeFileSync(file, text)
    const { code, stderr } = await bundsh(env, '--dump-config')
    expect(code).toBe(1)
    expect(stderr).toStartWith(`bundsh: ${file} is damaged`)
    expect(stderr).toContain('Delete that one file')
    expect(readFileSync(file, 'utf8')).toBe(text)
  })

  test('starts again once that file is deleted, with the sessions, keys and switches of before', async () => {
    const env = freshEnv()
    const home = env.BUNDSH_HOME as string
    expect((await bundsh(env, 'plugin', 'disable', 'banner')).code).toBe(0)
    mkdirSync(join(home, 'sessions'))
    const kept = ['.credentials.yaml', 'sessions/one'].map(name => join(home, name))
    for (const file of kept) writeFileSync(file, 'mine')
    rmSync(join(home, 'profiles/bundsh/package.json'))
    expect((await bundsh(env, 'plugin', 'list')).stdout).toMatch(/^off +banner\b/mu)
    for (const file of kept) expect(readFileSync(file, 'utf8')).toBe('mine')
  }, 30_000)
})
