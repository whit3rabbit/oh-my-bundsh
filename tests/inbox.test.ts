import { describe, expect, test } from 'bun:test'
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { delimiter, join, parse } from 'node:path'
import { eventReader, type EventReader, type ForgeEvent } from '../packages/forge/src/events.ts'
import { Inbox } from '../packages/inbox/src/inbox.ts'
import { itemOf, mentions, ownWords } from '../packages/inbox/src/mention.ts'
import { CHANGE_ROUTE, CLIENT_MARKER_HEADER, LIST_ROUTE, type Change, type Snapshot } from '../packages/inbox/src/shared.ts'
import { InboxError, Store } from '../packages/inbox/src/store.ts'
import { buildClient } from '../scripts/build-inbox.ts'
import { bundsh, freshEnv, launch, open, runAgents, temp } from './helpers.ts'

const windows = process.platform === 'win32'
const NOW = Date.now()
const ago = (days: number): string => new Date(NOW - days * 86_400_000).toISOString().replace(/\.\d+/u, '')
const demo = { forge: 'github', host: 'github.com', owner: 'team', name: 'demo' }
const signal = new AbortController().signal

const event = (more: Partial<ForgeEvent> = {}): ForgeEvent => ({
  id: 'comment:1', kind: 'comment', number: 12, request: false, title: 'Slow search', open: true, url: 'https://github.com/team/demo/issues/12', author: { id: '1', login: 'ann', bot: false },
  assignees: [], body: 'Hi @helper', at: ago(1), edited: false, ...more,
})

describe('a mention', () => {
  test('is the whole name of the account', () => {
    for (const text of ['@helper', 'Hi @Helper, look', '(@helper)', 'Thanks @helper.', 'a\n@helper: go', '**@helper**', "@helper's"]) expect([text, mentions(text, 'helper')]).toEqual([text, true])
    for (const text of ['helper', '@helper2', '@helper-two', '@helper.two', '@helper/team', 'me@helper', 'x/@helper', '@@helper', '@help']) expect([text, mentions(text, 'helper')]).toEqual([text, false])
    expect(mentions('@app[bot] go', 'app[bot]')).toBe(true)
    expect(mentions('@aXb', 'a.b')).toBe(false)
  })

  test('is in what the author wrote, not in a quote, in code or in a hidden comment', () => {
    for (const text of ['> @helper go\n\nNo.', '`@helper`', '```\n@helper\n```', '~~~sh\n@helper\n```\n@helper\n~~~', '<!-- @helper -->', '<!-- never closed @helper']) expect([text, mentions(text, 'helper')]).toEqual([text, false])
    expect(mentions('> old\n@helper new', 'helper')).toBe(true)
    expect(mentions('```\ncode\n```\n@helper', 'helper')).toBe(true)
    expect(ownWords('a <!-- b --> c <!-- d -->e')).toBe('a  c e')
  })

  test('is found in time that grows with the text only', () => {
    for (const part of ['<!--', '`', '> ', '```\n', '@', '@helper', '-->', '~~~ `\n']) {
      const started = performance.now()
      mentions(part.repeat(200_000 / part.length), 'helper')
      expect([part, performance.now() - started < 1_000]).toEqual([part, true])
    }
  })
})

test('an entry is a new mention by somebody else, or an open assignment', () => {
  const reason = (more: Partial<ForgeEvent>): string | undefined => itemOf(event(more), 'Helper', NOW - 14 * 86_400_000, new Set())?.reason
  expect(reason({})).toBe('mention')
  expect(reason({ body: 'Hi' })).toBeUndefined()
  expect(reason({ author: { id: '2', login: 'HELPER', bot: true } })).toBeUndefined()
  expect(reason({ author: null })).toBe('mention')
  // Somebody answered an old issue, which is no new mention.
  expect(reason({ kind: 'subject', at: ago(300) })).toBeUndefined()
  expect(reason({ kind: 'subject', at: ago(300), assignees: ['helper'] })).toBe('assigned')
  expect(reason({ kind: 'subject', at: ago(300), assignees: ['helper'], open: false })).toBeUndefined()
  expect(itemOf(event({ body: `@helper ${'x'.repeat(391)}😀 end` }), 'helper', 0, new Set(['comment:1']))).toMatchObject({ text: `@helper ${'x'.repeat(391)}…`, done: true })
})

