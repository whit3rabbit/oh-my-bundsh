/**
 * Install the files that `pack-npm.ts` made as a user would, without Bun, and use them: start, change a plugin, read an
 * image, uninstall. It runs under Node alone, on every system that has an engine.
 *
 * Usage: `node scripts/check-install.mjs [--upgrade] [directory with packages.json]`
 *
 * With `--upgrade` it installs them over the version that npm serves instead, which it downloads, and checks that what
 * the user had is still there.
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
const upgrade = process.argv.includes('--upgrade')
const source = resolve(process.argv.slice(2).find(argument => argument !== '--upgrade') ?? join(import.meta.dirname, '../dist/npm'))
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

/** Everything a user does with one version, from the installation to its removal. */
async function checkInstallation() {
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

  const speechModels = [join(modules(), '@bundsh/speech-models'), join(modules(), 'bundsh/node_modules/@bundsh/speech-models')].find(dir => existsSync(dir))
  check(speechModels, 'npm installs the speech models')
  /** What the speech plugin has of each language. */
  const speech = async (url) => {
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const get = path => fetch(new URL(`/bundsh-speech/${path}`, url), { headers: { cookie } })
    return { get, models: (await (await get('state')).json()).models }
  }

  setWritable(false)
  const first = await withApp([], async (url) => {
    const login = await fetch(url, { redirect: 'manual' })
    const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
    const get = path => fetch(new URL(path, url), { headers: { cookie } })
    const page = await (await get('/')).text()
    for (const name of ['context', 'ghostty', 'git', 'model-switch', 'providers', 'sidebar', 'skills-manager', 'speech', 'system-prompt', 'themes', 'thinking']) {
      const path = new RegExp(`"id":"@bundsh/${name}","url":"([^"]+)"`, 'u').exec(page)?.[1]
      check(path && (await get(`/${path}`)).ok, `a read-only installation serves the browser part of ${name}`)
    }
    const { models, get: getSpeech } = await speech(url)
    const included = Object.keys(models).filter(id => models[id].state === 'included')
    check(included.join() === 'en-ru-uk,zh', `speech is there for English and Chinese: ${included}`)
    for (const id of included) check((await getSpeech(`model/${id}`)).ok, `and the model ${id} is undamaged`)
  })
  check(first.includes('bundsh plugin list'), 'the first start says how to choose plugins')
  setWritable(true)

  const pluginList = await bundsh('plugin', 'list')
  check(/^on +git\b/mu.test(pluginList) && /^off +inbox\b/mu.test(pluginList), 'lists the plugins')
  await bundsh('plugin', 'disable', 'banner')
  check(/^off +banner/mu.test(await bundsh('plugin', 'list')), 'turns a plugin off')
  await bundsh('plugin', 'enable', 'banner')
  check(/^on +banner/mu.test(await bundsh('plugin', 'list')), 'turns it on again')

  // As after an update that moved the installation, such as another Node version of nvm. The links must follow.
  const moved = join(root, 'npm prefix 2')
  await move(prefix, moved)
  prefix = moved
  // npm leaves out an optional package when it cannot get it. Speech must then offer a download instead.
  rmSync(speechModels.replace(join(root, 'npm prefix'), moved), { recursive: true })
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
  const second = await withApp(windows ? ['--patch', `"${patch}"`] : ['--patch', patch], async (url, until) => {
    check((await speech(url)).models.zh.state === 'missing', 'starts without the speech models too')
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
}

/** The plugins that `bundsh plugin list` shows, each with whether it is on. */
async function plugins() {
  return new Map([...(await bundsh('plugin', 'list')).matchAll(/^(on|off) +(\S+)/gmu)].map(([, state, name]) => [name, state === 'on']))
}

/** Requests to the themes plugin, signed in as its page is. */
async function themes(url, path, body) {
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  const response = await fetch(new URL(`/api/bundsh-themes/${path}`, url), body
    ? { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-bundsh-themes': '1' }, body: JSON.stringify(body) }
    : { headers: { cookie } })
  if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`)
  return (await response.json()).data
}

/** Put a plugin of our own into the profile. Returns the options that turn it on. */
function plant(name, code, config = {}) {
  const dir = join(home, 'profiles/bundsh/node_modules/@check', name)
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'package.json'), `{ "name": "@check/${name}", "version": "0.0.0", "type": "module", "main": "./index.js" }`)
  writeFileSync(join(dir, 'index.js'), code)
  const patch = join(root, `${name}.yml`)
  writeFileSync(patch, JSON.stringify([{ insert: [{ id: `check-${name}`, name: `@check/${name}`, config }] }]))
  return ['--patch', patch]
}

/**
 * Update as a user does, from what npm serves to what was packed: with a session, a theme, one plugin off that stays and
 * those off that are part of another one now. CHANGELOG.md promises that the first is still off, and the others on.
 */
async function checkUpgrade() {
  if (windows) throw new Error('--upgrade was never tried on Windows')
  mkdirSync(cwd)
  const installed = () => JSON.parse(readFileSync(join(modules(), 'bundsh/package.json'), 'utf8'))
  const ours = manifest => Object.keys(manifest.dependencies).filter(name => name.startsWith('@bundsh/')).map(name => name.slice('@bundsh/'.length))
  const settings = join(home, 'profiles/bundsh/cordis.patch.yml')

  // Past our own registry, which would answer with the packed version.
  await npm('install', '--global', 'bundsh@latest', '--registry', 'https://registry.npmjs.org/')
  const old = installed()
  const now = ours(manifestOf(join(source, packages.find(({ name }) => name === 'bundsh').file)))
  const before = await plugins()
  const moved = ours(old).filter(name => !now.includes(name) && before.get(name))
  console.log(`    from ${old.version} on npm to the packed ${version}`)

  // A model that follows a script, so the session needs no provider. It runs in the published engine here.
  const [scenarios, output] = [join(root, 'scenarios.json'), join(root, 'outcome.json')]
  writeFileSync(scenarios, JSON.stringify({ kept: { cwd, commands: [{ send: 'Written before the update' }] } }))
  const agent = plant('agent', readFileSync(join(import.meta.dirname, '../tests/fixtures/scripted-agent.js'), 'utf8'), { scenarios, output })
  await withApp(agent, async (url, until) => {
    await until(/scripted agents finished/u)
    const { error } = JSON.parse(readFileSync(output, 'utf8'))
    if (error) throw new Error(error)
    await themes(url, 'select', { id: 'nord' })
  })
  await bundsh('plugin', 'disable', 'banner')
  const kept = readFileSync(settings, 'utf8')
  for (const name of moved) await bundsh('plugin', 'disable', name)
  const off = await plugins()
  check(['banner', ...moved].every(name => off.get(name) === false), `${old.version} turns off banner${moved.map(name => `, ${name}`).join('')}`)

  // Until the version is raised for a release, both have the same, and npm could leave the old files in place.
  const leftover = join(modules(), 'bundsh/leftover')
  writeFileSync(leftover, '')
  await npm('install', '--global', 'bundsh@latest')
  check(!existsSync(leftover) && installed().version === version && ours(installed()).join() === now.join(), 'npm installs the packed version over it')

  const reader = plant('reader', `
    export const name = 'check-reader'
    export const inject = ['sessionController']
    export async function apply(ctx) {
      const { signal } = new AbortController()
      const list = ctx.sessionController.list({}, signal)
      const events = ctx.sessionController.events({ address: { kind: 'session', sessionId: 'scripted-kept' } }, signal)
      Promise.all([list, events]).then(
        ([{ items }, page]) => { console.error('SESSION ' + items.map(item => item.sessionId) + ' ' + JSON.stringify(page).includes('Written before the update')) }, error => { console.error('SESSION failed ' + error.stack) })
    }`)
  const first = await withApp(reader, async (url, until) => {
    const [line] = await until(/^SESSION .*$/mu)
    check(line === 'SESSION scripted-kept true', `the session is still there, with its message: ${line}`)
    check((await themes(url, 'state')).selected === 'nord', 'and so is the theme')
  })
  check(!first.includes('bundsh plugin list'), 'the first start after the update is not taken for the first of all')
  // The engine names a switch of a plugin that is gone only here, not when it starts.
  const problems = `${first}\n${await bundsh('--dump-config')}`.split('\n').filter(line => /^(?:bundsh: |dsh: |warn|error)/iu.test(line))
  check(problems.length === 0, `neither bundsh nor its engine complains about the profile${problems.map(line => `\n    ${line}`).join('')}`)
  const after = await plugins()
  check(after.get('banner') === false, 'banner is still off')
  for (const name of moved) {
    const into = /is part of (\S+) now/u.exec(await fail('plugin', 'disable', name))?.[1]
    check(into && after.get(into), `${name} is part of ${into ?? 'no plugin that bundsh names'} now, and on again`)
  }
  if (moved.length === 0) console.log(`    no plugin of ${old.version} is part of another one now`)
  const text = readFileSync(settings, 'utf8')
  check(text.startsWith(kept) && !moved.some(name => text.includes(`bundsh-${name}`)), 'the profile keeps the rest of its settings, and no switch of a plugin that is gone')
}

try {
  await (upgrade ? checkUpgrade() : checkInstallation())
  console.log('\nEverything works.')
} finally {
  registry.close()
  if (existsSync(modules())) setWritable(true)
  rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 })
}
