/** What the inbox sends as the separate account: the rules, the requests to each kind of host, and what happens after a failure. */
import { describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Bot, BotError, keyOf, type Credentials } from '../packages/forge/src/bot.ts'
import { checkText, hasKey, isPath, isProtected } from '../packages/forge/src/bot-rules.ts'
import { newSessionId } from '../packages/inbox/src/confine.ts'
import { diffOf } from '../packages/inbox/src/diff.ts'
import type { Bot as BotService, Proposal } from '../packages/inbox/src/engine.ts'
import { RunLog } from '../packages/inbox/src/log.ts'
import { Outbox } from '../packages/inbox/src/outbox.ts'
import type { Letter, Sent } from '../packages/inbox/src/shared.ts'
import { Store } from '../packages/inbox/src/store.ts'
import { temp } from './helpers.ts'

const signal = AbortSignal.timeout(60_000)
const TOKEN = 'bot-token-1234567890'
const BASE = 'a'.repeat(40)
// Put together here, so that nobody's scanner takes this file for a leak.
const KEY = `ghp_${'a1B2c3D4e5'.repeat(4)}`

describe('the rules', () => {
  test('keep back what starts programs in CI or on a computer, or steers an agent, in any spelling', () => {
    const yes = ['.github/workflows/ci.yml', '.GitHub/CODEOWNERS', '.gitlab-ci.yml', 'sub/.gitlab-ci.test.yml', '.gitea/workflows/x.yaml', '.forgejo/x', 'Jenkinsfile', 'azure-pipelines.yml', '.husky/pre-commit', 'lefthook.yml', '.pre-commit-config.yaml', '.gitattributes', 'docs/AGENTS.md', 'Claude.md', '.claude/settings.json', '.mcp.json', '.vscode/tasks.json', '.git', 'sub/.git', 'a/.git/hooks/x', '.agents/skills/x/SKILL.md']
    for (const path of yes) expect([path, isProtected(path)]).toEqual([path, true])
    for (const path of ['src/a.ts', 'README.md', 'github/a', 'agents.ts', '.gitignore', 'docs/claude.html']) expect([path, isProtected(path)]).toEqual([path, false])
    for (const path of ['', '/a', 'a//b', '../a', 'a/./b', 'a\\b', 'a\nb', 'a\u202eb']) expect([path, isPath(path)]).toEqual([path, false])
    expect(isPath('src/ä b.ts')).toBe(true)
  })

  test('a protected file cannot go under another name that a system or a reader takes for it', () => {
    const sendable = (path: string): boolean => isPath(path) && !isProtected(path)
    const names = [
      'CODEOWNERS', 'docs/CODEOWNERS', '.junie/guidelines.md', '.amazonq/rules/x.md', '.aider.conf.yml',
      '.hu\u017fky/pre-commit', 'agent\u017f.md', '.\u212airo/x', '\uff0egithub/x',
      '.claude./settings.json', '.claude /settings.json', 'AGENTS.md.', 'AGENTS.md ', 'AGENTS.md::$DATA', '.git::$INDEX_ALLOCATION/x', 'GITHUB~1/workflows/x.yml', 'AGENTS~1.MD',
      '.git\u200dhub/workflows/x.yml', '.git\u200chub/x', '.github\ufe0f/x', 'AGENTS\u00ad.md',
    ]
    expect(names.filter(sendable)).toEqual([])
    // CI runs these too, but so it does with any script of the project. The page says that.
    expect(['package.json', '.npmrc', 'src/a.b.ts', 'src/stra\u00dfe.ts', 'docs/\u65e5\u672c.md', 'a~b.ts', 'notes~.txt', '.env.example'].filter(path => !sendable(path))).toEqual([])
  })
  test.skipIf(process.platform !== 'darwin')('macOS opens such a name', () => {
    const root = temp()
    mkdirSync(join(root, '.hu\u017fky'))
    expect(existsSync(join(root, '.husky'))).toBe(true)
  })

  test('find a key that is new, but not one that the file had', () => {
    expect(hasKey(`x = "${KEY}"`, TOKEN)).toBe(true)
    expect(hasKey(`x = "${KEY}"`, TOKEN, `y = "${KEY}"`)).toBe(false)
    expect(hasKey(`${KEY} ${KEY.replace('a1', 'zz')}`, TOKEN, KEY)).toBe(true)
    expect(hasKey(`my ${TOKEN}`, TOKEN)).toBe(true)
    expect(hasKey('nothing', TOKEN)).toBe(false)
    const letters = 'aB3dE5gH7jK9mN1pQ2sT4vW6yZ8bC0eF2hJ4kL6n'
    const keys = [`sk-${letters}`, `AIza${letters}`, `gho_${letters}`, `github_pat_${letters}`, `glpat-${letters}`, `npm_${letters}`, `AKIA${'ABCD2345'.repeat(2)}`, `xoxb-${letters}`, `sk_live_${letters}`, `eyJ${letters}.eyJ${letters}.${letters}`, `-----BEGIN RSA ${'PRIVATE'} KEY-----`, `postgres://me:${letters}@db`]
    for (const key of keys) expect([key, hasKey(`KEY="${key}"`, TOKEN)]).toEqual([key, true])
    for (const text of ['risk-assessment-of-the-year-2024', 'sk-only-letters-and-hyphens-in-here', 'asiaPacificRegion123', 'asianMarketBenchmark', 'eyjaaaaaaaa.eyjbbbbbbbb.cccccccc', 'https://a.example/b:c@d', BASE, 'glow-in-the-dark-and-more-words']) expect([text, hasKey(text, TOKEN)]).toEqual([text, false])
    const started = performance.now()
    for (const part of ['eyJ', 'sk-', 'sk-1', '://a:', 'gl', 'ghp_', '-----BEGIN ', 'a', 'eyJaaaaaaaa.']) hasKey(part.repeat(200_000 / part.length), TOKEN)
    expect(performance.now() - started).toBeLessThan(2_000)
  })

  test('refuse a text with a command of GitLab or a key, and a title of several lines', () => {
    const why = (body: string, title?: string): string => { try { checkText(TOKEN, body, title); return 'fine' } catch (error) { return (error as Error).message } }
    expect([why('Done, see a/b and /tmp'), why('', 'Title')]).toEqual(['fine', 'fine'])
    expect(why('Done.\n \u200b/merge')).toContain('command')
    expect(why('ok', '/approve')).toContain('command')
    expect(why(KEY)).toContain('key')
    expect(why('', KEY)).toContain('key')
    expect([why('  '), why('x', 'a\nb'), why('x', ' '), why('x'.repeat(50_001))].filter(said => said === 'fine')).toEqual([])
  })
})

