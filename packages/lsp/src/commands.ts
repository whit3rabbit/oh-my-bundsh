/** /lsp: inspect active/unavailable language servers, check a file's routing, and reload config. */
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import { hasRootMarkers, type ServerRecord } from './config.ts'
import { finalExtension } from './engine/lsp/index.ts'

const USAGE = 'Usage: /lsp [status | check <file> | reload]'

export interface LspCommandRuntime {
  dshHome: string
  records(): readonly ServerRecord[]
  reload(): Promise<readonly ServerRecord[]>
}

const isDefaultDisabled = (record: ServerRecord): boolean =>
  record.status === 'disabled' && record.reason === 'disabled by default (enable in lsp.json)'

/**
 * Explain why no active server handles `filePath` by checking every configured record that requested its extension.
 * Returns `undefined` when no configured server mentions the extension.
 */
export function describeUnavailable(
  records: readonly ServerRecord[],
  filePath: string,
  configFile = join(process.env.DSH_HOME ?? '~/.bundsh', 'lsp.json'),
): string | undefined {
  const ext = finalExtension(filePath)
  if (ext === '') return undefined
  const reasons: string[] = []
  let optIn: string | undefined
  for (const record of records) {
    if (record.status === 'active') continue
    if (!Object.hasOwn(record.requestedExtensions, ext)) continue
    const detail = record.reason ?? record.status
    reasons.push(`${record.id}: ${detail}`)
    if (isDefaultDisabled(record)) optIn ??= record.id
  }
  if (reasons.length === 0) return undefined
  // The agent reads this too, and trusting a server with the project is the user's decision.
  const hint = optIn === undefined
    ? ''
    : `. It may run code from the project. If the user trusts it, they can install the server, put {"servers":{"${optIn}":{"disabled":false}}} in ${configFile} and run /lsp reload`
  return reasons.join('; ') + hint
}

async function workspaceOf(ctx: Context, invocation: CommandInvocation): Promise<string | undefined> {
  try {
    return await ctx.workingDirectory.ensure(invocation.agent, invocation.signal)
  } catch {
    return undefined
  }
}

function markerNote(record: ServerRecord, workspace: string | undefined): string {
  const markers = record.server?.rootMarkers
  if (!workspace || !markers || markers.length === 0) return ''
  return hasRootMarkers(workspace, markers) ? ' [root marker found]' : ' [no root marker in cwd]'
}

function formatStatus(records: readonly ServerRecord[], dshHome: string, workspace: string | undefined): string {
  const active = records.filter(record => record.status === 'active')
  const unavailable = records.filter(record => record.status !== 'active' && !isDefaultDisabled(record))
  const optIn = records.filter(isDefaultDisabled).map(record => record.id).sort()
  const lines: string[] = []
  if (active.length === 0) {
    lines.push('Active language servers: none')
  } else {
    lines.push(`Active language servers (${active.length}):`)
    for (const record of active) {
      const exts = Object.keys(record.activeExtensions).sort().join(', ')
      const target = record.resolvedCommand ?? record.server?.command ?? ''
      lines.push(`  ${record.id} (${record.source}): ${target} [${exts}]${markerNote(record, workspace)}`)
    }
  }
  if (unavailable.length > 0) {
    lines.push(`Unavailable / disabled (${unavailable.length}):`)
    for (const record of unavailable) {
      const detail = record.reason ?? record.status
      lines.push(`  ${record.id}: ${detail}`)
    }
  }
  if (optIn.length > 0) {
    lines.push(`Opt-in presets (${optIn.length}, enable with disabled: false in lsp.json): ${optIn.join(', ')}`)
  }
  lines.push(`Config directory: ${dshHome} (lsp.json, lsp.yaml, lsp.yml)`)
  return lines.join('\n')
}

function formatCheck(records: readonly ServerRecord[], filePath: string, workspace: string | undefined): string {
  const ext = finalExtension(filePath)
  if (ext === '') return `${filePath}: no file extension.`
  const active = records.find(record => record.status === 'active' && Object.hasOwn(record.activeExtensions, ext))
  if (active) {
    const lang = active.activeExtensions[ext]
    return `${filePath} (${ext} → ${lang}): handled by ${active.id} (${active.resolvedCommand ?? active.server?.command})${markerNote(active, workspace)}`
  }
  const detail = describeUnavailable(records, filePath)
  return detail === undefined
    ? `${filePath} (${ext}): no language server configured for ${ext}.`
    : `${filePath} (${ext}): unavailable (${detail}).`
}

export function registerLspCommand(ctx: Context, runtime: LspCommandRuntime): void {
  ctx.commands.register({
    name: 'lsp',
    description: 'Inspect language server status, check which server handles a file, or reload LSP config',
    input: { hint: 'status | check <file> | reload' },
    async handler(invocation): Promise<CommandResult> {
      const words = invocation.rawInput.trim().split(/\s+/u).filter(word => word !== '')
      const [verb = 'status', ...rest] = words
      try {
        if (verb === 'status') {
          const workspace = await workspaceOf(ctx, invocation)
          return { kind: 'success', text: formatStatus(runtime.records(), runtime.dshHome, workspace) }
        }
        if (verb === 'check') {
          if (rest.length === 0) return { kind: 'error', text: USAGE }
          const workspace = await workspaceOf(ctx, invocation)
          return { kind: 'success', text: formatCheck(runtime.records(), rest.join(' '), workspace) }
        }
        if (verb === 'reload') {
          const records = await runtime.reload()
          const active = records.filter(record => record.status === 'active')
          const summary = active.length === 0 ? 'none' : active.map(record => record.id).join(', ')
          return { kind: 'success', text: `Reloaded LSP config. Active servers (${active.length}): ${summary}` }
        }
        return { kind: 'error', text: USAGE }
      } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })
}
