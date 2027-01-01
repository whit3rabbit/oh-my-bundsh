/** Gets the files of a repository or folder. Nothing from it runs, and nothing is written outside a temporary folder. */
import { createHash } from 'node:crypto'
import { lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { readFile, rm, stat } from 'node:fs/promises'
import { homedir } from 'node:os'
import { delimiter, dirname, isAbsolute, join, relative, sep } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-subprocess'
import type { Remote } from './catalog.ts'
import { readTar, type Tree } from './tar.ts'

const MAX_COMPRESSED = 64 * 1024 * 1024
const MAX_UNPACKED = 256 * 1024 * 1024
const MAX_FILES = 20_000
const TIMEOUT = 5 * 60_000

export interface Snapshot extends Tree { commit: string }

export interface Options {
  signal: AbortSignal
  /** The commit it must be. */
  sha?: string
  wanted?: (path: string) => boolean
  /** An empty folder to work in. */
  scratch: string
  /** GitHub's archive server. */
  archives: string
}

export async function fetchRemote(ctx: Context, remote: Remote, options: Options): Promise<Snapshot> {
  const signal = AbortSignal.any([options.signal, AbortSignal.timeout(TIMEOUT)])
  const archive = (remote.type === 'github' ? await githubArchive(remote, options, signal) : undefined) ?? await gitArchive(ctx, remote, options, signal)
  const { commit, files, links } = readTar(archive, MAX_FILES, options.wanted)
  if (commit === undefined) throw new Error('The archive does not say which commit it is.')
  if (options.sha !== undefined && commit !== options.sha) throw new Error(`Expected commit ${options.sha}, but got ${commit}.`)
  return { commit, files, links }
}

/** Without Git, which not everybody has. Undefined when GitHub does not show the repository to strangers. */
async function githubArchive(remote: Remote & { type: 'github' }, { sha, archives }: Options, signal: AbortSignal): Promise<Uint8Array | undefined> {
  const response = await fetch(`${archives}/${remote.repo}/tar.gz/${encodeURI(sha ?? remote.ref ?? 'HEAD')}`, { signal, redirect: 'error' })
  if (response.status === 404) return undefined
  if (!response.ok || !response.body) throw new Error(`GitHub answered ${response.status} for ${remote.repo}.`)
  // Counted on both sides, because a small archive can unpack to any size.
  return collect(limit(response.body, MAX_COMPRESSED).pipeThrough(new DecompressionStream('gzip')), MAX_UNPACKED)
}

/** The catalog behind an https URL. */
export async function fetchText(url: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT)]), redirect: 'error' })
  if (!response.ok || !response.body) throw new Error(`${new URL(url).host} answered ${response.status}.`)
  return new TextDecoder().decode(await collect(response.body, 8 * 1024 * 1024))
}

function limit(body: ReadableStream<Uint8Array>, max: number): ReadableStream<Uint8Array<ArrayBuffer>> {
  let size = 0
  return body.pipeThrough(new TransformStream<Uint8Array, Uint8Array<ArrayBuffer>>({
    transform(chunk, controller) {
      size += chunk.length
      if (size > max) controller.error(tooLarge(max))
      else controller.enqueue(chunk as Uint8Array<ArrayBuffer>)
    },
  }))
}

async function collect(body: ReadableStream<Uint8Array>, max: number): Promise<Uint8Array> {
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of body) {
    size += chunk.length
    if (size > max) throw tooLarge(max)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks)
}

const tooLarge = (max: number): Error => new Error(`It is larger than ${max / 1024 / 1024} MB.`)

/**
 * With the user's Git, for private repositories and other servers. There is no working tree, so hooks, filters, LFS and
 * submodules never run. The user's own configuration applies, because it holds the way to sign in.
 */
async function gitArchive(ctx: Context, remote: Remote, { sha, scratch }: Options, signal: AbortSignal): Promise<Uint8Array> {
  const url = remote.type === 'git' ? remote.url : `https://github.com/${remote.repo}.git`
  const PATH = trustedPath(process.env.PATH ?? '', process.cwd())
  let executable: string
  try { executable = await ctx.subprocess.resolveExecutable('git', { PATH }, signal) } catch {
    throw new Error(remote.type === 'github' ? `GitHub has no public repository ${remote.repo}. For a private one, install Git.` : 'This source needs Git, which is not installed.')
  }
  const foreign = Object.keys(process.env).filter(key => /^GIT_/iu.test(key) && !/^GIT_SSH(?:_COMMAND)?$/iu.test(key))
  const env: Record<string, string | undefined> = {
    ...Object.fromEntries(foreign.map(key => [key, undefined])),
    PATH, LC_ALL: 'C', GIT_ALLOW_PROTOCOL: 'https:ssh', GIT_LFS_SKIP_SMUDGE: '1',
    // Nobody sees a prompt.
    GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', SSH_ASKPASS_REQUIRE: 'never', GCM_INTERACTIVE: 'never',
    ...!process.env.GIT_SSH && !process.env.GIT_SSH_COMMAND && { GIT_SSH_COMMAND: 'ssh -o BatchMode=yes' },
  }
  const git = async (...args: string[]): Promise<string> => {
    const handle = ctx.subprocess.spawn({
      argv: [executable, '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', ...args],
      cwd: scratch, env, signal, graceMs: 1000,
      stdio: { stdin: 'ignore', stdout: { maxBytes: 4096 }, stderr: { maxBytes: 4096 } },
    })
    const { exitCode } = await handle.done
    signal.throwIfAborted()
    if (exitCode !== 0) throw new Error(`Git could not get ${url}: ${handle.collected.stderr?.readFrom(0).text.trim() || `exit code ${exitCode}`}`)
    return handle.collected.stdout?.readFrom(0).text.trim() ?? ''
  }
  const repository = join(scratch, 'repository')
  const output = join(scratch, 'archive.tar')
  await git('init', '--quiet', '--bare', '--template=', repository)
  await git('--git-dir', repository, 'fetch', '--quiet', '--depth', '1', '--no-tags', '--no-recurse-submodules', '--', url, sha ?? remote.ref ?? 'HEAD')
  const commit = await git('--git-dir', repository, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}')
  await git('--git-dir', repository, 'archive', '--format=tar', '--prefix=repository/', `--output=${output}`, commit)
  if ((await stat(output)).size > MAX_UNPACKED) throw tooLarge(MAX_UNPACKED)
  const archive = await readFile(output)
  await rm(repository, { recursive: true, force: true })
  await rm(output, { force: true })
  return archive
}

