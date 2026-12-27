/**
 * Layered user LSP config loader, field normalization (bundsh, oh-my-pi, and Claude Code shapes),
 * alias resolution, safe shallow-merge overrides, and one-level root-marker matching.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { extname, join } from 'node:path'
import type { Server } from './servers.ts'

export interface RawServerConfig {
  command?: string
  args?: string[]
  extensions?: Record<string, string>
  extensionToLanguage?: Record<string, string>
  fileTypes?: string[]
  languageId?: string
  env?: Record<string, string>
  initializationOptions?: unknown
  initOptions?: unknown
  configuration?: unknown
  settings?: unknown
  emptyWhileLoading?: boolean
  disabled?: boolean
  rootMarkers?: string[]
  network?: 'none' | 'inherit'
}

export interface RawLspConfig {
  servers?: Record<string, RawServerConfig>
  disable?: string[]
  idleTimeoutMs?: number
}

export type ConfigSource = 'builtin' | 'file' | 'patch'

export interface ConfigLayer {
  source: ConfigSource
  sourcePath?: string
  servers: Record<string, RawServerConfig>
  disable: string[]
}

export type ServerStatus = 'pending' | 'active' | 'disabled' | 'missing' | 'overridden' | 'invalid'

export interface ServerRecord {
  id: string
  server?: Server
  source: ConfigSource
  sourcePath?: string
  userConfigured: boolean
  /** Higher precedence wins extension conflicts (patch > later file > earlier file > builtin). */
  priority: number
  status: ServerStatus
  reason?: string
  resolvedCommand?: string
  activeExtensions: Record<string, string>
  requestedExtensions: Record<string, string>
}

export const EXTENSION_LANGUAGE_IDS: Readonly<Record<string, string>> = {
  '.ts': 'typescript',
  '.tsx': 'typescriptreact',
  '.mts': 'typescript',
  '.cts': 'typescript',
  '.js': 'javascript',
  '.jsx': 'javascriptreact',
  '.mjs': 'javascript',
  '.cjs': 'javascript',
  '.py': 'python',
  '.pyi': 'python',
  '.go': 'go',
  '.c': 'c',
  '.h': 'c',
  '.cc': 'cpp',
  '.cpp': 'cpp',
  '.cxx': 'cpp',
  '.hh': 'cpp',
  '.hpp': 'cpp',
  '.hxx': 'cpp',
  '.m': 'objective-c',
  '.mm': 'objective-cpp',
  '.rs': 'rust',
  '.zig': 'zig',
  '.lua': 'lua',
  '.sh': 'shellscript',
  '.bash': 'shellscript',
  '.zsh': 'shellscript',
  '.yaml': 'yaml',
  '.yml': 'yaml',
  '.tf': 'terraform',
  '.tfvars': 'terraform-vars',
  '.dockerfile': 'dockerfile',
  '.md': 'markdown',
  '.markdown': 'markdown',
  '.gleam': 'gleam',
  '.odin': 'odin',
  '.nix': 'nix',
  '.toml': 'toml',
  '.json': 'json',
  '.jsonc': 'jsonc',
  '.html': 'html',
  '.htm': 'html',
  '.css': 'css',
  '.scss': 'scss',
  '.less': 'less',
  '.svelte': 'svelte',
  '.vue': 'vue',
  '.astro': 'astro',
  '.java': 'java',
  '.kt': 'kotlin',
  '.kts': 'kotlin',
  '.scala': 'scala',
  '.hs': 'haskell',
  '.ml': 'ocaml',
  '.mli': 'ocaml',
  '.ex': 'elixir',
  '.exs': 'elixir',
  '.erl': 'erlang',
  '.rb': 'ruby',
  '.php': 'php',
  '.cs': 'csharp',
  '.dart': 'dart',
  '.swift': 'swift',
  '.tex': 'latex',
  '.graphql': 'graphql',
  '.gql': 'graphql',
  '.prisma': 'prisma',
  '.vim': 'vim',
  '.sass': 'sass',
  '.sbt': 'scala',
  '.sc': 'scala',
  '.lhs': 'haskell',
  '.mll': 'ocaml',
  '.mly': 'ocaml',
  '.heex': 'elixir',
  '.eex': 'elixir',
  '.hrl': 'erlang',
  '.rake': 'ruby',
  '.gemspec': 'ruby',
  '.erb': 'erb',
  '.phtml': 'php',
  '.csx': 'csharp',
  '.tpl': 'helm',
  '.bib': 'bibtex',
  '.sty': 'latex',
  '.cls': 'latex',
  '.vimrc': 'vim',
  '.tla': 'tlaplus',
  '.tlaplus': 'tlaplus',
  '.cu': 'cuda',
  '.cuh': 'cuda',
  '.inl': 'cpp',
  '.ipp': 'cpp',
  '.tpp': 'cpp',
  '.cppm': 'cpp',
  '.ixx': 'cpp',
}