describe('the file', () => {
  test('keeps repositories and what is done, for the user only', () => {
    const directory = join(temp(), 'inbox')
    const store = new Store(directory)
    expect(store.list()).toEqual([])
    store.add(demo, 'helper')
    store.mark('github.com/team/demo', 'comment:1', true)
    store.mark('github.com/team/demo', 'comment:2', true)
    store.mark('github.com/team/demo', 'comment:1', false)
    // Added again with another account, it stays one repository and keeps what is done.
    store.add({ ...demo, owner: 'Team' }, 'other')
    expect(new Store(directory).list()).toEqual([{ key: 'github.com/team/demo', repository: { ...demo, owner: 'Team' }, account: 'other', done: ['comment:2'] }])
    if (!windows) expect([statSync(directory).mode & 0o777, statSync(join(directory, 'inbox.json')).mode & 0o777]).toEqual([0o700, 0o600])
    store.remove('github.com/team/demo')
    expect(store.list()).toEqual([])
    expect(() => { store.mark('github.com/team/demo', 'comment:1', true) }).toThrow(InboxError)
  })

  test('is not replaced when it is damaged', () => {
    const directory = temp()
    const file = join(directory, 'inbox.json')
    for (const text of ['{', '{}', '{"repositories":[{"account":"x"}]}']) {
      writeFileSync(file, text)
      expect(() => { new Store(directory).add(demo, 'helper') }).toThrow('Repair or delete it')
      expect(readFileSync(file, 'utf8')).toBe(text)
    }
  })
})

describe('a check', () => {
  const inbox = (recent: EventReader['recent']) => {
    const store = new Store(temp())
    let time = NOW
    let on = true
    const reader: EventReader = { repository: address => address === 'nowhere' ? undefined : { ...demo, name: address }, recent }
    const box = new Inbox(store, () => on ? reader : undefined, signal, () => time)
    return { box, store, later: (ms: number) => { time += ms }, turnOff: () => { on = false } }
  }

  test('asks each host once a minute at most, or when the user wants it', async () => {
    const asked: string[] = []
    const { box, later, turnOff } = inbox(async ({ name }, since) => { asked.push(name); expect(NOW - since.getTime()).toBeLessThanOrEqual(14 * 86_400_000); return { events: [event()], truncated: name === 'b' } })
    box.change({ action: 'add', address: 'a', account: '@helper' })
    box.change({ action: 'add', address: 'b', account: 'nobody' })
    expect(asked).toEqual([])
    const [{ sources }] = await Promise.all([box.read(false), box.read(true)])
    expect(sources.map(({ account, items, truncated }) => [account, items.length, truncated])).toEqual([['helper', 1, false], ['nobody', 0, true]])
    await box.read(false)
    expect(asked).toEqual(['a', 'b'])
    later(61_000)
    await box.read(false)
    await box.read(true)
    expect(asked).toHaveLength(6)
    turnOff()
    later(61_000)
    expect(await box.read(true)).toMatchObject({ available: false, sources: [{ items: [{}] }, {}] })
    expect(asked).toHaveLength(6)
    expect(() => { box.change({ action: 'add', address: 'c', account: 'x' }) }).toThrow('GitHub & GitLab')
  })

  test('that fails keeps what was read before, and does not stop the others', async () => {
    let broken = false
    const { box } = inbox(async ({ name }) => { if (broken && name === 'a') throw new Error('It is down.'); return { events: [event()], truncated: false } })
    for (const address of ['a', 'b']) box.change({ action: 'add', address, account: 'helper' })
    await box.read(false)
    broken = true
    const { sources } = await box.read(true)
    expect(sources).toMatchObject([{ error: 'It is down.', items: [{ id: 'comment:1' }], checkedAt: expect.any(Number) }, { error: null, items: [{}] }])
  })

  test('takes only an address and one name', () => {
    const { box, store } = inbox(async () => ({ events: [], truncated: false }))
    expect(() => { box.change({ action: 'add', address: 'nowhere', account: 'x' }) }).toThrow('known host')
    for (const account of ['', '@', 'a b', 'a/b', '$(id)']) expect(() => { box.change({ action: 'add', address: 'a', account }) }).toThrow('name of one account')
    expect(store.list()).toEqual([])
  })
})

