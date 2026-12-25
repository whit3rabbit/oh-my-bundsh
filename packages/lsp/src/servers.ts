import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export interface Server {
  /** An absolute path, or a name to find on PATH. */
  command: string
  args?: string[]
  /** File extension to LSP language id. */
  extensions: Record<string, string>
  env?: Record<string, string>
  initializationOptions?: unknown
  /** The answer to every `workspace/configuration` request. */
  configuration?: unknown
  /** The server answers "nothing found" while it is still loading the project. */
  emptyWhileLoading?: boolean
}

// The profile holds a link to this package, and the executable is found from the real location.
const packageDir = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))))

/** TypeScript 7 is one native executable, so it never loads the repository's own copy of TypeScript, as older servers do. */
export function typescriptPath(): string | undefined {
  try {
    const manifest = createRequire(join(packageDir, 'package.json')).resolve(`@typescript/typescript-${process.platform}-${process.arch}/package.json`)
    const path = join(dirname(manifest), 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc')
    return existsSync(path) ? path : undefined
  } catch {
    return undefined
  }
}

/**
 * The toolchain that rustup uses outside any project. Naming it stops rustup from running a toolchain that
 * `rust-toolchain.toml` in the repository points to. Without rustup there is nothing to override.
 */
function rustToolchain(): Record<string, string> {
  if (process.env.RUSTUP_TOOLCHAIN) return { RUSTUP_TOOLCHAIN: process.env.RUSTUP_TOOLCHAIN }
  try {
    const settings = readFileSync(join(process.env.RUSTUP_HOME || join(homedir(), '.rustup'), 'settings.toml'), 'utf8')
    // With no default, "stable" either works or makes rustup stop with an error. Both are safe.
    return { RUSTUP_TOOLCHAIN: /^default_toolchain\s*=\s*"([^"]+)"/mu.exec(settings)?.[1] ?? 'stable' }
  } catch {
    return {}
  }
}

/**
 * The servers that work without configuration. Only TypeScript is included; the others must be installed by the user.
 * A server belongs here once it was tried against a repository that plants commands for it to run, and ran none.
 * @param state - directory that holds one writable directory for each server, named after it.
 */
export function defaultServers(state: string): Record<string, Server> {
  const typescript = typescriptPath()
  return {
    ...typescript === undefined ? {} : {
      typescript: {
        command: typescript,
        args: ['--lsp', '--stdio'],
        extensions: {
          '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'typescriptreact',
          '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascriptreact',
        },
        // Otherwise it runs `npm install` to fetch type definitions for JavaScript projects.
        configuration: { disableAutomaticTypeAcquisition: true, tsserver: { automaticTypeAcquisition: { enabled: false } } },
      },
    },
    go: {
      command: 'gopls',
      extensions: { '.go': 'go' },
      env: {
        GOCACHE: join(state, 'go', 'build'),
        GOPLSCACHE: join(state, 'go', 'gopls'),
        // No downloads of modules or of the Go version that go.mod asks for.
        GOPROXY: 'off',
        GOTOOLCHAIN: 'local',
      },
    },
    clang: {
      command: 'clangd',
      extensions: {
        '.c': 'c', '.h': 'c', '.cc': 'cpp', '.cpp': 'cpp', '.cxx': 'cpp', '.hh': 'cpp', '.hpp': 'cpp', '.hxx': 'cpp',
        '.m': 'objective-c', '.mm': 'objective-cpp',
      },
    },
    rust: {
      command: 'rust-analyzer',
      extensions: { '.rs': 'rust' },
      emptyWhileLoading: true,
      // Build scripts, procedural macros and `cargo check` all run code from the repository.
      initializationOptions: {
        cargo: { buildScripts: { enable: false } }, procMacro: { enable: false }, checkOnSave: false, cachePriming: { enable: false },
      },
      env: {
        ...rustToolchain(),
        RUSTUP_AUTO_INSTALL: '0',
        CARGO_NET_OFFLINE: 'true',
        // `.cargo/config.toml` in the repository can name other programs for these. The environment wins.
        RUSTC: 'rustc', CARGO_BUILD_RUSTC: 'rustc',
        RUSTC_WRAPPER: '', CARGO_BUILD_RUSTC_WRAPPER: '',
        RUSTC_WORKSPACE_WRAPPER: '', CARGO_BUILD_RUSTC_WORKSPACE_WRAPPER: '',
      },
    },
  }
}

function contains(directory: string, path: string): boolean {
  const between = relative(directory, path)
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/**
 * PATH without the entries a repository can fill: relative ones, those inside the directory bundsh started in, and
 * `node_modules/.bin`, which package scripts add. Servers get the same PATH, as they start compilers from it.
 */
export function trustedPath(path: string, cwd: string, home = homedir()): string {
  // Started from the home directory or above, everything the user installed would count as inside.
  const repository = contains(cwd, home) ? undefined : cwd
  return path.split(delimiter).filter(entry => isAbsolute(entry)
    && !(repository !== undefined && contains(repository, entry))
    && !/[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)).join(delimiter)
}
