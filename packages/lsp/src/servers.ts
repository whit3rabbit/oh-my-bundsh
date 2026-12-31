import { existsSync, readFileSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { devNull, homedir } from 'node:os'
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
  /** Files or one-level glob patterns (e.g. `*.cabal`) that indicate a project root. */
  rootMarkers?: string[]
  /** Shipped as an opt-in preset; set `disabled: false` in config to enable. */
  disabledByDefault?: boolean
  /** Files to write inside `~/.bundsh/lsp/<id>` only when this server activates. */
  sandboxFiles?: Record<string, string>
  /** Network mode passed to `ctx.sandbox.confine`. Defaults to `'none'`. */
  network?: 'none' | 'inherit'
}

/**
 * Sensitive credential paths denied to confined language servers when the engine supports `denyReadPaths`.
 * Keeps toolchains and profile packages readable while blocking common secret directories and files.
 */
export function defaultDeniedReadPaths(dshHome: string, home = homedir()): string[] {
  return [
    join(home, '.ssh'),
    join(home, '.aws'),
    join(home, '.gnupg'),
    join(home, '.kube'),
    join(home, '.config', 'gcloud'),
    join(home, '.azure'),
    join(home, '.config', 'gh'),
    join(home, '.docker', 'config.json'),
    join(home, '.netrc'),
    join(home, '.npmrc'),
    join(home, '.pypirc'),
    join(dshHome, '.credentials.yaml'),
    join(dshHome, 'credentials'),
    join(dshHome, 'credentials.json'),
  ]
}

// The profile holds a link to this package, and the executable is found from the real location.
const packageDir = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))))

/** The file `path` of an npm package that this one depends on. */
function packaged(name: string, ...path: string[]): string | undefined {
  try {
    const file = join(dirname(createRequire(join(packageDir, 'package.json')).resolve(`${name}/package.json`)), ...path)
    return existsSync(file) ? file : undefined
  } catch {
    return undefined
  }
}