/** Stand-ins for `gh`, `glab` and `gt` that note how they ran and answer from files, and planted ones of a repository. */
function programs(answers: Record<string, unknown>) {
  const [cwd, bin, notes] = [temp(), temp(), join(temp(), 'notes')]
  const planted = join(cwd, 'bin')
  mkdirSync(planted)
  writeFileSync(join(bin, 'answers.json'), JSON.stringify(answers))
  writeFileSync(join(bin, 'fake.js'), `
    import { appendFileSync, readFileSync } from 'node:fs'
    const [tool, ...args] = process.argv.slice(2)
    appendFileSync(${JSON.stringify(notes)}, JSON.stringify([tool, process.cwd(), args.join(' '), Object.keys(process.env).filter(key => /^(?:GH|GLAB|GITLAB|GITEA)_(?:TOKEN|HOST)$/.test(key))]) + '\\n')
    const answer = JSON.parse(readFileSync(${JSON.stringify(join(bin, 'answers.json'))}, 'utf8'))[tool + ' ' + args.at(-1).split('?')[0]]
    if (answer === undefined || typeof answer === 'string') { process.stderr.write(answer ?? tool + ': Not Found (HTTP 404)'); process.exit(1) }
    process.stdout.write(JSON.stringify(args.at(-1).endsWith('&page=1') ? answer : []))
  `)
  for (const tool of ['gh', 'glab', 'gt']) {
    writeFileSync(join(planted, tool), `#!/bin/sh\necho planted >> '${notes}'\n`)
    writeFileSync(join(bin, tool), `#!/bin/sh\nexec '${process.execPath}' '${join(bin, 'fake.js')}' ${tool} "$@"\n`)
    for (const dir of [planted, bin]) chmodSync(join(dir, tool), 0o755)
  }
  const ran = (): [string, string, string, string[]][] => existsSync(notes) ? readFileSync(notes, 'utf8').trim().split('\n').map(line => JSON.parse(line)) : []
  return { cwd, bin, planted, ran }
}

const user = (login: string, more = {}) => ({ id: 7, login, type: 'User', ...more })
const GITHUB = {
  'gh repos/team/demo/issues': [
    { number: 12, title: 'Slow \u202Esearch', body: 'It is slow', state: 'open', html_url: 'https://github.com/team/demo/issues/12', user: user('ann'), assignees: [user('helper')], created_at: ago(40), updated_at: ago(1) },
    { number: 13, title: 'Faster', body: '@helper please', state: 'closed', html_url: 'https://github.com/team/demo/pull/13', pull_request: {}, user: user('ben'), assignees: [], created_at: ago(2), updated_at: ago(1) },
  ],
  'gh repos/team/demo/issues/comments': [
    { id: 501, body: 'And this, @helper?', issue_url: 'https://api.github.com/repos/team/demo/issues/13', html_url: 'https://github.com/team/demo/pull/13#issuecomment-501', user: user('ci', { type: 'Bot' }), created_at: ago(1), updated_at: ago(0) },
    { id: 502, body: 'No link', issue_url: 'https://api.github.com/repos/team/demo/issues/13', html_url: 'javascript:alert(1)', user: user('ann'), created_at: ago(1), updated_at: ago(1) },
  ],
  'gh repos/team/demo/pulls/comments': [
    { id: 501, body: 'Rename it @helper', pull_request_url: 'https://api.github.com/repos/team/demo/pulls/99', html_url: 'https://github.com/team/demo/pull/99#discussion_r501', user: user('ann'), created_at: ago(3), updated_at: ago(3) },
  ],
}
const GITLAB = {
  'glab projects/team%2Fsub%2Fdemo/issues': [{ id: 1, iid: 5, title: 'Broken', description: 'x', state: 'opened', web_url: 'https://gitlab.com/team/sub/demo/-/work_items/5', author: { id: 1, username: 'ann' }, assignees: [{ id: 9, username: 'helper' }], created_at: ago(4) }],
  'glab projects/team%2Fsub%2Fdemo/merge_requests': [{ id: 2, iid: 5, title: 'Fix', description: '@helper', state: 'merged', web_url: 'https://gitlab.com/team/sub/demo/-/merge_requests/5', author: { id: 1, username: 'ann', bot: false }, assignees: [], created_at: ago(3) }],
  'glab projects/team%2Fsub%2Fdemo/events': [
    { target_title: 'Fix', note: { id: 71, body: '@helper again', author: { id: 1, username: 'gitlab-bot' }, created_at: ago(1), updated_at: ago(1), system: false, noteable_type: 'MergeRequest', noteable_iid: 5 } },
    { target_title: 'A commit', note: { id: 72, body: '@helper', author: { id: 1, username: 'ann' }, created_at: ago(1), updated_at: ago(1), system: false, noteable_type: 'Commit', noteable_iid: null } },
    { target_title: 'Fix', note: { id: 73, body: 'assigned to @helper', author: { id: 1, username: 'ann' }, created_at: ago(1), updated_at: ago(1), system: true, noteable_type: 'MergeRequest', noteable_iid: 5 } },
  ],
}
const GITEA = {
  'gt repos/team/demo/issues': [{ id: 900, number: 3, title: 'Docs', body: '', state: 'open', html_url: 'https://gitea.com/team/demo/pulls/3', pull_request: { merged: false }, user: user('ann'), assignees: [user('helper')], created_at: ago(5), updated_at: ago(1) }],
  'gt repos/team/demo/issues/comments': [
    { id: 60, body: '@helper one', html_url: 'https://gitea.com/team/demo/pulls/3#issuecomment-60', pull_request_url: 'https://gitea.com/team/demo/pulls/3', issue_url: '', user: user('ann'), created_at: ago(2), updated_at: ago(2) },
    { id: 61, body: '@helper two', html_url: 'https://gitea.com/team/demo/issues/4#issuecomment-61', pull_request_url: '', issue_url: 'https://gitea.com/team/demo/issues/4', user: user('ann'), created_at: ago(1), updated_at: ago(1) },
  ],
}

