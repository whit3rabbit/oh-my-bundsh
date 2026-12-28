/** The settings page's requests, under /api/bundsh-themes/. The engine answers only the signed-in user. */
import type { Context } from '@deepseek-ai/cordis'
import { isObject } from './format.ts'
import { EXPORTS, MAX_IMPORT_BYTES, type ExportFormat, type ThemeFile } from './import.ts'
import type { ThemeLibrary } from './library.ts'

export const API_PREFIX = '/api/bundsh-themes'
export const CLIENT_MARKER_HEADER = 'x-bundsh-themes'
/** Text grows when it is written as JSON. */
const MAX_BODY_BYTES = 2 * MAX_IMPORT_BYTES + 64 * 1024

function json(status: number, payload: unknown): Response {
  return Response.json(payload, { status, headers: { 'cache-control': 'no-store' } })
}

/** Another site can make a browser send a request, but not with this header or this type. */
function refuse(request: Request): Response | undefined {
  if (request.headers.get(CLIENT_MARKER_HEADER) !== '1') return json(403, { ok: false, error: 'Missing required client marker header.' })
  const origin = request.headers.get('origin')
  if (origin) {
    if (!URL.canParse(origin)) return json(403, { ok: false, error: 'Cross-origin request rejected.' })
    const originUrl = new URL(origin)
    const rawHost = request.headers.get('host') ?? new URL(request.url).host
    const hostUrl = URL.canParse(`${originUrl.protocol}//${rawHost}`) ? new URL(`${originUrl.protocol}//${rawHost}`) : undefined
    if (!hostUrl || originUrl.host !== hostUrl.host) return json(403, { ok: false, error: 'Cross-origin request rejected.' })
  }
  const type = (request.headers.get('content-type') ?? '').split(';', 1)[0]?.trim().toLowerCase()
  return type === 'application/json' ? undefined : json(415, { ok: false, error: 'Content-Type must be application/json.' })
}

async function readBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text()
  if (Buffer.byteLength(text) > MAX_BODY_BYTES) throw new Error('A theme may have at most 2 MB.')
  const body: unknown = JSON.parse(text)
  if (!isObject(body)) throw new Error('The request must be a JSON object.')
  return body
}

function filesOf({ files }: Record<string, unknown>): ThemeFile[] {
  if (!Array.isArray(files) || files.length === 0 || files.length > 10) throw new Error('Select 1 to 10 files.')
  return files.map((file: unknown) => {
    if (!isObject(file) || typeof file.name !== 'string' || typeof file.text !== 'string') throw new Error('A file needs a name and text.')
    return { name: file.name, text: file.text }
  })
}

function idOf({ id }: Record<string, unknown>): string {
  if (typeof id !== 'string') throw new Error('id is required.')
  return id
}

interface Route { path: string; methods: ('GET' | 'POST')[]; requestBody: 'buffered'; fetch(request: Request): Promise<Response> }

export function registerRoutes(ctx: Context, library: ThemeLibrary): () => void {
  const connection = ctx.get('connection') as { fetch?: { register?(route: Route): () => Promise<void> | void } } | undefined
  const register = connection?.fetch?.register?.bind(connection.fetch)
  if (!register) return () => {}

  const answer = async (run: () => unknown): Promise<Response> => {
    try {
      return json(200, { ok: true, data: await run() })
    } catch (error) {
      return json(400, { ok: false, error: (error as Error).message })
    }
  }
  const post = (path: string, run: (body: Record<string, unknown>) => unknown): Route => ({
    path: `${API_PREFIX}${path}`, methods: ['POST'], requestBody: 'buffered',
    fetch: async request => refuse(request) ?? answer(async () => run(await readBody(request))),
  })

  const disposers = [
    { path: `${API_PREFIX}/state`, methods: ['GET'], requestBody: 'buffered', fetch: () => answer(() => library.state()) } satisfies Route,
    post('/select', async body => ({ active: await library.select(body.id === null ? null : idOf(body)) })),
    post('/inspect', body => library.inspect(filesOf(body))),
    post('/import', async body => library.save(filesOf(body))),
    post('/delete', async (body) => { await library.remove(idOf(body)) }),
    post('/export', (body) => {
      if (!EXPORTS.includes(body.format as ExportFormat)) throw new Error('There is no such format.')
      return library.export(idOf(body), body.format as ExportFormat)
    }),
  ].map(route => register(route))
  return () => { for (const dispose of disposers) void dispose() }
}
