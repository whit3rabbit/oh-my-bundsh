/**
 * Marketplace sources and their catalog, marketplace.json.
 * The rules for names, sources and `pluginRoot` are derived from https://github.com/can1357/oh-my-pi (MIT).
 */
import { homedir } from 'node:os'
import { join, posix, resolve } from 'node:path'

/** A repository, and what to take from it. */
export type Remote = { type: 'github'; repo: string; ref?: string } | { type: 'git'; url: string; ref?: string }
export type Source = Remote | { type: 'url'; url: string } | { type: 'local'; path: string }

/** Parts that a catalog can add to a plugin, or list for a plugin that has no plugin.json. */
export interface Extras {
  skills?: unknown
  commands?: unknown
  mcpServers?: unknown
  hooks?: unknown
}

export interface Entry extends Extras {
  name: string
  description: string
  version?: string
  /** Folders to try in the marketplace itself, or another repository. */
  source: { type: 'inside'; paths: string[] } | { type: 'remote'; remote: Remote; path?: string; sha?: string }
}

export interface Catalog {
  name: string
  plugins: Entry[]
  /** Entries that cannot be installed, with the reason. */
  skipped: { name: string; reason: string }[]
}

export const CATALOG_FILES = ['.omp-plugin/marketplace.json', '.claude-plugin/marketplace.json']

export const isName = (text: unknown): text is string => typeof text === 'string' && text.length <= 64 && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/iu.test(text)

/** What the user typed: owner/repo, a Git URL, the https URL of a catalog, or a folder. A `#` starts a branch, tag or commit. */
export function parseSource(input: string, cwd: string): Source {
  if (/^(?:\.{0,2}\/|~\/|\.{1,2}$|[a-z]:[\\/])/iu.test(input)) {
    return { type: 'local', path: input.startsWith('~/') ? join(homedir(), input.slice(2)) : resolve(cwd, input) }
  }
  if (/^https:\/\/[^#]*\.json$/iu.test(input)) return { type: 'url', url: cleanUrl(input) }
  const [url = '', ref] = split(input)
  return remote(url, ref)
}

function split(input: string): [string, string?] {
  const hash = input.indexOf('#')
  return hash < 0 ? [input] : [input.slice(0, hash), input.slice(hash + 1)]
}

export function remote(url: string, ref?: string): Remote {
  // Git reads a leading dash as an option, and .. as a range.
  if (ref !== undefined && (!/^[\w][\w./+-]*$/u.test(ref) || ref.includes('..'))) throw new Error(`"${ref}" is not a branch, tag or commit.`)
  const named = ref === undefined ? {} : { ref }
  const repo = /^(?:https:\/\/(?:www\.)?github\.com\/)?([a-z0-9][a-z0-9-]*\/[\w.-]+?)(?:\.git)?\/?$/iu.exec(url)?.[1]
  if (repo !== undefined && !/\/\.{1,2}$/u.test(repo)) return { type: 'github', repo, ...named }
  if (url.startsWith('https://')) return { type: 'git', url: cleanUrl(url), ...named }
  if (/^ssh:\/\/(?:[\w][\w.-]*@)?[a-z0-9][\w.-]*(?::\d+)?\/[^\s\p{Cc}]+$/iu.test(url)
    || /^[\w][\w.-]*@[a-z0-9][\w.-]*:[^\s\p{Cc}-][^\s\p{Cc}]*$/iu.test(url)) return { type: 'git', url, ...named }
  throw new Error(`"${url}" is not a source. Use owner/repo, an https:// or SSH Git URL, or a folder that starts with ./, ~/ or /.`)
}

function cleanUrl(input: string): string {
  const url = URL.parse(input)
  if (!url || /[\s\p{Cc}]/u.test(input)) throw new Error(`"${input}" is not a URL.`)
  // It would be stored and shown.
  if (url.username || url.password) throw new Error('Leave the password out of the URL. Git uses the one it has for that server.')
  return url.href
}

export function describeSource(source: Source): string {
  const from = source.type === 'github' ? source.repo : source.type === 'local' ? source.path : source.url
  return 'ref' in source && source.ref ? `${from}#${source.ref}` : from
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const string = (value: unknown): string | undefined => typeof value === 'string' && value !== '' ? value : undefined

/** One bad entry does not cost the user the others. */
export function parseCatalog(json: string): Catalog {
  let raw: unknown
  try { raw = JSON.parse(json) } catch { throw new Error('The catalog is not valid JSON.') }
  if (!isRecord(raw) || !isName(raw.name)) throw new Error('The catalog has no valid name.')
  if (!Array.isArray(raw.plugins)) throw new Error('The catalog lists no plugins.')
  const metadata = isRecord(raw.metadata) ? raw.metadata : {}
  const catalog: Catalog = { name: raw.name, plugins: [], skipped: [] }
  const seen = new Set<string>()
  for (const [index, item] of raw.plugins.entries()) {
    const name = isRecord(item) ? item.name : undefined
    try {
      if (!isRecord(item) || !isName(name)) throw new Error('it has no valid name')
      // Two names that differ only in case would share a folder on macOS and Windows.
      if (seen.has(name.toLowerCase())) throw new Error('the name is used twice')
      const source = entrySource(item.source, string(metadata.pluginRoot))
      seen.add(name.toLowerCase())
      const { skills, commands, mcpServers, hooks } = item
      catalog.plugins.push({
        name, description: string(item.description) ?? '', source,
        ...string(item.version) && { version: item.version as string },
        ...skills !== undefined && { skills }, ...commands !== undefined && { commands },
        ...mcpServers !== undefined && { mcpServers }, ...hooks !== undefined && { hooks },
      })
    } catch (error) {
      catalog.skipped.push({ name: string(name)?.slice(0, 64) ?? `number ${index + 1}`, reason: (error as Error).message })
    }
  }
  return catalog
}

function entrySource(source: unknown, pluginRoot?: string): Entry['source'] {
  if (typeof source === 'string') {
    if (source.startsWith('./')) {
      // Some catalogs leave pluginRoot out of these paths, so it is the second try.
      return { type: 'inside', paths: [below(source), ...pluginRoot === undefined ? [] : [below(posix.join(pluginRoot, source))]] }
    }
    if (pluginRoot !== undefined && !/[\\/]/u.test(source) && !/^\.{0,2}$/u.test(source)) return { type: 'inside', paths: [below(posix.join(pluginRoot, source))] }
    throw new Error('its path does not start with ./')
  }
  if (!isRecord(source)) throw new Error('it has no source')
  const url = source.source === 'github' ? source.repo : source.source === 'url' || source.source === 'git-subdir' ? source.url : undefined
  if (typeof url !== 'string') throw new Error(`its source type "${String(source.source).slice(0, 32)}" is not supported`)
  const sha = source.sha
  if (sha !== undefined && !(typeof sha === 'string' && /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(sha))) throw new Error('its sha is not a full commit id')
  if (source.source === 'git-subdir' && !string(source.path)) throw new Error('it has no path')
  return {
    type: 'remote', remote: remote(url, string(source.ref)),
    ...source.source === 'git-subdir' && { path: below(source.path as string) }, ...sha !== undefined && { sha },
  }
}

/** A folder inside the repository, without ./ and trailing slashes. The repository itself is ''. */
export function below(path: string): string {
  const clean = posix.normalize(path).replace(/\/+$/u, '')
  if (path.includes('\\') || posix.isAbsolute(clean) || clean === '..' || clean.startsWith('../')) throw new Error(`the path "${path}" leaves the repository`)
  return clean === '.' ? '' : clean
}