describe.skipIf(windows)('the reader of forge', () => {
  const HOSTS: Record<string, string> = { 'github.com': 'github', 'gitlab.com': 'gitlab', 'gitea.com': 'gitea' }
  const source = { repositoryFromRemote(url: string) {
    const [, host, path] = /^https:\/\/([^/]+)\/(.+)$/u.exec(url) ?? []
    const at = path?.lastIndexOf('/') ?? -1
    return host !== undefined && HOSTS[host] !== undefined && at > 0 ? { forge: HOSTS[host], host, owner: path!.slice(0, at), name: path!.slice(at + 1) } : undefined
  } }
  const read = async (address: string, answers: Record<string, unknown>) => {
    const { bin, ran } = programs(answers)
    const reader = eventReader(source, async () => bin)
    return { ...await reader.recent(reader.repository(address)!, new Date(NOW - 14 * 86_400_000), signal), ran: ran() }
  }
  const short = ({ events }: { events: readonly ForgeEvent[] }) => events.map(({ id, number, request, title, open, author, edited }) => [id, number, request, title, open, author?.login, edited])

  test('reads issues, requests and both kinds of comments from GitHub', async () => {
    const seen = await read('github.com/team/demo/', GITHUB)
    // Numbers of the two kinds of comments may be the same. A comment knows the title only if its subject was read.
    expect(short(seen)).toEqual([
      ['comment:501', 13, true, 'Faster', false, 'ci', true], ['subject:13', 13, true, 'Faster', false, 'ben', null],
      ['line:501', 99, true, '', true, 'ann', false], ['subject:12', 12, false, 'Slow [U+202E]search', true, 'ann', null],
    ])
    expect(seen.events[0]!.author).toEqual({ id: '7', login: 'ci', bot: true })
    for (const [, cwd, args, variables] of seen.ran) {
      expect(cwd).toBe(parse(cwd).root)
      expect(args).toMatch(/^api --hostname github\.com repos\/team\/demo\/\S+$/u)
      expect(variables).toEqual([])
    }
    expect(seen.ran).toHaveLength(3)
  })

  test('reads issues, requests and notes from GitLab, also in a subgroup', async () => {
    const seen = await read('https://gitlab.com/team/sub/demo', GITLAB)
    expect(short(seen)).toEqual([
      ['comment:71', 5, true, 'Fix', false, 'gitlab-bot', false], ['request:5', 5, true, 'Fix', false, 'ann', null], ['subject:5', 5, false, 'Broken', true, 'ann', null],
    ])
    expect(seen.events[0]!.url).toBe('https://gitlab.com/team/sub/demo/-/merge_requests/5#note_71')
    // The day before the first one wanted, because GitLab leaves the day out.
    expect(seen.ran.find(([, , args]) => args.includes('/events'))![2]).toContain(`after=${new Date(NOW - 15 * 86_400_000).toISOString().slice(0, 10)}&`)
  })

  test('reads issues, requests and comments from Gitea', async () => {
    const seen = await read('https://gitea.com/team/demo', GITEA)
    expect(short(seen)).toEqual([['comment:61', 4, false, '', true, 'ann', false], ['comment:60', 3, true, 'Docs', true, 'ann', false], ['subject:3', 3, true, 'Docs', true, 'ann', null]])
    for (const [, , args] of seen.ran) expect(args).toStartWith('--no-input --host gitea.com api repos/team/demo/')
  })

  test('says what went wrong in words for the user', async () => {
    const why = async (address: string, message?: string): Promise<string> => {
      const all = message === undefined ? {} : Object.fromEntries(['gh repos/team/demo/issues', 'glab projects/team%2Fdemo/issues', 'gt repos/team/demo/issues'].map(path => [path, message]))
      return read(address, { ...GITHUB, ...GITEA, ...all, ...message === undefined && { 'gh repos/team/demo/issues': undefined } }).then(() => 'it worked', (error: Error) => error.message)
    }
    expect(await why('github.com/team/demo')).toContain('knows no such repository')
    expect(await why('github.com/team/demo', 'To get started with GitHub CLI, please run:  gh auth login')).toContain('`gh auth login --hostname github.com`')
    expect(await why('gitea.com/team/demo', '{"error":{"kind":"authentication","message":"no","status":401}}')).toContain('`gt auth login --host gitea.com`')
    expect(await why('github.com/team/demo', 'gh: API rate limit exceeded (HTTP 403)')).toBe('gh: API rate limit exceeded (HTTP 403)')
    const reader = eventReader(source, async () => temp())
    await expect(reader.recent(demo, new Date(), signal)).rejects.toThrow('gh was not found')
    await expect(reader.recent({ ...demo, owner: '..' }, new Date(), signal)).rejects.toThrow('not the name of a repository')
    await expect(reader.recent({ ...demo, host: 'gone.example' }, new Date(), signal)).rejects.toThrow('not in the list of hosts')
    expect(reader.repository('https://elsewhere.example/a/b')).toBeUndefined()
  })

  test('says so when there is more than it reads', async () => {
    const { bin } = programs({})
    writeFileSync(join(bin, 'fake.js'), `const [entry] = ${JSON.stringify(GITHUB['gh repos/team/demo/issues'])}\nprocess.stdout.write(JSON.stringify(Array(100).fill(entry)))`)
    expect((await eventReader(source, async () => bin).recent(demo, new Date(), signal)).truncated).toBe(true)
  })
})

