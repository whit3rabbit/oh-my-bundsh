/**
 * Use an image as a user would, with Docker's default security settings, so it fails when the image needs more than those.
 * A scripted model takes the place of a real one: tests/fixtures/scripted-agent.js.
 *
 * Usage: `node docker/test/smoke.mjs <image> <slim|browser|dev>`. The last one installs a package from npm.
 */
import { execFileSync, spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'

const [image, variant] = process.argv.slice(2)
if (!image || !['slim', 'browser', 'dev'].includes(variant)) throw new Error('usage: node docker/test/smoke.mjs <image> <slim|browser|dev>')
const here = import.meta.dirname
const name = `bundsh-smoke-${process.pid}`
const docker = (...args) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] })
const logs = (container = name) => { const { stdout, stderr } = spawnSync('docker', ['logs', container], { encoding: 'utf8' }); return stdout + stderr }

function check(ok, message, detail = '') {
  if (!ok) throw new Error(`${message}\n${detail}`)
  console.log(`ok  ${message}`)
}

async function until(done, what, container = name) {
  for (const deadline = Date.now() + 90_000; !done();) {
    if (Date.now() > deadline || docker('inspect', '-f', '{{.State.Running}}', container).trim() !== 'true') throw new Error(`${what}: never happened`)
    await sleep(250)
  }
}

