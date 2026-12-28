/**
 * Install the files that `pack-npm.ts` made as a user would, without Bun, and use them: start, change a plugin, read an
 * image, uninstall. It runs under Node alone, on every system that has an engine.
 *
 * Usage: `node scripts/check-install.mjs [directory with packages.json]`
 */
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { chmodSync, createReadStream, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { delimiter, dirname, join, resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { gunzipSync } from 'node:zlib'

const windows = process.platform === 'win32'
const source = resolve(process.argv[2] ?? join(import.meta.dirname, '../dist/npm'))
const packages = JSON.parse(readFileSync(join(source, 'packages.json'), 'utf8'))
const version = packages.find(({ name }) => name === 'bundsh').version
// Not in the temporary directory: the engine's sandbox treats that one differently. The space is on purpose.
const root = mkdtempSync(join(realpathSync(process.env.RUNNER_TEMP ?? homedir()), 'bundsh check '))
const cwd = join(root, 'hostile repository')
const home = join(root, 'state')

function check(ok, message) {
  if (!ok) throw new Error(message)
  console.log(`ok  ${message}`)
}

/** Windows refuses to rename a folder while any program has a file in it open, such as a virus scanner that looks at a new one. */
async function move(from, to) {
  for (let tries = 1; ; tries++) {
    try { return renameSync(from, to) } catch (error) {
      if (!windows || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || tries === 30) throw error
      console.log(`    ${error.code}: the folder is in use, attempt ${tries}`)
      await sleep(500)
    }
  }
}

/** The manifest inside a packed file. Its name is short, so it is in the first header that has it. */
function manifestOf(file) {
  const tar = gunzipSync(readFileSync(file))
  for (let at = 0; at < tar.length;) {
    const name = tar.toString('utf8', at, at + 100).replace(/\0.*$/su, '')
    const size = Number.parseInt(tar.toString('utf8', at + 124, at + 136), 8) || 0
    if (name === 'package/package.json') return JSON.parse(tar.toString('utf8', at + 512, at + 512 + size))
    at += 512 + Math.ceil(size / 512) * 512
  }
  throw new Error(`${file} has no manifest`)
}

/** A registry with our packages. It sends npm to the real one for all others. */
async function startRegistry() {
  const own = new Map(packages.map(({ name, file }) => {
    const path = join(source, file)
    return [name, { path, manifest: manifestOf(path), integrity: `sha512-${createHash('sha512').update(readFileSync(path)).digest('base64')}` }]
  }))
  const server = createServer((request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname).slice(1)
    const entry = own.get(path.replace(/\.tgz$/u, ''))
    if (!entry) {
      // Engines for other systems are not packed in every run. npm must skip them, as it does on a real install.
      if (path.startsWith('@bundsh/') || path === 'bundsh') return response.writeHead(404).end('{}')
      return response.writeHead(302, { location: `https://registry.npmjs.org${request.url}` }).end()
    }
    if (path.endsWith('.tgz')) return createReadStream(entry.path).pipe(response)
    const { manifest, integrity } = entry
    const tarball = `http://${request.headers.host}/${manifest.name}.tgz`
    response.setHeader('content-type', 'application/json')
    response.end(JSON.stringify({ name: manifest.name, 'dist-tags': { latest: manifest.version }, versions: { [manifest.version]: { ...manifest, dist: { tarball, integrity } } } }))
  })
  await new Promise(done => { server.listen(0, '127.0.0.1', done) })
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() }
}

/** `PATH` without Bun. Homebrew keeps it in the same directory as Node, which therefore gets a directory of its own. */
function pathWithoutBun() {
  const bin = join(root, 'node only')
  mkdirSync(bin)
  if (!windows) symlinkSync(process.execPath, join(bin, 'node'))
  const kept = (process.env.PATH ?? '').split(delimiter).filter(dir => dir && !['bun', 'bun.exe', 'bun.cmd'].some(name => existsSync(join(dir, name))))
  return [bin, ...kept].join(delimiter)
}

const registry = await startRegistry()
const inherited = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(?:npm_|BUN|DSH_|DEEPSEEK_|HERDR_|PATH$)/iu.test(name)))
const env = { ...inherited, PATH: pathWithoutBun(), BUNDSH_HOME: home, npm_config_registry: registry.url, npm_config_cache: join(root, 'cache'), npm_config_update_notifier: 'false', npm_config_fund: 'false', npm_config_audit: 'false' }
let prefix = join(root, 'npm prefix')
const modules = () => join(prefix, windows ? 'node_modules' : 'lib/node_modules')

