import type { Context } from '@deepseek-ai/cordis'
import { Changes } from './changes.ts'
import { Lsp, LspError, type LspProvider } from './engine/lsp/index.ts'
import { patient } from './patient.ts'

export interface FreshLspOptions {
  slow: string[]
  extensions: string[]
  unavailableReason?: (filePath: string) => string | undefined
}

/** The engine's `ctx.lsp`, which first tells the servers what changed on disk, and is patient with the slow ones. */
export class FreshLsp extends Lsp {
  private slow: ReadonlySet<string>
  private changes: Changes
  private extensionKey: string
  private unavailableReason?: (filePath: string) => string | undefined

  constructor(ctx: Context, config: FreshLspOptions) {
    super(ctx)
    const sorted = [...new Set(config.extensions)].sort()
    this.slow = new Set(config.slow)
    this.extensionKey = sorted.join('\0')
    this.changes = new Changes(sorted)
    this.unavailableReason = config.unavailableReason
  }

  /** Update slow-server set, watched extensions, and unavailable-file explanations on reload. */
  configure(config: FreshLspOptions): void {
    const sorted = [...new Set(config.extensions)].sort()
    const key = sorted.join('\0')
    this.slow = new Set(config.slow)
    if (key !== this.extensionKey) {
      this.extensionKey = key
      this.changes = new Changes(sorted)
    }
    this.unavailableReason = config.unavailableReason
  }

  override registerProvider(provider: LspProvider): () => void {
    return super.registerProvider(this.slow.has(provider.id) ? patient(provider) : provider)
  }

  override async query(...[request, signal]: Parameters<Lsp['query']>): ReturnType<Lsp['query']> {
    await this.refresh(request.workspaceRoot, signal)
    return await this.withUnavailableReason(request.filePath, () => super.query(request, signal))
  }

  override async diagnose(...[request, signal]: Parameters<Lsp['diagnose']>): ReturnType<Lsp['diagnose']> {
    await this.requireFresh(request.workspaceRoot, signal)
    return await this.withUnavailableReason(request.filePath, () => super.diagnose(request, signal))
  }

  override async rename(...[request, signal]: Parameters<Lsp['rename']>): ReturnType<Lsp['rename']> {
    await this.requireFresh(request.workspaceRoot, signal)
    return await this.withUnavailableReason(request.filePath, () => super.rename(request, signal))
  }

  private async withUnavailableReason<T>(filePath: string, run: () => Promise<T>): Promise<T> {
    try {
      return await run()
    } catch (error) {
      if (error instanceof LspError && error.code === 'LSP_UNAVAILABLE') {
        const detail = this.unavailableReason?.(filePath)
        if (detail) throw new LspError(`${error.message} (${detail})`, 'LSP_UNAVAILABLE', { cause: error })
      }
      throw error
    }
  }

  /** @returns whether the servers now know the files as they are. */
  private async refresh(workspaceRoot: string, signal?: AbortSignal): Promise<boolean> {
    const changes = await this.changes.since(workspaceRoot)
    if (changes === undefined) return false
    await this.filesChanged(workspaceRoot, changes, signal)
    return true
  }

  /** An old location is easy to notice. An old "no errors", or edits to old code, are not. */
  private async requireFresh(workspaceRoot: string, signal?: AbortSignal): Promise<void> {
    if (!await this.refresh(workspaceRoot, signal)) {
      throw new LspError(`${workspaceRoot} has too many files to see which ones changed. Work in the directory of one project.`, 'LSP_TOO_LARGE')
    }
  }
}