test('a diff says exactly what changed, for any two texts', () => {
  expect(diffOf('a\nb\nc\n', 'a\nB\nc\n')).toBe('@@ -1 +1 @@\n a\n-b\n+B\n c')
  expect(diffOf('', 'new\n')).toBe('@@ -1 +1 @@\n+new')
  expect(diffOf('a\n', 'a')).toBe('@@ -1 +1 @@\n-a\n+a\n\\ No newline at end of file')
  expect(diffOf('a\n', 'a\u202e\r\n')).toBe('@@ -1 +1 @@\n-a\n+a[U+202E][U+000D]')
  let seed = 7
  const random = (below: number): number => { seed = seed * 16_807 % 2_147_483_647; return seed % below }
  for (let round = 0; round < 3_000; round++) {
    const make = (): string[] => Array.from({ length: random(14) }, () => 'abcd'[random(4)]!)
    const [before, after] = [make(), make()]
    const lines = diffOf(before.map(line => `${line}\n`).join(''), after.map(line => `${line}\n`).join('')).split('\n')
    const rebuilt: string[] = []
    let at = 0
    for (const line of lines.filter(Boolean)) {
      const start = /^@@ -(\d+) \+(\d+) @@$/u.exec(line)
      if (start) {
        while (at < Number(start[1]) - 1) rebuilt.push(before[at++]!)
        expect(rebuilt).toHaveLength(Number(start[2]) - 1)
        continue
      }
      if (line[0] !== '+') expect(before[at++]).toBe(line.slice(1))
      if (line[0] !== '-') rebuilt.push(line.slice(1))
    }
    expect([...rebuilt, ...before.slice(at)]).toEqual(after)
  }
  // Two large texts that have nothing in common, in short time.
  const started = performance.now()
  const long = (letter: string): string => Array.from({ length: 20_000 }, (_, index) => `${letter}${index}\n`).join('')
  expect(diffOf(long('a'), long('b')).split('\n')).toHaveLength(40_001)
  expect(performance.now() - started).toBeLessThan(5_000)
})

type Request = { method: string; url: string; body: any }
const FILES: Record<string, { text: string; mode?: string }> = { 'src/a.ts': { text: 'one\ntwo\n' }, 'run.sh': { text: 'echo\n', mode: '100755' }, 'empty': { text: '' }, 'big.bin': { text: 'version https://git-lfs.github.com/spec/v1\noid x\n' }, 'keys.ts': { text: `${KEY}\n` } }
const b64 = (text: string): string => Buffer.from(text).toString('base64')

