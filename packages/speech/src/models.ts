/** The language models: those that came with bundsh, and those that the user downloaded. */
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, realpathSync, renameSync, rmSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODELS, SOURCE, type ModelFile } from './models.generated.ts'
import type { ModelState } from './shared.ts'

// The profile holds a link to this package, and the models are found from the real location.
const packageDir = dirname(dirname(realpathSync(fileURLToPath(import.meta.url))))

/** The folder of `@bundsh/speech-models`. No release brings it yet, so all languages are downloads. See docs/SPEECH.md. */
export function includedDir(): string | undefined {
  try {
    return dirname(createRequire(join(packageDir, 'package.json')).resolve('@bundsh/speech-models/package.json'))
  } catch { return undefined }
}

export class Models {
  readonly #source: string
  readonly #downloads = new Map<string, { received: number; readonly stop: AbortController }>()
  readonly #errors = new Map<string, string>()
  /** Included files that turned out to be damaged. bundsh cannot repair them, but it can download another copy. */
  readonly #damaged = new Set<string>()

  /** @param dir - where downloads are kept. */
  constructor(
    private readonly dir: string, source = SOURCE,
    private readonly files: Readonly<Record<string, ModelFile>> = MODELS,
    private readonly included: string | undefined = includedDir(),
  ) {
    this.#source = source.replace(/\/+$/u, '')
  }

  get host(): string {
    return URL.canParse(this.#source) ? new URL(this.#source).host : this.#source
  }

  list(): Record<string, ModelState> {
    return Object.fromEntries(Object.keys(this.files).map(id => [id, this.#state(id)]))
  }

  /** Whether `read()` can be expected to work. */
  has(id: string): boolean {
    return Object.hasOwn(this.files, id) && this.#state(id).state !== 'missing'
  }

  /** The compressed file. It is checked on each read, because the agent may be able to write here in a session with full access. */
  async read(id: string): Promise<Uint8Array> {
    const { sha256 } = this.#file(id)
    const included = this.#includedPath(id)
    if (included !== undefined) {
      const bytes = await readFile(included)
      if (hashOf(bytes) === sha256) return bytes
      this.#damaged.add(id)
    }
    const path = this.#path(id)
    const bytes = await readFile(path).catch(() => undefined)
    if (bytes === undefined) throw new Error(`The model ${id} is not installed.`)
    if (hashOf(bytes) === sha256) return bytes
    // Without it, the page offers the download again.
    rmSync(path, { force: true })
    throw new Error(`The model ${id} was changed, so it was removed. Download it again.`)
  }

  /** Starts a download, which goes on without the page. Returns when it has ended. */
  async download(id: string): Promise<void> {
    this.#file(id)
    if (this.#downloads.has(id) || this.has(id)) return
    const stop = new AbortController()
    const progress = { received: 0, stop }
    this.#errors.delete(id)
    this.#downloads.set(id, progress)
    try {
      await this.#fetch(id, stop.signal, (received) => { progress.received = received })
    } catch (error) {
      if (!stop.signal.aborted) this.#errors.set(id, error instanceof Error ? error.message : String(error))
    } finally { this.#downloads.delete(id) }
  }

  cancel(id: string): void {
    this.#downloads.get(id)?.stop.abort()
  }

  /** Deletes a downloaded model, and copies of it that an older bundsh left. */
  remove(id: string): void {
    this.#file(id)
    this.cancel(id)
    this.#errors.delete(id)
    this.#clean(id)
  }

  close(): void {
    for (const id of this.#downloads.keys()) this.cancel(id)
  }

  #file(id: string): ModelFile {
    const file = Object.hasOwn(this.files, id) ? this.files[id] : undefined
    if (file === undefined) throw new Error('There is no such model.')
    return file
  }

  /** The hash is in the name, so that a bundsh with a newer model does not take an old one for it. */
  #path(id: string): string {
    return join(this.dir, `${id}.${this.#file(id).sha256.slice(0, 12)}.tzf.gz`)
  }

  #includedPath(id: string): string | undefined {
    if (this.included === undefined || this.#damaged.has(id)) return undefined
    const path = join(this.included, `${id}.tzf.gz`)
    return this.#isWhole(path, id) ? path : undefined
  }

  #isWhole(path: string, id: string): boolean {
    return statSync(path, { throwIfNoEntry: false })?.size === this.#file(id).bytes
  }

  #state(id: string): ModelState {
    const received = this.#downloads.get(id)?.received
    const error = this.#errors.get(id)
    return {
      state: this.#includedPath(id) !== undefined ? 'included' : this.#isWhole(this.#path(id), id) ? 'installed' : 'missing',
      ...received !== undefined && { received },
      ...error !== undefined && { error },
    }
  }

  #clean(id: string, except?: string): void {
    let names: string[]
    try { names = readdirSync(this.dir) } catch { return }
    for (const name of names) {
      const path = join(this.dir, name)
      if (name.startsWith(`${id}.`) && path !== except) rmSync(path, { force: true })
    }
  }

  /** The file gets its name only after its hash matched, so a part of one is never used. */
  async #fetch(id: string, signal: AbortSignal, onProgress: (received: number) => void): Promise<void> {
    const { sha256, bytes } = this.#file(id)
    const target = this.#path(id)
    const partial = `${target}.${process.pid}.partial`
    mkdirSync(this.dir, { recursive: true, mode: 0o700 })
    try {
      // The hash is that of the compressed file, so no server or Bun may unpack it on the way.
      const response = await fetch(`${this.#source}/${id}.tzf.gz`, { signal, headers: { 'accept-encoding': 'identity' }, decompress: false })
      if (!response.ok || !response.body) throw new Error(`The server answered HTTP ${response.status}.`)
      const hash = createHash('sha256')
      const writer = Bun.file(partial).writer()
      let received = 0
      try {
        for await (const chunk of response.body) {
          received += chunk.length
          if (received > bytes) throw new Error('The file is larger than expected.')
          hash.update(chunk)
          writer.write(chunk)
          await writer.flush()
          onProgress(received)
        }
      } finally { await writer.end() }
      if (hash.digest('hex') !== sha256) throw new Error('This is not the file that was checked for this version of bundsh.')
      signal.throwIfAborted()
      renameSync(partial, target)
      this.#clean(id, target)
    } finally { rmSync(partial, { force: true }) }
  }
}

function hashOf(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}
