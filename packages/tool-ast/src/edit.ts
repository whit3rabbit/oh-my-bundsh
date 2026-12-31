/**
 * ast_edit: rewrite code by syntax, preview first. See core.ts for origin and copyright.
 * ast-grep only proposes the changes. Files are written through `ctx.fs`, so the sandbox and version checks apply.
 */
import type { Context } from '@deepseek-ai/cordis'
import { FsError, type FsTarget, type FsVersion } from '@deepseek-ai/dsh-fs'
import { sandboxDenialMarker } from '@deepseek-ai/dsh-sandbox'
import type {} from '@deepseek-ai/dsh-sandbox-policy'
import { defineTool, type DiffResultView, type ToolExecution, type ToolResult } from '@deepseek-ai/dsh-tools'
import { AstError, PATTERN_PARAMETERS, checkArgs, clip, displayPath, groupBy, keepFirst, runAstGrep, splitRoots, type AstMatch, type PatternArgs } from './core.ts'
import type { Limits } from './index.ts'

interface EditArgs extends PatternArgs { rewrite: string; apply?: boolean }
interface Change { path: string; line: number; before: string; after: string }
interface Edited { applied: boolean; changes: Change[]; total: number; files: number; nested: number; warnings?: string }
interface Plan { target: FsTarget; path: string; version: FsVersion; content: Buffer; changes: Change[] }

const FILE_MAX_BYTES = 10 * 1024 * 1024

/**
 * Splice rewrites into a file's bytes. Working on bytes keeps a BOM, CRLF line endings and everything between matches
 * exactly as they were. A match inside another match is left out, because its position is gone once the outer one is
 * replaced.
 */
export function applyRewrites(content: Buffer, matches: readonly AstMatch[], path: string): { content: Buffer; applied: AstMatch[]; nested: number } {
  const parts: Buffer[] = []
  const applied: AstMatch[] = []
  let position = 0
  let nested = 0
  for (const match of [...matches].sort((a, b) => {
    const ra = a.rewrite
    const rb = b.rewrite
    if (!ra || !rb) return a.start - b.start || b.end - a.end
    return ra.start - rb.start || rb.end - ra.end
  })) {
    const { rewrite } = match
    if (!rewrite) throw new AstError('ast-grep proposed no replacement', 'AST_FAILED')
    if (rewrite.start < 0 || rewrite.end < rewrite.start || rewrite.end > content.length) {
      throw new AstError(`${path} changed while it was being searched. Try again.`, 'AST_FILE_CHANGED')
    }
    if (!content.subarray(match.start, match.end).equals(Buffer.from(match.text))) {
      throw new AstError(`${path} changed while it was being searched. Try again.`, 'AST_FILE_CHANGED')
    }
    if (rewrite.start < position) {
      nested += 1
      continue
    }
    parts.push(content.subarray(position, rewrite.start), Buffer.from(rewrite.text))
    position = rewrite.end
    applied.push(match)
  }
  parts.push(content.subarray(position))
  return { content: Buffer.concat(parts), applied, nested }
}

export function formatEdited({ applied, changes, total, files, nested, warnings }: Edited): string {
  const count = `${total} replacement${total === 1 ? '' : 's'} in ${files} file${files === 1 ? '' : 's'}`
  const parts = [total === 0 ? 'No matches. Nothing was changed.' : applied
    ? `Applied ${count}.`
    : `Preview of ${count}. Nothing was written. Repeat the call with apply: true to write it.`]
  for (const [path, group] of groupBy(changes, change => change.path)) {
    const lines = (sign: string, text: string): string[] => text === '' ? [] : text.split('\n').map(line => `${sign} ${line}`)
    parts.push([path, ...group.flatMap(({ line, before, after }) => [`line ${line}:`, ...lines('-', before), ...lines('+', after)])].join('\n'))
  }
  if (changes.length < total) parts.push(`Only the first ${changes.length} replacements are shown.`)
  if (nested > 0) parts.push(`${nested} match${nested === 1 ? ' is' : 'es are'} inside another match and left out. Check ${nested === 1 ? 'it' : 'them'} after applying this edit.`)
  if (warnings !== undefined) parts.push(`ast-grep reported:\n${warnings}`)
  return parts.join('\n\n')
}