/** A folder on this computer, copied as it is now. Its "commit" is a hash of its files. */
export function readFolder(folder: string, wanted: (path: string) => boolean = () => true): Snapshot {
  const files: Tree['files'] = new Map()
  const links: string[] = []
  let size = 0
  const walk = (prefix: string): void => {
    for (const { name } of readdirSync(join(folder, prefix), { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${name}` : name
      const info = lstatSync(join(folder, path))
      if (info.isDirectory()) {
        if (name !== '.git') walk(path)
      } else if (info.isSymbolicLink()) links.push(path)
      else if (info.isFile() && wanted(path)) {
        size += info.size
        if (size > MAX_UNPACKED) throw tooLarge(MAX_UNPACKED)
        if (files.size >= MAX_FILES) throw new Error(`The folder has more than ${MAX_FILES} files.`)
        files.set(path, { data: readFileSync(join(folder, path)), executable: (info.mode & 0o100) !== 0 })
      }
    }
  }
  if (!statSync(folder, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`There is no folder ${folder}.`)
  walk('')
  return { commit: digest(files), files, links }
}

/** The files below `path`, or undefined when there are none. */
export function subtree<T extends Tree>(tree: T, path: string): T | undefined {
  if (path === '') return tree
  const inside = (name: string): boolean => name.startsWith(`${path}/`)
  const files = new Map([...tree.files].filter(([name]) => inside(name)).map(([name, file]) => [name.slice(path.length + 1), file]))
  return files.size === 0 ? undefined : { ...tree, files, links: tree.links.filter(inside).map(name => name.slice(path.length + 1)) }
}

export function digest(files: Tree['files'], extra = ''): string {
  const hash = createHash('sha256').update(extra)
  for (const [path, { data, executable }] of [...files].sort(([a], [b]) => a < b ? -1 : 1)) {
    hash.update(`\0${path}\0${executable}\0${data.length}\0`).update(data)
  }
  return hash.digest('hex')
}

export function write(files: Tree['files'], folder: string): void {
  for (const [path, { data, executable }] of files) {
    const target = join(folder, path)
    mkdirSync(dirname(target), { recursive: true })
    writeFileSync(target, data, { mode: executable ? 0o755 : 0o644 })
  }
}

function canonical(path: string): string {
  try {
    return realpathSync.native(path)
  } catch {
    return path
  }
}

function fold(path: string): string {
  return process.platform === 'darwin' || process.platform === 'win32' ? path.toLowerCase() : path
}

/**
 * The entries of `path` that a repository cannot fill. Inside the working directory anything can be planted, and `bun run`
 * adds node_modules/.bin of that directory and all above it. The same rule as in @bundsh/debug and @bundsh/lsp.
 */
export function trustedPath(path: string, cwd: string, home = homedir()): string {
  // Started from the home directory or above, everything the user installed would count as inside.
  const repositories = contains(cwd, home) ? [] : [...new Set([cwd, canonical(cwd)])]
  const isNodeModulesBin = (entry: string): boolean => /[\\/]node_modules[\\/]\.bin[\\/]?$/u.test(entry)
  return path.split(delimiter).filter((entry) => {
    if (!isAbsolute(entry)) return false
    const real = canonical(entry)
    return !isNodeModulesBin(entry) && !isNodeModulesBin(real)
      && !repositories.some(repository => contains(repository, entry) || contains(repository, real))
  }).join(delimiter)
}

export function contains(parent: string, path: string): boolean {
  const between = relative(fold(parent), fold(path))
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/** Verify `path` is a real non-symlink entry contained canonically inside `root`, which the user chose and may be a link. */
export function localChild(root: string, relPath: string): string | undefined {
  const realRoot = canonical(root)
  const candidate = join(realRoot, relPath)
  const info = lstatSync(candidate, { throwIfNoEntry: false })
  if (info === undefined || info.isSymbolicLink()) return undefined
  const realCandidate = canonical(candidate)
  return contains(realRoot, realCandidate) ? realCandidate : undefined
}
