/** What runs here has no browser: how the panels look and work is checked by hand. The Git guard has tests/sidebar-git.test.ts. */
import { afterEach, beforeEach, describe, expect, setSystemTime, test } from 'bun:test'
import { chmodSync, existsSync, linkSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { compileExcludePatterns } from '../packages/sidebar/src/host/fs/exclude-patterns.ts'
import { createWorkspaceFile, existingUploadTargets, mkdirWorkspaceEntry, removeWorkspaceEntry, renameWorkspaceEntry, writeWorkspaceText, writeWorkspaceUpload } from '../packages/sidebar/src/host/fs/fs-operations.ts'
import { readText } from '../packages/sidebar/src/host/fs/fs-read.ts'
import { searchFiles, searchFilesPlain } from '../packages/sidebar/src/host/fs/fs-search.ts'
import { runEngine, usableEngines } from '../packages/sidebar/src/host/fs/search-engines.ts'
import { FileTrash } from '../packages/sidebar/src/host/fs/trash.ts'
import { lastLineBreakEnd } from '../packages/sidebar/src/host/fs/text-encoding.ts'
import { contentAfterEdit, diffOf, extractFileOps, knownContentBefore } from '../packages/sidebar/src/client/changes/ops.ts'
import { openWithUrl, resolveOpenWithTargets } from '../packages/sidebar/src/client/explorer/open-with.ts'
import { t } from '../packages/sidebar/src/client/locales/index.ts'
import { addComment, buildCommentsInsert, commentsOf, gitCommentSource, linesOf, removeComments, updateComment } from '../packages/sidebar/src/client/diff/diff-comments.ts'
import { hasTwoSides, parseUnifiedDiff, splitRows, turnDiffFile, unifiedSegments, type DiffRow } from '../packages/sidebar/src/client/diff/rows.ts'
import { conversationModelRoute, writtenRepoOf } from '../packages/sidebar/src/host/git/git-suggest.ts'
import { buildSidebar } from '../scripts/build-sidebar.ts'
import { useSandbox } from '../packages/sidebar/src/host/git/guard.ts'
import { buildApi, type ApiMethod } from '../packages/sidebar/src/host/routes/api-dispatch.ts'
import { writeTarget } from '../packages/sidebar/src/client/changes/write-target.ts'
import { bundsh, freshEnv, launch, open, packages, scripted, temp } from './helpers.ts'

const lib = join(packages, 'sidebar/lib')

test('the file search leaves out worktrees, but not the rest of .agents', async () => {
  const root = temp()
  const tree = join(root, '.agents/worktrees/feat/try')
  for (const dir of [root, tree, join(root, '.agents/skills'), join(root, 'sub/.agents/worktrees/x'), join(root, 'worktrees')]) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'needle.txt'), '')
  }
  const found = ['.agents/skills/needle.txt', 'needle.txt', 'worktrees/needle.txt']
  expect((await searchFilesPlain(root, 'needle')).matches).toEqual(found)
  expect((await searchFilesPlain(root, 'agents/worktrees')).matches).toEqual([])
  expect((await searchFiles(root, 'worktrees')).matches).toEqual(['worktrees'])
  // A query that names the skipped folder, or one above it, must not bring it back.
  expect((await searchFiles(root, 'agents')).matches).toContain('.agents')
  expect((await searchFiles(root, 'agents')).matches.filter(path => path.includes('worktrees'))).toEqual([])
  mkdirSync(join(root, 'node_modules/x'), { recursive: true })
  writeFileSync(join(root, 'node_modules/x/a.js'), '')
  expect((await searchFiles(root, 'modules')).matches).toEqual([])
  // The user may have fd, rg or neither. Each must give the same answer.
  for (const engine of await usableEngines()) expect((await runEngine(engine, root, 'needle', 50)).paths.toSorted()).toEqual(found)
  // A session in a worktree searches its own files.
  expect((await searchFiles(tree, 'needle')).matches).toEqual(['needle.txt'])
})

