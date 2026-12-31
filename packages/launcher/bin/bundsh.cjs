#!/usr/bin/env node
/**
 * What npm installs as `bundsh`. It runs under Node, which npm needs anyway, so nobody has to install Bun: the engine is
 * a compiled Bun program, and with BUN_BE_BUN it runs the launcher's TypeScript. Old Node versions must be able to read
 * this file, or they could not print a useful error.
 */
'use strict'
const { spawn } = require('node:child_process')
const { join, dirname } = require('node:path')

const platform = `${process.platform}-${process.arch}`
const name = `@bundsh/engine-${platform}`
const supported = Object.keys(require('../upstream.json').platforms)

function fail(message) {
  // The version matters most in the report of a bundsh that does not start. Otherwise src/cli.ts prints it.
  if (['--version', '-V', 'version'].includes(process.argv[2])) console.log(`bundsh ${require('../package.json').version}`)
  console.error(`bundsh: ${message}`)
  process.exit(1)
}

/** Alpine and others use musl, for which there is no engine. npm then skips the package without a word. */
function isMusl() {
  if (process.platform !== 'linux' || !process.report) return false
  // Otherwise the report looks up the name of every open connection.
  process.report.excludeNetwork = true
  return !process.report.getReport().header.glibcVersionRuntime
}

function findEngine() {
  if (!supported.includes(platform)) fail(`there is no engine for ${platform}. Supported: ${supported.join(', ')}`)
  try {
    return join(dirname(require.resolve(`${name}/package.json`)), 'engine', process.platform === 'win32' ? 'dsh.exe' : 'dsh')
  } catch {
    if (isMusl()) fail('this Linux uses musl, such as Alpine. The engine needs glibc, as in Debian, Ubuntu or Fedora')
    fail(`npm did not install ${name}, which holds the engine. Install again without --omit=optional:\n  npm install -g bundsh --include=optional`)
  }
}

const root = dirname(__dirname)
// Bun would otherwise load .env and bunfig.toml from the current directory, which may be an untrusted repository.
const flags = ['--no-env-file', `--config=${join(__dirname, 'bunfig.toml')}`]
const child = spawn(findEngine(), [...flags, join(root, 'src', 'cli.ts'), ...process.argv.slice(2)], {
  stdio: 'inherit', env: { ...process.env, BUN_BE_BUN: '1' },
})
child.on('error', error => { fail(`the engine did not start: ${error.message}`) })
child.on('exit', (code, signal) => { process.exitCode = code ?? 128 + (require('node:os').constants.signals[signal] ?? 0) })
// Ctrl+C already reaches the child through the terminal. Stay alive until it has shut down.
process.on('SIGINT', () => {})
for (const signal of ['SIGTERM', 'SIGHUP']) process.on(signal, () => { child.kill(signal) })
