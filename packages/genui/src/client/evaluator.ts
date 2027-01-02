/** The page's side of the worker: one request at a time, and a worker that takes too long is replaced. */
import type { Reply, Request } from './evaluate.ts'

export interface WorkerLike {
  postMessage(message: unknown): void
  terminate(): void
  onmessage: ((event: MessageEvent) => void) | null
  onerror: ((event: ErrorEvent) => void) | null
  onmessageerror?: ((event: MessageEvent) => void) | null
}

/** A card needs well under a millisecond. genui's own limits stop a hostile one only after seconds. */
const TIMEOUT_MS = 1_000
/** Starting includes compiling 1.7 MB, on any computer. */
const START_TIMEOUT_MS = 20_000

export class Evaluator {
  #worker: Promise<WorkerLike> | undefined
  #module: Promise<WebAssembly.Module> | undefined
  #queue: Promise<unknown> = Promise.resolve()
  #stopped = false
  #abortInFlight: ((error: Error) => void) | undefined
  readonly #load: () => Promise<WebAssembly.Module>
  readonly #create: () => WorkerLike
  readonly #timeout: number

  constructor(load: () => Promise<WebAssembly.Module>, create: () => WorkerLike, timeout = TIMEOUT_MS) {
    this.#load = load
    this.#create = create
    this.#timeout = timeout
  }

  /** Rejects when the card cannot be computed. */
  evaluate(request: Request): Promise<Reply> {
    const result = this.#queue.then(async () => {
      if (this.#stopped) throw new Error('The plugin is off.')
      const starting = this.#worker ??= this.#start()
      let worker: WorkerLike
      try {
        worker = await starting
      } catch (error) {
        // So that a later card tries again.
        this.#worker = undefined
        throw error
      }
      if (this.#stopped) {
        worker.terminate()
        this.#worker = undefined
        throw new Error('The plugin is off.')
      }
      try {
        return await this.#send(worker, request, this.#timeout) as Reply
      } catch (error) {
        // It may still be busy, and after a trap its module is unusable. The next card gets a new one.
        worker.terminate()
        this.#worker = undefined
        throw error
      }
    })
    this.#queue = result.catch(() => {})
    return result
  }

  stop(): void {
    this.#stopped = true
    this.#abortInFlight?.(new Error('The plugin is off.'))
    this.#abortInFlight = undefined
    void this.#worker?.then(worker => { worker.terminate() }, () => {})
    this.#worker = undefined
  }

  async #start(): Promise<WorkerLike> {
    this.#module ??= this.#load()
    let module: WebAssembly.Module
    try {
      module = await this.#module
    } catch (error) {
      this.#module = undefined
      throw error
    }
    if (this.#stopped) throw new Error('The plugin is off.')
    const worker = this.#create()
    try {
      await this.#send(worker, module, START_TIMEOUT_MS)
    } catch (error) {
      worker.terminate()
      throw error
    }
    return worker
  }

  #send(worker: WorkerLike, message: unknown, timeout: number): Promise<unknown> {
    return new Promise((resolve, reject) => {
      let settled = false
      const cleanup = (): void => {
        clearTimeout(timer)
        worker.onmessage = null
        worker.onerror = null
        if ('onmessageerror' in worker) worker.onmessageerror = null
        if (this.#abortInFlight === fail) this.#abortInFlight = undefined
      }
      const fail = (error: Error): void => {
        if (settled) return
        settled = true
        cleanup()
        reject(error)
      }
      const timer = setTimeout(() => { fail(new Error('The card took too long.')) }, timeout)
      this.#abortInFlight = fail
      worker.onmessage = ({ data }: MessageEvent<{ reply?: unknown; error?: string }>) => {
        if (settled) return
        settled = true
        cleanup()
        if (data.error === undefined) resolve(data.reply)
        else reject(new Error(data.error))
      }
      worker.onerror = (event) => {
        fail(new Error(event.message))
      }
      worker.onmessageerror = () => {
        fail(new Error('The card returned an unreadable reply.'))
      }
      try {
        worker.postMessage(message)
      } catch (error) {
        fail(error instanceof Error ? error : new Error(String(error)))
      }
    })
  }
}
