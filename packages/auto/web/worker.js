// Runs the model for bundsh. It reports a number for each call. What that number means is decided in the engine.
import { extend } from './extend.js'
import { fit } from './fit.js'

const BASE = new URL('./model/', import.meta.url).href
const LIMITS = [512, 1024, 2048]
/** The longest input may take this long. A slower GPU reads less history. */
const FAST_ENOUGH = 1000
/** The engine has given up on a call by then. */
const STALE = 3000

let page
let gate
let loading = false
let queue = Promise.resolve()

const post = (name, body) => fetch(new URL(`./${name}`, import.meta.url), {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ page, ...body }),
}).catch(() => {})

async function read(name) {
  const response = await fetch(BASE + name)
  if (!response.ok) throw Error(`${name}: HTTP ${response.status}`)
  return response
}

async function open() {
  const adapter = await navigator.gpu?.requestAdapter()
  if (!adapter) throw Error('This browser has no WebGPU')
  if (!adapter.features.has('shader-f16')) throw Error('This GPU lacks shader-f16')
  const [ort, { Tokenizer }, { expand }] = await Promise.all(['ort.webgpu.min.mjs', 'tokenizers.min.mjs', 'decode.mjs'].map(name => import(BASE + name)))
  ort.env.wasm.numThreads = 1
  ort.env.wasm.wasmPaths = BASE
  const [spec, words, config] = await Promise.all(['lab.json', 'tokenizer.json', 'tokenizer_config.json'].map(async name => (await read(name)).json()))
  const tokenizer = new Tokenizer(words, config)
  const graph = extend(expand(new Uint8Array(await (await read('weights.bin')).arrayBuffer()), spec.meta), LIMITS.at(-1))
  const session = await ort.InferenceSession.create(graph, { executionProviders: ['webgpu'], graphOptimizationLevel: 'disabled' })
  const score = async (ids) => {
    const input = new ort.Tensor('int32', Int32Array.from(ids), [1, ids.length])
    let logits
    try {
      ;({ logits } = await session.run({ input_ids: input }))
      const [approve, deny] = logits.data
      const p = 1 / (1 + Math.exp(approve - deny))
      if (!Number.isFinite(p)) throw Error('The GPU returned no number')
      return p
    } finally {
      logits?.dispose()
      input.dispose()
    }
  }
  try {
    // A driver can compute wrong numbers without an error, so known answers come first.
    for (const { ids, p } of spec.cases.slice(0, 12)) {
      if ((await score(ids) >= 0.5) !== (p >= 0.5)) throw Error('This GPU does not give the expected answers')
    }
    let limit = 0
    let ms = 0
    for (const length of LIMITS) {
      const ids = Array.from({ length }, (_, index) => 100 + index % 1000)
      // The first run of a length also prepares the GPU for it.
      await score(ids)
      const started = performance.now()
      await score(ids)
      const took = performance.now() - started
      if (took > FAST_ENOUGH) break
      limit = length
      ms = took
    }
    if (limit === 0) throw Error('This GPU is too slow')
    return { limit, ms, score, encode: text => tokenizer.encode(text).ids, close: () => session.release() }
  } catch (error) {
    await session.release().catch(() => {})
    throw error
  }
}

let wanted = false

async function load() {
  if (loading) return
  loading = true
  try {
    const opened = gate ?? await open()
    if (!wanted) {
      if (opened === gate) gate = undefined
      await opened.close()
      return
    }
    gate = opened
    await post('ready', { limit: gate.limit, ms: gate.ms })
  } catch (error) {
    if (wanted) await post('ready', { error: String(error?.message ?? error) })
  } finally { loading = false }
}

async function unload() {
  if (wanted) return
  const old = gate
  gate = undefined
  await old?.close()
}

async function answer({ id, input }, arrived) {
  if (!gate || performance.now() - arrived > STALE) return
  let fitted
  try { fitted = fit(gate.encode, input, gate.limit) } catch { return post('score', { id }) }
  const { ids, complete, cut } = fitted
  try {
    await post('score', { id, p: await gate.score(ids), complete, cut })
  } catch {
    // The GPU was reset, for example after sleep. The engine treats this call as unscored.
    await post('score', { id })
    restart()
  }
}

/** The page starts a new worker. This one may hold a GPU that never answers again. */
const restart = () => postMessage('restart')

/** One thing at a time: loading, scoring and letting go of the model never overlap. */
const enqueue = (task) => { queue = queue.then(task).catch(error => console.warn('bundsh auto:', error)) }

function connect() {
  const events = new EventSource(new URL('./jobs', import.meta.url))
  const on = (name, act) => events.addEventListener(name, event => act(JSON.parse(event.data)))
  on('hello', (data) => { page = data.page })
  on('load', () => { wanted = true; enqueue(load) })
  on('unload', () => { wanted = false; enqueue(unload) })
  on('restart', restart)
  on('score', (job) => { const arrived = performance.now(); enqueue(() => answer(job, arrived)) })
  // The browser reconnects by itself after a lost connection, but not after a refusal.
  events.onerror = () => { if (events.readyState === EventSource.CLOSED) setTimeout(connect, 5000) }
}

// Each open tab has such a worker, but only the one that holds the lock connects, so the model is in memory once.
navigator.locks.request('bundsh-auto', () => {
  connect()
  return new Promise(() => {})
})