/** The answers of a host, as its documentation describes them. `answer` can replace one. */
function host(forge: 'github' | 'gitlab' | 'gitea', { login = 'helper', own = 'me', admin = false, ahead = 0, answer = (_: Request): Response | Error | undefined => undefined } = {}) {
  const repository = { forge, host: `${forge}.example`, owner: 'team', name: 'demo' }
  const seen: Request[] = []
  const stored = new Map([[keyOf(repository, 'helper'), TOKEN]])
  const credentials: Credentials = { resolve: async ref => stored.has(ref) ? { value: stored.get(ref)! } : undefined, set: async (ref, value) => { stored.set(ref, value) }, unset: async (ref) => { stored.delete(ref) } }
  const root = { github: 'https://github.example/api/v3', gitea: 'https://gitea.example/api/v1', gitlab: 'https://gitlab.example/api/v4' }[forge]
  const repo = forge === 'gitlab' ? 'projects/team%2Fdemo' : 'repos/team/demo'
  const page = `https://${forge}.example/team/demo`
  const fetcher = (async (url: string, init: { method: string; body?: string; redirect: string; headers: Record<string, string> }) => {
    expect([init.redirect, init.headers.authorization, url.startsWith(`${root}/`)]).toEqual(['manual', `Bearer ${stored.values().next().value ?? TOKEN}`, true])
    const request: Request = { method: init.method, url: url.slice(root.length + 1), body: init.body && JSON.parse(init.body) }
    seen.push(request)
    const special = answer(request)
    if (special instanceof Error) throw special
    if (special) return special
    const [path, query] = request.url.split('?') as [string, string?]
    const at = path.replace(`${repo}/`, '')
    const file = FILES[decodeURIComponent(at.replace(/^(?:contents|repository\/files|git\/blobs)\//u, ''))]
    const json = (value: unknown, status = 200): Response => Response.json(value, { status })
    if (path === 'user') return json(forge === 'gitlab' ? { username: login, id: 7 } : { login })
    if (path === repo) return json({ default_branch: 'main', permissions: { github: { admin, maintain: admin, push: true }, gitea: { admin, push: true }, gitlab: { project_access: null, group_access: null } }[forge] })
    if (request.method === 'GET') {
      if (at === `git/commits/${BASE}` || at === `repository/commits/${BASE}`) return json({ sha: BASE, tree: { sha: 'root' } })
      if (at === 'git/trees/root') return json({ truncated: false, tree: [{ path: 'src', mode: '040000', sha: 'src' }, { path: 'link', mode: '120000', sha: 'l' }, ...Object.entries(FILES).filter(([name]) => !name.includes('/')).map(([name, { mode }]) => ({ path: name, mode: mode ?? '100644', sha: name }))] })
      if (at === 'git/trees/src') return json({ tree: [{ path: 'a.ts', mode: '100644', sha: 'src/a.ts' }] })
      if (forge === 'gitlab' && at === 'repository/tree') {
        const dir = new URLSearchParams(query).get('path') ?? ''
        if (dir === 'src') return json([{ name: 'a.ts', mode: '100644' }])
        if (dir === '') return json([{ name: 'src', mode: '040000' }, { name: 'link', mode: '120000' }, ...Object.entries(FILES).filter(([name]) => !name.includes('/')).map(([name, { mode }]) => ({ name, mode: mode ?? '100644' }))])
        return json([])
      }
      if (at.startsWith('compare/') || at.startsWith('repository/compare')) return json({ ahead_by: ahead, total_commits: ahead, commits: Array.from({ length: ahead }, () => ({})) })
      if (file) {
        if (!at.startsWith('git/')) expect(query).toBe(`ref=${BASE}`)
        return json({ type: 'file', sha: 'blob', blob_id: 'blob', size: file.text.length, content: b64(file.text) })
      }
      if (forge === 'gitlab' && at === 'members/all/7') return json({ id: 7, access_level: admin ? 40 : 30 })
      if (/^(?:issues|merge_requests)\/12$/u.test(at)) return json({ web_url: `${page}/-/${at}` })
      return json({ message: 'Not Found' }, 404)
    }
    if (at.endsWith('/comments') || at.endsWith('/notes')) return json({ id: 5, html_url: `${page}/issues/12#c5` }, 201)
    if (at === 'pulls' || at === 'merge_requests') return json({ html_url: `${page}/pull/9`, web_url: `${page}/pull/9` }, 201)
    return json({ sha: `new-${at}` }, 201)
  }) as unknown as typeof fetch
  const bot = new Bot({ repositoryFromRemote: url => url === `https://${forge}.example/team/demo` ? repository : undefined }, credentials, async () => [own], fetcher)
  return { bot, repository, seen, stored, writes: () => seen.filter(({ method }) => method !== 'GET').map(({ method, url, body }) => [`${method} ${url.replace(`${repo}/`, '')}`, body]) }
}
const failure = async (work: Promise<unknown>): Promise<[string, string]> => {
  try { await work } catch (error) { return [(error as BotError).outcome, (error as Error).message] }
  return ['sent', '']
}

describe.each(['github', 'gitlab', 'gitea'] as const)('on %s', (forge) => {
  const thread = { number: 12, request: false }

  test('a comment goes where it belongs, as the account', async () => {
    const { bot, repository, writes } = host(forge)
    const url = await bot.comment(repository, 'Helper', thread, 'Done', signal)
    expect(url).toBe(forge === 'gitlab' ? 'https://gitlab.example/team/demo/-/issues/12#note_5' : `https://${forge}.example/team/demo/issues/12#c5`)
    expect(writes()).toEqual([[forge === 'gitlab' ? 'POST issues/12/notes' : 'POST issues/12/comments', { body: 'Done' }]])
    if (forge === 'gitlab') {
      const { seen } = host(forge)
      const again = host(forge)
      await again.bot.comment(again.repository, 'Helper', thread, 'Done', signal)
      expect(again.seen.filter(({ url: u }) => u === 'user')).toHaveLength(1)
      expect(seen).toEqual([])
      const odd = host(forge, { answer: ({ method, url: u }) => method === 'POST' && u.endsWith('/notes') ? Response.json({ id: 'bad' }, { status: 201 }) : undefined })
      expect(await odd.bot.comment(odd.repository, 'Helper', thread, 'Done', signal)).toBe('https://gitlab.example/team/demo/-/issues/12')
    }
  })

  test('nothing is sent as the user, as somebody else, or by an account that manages the repository', async () => {
    for (const [options, reason] of [[{ own: 'HELPER' }, 'separate account'], [{ login: 'other' }, 'belongs to @other'], [{ admin: true }, 'may manage']] as const) {
      const { bot, repository, writes, stored } = host(forge, options)
      expect(await failure(bot.comment(repository, 'helper', thread, 'Done', signal))).toEqual(['none', expect.stringContaining(reason)])
      expect(await failure(bot.save(repository, 'helper', 'another-token', signal).catch((error) => { expect([...stored.values()]).toEqual([TOKEN]); throw error }))).toEqual(['none', expect.any(String)])
      expect(writes()).toEqual([])
    }
    const { bot, repository, writes } = host(forge)
    expect(await failure(bot.comment({ ...repository, host: 'gone.example' }, 'helper', thread, 'Done', signal))).toEqual(['none', expect.stringContaining('There is no token')])
    expect(await failure(bot.comment(repository, 'helper', thread, '/close', signal))).toEqual(['none', expect.stringContaining('command')])
    await bot.forget(repository, 'helper')
    expect(await bot.has(repository, 'helper')).toBe(false)
    expect(await failure(bot.comment(repository, 'helper', thread, 'Done', signal))).toEqual(['none', expect.stringContaining('There is no token')])
    expect(writes()).toEqual([])
  })

  test('nothing is sent while the host does not say what the account may do', async () => {
    const silent = {
      github: [{}, { permissions: null }, { permissions: { push: true } }, { permissions: { admin: false, push: true } }],
      gitea: [{}, { permissions: null }, { permissions: { push: true } }],
      gitlab: [{ message: '404 Not found' }, {}, { id: 7 }, { id: 8, access_level: 30 }, { id: 7, access_level: '30' }],
    }[forge]
    for (const said of silent) {
      const { bot, repository, writes } = host(forge, { answer: ({ url }) => url === (forge === 'gitlab' ? 'projects/team%2Fdemo/members/all/7' : 'repos/team/demo') ? Response.json(said, { status: 'message' in said ? 404 : 200 }) : undefined })
      for (const work of [() => bot.comment(repository, 'helper', thread, 'Done', signal), () => bot.save(repository, 'helper', TOKEN, signal), () => bot.compare(repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'x' }], signal)]) expect([said, await failure(work())]).toEqual([said, ['none', expect.stringContaining('does not say what @helper may do')]])
      expect(writes()).toEqual([])
    }
  })

  test('a draft is one commit on the commit of the run, in a new branch, with exactly the files that were compared', async () => {
    const { bot, repository, writes } = host(forge, { ahead: 2 })
    const files = [{ path: 'src/a.ts', text: 'one\r\n2\r\n' }, { path: 'run.sh', text: 'echo\n' }, { path: 'empty', text: 'x' }, { path: 'src/new.ts', text: 'ä\n' }, { path: 'keys.ts', text: `${KEY}\nmore\n` }]
    const proposal = await bot.compare(repository, 'helper', BASE, files, signal)
    // The same file, and other line ends alone, are no change.
    expect(proposal).toMatchObject({ target: 'main', ahead: 2, files: [
      { path: 'src/a.ts', before: 'one\ntwo\n', after: 'one\n2\n' }, { path: 'empty', before: '', after: 'x' }, { path: 'src/new.ts', before: null, after: 'ä\n' }, { path: 'keys.ts' },
    ] })
    expect(writes()).toEqual([])
    expect(await proposal.open('bundsh/inbox-1-x', 'Fix it', 'Why', signal)).toBe(`https://${forge}.example/team/demo/pull/9`)
    const all = [['src/a.ts', 'one\n2\n'], ['empty', 'x'], ['src/new.ts', 'ä\n'], ['keys.ts', `${KEY}\nmore\n`]] as const
    const isNew = (path: string): boolean => path === 'src/new.ts'
    expect(writes()).toEqual({
      github: [
        ['POST git/trees', { base_tree: 'root', tree: all.map(([path, content]) => ({ path, mode: '100644', type: 'blob', content })) }],
        ['POST git/commits', { message: 'Fix it', tree: 'new-git/trees', parents: [BASE] }],
        ['POST git/refs', { ref: 'refs/heads/bundsh/inbox-1-x', sha: 'new-git/commits' }],
        ['POST pulls', { title: 'Fix it', body: 'Why', head: 'bundsh/inbox-1-x', base: 'main', draft: true }],
      ],
      gitea: [
        ['POST branches', { new_branch_name: 'bundsh/inbox-1-x', old_ref_name: BASE }],
        ['POST contents', { branch: 'bundsh/inbox-1-x', message: 'Fix it', files: all.map(([path, content]) => ({ operation: isNew(path) ? 'create' : 'update', path, content: b64(content), ...!isNew(path) && { sha: 'blob' } })) }],
        ['POST pulls', { title: 'WIP: Fix it', body: 'Why', head: 'bundsh/inbox-1-x', base: 'main' }],
      ],
      gitlab: [
        ['POST repository/commits', { branch: 'bundsh/inbox-1-x', start_sha: BASE, commit_message: 'Fix it', actions: all.map(([path, content]) => ({ action: isNew(path) ? 'create' : 'update', file_path: path, content: b64(content), encoding: 'base64' })) }],
        ['POST merge_requests', { source_branch: 'bundsh/inbox-1-x', target_branch: 'main', title: 'Draft: Fix it', description: 'Why' }],
      ],
    }[forge])
    const sent = writes().length
    expect(await failure(proposal.open('bundsh/inbox-1-x', 'Fix it', 'Why', signal))).toEqual(['none', expect.stringContaining('already')])
    expect(writes()).toHaveLength(sent)
  })

  test('files that may not be sent are refused before anything is changed', async () => {
    const { bot, repository, writes } = host(forge)
    const compare = (path: string, text: string, base = BASE) => failure(bot.compare(repository, 'helper', base, [{ path: 'src/a.ts', text: 'x' }, { path, text }], signal))
    for (const [path, text, reason] of [['.github/workflows/ci.yml', 'x', '.github/workflows/ci.yml'], ['AGENTS.md', 'x', 'AGENTS.md'], ['b.ts', KEY, 'looks like a key'], ['b.ts', TOKEN, 'looks like a key'], ['big.bin', 'x', 'Git LFS'], ['../x', 'x', 'not a name'], ['b.ts', 'x'.repeat(5 * 1024 * 1024), '100 files and 5 MB']] as const) expect([path, await compare(path, text)]).toEqual([path, ['none', expect.stringContaining(reason)]])
    expect(await compare('b.ts', 'x', 'b'.repeat(40))).toEqual(['none', expect.stringContaining('does not have the commit')])
    expect(await compare('b.ts', 'x', 'main')).toEqual(['none', expect.stringContaining('not known which commit')])
    expect(await failure(bot.compare(repository, 'helper', BASE, [{ path: 'run.sh', text: 'echo\n' }], signal))).toEqual(['none', expect.stringContaining('the same')])
    if (forge !== 'gitea') {
      const symlink = await failure(bot.compare(repository, 'helper', BASE, [{ path: 'link', text: 'x' }], signal))
      expect(symlink).toEqual(['none', expect.stringContaining('no usual file')])
    }
    const proposal = await bot.compare(repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'x' }], signal)
    for (const branch of ['main', 'bundsh/../main', 'refs/heads/main', 'bundsh/']) expect(await failure(proposal.open(branch, 'T', '', signal))).toEqual(['none', expect.stringContaining('not a branch')])
    expect(await failure(proposal.open('bundsh/x', 'T', '/merge', signal))).toEqual(['none', expect.stringContaining('command')])
    expect(writes()).toEqual([])
  })

  test('avoids double draft prefixes, preserves slashes in default branch, and rejects rotated tokens in files', async () => {
    const slash = host(forge, {
      answer: ({ url: u }) => u === (forge === 'gitlab' ? 'projects/team%2Fdemo' : 'repos/team/demo')
        ? Response.json({ default_branch: 'release/v1', permissions: { github: { admin: false, maintain: false, push: true }, gitea: { admin: false, push: true }, gitlab: { project_access: null, group_access: null } }[forge] })
        : undefined,
    })
    const proposal = await slash.bot.compare(slash.repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'rotated-secret-9999\n' }], signal)
    if (forge !== 'gitlab') {
      expect(slash.seen.some(({ url: u }) => u.includes('/compare/release/v1...'))).toBe(true)
    }
    // Rotate token to one that is inside the compared file contents.
    slash.stored.set(keyOf(slash.repository, 'helper'), 'rotated-secret-9999')
    expect(await failure(proposal.open('bundsh/inbox-1-r', 'WIP: Fix', '', signal))).toEqual(['none', expect.stringContaining('current token')])
    expect(slash.writes()).toEqual([])
    // Restore token and verify no double WIP: / Draft: prefix.
    slash.stored.set(keyOf(slash.repository, 'helper'), TOKEN)
    const draftTitle = forge === 'gitea' ? 'WIP: Fix' : forge === 'gitlab' ? 'Draft: Fix' : 'Fix'
    await proposal.open('bundsh/inbox-1-r', draftTitle, '', signal)
    const pr = slash.writes().find(([line]) => line === 'POST pulls' || line === 'POST merge_requests')
    expect(pr?.[1]?.title).toBe(draftTitle)
    if (forge === 'gitea') {
      const broken = host('gitea', { answer: ({ method, url: u }) => method === 'POST' && u.endsWith('/contents') ? Response.json({ message: 'boom' }, { status: 500 }) : undefined })
      const p = await broken.bot.compare(broken.repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'x' }], signal)
      expect(await failure(p.open('bundsh/inbox-2-x', 'Fix', '', signal))).toEqual(['branch', expect.stringContaining('may be without the changes')])
    }
  })

  test('a failure says what is known, and nothing is sent twice', async () => {
    const comment = async (answer: () => Response | Error): Promise<[string, string]> => {
      const { bot, repository, writes } = host(forge, { answer: ({ method }) => method === 'POST' ? answer() : undefined })
      const result = await failure(bot.comment(repository, 'helper', thread, 'Done', signal))
      expect(writes()).toHaveLength(1)
      return result
    }
    expect(await comment(() => Response.json({ message: 'Issue is locked' }, { status: 403 }))).toEqual(['none', expect.stringContaining('Issue is locked')])
    expect(await comment(() => new Response(null, { status: 302, headers: { location: 'https://evil.example' } }))).toEqual(['none', expect.stringContaining('another address')])
    for (const lost of [() => new Response('bad gateway', { status: 502 }), () => new Error('socket closed'), () => new Response('<html>')]) expect(await comment(lost)).toEqual(['unknown', expect.stringContaining('not clear')])

    // Only a clear refusal of the first step can be tried again.
    let first: (() => Response) | undefined
    const tried = async (): Promise<{ open: () => Promise<[string, string]>; writes: () => unknown[] }> => {
      const { bot, repository, writes } = host(forge, { answer: ({ method }) => { const now = method === 'POST' ? first : undefined; if (now) first = undefined; return now?.() } })
      const proposal = await bot.compare(repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'x' }], signal)
      return { open: () => failure(proposal.open('bundsh/x', 'T', '', signal)), writes }
    }
    const no = await tried()
    first = () => Response.json({ message: 'try later' }, { status: 403 })
    expect(await no.open()).toEqual(['none', expect.stringContaining('try later')])
    expect(await no.open()).toEqual(['sent', ''])
    expect(await no.open()).toEqual(['none', expect.stringContaining('already')])
    const lost = await tried()
    first = () => new Response('bad gateway', { status: 502 })
    expect((await lost.open())[0]).toBe('unknown')
    expect(await lost.open()).toEqual(['none', expect.stringContaining('already')])
    expect(lost.writes()).toHaveLength(1)

    const refused = host(forge, { answer: ({ method, url }) => method === 'POST' && /pulls$|merge_requests$/u.test(url) ? Response.json({ message: 'no drafts here' }, { status: 422 }) : undefined })
    const proposal = await refused.bot.compare(refused.repository, 'helper', BASE, [{ path: 'src/a.ts', text: 'x' }], signal)
    expect(await failure(proposal.open('bundsh/x', 'T', '', signal))).toEqual(['branch', expect.stringContaining('no drafts here')])
    expect(await failure(proposal.open('bundsh/x', 'T', '', signal))).toEqual(['none', expect.stringContaining('already')])
  })
})