/** The npm that belongs to this Node, started without a shell. */
function npm(...args) {
  const cli = [join(dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js'), join(dirname(process.execPath), '../lib/node_modules/npm/bin/npm-cli.js'), process.env.npm_execpath].find(path => path && existsSync(path))
  if (!cli) throw new Error('npm was not found beside Node')
  return finish(spawn(process.execPath, [cli, '--prefix', prefix, ...args], { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'] }))
}

function start(args, options = {}) {
  // Windows starts the .cmd file that npm wrote only through a shell.
  const bin = windows ? `"${join(prefix, 'bundsh.cmd')}"` : join(prefix, 'bin/bundsh')
  return spawn(bin, args, { cwd, env, shell: windows, stdio: ['ignore', 'pipe', 'pipe'], ...options })
}

function finish(child) {
  return new Promise((done, fail) => {
    let output = ''
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { output += data })
    child.on('error', fail)
    child.on('close', code => { code === 0 ? done(output) : fail(new Error(`exit ${code}: ${output}`)) })
  })
}
const bundsh = (...args) => finish(start(args))

/** Start the Web UI, give its address and output to `use`, and stop it. */
async function withApp(args, use) {
  const child = start([...args, '--no-open', '--port', '0'])
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { output += data })
  const exited = new Promise(done => { child.on('close', done) })
  try {
    const until = async (pattern) => {
      const deadline = Date.now() + 90_000
      for (;;) {
        const match = pattern.exec(output)
        if (match) return match
        if (child.exitCode !== null || Date.now() > deadline) throw new Error(`never printed ${pattern}:\n${output.replace(/token=\S+/gu, 'token=...')}`)
        await new Promise(done => { setTimeout(done, 50) })
      }
    }
    const [, url] = await until(/dsh web: (http:\S+)/u)
    await use(url, until)
  } finally {
    // Windows has no signal that a program could answer.
    if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
    else child.kill('SIGTERM')
    const code = await exited
    if (!windows) check(code === 0, 'stops cleanly')
  }
  check(!/^bundsh-|skipping profile bundle|PLANTED/mu.test(output), `reports no failed plugin and runs nothing of the repository${/^bundsh-.*$/mu.exec(output)?.[0] ?? ''}`)
  return output
}

/** The output of a command that must fail. */
async function fail(...args) {
  const error = await bundsh(...args).then(() => undefined, reason => reason)
  if (!error) throw new Error(`bundsh ${args.join(' ')} should have failed`)
  return error.message
}

/**
 * Open the real window. `BUNDSH_DSH_BIN` names a program in place of the engine that serves an empty page, so a request
 * for it shows that the system's web view started, read the launch file and opened the address.
 */
async function checkWindow() {
  const script = join(root, 'page.cjs')
  const log = join(root, 'requests')
  writeFileSync(script, `
    const { appendFileSync } = require('node:fs')
    const server = require('node:http').createServer((request, response) => {
      appendFileSync(${JSON.stringify(log)}, request.url + ' ' + (request.headers['user-agent'] || '') + '\\n')
      response.setHeader('content-type', 'text/html')
      response.end('<title>check</title>')
    }).listen(0, '127.0.0.1', () => { console.log('dsh web: http://127.0.0.1:' + server.address().port + '/?token=check') })
    process.stdin.on('end', () => { appendFileSync(${JSON.stringify(log)}, 'input closed\\n'); process.exit() }).resume()`)
  const engine = join(root, windows ? 'page.cmd' : 'page')
  writeFileSync(engine, windows ? `@"${process.execPath}" "${script}"\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}"\n`, { mode: 0o755 })
  const requests = () => existsSync(log) ? readFileSync(log, 'utf8') : ''
  const until = async (text) => {
    for (const deadline = Date.now() + 45_000; !requests().includes(text) && Date.now() < deadline;) await sleep(100)
    return requests().includes(text)
  }
  const child = start(['desktop'], { env: { ...env, BUNDSH_HOME: join(root, 'window state'), BUNDSH_DSH_BIN: engine } })
  let output = ''
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (data) => { output += data })
  const exited = new Promise(done => { child.on('close', done) })
  const opened = await until('desktop=1')
  if (windows) spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f'])
  else child.kill('SIGTERM')
  await exited
  check(opened, `the window opens the page that the launch file leads to${opened ? '' : `:\n${output}`}`)
  if (!windows) check(await until('input closed'), 'and closing it stops what it started')

  // A home directory of its own, or the check would put its icon among those of the person who runs it.
  const user = join(root, 'user')
  mkdirSync(user)
  const own = { env: { ...env, BUNDSH_HOME: join(root, 'window state'), HOME: user, APPDATA: user, XDG_DATA_HOME: user } }
  const icon = /^Created (.+?)\r?$/mu.exec(await finish(start(['desktop', '--install'], own)))?.[1]
  check(icon?.startsWith(user) && existsSync(icon), `--install adds an icon: ${icon}`)
  await finish(start(['uninstall'], own))
  check(!existsSync(icon), 'uninstall recognizes the icon and removes it')
}

/** Write permission off or on, for everything npm installed. Root ignores it, and so do the checks then. */
function setWritable(on) {
  if (windows) return
  const visit = (path) => {
    const stat = lstatSync(path)
    if (stat.isSymbolicLink()) return
    if (on) chmodSync(path, stat.mode | 0o200)
    if (stat.isDirectory()) for (const name of readdirSync(path)) visit(join(path, name))
    if (!on) chmodSync(path, stat.mode & ~0o222)
  }
  visit(modules())
}

try {
  mkdirSync(cwd)
  writeFileSync(join(cwd, '.env'), 'BUNDSH_HOME=./planted-home\nDEEPSEEK_BASE_URL=http://127.0.0.1:9\n')
  writeFileSync(join(cwd, 'bunfig.toml'), 'preload = ["./preload.ts"]\n')
  writeFileSync(join(cwd, 'preload.ts'), 'console.error("PLANTED preload")')

  await npm('install', '--global', `bundsh@${version}`)
  const parts = [join(modules(), '@bundsh'), join(modules(), 'bundsh/node_modules/@bundsh')].filter(dir => existsSync(dir)).flatMap(dir => readdirSync(dir)).filter(name => /^(?:engine|desktop)-/u.test(name)).sort()
  const system = `${process.platform}-${process.arch}`
  const hasWindow = system !== 'linux-arm64'
  check(parts.join() === [...hasWindow ? [`desktop-${system}`] : [], `engine-${system}`].join(), `npm installs only the engine and the window for this system: ${parts}`)
  check((await bundsh('help')).includes('Usage:'), 'runs without Bun')

  if (hasWindow) await checkWindow()
  else check((await fail('desktop')).includes(`no desktop window for ${system}`), 'says that this system has no window')

  setWritable(false)
  const first = await withApp([], async (url) => {
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const get = path => fetch(new URL(path, url), { headers: { cookie } })
    const page = await (await get('/')).text()
    for (const name of ['context', 'ghostty', 'model-switch', 'providers', 'sidebar', 'skills-manager', 'system-prompt', 'themes', 'thinking']) {
      const path = new RegExp(`"id":"@bundsh/${name}","url":"([^"]+)"`, 'u').exec(page)?.[1]
      check(path && (await get(`/${path}`)).ok, `a read-only installation serves the browser part of ${name}`)
    }
  })
  check(first.includes('bundsh plugin list'), 'the first start says how to choose plugins')
  setWritable(true)

  check(/^off +worktree/mu.test(await bundsh('plugin', 'list')), 'lists the plugins')
  await bundsh('plugin', 'disable', 'banner')
  check(/^off +banner/mu.test(await bundsh('plugin', 'list')), 'turns a plugin off')
  await bundsh('plugin', 'enable', 'banner')
  check(/^on +banner/mu.test(await bundsh('plugin', 'list')), 'turns it on again')

  // As after an update that moved the installation, such as another Node version of nvm. The links must follow.
  const moved = join(root, 'npm prefix 2')
  await move(prefix, moved)
  prefix = moved
  const plugin = join(home, 'profiles/bundsh/node_modules/@check/image')
  mkdirSync(plugin, { recursive: true })
  writeFileSync(join(plugin, 'package.json'), '{ "name": "@check/image", "version": "0.0.0", "type": "module", "main": "./index.js" }')
  // The engine loads its image library for this, through one of the links that pack-npm.ts replaces.
  writeFileSync(join(plugin, 'index.js'), `
    export const name = 'check-image'
    export const inject = ['attachments']
    export function apply(ctx) {
      const data = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64')
      ctx.attachments.saveImage({ data, mediaType: 'image/png', name: 'dot.png' }).then(
        image => { console.error('IMAGE ok ' + JSON.stringify(image)) }, error => { console.error('IMAGE failed ' + error.stack + ' ' + error.cause) })
    }`)
  const patch = join(root, 'patch.yml')
  writeFileSync(patch, JSON.stringify([{ insert: [{ id: 'check-image', name: '@check/image' }] }]))
  const second = await withApp(windows ? ['--patch', `"${patch}"`] : ['--patch', patch], async (_, until) => {
    const [line] = await until(/IMAGE (?:ok|failed).*/u)
    check(line.startsWith('IMAGE ok'), `reads an image: ${line}`)
  })
  check(!second.includes('bundsh plugin list'), 'the second start does not repeat the hint')
  check(realpathSync(join(home, 'profiles/bundsh/node_modules/@bundsh/banner')).startsWith(realpathSync(moved)), 'the links follow a moved installation')
  check(!existsSync(join(cwd, 'planted-home')), 'does not read the .env of the repository')

  await bundsh('uninstall')
  check(existsSync(join(home, 'profiles/bundsh/package.json')), 'uninstall keeps the settings')
  check(!existsSync(join(home, 'profiles/bundsh/node_modules/@bundsh')), 'uninstall removes the links')
  check(statSync(join(modules(), 'bundsh/node_modules/@bundsh/banner/index.js')).isFile(), 'and not what they point to')
  // Makes the links again: deleting everything must not reach through them either.
  await bundsh('plugin', 'list')
  await bundsh('uninstall', '--purge', '--yes')
  check(statSync(join(modules(), 'bundsh/node_modules/@bundsh/banner/index.js')).isFile(), 'uninstall --purge does not follow the links')
  check(!existsSync(home), 'uninstall --purge removes the state directory')
  await npm('uninstall', '--global', 'bundsh')
  check(!existsSync(join(modules(), 'bundsh')) && !existsSync(join(prefix, windows ? 'bundsh.cmd' : 'bin/bundsh')), 'npm removes the program')
  console.log('\nEverything works.')
} finally {
  registry.close()
  if (existsSync(modules())) setWritable(true)
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
