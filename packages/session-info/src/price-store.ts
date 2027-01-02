/** The prices in use: the list that ships with bundsh or a newer one that the user fetched, and the user's own prices. */
import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { mkdir, rename, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { factsIn, isList, isRate, priceIn, providerIn, readList, type PriceList, type Rates, type Row } from './prices.ts'
import type { About, ModelListService, OwnPrice, Price, PriceStatus } from './shared.ts'

const SOURCE = 'https://models.dev/api.json'
/** It is 7.5 MB today. */
const MAX_BYTES = 40_000_000
const TIMEOUT_MS = 60_000
const DAY_MS = 86_400_000
/** After a failure, looking at a session does not try again at once. */
const RETRY_MS = 3_600_000
const MAX_OWN = 1_000
const MAX_NAME = 300

const read = (path: string): unknown => {
  try { return JSON.parse(readFileSync(path, 'utf8')) } catch { return undefined }
}
const isObject = (value: unknown): value is Record<string, unknown> => value !== null && typeof value === 'object' && !Array.isArray(value)

/** A price that the user typed, or nothing when it is none. */
export function ownPrice(value: unknown): OwnPrice | undefined {
  if (!isObject(value)) return undefined
  const { input, output, cacheRead = null, cacheWrite = null } = value
  if (!isRate(input) || !isRate(output) || !(cacheRead === null || isRate(cacheRead)) || !(cacheWrite === null || isRate(cacheWrite))) return undefined
  return { input, output, cacheRead, cacheWrite }
}

/** The body as text, or an error once it is larger than allowed: what a server says about its length is not proof. */
async function textOf(response: Response): Promise<string> {
  const decoder = new TextDecoder()
  let text = ''
  let size = 0
  for await (const chunk of response.body ?? []) {
    size += chunk.byteLength
    if (size > MAX_BYTES) throw new Error('The price list is too large.')
    text += decoder.decode(chunk, { stream: true })
  }
  return text + decoder.decode()
}

export class PriceStore implements ModelListService {
  #list: PriceList | undefined
  #fetched = false
  #at = 0
  #auto = false
  #own = new Map<string, OwnPrice>()
  #tried = 0
  #version = 0
  #error: string | undefined
  #running: Promise<void> | undefined
  readonly #stop = new AbortController()

  constructor(private readonly directory: string, private readonly source = SOURCE, private readonly now: () => number = Date.now) {
    const saved = read(join(directory, 'settings.json'))
    if (!isObject(saved)) return
    this.#auto = saved.auto === true
    if (typeof saved.fetchedAt === 'number') this.#at = saved.fetchedAt
    if (isObject(saved.own)) {
      for (const [model, value] of Object.entries(saved.own)) {
        const price = ownPrice(value)
        if (price !== undefined) this.#own.set(model, price)
      }
    }
  }

  /** Read when the first session is looked at, because most starts never need it. */
  get #prices(): PriceList {
    if (this.#list !== undefined) return this.#list
    const bundled = read(join(import.meta.dir, '../prices.json')) as PriceList
    const newer = this.#at > 0 ? read(join(this.directory, 'list.json')) : undefined
    // A new bundsh may bring a list that is newer than the last one fetched.
    this.#fetched = isList(newer) && newer.date >= bundled.date
    // One that an older bundsh fetched does not say what the models can do.
    return this.#list = this.#fetched ? { facts: bundled.facts, ...newer as PriceList } : bundled
  }

  get date(): string { return this.#prices.date }
  get version(): number { return this.#version }

  price(provider: string, model: string, address: string | undefined): Price | undefined {
    const own = this.#own.get(`${provider}/${model}`)
    return own === undefined ? priceIn(this.#prices, provider, address, model) : { ...own, larger: [], from: 'own' }
  }

  about(provider: string, address: string | undefined, models: readonly string[]): Record<string, About> {
    const list = this.#prices
    const providerId = providerIn(list, provider, address)
    const providerModels = providerId === undefined ? undefined : list.providers[providerId]?.models
    const found: Record<string, About> = {}
    for (const model of models) {
      const own = this.#own.get(`${provider}/${model}`)
      let price: Price | undefined
      if (own !== undefined) {
        price = { ...own, larger: [], from: 'own' }
      }
      else if (providerModels !== undefined && Object.hasOwn(providerModels, model)) {
        const row = providerModels[model]
        if (Array.isArray(row)) {
          const [input, output, cacheRead, cacheWrite, larger] = row as Row
          const named = (r: Rates) => ({ input: r[0], output: r[1], cacheRead: r[2], cacheWrite: r[3] })
          price = { ...named([input, output, cacheRead, cacheWrite]), larger: (larger ?? []).map(([size, ...rates]) => ({ size, ...named(rates) })), from: 'list' }
        }
      }
      const facts = factsIn(list, model)
      if (price === undefined && facts === undefined) continue
      found[model] = { ...(price === undefined ? {} : { price: { input: price.input, output: price.output } }), ...(facts === undefined ? {} : { facts }) }
    }
    return found
  }

  status(): PriceStatus {
    const { date, providers } = this.#prices
    return {
      date, fetched: this.#fetched, auto: this.#auto, busy: this.#running !== undefined, error: this.#error ?? null,
      models: Object.values(providers).reduce((sum, { models }) => sum + Object.keys(models).length, 0),
      own: [...this.#own].map(([model, price]) => ({ model, ...price })).sort((a, b) => a.model < b.model ? -1 : 1),
    }
  }

  setAuto(auto: boolean): void {
    this.#write({ auto })
    this.#auto = auto
  }

  /** Sets the user's price of `provider/model`, or takes it away. Says whether it could. */
  setOwn(model: string, price: OwnPrice | undefined): boolean {
    const own = new Map(this.#own)
    if (price === undefined) own.delete(model)
    else own.set(model, price)
    if (!/^[^/\s][^/]*\/\S/u.test(model) || model.length > MAX_NAME || own.size > MAX_OWN) return false
    this.#write({ own })
    this.#own = own
    this.#version += 1
    return true
  }

  /** The user looks at a session. Fetches a list only when they asked for that, and theirs is older than a day. */
  looked(): void {
    const now = this.now()
    if (this.#auto && now - this.#at > DAY_MS && now - this.#tried > RETRY_MS) void this.update()
  }

  async refresh(): Promise<void> {
    const now = this.now()
    if (now - Math.max(this.#at, Date.parse(this.date)) > DAY_MS && now - this.#tried > RETRY_MS) await this.update()
  }

  /** Fetches the list. It sends nothing about the user. A failure stays in the status, and the old list in use. */
  update(): Promise<void> {
    return this.#running ??= this.#update().then(
      () => { this.#error = undefined },
      (error: unknown) => { if (!this.#stop.signal.aborted) this.#error = error instanceof Error ? error.message : String(error) },
    ).finally(() => { this.#running = undefined })
  }

  stop(): void { this.#stop.abort() }

  async #update(): Promise<void> {
    this.#tried = this.now()
    // Its address is fixed, and so is where it may lead.
    const response = await fetch(this.source, { redirect: 'error', credentials: 'omit', signal: AbortSignal.any([this.#stop.signal, AbortSignal.timeout(TIMEOUT_MS)]) })
    if (!response.ok) throw new Error(`models.dev answered ${response.status}.`)
    const now = this.now()
    const list = readList(JSON.parse(await textOf(response)), new Date(now).toISOString().slice(0, 10))
    if (!isList(list)) throw new Error('models.dev sent no prices.')
    await this.#saveAsync('list.json', list)
    this.#write({ fetchedAt: now })
    this.#at = now
    this.#list = list
    this.#fetched = true
    this.#version += 1
  }

  #reloadSettings(): { auto: boolean; fetchedAt: number; own: Map<string, OwnPrice> } {
    const own = new Map<string, OwnPrice>()
    let auto = this.#auto
    let fetchedAt = this.#at
    const saved = read(join(this.directory, 'settings.json'))
    if (isObject(saved)) {
      if (typeof saved.auto === 'boolean') auto = saved.auto
      if (typeof saved.fetchedAt === 'number') fetchedAt = saved.fetchedAt
      if (isObject(saved.own)) {
        for (const [model, value] of Object.entries(saved.own)) {
          const price = ownPrice(value)
          if (price !== undefined) own.set(model, price)
        }
      }
      return { auto, fetchedAt, own }
    }
    return { auto: this.#auto, fetchedAt: this.#at, own: new Map(this.#own) }
  }

  #write(change: { auto?: boolean; fetchedAt?: number; own?: ReadonlyMap<string, OwnPrice> }): void {
    const base = this.#reloadSettings()
    const auto = change.auto ?? base.auto
    const fetchedAt = change.fetchedAt ?? base.fetchedAt
    const own = change.own ?? base.own
    this.#save('settings.json', { auto, fetchedAt, own: Object.fromEntries(own) })
  }

  #save(name: string, value: object): void {
    const path = join(this.directory, name)
    const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`
    mkdirSync(this.directory, { recursive: true, mode: 0o700 })
    try {
      writeFileSync(tmp, `${JSON.stringify(value)}\n`, { mode: 0o600 })
      renameSync(tmp, path)
    }
    catch (error) {
      rmSync(tmp, { force: true })
      throw error
    }
  }

  async #saveAsync(name: string, value: object): Promise<void> {
    const path = join(this.directory, name)
    const tmp = `${path}.${process.pid}.${randomUUID()}.tmp`
    await mkdir(this.directory, { recursive: true, mode: 0o700 })
    try {
      await writeFile(tmp, `${JSON.stringify(value)}\n`, { mode: 0o600 })
      await rename(tmp, path)
    }
    catch (error) {
      await rm(tmp, { force: true }).catch(() => {})
      throw error
    }
  }
}
