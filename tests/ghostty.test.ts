/** What runs here has no browser: see ghostty-browser.test.ts for the Web UI. */
import { describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { keyOwner } from '../packages/ghostty/src/client/keys.ts'
import { buildClient, copiedSources, engineSources } from '../scripts/build-ghostty.ts'
import { bundsh, freshEnv, open, packages, temp } from './helpers.ts'

const lib = join(packages, 'ghostty/lib')
const chunk = readFileSync(join(lib, 'client.terminal.js'), 'utf8')
/** Only that package has this dependency. */
const { createCoreRuntime } = await import(Bun.resolveSync('@gespenst/core/headless', join(packages, 'ghostty'))) as
  typeof import('../packages/ghostty/node_modules/@gespenst/core/dist/core/index.js')

describe('in the real engine', () => {
  test.concurrent('the page loads the plugin, and the engine serves both of its files', async () => {
    await open(freshEnv(), async (page, get) => {
      const [, url, rev] = /"id":"@bundsh\/ghostty","url":"([^"]+)","rev":"([^"]+)"/u.exec(page) ?? []
      expect(await (await get(`/${url}`)).text()).toContain('bundsh-ghostty: cannot start')
      // The engine adds a comment at the end.
      expect((await (await get(`/plugins/@bundsh/ghostty/client.terminal.js?rev=${rev}`)).text()).startsWith(chunk)).toBe(true)
    })
  }, 40_000)

  test.concurrent('turned off, it leaves the page', async () => {
    const env = freshEnv()
    expect((await bundsh(env, 'plugin', 'disable', 'ghostty')).code).toBe(0)
    await open(env, async (page) => {
      expect(page).toContain('@deepseek-ai/dsh-client-ui-sidebar-terminal')
      expect(page).not.toContain('@bundsh/ghostty')
    })
  }, 40_000)
})

describe('what is committed', () => {
  test('the copied files are those of the engine', () => {
    expect(copiedSources()).toEqual(engineSources())
  })

  test('lib is the build of the current source', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual on the text: a difference would print megabytes.
    for (const name of readdirSync(out)) {
      if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) throw new Error(`lib/${name} is out of date. Run: bun scripts/build-ghostty.ts`)
    }
  }, 60_000)

  test('the engine files that ours follow are unchanged', () => {
    const from = resolve(import.meta.dir, '../upstream/dsh-bun/packages/client/ui-sidebar-terminal/src/client')
    const hashes = Object.fromEntries(['index.ts', 'LazyTerminalBody.tsx', 'terminal.tsx']
      .map(name => [name, createHash('sha256').update(readFileSync(join(from, name))).digest('hex')]))
    // When this fails: carry the engine's change over to packages/ghostty/src/client, then update the hash.
    expect(hashes).toEqual({
      'index.ts': 'f86572a468eb588e496227e9bf183a4a92b5a5938ffcd55d68e796aef468fab4',
      'LazyTerminalBody.tsx': 'e35d1ebc280a764da59dc4270e61a3ec0fd749ffc63cf1b865e1f2e4171be921',
      'terminal.tsx': '39e0bbdf2dcf24b89a17d465814eeefd709f9ae251eb3f6a6fdcf456d1d1dad2',
    })
  })

  test('its styles leave other xterm.js terminals in the page alone', () => {
    const styles = [...chunk.matchAll(/text:context=>`([^`]*)`/gu)].map(match => match[1]).join('')
    const selectors = [...styles.matchAll(/([^{}]+)\{/gu)].flatMap(match => (match[1] as string).split(','))
    expect(selectors.filter(selector => selector.includes('.xterm')).length).toBeGreaterThan(5)
    expect(selectors.filter(selector => /^\s*\.xterm/u.test(selector))).toEqual([])
  })

  test('the embedded emulator starts from its own bytes and understands color', async () => {
    const [callbacksWasm, wasm] = [...chunk.matchAll(/"(AGFzbQ[\w+/=]+)"/gu)]
      .map(match => Buffer.from(match[1] as string, 'base64')).sort((a, b) => a.length - b.length)
    const terminal = (await createCoreRuntime({ wasm: wasm as Buffer, callbacksWasm: callbacksWasm as Buffer }))
      .createTerminal({ cols: 20, rows: 2, cellWidthPx: 8, cellHeightPx: 15 })
    terminal.write(new TextEncoder().encode('\x1b[38;2;1;2;3mred\x1b[0m 日本'))
    const row = terminal.viewport().viewportRows[0]
    expect(row?.text.trimEnd()).toBe('red 日本')
    expect(row?.cells[0]?.foreground).toEqual({ r: 1, g: 2, b: 3 })
  })
})

describe('who gets a key', () => {
  const press = (key: string, more: Partial<KeyboardEvent> = {}, mac = true): string =>
    keyOwner({ key, code: '', keyCode: 0, isComposing: false, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false, ...more }, mac)

  test('the program: text, editing keys, control characters, Alt', () => {
    for (const key of ['a', 'é', 'Enter', 'Tab', 'Escape', 'ArrowUp', 'F5']) expect(press(key)).toBe('terminal')
    for (const key of ['c', 'r', '[', ' ', '3', '2', '/']) expect(press(key, { ctrlKey: true })).toBe('terminal')
    for (const key of ['^', '?']) expect(press(key, { ctrlKey: true, shiftKey: true })).toBe('terminal')
    expect(press('b', { altKey: true })).toBe('terminal')
    expect(press('ArrowLeft', { ctrlKey: true })).toBe('terminal')
    // AltGr, which Windows reports as both.
    expect(press('@', { ctrlKey: true, altKey: true }, false)).toBe('terminal')
  })

  test('the app and the browser: Cmd, and Ctrl with a key that is no control character', () => {
    for (const key of ['r', 'f', 'c', 'v', 't']) expect(press(key, { metaKey: true })).toBe('app')
    for (const key of ['`', '1', ',']) expect(press(key, { ctrlKey: true })).toBe('app')
    expect(press('a', { code: 'KeyA', metaKey: true })).toBe('selectAll')
    expect(press('C', { code: 'KeyC', ctrlKey: true, shiftKey: true }, false)).toBe('copy')
    expect(press('V', { code: 'KeyV', ctrlKey: true, shiftKey: true }, false)).toBe('terminal')
    expect(press('a', { code: 'KeyA', metaKey: true }, false)).toBe('app')
  })

  test('Ctrl+Shift+C goes by the letter, and by the position only without a Latin one', () => {
    const copy = (key: string, code: string): string => press(key, { code, ctrlKey: true, shiftKey: true }, false)
    // Dvorak types J where QWERTY has C, and C where it has I.
    expect(copy('J', 'KeyC')).toBe('app')
    expect(copy('C', 'KeyI')).toBe('copy')
    // Neo types a Latin letter outside of A to Z there.
    expect(copy('Ä', 'KeyC')).toBe('app')
    // Cyrillic, which only looks like a C, and Greek.
    for (const key of ['\u0421', 'Ψ']) expect(copy(key, 'KeyC')).toBe('copy')
    expect(copy('\u0421', 'KeyI')).toBe('app')
  })

  test('an input method: everything it is still composing', () => {
    expect(press('k', { isComposing: true })).toBe('compose')
    expect(press('Process', { keyCode: 229 })).toBe('compose')
    expect(press('Dead', { altKey: true })).toBe('compose')
  })
})
