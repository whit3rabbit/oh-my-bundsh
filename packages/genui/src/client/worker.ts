/** Runs genui away from the page, which must stay usable whatever a card computes. */
import { loadGenui, type Library } from '../vendor/index.ts'
import { evaluate, openLibrary, type Request } from './evaluate.ts'

const scope = globalThis as unknown as { postMessage(message: unknown): void; onmessage: ((event: MessageEvent) => void) | null }

let library: Library | undefined
// The first message is the compiled module, every other one a request. The page sends one at a time.
scope.onmessage = async ({ data }: MessageEvent<WebAssembly.Module | Request>) => {
  try {
    if (library === undefined) {
      library = openLibrary(await loadGenui(data as WebAssembly.Module))
      scope.postMessage({ reply: null })
    } else {
      scope.postMessage({ reply: evaluate(library, data as Request) })
    }
  } catch (error) {
    scope.postMessage({ error: error instanceof Error ? error.message : String(error) })
  }
}
