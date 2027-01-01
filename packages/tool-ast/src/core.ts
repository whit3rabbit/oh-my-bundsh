/**
 * Runs the packaged ast-grep executable and parses its matches.
 * Derived from https://github.com/hy-sde/dsh-tool-ast, a port of https://github.com/can1357/oh-my-pi (MIT).
 * Copyright (c) 2026 hy-sde. Copyright (c) 2025 Mario Zechner. Copyright (c) 2025-2026 Can Bölük.
 */
import { existsSync, realpathSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-llm'
import type {} from '@deepseek-ai/dsh-subprocess'
import type {} from '@deepseek-ai/dsh-working-directory'
import { ToolArgsError, type ToolExecution } from '@deepseek-ai/dsh-tools'

export type AstErrorCode = 'AST_ABORTED' | 'AST_FAILED' | 'AST_FILE_CHANGED' | 'AST_REJECTED' | 'AST_TOO_LARGE' | 'AST_UNAVAILABLE'

export class AstError extends HarnessError {
  constructor(message: string, code: AstErrorCode, options?: ErrorOptions) {
    super(message, code, options)
    this.name = 'AstError'
  }
}

export const STRICTNESS = ['cst', 'smart', 'ast', 'relaxed', 'signature', 'template'] as const

/** Arguments that ast_grep and ast_edit share. */
export interface PatternArgs {
  pat: string
  path?: string
  include?: string
  lang?: string
  strictness?: (typeof STRICTNESS)[number]
}

const RAW_OUTPUT_MAX_BYTES = 8 * 1024 * 1024
const WARNINGS_MAX_BYTES = 2000

// The profile holds a link to this package, and the executable is found from the real location.
const packageDir = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))))

let cachedAstGrepPath: string | undefined

/**
 * Find ast-grep in the platform package that was installed with this one. Never falls back to PATH.
 * `@ast-grep/cli` itself is not used, because it needs an install script to put its executable in place.
 */
export function astGrepPath(): string {
  if (cachedAstGrepPath !== undefined) return cachedAstGrepPath
  const { resolve: find } = createRequire(join(packageDir, 'package.json'))
  const base = `@ast-grep/cli-${process.platform}-${process.arch}`
  const names = process.platform === 'linux' ? [`${base}-gnu`, `${base}-musl`] : [process.platform === 'win32' ? `${base}-msvc` : base]
  for (const name of names) {
    try {
      const path = join(dirname(find(`${name}/package.json`)), process.platform === 'win32' ? 'ast-grep.exe' : 'ast-grep')
      if (existsSync(path)) {
        cachedAstGrepPath = path
        return path
      }
    } catch { /* not installed for this platform */ }
  }
  throw new AstError(`ast-grep is not installed for ${process.platform}-${process.arch}`, 'AST_UNAVAILABLE')
}

/** Reject what the schema cannot: blank values, and misspelled names, which would silently widen the scope. */
export function checkArgs(args: PatternArgs, allowed: readonly string[]): void {
  const problems = Object.keys(args).filter(key => !allowed.includes(key)).map(key => `unknown argument "${key}"`)
  for (const key of ['pat', 'path', 'include', 'lang'] as const) {
    if (args[key]?.trim() === '') problems.push(`${key} must not be blank`)
  }
  if (problems.length > 0) throw new ToolArgsError(problems)
}

/** Several roots can be separated by semicolons. */
export function splitRoots(path: string | undefined): string[] {
  return (path ?? '').split(';').map(root => root.trim()).filter(root => root !== '')
}

export function buildArgv(args: PatternArgs, rewrite?: string): string[] {
  // `--name=value` and `--` keep a value or path that starts with a dash from being read as an option.
  return [
    'run', `--config=${join(packageDir, 'sgconfig.yml')}`, '--color=never', '--json=stream', `--pattern=${args.pat}`,
    ...rewrite === undefined ? [] : [`--rewrite=${rewrite}`],
    ...args.lang === undefined ? [] : [`--lang=${args.lang.trim()}`],
    ...args.strictness === undefined ? [] : [`--strictness=${args.strictness}`],
    ...args.include === undefined ? [] : [`--globs=${args.include.trim()}`],
    '--', ...splitRoots(args.path),
  ]
}

export interface AstMatch {
  /** Absolute path. */
  file: string
  line: number
  column: number
  /** Byte range of `text` in the file. */
  start: number
  end: number
  text: string
  captures: { name: string; value: string }[]
  rewrite?: { start: number; end: number; text: string }
}

export interface AstRun {
  /** In file and position order. ast-grep prints files in whatever order its threads finish. */
  matches: AstMatch[]
  /** What ast-grep complained about, such as a path it could not read. */
  warnings: string | undefined
  workdir: string
}

interface RawRange { byteOffset: { start: number; end: number }; start: { line: number; column: number } }
interface RawNode { text: string; range: RawRange }
interface RawMatch extends RawNode {
  file: string
  replacement?: string
  replacementOffsets?: { start: number; end: number }
  metaVariables?: { single?: Record<string, RawNode>; multi?: Record<string, RawNode[]> }
}

