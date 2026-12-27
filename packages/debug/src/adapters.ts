/**
 * The debuggers this plugin knows, how they are found, and how they are asked to start a program.
 * An adapter belongs here once it was run inside the sandbox by a test.
 */
import { existsSync, readlinkSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'

export const ADAPTERS = ['python', 'native', 'go', 'javascript', 'ruby'] as const
export type AdapterName = (typeof ADAPTERS)[number]

/** A command that starts an adapter. */
export interface Command {
  /** An absolute path, or a name to find on PATH. */
  command: string
  args?: string[]
  /** Arguments for a run that succeeds only if the adapter is there. */
  check?: string[]
}

export interface Target {
  /** Absolute path, or the name of a Python module. */
  program: string
  directory: boolean
  module: boolean
  args: string[]
  cwd: string
  /** A directory for this session alone, which the sandbox lets the debugger write to. */
  temp: string
  /** The Python that runs the program. */
  python?: string | undefined
}

export interface Adapter {
  /** Extensions of the programs it runs. */
  extensions: string[]
  /** Commands to try, in order. */
  commands: Command[]
  /** What the user can install, for error messages. */
  install: string
  /** How to reach it. `dials` connects to a socket that we open, `listens` opens one that we connect to. */
  transport: 'stdio' | 'dials' | 'listens'
  /** Arguments after the command. */
  argv(target: Target, socket: string): string[]
  /** Arguments of the `launch` request. */
  launch(target: Target): Record<string, unknown>
  /** Where the program's output arrives, if not in events of the protocol. */
  output?: 'pipes' | 'file'
  /** Lines that the debugger adds to that output. */
  noise?: RegExp
  /** Start it in the program's directory. Otherwise it starts in an empty one, where it finds nothing to load. */
  inProject?: boolean
  env?(target: Target): Record<string, string>
  /** The `evaluate` context in which an expression is code, not a command of the debugger. */
  evaluate: 'repl' | 'watch'
}

export const OUTPUT_FILE = 'output'

/** The folder of Apple's developer tools. Without one, the programs in /usr/bin only open a window that offers to install them. */
export function developerDir(): string | undefined {
  if (process.platform !== 'darwin') return undefined
  const fallback = '/Library/Developer/CommandLineTools'
  try {
    return readlinkSync('/var/db/xcode_select_link')
  } catch {
    return existsSync(fallback) ? fallback : undefined
  }
}

const developer = developerDir()

export const adapters: Record<AdapterName, Adapter> = {
  python: {
    extensions: ['.py'],
    commands: [{ command: 'debugpy-adapter' }, ...['python3', 'python'].map(command => ({
      command, args: ['-m', 'debugpy.adapter'], check: ['-c', 'import debugpy.adapter'],
    }))],
    install: 'debugpy (pipx install debugpy)',
    transport: 'stdio',
    argv: () => [],
    launch: ({ program, module, args, cwd, python }) => ({
      ...module ? { module: program } : { program }, args, cwd, console: 'internalConsole', justMyCode: false,
      ...python === undefined ? {} : { python: [python] },
    }),
    evaluate: 'repl',
  },
  native: {
    extensions: [],
    commands: [{ command: 'lldb-dap' }, ...developer === undefined ? [] : [{ command: join(developer, 'usr', 'bin', 'lldb-dap') }]],
    install: 'lldb-dap (part of LLVM and of Xcode)',
    transport: 'stdio',
    argv: () => [],
    launch: ({ program, args, cwd, temp }) => ({
      program, args, cwd,
      // It otherwise gives the program a terminal, which the sandbox does not let it open. The output would be lost.
      initCommands: ['output', 'error'].map(stream => `settings set target.${stream}-path ${JSON.stringify(join(temp, OUTPUT_FILE))}`),
    }),
    output: 'file',
    // In "repl" it takes `n + 1` for its command `n`.
    evaluate: 'watch',
  },
  go: {
    extensions: ['.go'],
    commands: [{ command: 'dlv', args: ['dap'] }],
    install: 'Delve (go install github.com/go-delve/delve/cmd/dlv@latest)',
    transport: 'dials',
    argv: (_target, socket) => [`--client-addr=unix:${socket}`],
    launch: ({ program, directory, args, cwd, temp }) => {
      const test = program.endsWith('_test.go')
      return {
        mode: test ? 'test' : directory || extname(program) === '.go' ? 'debug' : 'exec',
        program: test ? dirname(program) : program, args, cwd,
        output: join(temp, 'program'),
        // The default hands the program's terminal over, which fails in the sandbox on macOS.
        outputMode: 'remote',
      }
    },
    // Go builds the module of the directory it is in.
    inProject: true,
    // No downloads of modules, or of the Go version that go.mod asks for.
    env: () => ({ GOPROXY: 'off', GOTOOLCHAIN: 'local' }),
    evaluate: 'watch',
  },
  javascript: {
    extensions: ['.js', '.mjs', '.cjs', '.ts', '.mts', '.cts'],
    commands: [{ command: 'js-debug-adapter' }],
    install: 'js-debug (https://github.com/microsoft/vscode-js-debug/releases), which needs a line in the settings of this plugin',
    transport: 'listens',
    argv: (_target, socket) => [socket],
    launch: ({ program, args, cwd }) => ({ type: 'pwa-node', program, args, cwd, console: 'internalConsole' }),
    evaluate: 'repl',
  },
  ruby: {
    extensions: ['.rb'],
    commands: [{ command: 'rdbg' }],
    install: 'the debug gem (gem install debug)',
    transport: 'listens',
    argv: ({ program, args }, socket) => ['--open', `--sock-path=${socket}`, '--no-rc', '--', program, ...args],
    launch: () => ({}),
    output: 'pipes',
    noise: /^DEBUGGER: .*\n/gmu,
    inProject: true,
    // Without a directory for sockets it looks for one, even though it has a path. That loads `tmpdir` at a moment when
    // loading any file is a deadlock, unless irb has loaded `tmpdir` before. Seen in 1.11.1; 1.13.3 has the same code.
    env: ({ temp }) => ({ RUBY_DEBUG_SOCK_DIR: temp }),
    evaluate: 'watch',
  },
}

/** The adapter for a program, by its extension. A program without a known one is an executable, and a directory a Go package. */
export function adapterFor(program: string, directory: boolean): AdapterName {
  const extension = extname(basename(program)).toLowerCase()
  if (directory) return 'go'
  return ADAPTERS.find(name => adapters[name].extensions.includes(extension)) ?? 'native'
}

function canonical(path: string): string {
  try { return realpathSync.native(path) } catch { return path }
}

function fold(path: string): string {
  return process.platform === 'darwin' || process.platform === 'win32' ? path.toLowerCase() : path
}

function contains(directory: string, path: string): boolean {
  const between = relative(fold(directory), fold(path))
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/**
 * PATH without the entries a repository can fill: relative ones, those inside the directory bundsh started in, and
 * `node_modules/.bin`, which package scripts add.
 */
export function trustedPath(path: string, cwd: string, home = homedir()): string {
  const realCwd = canonical(cwd)
  const realHome = canonical(home)
  // Started from the home directory or above, everything the user installed would count as inside.
  const repositories = contains(cwd, home) || contains(realCwd, realHome) ? [] : [cwd, realCwd]
  return path.split(delimiter).filter((entry) => {
    if (!isAbsolute(entry)) return false
    const realEntry = canonical(entry)
    return !repositories.some(repository => contains(repository, entry) || contains(repository, realEntry))
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)
      && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(realEntry)
  }).join(delimiter)
}
