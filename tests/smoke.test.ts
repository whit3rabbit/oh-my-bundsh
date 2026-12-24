/** Runs the launcher from source against the engine from `bun run engine:build`, or the one BUNDSH_DSH_BIN names. */
import { afterAll, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { engineDir, installEngine } from '../packages/launcher/src/engine.ts'
import { prepareProfile } from '../packages/launcher/src/profile.ts'

const packages = resolve(import.meta.dir, '../packages')
const cli = join(packages, 'launcher/src/cli.ts')
const engine = resolve(process.env.BUNDSH_DSH_BIN || resolve(import.meta.dir, `../dist/engine/dsh-bun${process.platform === 'win32' ? '.exe' : ''}`))
if (!existsSync(engine)) throw new Error(`No engine at ${engine}. Run: bun run engine:build`)

const temps: string[] = []
function temp(): string {
  const dir = mkdtempSync(join(tmpdir(), 'bundsh-test-'))
  temps.push(dir)
  return dir
}
afterAll(() => { for (const dir of temps) rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) })

/** A user who has never run bundsh, without the tester's own harness settings. */
function freshEnv(extra: Record<string, string> = {}): Record<string, string | undefined> {
  const inherited = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(?:DSH_|BUNDSH_|DEEPSEEK_|no_proxy$)/iu.test(key)))
  return { ...inherited, BUNDSH_HOME: temp(), BUNDSH_DSH_BIN: engine, ...extra }
}

/** Start the Web UI, keep it up for `ms`, stop it, and return everything it printed. */
async function boot(cwd: string, ms: number, env = freshEnv()): Promise<{ output: string; code: number }> {
  const child = Bun.spawn([cli, '--no-open', '--port', '0'], { cwd, env, stdin: 'ignore', stdout: 'pipe', stderr: 'pipe' })
  const output = Promise.all([new Response(child.stdout).text(), new Response(child.stderr).text()])
  await Bun.sleep(ms)
  child.kill('SIGTERM')
  const code = await child.exited
  return { output: (await output).join('\n'), code }
}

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
    const { output, code } = await boot(temp(), 12_000, env)
    expect(output).toContain('dsh web: http://127.0.0.1:')
    expect(output).toMatch(/^bundsh plugins \d/mu)
    // The engine only warns when one of our packages fails, then starts without it.
    expect(output).not.toContain('skipping profile bundle')
    expect(output).not.toMatch(/@bundsh\/.*(?:failed|pending)/u)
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
  const { output } = await boot(repo, 6_000)
  expect(output).toContain('dsh web: http://127.0.0.1:')
  expect(output).not.toContain('PLANTED')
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
