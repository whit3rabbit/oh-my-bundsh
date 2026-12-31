/**
 * Test plugin: stands in for the internet, runs `config.steps` against subscriptions, and writes what was sent and
 * answered to `config.output`. Nothing leaves the computer.
 */
import { writeFileSync } from 'node:fs'
import { credentialKey } from '@deepseek-ai/dsh-credentials'

export const name = 'subscription'
export const inject = ['llm', 'credentials']

const sse = text => new Response([
  { id: '1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: { role: 'assistant', content: text } }] },
  { id: '1', object: 'chat.completion.chunk', choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] },
].map(chunk => `data: ${JSON.stringify(chunk)}\n\n`).join('') + 'data: [DONE]\n\n', { headers: { 'content-type': 'text/event-stream' } })

export function apply(ctx, { steps, output }) {
  const sent = []
  let renewal = {}
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init)
    const { url, headers } = request
    const body = await request.text()
    sent.push({ url, authorization: headers.get('authorization'), title: headers.get('x-title'), referer: headers.get('http-referer'), body: url.includes('/auth/') ? body : '' })
    if (!url.endsWith('/auth/refresh')) return sse('Hello')
    await new Promise(done => setTimeout(done, renewal.wait ?? 0))
    return renewal.refuse
      ? Response.json({ error: 'invalid_grant' }, { status: 400 })
      : Response.json({ data: { accessToken: 'renewed', refreshToken: 'second', expiresAt: new Date(Date.now() + 3_600_000).toISOString() } })
  }

  async function ask({ provider, model, stopAfter }) {
    const signal = stopAfter === undefined ? undefined : AbortSignal.timeout(stopAfter)
    let end
    for await (const chunk of ctx.llm.stream({ provider, model, messages: [{ role: 'user', content: [{ type: 'text', text: 'Hi' }] }], signal })) {
      if (chunk.type === 'finish') end = chunk
    }
    return { end: end?.reason?.kind, failure: end?.reason?.failure?.message }
  }

  async function run() {
    await ctx.get('loader')?.await()
    const answers = []
    for (const step of steps) {
      const from = sent.length
      const key = credentialKey('bundsh-providers', step.of ?? 'cline')
      if (step.renewal) renewal = step.renewal
      if (step.store) await ctx.credentials.modifyRecord(key, async () => ({ kind: 'grant', payload: { ...step.store, ...(step.store.expiresIn === undefined ? {} : { expiresAt: Date.now() + step.store.expiresIn }), expiresIn: 0 } }))
      if (step.forget) await ctx.credentials.deleteRecord(key)
      if (step.wait) await new Promise(done => setTimeout(done, step.wait))
      const results = step.ask ? await Promise.all(Array.from({ length: step.times ?? 1 }, () => ask(step.ask))) : []
      answers.push({ results, sent: sent.slice(from), stored: (await ctx.credentials.readRecord(key))?.payload })
    }
    return answers
  }
  void run().catch(error => ({ error: String(error?.stack ?? error) })).then((result) => {
    writeFileSync(output, JSON.stringify(result))
    process.stderr.write('subscription written\n')
  })
}
