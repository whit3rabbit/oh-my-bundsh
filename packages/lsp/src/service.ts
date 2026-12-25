import type { Context } from '@deepseek-ai/cordis'
import { Changes } from './changes.ts'
import { Lsp, LspError, type LspProvider } from './engine/lsp/index.ts'
import { patient } from './patient.ts'

/** The engine's `ctx.lsp`, which first tells the servers what changed on disk, and is patient with the slow ones. */
export class FreshLsp extends Lsp {
  private readonly slow: ReadonlySet<string>
  private readonly changes: Changes

  constructor(ctx: Context, config: { slow: string[]; extensions: string[] }) {
    super(ctx)
    this.slow = new Set(config.slow)
    this.changes = new Changes(config.extensions)
  }

  override registerProvider(provider: LspProvider): () => void {
    return super.registerProvider(this.slow.has(provider.id) ? patient(provider) : provider)
  }

  override async query(...[request, signal]: Parameters<Lsp['query']>): ReturnType<Lsp['query']> {
    await this.refresh(request.workspaceRoot, signal)
    return super.query(request, signal)
  }

  override async diagnose(...[request, signal]: Parameters<Lsp['diagnose']>): ReturnType<Lsp['diagnose']> {
    await this.requireFresh(request.workspaceRoot, signal)
    return super.diagnose(request, signal)
  }

  override async rename(...[request, signal]: Parameters<Lsp['rename']>): ReturnType<Lsp['rename']> {
    await this.requireFresh(request.workspaceRoot, signal)
    return super.rename(request, signal)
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
