import { setTimeout as sleep } from 'node:timers/promises'
import type { Context } from '@deepseek-ai/cordis'
import { Lsp, LspError, type LspProvider, type LspQueryResult } from './engine/lsp/index.ts'

/** Less than the 60 seconds the engine gives the tool. */
const LOADING_MS = 20_000
const RETRY_MS = 300

/**
 * rust-analyzer says "nothing found" until it has loaded the project. The model would take that as "nobody uses this
 * function", so ask again until one answer has something in it. After that, empty answers are true.
 */
export function patient(provider: LspProvider, loadingMs = LOADING_MS): LspProvider {
  const loaded = new Set<string>()
  return {
    id: provider.id,
    extensionToLanguage: provider.extensionToLanguage,
    async query(request, signal) {
      const giveUp = Date.now() + loadingMs
      for (;;) {
        let result: LspQueryResult | undefined
        try {
          result = await provider.query(request, signal)
        } catch (error) {
          // It also cancels requests with an error when loading finishes in the middle of one.
          if (loaded.has(request.workspaceRoot) || !(error instanceof LspError && error.code === 'LSP_SERVER_ERROR')) throw error
        }
        if (result?.kind === 'locations' && result.locations.length > 0) loaded.add(request.workspaceRoot)
        if (result !== undefined && (loaded.has(request.workspaceRoot) || (result.kind === 'hover' && result.hover !== null))) return result
        if (Date.now() >= giveUp) {
          throw new LspError('The language server found nothing, but it may still be loading this project, so do not rely on that. Check the position, try again later, or use grep.', 'LSP_LOADING')
        }
        await sleep(RETRY_MS, undefined, { signal })
      }
    },
  }
}

/** The engine's `ctx.lsp`, with patience for the servers that need it. */
export class PatientLsp extends Lsp {
  private readonly slow: ReadonlySet<string>

  constructor(ctx: Context, config: { slow: string[] }) {
    super(ctx)
    this.slow = new Set(config.slow)
  }

  override registerProvider(provider: LspProvider): () => void {
    return super.registerProvider(this.slow.has(provider.id) ? patient(provider) : provider)
  }
}