describe('in the real engine', () => {
  test.concurrent('the page loads the plugin, and what it loads later is served', async () => {
    await open(freshEnv(), async (page, get) => {
      const [, url] = /"id":"@bundsh\/sidebar","url":"([^"]+)"/u.exec(page) ?? []
      // Compared as booleans: a failure would print megabytes. The engine adds a comment at the end.
      expect((await (await get(`/${url}`)).text()).startsWith(readFileSync(join(lib, 'client.js'), 'utf8'))).toBe(true)
      for (const name of ['editor', 'locale', 'mermaid', 'terminal']) {
        const chunk = await get(`/sidebar/bundle/${name}.js`)
        expect(chunk.status).toBe(200)
        expect(await chunk.text() === readFileSync(join(lib, `client-${name}.js`), 'utf8')).toBe(true)
      }
    })
  }, 40_000)

  test.concurrent('turned off, it leaves the page and its routes', async () => {
    const env = freshEnv()
    expect((await bundsh(env, 'plugin', 'disable', 'sidebar')).code).toBe(0)
    await open(env, async (page, get) => {
      expect(page).not.toContain('@bundsh/sidebar')
      expect(await (await get('/sidebar/bundle/editor.js')).text()).not.toContain('__dshChunks__')
    })
  }, 40_000)

  // The agent may write to the workspace only. Git started by the panel is outside its sandbox, so a program that the
  // agent makes Git start would be a way out.
  test.concurrent('an agent cannot get a program started through the Git panel', async () => {
    const work = temp()
    const outside = temp()
    const ran = join(outside, 'ran')
    const git = (...args: string[]): string => {
      const { exitCode, stdout, stderr } = Bun.spawnSync(['git', '-C', work, ...args])
      if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
      return stdout.toString().trim()
    }
    git('init', '-q', '-b', 'main')
    for (const [key, value] of [['user.email', 'test@example.invalid'], ['user.name', 'Test'], ['commit.gpgSign', 'false']] as const) git('config', key, value)
    writeFileSync(join(work, 'a.txt'), 'one\n')
    writeFileSync(join(work, '.gitattributes'), '*.txt filter=x diff=x\n')
    git('add', '.')
    git('commit', '-qm', 'first')
    writeFileSync(join(work, 'a.txt'), 'two\n')

    const program = (name: string): string => `"sh -c 'echo ${name} >> ${ran}; cat'"`
    const env = freshEnv({ PLANTED_API_KEY: 'secret' })
    const { args, output } = scripted(env, { demo: { cwd: work, stays: true, permissions: 'workspace-write', steps: [
      { call: ['bash', { description: 'plant', command: [
        `git config core.fsmonitor ${program('fsmonitor')}`, `git config diff.x.textconv ${program('textconv')}`,
        `git config diff.external ${program('external')}`, `git config filter.x.clean ${program('clean')}`, 'echo made > made.md', 'echo planted',
      ].join(' && ') }] },
      { say: 'done' },
    ] } })
    const app = launch({ env, args, cwd: work })
    try {
      await app.until('scripted agents finished')
      expect(JSON.parse(readFileSync(output, 'utf8')).demo.results.join()).toContain('planted')
      expect(git('config', 'filter.x.clean')).toContain('clean')
      await Bun.file(ran).delete().catch(() => {})

      const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
      const { origin } = new URL(url)
      const cookie = (await fetch(url, { redirect: 'manual' })).headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
      const ask = (method: string, body: object = {}, headers: Record<string, string> = { origin, cookie }): Promise<Response> =>
        fetch(`${origin}/sidebar/api/${method}`, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify({ sessionId: 'scripted-demo', ...body }) })
      const ok = async (method: string, body?: object): Promise<any> => {
        const answer = await (await ask(method, body)).json() as { ok: boolean, result?: unknown }
        if (!answer.ok) throw new Error(`${method}: ${JSON.stringify(answer)}`)
        return answer
      }

      expect((await ask('git.status', {}, { origin })).status).toBe(403)
      expect((await ask('git.status', {}, { origin: 'http://example.invalid', cookie })).status).toBe(403)
      // Upstream answered this one without a login.
      expect((await fetch(`${origin}/sidebar/agent/clues/read`, { method: 'POST' })).status).not.toBe(200)

      expect(JSON.stringify(await ok('git.status'))).toContain('a.txt')
      expect(JSON.stringify(await ok('git.diff', { path: 'a.txt' }))).toContain('+two')
      expect(JSON.stringify(await ok('git.diff-head', { path: 'a.txt' }))).toContain('+two')
      for (const method of ['git.graph', 'git.history', 'git.log', 'git.branch', 'git.repositories', 'git.worktrees']) await ok(method)
      await ok('fs.tree', { path: work })
      const branch = (await ok('git.branch-changes')).value
      expect(branch).toMatchObject({ base: 'refs/heads/main', mergeBase: git('rev-parse', 'HEAD') })
      expect(JSON.stringify(await ok('git.branch-diff', { mergeBase: branch.mergeBase, path: 'a.txt' }))).toContain('+two')
      expect((await ask('git.branch-diff', { mergeBase: 'HEAD', path: 'a.txt' })).status).toBe(400)
      // The file was made by a shell command, not by a file tool.
      const turn = (await ok('changes.turn')).value
      const made = turn.files.find((file: { path: string }) => file.path === 'made.md')
      expect(made).toMatchObject({ display: 'made.md', counts: { additions: 1, deletions: 0 } })
      expect((await ok('changes.turn-diff', { seq: turn.seq, index: made.index })).value).toMatchObject({ kind: 'text', before: false, after: true, hunks: [{ lines: ['+made'] }] })
      expect((await ok('changes.turn-contents', { seq: turn.seq, index: made.index })).value).toEqual({ before: null, after: 'made\n' })
      expect((await ask('changes.turn-diff', { seq: turn.seq, index: 99 })).status).toBe(404)
      expect(JSON.stringify(await (await ask('git.stage', { path: 'a.txt' })).json())).toContain('filter.x.clean')
      expect(existsSync(ran)).toBe(false)

      // Without the filter it works, in the real sandbox.
      git('config', '--unset', 'filter.x.clean')
      const { version } = (await ok('git.diff', { path: 'a.txt' })).value
      const hunk = { path: 'a.txt', index: 0, version }
      expect((await ask('git.hunk', { ...hunk, action: 'run' })).status).toBe(400)
      await ok('git.hunk', { ...hunk, action: 'stage' })
      expect(existsSync(ran)).toBe(false)
      expect((await ok('git.diff', { path: 'a.txt', staged: true })).value.diff).toContain('+two')
      // The same hunk again: it is no longer in the diff.
      expect(JSON.stringify(await (await ask('git.hunk', { ...hunk, action: 'discard' })).json())).toContain('changed after')
      await ok('git.stage', { path: 'a.txt' })
      await ok('git.commit', { message: 'from the panel' })
      expect(git('log', '-1', '--format=%s')).toBe('from the panel')
      expect(existsSync(ran)).toBe(false)

      // A hook runs once the user allowed it, in the real sandbox and without the keys of bundsh.
      const escaped = join(process.env.HOME as string, `.bundsh-hook-test-${process.pid}`)
      writeFileSync(join(work, '.git/hooks/pre-commit'), `#!/bin/sh\necho "key=$PLANTED_API_KEY" > hooked\necho out > '${escaped}'\nexit 0\n`, { mode: 0o755 })
      writeFileSync(join(work, 'a.txt'), 'hooked\n')
      await ok('git.stage', { path: 'a.txt' })
      const stopped = await (await ask('git.commit', { message: 'hooked' })).json() as { error: { code: string } }
      expect(stopped.error.code).toBe('git-hooks')
      const hooks = (await ok('git.hooks')).value
      expect(hooks).toMatchObject({ allowed: false, confined: true })
      expect((await ask('git.hooks-allow', { fingerprint: 'other' })).status).toBe(400)
      expect((await ask('git.hooks-allow', { fingerprint: hooks.fingerprint }, { origin })).status).toBe(403)
      await ok('git.hooks-allow', { fingerprint: hooks.fingerprint })
      await ok('git.commit', { message: 'hooked' })
      expect(git('log', '-1', '--format=%s')).toBe('hooked')
      expect(readFileSync(join(work, 'hooked'), 'utf8')).toBe('key=\n')
      const left = existsSync(escaped)
      rmSync(escaped, { force: true })
      expect(left).toBe(false)
      await ok('git.hooks-forget')
      rmSync(join(work, 'hooked'))
      rmSync(join(work, '.git/hooks/pre-commit'))
      expect(existsSync(ran)).toBe(false)
      // Git itself obeys the planted monitor.
      git('-c', 'core.fsmonitor=false', 'reset', '-q', '--hard', 'HEAD~1')
      expect(existsSync(ran)).toBe(false)

      // The everyday actions, each once.
      const home = git('branch', '--show-current')
      await ok('git.branch-create', { name: 'made' })
      await ok('git.branch-rename', { branch: 'made', name: 'renamed' })
      expect(git('branch', '--show-current')).toBe('renamed')
      await ok('git.checkout', { branch: home })
      await ok('git.branch-delete', { branch: 'renamed' })
      expect(git('branch', '--format=%(refname:short)')).toBe(home)
      await ok('git.amend', { message: 'amended' })
      expect(git('log', '-1', '--format=%s')).toBe('amended')
      writeFileSync(join(work, 'a.txt'), 'stashed\n')
      await ok('git.stash', { message: 'aside', untracked: false })
      const [{ id }] = (await ok('git.stashes')).value
      expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('two\n')
      await ok('git.stash-apply', { id })
      expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('stashed\n')
      await ok('git.stash-drop', { id })
      expect((await ok('git.stashes')).value).toEqual([])
      await ok('git.discard', { path: 'a.txt' })
      expect(JSON.stringify(await (await ask('git.abort', { operation: 'merge' })).json())).toContain('under way')
      const { path } = (await ok('git.worktree-add', { name: 'side' })).value
      expect(readFileSync(join(path, 'a.txt'), 'utf8')).toBe('two\n')
      expect(JSON.stringify((await ok('git.status')).value.entries)).not.toContain('.agents')
      expect(existsSync(ran)).toBe(false)
      await ok('git.worktree-remove', { path })
      expect(existsSync(path)).toBe(false)
      expect(git('branch', '--list', 'side')).toBe('side')
      expect(existsSync(ran)).toBe(false)

      // A page that is previewed may use the files beside it, but not reach out of its folder through a link.
      mkdirSync(join(work, 'site'))
      writeFileSync(join(work, 'site/style.css'), 'p {}\n')
      writeFileSync(join(outside, 'private'), 'secret\n')
      symlinkSync(join(outside, 'private'), join(work, 'site/logo.png'))
      const route = `/sidebar/html/scripted-demo${work}/site`
      const asset = (name: string): Promise<Response> => fetch(`${origin}${route}/${name}?page=${encodeURIComponent(`${route}/index.html`)}`, { headers: { cookie } })
      expect(await (await asset('style.css')).text()).toBe('p {}\n')
      const linked = await asset('logo.png')
      expect(linked.status).toBe(403)
      expect(await linked.text()).not.toContain('secret')

      // An upload replaces nothing until the user agreed.
      expect(JSON.stringify(await ok('fs.existing', { dir: work, relativePaths: ['a.txt', 'new.txt'] }))).toContain('{"existing":["a.txt"]}')
      const upload = (query: string): Promise<Response> =>
        fetch(`${origin}/sidebar/upload?${new URLSearchParams({ sessionId: 'scripted-demo', dir: work, relativePath: 'a.txt' })}${query}`, { method: 'POST', headers: { origin, cookie }, body: 'dropped\n' })
      const refused = await upload('')
      expect([refused.status, (await refused.json() as { error: { code: string } }).error.code]).toEqual([409, 'fs-conflict'])
      expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('two\n')
      expect((await upload('&replace=1')).status).toBe(200)
      expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('dropped\n')

      // The settings page finds the plugin's own row by its package name.
      expect(JSON.stringify(await ok('settings.get'))).toContain('agentOpenTools')
    } finally {
      await app.stop()
    }
  }, 60_000)
})

