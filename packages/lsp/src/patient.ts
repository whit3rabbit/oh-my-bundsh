import { setTimeout as sleep } from 'node:timers/promises'
import { LspError, type LspProvider, type LspQueryResult } from './engine/lsp/index.ts'

/** Less than the 60 seconds the engine gives the tool. */
const LOADING_MS = 20_000
const RETRY_MS = 300

/** What `patient` has to know about the processes behind a provider, which replaces a dead one without a word. */
export interface ServerProcesses {
  /** The directory that a server for this workspace is started in. Two paths can lead to the same one. */
  path(workspaceRoot: string, signal?: AbortSignal): Promise<string>
  /** How many were started there so far. */
  starts(path: string): number
}

/**
 * rust-analyzer says "nothing found" until it has loaded the project. The model would take that as "nobody uses this
 * function", so ask again until one answer has something in it. After that, empty answers are true,
 * until another process takes over and loads the project again.
 */
export function patient(provider: LspProvider, loadingMs: number = LOADING_MS, processes: ServerProcesses = { path: root => Promise.resolve(root), starts: () => 0 }): LspProvider {
  /** Which start of the server had loaded the project, by directory. */
  const loaded = new Map<string, number>()
  const isLoaded = (path: string): boolean => loaded.get(path) === processes.starts(path)
  const stillLoading = (what: string): LspError => new LspError(`${what}, but it may still be loading this project, so do not rely on that. Check the position, try again later, or use grep.`, 'LSP_LOADING')
  const waiting: LspProvider = {
    id: provider.id,
    extensionToLanguage: provider.extensionToLanguage,
    async query(request, signal) {
      const giveUp = Date.now() + loadingMs
      const path = await processes.path(request.workspaceRoot, signal)
      for (;;) {
        let result: LspQueryResult | undefined
        try {
          result = await provider.query(request, signal)
        } catch (error) {
          // It also cancels requests with an error when loading finishes in the middle of one.
          if (isLoaded(path) || !(error instanceof LspError && error.code === 'LSP_SERVER_ERROR')) throw error
        }
        if (result?.kind === 'locations' && result.locations.length > 0) loaded.set(path, processes.starts(path))
        if (result !== undefined && (isLoaded(path) || (result.kind === 'hover' && result.hover !== null))) return result
        if (Date.now() >= giveUp) {
          throw stillLoading('The language server found nothing')
        }
        await sleep(RETRY_MS, undefined, { signal })
      }
    },
    async rename(request, signal) {
      if (!provider.rename) throw new LspError(`${provider.id} cannot rename`, 'LSP_UNSUPPORTED_OPERATION')
      // Edits from a project that is half loaded would miss some uses. Its references are the sign that it is loaded.
      const giveUp = Date.now() + loadingMs
      const path = await processes.path(request.workspaceRoot, signal)
      for (;;) {
        if (!isLoaded(path)) await waiting.query({ ...request, operation: 'findReferences' }, signal)
        const start = processes.starts(path)
        try {
          const edits = await provider.rename(request, signal)
          if (processes.starts(path) === start) return edits
        } catch (error) {
          if (processes.starts(path) === start || !(error instanceof LspError && error.code === 'LSP_SERVER_ERROR')) throw error
        }
        // Another process answered, which was still loading. Nothing is written yet, so ask again.
        if (Date.now() >= giveUp) throw stillLoading('The language server restarted during the rename')
      }
    },
    diagnose() {
      // No problems and not loaded yet look the same, and nothing in a clean file would ever tell them apart.
      throw new LspError('This language server does not say when it has loaded the project, so its "no errors" cannot be trusted. Run the project\'s own check instead, such as cargo check.', 'LSP_UNSUPPORTED_OPERATION')
    },
    filesChanged: (workspaceRoot, changes, signal) => provider.filesChanged?.(workspaceRoot, changes, signal) ?? Promise.resolve(),
  }
  return waiting
}
