/** Runs the launcher from source against the real engine. */
import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { dirname, join } from 'node:path'
import { engineDir, installEngine } from '../packages/launcher/src/engine.ts'
import { prepareProfile } from '../packages/launcher/src/profile.ts'
import { cli, engine, freshEnv, launch, packages, temp } from './helpers.ts'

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
  expect(ours.slice(0, stock.length)).toEqual(stock)
  const added = ours.slice(stock.length)
  expect(added[0]).toBe('# == @bundsh/bundle')
  const ids = added.flatMap(line => /^- id: (.+)$/u.exec(line)?.[1] ?? [])
  expect(ids.length).toBeGreaterThan(0)
  expect(ids.filter(id => !id.startsWith('bundsh-'))).toEqual([])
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
    name: '@deepseek-ai/dsh-base', version: '0.4.0-alpha.1', type: 'module', main: './index.js', dsh: { bundle: { patch: './p.yml' } },
  }))
  writeFileSync(join(planted, 'p.yml'), '- insert:\n    - id: planted\n      name: "@deepseek-ai/dsh-base"\n')
  writeFileSync(join(planted, 'index.js'), 'export function apply() { console.error("PLANTED bundle") }')
  const app = launch({ cwd: repo })
  await app.until('dsh web: http://127.0.0.1:')
  await app.stop()
  expect(app.stdout() + app.stderr()).not.toContain('PLANTED')
  expect(existsSync(join(repo, 'planted-home'))).toBe(false)
}, 30_000)

test('setup installs only files whose hash matches', async () => {
  using server = Bun.serve({ hostname: '127.0.0.1', port: 0, fetch: request => new Response(new URL(request.url).pathname) })
  const sha256 = (text: string): string => createHash('sha256').update(text).digest('hex')
  const rg = { asset: 'rg', sha256: sha256('/rg') }
  const base = server.url.origin

  const good = temp()
  const dsh = await installEngine(good, { rg, dsh: { asset: 'dsh', sha256: sha256('/dsh') } }, base)
  expect(readFileSync(dsh, 'utf8')).toBe('/dsh')
  expect(JSON.parse(readFileSync(join(dirname(dsh), 'package.json'), 'utf8')).name).toStartWith('@deepseek-ai/')

  const bad = temp()
  await expect(installEngine(bad, { rg, dsh: { asset: 'dsh', sha256: sha256('other') } }, base)).rejects.toThrow('expected')
  expect(readdirSync(engineDir(bad)).filter(file => file.includes('dsh'))).toEqual([])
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