const page = (get: (path: string, init?: RequestInit) => Promise<Response>) => {
  const post = (route: string, body: unknown, headers: Record<string, string> = { [CLIENT_MARKER_HEADER]: '1', 'content-type': 'application/json' }) => get(route, { method: 'POST', headers, body: JSON.stringify(body) })
  return { post, list: async (again = false) => await (await post(LIST_ROUTE, { again })).json() as Snapshot, change: async (change: Change) => (await post(CHANGE_ROUTE, change)).status }
}

test('while it is off there is no page of it, and the agent never gets a tool', async () => {
  const env = freshEnv()
  expect((await bundsh(env, 'plugin', 'list')).stdout).toMatch(/^off +inbox /mu)
  await open(env, async (html) => { expect(html).not.toContain('"@bundsh/inbox"') })
  const both = [{ id: 'bundsh-inbox', disabled: false }, { id: 'bundsh-forge', disabled: false }]
  const [without, with_] = await Promise.all([runAgents({ agent: { cwd: temp() } }, {}, both.slice(1)), runAgents({ agent: { cwd: temp() } }, {}, both)])
  expect(with_.agent!.tools).toEqual(without.agent!.tools)
}, 60_000)

test('without the forge plugin it says so, and runs nothing', async () => {
  const env = freshEnv()
  await bundsh(env, 'plugin', 'enable', 'inbox')
  await open(env, async (_, get) => {
    const { list, change } = page(get)
    expect(await list()).toEqual({ available: false, sources: [] })
    expect(await change({ action: 'add', address: 'https://github.com/team/demo', account: 'helper' })).toBe(400)
  })
}, 60_000)

