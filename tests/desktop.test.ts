/** `bundsh desktop`, with a program in place of the window that starts what the launch file names, as the window does. */
import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { execArgument, findDesktop } from '../packages/launcher/src/desktop.ts'
import upstream from '../packages/launcher/upstream.json' with { type: 'json' }
import { layOutWindow } from '../scripts/pack-npm.ts'
import { bundsh, freshEnv, temp } from './helpers.ts'

const platform = `${process.platform}-${process.arch}`
const PROGRAM = process.platform === 'darwin' ? 'Oh My BunDSH.app/Contents/MacOS/dsh-desktop' : 'dsh-desktop'
/** What the window does, without the window: start the command, open its page, close its input, and report. */
const WINDOW = `#!/usr/bin/env -S bun --no-env-file
import { readFileSync } from 'node:fs'
const [flag, file, ...args] = process.argv.slice(2)
const { command, env, title } = JSON.parse(readFileSync(file, 'utf8'))
const child = Bun.spawn([...command, ...args, '--no-open', '--port', '0'], { env: { ...process.env, ...env, DSH_DESKTOP: '1', DSH_EXIT_WITH_STDIN: '1' }, stdin: 'pipe', stdout: 'pipe', stderr: 'pipe' })
let output = ''
for await (const chunk of child.stdout) { output += Buffer.from(chunk); if (/dsh web: \\S+\\n/.test(output)) break }
const url = /dsh web: (\\S+)/.exec(output)?.[1]
if (!url) throw new Error('no address: ' + output + await new Response(child.stderr).text())
const login = await fetch(url + '&desktop=1', { redirect: 'manual' })
const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
const get = path => fetch(new URL(path, url), { headers: { cookie } })
const page = await get('/')
const plugins = {}
for (const [, id, path] of (await page.text()).matchAll(/"id":"(@bundsh\\/[^"]+)","url":"([^"]+)"/g)) plugins[id] = (await get('/' + path)).status
child.stdin.end()
const exit = await Promise.race([child.exited, Bun.sleep(10_000).then(() => 'still running')])
if (exit === 'still running') child.kill('SIGKILL')
console.log(JSON.stringify({ flag, title, args, plugins, policy: page.headers.get('content-security-policy'), exit }))
process.exit()
`

/** A user with the window's package, a home directory of their own, and a key in their environment. */
function user(extra: Record<string, string> = {}) {
  const [installed, home] = [temp(), temp()]
  writeFileSync(join(installed, 'window'), WINDOW)
  layOutWindow(join(installed, 'package'), process.platform, join(installed, 'window'), '1.2.3')
  const window = join(installed, 'package', PROGRAM)
  const env = freshEnv({ HOME: home, XDG_DATA_HOME: join(home, 'data'), BUNDSH_DESKTOP_BIN: window, SOME_API_KEY: 'sk-secret', ...extra })
  const icon = process.platform === 'darwin' ? join(home, 'Applications/Oh My BunDSH.app') : join(home, 'data/applications/bundsh.desktop')
  return { env, window, icon, state: env.BUNDSH_HOME as string }
}
const launchFile = (state: string): string => join(state, 'window/launch.json')
/** The text of the icon that says what it starts. */
const start = (icon: string): string => readFileSync(process.platform === 'darwin' ? join(icon, 'Contents/Resources/launch.json') : icon, 'utf8')

