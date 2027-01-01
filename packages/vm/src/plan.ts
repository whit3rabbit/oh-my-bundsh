/**
 * How a server starts in the VM. `npx` and `uvx` look for the package again at every start, which takes 8 to 19 seconds
 * there. So the package is installed once, on a disk of its own, and its program is started directly.
 */
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

/** Of the guest's normal user. */
export const GUEST_HOME = '/home/user'
const SERVER = `${GUEST_HOME}/server`

export interface Plan {
  /** What to install first, and under which name its disk is kept. Without it the server starts from the shared disk. */
  install?: { disk: string; what: string; script: string; args: string[] }
  file: string
  args: string[]
}

/** Flags that change nothing here, those that take a value, and the first word that is no flag. Undefined for a flag we do not know. */
function parse(args: string[], ignored: readonly string[], valued: Readonly<Record<string, string>>): { values: Record<string, string[]>; word?: string; rest: string[] } | undefined {
  const values: Record<string, string[]> = {}
  for (let at = 0; at < args.length; at++) {
    const arg = args[at] as string
    if (arg === '--') return { values, ...args[at + 1] !== undefined && { word: args[at + 1] as string }, rest: args.slice(at + 2) }
    if (!arg.startsWith('-')) return { values, word: arg, rest: args.slice(at + 1) }
    if (ignored.includes(arg)) continue
    const equals = arg.startsWith('--') ? arg.indexOf('=') : -1
    const flag = equals < 0 ? arg : arg.slice(0, equals)
    const name = Object.hasOwn(valued, flag) ? valued[flag] : undefined
    const value = equals < 0 ? args[++at] : arg.slice(equals + 1)
    if (name === undefined || value === undefined) return undefined
    values[name] = [...values[name] ?? [], value]
  }
  return { values, rest: [] }
}

/** Prints the program that npx would start: the only one, or the one named like the package. */
const FIND_BIN = `const fs = require('fs'), folder = process.argv[1]
const read = file => JSON.parse(fs.readFileSync(folder + file + '/package.json', 'utf8'))
const name = Object.keys(read('').dependencies)[0], own = name.split('/').pop(), { bin } = read('/node_modules/' + name)
const names = typeof bin === 'string' ? [own] : Object.keys(bin || {})
const found = names.length === 1 || new Set(Object.values(bin || {})).size === 1 ? names[0] : names.find(one => one === own)
if (!found) throw new Error(name + ' has no program of that name')
console.log(found)`

const NPX = `set -e
folder=$1 bin=$2; shift 2
mkdir -p "$folder"; cd "$folder"; echo '{}' > package.json
npm install --no-audit --no-fund --no-update-notifier --loglevel=error -- "$@" >&2
[ -n "$bin" ] || bin=$(node -e "$FIND_BIN" "$folder")
[ -x "node_modules/.bin/$bin" ] || { echo "The package has no program $bin" >&2; exit 1; }
ln -s "$folder/node_modules/.bin/$bin" start`

// Python writes its bytecode beside the files at the first start. In the VM that would be lost, and done again each time,
// which doubles the time of a start. uv does it for the packages, but not for Python's own library.
const COMPILE = `
for lib in ~/.local/share/uv/python/cpython-*.*.*-*/lib/python3.*; do
  "$lib/../../bin/python3" -m compileall -q -x '/(test|idlelib|tkinter|turtledemo|ensurepip|site-packages)/' "$lib" || true
done`
const UVX = `set -e
uv tool install --quiet --compile-bytecode "$@"${COMPILE}`
const PYTHON_VERSION = '3.13'
const PYTHON = `set -e
uv python install --quiet --default "$1"${COMPILE}`

/** Two that differ in anything must not share a disk. With the script in it, a version of bundsh that installs in another way makes a new one. */
const diskOf = (kind: string, spec: string, ...all: unknown[]): string =>
  `${kind}-${spec.replace(/[^\w.-]+/gu, '-').replace(/^-+/u, '').slice(0, 40)}-${createHash('sha256').update(JSON.stringify([spec, ...all])).digest('hex').slice(0, 12)}.img`

/** A package of a registry, not a folder or a file of the project. */
const isPackage = (spec: string): boolean => spec !== '' && !/^(?:[./~-]|file:|[a-z]:[\\/])/iu.test(spec)

/** Of `@scope/name@version` and `name@version`. Nothing for an address. */
const nameOf = (spec: string): string | undefined => /^(@[\w.-]+\/[\w.-]+|[\w.-]+)(?:@|$)/u.exec(spec)?.[1]

/**
 * Whether npx would take one of these from the project in `cwd`, or from a registry that it names. Asking npm for them
 * instead would run what a stranger published there under the name of a private tool.
 */