export function registerEdit(ctx: Context, limits: Limits): void {
  /** Compute every new file and check every permission to edit, so that most failures come before the first write. */
  async function plan(_apply: boolean, exec: ToolExecution, matches: AstMatch[], workdir: string): Promise<{ plans: Plan[]; nested: number }> {
    const files = new Map<string, { target: FsTarget; matches: AstMatch[]; seen: Set<string> }>()
    for (const [file, group] of groupBy(matches, match => match.file)) {
      const target = await ctx.fs.resolve(file, { cwd: workdir, signal: exec.signal })
      let known = files.get(target.targetKey)
      if (!known) {
        known = { target, matches: [], seen: new Set() }
        files.set(target.targetKey, known)
      }
      for (const match of group) {
        const key = `${match.start}:${match.end}:${match.rewrite?.start ?? -1}:${match.rewrite?.end ?? -1}`
        if (known.seen.has(key)) continue
        known.seen.add(key)
        known.matches.push(match)
      }
    }
    if (files.size > limits.maxFiles) {
      throw new AstError(`This would change ${files.size} files and the limit is ${limits.maxFiles}. Narrow path or include.`, 'AST_TOO_LARGE')
    }
    const plans: Plan[] = []
    let nested = 0
    for (const { target, matches: found } of files.values()) {
      const path = displayPath(ctx.fs.processPath(target), workdir)
      const info = await ctx.fs.stat(target, exec.signal)
      if (!info) throw new AstError(`${path} was removed while it was being searched. Try again.`, 'AST_FILE_CHANGED')
      const before = Buffer.from(await ctx.fs.readBytes(target, exec.signal, FILE_MAX_BYTES))
      const result = applyRewrites(before, found, path)
      nested += result.nested
      if (result.content.equals(before)) continue
      plans.push({
        target, path, version: info.version, content: result.content,
        changes: result.applied.map(({ line, text, rewrite }) => ({
          path, line,
          before: clip(rewrite ? before.subarray(rewrite.start, rewrite.end).toString() : text, limits.maxTextBytes),
          after: clip(rewrite?.text ?? '', limits.maxTextBytes),
        })),
      })
    }
    return { plans, nested }
  }

  async function write(plans: readonly Plan[], exec: ToolExecution): Promise<void> {
    const policy = ctx.get('sandboxPolicy')?.resolve({
      ...exec.agent ? { session: exec.agent.session } : {}, ...exec.parent ? { parent: exec.parent.token } : {},
    })
    if (ctx.fs.sandboxMode !== undefined && !policy) throw new AstError('The filesystem is sandboxed but no sandbox policy is loaded', 'AST_FAILED')
    if (policy?.mode === 'read-only') throw new FsError(`${sandboxDenialMarker(policy.mode)}\nNothing was written.`, 'FS_SANDBOX_DENIED')
    const written: string[] = []
    for (const { target, path, version: initialVersion, content } of plans) {
      try {
        ctx.emit('fs/observed', target, { kind: 'present', version: initialVersion }, exec)
        const intent = await ctx.waterfall('fs/edit-intent', target, exec, () => undefined)
        const version = intent?.version ?? initialVersion
        const outcome = await ctx.fs.writeBytes(target, content, { createMode: 0o644, expected: { kind: 'replaceIfVersion', version } }, exec.signal, policy)
        ctx.emit('fs/observed', target, { kind: 'present', version: outcome.version }, exec)
        written.push(path)
      } catch (error) {
        const reason = error instanceof FsError && error.code === 'FS_SANDBOX_DENIED' && policy
          ? sandboxDenialMarker(policy.mode)
          : error instanceof Error ? error.message : String(error)
        const state = written.length === 0 ? 'Nothing was written.' : `Already written: ${written.join(', ')}.`
        const message = `${path}: ${reason}\n${state}`
        throw error instanceof FsError ? new FsError(message, error.code, { cause: error }) : new AstError(message, 'AST_FAILED', { cause: error })
      }
    }
  }

  ctx.tools.register(defineTool({
    name: 'ast_edit',
    guidance: {
      order: 'TOOL_EDIT',
      text: 'Use ast_edit to make the same change to code in many places, such as renaming a call or reordering its arguments. Call it once to preview, check the result, then repeat the call with apply: true.',
      retirement: 'The ast_edit tool is no longer available. Its guidance no longer applies.',
    },
    description: 'Rewrite every piece of code that matches a syntax pattern. The pattern is code in the target language: `$NAME` matches one node, '
      + '`$$$NAME` matches any number of nodes. Use the same names in `rewrite`. Example: pat `foo($A, $B)`, rewrite `foo($B, $A)`. '
      + 'Without `apply: true` it only shows the changes.',
    parameters: {
      pat: { type: 'string', required: true, description: 'Pattern to match. It must parse as code on its own.' },
      rewrite: { type: 'string', required: true, description: 'Replacement code. An empty string deletes the match.' },
      path: { type: 'string', required: true, description: 'File or directory to change, or several separated by ";". Relative to the session workspace.' },
      ...PATTERN_PARAMETERS,
      apply: { type: 'boolean', description: 'true writes the files. Default false, which previews.' },
    },
    timeoutMs: limits.timeoutMs,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          applied: { type: 'boolean', required: true },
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
          total: { type: 'integer', required: true },
          files: { type: 'integer', required: true },
          nested: { type: 'integer', required: true, description: 'Matches inside another match, which were left out.' },
          warnings: { type: 'string', description: 'What ast-grep reported, such as a path it could not read.' },
        },
      },
      render: (_args, value) => [{ type: 'text', text: formatEdited(value) }],
      presentationMeta: (_args, { applied, changes }) => ({
        applied, diffs: changes.map(({ path, before, after }) => ({ path, oldText: before, newText: after })),
      }),
    },
    async execute(args: EditArgs, exec): Promise<Edited> {
      checkArgs(args, ['pat', 'rewrite', 'path', 'include', 'lang', 'strictness', 'apply'])
      if (splitRoots(args.path).length === 0) throw new AstError('path names no file or directory', 'AST_REJECTED')
      const { matches, warnings, workdir } = await runAstGrep(ctx, exec, args, args.rewrite)
      const { plans, nested } = await plan(args.apply === true, exec, matches, workdir)
      if (args.apply === true) await write(plans, exec)
      const changes = plans.flatMap(file => file.changes)
      return {
        applied: args.apply === true && plans.length > 0,
        changes: keepFirst(changes, limits.maxMatches, limits.maxResultBytes),
        total: changes.length, files: plans.length, nested,
        ...warnings === undefined ? {} : { warnings },
      }
    },
    presentCall: args => ({
      card: 'generic', kind: args.apply === true ? 'edit' : 'search',
      title: `ast_edit ${args.pat} → ${args.rewrite}${args.apply === true ? '' : ' (preview)'}`,
      locations: splitRoots(args.path).map(path => ({ path })),
    }),
    presentResult(args, result: ToolResult): DiffResultView | undefined {
      const meta = result.meta as { diffs?: DiffResultView['diffs'] } | undefined
      if (result.isError || !Array.isArray(meta?.diffs) || meta.diffs.length === 0) return undefined
      return { card: 'diff', title: `ast_edit ${args.apply === true ? 'applied' : 'preview'}: ${args.pat} → ${args.rewrite}`, diffs: meta.diffs }
    },
  }))
}
