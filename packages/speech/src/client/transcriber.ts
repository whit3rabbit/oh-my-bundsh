/** The page's side of the worker: one recording after another, and nothing kept while nobody needs it. */
import { modelOf, MODELS } from '../shared.ts'
import type { Reply, Request } from './worker.ts'

export interface WorkerLike {
  postMessage(message: Request, transfer: Transferable[]): void
  terminate(): void
  onmessage: ((event: MessageEvent<Reply>) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
}

/** A loaded model takes about 100 MB. Loading it again takes a fraction of a second. */
const IDLE_MS = 2 * 60_000

export interface Options {
  readonly signal: AbortSignal
  /** Called with the part that is done, from 0 to 1. */
  readonly onProgress?: (done: number) => void
}

export class Transcriber {
  #worker: WorkerLike | undefined
  #loaded: string | undefined
  #queue: Promise<unknown> = Promise.resolve()
  #idle: ReturnType<typeof setTimeout> | undefined

  /** @param load - fetches `asset/<name>` or `model/<id>` from the engine half. */
  constructor(private readonly load: (path: string, signal: AbortSignal) => Promise<ArrayBuffer>, private readonly create: () => WorkerLike) {}

  /** @param samples - as `decode()` returns them. They cannot be used afterwards. */
  transcribe(samples: Float32Array<ArrayBuffer>, language: string, options: Options): Promise<string> {
    const result = this.#queue.then(() => this.#run(samples, language, options))
    this.#queue = result.catch(() => {})
    return result
  }

  stop(): void {
    clearTimeout(this.#idle)
    this.#worker?.terminate()
    this.#worker = this.#loaded = undefined
  }

  async #run(samples: Float32Array<ArrayBuffer>, language: string, { signal, onProgress }: Options): Promise<string> {
    signal.throwIfAborted()
    clearTimeout(this.#idle)
    const id = modelOf(language)
    if (id === undefined) throw new Error(`There is no model for ${language}.`)
    try {
      if (this.#worker === undefined) {
        const [module, vad, paragraphs] = await Promise.all(['tinyasr.wasm', 'silero_vad.onnx.gz', 'tinypar.tpar.gz'].map(name => this.load(`asset/${name}`, signal)))
        this.#worker = this.create()
        await this.#send({ kind: 'start', module: module!, vad: vad!, paragraphs: paragraphs! }, [module!, vad!, paragraphs!], signal)
      }
      if (this.#loaded !== id) {
        const model = await this.load(`model/${id}`, signal)
        this.#loaded = undefined
        await this.#send({ kind: 'load', model }, [model], signal)
        this.#loaded = id
      }
      const text = await this.#send({ kind: 'transcribe', samples, language: MODELS[id]!.languages[language]! }, [samples.buffer], signal, onProgress)
      this.#idle = setTimeout(() => { this.stop() }, IDLE_MS)
      return text
    } catch (error) {
      // It may still be busy, and after a crash its module is unusable. The next recording gets a new one.
      this.stop()
      throw error
    }
  }

  #send(message: Request, transfer: Transferable[], signal: AbortSignal, onProgress?: (done: number) => void): Promise<string> {
    const worker = this.#worker!
    const { promise, resolve, reject } = Promise.withResolvers<string>()
    const abort = (): void => { reject(signal.reason) }
    if (signal.aborted) abort()
    signal.addEventListener('abort', abort, { once: true })
    worker.onmessage = ({ data }) => {
      if ('done' in data) onProgress?.(data.done)
      else if ('text' in data) resolve(data.text)
      else reject(new Error(data.error))
    }
    worker.onerror = (event) => { reject(new Error(event.message || 'The speech engine stopped.')) }
    worker.postMessage(message, transfer)
    return promise.finally(() => { signal.removeEventListener('abort', abort) })
  }
}
