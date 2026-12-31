/**
 * Ask every hosted address in `packages/providers/src/catalog.ts` whether it exists. Run by hand, never by the tests: it
 * contacts hundreds of companies, or only the providers that you name. It sends no key, so a pass means that the endpoint
 * is there, not that a chat works.
 */
import { catalog } from '../packages/providers/src/catalog.ts'
import type { Offer } from '../packages/providers/src/types.ts'

const PATHS = {
  'openai-completions': '/chat/completions',
  'openai-responses': '/responses',
  'anthropic-messages': '/v1/messages',
  'google-generative-ai': '/models',
}

/** The status, or why there was none. Some services look for the model before the key; their 404 about it counts as a refusal. */
async function status(url: string, init: RequestInit = {}): Promise<number | string> {
  try {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'agent-client/1.0', ...init.headers } })
    const body = await response.text()
    return response.status === 404 && init.method === 'POST' && /^\s*\{.*model/isu.test(body) ? 401 : response.status
  } catch (error) {
    return error instanceof Error ? (error as Error & { code?: string }).code ?? error.name : String(error)
  }
}

const REQUEST = { method: 'POST', body: JSON.stringify({ model: 'check', messages: [], input: [] }), headers: { 'content-type': 'application/json' } }

/** Without a key an endpoint that exists refuses the request. 404 and 405 mean that the path is wrong, 5xx and no answer that it is down. */
const refused = (answer: number | string): boolean => typeof answer === 'number' && answer < 500 && answer !== 404 && answer !== 405

async function check({ provider, api, baseURL, keyURL, keyless, group }: Offer): Promise<string[]> {
  const problems: string[] = []
  const notes: string[] = []
  if (api && baseURL && group !== 'local' && !baseURL.includes('127.0.0.1')) {
    let chat = await status(baseURL + PATHS[api], REQUEST)
    // Some edge authorizers (e.g. Amazon Nova) return 500 without an Authorization header and 403 with an invalid one.
    if (chat === 500) {
      chat = await status(baseURL + PATHS[api], { ...REQUEST, headers: { ...REQUEST.headers, authorization: 'Bearer invalid-check' } })
    }
    if (!refused(chat)) problems.push(`${baseURL}${PATHS[api]} answered ${chat}`)
    const models = await status(`${baseURL}${api === 'anthropic-messages' ? '/v1' : ''}/models`)
    // Only Fetch models depends on this one, and model ids can be typed.
    if (!refused(models)) notes.push(`no model list: ${models}`)
    // A free offer can end without notice, and then the entry must ask for a key again.
    if (keyless) {
      const list = await fetch(`${baseURL}/models`, { signal: AbortSignal.timeout(15_000) }).then(response => response.text(), String)
      if (!/"id":\s*"[^"]*free"/u.test(list)) problems.push(`${baseURL}/models lists no free model`)
    }
  }
  if (keyURL) {
    const page = await status(keyURL)
    // Many sites refuse a client that is not a browser, which still shows that the page's host is right.
    if (typeof page === 'string' || page === 404 || page === 410) problems.push(`${keyURL} answered ${page}`)
  }
  return [...problems.map(text => `FAIL ${provider}: ${text}`), ...notes.map(text => `note ${provider}: ${text}`)]
}

const named = process.argv.slice(2)
const chosen = named.length === 0 ? catalog : named.map((id) => {
  const offer = catalog.find(({ provider }) => provider === id)
  if (offer === undefined) throw new Error(`There is no provider ${id}`)
  return offer
})
const queue = [...chosen]
const lines: string[] = []
await Promise.all(Array.from({ length: 12 }, async () => {
  for (let offer = queue.shift(); offer; offer = queue.shift()) lines.push(...await check(offer))
}))
console.log(lines.sort().join('\n'))
const failures = lines.filter(line => line.startsWith('FAIL')).length
console.log(`${chosen.length} providers, ${failures} problems`)
process.exitCode = failures ? 1 : 0
