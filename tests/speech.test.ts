/** The engine half of `@bundsh/speech`: models, downloads and who may use the routes. */
import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { serveJobs } from '../packages/speech/src/client/jobs.ts'
import { SpeechStore } from '../packages/speech/src/client/store.ts'
import type { Transcriber } from '../packages/speech/src/client/transcriber.ts'
import { Models } from '../packages/speech/src/models.ts'
import type { ModelFile } from '../packages/speech/src/models.generated.ts'
import { languageOf, modelOf, MODELS, type SpeechState } from '../packages/speech/src/shared.ts'
import { freshEnv, open, packages, scripted, temp, type Outcome, type Step } from './helpers.ts'

const assets = join(packages, 'speech/assets')
const content = new Uint8Array(200_000).map((_, at) => at % 251)
const hash = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex')
const files: Record<string, ModelFile> = {
  aa: { sha256: hash(content), bytes: content.length, languages: { aa: 'aa' } },
  bb: { sha256: hash(content), bytes: content.length, languages: { bb: 'bb' } },
}
const nameOf = (id: string): string => `${id}.${files[id]!.sha256.slice(0, 12)}.tzf.gz`

/** What the server does with the next request. */
let answer: (path: string) => Response
let requests: string[] = []
let server: Bun.Server<undefined>
let source: string
beforeAll(() => {
  server = Bun.serve({ port: 0, hostname: '127.0.0.1', fetch: (request) => {
    const { pathname } = new URL(request.url)
    requests.push(pathname)
    return answer(pathname)
  } })
  source = `http://127.0.0.1:${server.port}/models/`
})
afterAll(async () => { await server.stop(true) })

/** Sends the first half and then waits. */
const half = (): Response => new Response(new ReadableStream({ start: (controller) => { controller.enqueue(content.slice(0, 100_000)) } }))

async function until(done: () => boolean): Promise<void> {
  for (let tries = 0; !done(); tries++) {
    if (tries > 400) throw new Error('It never happened.')
    await Bun.sleep(5)
  }
}

test('each language has one model, and the page language leads to one', () => {
  const languages = Object.values(MODELS).flatMap(model => Object.keys(model.languages))
  expect(new Set(languages).size).toBe(languages.length)
  // A page can name them only if the browser knows the tag.
  for (const language of languages) expect(Intl.getCanonicalLocales(language)).toEqual([language])
  expect(['en', 'zh', 'ja', 'es', 'fr', 'de', 'ru', 'pt'].map(locale => modelOf(languageOf(locale))))
    .toEqual(['en-ru-uk', 'zh', 'ja', 'en-es-it-pt', 'fr-de', 'fr-de', 'en-ru-uk', 'en-es-it-pt'])
  expect([languageOf('pt-BR'), languageOf('xx'), modelOf('xx'), modelOf('constructor')]).toEqual(['pt', 'en', undefined, undefined])
})

test('the WebAssembly module can reach nothing but a clock', async () => {
  const module = await WebAssembly.compile(readFileSync(join(assets, 'tinyasr.wasm')))
  expect(WebAssembly.Module.imports(module)).toEqual([{ module: 'env', name: 'now', kind: 'function' }])
})

describe('downloads', () => {
  test('keep a file only under its hash, and replace the one of an older version', async () => {
    const dir = join(temp(), 'speech')
    mkdirSync(dir)
    writeFileSync(join(dir, 'aa.000000000000.tzf.gz'), 'old')
    writeFileSync(join(dir, 'aaa.000000000000.tzf.gz'), 'of another model')
    const models = new Models(dir, source, files, undefined)
    answer = () => new Response(content)
    requests = []
    expect(models.list()).toEqual({ aa: { state: 'missing' }, bb: { state: 'missing' } })
    await models.download('aa')
    await models.download('aa')
    expect(requests).toEqual(['/models/aa.tzf.gz'])
    expect(models.list()).toEqual({ aa: { state: 'installed' }, bb: { state: 'missing' } })
    expect(readdirSync(dir).sort()).toEqual([nameOf('aa'), 'aaa.000000000000.tzf.gz'].sort())
    expect(hash(await models.read('aa'))).toBe(files.aa!.sha256)
    models.remove('aa')
    expect(readdirSync(dir)).toEqual(['aaa.000000000000.tzf.gz'])
  })

  test.each([
    ['another file', () => new Response(content.toReversed()), 'not the file that was checked'],
    ['a longer one', () => new Response(new Uint8Array(content.length + 1)), 'larger than expected'],
    ['a shorter one', () => new Response(content.slice(1)), 'not the file that was checked'],
    ['an error', () => new Response('no', { status: 503 }), 'HTTP 503'],
  ])('leave nothing behind when the server sends %s', async (_, respond, error) => {
    const dir = temp()
    const models = new Models(dir, source, files, undefined)
    answer = respond
    await models.download('aa')
    expect(models.list().aa).toEqual({ state: 'missing', error: expect.stringContaining(error) })
    expect(readdirSync(dir)).toEqual([])
    // The next try starts again.
    answer = () => new Response(content)
    await models.download('aa')
    expect(models.list().aa).toEqual({ state: 'installed' })
  })

  test('can be followed and cancelled', async () => {
    const dir = temp()
    const models = new Models(dir, source, files, undefined)
    answer = half
    const download = models.download('aa')
    await until(() => models.list().aa!.received === 100_000)
    models.cancel('aa')
    await download
    expect(models.list().aa).toEqual({ state: 'missing' })
    expect(readdirSync(dir)).toEqual([])
  })

  test('are not unpacked on the way by a server that labels them as compressed', async () => {
    const packed = Bun.gzipSync(content)
    const models = new Models(temp(), source, { aa: { sha256: hash(packed), bytes: packed.length, languages: {} } }, undefined)
    answer = () => new Response(packed, { headers: { 'content-encoding': 'gzip' } })
    await models.download('aa')
    expect(models.list().aa).toEqual({ state: 'installed' })
  })
})