export const BUILTIN_ALIASES: Readonly<Record<string, string>> = {
  'typescript-native': 'typescript',
  pyright: 'python',
  gopls: 'go',
  clangd: 'clang',
  'rust-analyzer': 'rust',
  zls: 'zig',
  'lua-language-server': 'lua',
  bashls: 'bash',
  yamlls: 'yaml',
  terraformls: 'terraform',
  dockerls: 'docker',
  marksman: 'markdown',
  ols: 'odin',
  nil: 'nix',
}

/** User config filenames checked inside `DSH_HOME`, from lowest to highest precedence. */
export const USER_CONFIG_FILES = ['.lsp.yml', 'lsp.yml', '.lsp.yaml', 'lsp.yaml', '.lsp.json', 'lsp.json'] as const

const EXTENSION_PATTERN = /^\.[^./\\]+$/u

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(entry => typeof entry === 'string')
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0
}

/** Parse a config file as YAML (`.yaml`/`.yml`) or JSON. */
export function parseConfigContent(content: string, filePath: string): unknown {
  const ext = extname(filePath).toLowerCase()
  if (ext === '.yaml' || ext === '.yml') return Bun.YAML.parse(content)
  return JSON.parse(content)
}

/**
 * Normalize a parsed config file into `{ servers, disable }`.
 * Accepts both the wrapped `{ servers: { ... }, disable: [...] }` form and the flat `{ myServer: { ... } }` form.
 * When `servers` is an object, sibling keys other than `disable` and `idleTimeoutMs` are ignored.
 */
export function normalizeFileConfig(value: unknown): { servers: Record<string, RawServerConfig>; disable: string[] } | null {
  if (!isPlainObject(value)) return null
  const disable = isStringArray(value.disable) ? value.disable.filter(id => id.trim().length > 0) : []
  if (isPlainObject(value.servers)) {
    const servers: Record<string, RawServerConfig> = {}
    for (const [id, entry] of Object.entries(value.servers)) {
      if (isPlainObject(entry)) servers[id] = entry as RawServerConfig
    }
    return { servers, disable }
  }
  const servers: Record<string, RawServerConfig> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (key === 'idleTimeoutMs' || key === 'disable') continue
    if (isPlainObject(entry)) servers[key] = entry as RawServerConfig
  }
  return { servers, disable }
}

/**
 * Read user LSP config layers strictly from `dshHome` (never from `~/lsp.*`), in ascending precedence.
 * Missing files are skipped silently; unreadable or invalid files invoke `warn` and are skipped.
 */