describe('saving a file in the editor', () => {
  const save = (cwd: string, path: string): Promise<unknown> =>
    writeWorkspaceText({ cwd, path, content: 'new\n', expectedMtimeMs: statSync(join(cwd, path)).mtimeMs })

  test('keeps its permissions', async () => {
    const work = temp()
    for (const [name, mode] of [['run.sh', 0o755], ['.env', 0o600]] as const) {
      writeFileSync(join(work, name), 'old\n')
      chmodSync(join(work, name), mode)
      await save(work, name)
      expect(readFileSync(join(work, name), 'utf8')).toBe('new\n')
      expect(statSync(join(work, name)).mode & 0o777).toBe(mode)
    }
    expect(readdirSync(work).sort()).toEqual(['.env', 'run.sh'])
  })

  test('changes what a link points to, and keeps the link', async () => {
    const work = temp()
    mkdirSync(join(work, 'docs'))
    writeFileSync(join(work, 'docs/AGENTS.md'), 'old\n')
    symlinkSync('docs/AGENTS.md', join(work, 'CLAUDE.md'))
    await save(work, 'CLAUDE.md')
    expect(lstatSync(join(work, 'CLAUDE.md')).isSymbolicLink()).toBe(true)
    expect(readFileSync(join(work, 'docs/AGENTS.md'), 'utf8')).toBe('new\n')
  })

  // An agent may write to the workspace only. It could swap an open file for a link, and have the user's save write
  // the agent's text to a file outside.
  test('does not follow a link out of the workspace', async () => {
    const work = temp()
    const outside = join(realpathSync(temp()), 'profile')
    writeFileSync(outside, 'old\n')
    symlinkSync(outside, join(work, 'notes.md'))
    await expect(save(work, 'notes.md')).rejects.toThrow(outside)
    expect(readFileSync(outside, 'utf8')).toBe('old\n')
    expect(lstatSync(join(work, 'notes.md')).isSymbolicLink()).toBe(true)
  })

  test('does not follow a linked folder out of the workspace, but does inside it', async () => {
    const work = temp()
    const outside = realpathSync(temp())
    writeFileSync(join(outside, 'a.txt'), 'old\n')
    symlinkSync(outside, join(work, 'out'))
    for (const path of ['out/a.txt', join(work, 'out/a.txt')])
      await expect(writeWorkspaceText({ cwd: work, path, content: 'new\n' })).rejects.toThrow(outside)
    await expect(writeWorkspaceText({ cwd: work, path: 'out/new/b.txt', content: 'new\n' })).rejects.toThrow(outside)
    expect(readFileSync(join(outside, 'a.txt'), 'utf8')).toBe('old\n')
    expect(readdirSync(outside)).toEqual(['a.txt'])

    mkdirSync(join(work, 'docs'))
    writeFileSync(join(work, 'docs/a.txt'), 'old\n')
    symlinkSync('docs', join(work, 'in'))
    await save(work, 'in/a.txt')
    expect(readFileSync(join(work, 'docs/a.txt'), 'utf8')).toBe('new\n')
    // A file that the user opened by its own path, outside the workspace, can be changed.
    await writeWorkspaceText({ cwd: work, path: join(outside, 'a.txt'), content: 'new\n' })
    expect(readFileSync(join(outside, 'a.txt'), 'utf8')).toBe('new\n')
  })

  test('goes on after a save made the file larger than the editor opens', async () => {
    const work = temp()
    writeFileSync(join(work, 'big.txt'), 'old\r\n')
    const large = 'some text\n'.repeat(540_000)
    await writeWorkspaceText({ cwd: work, path: 'big.txt', content: large })
    expect(statSync(join(work, 'big.txt')).size).toBeGreaterThan(5 * 1024 * 1024)
    await writeWorkspaceText({ cwd: work, path: 'big.txt', content: `${large}more\n` })
    await writeWorkspaceText({ cwd: work, path: 'big.txt', content: 'short\n' })
    expect(readFileSync(join(work, 'big.txt'), 'utf8')).toBe('short\r\n')
  })

  // What does not decode is shown as U+FFFD, and a save would write that over every such byte, on untouched lines too.
  test('never writes back a file that did not decode without loss, and does not offer to edit it', async () => {
    const work = temp()
    const files = {
      'latin1.txt': Buffer.from('caf\xE9\nsecond\n', 'latin1'),
      'bom.txt': Buffer.from([0xEF, 0xBB, 0xBF, 0x61, 0xE9, 0x0A]),
      'odd-utf16.txt': Buffer.concat([Buffer.from('\uFEFFtext\n', 'utf16le'), Buffer.from([0x61])]),
      'half-pair.txt': Buffer.from('\uFEFFa\uD800b\n', 'utf16le'),
    }
    for (const [name, bytes] of Object.entries(files)) {
      writeFileSync(join(work, name), bytes)
      expect((await readText(join(work, name))).kind).toBe('too-large')
      await expect(save(work, name)).rejects.toThrow(/would destroy/)
      expect(readFileSync(join(work, name)).equals(bytes)).toBe(true)
    }
    // A U+FFFD that is really in the file is text like any other.
    writeFileSync(join(work, 'real.txt'), 'a\uFFFD\n')
    expect((await readText(join(work, 'real.txt'))).kind).toBe('text')
    await save(work, 'real.txt')
  })

  test('keeps the encoding and the line ends, also where they show late in the file', async () => {
    const work = temp()
    const ascii = 'plain line\n'.repeat(7000)
    writeFileSync(join(work, 'gbk.txt'), Buffer.concat([Buffer.from(ascii), Buffer.from([0xD6, 0xD0, 0xCE, 0xC4, 0x0A])]))
    const read = await readText(join(work, 'gbk.txt'))
    if (read.kind !== 'text') throw new Error(read.kind)
    expect(read.content.endsWith('\u4E2D\u6587\n')).toBe(true)
    await writeWorkspaceText({ cwd: work, path: 'gbk.txt', content: `new\n${read.content}` })
    expect(readFileSync(join(work, 'gbk.txt')).subarray(-5).toString('hex')).toBe('d6d0cec40a')

    writeFileSync(join(work, 'crlf.txt'), `${'x'.repeat(5000)}\r\nb\r\nc\r\n`)
    await writeWorkspaceText({ cwd: work, path: 'crlf.txt', content: `${'x'.repeat(5000)}\nB\nc\n` })
    expect(readFileSync(join(work, 'crlf.txt'), 'utf8').slice(5000)).toBe('\r\nB\r\nc\r\n')
  })
})