test.skipIf(windows)('lists what names the account, only when the page asks, and writes no text to the disk', async () => {
  const { cwd, bin, planted, ran } = programs({ ...GITHUB, ...GITEA })
  const env = freshEnv({ PATH: [planted, bin, process.env.PATH].join(delimiter), GH_HOST: 'evil.example', GH_TOKEN: 'x' })
  for (const plugin of ['forge', 'inbox']) await bundsh(env, 'plugin', 'enable', plugin)
  const mine = (): ReturnType<typeof ran> => ran().filter(([, , args]) => args.includes('team/demo'))
  await open(env, async (html, get) => {
    const { list, change, post } = page(get)
    const url = /"id":"@bundsh\/inbox","url":"([^"]+)"/u.exec(html)?.[1]
    expect((await get(`/${url}`)).status).toBe(200)
    expect(await change({ action: 'add', address: 'https://github.com/team/demo', account: 'helper' })).toBe(200)
    expect(await change({ action: 'add', address: 'https://gitea.com/team/demo', account: 'helper' })).toBe(200)
    expect(mine()).toEqual([])
    const { available, sources } = await list()
    expect(available).toBe(true)
    expect(sources.map(({ key, error, items }) => [key, error, items.map(({ id, reason }) => `${id} ${reason}`)])).toEqual([
      ['github.com/team/demo', null, ['comment:501 mention', 'subject:13 mention', 'line:501 mention', 'subject:12 assigned']],
      ['gitea.com/team/demo', null, ['comment:61 mention', 'comment:60 mention', 'subject:3 assigned']],
    ])
    expect(await change({ action: 'done', key: 'github.com/team/demo', id: 'comment:501', done: true })).toBe(200)
    expect((await list()).sources[0]!.items.map(({ done }) => done)).toEqual([true, false, false, false])
    expect(mine()).toHaveLength(5)

    // Only the page may ask, and only for what it offers.
    expect((await post(LIST_ROUTE, {}, { 'content-type': 'application/json' })).status).toBe(403)
    expect((await post(CHANGE_ROUTE, { action: 'remove', key: 'x' }, { [CLIENT_MARKER_HEADER]: '1', 'content-type': 'text/plain' })).status).toBe(403)
    for (const body of [{}, { action: 'merge' }, { action: 'done', key: 'x', id: '../x', done: true }, null]) expect((await post(CHANGE_ROUTE, body)).status).toBe(400)
    expect((await fetch(new URL(LIST_ROUTE, (await get('/')).url), { method: 'POST', headers: { [CLIENT_MARKER_HEADER]: '1', 'content-type': 'application/json' }, body: '{}' })).status).toBeGreaterThanOrEqual(400)
    expect(mine()).toHaveLength(5)
  }, [], cwd)

  const file = readFileSync(join(env.BUNDSH_HOME!, 'inbox/inbox.json'), 'utf8')
  expect(JSON.parse(file).repositories[0]).toEqual({ repository: demo, account: 'helper', done: ['comment:501'] })
  expect(file).not.toContain('Faster')

  // After a restart nothing is read until the page is open.
  // The GitLab part of the engine looks up the sign-ins of `glab` by itself when the forge plugin is on.
  const before = mine().length
  const app = launch({ env, cwd })
  await app.until('dsh web: http')
  await Bun.sleep(1000)
  await app.stop()
  expect(mine()).toHaveLength(before)
  for (const [tool, at, args, variables] of mine()) {
    expect(at).toBe(parse(at).root)
    expect(args).not.toMatch(/ -X | --method|--input/u)
    // It means nothing to `gt`.
    if (tool === 'gh') expect(variables).toEqual([])
  }
}, 90_000)

test('the browser build in the package is up to date', async () => {
  const built = temp()
  await buildClient(built)
  expect(readFileSync(join(built, 'client.js'), 'utf8')).toBe(readFileSync(join(import.meta.dir, '../packages/inbox/lib/client.js'), 'utf8'))
}, 60_000)
