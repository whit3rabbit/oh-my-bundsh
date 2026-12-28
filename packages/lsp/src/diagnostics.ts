/** lsp_diagnostics: the errors and warnings a language server finds in files. */
import type { Context } from '@deepseek-ai/cordis'
import { HarnessError } from '@deepseek-ai/dsh-error'
import { defineTool } from '@deepseek-ai/dsh-tools'
import { LspError, type LspDiagnostic } from './engine/lsp/index.ts'

const MAX_FILES = 20
const MAX_PROBLEMS = 100
const MAX_MESSAGE = 1000
/** For each file. The first one waits for the server to load the project. */
const FILE_MS = 30_000

interface Problem { line: number; character: number; severity: string; message: string; code?: string }
interface Checked { path: string; errors: number; warnings: number; problems: Problem[]; failure?: string }

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`

export function formatChecked(files: readonly Checked[]): string {
  return files.map(({ path, errors, warnings, problems, failure }) => {
    if (failure !== undefined) return `${path}: NOT CHECKED. ${failure}`
    if (errors + warnings === 0) return `${path}: no errors or warnings.`
    const left = errors + warnings - problems.length
    return [
      `${path}: ${plural(errors, 'error')}, ${plural(warnings, 'warning')}`,
      ...problems.map(({ line, character, severity, message, code }) =>
        `  ${line}:${character} ${severity}${code === undefined ? '' : ` ${code}`}: ${message.replaceAll('\n', '\n    ')}`),
      ...left > 0 ? [`  ${left} more not shown.`] : [],
    ].join('\n')
  }).join('\n')
}

/** Errors first, so that a long list of warnings cannot hide them. */
function summarize(path: string, found: readonly LspDiagnostic[], room: number): Checked {
  const errors = found.filter(({ severity }) => severity === 'error')
  const warnings = found.filter(({ severity }) => severity === 'warning')
  return {
    path, errors: errors.length, warnings: warnings.length,
    problems: [...errors, ...warnings].slice(0, room).map(({ range, severity, message, code }) => ({
      line: range.start.line + 1, character: range.start.character + 1, severity,
      message: message.length > MAX_MESSAGE ? `${message.slice(0, MAX_MESSAGE)}…` : message,
      ...code === undefined ? {} : { code },
    })),
  }
}

export function registerDiagnostics(ctx: Context, extensions: string): void {
  ctx.tools.register(defineTool({
    name: 'lsp_diagnostics',
    guidance: {
      order: 'TOOL_LSP',
      text: 'After you change code, use lsp_diagnostics on the changed files, and on files that use what you changed. It is faster than a build and does not replace the tests.',
      retirement: 'The lsp_diagnostics tool is no longer available. Its guidance no longer applies.',
    },
    description: `Report the errors and warnings that a language server finds in files, such as type errors. It reads the files as they are on disk now and runs nothing. It checks only the files you name. Works for ${extensions}.`,
    parameters: {
      file_paths: {
        type: 'array', required: true, items: { type: 'string' },
        description: `The files to check, up to ${MAX_FILES}, relative to the workspace or absolute.`,
      },
    },
    timeoutMs: 120_000,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          files: {
            type: 'array',
            required: true,
            items: {
              type: 'object',
              additionalProperties: false,
              properties: {
                path: { type: 'string', required: true },
                errors: { type: 'integer', required: true },
                warnings: { type: 'integer', required: true },
                problems: {
                  type: 'array',
                  required: true,
                  items: {
                    type: 'object',
                    additionalProperties: false,
                    properties: {
                      line: { type: 'integer', required: true },
                      character: { type: 'integer', required: true },
                      severity: { type: 'string', required: true },
                      message: { type: 'string', required: true },
                      code: { type: 'string' },
                    },
                  },
                },
                failure: { type: 'string', description: 'Why the file could not be checked.' },
              },
            },
          },
        },
      },
      render: (_args, { files }) => [{ type: 'text', text: formatChecked(files) }],
    },
    async execute({ file_paths }, exec): Promise<{ files: Checked[] }> {
      const paths = [...new Set(file_paths)]
      if (paths.length === 0 || paths.length > MAX_FILES) throw new LspError(`file_paths must name 1 to ${MAX_FILES} files`, 'LSP_INVALID_ARGS')
      const workspaceRoot = exec.agent === undefined ? undefined : await ctx.workingDirectory.ensure(exec.agent, exec.signal)
      if (workspaceRoot === undefined) throw new LspError('lsp_diagnostics needs a session with a workspace', 'LSP_WORKSPACE_REQUIRED')
      const files: Checked[] = []
      const lsp = ctx.lsp as typeof ctx.lsp & {
        syncWorkspace?(workspaceRoot: string, filePaths: readonly string[], signal?: AbortSignal): Promise<void>
        diagnoseFresh?(request: { filePath: string; workspaceRoot: string }, signal?: AbortSignal): Promise<readonly LspDiagnostic[]>
      }
      let synced = false
      if (typeof lsp.syncWorkspace === 'function' && typeof lsp.diagnoseFresh === 'function') {
        await lsp.syncWorkspace(workspaceRoot, paths, exec.signal)
        synced = true
      }
      let room = MAX_PROBLEMS
      for (const filePath of paths) {
        const late = AbortSignal.timeout(FILE_MS)
        const sig = exec.signal ? AbortSignal.any([exec.signal, late]) : late
        try {
          const found = synced ? await lsp.diagnoseFresh!({ filePath, workspaceRoot }, sig) : await ctx.lsp.diagnose({ filePath, workspaceRoot }, sig)
          const checked = summarize(filePath, found, room)
          room -= checked.problems.length
          files.push(checked)
        } catch (error) {
          if (exec.signal?.aborted || !(late.aborted || error instanceof HarnessError)) throw error
          // One bad path must not cost the answers about the others, but must not look like a clean file either.
          files.push({ path: filePath, errors: 0, warnings: 0, problems: [], failure: late.aborted
            ? `The language server sent no report within ${FILE_MS / 1000} seconds. It may still be loading the project.` : (error as Error).message })
        }
      }
      return { files }
    },
    presentCall: ({ file_paths }) => ({ card: 'generic', kind: 'search', title: `lsp_diagnostics ${file_paths.join(', ')}`, locations: file_paths.map(path => ({ path })) }),
  }))
}