test('a model that was changed afterwards is never used', async () => {
  const [dir, included] = [temp(), temp()]
  writeFileSync(join(included, 'aa.tzf.gz'), content)
  writeFileSync(join(included, 'bb.tzf.gz'), content.toReversed())
  writeFileSync(join(dir, nameOf('bb')), content.toReversed())
  const models = new Models(dir, source, files, included)
  expect(models.list()).toEqual({ aa: { state: 'included' }, bb: { state: 'included' } })
  expect(hash(await models.read('aa'))).toBe(files.aa!.sha256)
  // Both copies are bad. What came with bundsh stays where it is, and the download is offered again.
  await expect(models.read('bb')).rejects.toThrow('Download it again')
  expect(models.list().bb).toEqual({ state: 'missing' })
  expect([existsSync(join(included, 'bb.tzf.gz')), readdirSync(dir)]).toEqual([true, []])
  answer = () => new Response(content)
  await models.download('bb')
  expect(hash(await models.read('bb'))).toBe(files.bb!.sha256)
  expect(() => { models.remove('../bb') }).toThrow('no such model')
})

test('only the signed-in user reaches the routes, and nothing is fetched before a click', async () => {
  answer = () => new Response('no', { status: 404 })
  requests = []
  const env = freshEnv()
  const patch = join(temp(), 'patch.yml')
  writeFileSync(patch, JSON.stringify([{ id: 'bundsh-speech', config: { source } }]))
  await open(env, async (_page, get) => {
    const state = async (): Promise<SpeechState> => (await get('/bundsh-speech/state')).json() as Promise<SpeechState>
    expect((await state()).host).toBe(`127.0.0.1:${server.port}`)
    expect((await fetch(`${(await get('/')).url}bundsh-speech/state`)).status).toBeGreaterThanOrEqual(400)
    const wasm = await get('/bundsh-speech/asset/tinyasr.wasm')
    expect([wasm.headers.get('content-type'), hash(await wasm.bytes())]).toEqual(['application/wasm', hash(readFileSync(join(assets, 'tinyasr.wasm')))])
    for (const path of ['asset/..%2fpackage.json', 'asset/source', 'model/xx', 'model/..%2f..%2fsecret', 'model/ja/x', 'nothing']) {
      expect([path, (await get(`/bundsh-speech/${path}`)).status]).toEqual([path, 404])
    }
    const post = (path: string, headers?: Record<string, string>) => get(`/bundsh-speech/${path}`, { method: 'POST', headers })
    // Another site can make the browser send a request, but not with this header.
    expect((await post('download/ja')).status).toBe(403)
    expect(requests).toEqual([])
    const sent = { 'x-bundsh-speech': '1' }
    expect((await post('download/xx', sent)).status).toBe(404)
    expect((await post('other/ja', sent)).status).toBe(404)
    expect((await post('download/ja', sent)).status).toBe(200)
    while ((await state()).models.ja!.error === undefined) await Bun.sleep(20)
    expect((await state()).models.ja).toEqual({ state: 'missing', error: 'The server answered HTTP 404.' })
    expect(requests).toEqual(['/models/ja.tzf.gz'])
  }, ['--patch', patch])
}, 60_000)

