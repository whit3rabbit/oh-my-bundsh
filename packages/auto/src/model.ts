/** The model files: where they come from, and that they are the ones that were checked. */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'

const COMMIT = '6c312e5fccd805f7cfa6c5a73036b37cbc57e2b7'
export const SOURCE = `https://huggingface.co/cowWhySo/auto-0.4b-3-balanced/resolve/${COMMIT}/webgpu`

/** SHA-256 and size. The scripts run in the Web UI with the user's sign-in, so they are checked like the engine. */
export const FILES: Record<string, [sha256: string, bytes: number]> = {
  'Apache-2.0.txt': ['cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30', 11_358],
  'ORT-LICENSE.txt': ['2f07c72751aed99790b8a4869cf2311df85a860b22ded05fa22803587a48922c', 1_073],
  'decode.mjs': ['68324e9d0131e59f8f2f749d7fd1b46b159999f6383f33ebae19030f8174446f', 1_332],
  'lab.json': ['66cc6020d89b0b690a173c58782da4de61703b3a679057a500ae80e70f625f9d', 87_151],
  'ort.webgpu.min.mjs': ['8ae8f1340dd86f8aaa5acc0fd5ec2f42ae874ffd7c9cd804281b73fd177c9864', 66_261],
  'ort-wasm-simd-threaded.asyncify.mjs': ['249b4dc791f081d33bd11760bfd669fe85f97289e679bbeb291b874272125dff', 51_913],
  'ort-wasm-simd-threaded.asyncify.wasm': ['babec0bbddb6d3082623b99b7e1391b75e0729bcca076ff8424d7753af97fada', 25_499_390],
  'tokenizer.json': ['6c8aaa9a542084f2457eab775d4eeb51f92a70c0fd9de28d5edb0ddec3c08d30', 3_583_228],
  'tokenizer_config.json': ['f0fcf16a9b5a657f9441b1fe7d66a0060c1151c645cf8e44d26aca5697f5c7ca', 573],
  'tokenizers.min.mjs': ['1af1772235159b279977587d45368c09af98804d04f88a38c7e7056d81488ed9', 29_420],
  'weights.bin': ['18b67db42179ea4e7d02ae81100f1fceaa5b0abf0a42da5ba0545fca57bedcfa', 248_906_623],
}

export const megabytes = Math.round(Object.values(FILES).reduce((sum, [, bytes]) => sum + bytes, 0) / 1e6)

export class Model {
  readonly #dir: string
  readonly #source: string
  #installedCache: boolean | undefined
  readonly #inFlightReads = new Map<string, Promise<Uint8Array | undefined>>()

  constructor(home: string, source = SOURCE, private readonly files = FILES) {
    this.#dir = join(home, 'model', COMMIT)
    this.#source = source.replace(/\/+$/u, '')
  }

  installed(): boolean {
    if (this.#installedCache !== undefined) return this.#installedCache
    const ok = Object.keys(this.files).every(name => existsSync(join(this.#dir, name)))
    if (ok) this.#installedCache = true
    return ok
  }

  /** Checked on each read, because the agent may be able to write here in a session with full access. */
  read(name: string): Promise<Uint8Array | undefined> {
    const file = Object.hasOwn(this.files, name) ? this.files[name] : undefined
    if (!file) return Promise.resolve(undefined)
    const existing = this.#inFlightReads.get(name)
    if (existing !== undefined) return existing
    const promise = (async (): Promise<Uint8Array | undefined> => {
      try {
        const bytes = await readFile(join(this.#dir, name))
        const actual = createHash('sha256').update(bytes).digest('hex')
        if (actual !== file[0]) {
          this.#installedCache = undefined
          throw new Error(`${name} was changed. Run /auto setup to download it again`)
        }
        return bytes
      } catch (error) {
        this.#installedCache = undefined
        throw error
      }
    })().finally(() => {
      if (this.#inFlightReads.get(name) === promise) this.#inFlightReads.delete(name)
    })
    this.#inFlightReads.set(name, promise)
    return promise
  }

  /** Each file is moved into place only after its hash matched, so an interrupted download continues later. */
  async download(signal: AbortSignal): Promise<void> {
    this.#installedCache = undefined
    mkdirSync(this.#dir, { recursive: true, mode: 0o700 })
    for (const [name, [sha256, size]] of Object.entries(this.files)) {
      if (await this.read(name).catch(() => undefined)) continue
      const target = join(this.#dir, name)
      const partial = `${target}.${process.pid}.partial`
      try {
        const response = await fetch(`${this.#source}/${name}`, { signal })
        if (!response.ok || !response.body) throw new Error(`${name}: the server answered HTTP ${response.status}`)
        const hash = createHash('sha256')
        const writer = Bun.file(partial).writer()
        let received = 0
        try {
          for await (const chunk of response.body) {
            received += chunk.length
            if (received > size) throw new Error(`${name} is larger than expected`)
            hash.update(chunk)
            writer.write(chunk)
          }
        } finally { await writer.end() }
        if (hash.digest('hex') !== sha256) throw new Error(`${name} is not the file that was checked for this version`)
        renameSync(partial, target)
      } finally { rmSync(partial, { force: true }) }
    }
    this.#installedCache = true
  }
}
