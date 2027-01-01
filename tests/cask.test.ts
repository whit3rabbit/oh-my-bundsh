/** The Mac app that Homebrew installs, with programs in place of npm's packages. `homebrew.yml` uses the real one. */
import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { APP, layOutApp } from '../scripts/pack-cask.ts'
import { layOutWindow, MICROPHONE } from '../scripts/pack-npm.ts'
import { temp } from './helpers.ts'

const platform = 'darwin-arm64'
const root = join(import.meta.dir, '..')

/** What npm installs, with an engine that prints how it was started, and a window that starts what its app names. */
function installed(): string {
  const dir = join(temp(), 'a folder')
  const modules = join(dir, 'node_modules')
  const put = (name: string, text: string): void => {
    mkdirSync(join(modules, name, '..'), { recursive: true })
    writeFileSync(join(modules, name), text)
    chmodSync(join(modules, name), 0o755)
  }
  put(`@bundsh/engine-${platform}/engine/dsh`, '#!/bin/sh\necho "$BUN_BE_BUN"\nfor arg in "$@"; do echo "$arg"; done\necho "PATH=$PATH"\n')
  put('bundsh/src/cli.ts', '')
  put('bundsh/package.json', '{ "optionalDependencies": { "@bundsh/speech-models": "1.0.0" } }')
  put('@bundsh/speech-models/package.json', '{}')
  put('.bin/bundsh', '')
  put('window', '')
  layOutWindow(join(modules, `@bundsh/desktop-${platform}`), 'darwin', join(modules, 'window'), '1.2.3')
  return dir
}

const arguments_ = (app: string, ...rest: string[]): string[] => {
  const bundsh = join(app, 'Contents/Resources/node_modules/bundsh')
  return ['1', '--no-env-file', `--config=${bundsh}/bin/bunfig.toml`, `${bundsh}/src/cli.ts`, ...rest]
}

describe.skipIf(process.platform === 'win32')('the app', () => {
  test('has a command that works through Homebrew\'s link, from any folder', () => {
    const app = realpathSync(layOutApp(installed(), platform))
    const bin = temp()
    symlinkSync(join(app, 'Contents/Resources/bin/bundsh'), join(bin, 'first'))
    symlinkSync('first', join(bin, 'bundsh'))
    const { stdout, exitCode } = Bun.spawnSync([join(bin, 'bundsh'), 'plugin', 'a b'], { cwd: temp() })
    expect(exitCode).toBe(0)
    expect(stdout.toString().split('\n').slice(0, 6)).toEqual(arguments_(app, 'plugin', 'a b'))
    expect(existsSync(join(app, 'Contents/Resources/node_modules/.bin'))).toBe(false)
  })

  // Linux names a process only by its first 15 characters.
  test.skipIf(process.platform !== 'darwin')('starts its own command wherever it is, and finds Homebrew\'s programs', () => {
    const app = realpathSync(layOutApp(installed(), platform))
    const { command, env } = JSON.parse(readFileSync(join(app, 'Contents/Resources/launch.json'), 'utf8')) as { command: string[]; env?: object }
    expect(env).toBeUndefined()
    // A copy of a real program, because a script would have the name of its shell.
    const window = join(app, 'Contents/MacOS/dsh-desktop')
    writeFileSync(window, readFileSync(process.execPath))
    chmodSync(window, 0o755)
    const { stdout, stderr } = Bun.spawnSync([window, '-e', 'process.stdout.write(Bun.spawnSync([...JSON.parse(process.argv[1]), "--port", "1"]).stdout)', JSON.stringify(command)], { cwd: temp(), env: { PATH: '/usr/bin:/bin' } })
    const lines = stdout.toString().split('\n')
    expect({ lines: lines.slice(0, 6), stderr: stderr.toString() }).toEqual({ lines: arguments_(app, '--port', '1'), stderr: '' })
    expect(lines[6]).toBe('PATH=/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin')
  })

  test.skipIf(process.platform !== 'darwin')('says why it wants the microphone, in every language', () => {
    const contents = join(layOutApp(installed(), platform), 'Contents')
    const read = (file: string): string => Bun.spawnSync(['/usr/bin/plutil', '-extract', 'NSMicrophoneUsageDescription', 'raw', '-o', '-', join(contents, file)]).stdout.toString().trim()
    expect(read('Info.plist')).toBe(MICROPHONE.en!)
    expect(Object.keys(MICROPHONE)).toHaveLength(8)
    for (const [language, text] of Object.entries(MICROPHONE)) expect(read(`Resources/${language}.lproj/InfoPlist.strings`)).toBe(text)
  })

  test('is not made when npm left out the engine, the window or the speech models', () => {
    const dir = temp()
    mkdirSync(join(dir, 'node_modules'))
    expect(() => layOutApp(dir, platform)).toThrow('npm did not install')
    const other = installed()
    rmSync(join(other, 'node_modules/@bundsh/speech-models'), { recursive: true })
    expect(() => layOutApp(other, platform)).toThrow('npm did not install the speech models')
  })
})

test('the cask, the workflow and the app agree on names', () => {
  const cask = readFileSync(join(root, 'packaging/homebrew/bundsh.rb'), 'utf8')
  const workflow = readFileSync(join(root, '.github/workflows/homebrew.yml'), 'utf8')
  const packer = readFileSync(join(root, 'scripts/pack-cask.ts'), 'utf8')
  expect(cask).toContain(`app "${APP}"`)
  expect(cask).toContain(`binary "#{appdir}/${APP}/Contents/Resources/bin/bundsh"`)
  expect(cask).toContain('/v#{version}/bundsh-#{version}-macos-#{arch}.zip"')
  expect(packer).toContain('`bundsh-${version}-macos-${arch}.zip`')
  expect(workflow).toContain('bundsh-$version-macos-$arch.zip')
  const tokens = [...new Set(cask.match(/@@\w+@@/gu))]
  expect(tokens).toEqual(['@@VERSION@@', '@@SHA_ARM@@', '@@SHA_INTEL@@'])
  for (const token of tokens) expect(workflow).toContain(token)
  // Sessions and API keys must survive `brew uninstall --zap`.
  expect(cask.replaceAll(/^ *#.*$/gmu, '')).not.toContain('~/.bundsh')
})