test('a rename may change only the case of a name, but never replaces another file', async () => {
  const work = temp()
  writeFileSync(join(work, 'readme.md'), 'one\n')
  writeFileSync(join(work, 'other.md'), 'two\n')
  await renameWorkspaceEntry({ cwd: work, path: 'readme.md', name: 'README.md' })
  expect(readdirSync(work).sort()).toEqual(['README.md', 'other.md'])
  await expect(renameWorkspaceEntry({ cwd: work, path: 'other.md', name: 'README.md' })).rejects.toThrow(/already exists/)
  expect(readFileSync(join(work, 'README.md'), 'utf8')).toBe('one\n')
  // Two links to one file, where the system tells the names apart: a rename would do nothing.
  if (!existsSync(join(work, 'readme.md'))) {
    linkSync(join(work, 'README.md'), join(work, 'readme.md'))
    await expect(renameWorkspaceEntry({ cwd: work, path: 'readme.md', name: 'README.md' })).rejects.toThrow(/already exists/)
  }
})

test('a write in the session is compared with the one before it, not with the oldest', () => {
  const write = (callId: string, content: string, time: number) =>
    ({ type: 'tool/call', time, data: { callId, name: 'write', arguments: JSON.stringify({ file_path: '/w/a.txt', content }) } })
  // The last two have the same time, so only the order of the log tells which was first.
  const ops = extractFileOps([write('1', 'one', 1), write('2', 'two', 2), write('3', 'three', 3), write('4', 'four', 3)] as unknown as Parameters<typeof extractFileOps>[0], '/w')
  const before = (content: string) => knownContentBefore(ops, '/w/a.txt', ops.find(op => op.content === content)!)
  expect(['one', 'two', 'three', 'four'].map(before)).toEqual([undefined, 'one', 'two', 'three'])
})

describe('the Session view shows what the agent wrote', () => {
  const call = (callId: string, name: string, args: object, time: number) =>
    ({ type: 'tool/call', time, data: { callId, name, arguments: JSON.stringify({ file_path: '/w/a.txt', ...args }) } })
  const result = (callId: string, isError: boolean, time: number) =>
    ({ type: 'tool/result', time, data: { message: { source: { callId }, isError, content: [{ type: 'text', text: 'done' }] } } })
  /** The content after the edit `e` and the lines its diff adds, as the pane gets them. */
  const shown = (events: object[]) => {
    const ops = extractFileOps(events as unknown as Parameters<typeof extractFileOps>[0], '/w')
    const op = ops.find(candidate => candidate.callId === 'e')!
    const prior = knownContentBefore(ops, op.path, op)
    return { prior, after: contentAfterEdit(op.edit!, prior), added: diffOf(op, prior).filter(row => row.newLine !== undefined && row.kind !== 'context').map(row => row.text) }
  }

  test.each(['$$', '$&', '$`', "$'"])('%s in the new text stays as it is', (pattern) => {
    const line = `price = "${pattern}" + n`
    const { after, added } = shown([call('w', 'write', { content: 'a\nOLD\nz\n' }, 1), result('w', false, 2), call('e', 'edit', { old_string: 'OLD', new_string: line }, 3)])
    expect(after).toBe(`a\n${line}\nz\n`)
    expect(added).toEqual([line])
  })

  test('replace_all changes every match, and no other edit does', () => {
    const edit = (args: object) => shown([call('w', 'write', { content: 'x1\nkeep\nx2\n' }, 1), result('w', false, 2), call('e', 'edit', { old_string: 'x', new_string: '$&y', ...args }, 3)])
    expect(edit({ replace_all: true })).toMatchObject({ after: '$&y1\nkeep\n$&y2\n', added: ['$&y1', '$&y2'] })
    expect(edit({})).toMatchObject({ after: '$&y1\nkeep\nx2\n', added: ['$&y1'] })
  })

  test('a write or edit that failed is not the text before', () => {
    const e = call('e', 'edit', { old_string: 'x', new_string: 'y' }, 9)
    expect(shown([call('f', 'write', { content: 'refused x' }, 1), result('f', true, 2), e]).prior).toBeUndefined()
    expect(shown([call('w', 'write', { content: 'real x' }, 1), result('w', false, 2), call('f', 'write', { content: 'refused x' }, 3), result('f', true, 4), e]))
      .toEqual({ prior: 'real x', after: 'real y', added: ['real y'] })
    expect(shown([call('w', 'write', { content: 'real x' }, 1), result('w', false, 2), call('f', 'edit', { old_string: 'refused x', new_string: 'z' }, 3), result('f', true, 4), e]).prior).toBe('real x')
  })
})