/** TypeScript 7 is one native executable, so it never loads the repository's own copy of TypeScript, as older servers do. */
export function typescriptPath(): string | undefined {
  return packaged(`@typescript/typescript-${process.platform}-${process.arch}`, 'lib', process.platform === 'win32' ? 'tsc.exe' : 'tsc')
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
 * Launch specification for a JavaScript language server run on the engine's executable as Bun.
 * Disables loading `.env` and `bunfig.toml` from the repository so untrusted project configs cannot run code.
 */
export function bunJsServer(entryScript: string, args: readonly string[] = []): { command: string; args: string[]; env: Record<string, string> } {
  return {
    command: process.execPath,
    args: ['--no-env-file', `--config=${devNull}`, entryScript, ...args],
    env: { BUN_BE_BUN: '1' },
  }
}

/**
 * The servers that work without configuration. TypeScript and Python are included; the others must be installed by the user.
 * A server is on by default only if it was tried against a repository that plants commands for it to run, and ran none,
 * or if its source shows that it starts no program. `tests/lsp.test.ts` lists them. All others need `disabledByDefault`.
 * @param state - directory that holds one writable directory for each server, named after it.
 * @param path - the PATH that servers get.
 */
export function defaultServers(state: string, path: string): Record<string, Server> {
  const typescript = typescriptPath()
  const pyright = packaged('pyright', 'langserver.index.js')
  const pyrightLaunch = pyright === undefined ? undefined : bunJsServer(join(packageDir, 'src', 'pyright-server.ts'), [pyright, '--stdio'])
  return {
    ...typescript === undefined ? {} : {
      typescript: {
        command: typescript,
        args: ['--lsp', '--stdio'],
        extensions: {
          '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'typescriptreact',
          '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascriptreact',
        },
        rootMarkers: ['package.json', 'tsconfig.json', 'jsconfig.json'],
        configuration: {
          // Otherwise it runs `npm install` to fetch type definitions for JavaScript projects.
          disableAutomaticTypeAcquisition: true, tsserver: { automaticTypeAcquisition: { enabled: false } },
          // Without it, renaming `size` turns `{ size }` into `{ length }`, which renames the property too. rename.ts
          // removes the aliases that this leaves at imports.
          preferences: { useAliasesForRenames: true },
        },
      },
    },
    ...pyrightLaunch === undefined ? {} : {
      python: {
        ...pyrightLaunch,
        extensions: { '.py': 'python', '.pyi': 'python' },
        rootMarkers: ['pyproject.toml', 'pyrightconfig.json', 'setup.py', 'setup.cfg', 'requirements.txt', 'Pipfile'],
        configuration: {
          // Pyright runs this to list the installed packages. Without a path it would look for "python3" itself, and
          // Windows looks in the current directory first. If there is no Python, it must get a path all the same.
          pythonPath: Bun.which('python3', { PATH: path }) ?? Bun.which('python', { PATH: path }) ?? join(state, 'python', 'none'),
          analysis: {
            autoSearchPaths: true,
            // The Python of a virtual environment in the repository is not run. Its packages are only read.
            extraPaths: ['.venv', 'venv'].map(name =>
              `\${workspaceFolder}/${name}/${process.platform === 'win32' ? 'Lib' : 'lib/python3.*'}/site-packages`),
            // pyright-server.ts waits for a message of this level.
            logLevel: 'Information',
          },
        },
      },
    },
    go: {
      command: 'gopls',
      extensions: { '.go': 'go' },
      rootMarkers: ['go.mod', 'go.work', 'go.sum'],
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
      rootMarkers: ['compile_commands.json', 'CMakeLists.txt', '.clangd', '.clang-format', 'Makefile'],
    },
    rust: {
      command: 'rust-analyzer',
      extensions: { '.rs': 'rust' },
      rootMarkers: ['Cargo.toml', 'rust-analyzer.toml'],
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
    // Not tried: by its source, it starts no program and loads no code.
    markdown: {
      command: 'marksman',
      args: ['server'],
      extensions: { '.md': 'markdown', '.markdown': 'markdown' },
      rootMarkers: ['.marksman.toml', '.git'],
    },
    // Opt-in built-in presets: overlap default extensions or need user opt-in before running.
    // Runs `zig build` in the project, and build.zig is a program.
    zig: {
      command: 'zls',
      extensions: { '.zig': 'zig' },
      rootMarkers: ['build.zig', 'build.zig.zon', 'zls.json'],
      disabledByDefault: true,
    },
    // Runs `git` in the project's `build/packages` to fetch dependencies.
    gleam: {
      command: 'gleam',
      args: ['lsp'],
      extensions: { '.gleam': 'gleam' },
      rootMarkers: ['gleam.toml'],
      disabledByDefault: true,
    },
    // Runs `odin_command` from the project's ols.json, or a file named `odin` in the project.
    odin: {
      command: 'ols',
      extensions: { '.odin': 'odin' },
      rootMarkers: ['ols.json', '.git'],
      disabledByDefault: true,
    },
    // Runs `terraform providers schema`, which starts the provider programs in the project's `.terraform`.
    terraform: {
      command: 'terraform-ls',
      args: ['serve'],
      extensions: { '.tf': 'terraform', '.tfvars': 'terraform-vars' },
      rootMarkers: ['.terraform', 'terraform.tfstate', '*.tf'],
      initializationOptions: { ignoreSingleFileWarning: true },
      disabledByDefault: true,
    },
    // Runs `nix eval --impure` on the nixpkgs that the project's flake.lock names.
    nix: {
      command: 'nil',
      extensions: { '.nix': 'nix' },
      rootMarkers: ['flake.nix', 'default.nix', 'shell.nix'],
      disabledByDefault: true,
    },
    ty: {
      command: 'ty',
      args: ['server'],
      extensions: { '.py': 'python', '.pyi': 'python' },
      rootMarkers: ['pyproject.toml', 'ty.toml', 'setup.py', 'setup.cfg', 'requirements.txt'],
      disabledByDefault: true,
    },
    basedpyright: {
      command: 'basedpyright-langserver',
      args: ['--stdio'],
      extensions: { '.py': 'python', '.pyi': 'python' },
      rootMarkers: ['pyproject.toml', 'pyrightconfig.json', 'setup.py', 'requirements.txt'],
      disabledByDefault: true,
    },
    ruff: {
      command: 'ruff',
      args: ['server'],
      extensions: { '.py': 'python', '.pyi': 'python' },
      rootMarkers: ['pyproject.toml', 'ruff.toml', '.ruff.toml'],
      env: { RUFF_CACHE_DIR: join(state, 'ruff', 'cache') },
      disabledByDefault: true,
    },
    denols: {
      command: 'deno',
      args: ['lsp'],
      extensions: {
        '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'typescriptreact',
        '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascriptreact',
      },
      rootMarkers: ['deno.json', 'deno.jsonc', 'deno.lock'],
      env: {
        DENO_DIR: join(state, 'denols', 'cache'),
        DENO_NO_UPDATE_CHECK: '1',
      },
      initializationOptions: { enable: true, lint: true },
      disabledByDefault: true,
    },
    lua: {
      command: 'lua-language-server',
      args: ['--logpath', join(state, 'lua', 'log'), '--metapath', join(state, 'lua', 'meta')],
      extensions: { '.lua': 'lua' },
      rootMarkers: ['.luarc.json', '.luarc.jsonc', '.stylua.toml', 'stylua.toml'],
      configuration: { Lua: { workspace: { checkThirdParty: false }, telemetry: { enable: false } } },
      disabledByDefault: true,
    },
    yaml: {
      command: 'yaml-language-server',
      args: ['--stdio'],
      extensions: { '.yaml': 'yaml', '.yml': 'yaml' },
      rootMarkers: ['.git'],
      configuration: { redhat: { telemetry: { enabled: false } }, yaml: { schemaStore: { enable: false } } },
      disabledByDefault: true,
    },
    bash: {
      command: 'bash-language-server',
      args: ['start'],
      extensions: { '.sh': 'shellscript', '.bash': 'shellscript', '.zsh': 'shellscript' },
      rootMarkers: ['.git'],
      disabledByDefault: true,
    },
    docker: {
      command: 'docker-langserver',
      args: ['--stdio'],
      extensions: { '.dockerfile': 'dockerfile' },
      rootMarkers: ['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml'],
      disabledByDefault: true,
    },
    nixd: {
      command: 'nixd',
      extensions: { '.nix': 'nix' },
      rootMarkers: ['flake.nix', 'default.nix', 'shell.nix'],
      disabledByDefault: true,
    },
    'typescript-language-server': {
      command: 'typescript-language-server',
      args: ['--stdio'],
      extensions: {
        '.ts': 'typescript', '.mts': 'typescript', '.cts': 'typescript', '.tsx': 'typescriptreact',
        '.js': 'javascript', '.mjs': 'javascript', '.cjs': 'javascript', '.jsx': 'javascriptreact',
      },
      rootMarkers: ['package.json', 'tsconfig.json', 'jsconfig.json'],
      initializationOptions: { hostInfo: 'bundsh' },
      disabledByDefault: true,
    },
    biome: {
      command: 'biome',
      args: ['lsp-proxy'],
      extensions: {
        '.ts': 'typescript', '.tsx': 'typescriptreact', '.js': 'javascript', '.jsx': 'javascriptreact',
        '.mjs': 'javascript', '.cjs': 'javascript', '.json': 'json', '.jsonc': 'jsonc', '.css': 'css',
      },
      rootMarkers: ['biome.json', 'biome.jsonc'],
      disabledByDefault: true,
    },
    eslint: {
      command: 'vscode-eslint-language-server',
      args: ['--stdio'],
      extensions: {
        '.ts': 'typescript', '.tsx': 'typescriptreact', '.js': 'javascript', '.jsx': 'javascriptreact',
        '.mjs': 'javascript', '.cjs': 'javascript', '.vue': 'vue', '.svelte': 'svelte',
      },
      rootMarkers: ['.eslintrc', '.eslintrc.js', '.eslintrc.json', '.eslintrc.yml', 'eslint.config.js', 'eslint.config.mjs'],
      configuration: { validate: 'on', run: 'onType' },
      disabledByDefault: true,
    },
    'vscode-html-language-server': {
      command: 'vscode-html-language-server',
      args: ['--stdio'],
      extensions: { '.html': 'html', '.htm': 'html' },
      rootMarkers: ['package.json', '.git'],
      initializationOptions: { provideFormatter: true },
      disabledByDefault: true,
    },
    'vscode-css-language-server': {
      command: 'vscode-css-language-server',
      args: ['--stdio'],
      extensions: { '.css': 'css', '.scss': 'scss', '.sass': 'sass', '.less': 'less' },
      rootMarkers: ['package.json', '.git'],
      initializationOptions: { provideFormatter: true },
      disabledByDefault: true,
    },
    'vscode-json-language-server': {
      command: 'vscode-json-language-server',
      args: ['--stdio'],
      extensions: { '.json': 'json', '.jsonc': 'jsonc' },
      rootMarkers: ['package.json', '.git'],
      initializationOptions: { provideFormatter: true },
      disabledByDefault: true,
    },
    tailwindcss: {
      command: 'tailwindcss-language-server',
      args: ['--stdio'],
      extensions: {
        '.html': 'html', '.css': 'css', '.scss': 'scss', '.js': 'javascript', '.jsx': 'javascriptreact',
        '.ts': 'typescript', '.tsx': 'typescriptreact', '.vue': 'vue', '.svelte': 'svelte',
      },
      rootMarkers: ['tailwind.config.js', 'tailwind.config.ts', 'tailwind.config.mjs', 'tailwind.config.cjs'],
      disabledByDefault: true,
    },
    svelte: {
      command: 'svelteserver',
      args: ['--stdio'],
      extensions: { '.svelte': 'svelte' },
      rootMarkers: ['svelte.config.js', 'svelte.config.mjs', 'package.json'],
      disabledByDefault: true,
    },
    'vue-language-server': {
      command: 'vue-language-server',
      args: ['--stdio'],
      extensions: { '.vue': 'vue' },
      rootMarkers: ['vue.config.js', 'nuxt.config.js', 'nuxt.config.ts', 'package.json'],
      disabledByDefault: true,
    },
    astro: {
      command: 'astro-ls',
      args: ['--stdio'],
      extensions: { '.astro': 'astro' },
      rootMarkers: ['astro.config.mjs', 'astro.config.js', 'astro.config.ts'],
      disabledByDefault: true,
    },
    pylsp: {
      command: 'pylsp',
      extensions: { '.py': 'python' },
      rootMarkers: ['pyproject.toml', 'setup.py', 'setup.cfg', 'requirements.txt', 'Pipfile'],
      disabledByDefault: true,
    },
    jdtls: {
      command: 'jdtls',
      args: ['-data', join(state, 'jdtls', 'workspace')],
      extensions: { '.java': 'java' },
      rootMarkers: ['pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle', '.project'],
      disabledByDefault: true,
    },
    'kotlin-lsp': {
      command: 'kotlin-lsp',
      args: ['--stdio'],
      extensions: { '.kt': 'kotlin', '.kts': 'kotlin' },
      rootMarkers: ['build.gradle', 'build.gradle.kts', 'pom.xml', 'settings.gradle', 'settings.gradle.kts'],
      disabledByDefault: true,
    },
    metals: {
      command: 'metals',
      extensions: { '.scala': 'scala', '.sbt': 'scala', '.sc': 'scala' },
      rootMarkers: ['build.sbt', 'build.sc', 'build.gradle', 'pom.xml'],
      initializationOptions: { statusBarProvider: 'show-message', isHttpEnabled: false },
      disabledByDefault: true,
    },
    hls: {
      command: 'haskell-language-server-wrapper',
      args: ['--lsp'],
      extensions: { '.hs': 'haskell', '.lhs': 'haskell' },
      rootMarkers: ['stack.yaml', 'cabal.project', 'hie.yaml', 'package.yaml', '*.cabal'],
      configuration: { haskell: { formattingProvider: 'ormolu', checkProject: true } },
      disabledByDefault: true,
    },
    ocamllsp: {
      command: 'ocamllsp',
      extensions: { '.ml': 'ocaml', '.mli': 'ocaml', '.mll': 'ocaml', '.mly': 'ocaml' },
      rootMarkers: ['dune-project', 'dune-workspace', '*.opam', '.ocamlformat'],
      disabledByDefault: true,
    },
    elixirls: {
      command: 'elixir-ls',
      extensions: { '.ex': 'elixir', '.exs': 'elixir', '.heex': 'elixir', '.eex': 'elixir' },
      rootMarkers: ['mix.exs', 'mix.lock'],
      configuration: { elixirLS: { dialyzerEnabled: true, fetchDeps: false } },
      disabledByDefault: true,
    },
    expert: {
      command: 'expert',
      args: ['--stdio'],
      extensions: { '.ex': 'elixir', '.exs': 'elixir', '.heex': 'elixir', '.eex': 'elixir' },
      rootMarkers: ['mix.exs', 'mix.lock'],
      disabledByDefault: true,
    },
    erlangls: {
      command: 'erlang_ls',
      extensions: { '.erl': 'erlang', '.hrl': 'erlang' },
      rootMarkers: ['rebar.config', 'erlang.mk', 'rebar.lock'],
      disabledByDefault: true,
    },
    solargraph: {
      command: 'solargraph',
      args: ['stdio'],
      extensions: { '.rb': 'ruby', '.rake': 'ruby', '.gemspec': 'ruby' },
      rootMarkers: ['Gemfile', '.solargraph.yml', 'Rakefile'],
      initializationOptions: { formatting: true },
      disabledByDefault: true,
    },
    'ruby-lsp': {
      command: 'ruby-lsp',
      extensions: { '.rb': 'ruby', '.rake': 'ruby', '.gemspec': 'ruby', '.erb': 'erb' },
      rootMarkers: ['Gemfile', '.ruby-version', '.ruby-gemset'],
      emptyWhileLoading: true,
      // Points at an empty sandbox Gemfile so SetupBundler is skipped (never runs the repo's Gemfile or hits
      // rubygems.org) while ruby-lsp's indexer still indexes workspace `.rb` files.
      env: { BUNDLE_GEMFILE: join(state, 'ruby-lsp', 'Gemfile') },
      sandboxFiles: {
        Gemfile: '# sandbox empty Gemfile\n',
        'Gemfile.lock': 'GEM\n  specs:\n\nPLATFORMS\n  ruby\n\nDEPENDENCIES\n',
      },
      initializationOptions: { formatter: 'auto' },
      disabledByDefault: true,
    },
    rubocop: {
      command: 'rubocop',
      args: ['--lsp'],
      extensions: { '.rb': 'ruby', '.rake': 'ruby' },
      rootMarkers: ['.rubocop.yml', 'Gemfile'],
      disabledByDefault: true,
    },
    intelephense: {
      command: 'intelephense',
      args: ['--stdio'],
      extensions: { '.php': 'php', '.phtml': 'php' },
      rootMarkers: ['composer.json', 'composer.lock', '.git'],
      disabledByDefault: true,
    },
    phpactor: {
      command: 'phpactor',
      args: ['language-server'],
      extensions: { '.php': 'php' },
      rootMarkers: ['composer.json', '.phpactor.json', '.phpactor.yml'],
      disabledByDefault: true,
    },
    omnisharp: {
      command: 'omnisharp',
      args: ['-z', '--encoding', 'utf-8', '--languageserver'],
      extensions: { '.cs': 'csharp', '.csx': 'csharp' },
      rootMarkers: ['*.sln', '*.csproj', 'omnisharp.json', '.git'],
      disabledByDefault: true,
    },
    'helm-ls': {
      command: 'helm_ls',
      args: ['serve'],
      extensions: { '.yaml': 'helm', '.yml': 'helm', '.tpl': 'helm' },
      rootMarkers: ['Chart.yaml', 'Chart.yml'],
      disabledByDefault: true,
    },
    dartls: {
      command: 'dart',
      args: ['language-server', '--protocol=lsp'],
      extensions: { '.dart': 'dart' },
      rootMarkers: ['pubspec.yaml', 'pubspec.lock'],
      initializationOptions: { closingLabels: true, flutterOutline: true, outline: true },
      disabledByDefault: true,
    },
    texlab: {
      command: 'texlab',
      extensions: { '.tex': 'latex', '.bib': 'bibtex', '.sty': 'latex', '.cls': 'latex' },
      rootMarkers: ['.latexmkrc', 'latexmkrc', '.texlabroot', 'texlabroot', 'Tectonic.toml'],
      disabledByDefault: true,
    },
    graphql: {
      command: 'graphql-lsp',
      args: ['server', '-m', 'stream'],
      extensions: { '.graphql': 'graphql', '.gql': 'graphql' },
      rootMarkers: ['.graphqlrc', '.graphqlrc.json', '.graphqlrc.yml', '.graphqlrc.yaml', 'graphql.config.js'],
      disabledByDefault: true,
    },
    prismals: {
      command: 'prisma-language-server',
      args: ['--stdio'],
      extensions: { '.prisma': 'prisma' },
      rootMarkers: ['schema.prisma', 'prisma/schema.prisma'],
      disabledByDefault: true,
    },
    vimls: {
      command: 'vim-language-server',
      args: ['--stdio'],
      extensions: { '.vim': 'vim', '.vimrc': 'vim' },
      rootMarkers: ['.git'],
      initializationOptions: { isNeovim: true, diagnostic: { enable: true } },
      disabledByDefault: true,
    },
    'emmet-language-server': {
      command: 'emmet-language-server',
      args: ['--stdio'],
      extensions: {
        '.html': 'html', '.css': 'css', '.scss': 'scss', '.less': 'less',
        '.jsx': 'javascriptreact', '.tsx': 'typescriptreact', '.vue': 'vue', '.svelte': 'svelte',
      },
      rootMarkers: ['.git'],
      disabledByDefault: true,
    },
    'sourcekit-lsp': {
      command: 'sourcekit-lsp',
      args: [
        '--scratch-path', join(state, 'sourcekit-lsp', 'scratch'),
        '--generated-files-path', join(state, 'sourcekit-lsp', 'generated'),
      ],
      extensions: { '.swift': 'swift' },
      rootMarkers: ['Package.swift', '*.xcodeproj', '*.xcworkspace', 'project.yml', '.swiftpm'],
      disabledByDefault: true,
    },
    tlaplus: {
      command: 'tlapm_lsp',
      args: ['--stdio'],
      extensions: { '.tla': 'tlaplus', '.tlaplus': 'tlaplus' },
      rootMarkers: ['*.tla'],
      disabledByDefault: true,
    },
  }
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
 * `node_modules/.bin`, which package scripts add. Servers get the same PATH, as they start compilers from it.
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