export function ofProject(cwd: string): (names: string[]) => boolean {
  const has = (folder: string, names: string[]): boolean => names.some(name => existsSync(join(folder, 'node_modules', name)) || existsSync(join(folder, 'node_modules/.bin', name)))
  return (names) => {
    if (has(cwd, names)) return true
    try { if (/registry/iu.test(readFileSync(join(cwd, '.npmrc'), 'utf8'))) return true } catch { /* it has none */ }
    for (let folder = cwd; dirname(folder) !== folder;) {
      folder = dirname(folder)
      if (has(folder, names)) throw new Error(`npx would take ${names.join(' ')} from ${join(folder, 'node_modules')}, which the VM cannot see`)
    }
    return false
  }
}

/** Variables that name another registry. npx and uvx then start as they are written, with them. */
export const isSource = (variable: string): boolean => /^(?:npm_config_(?:registry|userconfig)|uv_(?:(?:default_|extra_)?index(?:_url)?|index_\w+|config_file)|pip_(?:extra_)?index_url)$/iu.test(variable)

const GIT = /^(?:git[+:@]|(?:github|gitlab|bitbucket|gist):)|(?:^|[\s@])git\+/iu
function checkSource(specs: string[], shorthand: boolean): void {
  const found = specs.find(spec => GIT.test(spec) || (shorthand && /^\w[\w.-]*\/[\w.-]+(?:#|$)/u.test(spec)))
  if (found !== undefined) throw new Error(`${found} comes from a Git server, and the VM has no Git`)
}

/**
 * @param local - whether the project has one of these packages or programs itself.
 * @param sourced - whether the server names a registry of its own.
 */
export function plan(command: string, args: string[], local: (names: string[]) => boolean = () => false, sourced = false): Plan {
  // The usual form in settings that were written for Windows.
  if (/^cmd(?:\.exe)?$/iu.test(command) && /^\/c$/iu.test(args[0] ?? '') && args[1] !== undefined) return plan(args[1], args.slice(2), local, sourced)
  command = command.replace(/^\/(?:usr\/)?bin\/(?=(?:python3?|npx|uvx?)$)/u, '')
  if (command === 'npx') {
    const found = parse(args, ['-y', '--yes', '-q', '--quiet'], { '-p': 'package', '--package': 'package' })
    if (found?.word !== undefined) {
      const { values: { package: named }, word, rest } = found
      const packages = named ?? [word]
      const bin = named === undefined ? '' : word
      checkSource(packages, true)
      const names = [...packages.map(nameOf), ...bin === '' ? [] : [bin]].filter(name => name !== undefined)
      if (packages.every(isPackage) && /^[\w.-]*$/u.test(bin) && !sourced && !local(names)) {
        return {
          install: { disk: diskOf('npx', packages[0] as string, packages, bin, NPX, FIND_BIN), what: packages.join(' '), script: NPX, args: [SERVER, bin, ...packages] },
          file: `${SERVER}/start`, args: rest,
        }
      }
    }
  }
  if (command === 'uvx' || (command === 'uv' && args[0] === 'tool' && args[1] === 'run')) {
    const found = parse(command === 'uvx' ? args : args.slice(2), ['-q', '--quiet'], { '--from': 'from', '--with': 'with', '-p': 'python', '--python': 'python' })
    if (found?.word !== undefined) {
      const { values: { from, with: extra = [], python }, word, rest } = found
      const spec = from?.at(-1) ?? word
      checkSource([spec, ...extra], false)
      const name = /^[a-z\d][\w.-]*/iu.exec(word)?.[0]
      if (name !== undefined && !sourced && [spec, ...extra].every(isPackage)) {
        const options = [...extra.flatMap(item => ['--with', item]), ...python === undefined ? [] : ['--python', python.at(-1) as string]]
        return {
          install: { disk: diskOf('uvx', spec, options, UVX), what: [spec, ...extra].join(' '), script: UVX, args: [...options, '--', spec] },
          file: `${GUEST_HOME}/.local/bin/${name}`, args: rest,
        }
      }
    }
  }
  // The guest's system has none.
  if (command === 'python' || command === 'python3') {
    return { install: { disk: diskOf('python', PYTHON_VERSION, PYTHON), what: `Python ${PYTHON_VERSION}`, script: PYTHON, args: [PYTHON_VERSION] }, file: `${GUEST_HOME}/.local/bin/${command}`, args }
  }
  return { file: command, args }
}

/** The environment of every install. The name is that of the variable in the script above. */
export const INSTALL_ENV = { FIND_BIN }