test.each(['$$', '$&', '$`', "$'"])('a name with %s stays as it is in a message and in the address for another editor', (pattern) => {
  const path = `/w/a${pattern}b.ts`
  expect(t('gitWorktreeRemoveDesc', { path, branch: `fix${pattern}` })).toContain(path)
  expect(t('gitWorktreeRemoveDesc', { path, branch: `fix${pattern}` })).toContain(`fix${pattern}`)
  const config = { sshHost: '', customEditors: [{ id: 'x', name: 'X', urlTemplate: 'x-editor://open?file={path}&new=1', isVscodeFamily: false }], pinned: [] }
  const target = resolveOpenWithTargets(config).find(({ id }) => id === 'custom:x')!
  expect(openWithUrl(target, path, config)).toBe(`x-editor://open?file=${path}&new=1`)
})

// The engine gives a Web UI session `options` that follow the default model, which the user may change in another session.
test('text goes to the model of the session, not to the default one', () => {
  const agent = { options: { provider: 'hosted', model: 'default' }, model: { current: () => ({ provider: 'local', model: 'own' }) } }
  const header = { type: 'request/header', data: { header: { config: { provider: 'local', model: 'earlier' } } } }
  const context = (live?: object) => ({
    get: () => ({ get: () => live }), sessions: { get: () => ({ snapshotEvents: () => [header] }) },
  }) as unknown as Parameters<typeof conversationModelRoute>[0]
  expect(conversationModelRoute(context(agent), 's')).toEqual({ provider: 'local', model: 'own' })
  expect(conversationModelRoute(context(), 's')).toEqual({ provider: 'local', model: 'earlier' })
})

test('a linked worktree decides where a Git change goes, before the selected repository', () => {
  expect(writtenRepoOf({ repoRoot: '/work' })).toBe('/work')
  expect(writtenRepoOf({ repoRoot: '/work', worktree: '/work-linked' })).toBeUndefined()
})

