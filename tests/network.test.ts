import { afterAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import net from 'node:net'
import { join } from 'node:path'
import type { TLSSocket } from 'node:tls'
import { brotliCompressSync, gzipSync, zstdCompressSync } from 'node:zlib'
import { Audit } from '../packages/network/src/audit.ts'
import { Captures, MASK } from '../packages/network/src/capture.ts'
import { codeOf, observe, tlsInfoOf, type Ends } from '../packages/network/src/observe.ts'
import { Poll } from '../packages/network/src/poll.ts'
import { sessionEvents } from '../packages/network/src/service.ts'
import { Settings } from '../packages/network/src/settings.ts'
import { AUDIT_ROUTE, CLEAR_ROUTE, DETAIL_ROUTE, SETTINGS_ROUTE, STREAM_ROUTE, type Detail, type NetworkEvent, type StreamMessage } from '../packages/network/src/shared.ts'
import type { Connection } from '../packages/network/src/sockets.ts'
import { belongsTo, Store } from '../packages/network/src/store.ts'
import { curlOf, duration, hiddenIn, isLocal, isUnusual, lookups, matches, outcomeOf, ownerOf, receive, size, targetOf } from '../packages/network/src/view.ts'
import { buildClient } from '../scripts/build-network.ts'
import { bundsh, freshEnv, launch, open, packages, scripted, temp, type Scenario } from './helpers.ts'

const server = Bun.serve({
  port: 0,
  async fetch(request) {
    const { pathname } = new URL(request.url)
    if (pathname === '/login') return Response.json({ access_token: 'SECRET-TOKEN', max_tokens: 5, note: `you sent ${request.headers.get('authorization')}` }, { headers: { 'set-cookie': 'id=SECRET-COOKIE; HttpOnly' } })
    if (pathname === '/endless') return new Response(new ReadableStream({ async pull(controller) { await Bun.sleep(10); controller.enqueue(new Uint8Array(8)) } }))
    return new Response('<p>hello</p>', { headers: { 'content-type': 'text/html' } })
  },
})
afterAll(() => server.stop(true))
const lib = join(packages, 'network/lib')
const url = `http://localhost:${server.port}`

async function until<T>(find: () => T | undefined | false | Promise<T | undefined | false>, ms = 15_000): Promise<T> {
  for (const deadline = Date.now() + ms; Date.now() < deadline;) {
    const found = await find()
    if (found) return found
    await Bun.sleep(20)
  }
  throw new Error('It never happened')
}

describe('the engine\'s own requests', () => {
  async function watch(run: () => Promise<unknown>): Promise<{ events: NetworkEvent[]; ends: Ends[]; failures: unknown[]; inside: (index: number) => Detail | undefined }> {
    const [store, captures] = [new Store(), new Captures()]
    const [ends, failures]: [Ends[], unknown[]] = [[], []]
    const stop = observe(store, captures, () => ({ session: 's' }), (one) => { ends.push(one) }, (error) => { failures.push(error) })
    try {
      await run()
      await Bun.sleep(50)
    } finally { stop() }
    const events = store.all()
    return { events, ends, failures, inside: index => captures.detail(events[index]!.id, events[index]!.at) }
  }

  test('a request has its host, address, status and time in the list, and the rest only inside, without keys', async () => {
    const { events, ends, failures, inside } = await watch(async () => {
      await (await fetch(`${url}/login?key=SECRET-QUERY&q=1`, { method: 'POST', body: '{"prompt":"hi","api_key":"SECRET-BODY"}', headers: { authorization: 'Bearer SECRET-HEADER', 'x-plain': 'yes' } })).text()
    })
    expect(failures).toEqual([])
    expect(events).toEqual([{
      id: 1, at: expect.any(Number), session: 's', protocol: 'http', method: 'POST', host: 'localhost', port: server.port, state: 'done', status: 200, ms: expect.any(Number), sent: 39, received: expect.any(Number),
      address: expect.stringMatching(/^(?:::1|127\.0\.0\.1)$/u), addresses: [expect.any(String)],
    }])
    expect(ends).toEqual([{ address: events[0]!.address!, port: server.port!, localPort: expect.any(Number) }])
    const detail = inside(0)!
    expect(events[0]!.received).toBe(detail.received!.bytes)
    expect(JSON.stringify(detail)).not.toContain('SECRET')
    expect(detail).toMatchObject({
      method: 'POST', url: `${url}/login?key=${MASK}&q=1`,
      sent: { text: `{"prompt":"hi","api_key":"${MASK}"}`, bytes: 39 },
      received: { text: `{"access_token":"${MASK}","max_tokens":5,"note":"you sent Bearer ${MASK}"}` },
    })
    const lower = (rows: [string, string][]): Record<string, string> => Object.fromEntries(rows.map(([name, value]) => [name.toLowerCase(), value]))
    expect(lower(detail.requestHeaders)).toMatchObject({ authorization: MASK, 'x-plain': 'yes' })
    expect(lower(detail.responseHeaders!)).toMatchObject({ 'set-cookie': MASK, 'content-type': expect.stringContaining('json') })
  })

  test('one that fails has a code, and one that someone stops reading did not fail', async () => {
    const { events } = await watch(async () => {
      await fetch('http://nobody.invalid/SECRET').catch(() => {})
      await fetch('http://127.0.0.1:1/').catch(() => {})
      const answer = await fetch(`${url}/endless`)
      await answer.body!.cancel()
    })
    expect(events[0]).toMatchObject({ host: 'nobody.invalid', port: 80, state: 'failed', error: expect.stringMatching(/^\w+$/u) })
    expect(events[0]!.address).toBeUndefined()
    // An address was not looked up.
    expect(events[1]).toMatchObject({ host: '127.0.0.1', port: 1, state: 'failed' })
    expect(events[1]!.addresses).toBeUndefined()
    expect(events[2]).toMatchObject({ state: 'done', status: 200 })
  })

  test('sockets are seen too, and their errors still reach whoever made them', async () => {
    const errors: unknown[] = []
    const { events, inside } = await watch(async () => {
      await new Promise((resolve) => { http.get(`${url}/path`, { agent: false, headers: { cookie: 'a=SECRET-COOKIE' } }, (answer) => { answer.resume(); answer.on('close', resolve) }) })
      await new Promise<void>((resolve) => { http.get('http://127.0.0.1:1/').on('error', () => { resolve() }) })
      for (const [port, host] of [[1, 'localhost'], [80, 'nobody.invalid']] as const) {
        await new Promise<void>((resolve) => { net.connect(port, host).on('error', (error) => { errors.push(codeOf(error)); resolve() }) })
      }
      // Not on the network.
      await new Promise<void>((resolve) => { net.connect(join(temp(), 'no.sock')).on('error', () => { resolve() }) })
    })
    expect(errors).toHaveLength(2)
    expect(events).toHaveLength(4)
    expect(events[0]).toMatchObject({ protocol: 'http', method: 'GET', host: 'localhost', port: server.port, state: 'done', status: 200, address: expect.any(String) })
    expect(inside(0)).toMatchObject({ url: `${url}/path`, requestHeaders: expect.arrayContaining([['cookie', MASK]]), responseHeaders: expect.any(Array) })
    // Not taken for empty.
    expect(inside(0)!.sent).toBeUndefined()
    expect([events[0]!.sent, events[0]!.received]).toEqual([undefined, undefined])
    expect(events[1]).toMatchObject({ protocol: 'http', host: '127.0.0.1', port: 1, state: 'failed', error: 'ECONNREFUSED' })
    expect(events[2]).toMatchObject({ protocol: 'tcp', host: 'localhost', port: 1, state: 'failed', error: 'ECONNREFUSED' })
    expect(events[3]).toMatchObject({ host: 'nobody.invalid', state: 'failed', error: errors[1] })
  })

  test('one that uses an open connection again has its address too', async () => {
    const { events } = await watch(async () => {
      for (let count = 0; count < 2; count++) await (await fetch(url)).text()
    })
    expect(events).toHaveLength(2)
    expect(events[0]!.address).toBeDefined()
    expect(events[1]!.address).toBe(events[0]!.address!)
  })

  test.skipIf(process.platform === 'win32')('one to a socket file is not on the network', async () => {
    const path = join(temp(), 'a.sock')
    const local = http.createServer((_, answer) => { answer.end('ok') })
    await new Promise<void>((resolve) => { local.listen(path, resolve) })
    const { events, failures } = await watch(() => new Promise((resolve) => { http.get({ socketPath: path }, (answer) => { answer.resume().on('close', resolve) }) }))
    local.close()
    expect([events, failures]).toEqual([[], []])
  })

  test('an encrypted one says what was agreed on, and an address is no server name', () => {
    const socket = (servername?: string): TLSSocket => ({
      servername, alpnProtocol: false, getProtocol: () => 'TLSv1.3', getCipher: () => ({ name: 'TLS_AES_128_GCM_SHA256' }),
      getPeerCertificate: () => ({ issuer: { O: 'Example', CN: 'Example CA' }, valid_to: 'Jan  1 00:00:00 2030 GMT' }),
    }) as unknown as TLSSocket
    const agreed = { version: 'TLSv1.3', cipher: 'TLS_AES_128_GCM_SHA256', issuer: 'Example CA', validTo: 'Jan  1 00:00:00 2030 GMT' }
    expect(tlsInfoOf(socket('a.example'), 'b.example')).toEqual({ ...agreed, sni: 'a.example' })
    expect(tlsInfoOf(socket(), 'b.example')).toEqual({ ...agreed, sni: 'b.example' })
    expect(tlsInfoOf(socket(), '192.0.2.1')).toEqual(agreed)
  })

  test('an error in the watcher reaches nobody else', async () => {
    const failures: unknown[] = []
    const stop = observe(new Store(), new Captures(), () => { throw new Error('broken') }, () => {}, (error) => { failures.push(error) })
    expect(await (await fetch(url)).text()).toContain('hello')
    stop()
    expect(failures.length).toBeGreaterThan(0)
  })

  test('a code never holds a message', () => {
    expect([codeOf({ code: 'ENOTFOUND' }), codeOf({ code: 20, name: 'AbortError' }), codeOf(new Error('http://x/secret')), codeOf({ code: 'http://x/secret' }), codeOf(undefined)])
      .toEqual(['ENOTFOUND', 'AbortError', 'Error', 'unknown', 'unknown'])
  })
})

describe('what is inside', () => {
  const inside = (body: Uint8Array | string, encoding?: string, captures = new Captures()): Detail => {
    captures.start(1, 5, 'POST', 'https://a.example/', [])
    captures.respond(1, encoding ? [['Content-Encoding', encoding]] : [])
    captures.add(1, 'received', body)
    return captures.detail(1, 5)!
  }

  test('is unpacked, also when the end is missing', () => {
    const text = Array.from({ length: 3_000 }, (_, index) => `line ${index * 7919 % 3_001}`).join('\n')
    for (const [name, packed] of [['gzip', gzipSync(text)], ['br', brotliCompressSync(text)], ['zstd', zstdCompressSync(text)]] as const) {
      expect([name, inside(packed, name).received]).toEqual([name, { text, bytes: packed.length }])
      const part = inside(packed, name, new Captures(Math.floor(packed.length * 0.8))).received!
      expect([name, part.cut, part.bytes]).toEqual([name, true, packed.length])
      if (part.text !== undefined) expect(text.startsWith(part.text)).toBe(true)
    }
  })

  test('is not shown as text when it is none, and a small one cannot unpack to a huge one', () => {
    expect(inside(new Uint8Array([1, 0, 2])).received).toEqual({ bytes: 3 })
    expect(inside(new Uint8Array([0xff, 0xfe])).received).toEqual({ bytes: 2 })
    expect(inside('x', 'unknown').received).toEqual({ bytes: 1 })
    const bomb = gzipSync(Buffer.alloc(50 * 1024 * 1024, 97))
    expect(inside(bomb, 'gzip').received).toEqual({ bytes: bomb.length })
  })

  test('is cut, and the oldest goes when it is too much', () => {
    const captures = new Captures(10, 25)
    for (const id of [1, 2, 3]) {
      captures.start(id, id, 'GET', 'https://a.example/', [])
      captures.add(id, 'sent', 'ab\u00e9'.repeat(5))
    }
    expect(captures.detail(1, 1)).toBeUndefined()
    // Not the half of a letter.
    expect(captures.detail(3, 3)!.sent).toEqual({ text: 'ab\u00e9ab\u00e9ab', bytes: 20, cut: true })
    // The number of an earlier run.
    expect(captures.detail(3, 4)).toBeUndefined()
  })

  test('never has the keys that we can tell', () => {
    const captures = new Captures()
    captures.start(1, 5, 'POST', 'https://api.example/bot123456:SECRET-A/send?access_token=SECRET-BB&code=SECRET-CC&page=2', [['X-Api-Key', 'SECRET-DD'], ['X-Goog-Api-Key', 'SECRET-EE'], ['Cookie', 'sid=SECRET-FF; theme=dark'], ['Proxy-Authorization', 'Basic SECRET-GG'], ['Referer', 'https://x.example/?token=SECRET-HH']])
    captures.respond(1, [['Location', 'https://y.example/#id_token=x&code=SECRET-II'], ['Set-Cookie', 'sid=SECRET-JJ; HttpOnly; Path=/']])
    captures.add(1, 'sent', 'grant_type=refresh_token&refresh_token=SECRET-KK&client_secret=SECRET-LL')
    captures.add(1, 'received', '{"id_token" : "SECRET-\\"MM", "clientSecret":"SECRET-NN","echo":"SECRET-DD and SECRET-FF and SECRET-JJ","flags":"HttpOnly","tokens":["kept"]}')
    const detail = captures.detail(1, 5)!
    expect(JSON.stringify(detail)).not.toContain('SECRET')
    expect(detail.received!.text).toContain('"flags":"HttpOnly","tokens":["kept"]')
    expect(detail.sent!.text).toStartWith('grant_type=refresh_token&')
    expect(detail.url).toEndWith('&page=2')
  })

  test('masks the whole of a key that starts with another one', () => {
    const captures = new Captures()
    captures.start(1, 5, 'POST', 'https://api.example/', [['Cookie', 'sid=SECRET-AA'], ['X-Session-Token', 'SECRET-AA.REST-OF-IT']])
    captures.add(1, 'sent', '{"note":"SECRET-AA.REST-OF-IT, then SECRET-AA"}')
    expect(captures.detail(1, 5)!.sent!.text).toBe(`{"note":"${MASK}, then ${MASK}"}`)
  })

  test('never has a key that is known by its form, wherever it is', () => {
    const pem = (label: string): string => `-----BEGIN ${label}-----\nU0VDUkVU\n-----END ${label}-----`
    const keys = ['Bearer SECRET12345', 'Basic U0VDUkVUOng=', 'sk-ant-api03-SECRETSECRETSECRET', 'sk-proj-SECRETSECRETSECRET1234', `ghp_${'SECRET'.repeat(5)}`, 'AKIASECRETSECRETSECR', `AIza${'SECRET'.repeat(6)}`, `gsk_${'SECRET'.repeat(5)}`, `xai-${'SECRET'.repeat(5)}`, `hf_${'SECRET'.repeat(5)}`, `xoxb-${'1234-SECRET-'.repeat(3)}a`, `glpat-${'SECRET'.repeat(4)}`, `glpat-${'SECRET'.repeat(5)}.01.SECRET`, `sk_live_${'SECRET'.repeat(4)}`, `rk_live_${'SECRET'.repeat(4)}`, 'ASIASECRETSECRETSECR', pem('PRIVATE KEY'), pem('RSA PRIVATE KEY'), pem('PGP PRIVATE KEY BLOCK')]
    for (const key of keys) {
      for (const text of [`before ${key} after`, JSON.stringify({ note: `before ${key} after` })]) {
        const shown = inside(text).received!.text!
        expect([key, shown]).not.toEqual([key, expect.stringMatching(/SECRET|U0VDUkVU/u)])
        expect(shown).toMatch(/before .* after/su)
      }
    }
    // Something that only starts like a header must not hide the real one behind it.
    for (const start of ['-----BEGIN ', '-----BEGIN A', '-----BEGIN x\n', '-----BEGIN CERTIFICATE-----\nabc\n', `-----BEGIN ${'A'.repeat(200)}\n`]) expect(inside(start + pem('EC PRIVATE KEY')).received!.text).not.toContain('U0VDUkVU')
    expect(inside(pem('PRIVATE KEY').slice(0, 40)).received!.text).not.toContain('U0VD')
    for (const plain of [pem('CERTIFICATE'), 'Basic information', 'task-management-for-everyone', 'hf_hub_download_with_all_the_options', 'xai-grok-code-fast-and-others', 'the sk_live_ prefix', 'ASIAN']) expect(inside(plain).received!.text).toBe(plain)
    const captures = new Captures()
    captures.start(1, 5, 'GET', 'https://a.example/?api_key=SECRET%2BA%3D', [])
    captures.add(1, 'received', 'you sent SECRET%2BA%3D, which is SECRET+A=')
    expect(JSON.stringify(captures.detail(1, 5))).not.toContain('SECRET')
  })

  test('never has such a key at the start of a line in JSON, where the line break is a letter', () => {
    for (const key of ['Bearer SECRET12345', 'Basic U0VDUkVUOng=', 'sk-ant-api03-SECRETSECRETSECRET', `ghp_${'SECRET'.repeat(5)}`, `github_pat_${'SECRET'.repeat(5)}`, 'AKIASECRETSECRETSECR', `AIza${'SECRET'.repeat(6)}`, `gsk_${'SECRET'.repeat(5)}`, `xai-${'SECRET'.repeat(5)}`, `hf_${'SECRET'.repeat(5)}`, `xoxb-${'1234-SECRET-'.repeat(3)}a`, `glpat-${'SECRET'.repeat(4)}`, `glpat-${'SECRET'.repeat(5)}.01.SECRET`, `sk_live_${'SECRET'.repeat(4)}`, `rk_live_${'SECRET'.repeat(4)}`, 'ASIASECRETSECRETSECR']) {
      for (const between of ['\n', '\t', '\r\n', '\f', '\u001b']) {
        const once = JSON.stringify({ note: `before${between}${key}${between}after` })
        for (const text of [once, JSON.stringify({ arguments: once })]) {
          const shown = inside(text).received!.text!
          expect([key, shown]).not.toEqual([key, expect.stringMatching(/SECRET|U0VDUkVU/u)])
          expect(shown).toMatch(/before.*after/u)
          expect(() => { JSON.parse(shown) }).not.toThrow()
        }
      }
    }
  })

  test('never has the secret fields of JSON inside a text, such as the arguments of a tool', () => {
    let text = JSON.stringify({ first: '', api_key: 'SECRET', max_tokens: 5, note: 'say "api_key" twice', password: 'SEC"RET\\', path: 'C:\\a', token: '', last: 'kept' }, undefined, 1)
    for (let depth = 1; depth <= 4; depth++) {
      text = JSON.stringify({ arguments: text, after: 'kept too' })
      let shown = JSON.parse(inside(text).received!.text!)
      for (let level = 0; level < depth; level++) {
        expect(shown.after).toBe('kept too')
        shown = JSON.parse(shown.arguments)
      }
      expect(shown).toEqual({ first: '', api_key: MASK, max_tokens: 5, note: 'say "api_key" twice', password: MASK, path: 'C:\\a', token: '', last: 'kept' })
    }
    // Cut off, so all the rest may be the key.
    expect(inside('{"arguments":"{\\"api_key\\":\\"SECRET').received!.text).toBe(`{"arguments":"{\\"api_key\\":\\"${MASK}`)
  })

  test('never has a secret of a line such as those of .env, however deep in JSON', () => {
    const file = [
      'A=1', `GROQ_API_KEY=plain-SECRET`, '', `export DB_PASSWORD=${'SECRET'}pw123`, 'B=2', 'API_TOKEN="SECRET with space"', "SMTP_PASS='SECRET it is' # note", 'C="kept too"',
      'JWT_SECRET=a\\SECRET\\nSECRET', 'X_SECRET="a\\"SECRET"', 'Y_SECRET=a"SECRET', 'Z_SECRET=a&SECRET', 'EMPTY_TOKEN=', '12: LINE_TOKEN=SECRET', '+DIFF_TOKEN=SECRET', '#OLD_TOKEN=SECRET', 'BACK_TOKEN=SECRET\\', 'D=4', 'LAST_KEY=SECRET',
    ]
    const masked = [
      'A=1', `GROQ_API_KEY=${MASK}`, '', `export DB_PASSWORD=${MASK}`, 'B=2', `API_TOKEN="${MASK}"`, `SMTP_PASS='${MASK}' # note`, 'C="kept too"',
      `JWT_SECRET=${MASK}`, `X_SECRET="${MASK}"`, `Y_SECRET=${MASK}`, `Z_SECRET=${MASK}`, 'EMPTY_TOKEN=', `12: LINE_TOKEN=${MASK}`, `+DIFF_TOKEN=${MASK}`, `#OLD_TOKEN=${MASK}`, `BACK_TOKEN=${MASK}`, 'D=4', `LAST_KEY=${MASK}`,
    ]
    for (const lineBreak of ['\n', '\r\n']) {
      // Also with a secret in the first line, which stands behind a quote.
      for (const from of [0, 1]) {
        let text = file.slice(from).join(lineBreak)
        const wanted = masked.slice(from).join(lineBreak)
        expect(inside(text).received!.text).toBe(wanted)
        for (let depth = 1; depth <= 4; depth++) {
          text = JSON.stringify({ content: text, after: 'kept' })
          let shown = inside(text).received!.text!
          for (let level = 0; level < depth; level++) {
            const outer = JSON.parse(shown)
            expect(outer.after).toBe('kept')
            shown = outer.content
          }
          expect(shown).toBe(wanted)
        }
      }
    }
    // Not closed, or cut off: the text around it still ends it.
    expect(inside('{"a":"X\\nMY_TOKEN=\\"SECRET","b":"kept"}').received!.text).toBe(`{"a":"X\\nMY_TOKEN=\\"${MASK}","b":"kept"}`)
    expect(inside('{"a":"X\\nMY_TOKEN=\'SECRET","b":"kept"}').received!.text).toBe(`{"a":"X\\nMY_TOKEN='${MASK}","b":"kept"}`)
    expect(inside('{"a":"X\\nMY_TOKEN=SECRET').received!.text).toBe(`{"a":"X\\nMY_TOKEN=${MASK}`)
    // A line break and `&` can also be written with their number, and `/` with a backslash.
    expect(inside('{"a":"X\\u000aMY_TOKEN=SECRET\\u000aB=2"}').received!.text).toBe(`{"a":"X\\u000aMY_TOKEN=${MASK}\\u000aB=2"}`)
    expect(inside('{"a":"https://b.example/?key=SECRET\\/SECRET\\u0026page=2\\u0026token=SECRET"}').received!.text).toBe(`{"a":"https://b.example/?key=${MASK}\\u0026page=2\\u0026token=${MASK}"}`)
    for (const plain of ['{"a":"one\\nPORT=80\\nNAME=\\"x y\\"\\n"}', '{"a":"x\\nconst token = 5"}']) expect(inside(plain).received!.text).toBe(plain)
  })

  test('never has a key in a list, nor a verifier or passphrase', () => {
    let text = JSON.stringify({ api_keys: ['SECRET', '', 'SEC"RET\\'], 'access-tokens': ['SECRET'], secrets: [], tokens: ['kept'], stop_tokens: ['kept'], code: 'kept', code_verifier: 'SECRET', codeVerifier: 'SECRET', passphrase: 'SECRET', last: ['kept'] }, undefined, 2)
    for (let depth = 0; depth <= 4; depth++) {
      let shown = JSON.parse(inside(text).received!.text!)
      for (let level = 0; level < depth; level++) shown = JSON.parse(shown.arguments)
      expect(shown).toEqual({ api_keys: [MASK, '', MASK], 'access-tokens': [MASK], secrets: [], tokens: ['kept'], stop_tokens: ['kept'], code: 'kept', code_verifier: MASK, codeVerifier: MASK, passphrase: MASK, last: ['kept'] })
      text = JSON.stringify({ arguments: text })
    }
    expect(inside('{"api_keys":["SECRET","SECRET').received!.text).toBe(`{"api_keys":["${MASK}","${MASK}`)
  })

  test('never has the start of a key that the limit cut off', () => {
    const cut = (body: string, keys: string[], limit = body.length): string => {
      const captures = new Captures(limit)
      captures.start(1, 5, 'POST', 'https://a.example/', keys.map(key => ['X-Api-Key', key]))
      captures.add(1, 'sent', `${body}more`)
      return captures.detail(1, 5)!.sent!.text!
    }
    const key = 'plain-SECRET-key'
    for (let length = 1; length <= key.length; length++) expect(cut(`you sent ${key.slice(0, length)}`, [key])).toBe(`you sent ${MASK}`)
    expect(cut('you sent this', [key])).toBe('you sent this')
    // One key is the start of the other, and one ends as the other starts.
    expect(cut(`x ${key}.RES`, [key, `${key}.REST-OF-IT`])).toBe(`x ${MASK}`)
    expect(cut(`x ${key}`, [key, 'key-of-another'])).toBe(`x ${MASK}`)
    const line = 'x'.repeat(200_000)
    const started = performance.now()
    expect(cut(`${line} ${key.slice(0, 9)}`, [key])).toBe(`${line} ${MASK}`)
    expect(cut(`${'a'.repeat(200_000)}b`, [`${'a'.repeat(100_000)}c`])).toEndWith('ab')
    expect(performance.now() - started).toBeLessThan(1_000)
  })

  test('can be copied as a command, but only when all that was sent is known', () => {
    const detail: Detail = { method: 'POST', url: `https://a.example/?key=${MASK}`, requestHeaders: [['Host', 'a.example'], ['Content-Length', '4'], ['Accept-Encoding', 'gzip, zstd'], ['X-Note', "it's"]], sent: { text: "a'b", bytes: 3 } }
    expect(curlOf(detail)).toBe(`curl -g --compressed -X 'POST' 'https://a.example/?key=${MASK}' -H 'X-Note: it'\\''s' --data-raw 'a'\\''b'`)
    expect(curlOf({ ...detail, sent: { bytes: 0, text: '' } })).not.toContain('--data-raw')
    const { sent: _, ...unknown } = detail
    for (const partial of [unknown, { ...detail, sent: { bytes: 5 } }, { ...detail, sent: { text: 'a', bytes: 5, cut: true as const } }, { ...detail, requestHeaders: [['Content-Encoding', 'gzip']] as [string, string][] }]) expect(curlOf(partial)).toBeUndefined()
  })

  test('takes linear time to mask', () => {
    for (const text of ['-----BEGIN '.repeat(20_000), '-----BEGIN PRIVATE KEY-----'.repeat(8_000), '-----BEGIN A-----'.repeat(12_000), 'sk-'.repeat(70_000), 'Bearer '.repeat(30_000), `Bearer ${'a'.repeat(200_000)}`, '"'.repeat(200_000), '"a":'.repeat(50_000), '\\"'.repeat(100_000), 'a'.repeat(200_000), '&a.'.repeat(70_000), `"token":"${'\\'.repeat(200_000)}`, '/bot1'.repeat(40_000), '\\nsk-'.repeat(50_000), '\\nBearer '.repeat(20_000), '\\'.repeat(200_000), '\\"api_key\\":'.repeat(15_000), '\\"api_key\\":\\"'.repeat(15_000), `\\"api_key\\":\\"${'\\'.repeat(200_000)}`, `\\"api_key\\":\\"${'\\\\\\"'.repeat(50_000)}`,
      '\\nA_KEY='.repeat(25_000), `\\nA_KEY=${'\\'.repeat(200_000)}`, `${'\\'.repeat(200_000)}nA_KEY=x`, `\\nA_KEY=\\"${'\\'.repeat(200_000)}`, `\\nA_KEY=\\"${'\\\\\\"'.repeat(50_000)}`, `\\nA_KEY='${'a'.repeat(200_000)}`, '\\nA_KEY=\\"'.repeat(20_000), "\\nA_KEY='".repeat(20_000), `\\nA_KEY=${'&a'.repeat(100_000)}`, `\\nA_KEY=${'\\u0026'.repeat(33_000)}`, '\\n'.repeat(100_000), '\\n1: '.repeat(40_000), '\\u0026key='.repeat(20_000), `?key=${'\\/'.repeat(100_000)}`, `?key=${'\\'.repeat(200_000)}`,
      '"api_keys":['.repeat(17_000), `"api_keys":[${' '.repeat(200_000)}`, `"api_keys":[${'\\'.repeat(200_000)}`, `"api_keys":[${'\\n'.repeat(100_000)}`, `"api_keys":[${'"",'.repeat(66_000)}`, '\\"api_keys\\":[\\"'.repeat(11_000), 'gsk_'.repeat(50_000), 'xoxb-'.repeat(40_000), 'glpat-'.repeat(33_000), `glpat-${'.'.repeat(200_000)}`, `gsk_${'a'.repeat(200_000)}_`]) {
      const started = performance.now()
      expect(inside(text).received).toBeDefined()
      expect(performance.now() - started).toBeLessThan(1_000)
    }
  })
})

describe('the comparison with the system', () => {
  test('finds who came in and what Bun did not report, and looks only while someone wants it', async () => {
    const store = new Store()
    let looks = 0
    const out = { protocol: 'tcp', port: 443, incoming: false } as const
    let connections: Connection[] = [{ ...out, address: '10.0.0.2', localPort: 5 }, { ...out, address: '10.0.0.3', localPort: 6 }, { ...out, address: '10.0.0.9', port: 7, localPort: 80, incoming: true }]
    const poll = new Poll(async () => { looks++; return connections }, store, () => {}, 100)
    poll.known({ address: '::ffff:10.0.0.3', port: 443, localPort: 6 })
    await Bun.sleep(50)
    expect(looks).toBe(0)
    const stops = [poll.want(), poll.want()]
    // Not at the first look, because the report can still come.
    await until(() => looks === 1)
    expect(store.all().map(({ incoming }) => incoming)).toEqual([true])
    await until(() => looks > 3)
    expect(store.all()).toMatchObject([{ incoming: true, address: '10.0.0.9', port: 80, state: 'open' }, { unreported: true, address: '10.0.0.2', port: 443, state: 'open' }])
    // Bun reports this one a moment later.
    connections = [{ ...out, address: '10.0.0.4', localPort: 8 }]
    const now = looks
    await until(() => looks === now + 1)
    poll.known({ address: '10.0.0.4', port: 443, localPort: 8 })
    await until(() => looks > now + 3)
    expect(store.all().map(({ state }) => state)).toEqual(['done', 'done'])
    stops[0]!()
    const before = looks
    await until(() => looks > before)
    stops[1]!()
    await Bun.sleep(30)
    const after = looks
    await Bun.sleep(250)
    expect(looks).toBe(after)
  })
})

describe('new hosts', () => {
  test('are remembered over a restart only with the log on', () => {
    const directory = join(temp(), 'network')
    const make = (): Settings => new Settings(directory, () => {})
    const draft = (host: string): { protocol: 'https'; host: string } => ({ protocol: 'https', host })
    const one = make()
    expect([one.first(draft('a.example')), one.first(draft('a.example')), one.first(draft('localhost')), one.first({ protocol: 'tcp', address: '10.0.0.1', incoming: true })]).toEqual([true, false, false, false])
    expect(existsSync(directory)).toBe(false)
    one.set({ content: true })
    expect(one.content).toBe(false)
    one.set({ audit: true, content: true })
    one.first(draft('b.example'))
    one.flush()
    const two = make()
    expect([two.audit, two.content, two.first(draft('a.example')), two.first(draft('b.example')), two.first(draft('c.example'))]).toEqual([true, true, false, false, true])
    two.forget()
    two.first(draft('d.example'))
    two.set({ audit: false })
    // What waited to be written must not turn the log on again.
    two.flush()
    expect([make().audit, two.content, make().first(draft('a.example'))]).toEqual([false, false, true])
    if (process.platform !== 'win32') expect(statSync(join(directory, 'state.json')).mode & 0o777).toBe(0o600)
    writeFileSync(join(directory, 'state.json'), '{"audit":')
    expect(make().audit).toBe(false)
  })
})

describe('the memory', () => {
  test('keeps the latest, and tells the log about each one once', () => {
    const store = new Store(2)
    const settled: number[] = []
    store.onSettled(({ id }) => { settled.push(id) })
    const events = [1, 2, 3].map(port => store.open({ protocol: 'tcp', port }))
    expect(store.all().map(({ id }) => id)).toEqual([2, 3])
    for (const event of events) store.update(event, { state: 'done' })
    store.update(events[1]!, { state: 'failed' })
    expect(settled).toEqual([1, 2, 3])
    expect(store.all()[0]!.state).toBe('done')
  })

  test('a session has what its subagents do', () => {
    expect([belongsTo({ session: 'a' }, 'a'), belongsTo({ session: 'c', parents: ['b', 'a'] }, 'a'), belongsTo({ session: 'b' }, 'a'), belongsTo({}, 'a')]).toEqual([true, true, false, false])
  })
})

describe('for other plugins', () => {
  test('a session has its requests and those of its subagents, also from before a restart, read once', async () => {
    const store = new Store()
    const reads: unknown[] = []
    let log: NetworkEvent[] = [{ id: 1, at: 20, session: 's', protocol: 'https', state: 'open', status: 200 }, { id: 1, at: 10, session: 's', protocol: 'https', state: 'failed' }]
    const service = sessionEvents(store, { read: async (filter) => { reads.push(filter); return [...log] } }, async () => undefined, 100)
    const mine = store.open({ session: 's', protocol: 'https' })
    store.open({ session: 'child', parents: ['s'], protocol: 'https' })
    store.open({ session: 'other', protocol: 'https' })
    store.open({ protocol: 'tcp', incoming: true })
    // What was open when the engine stopped is not open any more.
    expect((await service.events('s')).map(({ at, session, state }) => [at < 100 ? at : 'now', session, state])).toEqual([[10, 's', 'failed'], [20, 's', 'done'], ['now', 's', 'open'], ['now', 'child', 'open']])
    expect([service.revision('s'), service.revision('child'), service.revision('nobody')]).toEqual([2, 1, 0])
    store.update(mine, { state: 'done' })
    expect(service.revision('s')).toBe(3)
    await service.events('s')
    expect(reads).toEqual([{ session: 's', before: 100, limit: 1_000 }])
    log = []
    service.forget()
    expect(await service.events('s')).toHaveLength(2)
    service.stop()
    store.open({ session: 's', protocol: 'https' })
    expect(service.revision('s')).toBe(3)
  })
})

describe('the log', () => {
  const event = (change: Partial<NetworkEvent> = {}): NetworkEvent => ({ id: 1, at: 5, protocol: 'https', host: 'example.com', port: 443, state: 'done', ...change })

  test('is for the user alone, and can be searched and cleared', async () => {
    const directory = join(temp(), 'network/audit')
    const audit = new Audit(directory, () => {})
    expect(await audit.read()).toEqual([])
    audit.add(event({ session: 'a', at: 1 }))
    audit.add(event({ session: 'b', parents: ['a'], at: 2, host: 'other.net' }))
    audit.add(event({ session: 'c', at: 3, host: undefined, address: '10.0.0.1', }))
    await audit.flush()
    const [name] = readdirSync(directory)
    if (process.platform !== 'win32') expect([statSync(directory).mode & 0o777, statSync(join(directory, name!)).mode & 0o777]).toEqual([0o700, 0o600])
    writeFileSync(join(directory, name!), '{"at":\nnull\n[]\n', { flag: 'a' })
    writeFileSync(join(directory, 'mine.txt'), 'x')
    const times = async (filter: Parameters<Audit['read']>[0]): Promise<number[]> => (await audit.read(filter)).map(({ at }) => at)
    expect([await times({}), await times({ session: 'a' }), await times({ text: 'OTHER' }), await times({ text: '10.0.0.1' }), await times({ limit: 1 }), await times({ before: 3, limit: 1 })]).toEqual([[3, 2, 1], [2, 1], [2], [3], [3], [2]])
    expect(await audit.read({ session: 'c' })).toEqual([{ id: 1, at: 3, session: 'c', protocol: 'https', address: '10.0.0.1', port: 443, state: 'done' }])
    expect([(await audit.find(1, 2))?.session, await audit.find(2, 2), await audit.find(1, 9)]).toEqual(['b', undefined, undefined])
    await audit.clear()
    expect(readdirSync(directory)).toEqual(['mine.txt'])
  })

  test('leaves out this computer before it counts, so that others are not pushed out', async () => {
    const audit = new Audit(join(temp(), 'audit'), () => {})
    audit.add(event({ at: 1 }))
    for (let at = 2; at < 10; at++) audit.add(event({ at, host: 'localhost', address: '127.0.0.1' }))
    expect((await audit.flush(), await audit.read({ limit: 3 })).map(({ at }) => at)).toEqual([9, 8, 7])
    expect((await audit.read({ limit: 3, local: false })).map(({ at }) => at)).toEqual([1])
  })

  test('drops what is too old or too much', async () => {
    const directory = temp()
    for (const day of ['2020-01-01.001', '2020-01-01.002']) writeFileSync(join(directory, `${day}.jsonl`), '{"at":1,"state":"done"}\n')
    const audit = new Audit(directory, () => {}, { days: 14, bytes: 1_000, fileBytes: 300 })
    for (let index = 0; index < 40; index++) {
      audit.add(event({ at: index }))
      await audit.flush()
    }
    const files = readdirSync(directory).sort()
    expect(files.some(name => name.startsWith('2020'))).toBe(false)
    expect(files.length).toBeGreaterThan(1)
    expect(files.reduce((sum, name) => sum + statSync(join(directory, name)).size, 0)).toBeLessThan(1_300)
    expect((await audit.read())[0]!.at).toBe(39)
  })

  test('says when it cannot write, and tries again', async () => {
    const parent = temp()
    writeFileSync(join(parent, 'audit'), 'in the way')
    const errors: (string | undefined)[] = []
    const audit = new Audit(join(parent, 'audit'), (error) => { errors.push(error) })
    audit.add(event())
    await audit.flush()
    expect(errors).toEqual([expect.stringMatching(/^E[A-Z]+$/u)])
  })
})

describe('what the page shows', () => {
  const event = (change: Partial<NetworkEvent> = {}): NetworkEvent => ({ id: 1, at: 1, protocol: 'https', host: 'a.example', port: 443, state: 'done', ...change })

  test('a message changes, adds or replaces events', () => {
    const status = { audit: false, content: false, sockets: true }
    const first = receive(new Map(), { reset: true, events: [event(), event({ id: 2 })], status })
    const second = receive(first, { events: [event({ state: 'failed' }), event({ id: 3 })], status })
    expect([...second.values()].map(({ id, state }) => [id, state])).toEqual([[1, 'failed'], [2, 'done'], [3, 'done']])
    expect(first.get(1)?.state).toBe('done')
    // Only the status changed, so nothing is drawn again.
    expect(receive(second, { events: [], status })).toBe(second)
    expect([...receive(second, { reset: true, events: [event({ id: 9 })], status }).keys()]).toEqual([9])
    const many = receive(second, { events: Array.from({ length: 5_000 }, (_, index) => event({ id: index + 10 })), status })
    expect([many.size, many.has(3), many.has(5_009)]).toEqual([5_000, false, true])
  })

  test('the port is left out where the protocol says it', () => {
    expect(targetOf(event())).toBe('a.example')
    expect(targetOf(event({ port: 8443 }))).toBe('a.example:8443')
    expect(targetOf(event({ protocol: 'tcp', host: undefined, address: '2001:db8::1' }))).toBe('[2001:db8::1]:443')
    // The port of one that came in is ours.
    expect(targetOf(event({ protocol: 'tcp', host: undefined, address: '10.0.0.9', port: 3080, incoming: true }))).toBe('10.0.0.9')
  })

  test('a name that only pretends to be this computer is not hidden', () => {
    for (const local of [{ host: 'localhost' }, { address: '127.0.0.1' }, { address: '::1' }, { address: '::ffff:127.0.0.1' }, { host: 'x.localhost' }, { host: 'a.example', address: '127.0.0.1' }]) expect([local, isLocal(local)]).toEqual([local, true])
    for (const remote of [{ host: 'localhost', address: '203.0.113.1' }, { host: 'localhost.example' }, { host: '127.example' }, { address: '10.0.0.1' }, { address: '::12' }, {}]) expect([remote, isLocal(remote)]).toEqual([remote, false])
  })

  test('the filter looks at host and addresses', () => {
    const one = event({ addresses: ['203.0.113.9'] })
    for (const text of ['', ' EXAMPLE ', '113.9']) expect(matches(one, { text, local: false })).toBe(true)
    expect(matches(one, { text: 'https', local: false })).toBe(false)
    expect(matches(event({ host: 'localhost' }), { text: '', local: false })).toBe(false)
    expect(matches(event({ host: 'localhost' }), { text: '', local: true })).toBe(true)
    const both = [event(), event({ host: 'localhost' }), event({ address: '127.0.0.1' })]
    expect([{ text: '', local: false }, { text: '127', local: false }, { text: '', local: true }].map(filter => hiddenIn(both, filter))).toEqual([2, 1, 0])
  })

  test('a new host, someone who came in and what was not reported are unusual', () => {
    expect([event(), event({ first: true }), event({ incoming: true }), event({ unreported: true })].map(isUnusual)).toEqual([false, true, true, true])
  })

  test('lookups are counted by name, and only real ones', () => {
    expect(lookups([
      event({ at: 1, addresses: ['203.0.113.1'] }), event({ at: 2 }), event({ at: 3, addresses: ['203.0.113.2', '203.0.113.1'] }),
      event({ at: 4, host: 'gone.example', state: 'failed', error: 'ENOTFOUND' }), event({ at: 5, host: 'busy.example', state: 'failed', error: 'ECONNREFUSED' }),
      event({ at: 6, host: undefined, address: '203.0.113.7' }),
    ])).toEqual([
      { name: 'gone.example', addresses: [], count: 1, failed: 1, last: 4, error: 'ENOTFOUND' },
      { name: 'a.example', addresses: ['203.0.113.1', '203.0.113.2'], count: 2, failed: 0, last: 3 },
    ])
  })

  test('says how it went, how long it took and whose it is', () => {
    expect([event({ state: 'open' }), event({ state: 'open', status: 200 }), event({ status: 200 }), event({ status: 404 }), event({ state: 'failed', error: 'ECONNREFUSED' }), event()].map((each) => outcomeOf(each))).toEqual([
      { text: 'open', tone: 'open' }, { text: '200, open', tone: 'open' }, { text: '200', tone: 'done' }, { text: '404', tone: 'failed' }, { text: 'ECONNREFUSED', tone: 'failed' }, { text: 'closed', tone: 'done' },
    ])
    expect([12, 1_500, 120_000, 3_720_000].map((each) => duration(each))).toEqual(['12 ms', '1.5 s', '2 min', '1 h 2 min'])
    expect([12, 1_536, 3_145_728].map((each) => size(each))).toEqual(['12 bytes', '1.5 KB', '3.0 MB'])
    const title = (id: string): string | undefined => ({ boss: 'Fix the login' })[id]
    expect([event(), event({ session: 'boss' }), event({ session: 'x' }), event({ session: 'x', parents: ['y', 'boss'] })].map(one => ownerOf(one, title))).toEqual(['No session', 'Fix the login', 'x', 'Subagent of Fix the login'])
  })
})

describe('in the real engine', () => {
  interface Page { stream(session?: string): Promise<{ events: Map<number, NetworkEvent>; status(): StreamMessage['status']; close(): void }>; ask(path: string, init?: RequestInit): Promise<Response>; url: string; stderr(): string }

  async function start(env: Record<string, string | undefined>, scenarios: Record<string, Scenario>, use: (page: Page, finished: () => Promise<void>) => Promise<void>): Promise<void> {
    const { args } = scripted(env, scenarios)
    const app = launch({ env, args })
    try {
      await app.until('dsh web: http')
      const address = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const login = await fetch(address, { redirect: 'manual' })
      const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const ask: Page['ask'] = (path, init = {}) => fetch(new URL(path, address), { ...init, headers: { cookie, ...init.headers as Record<string, string> } })
      const stream: Page['stream'] = async (session) => {
        const stop = new AbortController()
        const response = await ask(session ? `${STREAM_ROUTE}?session=${session}` : STREAM_ROUTE, { signal: stop.signal })
        expect(response.headers.get('content-type')).toBe('text/event-stream')
        const events = new Map<number, NetworkEvent>()
        let status: StreamMessage['status']
        void (async () => {
          let text = ''
          const decoder = new TextDecoder()
          for await (const chunk of response.body!) {
            text += decoder.decode(chunk, { stream: true })
            for (let end; (end = text.indexOf('\n\n')) >= 0; text = text.slice(end + 2)) {
              if (!text.startsWith('data: ')) continue
              const message = JSON.parse(text.slice(6, end)) as StreamMessage
              if (message.reset) events.clear()
              for (const event of message.events) events.set(event.id, event)
              status = message.status
            }
          }
        })().catch(() => {})
        await until(() => status !== undefined)
        return { events, status: () => status, close: () => { stop.abort() } }
      }
      await use({ stream, ask, url: address, stderr: app.stderr }, () => app.until('scripted agents finished'))
    } finally {
      await app.stop()
    }
    expect(app.stderr()).not.toMatch(/^bundsh-/mu)
    expect(app.stderr()).not.toContain('network:')
  }

  const json = (body: unknown, type = 'application/json'): RequestInit => ({ method: 'POST', headers: { 'content-type': type }, body: JSON.stringify(body) })
  const fetches = (path: string): Scenario => ({ cwd: temp(), approve: true, steps: [{ call: ['web_fetch', { url: `${url}${path}` }] }, { say: 'ok' }] })
  const list = (events: Map<number, NetworkEvent>): NetworkEvent[] => [...events.values()]

  test.concurrent('shows each session its own requests, what is inside, and nothing of the programs that it starts', async () => {
    const env = freshEnv()
    await start(env, {
      one: fetches('/page?api_key=SECRET-QUERY'),
      two: { cwd: temp(), steps: [{ call: ['bash', { command: `curl -s ${url}/curl; sleep 3; true`, description: 'Wait' }] }, { say: 'ok' }] },
    }, async ({ stream, ask }, finished) => {
      const [all, one, two] = await Promise.all([stream(), stream('scripted-one'), stream('scripted-two')])
      await finished()
      const request = await until(() => list(one.events).find(({ port, state }) => port === server.port && state === 'done'))
      expect(request).toMatchObject({ session: 'scripted-one', protocol: 'http', method: 'GET', host: 'localhost', status: 200 })
      expect(new Set(list(one.events).map(({ session }) => session))).toEqual(new Set(['scripted-one']))
      expect(list(two.events).filter(({ port }) => port === server.port)).toEqual([])
      expect(list(all.events).filter(({ port }) => port === server.port).map(({ id }) => id)).toEqual([request.id])
      // The page itself, which is this test.
      expect(list(all.events).some(({ incoming }) => incoming)).toBe(true)
      expect(list(all.events).filter(({ unreported }) => unreported)).toEqual([])
      const detail = await (await ask(`${DETAIL_ROUTE}?id=${request.id}&at=${request.at}`)).json() as Detail
      expect(detail).toMatchObject({ method: 'GET', url: `${url}/page?api_key=${MASK}`, received: { text: '<p>hello</p>' } })
      expect((await ask(`${DETAIL_ROUTE}?id=${request.id}&at=1`)).status).toBe(404)
      expect(JSON.stringify([detail, ...list(all.events)])).not.toContain('SECRET')
      expect(all.status()).toEqual({ audit: false, content: false, sockets: true })
    })
    // Nothing is saved before the user asks for it.
    expect(existsSync(join(env.BUNDSH_HOME as string, 'network'))).toBe(false)
  }, 60_000)

  test.concurrent('a session has the connections of its subagents', async () => {
    await start(freshEnv(), {
      boss: { cwd: temp(), approve: true, steps: [{ call: ['subagent', { description: 'Look', prompt: 'Look' }] }, { say: 'ok' }], child: [{ call: ['web_fetch', { url: `${url}/child` }] }, { say: 'done' }] },
    }, async ({ stream }, finished) => {
      const boss = await stream('scripted-boss')
      await finished()
      const event = await until(() => list(boss.events).find(({ port }) => port === server.port))
      expect(event.parents).toEqual(['scripted-boss'])
      expect(event.session).not.toBe('scripted-boss')
    })
  }, 60_000)

  test.concurrent('keeps a log after the user turned it on, also over a restart, and only for the user', async () => {
    const env = freshEnv()
    const directory = join(env.BUNDSH_HOME as string, 'network/audit')
    mkdirSync(env.BUNDSH_HOME as string, { recursive: true })
    await start(env, {}, async ({ ask, url: address, stream }) => {
      for (const [path, init] of [[STREAM_ROUTE, {}], [AUDIT_ROUTE, {}], [`${DETAIL_ROUTE}?id=1&at=1`, {}], [SETTINGS_ROUTE, json({ audit: true })], [CLEAR_ROUTE, json({})]] as const) {
        expect([401, 403]).toContain((await fetch(new URL(path, address), init)).status)
      }
      expect((await ask(SETTINGS_ROUTE, json({ audit: true }, 'text/plain'))).status).toBe(415)
      for (const wrong of [{}, { audit: 1 }, { audit: true, content: 1 }, { content: true }, null]) expect((await ask(SETTINGS_ROUTE, json(wrong))).status).toBe(400)
      const page = await stream()
      expect(await (await ask(SETTINGS_ROUTE, json({ audit: true }))).json()).toMatchObject({ audit: true })
      await until(() => page.status().audit)
    })
    await start(env, { one: fetches('/SECRET?SECRET=1') }, async ({ ask }, finished) => {
      await finished()
      const entry = await until(async () => (await (await ask(`${AUDIT_ROUTE}?session=scripted-one`)).json() as { entries: NetworkEvent[] }).entries.find(({ port }) => port === server.port))
      // Only the list, until the user wants more.
      expect(existsSync(join(directory, '../content'))).toBe(false)
      expect(entry).toMatchObject({ session: 'scripted-one', host: 'localhost', state: 'done', status: 200 })
      for (const more of ['', '&export=1']) expect(await (await ask(`${AUDIT_ROUTE}?local=0${more}`)).text()).not.toContain('localhost')
      const exported = await ask(`${AUDIT_ROUTE}?export=1&text=localhost`)
      expect(exported.headers.get('content-disposition')).toContain('attachment')
      expect((await exported.text()).trim().split('\n').map(line => JSON.parse(line) as NetworkEvent)).toContainEqual(entry)
      expect(readdirSync(directory).map(name => readFileSync(join(directory, name), 'utf8')).join('')).not.toContain('SECRET')
      expect((await ask(CLEAR_ROUTE, json({}))).status).toBe(200)
      expect(readdirSync(directory)).toEqual([])
      expect(await (await ask(SETTINGS_ROUTE, json({ content: true }))).json()).toMatchObject({ audit: true, content: true })
    })
    let saved: NetworkEvent | undefined
    await start(env, { two: fetches('/page?api_key=SECRET-QUERY') }, async ({ ask }, finished) => {
      await finished()
      saved = await until(async () => (await (await ask(AUDIT_ROUTE)).json() as { entries: NetworkEvent[] }).entries.find(({ port }) => port === server.port))
    })
    // After a restart it can only come from the file.
    await start(env, {}, async ({ ask }) => {
      const detail = await (await ask(`${DETAIL_ROUTE}?id=${saved!.id}&at=${saved!.at}`)).json() as Detail
      expect(detail).toMatchObject({ url: `${url}/page?api_key=${MASK}`, received: { text: '<p>hello</p>' } })
      const contents = join(directory, '../content')
      const files = readdirSync(contents)
      expect(files).toHaveLength(1)
      if (process.platform !== 'win32') expect(statSync(join(contents, files[0]!)).mode & 0o777).toBe(0o600)
      expect(readFileSync(join(contents, files[0]!), 'utf8')).not.toContain('SECRET')
      expect((await ask(CLEAR_ROUTE, json({}))).status).toBe(200)
      expect(readdirSync(contents)).toEqual([])
    })
  }, 90_000)

  test.concurrent('contacts nobody by itself', async () => {
    const env = freshEnv()
    for (const other of ['browser', 'pet']) await bundsh(env, 'plugin', 'disable', other)
    await start(env, {}, async ({ stream }) => {
      const page = await stream()
      await Bun.sleep(2_500)
      const local = (event: NetworkEvent): boolean => event.host === 'localhost' || /^(?:127\.|::1$)/u.test(event.address ?? event.host ?? '')
      expect(list(page.events).filter(event => !local(event))).toEqual([])
    })
  }, 60_000)

  test.concurrent('serves the browser half', async () => {
    await open(freshEnv(), async (page, get) => {
      const address = /"id":"@bundsh\/network","url":"([^"]+)"/u.exec(page)?.[1]
      expect(address).toBeDefined()
      const served = await (await get(`/${address}`)).text()
      expect(served.startsWith(readFileSync(join(lib, 'client.js'), 'utf8').trimEnd().slice(0, 1_000))).toBe(true)
    })
  }, 60_000)

  test.concurrent('lib is up to date', async () => {
    const out = temp()
    await buildClient(out)
    expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
    // Not toEqual: its message would hold both files.
    for (const name of readdirSync(lib)) expect([name, readFileSync(join(out, name), 'utf8') === readFileSync(join(lib, name), 'utf8')]).toEqual([name, true])
  }, 60_000)
})