export function loadUserConfigLayers(dshHome: string, warn: (message: string) => void): ConfigLayer[] {
  const layers: ConfigLayer[] = []
  for (const filename of USER_CONFIG_FILES) {
    const filePath = join(dshHome, filename)
    try {
      if (!existsSync(filePath) || !statSync(filePath).isFile()) continue
    } catch {
      continue
    }
    let text: string
    try {
      text = readFileSync(filePath, 'utf8')
    } catch (error) {
      warn(`could not read ${filePath}: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    let parsed: unknown
    try {
      parsed = parseConfigContent(text, filePath)
    } catch (error) {
      warn(`invalid config in ${filePath}: ${error instanceof Error ? error.message : String(error)}`)
      continue
    }
    const normalized = normalizeFileConfig(parsed)
    if (normalized === null) {
      warn(`ignoring ${filePath}: expected an object`)
      continue
    }
    layers.push({ source: 'file', sourcePath: filePath, ...normalized })
  }
  return layers
}

/**
 * Normalize extension mappings from `extensions`, `extensionToLanguage`, or `fileTypes` (+ optional `languageId`).
 * Returns `undefined` when none of those fields produces at least one valid extension entry.
 */
export function normalizeExtensions(raw: RawServerConfig): Record<string, string> | undefined {
  const explicit = isPlainObject(raw.extensions) ? raw.extensions
    : isPlainObject(raw.extensionToLanguage) ? raw.extensionToLanguage
      : undefined
  if (explicit !== undefined) {
    const mapped: Record<string, string> = {}
    for (const [rawExt, lang] of Object.entries(explicit)) {
      if (!isNonEmptyString(lang)) continue
      const lower = rawExt.toLowerCase()
      const ext = lower.startsWith('.') ? lower : `.${lower}`
      if (!EXTENSION_PATTERN.test(ext)) continue
      mapped[ext] = lang
    }
    if (Object.keys(mapped).length > 0) return mapped
  }
  if (isStringArray(raw.fileTypes)) {
    const mapped: Record<string, string> = {}
    const overrideLang = isNonEmptyString(raw.languageId) ? raw.languageId : undefined
    for (const entry of raw.fileTypes) {
      const trimmed = entry.trim()
      if (trimmed.length === 0 || trimmed.includes('/') || trimmed.includes('\\')) continue
      const lower = trimmed.toLowerCase()
      const ext = lower.startsWith('.') ? lower : `.${lower}`
      if (!EXTENSION_PATTERN.test(ext)) continue
      mapped[ext] = overrideLang ?? EXTENSION_LANGUAGE_IDS[ext] ?? ext.slice(1)
    }
    if (Object.keys(mapped).length > 0) return mapped
  }
  return undefined
}

/** Merge plain objects at every level, so that overriding one key does not silently drop the safety settings beside it. */
export function mergePlainObjects(base: unknown, override: unknown): unknown {
  if (override === undefined) return base
  if (isPlainObject(base) && isPlainObject(override)) {
    return Object.fromEntries(Object.entries({ ...base, ...override }).map(([key, value]) =>
      [key, Object.hasOwn(base, key) && Object.hasOwn(override, key) ? mergePlainObjects(base[key], value) : value]))
  }
  return override
}

function resolveAlias(rawId: string, rawOverride: RawServerConfig, records: Map<string, ServerRecord>): string {
  if (records.has(rawId)) return rawId
  const alias = BUILTIN_ALIASES[rawId]
  if (alias === undefined) return rawId
  const target = records.get(alias)
  if (!target?.server) return rawId
  if (rawOverride.command === undefined || rawOverride.command === target.server.command) return alias
  return rawId
}

/**
 * Resolve built-in server definitions plus ordered config layers (lowest to highest precedence).
 * Overrides shallow-merge onto built-ins and preserve sibling safety settings.
 */
export function resolveServerConfigs(
  defaults: Record<string, Server>,
  layers: readonly ConfigLayer[],
  warn: (message: string) => void,
): ServerRecord[] {
  const records = new Map<string, ServerRecord>()
  for (const [id, server] of Object.entries(defaults)) {
    const disabled = server.disabledByDefault === true
    records.set(id, {
      id,
      server: { ...server },
      source: 'builtin',
      userConfigured: false,
      priority: 0,
      status: disabled ? 'disabled' : 'pending',
      ...disabled ? { reason: 'disabled by default (enable in lsp.json)' } : {},
      activeExtensions: {},
      requestedExtensions: { ...server.extensions },
    })
  }

  let priority = 0
  for (const layer of layers) {
    priority += 1
    for (const [rawId, rawOverride] of Object.entries(layer.servers)) {
      if (!isPlainObject(rawOverride)) continue
      const id = resolveAlias(rawId, rawOverride, records)
      if (!/^[A-Za-z0-9][A-Za-z0-9._-]*$/u.test(id)) {
        warn(`ignoring invalid LSP server id "${rawId}"`)
        continue
      }
      const existing = records.get(id)
      const rawInit = rawOverride.initializationOptions !== undefined ? rawOverride.initializationOptions : rawOverride.initOptions
      const rawConfig = rawOverride.configuration !== undefined ? rawOverride.configuration : rawOverride.settings

      if (existing?.server !== undefined) {
        const mergedExtensions = normalizeExtensions(rawOverride) ?? existing.server.extensions
        const mergedEnv = isPlainObject(rawOverride.env)
          ? { ...existing.server.env, ...Object.fromEntries(Object.entries(rawOverride.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string')) }
          : existing.server.env
        const merged: Server = {
          ...existing.server,
          command: isNonEmptyString(rawOverride.command) ? rawOverride.command : existing.server.command,
          args: isStringArray(rawOverride.args) ? rawOverride.args : existing.server.args,
          extensions: mergedExtensions,
          ...mergedEnv !== undefined ? { env: mergedEnv } : {},
          ...mergePlainObjects(existing.server.initializationOptions, rawInit) !== undefined
            ? { initializationOptions: mergePlainObjects(existing.server.initializationOptions, rawInit) }
            : {},
          ...mergePlainObjects(existing.server.configuration, rawConfig) !== undefined
            ? { configuration: mergePlainObjects(existing.server.configuration, rawConfig) }
            : {},
          ...typeof rawOverride.emptyWhileLoading === 'boolean' ? { emptyWhileLoading: rawOverride.emptyWhileLoading } : {},
          ...isStringArray(rawOverride.rootMarkers) ? { rootMarkers: rawOverride.rootMarkers } : {},
          ...rawOverride.network === 'none' || rawOverride.network === 'inherit' ? { network: rawOverride.network } : {},
        }
        let status = existing.status
        let reason = existing.reason
        if (rawOverride.disabled === true) {
          status = 'disabled'
          reason = 'disabled by config'
        } else if (rawOverride.disabled === false) {
          status = 'pending'
          reason = undefined
        }
        records.set(id, {
          ...existing,
          server: merged,
          source: layer.source,
          ...layer.sourcePath !== undefined ? { sourcePath: layer.sourcePath } : {},
          userConfigured: true,
          priority,
          status,
          ...reason !== undefined ? { reason } : { reason: undefined },
          requestedExtensions: { ...merged.extensions },
        })
        continue
      }

      const extensions = normalizeExtensions(rawOverride)
      if (rawOverride.disabled === true) {
        const env = isPlainObject(rawOverride.env)
          ? Object.fromEntries(Object.entries(rawOverride.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
          : undefined
        const disabledServer: Server | undefined = isNonEmptyString(rawOverride.command) && extensions !== undefined
          ? {
            command: rawOverride.command,
            args: isStringArray(rawOverride.args) ? rawOverride.args : [],
            extensions,
            ...env !== undefined ? { env } : {},
            ...rawInit !== undefined ? { initializationOptions: rawInit } : {},
            ...rawConfig !== undefined ? { configuration: rawConfig } : {},
            ...typeof rawOverride.emptyWhileLoading === 'boolean' ? { emptyWhileLoading: rawOverride.emptyWhileLoading } : {},
            ...isStringArray(rawOverride.rootMarkers) ? { rootMarkers: rawOverride.rootMarkers } : {},
            ...rawOverride.network === 'none' || rawOverride.network === 'inherit' ? { network: rawOverride.network } : {},
          }
          : undefined
        records.set(id, {
          id,
          ...disabledServer !== undefined ? { server: disabledServer } : {},
          source: layer.source,
          ...layer.sourcePath !== undefined ? { sourcePath: layer.sourcePath } : {},
          userConfigured: true,
          priority,
          status: 'disabled',
          reason: 'disabled by config',
          activeExtensions: {},
          requestedExtensions: extensions ?? {},
        })
        continue
      }

      if (!isNonEmptyString(rawOverride.command) || extensions === undefined) {
        warn(`ignoring invalid LSP server "${rawId}": command and extensions/fileTypes are required`)
        records.set(id, {
          id,
          source: layer.source,
          ...layer.sourcePath !== undefined ? { sourcePath: layer.sourcePath } : {},
          userConfigured: true,
          priority,
          status: 'invalid',
          reason: 'missing required command or extensions/fileTypes',
          activeExtensions: {},
          requestedExtensions: extensions ?? {},
        })
        continue
      }

      const env = isPlainObject(rawOverride.env)
        ? Object.fromEntries(Object.entries(rawOverride.env).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
        : undefined
      const server: Server = {
        command: rawOverride.command,
        args: isStringArray(rawOverride.args) ? rawOverride.args : [],
        extensions,
        ...env !== undefined ? { env } : {},
        ...rawInit !== undefined ? { initializationOptions: rawInit } : {},
        ...rawConfig !== undefined ? { configuration: rawConfig } : {},
        ...typeof rawOverride.emptyWhileLoading === 'boolean' ? { emptyWhileLoading: rawOverride.emptyWhileLoading } : {},
        ...isStringArray(rawOverride.rootMarkers) ? { rootMarkers: rawOverride.rootMarkers } : {},
        ...rawOverride.network === 'none' || rawOverride.network === 'inherit' ? { network: rawOverride.network } : {},
      }
      records.set(id, {
        id,
        server,
        source: layer.source,
        ...layer.sourcePath !== undefined ? { sourcePath: layer.sourcePath } : {},
        userConfigured: true,
        priority,
        status: 'pending',
        activeExtensions: {},
        requestedExtensions: { ...extensions },
      })
    }

    for (const disabledId of layer.disable) {
      // A server of the user can have the name of an alias.
      const id = records.has(disabledId) ? disabledId : BUILTIN_ALIASES[disabledId] ?? disabledId
      const existing = records.get(id)
      if (!existing) continue
      records.set(id, {
        ...existing,
        source: layer.source,
        ...layer.sourcePath !== undefined ? { sourcePath: layer.sourcePath } : {},
        userConfigured: true,
        priority,
        status: 'disabled',
        reason: 'disabled by config',
      })
    }
  }

  return [...records.values()]
}

/**
 * Check whether `dir` directly contains any of `markers` (one-level only, never recursing).
 * Entries containing `*` are matched with `Bun.Glob` against `readdirSync(dir)`.
 */
export function hasRootMarkers(dir: string, markers: readonly string[]): boolean {
  if (markers.length === 0) return false
  let entries: string[] | undefined
  for (const marker of markers) {
    if (marker.includes('*')) {
      if (entries === undefined) {
        try {
          entries = readdirSync(dir)
        } catch {
          entries = []
        }
      }
      const glob = new Bun.Glob(marker)
      if (entries.some(entry => glob.match(entry))) return true
      continue
    }
    if (existsSync(join(dir, marker))) return true
  }
  return false
}
