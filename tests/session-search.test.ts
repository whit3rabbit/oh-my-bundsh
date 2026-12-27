import { expect, test } from 'bun:test'
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { constants, zstdCompressSync, zstdDecompressSync } from 'node:zlib'
import { patientSearch } from '../packages/session-search/src/search.ts'
import { freshEnv, launch, runAgents, scripted, temp, type Outcome, type Step } from './helpers.ts'

test('patientSearch returns immediately when engine reports settled', async () => {
  let calls = 0
  const fake = {
    async *stream() {
      calls += 1
      yield { type: 'done', hasMore: false, complete: false, progress: { state: 'settled', pending: 0, idle: true } }
    },
  }
  const result = await patientSearch(fake as never, 10_000).search({ text: 'test' } as never)
  expect(result).toEqual({ items: [], hasMore: false, complete: false })
  expect(calls).toBe(1)
})

const search = (query: string): Step => ({ call: ['session_search', { query }] })
const bash = (command: string): Step => ({ call: ['bash', { command, description: 'Test' }] })
/** The names of the sessions in a result. */
const found = (result: string | undefined): string[] => [...(result ?? '').matchAll(/^\d+\. Session scripted-(\S+)/gmu)].map(match => match[1] as string).sort()

test('finds sessions of the same directory only, open or from an earlier run', async () => {
  const [home, cwd, other] = [temp(), temp(), temp()]
  const secret: Step[] = [bash('echo the zebra-password is hunter2')]
  const first = await runAgents({
    old: { cwd, steps: secret },
    open: { cwd, steps: secret, stays: true },
    foreign: { cwd: other, steps: secret },
    asks: { cwd, steps: [search('zebra')] },
  }, { BUNDSH_HOME: home })
  expect(found(first.asks?.results[0])).toEqual(['old', 'open'])

  const second = await runAgents({
    // A question about one session, before any search has read it.
    events: { cwd, steps: [{ call: ['session_event_search', { session_id: 'scripted-old', query: 'zebra' }] }] },
    later: { cwd, steps: [search('zebra'), search('giraffe')] },
    elsewhere: { cwd: temp(), steps: [
      search('zebra'),
      { call: ['session_event_search', { session_id: 'scripted-old', query: 'zebra' }] },
      { call: ['session_event_read', { session_id: 'scripted-old', seq: 1 }] },
      { call: ['session_trace', { session_id: 'scripted-old' }] },
    ] },
  }, { BUNDSH_HOME: home })
  expect(second.events?.results[0]).toContain('hunter2')
  // Those that searched for the word contain it too.
  expect(found(second.later?.results[0])).toEqual(['asks', 'events', 'old', 'open'])
  expect(found(second.later?.results[1])).toEqual([])
  const [none, ...refused] = second.elsewhere?.results ?? []
  expect(none).toBe('No prior session matches found.')
  expect(refused).toHaveLength(3)
  for (const result of refused) expect(result).toBe('Error: session target is outside the caller workspace')
  expect(JSON.stringify(second.elsewhere)).not.toContain('hunter2')
}, 60_000)

test('leaves out sessions that are damaged or gone, instead of failing', async () => {
  const [home, cwd, other] = [temp(), temp(), temp()]
  const sessions = join(home, 'sessions')
  const steps = [bash('echo zebra')]
  await runAgents({ old: { cwd, steps }, foreign: { cwd: other, steps } }, { BUNDSH_HOME: home })
  const file = (name: string): string => join(sessions, readdirSync(sessions, { recursive: true, encoding: 'utf8' }).find(path => path.endsWith(join(`scripted-${name}`, 'session.v4.jsonl.zstd'))) as string)
  const frame = (text: string): Buffer => zstdCompressSync(text, { params: { [constants.ZSTD_c_checksumFlag]: 1 } })
  /** Store a changed copy under another name. The engine keeps the first line in a frame of its own. */
  const copy = (from: string, to: string, change = (line: string, _index: number) => line): void => {
    const path = file(from)
    const [header, ...events] = zstdDecompressSync(readFileSync(path)).toString().replaceAll(`scripted-${from}`, `scripted-${to}`).split('\n')
    const target = join(dirname(dirname(path)), `scripted-${to}`)
    mkdirSync(target)
    writeFileSync(join(target, 'session.v4.jsonl.zstd'), Buffer.concat([frame(`${header}\n`), frame(events.map(change).join('\n'))]))
  }
  const damage = (line: string, index: number): string => index === 5 ? '{ damaged' : line
  // More than the index reads at once.
  const copies = Array.from({ length: 12 }, (_, index) => `copy${index}`)
  for (const name of copies) copy('old', name)
  copy('old', 'damaged', damage)
  copy('foreign', 'damaged-too', damage)

  const env = freshEnv({ BUNDSH_HOME: home })
  const { args, output } = scripted(env, {
    asks: { cwd, permissions: 'danger-full-access', steps: [search('zebra'), bash(`rm -r '${dirname(file('copy3'))}'`), search('zebra')] },
  })
  const app = launch({ env, args })
  await app.until('scripted agents finished')
  await app.stop()
  const { asks } = JSON.parse(readFileSync(output, 'utf8')) as Record<string, Outcome>
  expect(found(asks?.results[0])).toEqual(['old', ...copies].sort())
  expect(found(asks?.results[2])).toEqual(['old', ...copies.filter(name => name !== 'copy3')].sort())
  // The agent learns that something is missing, instead of taking the list for complete.
  expect(asks?.results[0]).toContain('Some matches may be missing')
}, 60_000)