/** Open the address from the log as a browser does. Returns the page's origin and the cookie of the login. */
async function signIn(container, output) {
  const token = /http:\/\/localhost:3080\/(\?token=\S+)/u.exec(output)?.[1]
  check(token, 'prints the address to open')
  const origin = `http://${docker('port', container, '3080/tcp').trim().split('\n')[0]}`
  const login = await fetch(`${origin}/${token}`, { redirect: 'manual' })
  return { origin, cookie: login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') }
}

const fresh = `${name}-fresh`
try {
  // The page of a new user asks for this. The engine does it only before the first session, so not in the container below.
  docker('run', '-d', '--name', fresh, '-p', '127.0.0.1::3080', image)
  await until(() => /token=/u.test(logs(fresh)), 'first start', fresh)
  const user = await signIn(fresh, logs(fresh))
  const method = 'workspace/initializeDefault'
  const created = await (await fetch(`${user.origin}/api/${method}`, {
    method: 'POST', headers: { 'content-type': 'application/json', cookie: user.cookie }, body: JSON.stringify({ type: 'client-request', rpcId: 'smoke', method, payload: { args: {} } }),
  })).text()
  check(created.includes('"path":"/workspace"'), 'opens the project as the first workspace', created)

  // With a terminal, and the variable that says it is one of Herdr's.
  docker('run', '-dt', '-e', 'HERDR_ENV=1', '--name', name, '-p', '127.0.0.1::3080', '-v', `${name}:/home/dsh`,
    '-v', `${here}:/test:ro`, '-v', `${resolve(here, '../../tests/fixtures')}:/fixtures:ro`, '--entrypoint', 'tini', image, '--', '/test/start.sh')
  // Not only at the start of a line: what is written for Herdr has no line end, and can come right before.
  await until(() => /scripted agents finished/u.test(logs()) && (logs().match(/PROBE \w+ (?:ok|FAIL)/gu) ?? []).length === 2 && /token=/u.test(logs()), 'start')
  const output = logs()
  check(!/^bundsh-|skipping profile bundle/mu.test(output), 'reports no failed plugin')
  check(!output.includes('PLANTED') && spawnSync('docker', ['exec', name, 'test', '-e', 'planted-home']).status === 1, 'runs and reads nothing of the project at the start')
  for (const probe of ['terminal', 'images']) check(output.includes(`PROBE ${probe} ok`), `${probe} work`)

  const outcomes = JSON.parse(docker('exec', name, 'cat', '/tmp/outcomes.json'))
  check(!outcomes.error, 'an agent runs', outcomes.error)
  const { tools, results: [shell, typescript, python, ast, page, text, other] } = outcomes.tools
  check(shell.includes('wrote-inside') && shell.includes('denied-outside'), 'the shell is confined to the project', shell)
  check(typescript.includes('not assignable'), 'the TypeScript language server finds an error', typescript)
  check(/not assignable/iu.test(python), 'the Python language server finds an error', python)
  check(ast.includes('count') && ast.includes('"three"'), 'ast_grep finds code', ast)
  check(!tools.some(tool => tool.startsWith('mcp__')), 'has no second set of browser tools')
  if (variant === 'browser') {
    check(page.includes('Shop') && text.includes('fresh pears'), 'the browser opens a page', `${page}\n${text}`)
    check(other.includes('Call browser_request_access'), 'and may ask for other sites, as outside of Docker', other)
  } else check(!tools.includes('browser_navigate'), 'offers no browser tools without a browser')
  const [npm, venv, compiler, worktree, folder] = outcomes.dev.results
  if (variant === 'dev') {
    check(npm.includes('v26.') && npm.includes('npm true'), 'the agent installs a package with npm, and uses it', npm)
    check(venv.includes('venv 3'), 'the agent makes a Python environment', venv)
    check(compiler.includes('compiled'), 'the agent compiles a program', compiler)
    check(folder.includes('/workspace/repo/.agents/worktrees/try'), 'the agent works in a new worktree', `${worktree}\n${folder}`)
    check(tools.includes('debug'), 'offers the debugger')
  } else check(spawnSync('docker', ['exec', name, 'sh', '-c', 'command -v node || command -v python3 || command -v cc']).status !== 0 && !tools.includes('debug'), 'has none of the tools of the dev image')

  check(output.includes('Type a message here') && output.includes('\u001B]7501;state=working:app=bundsh'), 'takes messages from Herdr, and shows it the state')

  const { origin, cookie } = await signIn(name, output)
  const status = async (path, headers = {}) => (await fetch(origin + path, { headers, redirect: 'manual' })).status
  check(await status('/') === 401, 'asks for a login')
  // fetch() does not let a program set Host.
  check(execFileSync('curl', ['-s', '-o', '/dev/null', '-w', '%{http_code}', '-H', 'Host: untrusted.example', `${origin}/api/x`], { encoding: 'utf8' }) === '403', 'refuses an unknown host name')
  const html = await (await fetch(origin, { headers: { cookie } })).text()
  for (const plugin of ['providers', 'sidebar', 'themes']) {
    const path = new RegExp(`"id":"@bundsh/${plugin}","url":"([^"]+)"`, 'u').exec(html)?.[1]
    check(path && await status(`/${path}`, { cookie }) === 200, `serves the browser part of ${plugin}`)
  }

  const { models } = await (await fetch(`${origin}/bundsh-speech/state`, { headers: { cookie } })).json()
  check(models.zh && Object.values(models).every(({ state }) => state === 'missing'), 'speech offers each language as a download')

  await until(() => docker('inspect', '-f', '{{.State.Health.Status}}', name).trim() === 'healthy', 'healthy')
  check(docker('exec', name, 'id', '-u').trim() === '1000', 'is healthy, and runs without root')
  check(spawnSync('docker', ['exec', name, 'touch', '/opt/bundsh/x']).status !== 0, 'cannot change its own program')
  docker('exec', name, 'bundsh', 'plugin', 'disable', 'banner')
  docker('exec', name, 'bundsh', 'plugin', 'disable', 'browser')
  const before = Date.now()
  docker('stop', '-t', '15', name)
  const code = docker('inspect', '-f', '{{.State.ExitCode}}', name).trim()
  check(Date.now() - before < 12_000 && code === '0', 'stops cleanly', `exit code ${code}`)

  check(docker('run', '--rm', image, 'help').includes('Usage:'), 'passes a command to bundsh')
  check(docker('run', '--rm', image, 'git', '--version').startsWith('git version'), 'runs another program')
  for (const [program, telemetry] of [['gh', 'GH_TELEMETRY'], ['glab', 'GLAB_SEND_TELEMETRY']]) {
    const said = docker('run', '--rm', image, 'sh', '-c', `${program} --version && printenv ${telemetry} && ls -l "$(command -v ${program})"`)
    check(/^(?:gh version|glab) \d/u.test(said) && said.includes('\nfalse\n') && / root +root /u.test(said), `has ${program}, which does not report its use`, said)
  }
  const said = docker('run', '--rm', image, 'sh', '-c', 'gt --version && ls -l "$(command -v gt)" "$(command -v git-lfs)"')
  check(/\d+\.\d+/u.test(said) && (said.match(/ root +root /gu) ?? []).length === 2, 'has gt and Git LFS, which the agent cannot change', said)
  const lfs = docker('run', '--rm', '-w', '/tmp', image, 'sh', '-c', `git init -q r && cd r && git lfs track '*.bin' && echo large > a.bin && git add . \\
    && git -c user.name=T -c user.email=t@example.invalid commit -qm x && git show HEAD:a.bin && rm a.bin && git checkout -q a.bin && cat a.bin`)
  check(lfs.includes('version https://git-lfs.github.com/spec/v1') && lfs.endsWith('large\n'), 'stores large files with Git LFS, and gets them back', lfs)
  const again = `${name}-again`
  try {
    docker('run', '-d', '--name', again, '-v', `${name}:/home/dsh`, image)
    await until(() => /token=/u.test(logs(again)), 'second start', again)
    check(/^off +banner/mu.test(docker('exec', again, 'bundsh', 'plugin', 'list')), 'a new container keeps the settings, and starts with the browser turned off')
  } finally {
    spawnSync('docker', ['rm', '-f', again])
  }
  console.log('\nEverything works.')
} catch (error) {
  console.error(logs().replace(/token=\S+/gu, 'token=...'))
  throw error
} finally {
  spawnSync('docker', ['rm', '-f', name, fresh])
  spawnSync('docker', ['volume', 'rm', name])
}