// The window is a script, which Windows cannot start. The install check uses the real one there.
describe.skipIf(process.platform === 'win32')('bundsh desktop', () => {
  test('opens the plugins in the window, and closing it stops the engine', async () => {
    const { env, state } = user()
    const patch = join(temp(), 'patch.yml')
    writeFileSync(patch, '[]')
    const { stdout, stderr, code } = await bundsh(env, 'desktop', '--patch', patch)
    expect({ code, stderr }).toEqual({ code: 0, stderr: '' })
    const seen = JSON.parse(stdout) as { flag: string; title: string; args: string[]; plugins: Record<string, number>; policy: string; exit: number }
    expect(seen).toMatchObject({ flag: '--launch', title: 'Oh My BunDSH', args: ['--patch', patch], exit: 0 })
    // The engine's rule for its desktop window: the page loads nothing from other computers.
    expect(seen.policy).toContain(`default-src 'self'`)
    expect(seen.plugins).toMatchObject(Object.fromEntries(['context', 'ghostty', 'gallery', 'model-switch', 'providers', 'sidebar', 'skills-manager', 'thinking'].map(name => [`@bundsh/${name}`, 200])))
    // The arguments are for this start only, and keys do not belong in a file.
    const text = readFileSync(launchFile(state), 'utf8')
    expect(text).not.toContain('--patch')
    expect(text).not.toContain('sk-secret')
    expect(Object.keys((JSON.parse(text) as { env: object }).env).sort()).toEqual(['BUNDSH_DSH_BIN', 'BUNDSH_HOME', 'BUN_BE_BUN', 'PATH'])
  }, 60_000)

  test('--install adds an icon, a start brings it up to date, and uninstall removes it', async () => {
    const { env, icon, window, state } = user()
    const installed = await bundsh(env, 'desktop', '--install')
    expect(installed).toMatchObject({ code: 0, stdout: `Created ${icon}\n` })
    expect(start(icon)).toContain(process.platform === 'darwin' ? join(import.meta.dir, '../packages/launcher/src/cli.ts') : window)
    expect(start(icon)).not.toContain('sk-secret')
    if (process.platform === 'darwin') expect(statSync(join(icon, 'Contents/MacOS/dsh-desktop')).mode & 0o111).toBe(0o111)

    // As after an update of Node: what the icon starts is gone.
    const file = process.platform === 'darwin' ? join(icon, 'Contents/Resources/launch.json') : icon
    const good = start(icon)
    writeFileSync(file, good.replaceAll(process.platform === 'darwin' ? 'cli.ts' : window, '/moved'))
    expect((await bundsh(env, 'desktop')).code).toBe(0)
    expect(start(icon)).toBe(good)

    expect((await bundsh(env, 'uninstall')).code).toBe(0)
    expect(existsSync(icon)).toBe(false)
    expect(existsSync(join(state, 'window'))).toBe(false)
  }, 60_000)

  test('leaves what is not its own: another icon, one of another state directory, and files beside its own', async () => {
    const { env, icon, state } = user()
    mkdirSync(process.platform === 'darwin' ? icon : join(icon, '..'), { recursive: true })
    const foreign = process.platform === 'darwin' ? join(icon, 'mine') : icon
    writeFileSync(foreign, 'mine')
    const refused = await bundsh(env, 'desktop', '--install')
    expect(refused.code).toBe(1)
    expect(refused.stderr).toContain('belongs to something else')
    await bundsh(env, 'uninstall')
    expect(readFileSync(foreign, 'utf8')).toBe('mine')

    rmSync(process.platform === 'darwin' ? icon : foreign, { recursive: true })
    expect((await bundsh(env, 'desktop', '--install')).code).toBe(0)
    await bundsh({ ...env, BUNDSH_HOME: temp() }, 'uninstall')
    expect(existsSync(icon)).toBe(true)

    // BUNDSH_HOME can be a directory that has other things in it.
    writeFileSync(join(state, 'window/mine'), 'mine')
    await bundsh(env, 'uninstall')
    expect(readdirSync(join(state, 'window'))).toEqual(['mine'])
  }, 30_000)

  test('uninstall --purge removes the icon, also when the state directory is gone already', async () => {
    const { env, icon, state } = user()
    await bundsh(env, 'desktop', '--install')
    rmSync(state, { recursive: true })
    expect((await bundsh(env, 'uninstall', '--purge', '--yes')).code).toBe(0)
    expect(existsSync(icon)).toBe(false)
  }, 30_000)

  test('explains itself without starting anything', async () => {
    const { env } = user()
    expect(await bundsh(env, 'desktop', '--help')).toMatchObject({ code: 0, stdout: expect.stringContaining('bundsh desktop --install') })
    expect((await bundsh(env, 'desktop', '--install', 'x')).stderr).toBe('bundsh: usage: bundsh desktop --install\n')
    expect((await bundsh({ ...env, BUNDSH_DESKTOP_BIN: '/missing' }, 'desktop')).stderr).toBe('bundsh: BUNDSH_DESKTOP_BIN names a missing file: /missing\n')
  }, 30_000)
})

test('the window comes from the package for this system, and a missing one gives a reason', () => {
  const dir = temp()
  mkdirSync(join(dir, `node_modules/@bundsh/desktop-${platform}`), { recursive: true })
  const supported = Object.entries(upstream.platforms).some(([name, value]) => name === platform && 'desktop' in value)
  if (!supported) return expect(() => findDesktop(dir)).toThrow(`there is no desktop window for ${platform}`)
  expect(() => findDesktop(dir)).toThrow('--include=optional')
  writeFileSync(join(dir, `node_modules/@bundsh/desktop-${platform}/package.json`), '{}')
  expect(findDesktop(dir)).toStartWith(join(dir, `node_modules/@bundsh/desktop-${platform}`))
})

test('a path in a desktop entry stays one argument', () => {
  expect(execArgument('/a b/c')).toBe('"/a b/c"')
  // First quoted for the command line, then each backslash doubled as the format wants for a value.
  expect(execArgument('/$x`"%f')).toBe('"/\\\\$x\\\\`\\\\"%%f"')
})
