/** lsp_rename: rename a symbol everywhere, preview first. The server only proposes; files are written through `ctx.fs`. */
import { relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { Context } from '@deepseek-ai/cordis'
import { FsError, type FsTarget, type FsVersion } from '@deepseek-ai/dsh-fs'
import { sandboxDenialMarker } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { defineTool, type DiffResultView, type ToolExecution, type ToolResult } from '@deepseek-ai/dsh-tools'
import { LspError, type LspFileEdits, type LspPosition, type LspRenameRequest, type LspTextEdit } from './engine/lsp/index.ts'

const MAX_FILES = 200
const MAX_SHOWN = 100
const MAX_LINE = 300
const FILE_MAX_BYTES = 10 * 1024 * 1024
const NAME = /[\p{ID_Continue}$]/u

interface RenameArgs { file_path: string; line: number; character: number; new_name: string; apply?: boolean }
interface Change { path: string; line: number; before: string; after: string }
interface Renamed { applied: boolean; name: string; changes: Change[]; total: number; files: number }
interface Plan { target: FsTarget; path: string; version: FsVersion; content: string; changes: Change[] }

/** Where each line starts, by the protocol's line endings. */
function lineStarts(text: string): number[] {
  return [0, ...[...text.matchAll(/\r\n|\n|\r/gu)].map(match => match.index + match[0].length)]
}

/** The name at a position, also when the cursor is right behind it. */
export function nameAt(text: string, { line, character }: LspPosition): string | undefined {
  const start = lineStarts(text)[line]
  if (start === undefined) return undefined
  const content = /^[^\r\n]*/u.exec(text.slice(start))?.[0] ?? ''
  return [...content.matchAll(new RegExp(`${NAME.source}+`, 'gu'))].find(match => match.index <= character && character <= match.index + match[0].length)?.[0]
}

/**
 * Apply one file's edits. Each must replace the old name, or insert text beside it. Anything else means that the server
 * looked at other text than what is on disk, and the edit would hit the wrong place.
 */
export function applyEdits(text: string, edits: readonly LspTextEdit[], name: string, path: string): { content: string; changes: Change[] } {
  const starts = lineStarts(text)
  const lineEnd = (line: number): number => {
    const start = starts[line]
    if (start === undefined) return -1
    const next = starts[line + 1]
    if (next === undefined) return text.length
    if (next >= 2 && text[next - 2] === '\r' && text[next - 1] === '\n') return next - 2
    return next - 1
  }
  const offset = ({ line, character }: LspPosition): number => {
    const start = starts[line]
    const end = lineEnd(line)
    if (start === undefined || end < 0 || character < 0 || start + character > end) return Infinity
    return start + character
  }
  const line = (source: string, at: number): string => /[^\r\n]*$/u.exec(source.slice(0, at))![0] + /^[^\r\n]*/u.exec(source.slice(at))![0]
  const unique = new Map(edits.map(({ range, newText }) => [JSON.stringify([range, newText]), { start: offset(range.start), end: offset(range.end), line: range.start.line, newText }]))
  const sorted = [...unique.values()].sort((a, b) => a.start - b.start || a.end - b.end)
  const isNameChar = (ch: string | undefined): boolean => ch !== undefined && NAME.test(ch)
  let content = ''
  let position = 0
  const lines = new Map<number, number>()
  for (const { start, end, line: number, newText } of sorted) {
    const old = end >= start && end <= text.length ? text.slice(start, end) : ''
    const beforeName = start >= name.length && text.slice(start - name.length, start) === name && !isNameChar(text[start - name.length - 1])
    const afterName = text.slice(start, start + name.length) === name && !isNameChar(text[start + name.length])
    const adjacent = beforeName || afterName
    const validOld = old === '' ? adjacent
      : !/[\r\n]/u.test(old)
        && (old === name || old === `#${name}` || old === `r#${name}`)
        && !isNameChar(text[start - 1])
        && !isNameChar(text[end])
    if (!Number.isFinite(start) || !Number.isFinite(end) || end < start || start < position || end > text.length || !validOld) {
      throw new LspError(`The language server's edits do not replace "${name}" in ${path}. Point at the symbol itself. If you did, the file may have changed, so try again. Nothing was changed.`, 'LSP_STALE_EDIT')
    }
    content += text.slice(position, start)
    // The new line is read after all edits, as one line can hold several.
    if (!lines.has(number)) lines.set(number, start)
    content += newText
    position = end
  }
  content += text.slice(position)
  const after = content.split(/\r\n|\n|\r/u)
  const before = text.split(/\r\n|\n|\r/u)
  // An edit that adds or removes lines would shift the numbers, so then show the old line only.
  const shifted = after.length !== before.length
  return { content, changes: [...lines].map(([number, at]) => ({
    path, line: number + 1, before: line(text, at).slice(0, MAX_LINE), after: shifted ? '' : (after[number] ?? '').slice(0, MAX_LINE),
  })) }
}

export function formatRenamed({ applied, name, changes, total, files }: Renamed, newName: string): string {
  if (total === 0) return `Nothing to rename for "${name}" at this position. Nothing was changed.`
  const count = `${total} line${total === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}`
  const parts = [applied
    ? `Renamed ${name} to ${newName}: ${count}.`
    : `Preview of renaming ${name} to ${newName}: ${count}. Nothing was written. Repeat the call with apply: true to write it.`]
  for (const path of new Set(changes.map(change => change.path))) {
    parts.push([path, ...changes.filter(change => change.path === path).flatMap(({ line, before, after }) => [`line ${line}:`, `- ${before}`, `+ ${after}`])].join('\n'))
  }
  if (changes.length < total) parts.push(`Only the first ${changes.length} lines are shown.`)
  return parts.join('\n\n')
}

export function registerRename(ctx: Context, extensions: string): void {
  /** Servers do not count a byte order mark, so it is kept apart. */
  const read = async (target: FsTarget, signal?: AbortSignal): Promise<{ mark: string; text: string }> => {
    const bytes = await ctx.fs.readBytes(target, signal, FILE_MAX_BYTES)
    // Anything that does not survive the way back would be damaged by writing it.
    const text = new TextDecoder('utf-8', { ignoreBOM: true }).decode(bytes)
    if (!Buffer.from(text).equals(Buffer.from(bytes))) throw new LspError(`${ctx.fs.processPath(target)} is not UTF-8 text`, 'LSP_UNSUPPORTED_ENCODING')
    const mark = text.startsWith('\ufeff') ? '\ufeff' : ''
    return { mark, text: text.slice(mark.length) }
  }

  const toFilePath = (uri: string): string | undefined => {
    if (!uri.startsWith('file:')) return undefined
    try {
      return fileURLToPath(uri)
    } catch {
      return undefined
    }
  }

  /** Whether an edit position lies inside a named `import { ... }` clause (linear-time scan). */
  const isInNamedImport = (text: string, starts: readonly number[], position: LspPosition): boolean => {
    const lineStart = starts[position.line]
    if (lineStart === undefined) return false
    const offset = lineStart + position.character
    if (offset < 0 || offset > text.length) return false
    const open = text.lastIndexOf('{', offset)
    if (open < 0) return false
    const close = text.indexOf('}', open)
    if (close >= 0 && close < offset) return false
    let boundary = -1
    for (const delimiter of [';', '}', '\r', '\n']) {
      const idx = text.lastIndexOf(delimiter, open - 1)
      if (idx > boundary) boundary = idx
    }
    const header = text.slice(boundary + 1, open)
    return /^\s*import\s+(?:type\s+)?(?:[\p{ID_Start}_$][\p{ID_Continue}$]*\s*,\s*)?$/u.test(header)
  }

  /**
   * Every edit for a rename. TypeScript never lets one spread through an import: at a use it only writes
   * `import { old as new }`, and at the declaration it writes `import { new as old }` in the other files. Both are
   * correct code, but the first renames nothing and the second leaves the old name everywhere.
   */
  async function collect(request: LspRenameRequest, name: string, root: FsTarget, signal?: AbortSignal): Promise<LspFileEdits[]> {
    const { newName } = request
    const fresh = ctx.lsp as typeof ctx.lsp & {
      syncWorkspace?: (workspaceRoot: string, filePaths: readonly string[], signal?: AbortSignal) => Promise<void>
      renameFresh?: typeof ctx.lsp.rename
      queryFresh?: typeof ctx.lsp.query
    }
    const doRename = fresh.renameFresh ? fresh.renameFresh.bind(fresh) : ctx.lsp.rename.bind(ctx.lsp)
    const doQuery = fresh.queryFresh ? fresh.queryFresh.bind(fresh) : ctx.lsp.query.bind(ctx.lsp)
    await fresh.syncWorkspace?.(request.workspaceRoot, [request.filePath], signal)
    let files = await doRename(request, signal)
    if (files.some(({ edits }) => edits.some(({ newText }) => newText === `${name} as ${newName}`))) {
      const found = await doQuery({ ...request, operation: 'goToDefinition' }, signal)
      const [place, ...others] = found.kind === 'locations' ? found.locations : []
      // What another package declares cannot be renamed there, so then the alias is the right answer.
      const targetPath = place && others.length === 0 ? toFilePath(place.uri) : undefined
      if (place && targetPath !== undefined && !place.uri.includes('/node_modules/')) {
        const target = await ctx.fs.resolve(targetPath, signal ? { signal } : {})
        if (ctx.fs.contains(root, target)) {
          files = await doRename({ ...request, filePath: targetPath, position: place.range.start }, signal)
        }
      }
    }
    const result: LspFileEdits[] = []
    for (const { uri, edits } of files) {
      const aliases = edits.filter(({ newText }) => newText === `${newName} as ${name}`)
      if (aliases.length === 0) {
        result.push({ uri, edits })
        continue
      }
      const filePath = toFilePath(uri)
      if (filePath === undefined) {
        result.push({ uri, edits })
        continue
      }
      const target = await ctx.fs.resolve(filePath, signal ? { signal } : {})
      if (!ctx.fs.contains(root, target)) {
        result.push({ uri, edits })
        continue
      }
      const { text } = await read(target, signal)
      const starts = lineStarts(text)
      // An alias in `export { new as old }` keeps the name that others import, so it stays.
      const imports = aliases.filter(({ range: { start } }) => isInNamedImport(text, starts, start))
      result.push({ uri, edits: edits.filter(edit => !imports.includes(edit)) })
      for (const { range } of imports) {
        for (const local of await ctx.lsp.rename({ ...request, filePath, position: range.start }, signal)) {
          result.push({ uri: local.uri, edits: local.edits.map(edit => edit.newText === `${name} as ${newName}` ? { ...edit, newText: newName } : edit) })
        }
      }
    }
    return result
  }

  /** Work out every new file and check every permission to edit, so that most failures come before the first write. */
  async function plan(args: RenameArgs, exec: ToolExecution, workspaceRoot: string): Promise<{ name: string; plans: Plan[] }> {
    const { signal } = exec
    const options = { cwd: workspaceRoot, ...signal ? { signal } : {} }
    const position = { line: args.line - 1, character: args.character - 1 }
    const root = await ctx.fs.resolve(workspaceRoot, options)
    const startTarget = await ctx.fs.resolve(args.file_path, options)
    if (!ctx.fs.contains(root, startTarget)) {
      throw new LspError(`${args.file_path} is outside the workspace. Nothing was changed.`, 'LSP_FILE_OUTSIDE_WORKSPACE')
    }
    const name = nameAt((await read(startTarget, signal)).text, position)
    if (name === undefined) throw new LspError(`There is no name at ${args.file_path}:${args.line}:${args.character}`, 'LSP_INVALID_ARGS')
    const files = new Map<string, { target: FsTarget; path: string; edits: LspTextEdit[] }>()
    for (const { uri, edits } of await collect({ filePath: args.file_path, workspaceRoot, position, newName: args.new_name }, name, root, signal)) {
      const file = toFilePath(uri)
      const target = file === undefined ? undefined : await ctx.fs.resolve(file, options)
      // Renaming only the part inside the project would break the code, so refuse all of it.
      if (target === undefined || !ctx.fs.contains(root, target)) {
        throw new LspError(`${name} is also used in ${file ?? uri}, which is outside the workspace. Nothing was changed.`, 'LSP_FILE_OUTSIDE_WORKSPACE')
      }
      const known = files.get(target.targetKey)
      if (known) known.edits.push(...edits)
      else files.set(target.targetKey, { target, path: relative(ctx.fs.processPath(root), ctx.fs.processPath(target)), edits: [...edits] })
    }
    if (files.size > MAX_FILES) throw new LspError(`This would change ${files.size} files and the limit is ${MAX_FILES}.`, 'LSP_TOO_LARGE')
    const plans: Plan[] = []
    for (const { target, path, edits } of files.values()) {
      const info = await ctx.fs.stat(target, signal)
      if (!info) throw new LspError(`${path} was removed. Try again.`, 'LSP_STALE_EDIT')
      const { mark, text } = await read(target, signal)
      const { content, changes } = applyEdits(text, edits, name, path)
      if (content === text) continue
      plans.push({ target, path, version: info.version, content: mark + content, changes })
    }
    return { name, plans }
  }

  async function write(plans: readonly Plan[], exec: ToolExecution): Promise<void> {
    const policy = ctx.get('sandboxPolicy')?.resolve({
      ...exec.agent ? { session: exec.agent.session } : {}, ...exec.parent ? { parent: exec.parent.token } : {},
    })
    if (ctx.fs.sandboxMode !== undefined && !policy) throw new LspError('The filesystem is sandboxed but no sandbox policy is loaded', 'LSP_FAILED')
    if (policy?.mode === 'read-only') throw new FsError(`${sandboxDenialMarker(policy.mode)}\nNothing was written.`, 'FS_SANDBOX_DENIED')
    const written: string[] = []
    for (const { target, path, version: initialVersion, content } of plans) {
      try {
        ctx.emit('fs/observed', target, { kind: 'present', version: initialVersion }, exec)
        const intent = await ctx.waterfall('fs/edit-intent', target, exec, () => undefined)
        const version = intent?.version ?? initialVersion
        const outcome = await ctx.fs.writeBytes(target, Buffer.from(content), { createMode: 0o644, expected: { kind: 'replaceIfVersion', version } }, exec.signal, policy)
        ctx.emit('fs/observed', target, { kind: 'present', version: outcome.version }, exec)
        written.push(path)
      } catch (error) {
        const reason = error instanceof FsError && error.code === 'FS_SANDBOX_DENIED' && policy
          ? sandboxDenialMarker(policy.mode)
          : error instanceof Error ? error.message : String(error)
        const message = `${path}: ${reason}\n${written.length === 0 ? 'Nothing was written.' : `Already written: ${written.join(', ')}.`}`
        throw error instanceof FsError ? new FsError(message, error.code, { cause: error }) : new LspError(message, 'LSP_FAILED', { cause: error })
      }
    }
  }

  ctx.tools.register(defineTool({
    name: 'lsp_rename',
    guidance: {
      order: 'TOOL_EDIT',
      text: 'Use lsp_rename to rename a function, variable, type or other symbol, instead of replacing text. Call it once to preview, check the result, then repeat the call with apply: true.',
      retirement: 'The lsp_rename tool is no longer available. Its guidance no longer applies.',
    },
    description: `Rename a symbol and every use of it across the project, with a language server. Without \`apply: true\` it only shows the changes. It does not change comments, strings or documents that mention the name. Works for ${extensions}.`,
    parameters: {
      file_path: { type: 'string', required: true, description: 'A file that contains the symbol, relative to the workspace or absolute.' },
      line: { type: 'integer', required: true, description: 'One-based line of the symbol.' },
      character: { type: 'integer', required: true, description: 'One-based UTF-16 column of the symbol.' },
      new_name: { type: 'string', required: true, description: 'The new name.' },
      apply: { type: 'boolean', description: 'true writes the files. Default false, which previews.' },
    },
    timeoutMs: 120_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          applied: { type: 'boolean', required: true },
          name: { type: 'string', required: true, description: 'The old name.' },
          changes: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                line: { type: 'integer', required: true },
                before: { type: 'string', required: true },
                after: { type: 'string', required: true },
              },
            },
          },
          total: { type: 'integer', required: true, description: 'Changed lines.' },
          files: { type: 'integer', required: true },
        },
      },
      render: (args, value) => [{ type: 'text', text: formatRenamed(value, args.new_name) }],
      presentationMeta: (_args, { changes }) => ({ diffs: changes.map(({ path, before, after }) => ({ path, oldText: before, newText: after })) }),
    },
    async execute(args: RenameArgs, exec): Promise<Renamed> {
      // Servers check names only in part, and one that is no name would write arbitrary text into many files.
      if (!/^(?:#|r#)?[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(args.new_name)) throw new LspError(`"${args.new_name}" is not a name`, 'LSP_INVALID_ARGS')
      if (args.line < 1 || args.character < 1) throw new LspError('line and character start at 1', 'LSP_INVALID_ARGS')
      const workspaceRoot = exec.agent === undefined ? undefined : await ctx.workingDirectory.ensure(exec.agent, exec.signal)
      if (workspaceRoot === undefined) throw new LspError('lsp_rename needs a session with a workspace', 'LSP_WORKSPACE_REQUIRED')
      const { name, plans } = await plan(args, exec, workspaceRoot)
      if (args.apply === true) await write(plans, exec)
      const changes = plans.flatMap(file => file.changes)
      return { applied: args.apply === true && plans.length > 0, name, changes: changes.slice(0, MAX_SHOWN), total: changes.length, files: plans.length }
    },
    presentCall: args => ({
      card: 'generic', kind: args.apply === true ? 'edit' : 'search',
      title: `lsp_rename ${args.file_path}:${args.line} → ${args.new_name}${args.apply === true ? '' : ' (preview)'}`,
      locations: [{ path: args.file_path }],
    }),
    presentResult(args, result: ToolResult): DiffResultView | undefined {
      const meta = result.meta as { diffs?: DiffResultView['diffs'] } | undefined
      if (result.isError || !Array.isArray(meta?.diffs) || meta.diffs.length === 0) return undefined
      return { card: 'diff', title: `lsp_rename ${args.apply === true ? 'applied' : 'preview'}: ${args.new_name}`, diffs: meta.diffs }
    },
  }))
}