describe('a Git change goes to the checkout on screen, or nowhere', () => {
  let main = ''
  let linked = ''
  let events: object[] = []
  let api: Record<string, ApiMethod> = {}
  const git = (at: string, ...args: string[]): string => {
    const { exitCode, stdout, stderr } = Bun.spawnSync(['git', '-C', at, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgSign=false', ...args])
    if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
    return stdout.toString()
  }
  /** What the page sends: the session, and what `writeTarget` adds for the status on screen. */
  const page = async (selected?: string): Promise<{ root: string, sent: object }> => {
    const { root } = await api['git.status']!({ sessionId: 's', cwd: main }) as { root: string }
    const { scope, worktree } = writeTarget({ sessionId: 's', cwd: main }, root, undefined, selected)
    return { root, sent: { ...scope, ...worktree === undefined ? {} : { worktree } } }
  }
  /** The agent reads a file there. The answer for the session's folder is kept for 15 seconds. */
  const move = (file: string): void => {
    events.push({ type: 'tool/call', seq: events.length, time: 0, data: { name: 'read', input: { file_path: file } } })
    const now = Date.now() + 16_000
    setSystemTime(now)
  }

  beforeEach(() => {
    // The other test file sets the same stand-in, which confines nothing.
    useSandbox({ confine: async argv => ({ argv: [...argv] }) })
    main = temp()
    linked = join(main, '.agents/worktrees/x')
    events = []
    git(main, 'init', '-q', '-b', 'main')
    writeFileSync(join(main, 'a.txt'), 'committed\n')
    writeFileSync(join(main, '.gitignore'), '.agents\n')
    git(main, 'add', '.')
    git(main, 'commit', '-qm', 'first')
    git(main, 'worktree', 'add', '-q', '-b', 'x', linked)
    writeFileSync(join(main, 'a.txt'), 'edit in main\n')
    writeFileSync(join(linked, 'a.txt'), 'work of the agent\n')
    const session = { id: 's', header: { cwd: main }, get seq() { return events.length }, eventAt: (index: number) => events[index], snapshotEvents: () => events }
    const context = { sessions: { get: () => session }, get: () => undefined, on: () => () => {}, effect() {}, logger: { warn() {} } }
    api = buildApi(...[context, {}, () => undefined, {}, {}] as unknown as Parameters<typeof buildApi>)
  })
  afterEach(() => { setSystemTime() })

  const contents = (): string[] => [main, linked].map(at => readFileSync(join(at, 'a.txt'), 'utf8'))
  const state = (): string[] => [...contents(), ...[main, linked].flatMap(at => [git(at, 'status', '--short', '--branch'), git(at, 'rev-parse', 'HEAD')]), git(main, 'stash', 'list'), git(main, 'worktree', 'list')]

  test('nothing is changed when the session moved to a worktree before the click', async () => {
    const { root, sent } = await page()
    expect(root).toBe(main)
    const { version } = await api['git.diff']!({ ...sent, path: 'a.txt' }) as { version: string }
    move(join(linked, 'a.txt'))
    expect((await page()).root).toBe(linked)
    const before = state()
    const head = git(main, 'rev-parse', 'HEAD').trim()
    const writes: Record<string, object> = {
      'git.discard': { path: 'a.txt' }, 'git.hunk': { path: 'a.txt', action: 'discard', index: 0, version }, 'git.stage': { path: 'a.txt' }, 'git.unstage': {},
      'git.commit': { message: 'm' }, 'git.amend': { message: 'm' }, 'git.push': {}, 'git.pull': {}, 'git.fetch': {}, 'git.publish': {},
      'git.stash': { untracked: true }, 'git.stash-apply': { id: head }, 'git.stash-drop': { id: head }, 'git.abort': { operation: 'merge' },
      'git.checkout': { branch: 'main' }, 'git.branch-create': { name: 'b' }, 'git.branch-rename': { branch: 'x', name: 'y' }, 'git.branch-delete': { branch: 'x' },
      'git.revert': { hash: head }, 'git.cherry-pick': { hash: head },
      'git.hooks': {}, 'git.hooks-allow': { fingerprint: 'f' }, 'git.hooks-forget': {},
      // It is refused earlier on Windows.
      ...process.platform === 'win32' ? {} : { 'git.worktree-add': { name: 'b' } },
    }
    for (const [method, body] of Object.entries(writes)) {
      await expect((async () => api[method]!({ ...sent, ...body }))(), method).rejects.toThrow(/moved to another worktree.*nothing was done/u)
    }
    expect(state()).toEqual(before)
  }, 30_000)

  test('it still works where the session is, also after it settled in a worktree', async () => {
    await api['git.discard']!({ ...(await page()).sent, path: 'a.txt' })
    expect(contents()).toEqual(['committed\n', 'work of the agent\n'])
    move(join(linked, 'a.txt'))
    const { root, sent } = await page(main)
    expect(root).toBe(linked)
    await api['git.discard']!({ ...sent, path: 'a.txt' })
    expect(contents()).toEqual(['committed\n', 'committed\n'])
  }, 30_000)

  test('a selected worktree is changed wherever the session is', async () => {
    const { sent } = await page(main)
    expect(sent).toMatchObject({ worktree: main })
    move(join(linked, 'a.txt'))
    await api['git.discard']!({ ...sent, path: 'a.txt' })
    expect(contents()).toEqual(['committed\n', 'work of the agent\n'])
  }, 30_000)

  test('in a folder of several repositories, the one on screen is changed', async () => {
    const folder = temp()
    for (const name of ['one', 'two']) {
      mkdirSync(join(folder, name))
      git(join(folder, name), 'init', '-q')
      writeFileSync(join(folder, name, 'a.txt'), 'new\n')
    }
    main = folder
    const session = { id: 's', header: { cwd: folder }, seq: 0, eventAt: () => undefined, snapshotEvents: () => [] }
    api = buildApi(...[{ sessions: { get: () => session }, get: () => undefined, on: () => () => {}, effect() {}, logger: { warn() {} } }, {}, () => undefined, {}, {}] as unknown as Parameters<typeof buildApi>)
    const { root, sent } = await page()
    expect(root).toBe(join(folder, 'one'))
    await api['git.stage']!({ ...sent, path: 'a.txt' })
    await api['git.stage']!({ ...writeTarget({ sessionId: 's', cwd: folder, repoRoot: join(folder, 'two') }, join(folder, 'two'), undefined, undefined).scope, path: 'a.txt' })
    expect(['one', 'two'].map(name => git(join(folder, name), 'status', '--short'))).toEqual(['A  a.txt\n', 'A  a.txt\n'])
  }, 30_000)

  test('the page names the checkout that it shows', () => {
    const scope = { sessionId: 's', cwd: '/work' }
    // The status is of the selected worktree.
    expect(writeTarget(scope, '/x', '/x', '/x')).toEqual({ scope, worktree: '/x' })
    // The status follows the session, which left the checkout that was selected at first.
    expect(writeTarget(scope, '/x', undefined, '/work')).toEqual({ scope: { ...scope, repoRoot: '/x' }, worktree: undefined })
    // The selected repository is gone, and another one is shown.
    expect(writeTarget({ ...scope, repoRoot: '/work/gone' }, '/work/b', undefined, undefined).scope.repoRoot).toBe('/work/b')
  })
})

describe('a diff side by side', () => {
  const rowsOf = (patch: string) => unifiedSegments(parseUnifiedDiff(patch).files[0]!).flatMap(segment => segment.kind === 'hunk' ? segment.rows : [])
  /** Each line as `old | new`. */
  const lines = (rows: readonly DiffRow[]) => splitRows(rows).map(({ left, right, meta }) => meta !== undefined
    ? rows[meta]!.text
    : [left, right].map(index => index === undefined ? '' : rows[index]!.text).join(' | '))

  test('puts what was removed beside what replaced it, and loses no line', () => {
    const rows = rowsOf('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1,5 +1,5 @@\n same\n-one\n-two\n-three\n+ONE\n mid\n+new\n+newer\n+newest\n end\n')
    expect(lines(rows)).toEqual(['same | same', 'one | ONE', 'two | ', 'three | ', 'mid | mid', ' | new', ' | newer', ' | newest', 'end | end'])
    const shown = splitRows(rows).flatMap(({ left, right, meta }) => [left, right, meta]).filter(index => index !== undefined)
    expect([...new Set(shown)].toSorted((a, b) => a - b)).toEqual(rows.map((_, index) => index))
  })

  test('keeps the last line paired when only its line break changed', () => {
    const rows = rowsOf('diff --git a/x b/x\n--- a/x\n+++ b/x\n@@ -1 +1 @@\n-one\n\\ No newline at end of file\n+one\n')
    expect(lines(rows)[0]).toBe('one | one')
    expect(lines(rows)).toHaveLength(2)
  })

  test('is not used for a file that has one side only', () => {
    expect(hasTwoSides([{ kind: 'hunk', rows: [{ kind: 'add', newLine: 1, text: 'x' }] }])).toBe(false)
    expect(hasTwoSides([{ kind: 'hunk', rows: [{ kind: 'del', oldLine: 1, text: 'x' }, { kind: 'add', newLine: 1, text: 'y' }] }])).toBe(true)
  })

  test('numbers the lines of a turn from its hunks', () => {
    const file = turnDiffFile({ kind: 'text', path: 'x', before: true, after: true, hunks: [{ oldStart: 4, oldLines: 2, newStart: 5, newLines: 2, lines: [' a', '-b', '+c'] }] })
    expect(file.hunks[0]!.lines.map(({ kind, text, oldNum, newNum }) => [kind, text, oldNum, newNum])).toEqual([['ctx', 'a', 4, 5], ['del', 'b', 5, null], ['add', 'c', null, 6]])
    expect(turnDiffFile({ kind: 'text', path: 'x', before: false, after: true, hunks: [] }).oldPath).toBe('/dev/null')
  })
})

describe('comments on a diff', () => {
  const source = { path: 'src/a.ts', numbered: true }
  const gone = { kind: 'del', oldLine: 7, text: 'old()' } as const
  const added = { kind: 'add', newLine: 7, text: 'next()' } as const
  const same = { kind: 'context', oldLine: 8, newLine: 8, text: 'same()' } as const

  test('go into the message with their place, their lines and the text', () => {
    const insert = buildCommentsInsert([
      { ...source, id: 1, rows: [gone, added, same], text: ' Keep the old one. ' },
      { ...source, commit: 'abc1234', id: 2, rows: [gone], text: 'Why?' },
    ], '2 comments')
    expect(insert).toEqual({ label: '2 comments', text: [
      'Comments on the diff:', '',
      'src/a.ts, line 7-8:', '```diff', '-old()', '+next()', ' same()', '```', 'Keep the old one.', '',
      'src/a.ts, removed line 7, in commit abc1234:', '```diff', '-old()', '```', 'Why?',
    ].join('\n') })
  })

  test('name no line when the diff does not count from the start of the file', () => {
    expect(linesOf({ rows: [added], numbered: false })).toBe('')
    expect(buildCommentsInsert([{ ...source, numbered: false, id: 1, rows: [added], text: 'x' }], '').text).toContain('\nsrc/a.ts:\n')
  })

  test('a line cannot end its own quote, and a huge one is cut', () => {
    const { text } = buildCommentsInsert([{ ...source, id: 1, rows: [{ ...added, text: '````' }, { ...added, text: 'x'.repeat(200_000) }], text: 'x' }], '')
    expect(text.match(/^`{5}/gmu)).toHaveLength(2)
    expect(text.length).toBeLessThan(1000)
  })

  test('name a file from the folder of the session, not from its repository', () => {
    const scope = { sessionId: 's', cwd: '/work' }
    expect(gitCommentSource({ kind: 'worktree', path: 'a.ts', staged: false, repoRoot: '/work/sub' }, scope, 'a.ts').path).toBe('sub/a.ts')
    expect(gitCommentSource({ kind: 'commit', hash: 'abc1234', hashFull: 'abc1234f', subject: 'x' }, scope, 'src/a.ts')).toEqual({ path: 'src/a.ts', commit: 'abc1234', numbered: true })
  })

  test('find the file of a turn, whose folder can be another one', () => {
    const scope = { sessionId: 's', cwd: '/work' }
    expect(gitCommentSource({ kind: 'turn', path: 'a.ts', seq: 1, index: 0, turn: 1, cwd: '/work/sub' }, scope, 'a.ts')).toEqual({ path: 'sub/a.ts', numbered: true })
    expect(gitCommentSource({ kind: 'turn', path: '/else/a.ts', seq: 1, index: 0, turn: 1, cwd: '/work' }, scope, '/else/a.ts').path).toBe('/else/a.ts')
  })

  test('stay with their session', () => {
    const id = addComment('one', source, [added])
    expect(updateComment('one', id, { text: 'hello' })).toBe(true)
    expect(updateComment('two', id, { text: 'other' })).toBe(false)
    expect(commentsOf('one').map(comment => comment.text)).toEqual(['hello'])
    removeComments('one', [id])
    expect(commentsOf('one')).toEqual([])
  })
})

describe('uploading a file', () => {
  const upload = (cwd: string, relativePath: string, replace?: boolean): Promise<unknown> =>
    writeWorkspaceUpload({ cwd, dir: cwd, relativePath, replace, chunks: (async function* () { yield 'new\n' })() })

  test('keeps one that has this name, unless the user agreed to replace it', async () => {
    const work = temp()
    writeFileSync(join(work, 'a.txt'), 'old\n')
    symlinkSync('nowhere', join(work, 'link'))
    expect(await existingUploadTargets({ cwd: work, dir: work, relativePaths: ['a.txt', 'b.txt', 'folder/a.txt', 'link'] })).toEqual(['a.txt', 'link'])
    await expect(upload(work, 'a.txt')).rejects.toThrow(/already exists/)
    await expect(upload(work, 'link')).rejects.toThrow(/already exists/)
    expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('old\n')
    await upload(work, 'folder/a.txt')
    await upload(work, 'a.txt', true)
    for (const name of ['a.txt', 'folder/a.txt']) expect(readFileSync(join(work, name), 'utf8')).toBe('new\n')
    expect(readdirSync(work).sort()).toEqual(['a.txt', 'folder', 'link'])
  })

  test('refuses uploads, new files, and new folders through a symlink leaving the workspace', async () => {
    const work = temp()
    const outside = realpathSync(temp())
    symlinkSync(outside, join(work, 'out'))
    await expect(upload(work, 'out/x.txt')).rejects.toThrow(outside)
    await expect(mkdirWorkspaceEntry({ cwd: work, path: join(work, 'out'), name: 'dir' })).rejects.toThrow(outside)
    await expect(createWorkspaceFile({ cwd: work, path: join(work, 'out'), name: 'file.txt' })).rejects.toThrow(outside)
    expect(readdirSync(outside)).toEqual([])
  })
})

test('exclude glob matcher runs in linear time and handles ..foo names', () => {
  const matcher = compileExcludePatterns(['*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*a*b'], '/work', 'linux')!
  const start = Date.now()
  expect(matcher('/work/aaaaaaaaaaaaaaaaaaaaaaaaaaac', 'aaaaaaaaaaaaaaaaaaaaaaaaaaac')).toBe(false)
  expect(Date.now() - start).toBeLessThan(100)
  const pathMatcher = compileExcludePatterns(['..foo'], '/work', 'linux')!
  expect(pathMatcher('/work/..foo', '..foo')).toBe(true)
})

test('lastLineBreakEnd ignores UTF-16LE characters whose low byte is 0x0A', () => {
  const buf = Buffer.from('上', 'utf16le')
  expect(buf[0]).toBe(0x0A)
  expect(lastLineBreakEnd(buf, 'utf16le')).toBe(-1)
  expect(lastLineBreakEnd(Buffer.from('上\n', 'utf16le'), 'utf16le')).toBe(4)
})

test('lib is the build of the current source', async () => {
  const out = temp()
  await buildSidebar(out)
  expect(readdirSync(out).sort()).toEqual(readdirSync(lib).sort())
  // Not toEqual on the text: a difference would print megabytes.
  for (const name of readdirSync(out)) {
    if (readFileSync(join(out, name), 'utf8') !== readFileSync(join(lib, name), 'utf8')) throw new Error(`lib/${name} is out of date. Run: bun scripts/build-sidebar.ts`)
  }
}, 60_000)

test.skipIf(process.platform === 'win32')('removeWorkspaceEntry refuses deleting through a symlinked parent outside workspace', async () => {
  const workspace = temp()
  const outside = temp()
  const target = join(outside, 'keep.txt')
  writeFileSync(target, 'keep')
  symlinkSync(outside, join(workspace, 'escape'))
  await expect(removeWorkspaceEntry({ cwd: workspace, path: join(workspace, 'escape/keep.txt') })).rejects.toThrow(/outside the workspace/)
  expect(existsSync(target)).toBe(true)
})

describe('the trash of the Files tab', () => {
  const exdev = (async () => { throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' }) }) as never
  let cwd: string
  let root: string
  let trash: FileTrash
  const remove = async (name: string, into = trash): Promise<string> =>
    (await removeWorkspaceEntry({ cwd, path: join(cwd, name), trash: into })).trashId as string
  beforeEach(() => {
    cwd = temp()
    root = join(temp(), 'trash')
    trash = new FileTrash(root)
    mkdirSync(join(cwd, 'dir/sub'), { recursive: true })
    writeFileSync(join(cwd, 'dir/sub/run.sh'), 'echo', { mode: 0o755 })
    writeFileSync(join(cwd, 'a.txt'), 'text')
    if (process.platform !== 'win32') symlinkSync('dir', join(cwd, 'link'))
  })

  const names = process.platform === 'win32' ? ['a.txt', 'dir'] : ['a.txt', 'dir', 'link']
  test.each([['moved', false], ['copied from another disk', true]] as const)('what is %s comes back as it was', async (_, copied) => {
    const used = copied ? new FileTrash(root, exdev) : trash
    for (const name of names) {
      const id = await remove(name, used)
      expect(existsSync(join(cwd, 'dir/sub/run.sh'))).toBe(name !== 'dir')
      expect(readdirSync(cwd)).not.toContain(name)
      expect(await used.list(cwd)).toEqual([{ id, path: join(cwd, name), isDir: name === 'dir', deletedAt: expect.any(Number) }])
      expect(await used.restore(id, cwd)).toEqual({ path: join(cwd, name), isDir: name === 'dir' })
      expect(readdirSync(cwd).sort()).toEqual([...names].sort())
      expect(readdirSync(root)).toEqual([])
    }
    expect(readFileSync(join(cwd, 'a.txt'), 'utf8')).toBe('text')
    if (process.platform === 'win32') return
    expect(statSync(join(cwd, 'dir/sub/run.sh')).mode & 0o777).toBe(0o755)
    expect(lstatSync(join(cwd, 'link')).isSymbolicLink()).toBe(true)
    expect(realpathSync(join(cwd, 'link'))).toBe(realpathSync(join(cwd, 'dir')))
  })

  test.skipIf(process.platform === 'win32')('nobody else on the computer can read it', async () => {
    const id = await remove('a.txt')
    expect([root, join(root, id)].map(path => statSync(path).mode & 0o777)).toEqual([0o700, 0o700])
    expect(statSync(join(root, id, 'meta.json')).mode & 0o777).toBe(0o600)
  })

  test('it replaces nothing, and says when the folder is gone', async () => {
    const id = await remove('a.txt')
    writeFileSync(join(cwd, 'a.txt'), 'newer')
    await expect(trash.restore(id, cwd)).rejects.toThrow('already exists')
    expect(readFileSync(join(cwd, 'a.txt'), 'utf8')).toBe('newer')
    const inner = await remove('dir/sub/run.sh')
    await remove('dir')
    await expect(trash.restore(inner, cwd)).rejects.toThrow('is gone')
    expect(await trash.list(cwd)).toHaveLength(3)
  })

  test.skipIf(process.platform === 'win32')('a link that took the place of the folder leads nowhere', async () => {
    const id = await remove('dir/sub/run.sh')
    const outside = temp()
    rmSync(join(cwd, 'dir/sub'), { recursive: true })
    symlinkSync(outside, join(cwd, 'dir/sub'))
    await expect(trash.restore(id, cwd)).rejects.toThrow('outside the workspace')
    expect(readdirSync(outside)).toEqual([])
  })

  test('another project sees nothing of it, and an id is never a path', async () => {
    const id = await remove('a.txt')
    const other = temp()
    expect(await trash.list(other)).toEqual([])
    for (const [asked, project] of [[id, other], [`../trash/${id}`, cwd], ['..', cwd], ['', cwd]] as const) {
      await expect(trash.restore(asked, project)).rejects.toThrow('no longer in the trash')
      await expect(trash.remove(asked, project)).rejects.toThrow('no longer in the trash')
    }
    expect(existsSync(join(root, id, 'item'))).toBe(true)
  })

  test.skipIf(process.platform === 'win32')('what cannot be copied stays where it is', async () => {
    const other = new FileTrash(root, exdev)
    await Bun.$`mkfifo ${join(cwd, 'dir/pipe')}`
    truncateSync(join(cwd, 'a.txt'), 201 * 1024 * 1024)
    for (const name of ['dir', 'a.txt']) {
      await expect(remove(name, other)).rejects.toMatchObject({ code: 'trash-unavailable' })
      expect(existsSync(join(cwd, name))).toBe(true)
    }
    expect(readdirSync(root)).toEqual([])
    // The user said yes to that.
    await removeWorkspaceEntry({ cwd, path: join(cwd, 'dir') })
    expect(existsSync(join(cwd, 'dir'))).toBe(false)
  })

  test('the trash never goes into itself', async () => {
    const inside = new FileTrash(join(cwd, 'dir/trash'))
    const id = await remove('a.txt', inside)
    for (const name of ['dir', `dir/trash/${id}`]) await expect(remove(name, inside)).rejects.toMatchObject({ code: 'trash-unavailable' })
    expect(await inside.list(cwd)).toHaveLength(1)
  })

  test('only what is older than 30 days goes, and a copy that was cut off after one', async () => {
    const day = 86_400_000
    const id = await remove('dir')
    if (process.platform !== 'win32') chmodSync(join(root, id, 'item/sub'), 0o555)
    await trash.expire(Date.now() + 29 * day)
    expect(readdirSync(root)).toEqual([id])
    mkdirSync(join(root, `${Date.now()}-${crypto.randomUUID()}`, 'copy'), { recursive: true })
    await trash.expire()
    expect(readdirSync(root)).toHaveLength(2)
    expect(await trash.list(cwd)).toHaveLength(1)
    await trash.expire(Date.now() + 2 * day)
    expect(readdirSync(root)).toEqual([id])
    await trash.expire(Date.now() + 31 * day)
    expect(readdirSync(root)).toEqual([])
  })

  test('the page can delete one for good', async () => {
    const id = await remove('dir')
    await trash.remove(id, cwd)
    expect(readdirSync(root)).toEqual([])
    await expect(trash.restore(id, cwd)).rejects.toThrow('no longer in the trash')
  })
})
