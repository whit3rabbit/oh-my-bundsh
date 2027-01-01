/** What the page asks for: the speech engine, the models and their downloads, and the files of the agent. */
import { readFile } from 'node:fs/promises'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Broker } from './broker.ts'
import type { Models } from './models.ts'
import { ASSETS, HEADER, ROUTE, type SpeechState } from './shared.ts'

/** The part of the engine's web server that is used here. Its package is not one of our dependencies. */
export interface WebServer {
  register(route: {
    kind: 'prefix'
    auth: 'required'
    path: string
    handler(req: IncomingMessage, res: ServerResponse, peer?: { principal: { kind: string } }): void | Promise<void>
  }): () => void
}

export class Routes {
  constructor(private readonly models: Models, private readonly broker: Broker, private readonly language: () => string) {}

  /** Only the user may use this: a guest of a shared session must not start downloads. */
  async handle(req: IncomingMessage, res: ServerResponse, peer?: { principal: { kind: string } }): Promise<void> {
    if (peer?.principal.kind !== 'owner') return end(res, 403)
    const [action = '', name = '', ...rest] = new URL(req.url ?? '', 'http://localhost').pathname.slice(ROUTE.length + 1).split('/')
    if (rest.length > 0) return end(res, 404)
    if (req.method === 'GET') return this.#get(res, action, name)
    if (req.method !== 'POST') return end(res, 405)
    if (req.headers[HEADER] !== '1') return end(res, 403)
    if (action === 'answer') return end(res, await this.broker.answer(name, req) ? 204 : 409)
    return this.#post(res, action, name)
  }

  async #get(res: ServerResponse, action: string, name: string): Promise<void> {
    if (action === 'state') return this.#state(res)
    if (action === 'asset' && (ASSETS as readonly string[]).includes(name)) {
      return end(res, 200, await readFile(new URL(`../assets/${name}`, import.meta.url)), name.endsWith('.wasm') ? 'application/wasm' : undefined)
    }
    if (action === 'model' && this.models.has(name)) {
      try {
        return end(res, 200, await this.models.read(name))
      } catch { /* It was damaged. The page asks for the state again, and then offers the download. */ }
    }
    if (action === 'jobs') return this.broker.connect(res)
    const file = action === 'job' ? this.broker.file(name) : undefined
    return file === undefined ? end(res, 404) : end(res, 200, file)
  }

  #post(res: ServerResponse, action: string, id: string): void {
    if (!Object.hasOwn(this.models.list(), id)) return end(res, 404)
    if (action === 'download') void this.models.download(id)
    else if (action === 'cancel') this.models.cancel(id)
    else if (action === 'remove') this.models.remove(id)
    else return end(res, 404)
    return this.#state(res)
  }

  #state(res: ServerResponse): void {
    const state: SpeechState = { host: this.models.host, language: this.language(), models: this.models.list() }
    end(res, 200, JSON.stringify(state), 'application/json')
  }
}

function end(res: ServerResponse, status: number, body?: Uint8Array | string, type = 'application/octet-stream'): void {
  res.writeHead(status, { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...body !== undefined && { 'content-type': type } })
  res.end(body)
}