test('GitHub itself has its interface at another address, and each account and host its own key', async () => {
  const urls: string[] = []
  const ask = async (name: string): Promise<void> => {
    const repository = { forge: 'github', host: name, owner: 'team', name: 'demo' }
    const bot = new Bot({ repositoryFromRemote: () => repository }, { resolve: async () => ({ value: TOKEN }), set: async () => {}, unset: async () => {} }, async () => ['me'], (async (url: string) => { urls.push(url); return new Response('', { status: 401 }) }) as unknown as typeof fetch)
    expect(await failure(bot.comment(repository, 'helper', { number: 1, request: false }, 'x', signal))).toEqual(['none', expect.stringContaining('does not accept the token')])
  }
  await ask('github.com')
  await ask('acme.ghe.com')
  expect([...new Set(urls.map(url => new URL(url).host))]).toEqual(['api.github.com', 'api.acme.ghe.com'])
  const keys = [['a.b', 'c'], ['a', 'b.c'], ['a-b', 'c'], ['a_b', 'c'], ['a.b:1', 'c'], ['a_2d_b', 'c']].map(([name, account]) => keyOf({ host: name! }, account!))
  expect(new Set(keys).size).toBe(keys.length)
  for (const key of keys) expect(key).toMatch(/^[A-Za-z_][A-Za-z0-9_]*$/u)
  expect(keyOf({ host: 'GitHub.com' }, 'Bot')).toBe(keyOf({ host: 'github.com' }, 'bot'))
})