export function parseMatches(stdout: string, workdir: string): AstMatch[] {
  const matches = stdout.split('\n').filter(line => line.trim() !== '').map((line): AstMatch => {
    try {
      const raw = JSON.parse(line) as RawMatch
      const { start, end } = raw.range.byteOffset
      const captures = Object.entries(raw.metaVariables?.single ?? {}).map(([name, node]) =>
        ({ name: `$${name}`, value: node.text, at: node.range.byteOffset.start }))
      for (const [name, nodes] of Object.entries(raw.metaVariables?.multi ?? {})) {
        // Each separator is its own node, so take the source text from the first node to the last.
        const [first, last] = [nodes[0], nodes.at(-1)]
        const value = first && last
          ? Buffer.from(raw.text).subarray(first.range.byteOffset.start - start, last.range.byteOffset.end - start).toString()
          : ''
        captures.push({ name: `$$$${name}`, value, at: first?.range.byteOffset.start ?? end })
      }
      // ast-grep prints captures in a random order.
      captures.sort((a, b) => a.at - b.at || (a.name < b.name ? -1 : 1))
      return {
        file: resolve(workdir, raw.file), line: raw.range.start.line + 1, column: raw.range.start.column + 1, start, end, text: raw.text,
        captures: captures.map(({ name, value }) => ({ name, value })),
        ...raw.replacement === undefined || !raw.replacementOffsets ? {} : { rewrite: { ...raw.replacementOffsets, text: raw.replacement } },
      }
    } catch (error) {
      throw new AstError('ast-grep printed a line that is not a match', 'AST_FAILED', { cause: error })
    }
  })
  matches.sort((a, b) => a.file < b.file ? -1 : a.file > b.file ? 1 : a.start - b.start || b.end - a.end)
  // Overlapping roots, such as "src;src/a.ts", report the same match twice.
  return matches.filter((match, index) => {
    const previous = matches[index - 1]
    return !previous || previous.file !== match.file || previous.start !== match.start || previous.end !== match.end
  })
}

export async function runAstGrep(ctx: Context, exec: ToolExecution, args: PatternArgs, rewrite?: string): Promise<AstRun> {
  const workdir = exec.agent ? await ctx.workingDirectory.ensure(exec.agent, exec.signal) : process.cwd()
  const argv = [astGrepPath(), ...buildArgv(args, rewrite)]
  const aborted = (cause?: unknown): AstError => new AstError('ast-grep was stopped by a timeout or cancellation', 'AST_ABORTED', { cause })
  if (exec.signal.aborted) throw aborted()
  let exitCode: number | null
  let stdout
  let stderr
  try {
    const handle = ctx.subprocess.spawn({
      argv, cwd: workdir, graceMs: 3000, signal: exec.signal,
      stdio: { stdin: 'ignore', stdout: { maxBytes: RAW_OUTPUT_MAX_BYTES }, stderr: { maxBytes: 64 * 1024 } },
    })
    exitCode = (await handle.done).exitCode
    stdout = handle.collected.stdout?.readFrom(0)
    stderr = handle.collected.stderr?.readFrom(0)
  } catch (error) {
    if (exec.signal.aborted) throw aborted(error)
    throw new AstError('ast-grep could not be started', 'AST_FAILED', { cause: error })
  }
  // A caller can abort while the process is running, which the check above cannot see.
  if ((exec.signal as AbortSignal).aborted) throw aborted()
  if (!stdout || !stderr) throw new AstError('ast-grep output was not collected', 'AST_FAILED')
  const message = clip(stderr.text.trim(), WARNINGS_MAX_BYTES)
  // 0 and 1 both mean the search ran. 1 usually means no match, but it also covers a missing path.
  if (exitCode !== 0 && exitCode !== 1) throw new AstError(`ast-grep failed (exit ${exitCode}): ${message}`, exitCode === 2 ? 'AST_REJECTED' : 'AST_FAILED')
  if (stdout.lossy) throw new AstError('Too many matches to read. Narrow pat, path or include.', 'AST_TOO_LARGE')
  const matches = parseMatches(stdout.text, workdir)
  if (matches.length === 0 && /^error:/imu.test(message)) throw new AstError(`ast-grep could not search: ${message}`, 'AST_REJECTED')
  return { matches, warnings: message === '' ? undefined : message, workdir }
}

/** Shorten text to a byte limit without cutting a character in half. */
export function clip(text: string, maxBytes: number): string {
  const bytes = Buffer.from(text)
  if (bytes.length <= maxBytes) return text
  let end = maxBytes
  while (end > 0 && ((bytes[end] ?? 0) & 0xc0) === 0x80) end -= 1
  return `${bytes.subarray(0, end).toString()} … (cut)`
}

/** Keep the first items that fit both limits. The result goes to the model and into the session log. */
export function keepFirst<T>(items: readonly T[], maxItems: number, maxBytes: number): T[] {
  let bytes = 0
  const kept: T[] = []
  for (const item of items.slice(0, maxItems)) {
    bytes += Buffer.byteLength(JSON.stringify(item))
    if (kept.length > 0 && bytes > maxBytes) break
    kept.push(item)
  }
  return kept
}

/** Short path inside the working directory, absolute path elsewhere. */
export function displayPath(file: string, workdir: string): string {
  const path = relative(workdir, file)
  return path === '' || path === '..' || path.startsWith(`..${sep}`) || isAbsolute(path) ? file : path
}

export function groupBy<T>(items: readonly T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>()
  for (const item of items) {
    const group = groups.get(key(item))
    if (group) group.push(item)
    else groups.set(key(item), [item])
  }
  return groups
}

/** Schema of the arguments both tools share. */
export const PATTERN_PARAMETERS = {
  include: { type: 'string', description: 'One glob filter for file names, such as "*.ts" or "*.{js,jsx}".' },
  lang: { type: 'string', description: 'Language of the pattern and files, such as "ts" or "python". Normally inferred from the file extension.' },
  strictness: { type: 'string', enum: [...STRICTNESS], description: 'How exactly the syntax must match. Default "smart". "ast" also ignores punctuation, "signature" also ignores text.' },
} as const
