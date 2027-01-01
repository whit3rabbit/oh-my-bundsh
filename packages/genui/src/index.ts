/**
 * @bundsh/genui: lets the model answer with cards. This half teaches the model how, on demand, and hands the page the
 * WebAssembly module of genui. `src/client` draws the cards.
 */
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import type { Context } from '@deepseek-ai/cordis'
import type { SkillCandidate } from '@deepseek-ai/dsh-skill'
import { WASM_ROUTE } from './shared.ts'

export const name = 'bundsh-genui'
export const inject = ['skills']

interface ApiRouteHost {
  fetch: {
    register(route: {
      path: string
      methods: readonly string[]
      requestBody: 'buffered'
      fetch: (request: Request) => Promise<Response>
    }): () => void
  }
}

/** The engine's rank for skills that come with a package, so that a user's own skill of the same name wins. */
const BUNDLED_RANK = 600

export async function readSkill(): Promise<{ name: string; description: string; content: string }> {
  const text = (await readFile(new URL('../skill.md', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
  const [, name, description, content] = /^---\nname: (.+)\ndescription: (.+)\n---\n\n([\s\S]+)$/u.exec(text) ?? []
  if (name === undefined || description === undefined || content === undefined) throw new Error('skill.md does not start with a name and a description.')
  return { name, description, content }
}

export async function apply(ctx: Context): Promise<void> {
  const { content, ...skill } = await readSkill()
  const summary = { ...skill, invocation: { modelInvocable: true, userInvocable: true }, provider: name, source: 'bundled' as const }
  const candidate: SkillCandidate = { ...summary, rank: BUNDLED_RANK, locator: skill.name }
  // The model sees one line. It loads the rest when it wants to draw something.
  ctx.effect(() => ctx.skills.registerProvider(() => ({
    name,
    list: async () => [candidate],
    get: async () => ({ ...summary, content }),
  })), 'bundsh-genui: skill')

  // `connection.fetch` lets only the signed-in owner in. A profile without a Web UI has none.
  ctx.inject(['connection' as never], (scope) => {
    const { connection } = scope as Context & { connection: ApiRouteHost }
    let cachedWasm: Promise<{ bytes: Uint8Array<ArrayBuffer>; etag: string }> | undefined
    const loadWasm = () => {
      cachedWasm ??= readFile(new URL('./vendor/genui_ffi.wasm', import.meta.url)).then((buf) => {
        const bytes = new Uint8Array(buf)
        const etag = `"${createHash('sha256').update(bytes).digest('hex')}"`
        return { bytes, etag }
      }).catch((error) => {
        cachedWasm = undefined
        throw error
      })
      return cachedWasm
    }
    scope.effect(() => connection.fetch.register({
      path: WASM_ROUTE,
      methods: ['GET'],
      requestBody: 'buffered',
      fetch: async (request) => {
        const { bytes, etag } = await loadWasm()
        if (request.headers.get('if-none-match') === etag) {
          return new Response(null, { status: 304, headers: { etag, 'cache-control': 'no-cache' } })
        }
        return new Response(bytes, {
          headers: { 'content-type': 'application/wasm', 'cache-control': 'no-cache', etag },
        })
      },
    }), 'bundsh-genui: module')
  })
}
