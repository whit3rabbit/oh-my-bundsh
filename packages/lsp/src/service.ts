import type { Context } from '@deepseek-ai/cordis'
import { Changes } from './changes.ts'
import { Lsp, LspError, type LspProvider } from './engine/lsp/index.ts'
import { canonicalizeWorkspace } from './engine/lsp-stdio/host.ts'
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
  private extensionSet: ReadonlySet<string>
  private extensionKey: string
  private unavailableReason?: (filePath: string) => string | undefined

  constructor(ctx: Context, config: FreshLspOptions) {
    super(ctx)
    const sorted = [...new Set(config.extensions)].sort()
    this.slow = new Set(config.slow)
    this.extensionSet = new Set(sorted.map(ext => ext.toLowerCase()))
    this.extensionKey = sorted.join('\0')
    this.changes = new Changes(sorted)
    this.unavailableReason = config.unavailableReason
  }

  /** Update slow-server set, watched extensions, and unavailable-file explanations on reload. */
  configure(config: FreshLspOptions): void {
    const sorted = [...new Set(config.extensions)].sort()
    const key = sorted.join('\0')
    this.slow = new Set(config.slow)
    this.extensionSet = new Set(sorted.map(ext => ext.toLowerCase()))
    if (key !== this.extensionKey) {
      this.extensionKey = key
      this.changes = new Changes(sorted)
    }
    this.unavailableReason = config.unavailableReason
  }

  private hasExtension(filePath: string): boolean {
    const ext = /\.[^.\\/]*$/u.exec(filePath)?.[0].toLowerCase()
    return ext !== undefined && this.extensionSet.has(ext)
  }

  override registerProvider(provider: LspProvider): () => void {
    return super.registerProvider(this.slow.has(provider.id) ? patient(provider, undefined, {
      path: async (workspaceRoot, signal) => (await canonicalizeWorkspace(this.ctx.fs, workspaceRoot, signal)).canonicalPath,
      starts: path => this.starts.get(`${provider.id}\0${path}`) ?? 0,
    }) : provider)
  }

  /** Processes started so far, by server and directory. */
  private readonly starts = new Map<string, number>()

  /** @returns a view of `subprocess` for the server `id` alone, which counts what it starts. `patient` compares the counts, also to see that another process answered. */
  countStarts(id: string, subprocess: Context['subprocess']): Context['subprocess'] {
    const spawn: Context['subprocess']['spawn'] = (spec) => {
      const key = `${id}\0${spec.cwd}`
      this.starts.set(key, (this.starts.get(key) ?? 0) + 1)
      return subprocess.spawn(spec)
    }
    return new Proxy(subprocess, {
      get(target, key) {
        // Cordis keeps a reference to the original service behind a symbol, and would use that instead of this view.
        if (typeof key === 'symbol') return undefined
        if (key === 'spawn') return spawn
        const value: unknown = Reflect.get(target, key, target)
        return typeof value === 'function' ? value.bind(target) as unknown : value
      },
    })
  }

  override async query(...[request, signal]: Parameters<Lsp['query']>): ReturnType<Lsp['query']> {
    if (this.hasExtension(request.filePath)) await this.refresh(request.workspaceRoot, signal)
    return await this.withUnavailableReason(request.filePath, () => super.query(request, signal))
  }

  override async diagnose(...[request, signal]: Parameters<Lsp['diagnose']>): ReturnType<Lsp['diagnose']> {
    if (this.hasExtension(request.filePath)) await this.requireFresh(request.workspaceRoot, signal)
    return await this.withUnavailableReason(request.filePath, () => super.diagnose(request, signal))
  }

  /** Diagnose using an already-refreshed workspace baseline (avoids rescanning per file in batch checks). */
  async diagnoseFresh(...[request, signal]: Parameters<Lsp['diagnose']>): ReturnType<Lsp['diagnose']> {
    return await this.withUnavailableReason(request.filePath, () => super.diagnose(request, signal))
  }

  /** Scan and deliver file-change notifications once before a batch of diagnoseFresh calls. */
  async syncWorkspace(workspaceRoot: string, filePaths: readonly string[], signal?: AbortSignal): Promise<void> {
    if (!filePaths.some(path => this.hasExtension(path))) return
    await this.requireFresh(workspaceRoot, signal)
  }

  override async rename(...[request, signal]: Parameters<Lsp['rename']>): ReturnType<Lsp['rename']> {
    if (this.hasExtension(request.filePath)) await this.requireFresh(request.workspaceRoot, signal)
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

  private refreshLocks = new Map<string, Promise<boolean>>()

  /** @returns whether the servers now know the files as they are. */
  private refresh(workspaceRoot: string, signal?: AbortSignal): Promise<boolean> {
    const previous = this.refreshLocks.get(workspaceRoot) ?? Promise.resolve(true)
    const run = previous.then(async () => {
      const prepared = await this.changes.prepare(workspaceRoot)
      if (prepared.changes === undefined) return false
      await this.filesChanged(workspaceRoot, prepared.changes, signal)
      prepared.commit()
      return true
    })
    const tail = run.then(() => true, () => true)
    this.refreshLocks.set(workspaceRoot, tail)
    return run.finally(() => {
      if (this.refreshLocks.get(workspaceRoot) === tail) this.refreshLocks.delete(workspaceRoot)
    })
  }

  /** An old location is easy to notice. An old "no errors", or edits to old code, are not. */
  private async requireFresh(workspaceRoot: string, signal?: AbortSignal): Promise<void> {
    if (!await this.refresh(workspaceRoot, signal)) {
      throw new LspError(`${workspaceRoot} has too many files to see which ones changed. Work in the directory of one project.`, 'LSP_TOO_LARGE')
    }
  }
}