// The stand-in for a user who opens the page waits in a shell that Windows does not have.
test.skipIf(process.platform === 'win32')('the agent gets the text of a file in its workspace from the page that has the job, and of no other file', async () => {
  const cwd = temp()
  const outside = join(temp(), 'secret.mp3')
  writeFileSync(outside, 'secret')
  symlinkSync(outside, join(cwd, 'link.mp3'))
  writeFileSync(join(cwd, 'talk.mp3'), 'talk')
  writeFileSync(join(cwd, 'huge.mp4'), '')
  truncateSync(join(cwd, 'huge.mp4'), 200 * 1024 * 1024 + 1)
  const use = (file_path: string, language?: string): Step => ({ call: ['transcribe', { file_path, ...language !== undefined && { language } }] })
  const env = freshEnv()
  const { args, output } = scripted(env, { speech: { cwd, preset: 'standard', steps: [
    { call: ['bash', { command: 'until [ -e ready ]; do sleep 0.1; done', description: 'Wait' }] },
    use(outside), use('link.mp3'), use('../secret.mp3'), use('huge.mp4'), use('missing.mp3'), use('talk.mp3', 'xx'), use('talk.mp3', 'ja'),
    use('talk.mp3'), use('talk.mp3'), use('talk.mp3'),
  ] } })
  await open(env, async (_page, get) => {
    const sent = { 'x-bundsh-speech': '1' }
    const answer = async (id: string, body: string): Promise<number> => (await get(`/bundsh-speech/answer/${id}`, { method: 'POST', headers: sent, body })).status
    /** A page: its jobs, one after another. */
    const connect = async () => {
      const reader = (await get('/bundsh-speech/jobs')).body!.pipeThrough(new TextDecoderStream()).getReader()
      let text = ''
      const next = async (): Promise<{ id: string; language?: string }> => {
        for (;;) {
          const found = /event: job\ndata: (.*)\n\n/u.exec(text)
          if (found) {
            text = text.slice(found.index + found[0].length)
            return JSON.parse(found[1]!) as { id: string }
          }
          const { value, done } = await reader.read()
          if (done) throw new Error('The engine closed the connection.')
          text += value
        }
      }
      return { next, close: () => reader.cancel() }
    }
    const page = await connect()
    writeFileSync(join(cwd, 'ready'), '')

    // The first job is for the first file that may be read.
    const first = await page.next()
    expect(Object.keys(first)).toEqual(['id'])
    expect(await (await get(`/bundsh-speech/job/${first.id}`)).text()).toBe('talk')
    expect((await get('/bundsh-speech/job/other')).status).toBe(404)
    expect(await answer('other', '{"text":"wrong"}')).toBe(409)
    expect(await answer(first.id, 'not JSON')).toBe(409)
    expect((await get(`/bundsh-speech/answer/${first.id}`, { method: 'POST', body: '{"text":"wrong"}' })).status).toBe(403)
    expect(await answer(first.id, '{"text":"What was said"}')).toBe(204)
    // It is over, so nobody can read the file or answer again.
    expect((await get(`/bundsh-speech/job/${first.id}`)).status).toBe(404)
    expect(await answer(first.id, '{"text":"wrong"}')).toBe(409)
    expect(await answer((await page.next()).id, '{"error":"unreadable"}')).toBe(204)
    await page.next()
    await page.close()
    for (let tries = 0; !existsSync(output); tries++) {
      if (tries > 300) throw new Error('The agent never finished.')
      await Bun.sleep(50)
    }
  }, args)
  const { results } = (JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome>).speech!
  for (const [at, text] of ['outside the workspace', 'outside the workspace', 'outside the workspace', 'exceeds the 209715200-byte limit', 'not found', 'no speech recognition for "xx"', '"ja" is not installed. Only the user can download it',
    'What was said', 'cannot read the sound of this file', 'was closed'].entries()) expect(results[at + 1]).toContain(text)
  expect(results[8]).toBe('What was said')
}, 60_000)

test('a file of the agent is heard in the language that is chosen now, also when another window changed it', async () => {
  let chosen = 'en'
  let job: ((event: { data: string }) => void) | undefined
  const heard: string[] = []
  const answers: unknown[] = []
  const globals = globalThis as Record<string, unknown>
  const stand = {
    EventSource: class { addEventListener(name: string, listener: typeof job): void { if (name === 'job') job = listener } close(): void {} },
    OfflineAudioContext: class { decodeAudioData = async () => ({ numberOfChannels: 1, length: 1, getChannelData: () => new Float32Array(1) }) },
    document: { createElement: () => {
      const media = { duration: 1, onloadedmetadata: undefined as (() => void) | undefined, removeAttribute() {}, load() {}, set src(_: string) { queueMicrotask(() => media.onloadedmetadata?.()) } }
      return media
    } },
    fetch: async (url: string, init: RequestInit) => {
      if (url.includes('/answer/')) answers.push(JSON.parse(init.body as string))
      return Response.json({ host: 'models.example', language: chosen, models: {} })
    },
  }
  const before = Object.keys(stand).map(name => [name, globals[name]] as const)
  Object.assign(globals, stand)
  const store = new SpeechStore({ settings: { mutate: async () => ({ ok: true }) } }, { getSnapshot: () => ({ active: 'en' }), subscribe: () => () => {} })
  const transcriber = { transcribe: async (_: unknown, language: string) => { heard.push(language); return language } } as unknown as Transcriber
  const stop = serveJobs(async () => new ArrayBuffer(8), store, transcriber)
  const answered = async (count: number): Promise<void> => { for (let tries = 0; answers.length < count && tries < 200; tries++) await Bun.sleep(5) }
  try {
    await store.refresh()
    chosen = 'ja'
    job!({ data: JSON.stringify({ id: 'a' }) })
    await answered(1)
    // What the agent names still counts more.
    job!({ data: JSON.stringify({ id: 'b', language: 'fr' }) })
    await answered(2)
    expect(answers).toEqual([{ text: 'ja' }, { text: 'fr' }])
    expect(heard).toEqual(['ja', 'fr'])
  } finally {
    stop()
    store.close()
    for (const [name, old] of before) {
      if (old === undefined) delete globals[name]
      else globals[name] = old
    }
  }
})