describe('the outbox', () => {
  function setting(outcome?: 'none' | 'branch' | 'unknown') {
    const folder = temp()
    const root = realpathSync.native(temp())
    writeFileSync(join(root, 'a.ts'), 'shown\n')
    const repository = { forge: 'github', host: 'github.com', owner: 'team', name: 'demo' }
    const store = new Store(temp())
    store.add(repository, 'helper')
    const log = new RunLog(folder)
    const session = newSessionId()
    const run = log.begin({ session, repository: 'github.com/team/demo', entry: 'comment:1', what: 'issue #12 of team/demo', writer: 'ann on github.com', writerId: '1', workspace: 'w', number: 12, request: false })
    log.place(run, root, 'dsh-1', BASE)
    const sent: unknown[] = []
    const state = { outcome }
    const send = async (what: unknown): Promise<string> => {
      // It is known as on its way before it leaves.
      expect(log.list()[0]).toMatchObject(Array.isArray(what) ? { draft: 'unknown' } : { reply: 'unknown' })
      sent.push(what)
      if (state.outcome) throw new BotError(`failed: ${state.outcome}`, state.outcome)
      return 'https://github.com/x'
    }
    const bot: BotService = {
      has: async () => true, save: async () => {}, forget: async () => {},
      comment: async (_repository, account, { number, request }, body) => send({ account, number, request, body }),
      compare: async (_repository, _account, base, files): Promise<Proposal> => ({ target: 'main', ahead: 0, files: files.map(({ path, text }) => ({ path, before: null, after: text })), open: async (branch, title, body) => send([base, files, branch, title, body]) }),
    }
    const outbox = new Outbox(store, log, () => bot, new Map([[session, 'I did it\u202e']]), signal)
    // Another bundsh with the same home.
    const other = (): { outbox: Outbox; close: () => void } => { const own = new RunLog(folder); return { outbox: new Outbox(store, own, () => bot, new Map(), signal), close: () => { own.close() } } }
    return { other, root, store, log, run, session, sent, state, outbox, letter: async (action: 'reply' | 'draft') => await outbox.change({ action, run }) as Letter, send: async (prepared: string, title = 'T', text = 'Hi') => await outbox.change({ action: 'send', prepared, title, text }) as Sent }
  }

  test('sends what was shown, also when the file changes afterwards, and once', async () => {
    const { root, log, run, session, sent, letter, send } = setting()
    await expect(letter('draft')).rejects.toThrow('still works')
    for (const path of ['a.ts', 'gone.ts']) log.wrote(session, path)
    log.end(run, 'done')
    const [one, two] = [await letter('draft'), await letter('draft')]
    expect(one).toMatchObject({ kind: 'draft', account: 'helper', title: 'Work on issue #12', text: 'I did it[U+202E]', again: false, draft: { target: 'main', files: [{ path: 'a.ts', isNew: true, diff: '@@ -1 +1 @@\n+shown' }] } })
    writeFileSync(join(root, 'a.ts'), 'swapped\n')
    expect(await send(one.prepared)).toEqual({ url: 'https://github.com/x' })
    expect(sent).toEqual([[BASE, [{ path: 'a.ts', text: 'shown\n' }], `bundsh/inbox-${run}-${session.slice(-8)}`, 'T', 'Hi']])
    await expect(send(one.prepared)).rejects.toThrow('not known any more')
    await expect(send(two.prepared)).rejects.toThrow('sent already')
    await expect(letter('draft')).rejects.toThrow('a draft of this run already')
    const reply = await letter('reply')
    // Two clicks at once.
    const both = await Promise.allSettled([send(reply.prepared), send(reply.prepared)])
    expect(both.map(({ status }) => status).toSorted()).toEqual(['fulfilled', 'rejected'])
    expect(sent.slice(1)).toEqual([{ account: 'helper', number: 12, request: false, body: 'Hi' }])
    expect(log.list()[0]).toMatchObject({ files: 2, reply: 'https://github.com/x', draft: 'https://github.com/x' })
    log.close()
  })

  test('remembers what is not clear, and lets the user correct what was refused', async () => {
    const { log, run, session, sent, state, letter, send, store } = setting('none')
    log.wrote(session, 'a.ts')
    log.end(run, 'done')
    const reply = await letter('reply')
    await expect(send(reply.prepared)).rejects.toThrow('failed: none')
    expect(log.list()[0]!.reply).toBeNull()
    state.outcome = 'unknown'
    await expect(send(reply.prepared)).rejects.toThrow('failed: unknown')
    await expect(send(reply.prepared)).rejects.toThrow('not known any more')
    expect(log.list()[0]!.reply).toBe('unknown')
    const again = await letter('reply')
    expect(again.again).toBe(true)
    // A refusal now says nothing about the first one.
    state.outcome = 'none'
    await expect(send(again.prepared)).rejects.toThrow('failed: none')
    expect(log.list()[0]!.reply).toBe('unknown')
    state.outcome = 'branch'
    const draft = await letter('draft')
    await expect(send(draft.prepared)).rejects.toThrow('failed: branch')
    expect(log.list()[0]!.draft).toBe(`branch ${draft.draft!.branch}`)
    await expect(letter('draft')).rejects.toThrow('already')
    // The repository was removed meanwhile.
    store.remove('github.com/team/demo')
    const before = sent.length
    await expect(send(again.prepared)).rejects.toThrow('not in the inbox')
    expect(sent).toHaveLength(before)
    log.close()
  })

  test('sends only while the log says what the user was shown, also between two processes', async () => {
    const { other, log, run, session, sent, state, letter, send } = setting('unknown')
    log.wrote(session, 'a.ts')
    log.end(run, 'done')
    const second = other()
    const elsewhere = async (prepared: string) => await second.outbox.change({ action: 'send', prepared, title: 'T', text: 'Hi' })
    const [one, two] = [await letter('reply'), await letter('reply')]
    const three = await second.outbox.change({ action: 'reply', run }) as Letter
    expect([one.again, two.again, three.again]).toEqual([false, false, false])
    await expect(send(one.prepared)).rejects.toThrow('failed: unknown')
    // The others did not warn about that one. A refusal of theirs must not make the log forget it either.
    state.outcome = 'none'
    await expect(send(two.prepared)).rejects.toThrow('open it again')
    await expect(elsewhere(three.prepared)).rejects.toThrow('open it again')
    expect(sent).toHaveLength(1)
    expect(log.list()[0]!.reply).toBe('unknown')

    // Both of these warn about the first try, but not about each other.
    const [four, five] = [await letter('reply'), await second.outbox.change({ action: 'reply', run }) as Letter]
    expect([four.again, five.again]).toEqual([true, true])
    state.outcome = 'unknown'
    await expect(send(four.prepared)).rejects.toThrow('failed: unknown')
    await expect(elsewhere(five.prepared)).rejects.toThrow('open it again')
    expect(sent).toHaveLength(2)
    second.close()

    // What a try leaves in the log never covers what another one learned meanwhile.
    const before = log.origin(run)!.reply
    const first = log.sending(run, 'reply', before)!
    const later = log.sending(run, 'reply', first)!
    log.refused(run, 'reply', first, null)
    expect(log.origin(run)!.reply).toBe(later)
    log.sent(run, 'reply', 'https://github.com/x')
    log.refused(run, 'reply', later, first)
    expect(log.origin(run)!.reply).toBe('https://github.com/x')
    expect(log.sending(run, 'reply', 'https://github.com/x')).toBeUndefined()
    log.close()
  })

  test.skipIf(process.platform === 'win32')('follows no link that came later, and sends only text', async () => {
    const { root, log, run, session, letter } = setting()
    log.wrote(session, 'a.ts')
    log.end(run, 'done')
    const outside = temp()
    writeFileSync(join(outside, 'key'), 'secret')
    rmSync(join(root, 'a.ts'))
    symlinkSync(join(outside, 'key'), join(root, 'a.ts'))
    await expect(letter('draft')).rejects.toThrow('leads out of the worktree')
    rmSync(join(root, 'a.ts'))
    for (const content of [Buffer.from([0xff, 0xfe]), Buffer.from('a\0b')]) {
      writeFileSync(join(root, 'a.ts'), content)
      await expect(letter('draft')).rejects.toThrow('is no text')
    }
    rmSync(join(root, 'a.ts'))
    await expect(letter('draft')).rejects.toThrow('changed no files')
    mkdirSync(join(root, 'a.ts'))
    await expect(letter('draft')).rejects.toThrow('no usual file')
    log.close()
  })
})
