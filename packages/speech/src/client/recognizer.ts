/** tinyasr's C interface, as far as it is used: one model at a time, and whole recordings. It runs in the worker. */

export const RATE = 16_000
/** Samples given to the recognizer at once: 5 seconds. */
const PIECE = 5 * RATE
/** Beam width of the decoder: the library's default. 1 is a fifth faster, with more mistakes. */
const BEAM = 4

interface Exports {
  memory: WebAssembly.Memory
  tinyasr_alloc(size: number): number
  tinyasr_dealloc(at: number, size: number): void
  tinyasr_load(model: number, modelSize: number, vad: number, vadSize: number, error: number, errorSize: number): number
  tinyasr_set_para(models: number, para: number, size: number, error: number, errorSize: number): number
  tinyasr_free(models: number): void
  tinyasr_file_new(models: number, language: number, beam: number, error: number, errorSize: number): number
  tinyasr_file_push(file: number, samples: number, count: number): void
  tinyasr_file_next(file: number): number
  tinyasr_file_finish(file: number): void
  tinyasr_file_position(file: number): number
  tinyasr_file_free(file: number): void
}

interface Word { text: string; join?: boolean }

export interface Parts { module: WebAssembly.Module; vad: Uint8Array; paragraphs: Uint8Array }

const ERROR_SIZE = 512

/** Words as text. Chinese, Japanese and line breaks come as words that join the one before. */
export function joinWords(text: string, words: readonly Word[]): string {
  for (const word of words) text += text === '' || word.join || text.endsWith('\n') ? word.text : ` ${word.text}`
  return text
}

export class Recognizer {
  readonly #exports: Exports
  #models = 0

  constructor(private readonly parts: Parts) {
    // The clock is the only thing that the module can reach.
    this.#exports = new WebAssembly.Instance(parts.module, { env: { now: () => performance.now() / 1000 } }).exports as unknown as Exports
  }

  /** @param model - an unpacked `.tzf` file. It replaces the one that was loaded before. */
  load(model: Uint8Array): void {
    const x = this.#exports
    x.tinyasr_free(this.#models)
    this.#models = 0
    this.#models = this.#bytes(model, (at, size) => this.#bytes(this.parts.vad, (vadAt, vadSize) =>
      this.#attempt((error, errorSize) => x.tinyasr_load(at, size, vadAt, vadSize, error, errorSize))))
    this.#bytes(this.parts.paragraphs, (at, size) => this.#attempt((error, errorSize) => x.tinyasr_set_para(this.#models, at, size, error, errorSize)))
  }

  /**
   * @param samples - mono, 16 kHz, from -1 to 1.
   * @param onProgress - called with the part that is done, from 0 to 1.
   */
  transcribe(samples: Float32Array, language: string, onProgress?: (done: number) => void): string {
    const x = this.#exports
    const file = this.#bytes(new TextEncoder().encode(`${language}\0`), at =>
      this.#attempt((error, errorSize) => x.tinyasr_file_new(this.#models, at, BEAM, error, errorSize)))
    let text = ''
    const drain = (): void => {
      for (let at = x.tinyasr_file_next(file); at !== 0; at = x.tinyasr_file_next(file)) {
        text = joinWords(text, JSON.parse(this.#string(at)) as Word[])
      }
    }
    try {
      for (let from = 0; from < samples.length; from += PIECE) {
        const piece = samples.subarray(from, from + PIECE)
        this.#bytes(new Uint8Array(piece.buffer, piece.byteOffset, piece.byteLength), (at) => { x.tinyasr_file_push(file, at, piece.length) })
        drain()
        onProgress?.(Math.min(1, x.tinyasr_file_position(file) * RATE / samples.length))
      }
      x.tinyasr_file_finish(file)
      drain()
      return text.trim()
    } finally {
      x.tinyasr_file_free(file)
    }
  }

  /** The bytes of the module's memory. It never shrinks. */
  get memory(): number { return this.#exports.memory.buffer.byteLength }

  /** Lends a copy of `bytes` to the module. Its memory can move with every call, so nothing may keep a view of it. */
  #bytes<T>(bytes: Uint8Array, use: (at: number, size: number) => T): T {
    const x = this.#exports
    const at = x.tinyasr_alloc(bytes.length)
    if (at === 0) throw new Error('There is not enough memory for speech recognition.')
    new Uint8Array(x.memory.buffer).set(bytes, at)
    try { return use(at, bytes.length) } finally { x.tinyasr_dealloc(at, bytes.length) }
  }

  /** Runs a call that returns 0 when it fails, and then says why. */
  #attempt(call: (error: number, size: number) => number): number {
    return this.#bytes(new Uint8Array(ERROR_SIZE), (error, size) => {
      const result = call(error, size)
      if (result === 0) throw new Error(this.#string(error) || 'Speech recognition could not start.')
      return result
    })
  }

  #string(at: number): string {
    const bytes = new Uint8Array(this.#exports.memory.buffer)
    return new TextDecoder().decode(bytes.slice(at, bytes.indexOf(0, at)))
  }
}
