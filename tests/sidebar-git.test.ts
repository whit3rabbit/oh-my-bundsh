import { afterAll, afterEach, beforeEach, describe, expect, setDefaultTimeout, spyOn, test } from 'bun:test'
import { appendFileSync, chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { abort, allow, amend, applyStash, createBranch, deleteBranch, dropStash, fetchRemote, forget, hooks, renameBranch, stash, stashes } from '../packages/sidebar/src/host/git/actions.ts'
import { branchChanges, branchDiff } from '../packages/sidebar/src/host/git/branch-changes.ts'
import * as git from '../packages/sidebar/src/host/git/git.ts'
import { gitGraph, gitHistory } from '../packages/sidebar/src/host/git/git-graph.ts'
import { useHookApprovals, useSandbox } from '../packages/sidebar/src/host/git/guard.ts'
import { findGit, tooOld } from '../packages/sidebar/src/host/git/installed.ts'
import { HookApprovals } from '../packages/sidebar/src/host/git/hooks.ts'
import { visible } from '../packages/sidebar/src/client/changes/visible-text.ts'
import { applyHunk, fileDiff, type HunkAction } from '../packages/sidebar/src/host/git/hunks.ts'
import { addWorktree, removeWorktree } from '../packages/sidebar/src/host/git/worktrees.ts'

// Everything here is configuration that a repository, or an agent that may write to one, can plant. No operation of
// the panel may run it. The sandbox is a stand-in that confines nothing, so what these tests show is that Git never
// starts the program, not that a sandbox contained it. tests/sidebar.test.ts uses the real one.
const confined: { mode: string, workspaceRoot: string, additionalWritableRoots?: readonly string[] }[] = []
useSandbox({ confine: async (argv, policy) => { confined.push(policy); return { argv: [...argv] } } })

// Many tests start dozens of Git commands, which can take longer than the default 5 seconds on a busy computer.
setDefaultTimeout(30_000)

const home = realpathSync(mkdtempSync(join(tmpdir(), 'bundsh-sidebar-git-')))
afterAll(() => rmSync(home, { recursive: true, force: true }))
let count = 0
let work = ''
let ran = ''

const sh = (name: string): string => `sh -c 'echo ${name} >> ${ran}; cat'`
const canaries = (): string[] => existsSync(ran) ? [...new Set(readFileSync(ran, 'utf8').trim().split('\n'))] : []
const raw = (cwd: string, ...args: string[]): string => {
  const { exitCode, stdout, stderr } = Bun.spawnSync(['git', '-C', cwd, ...args])
  if (exitCode !== 0) throw new Error(`git ${args.join(' ')}: ${stderr}`)
  return stdout.toString().trim()
}
const script = (file: string, name: string): void => {
  writeFileSync(file, `#!/bin/sh\necho ${name} >> ${ran}\n`)
  chmodSync(file, 0o755)
}
const repository = (path: string): void => {
  mkdirSync(path, { recursive: true })
  raw(path, 'init', '-q', '-b', 'main')
  raw(path, 'config', 'user.email', 'test@example.invalid')
  raw(path, 'config', 'user.name', 'Test')
  raw(path, 'config', 'commit.gpgSign', 'false')
  writeFileSync(join(path, 'a.txt'), 'one\n')
  writeFileSync(join(path, '.gitattributes'), '*.txt filter=x diff=x merge=x\n')
  raw(path, 'add', '.')
  raw(path, 'commit', '-qm', 'first')
}
/** A port that nothing uses. One chosen at random can belong to a connection, even one just closed, and then no server can have it. */
const freePort = (): number => {
  const server = Bun.listen({ hostname: '127.0.0.1', port: 0, socket: { data() {} } })
  server.stop(true)
  return server.port
}
/** Serve the repositories in a folder with `git daemon`, and give the address of one of them. */
const serve = async (shared: string, name: string, ...options: string[]): Promise<{ daemon: ReturnType<typeof Bun.spawn>; url: string }> => {
  let said = ''
  // Something else can take the port before the daemon does. It then exits.
  for (let starts = 0; starts < 5; starts++) {
    const port = freePort()
    const daemon = Bun.spawn(['git', 'daemon', '--reuseaddr', '--listen=127.0.0.1', `--port=${port}`, '--export-all', ...options, `--base-path=${shared}`, shared], { stdout: 'ignore', stderr: 'pipe' })
    const url = `git://127.0.0.1:${port}/${name}`
    for (let tries = 0; tries < 50; tries++) {
      await Bun.sleep(50)
      if (daemon.exitCode !== null) break
      if (Bun.spawnSync(['git', 'ls-remote', url]).exitCode === 0) return { daemon, url }
    }
    daemon.kill()
    said = await new Response(daemon.stderr).text()
  }
  throw new Error(`git daemon did not start: ${said}`)
}

beforeEach(() => {
  work = join(home, String(++count))
  ran = `${work}.ran`
  confined.length = 0
  repository(work)
})

const plant = {
  'core.fsmonitor': () => raw(work, 'config', 'core.fsmonitor', sh('fsmonitor')),
  'filter clean': () => raw(work, 'config', 'filter.x.clean', sh('clean')),
  'filter process': () => { raw(work, 'config', 'filter.x.process', sh('process')); raw(work, 'config', 'filter.x.required', 'true') },
  'filter from an included file': () => {
    writeFileSync(join(work, 'planted'), `[filter "x"]\n\tclean = "${sh('included')}"\n`)
    raw(work, 'config', 'include.path', '../planted')
  },
  'worktree configuration': () => { raw(work, 'config', 'extensions.worktreeConfig', 'true'); raw(work, 'config', '--worktree', 'filter.x.clean', sh('worktree')) },
  // `git config` refuses an empty name, but Git reads it from the file, and `filter=` in .gitattributes selects it.
  'filter with an empty name': () => {
    writeFileSync(join(work, '.gitattributes'), '*.txt filter=\n')
    appendFileSync(join(work, '.git/config'), `[filter ""]\n\tclean = "${sh('unnamed')}"\n`)
  },
  'textconv': () => raw(work, 'config', 'diff.x.textconv', sh('textconv')),
  'diff.external': () => raw(work, 'config', 'diff.external', sh('external')),
  'diff command': () => raw(work, 'config', 'diff.x.command', sh('command')),
  'pager': () => { raw(work, 'config', 'core.pager', sh('pager')); raw(work, 'config', 'pager.log', sh('pager')) },
  'signature program': () => { raw(work, 'config', 'log.showSignature', 'true'); raw(work, 'config', 'gpg.program', sh('gpg')) },
  'submodule': () => {
    const inner = `${work}-inner`
    repository(inner)
    raw(work, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', inner, 'sub')
    raw(work, 'commit', '-qm', 'submodule')
    raw(join(work, 'sub'), 'config', 'filter.x.clean', sh('submodule'))
    raw(join(work, 'sub'), 'config', 'core.fsmonitor', sh('submodule'))
    writeFileSync(join(work, 'sub/a.txt'), 'two\n')
  },
} satisfies Record<string, () => unknown>

describe('nothing a repository configures runs when the panel reads it:', () => {
  for (const [name, plantIt] of Object.entries(plant)) {
    test(name, async () => {
      plantIt()
      writeFileSync(join(work, 'a.txt'), 'two\n')
      const head = raw(work, 'rev-parse', 'HEAD')
      rmSync(ran, { force: true })
      const status = await git.status(work)
      expect(status.entries.map(entry => entry.path)).toContain('a.txt')
      expect(await git.diff(work, 'a.txt', false)).toContain('+two')
      expect((await fileDiff(work, 'a.txt', false)).diff).toContain('+two')
      expect(await git.diffHead(work, 'a.txt')).toContain('+two')
      expect(await git.commitDiff(work, head)).toContain('diff --git')
      expect(await git.show(work, 'HEAD', 'a.txt')).toBe('one\n')
      expect(await git.blame(work, 'a.txt', 1, 1)).toHaveLength(1)
      expect((await git.log(work, 10, 0)).length).toBeGreaterThan(0)
      expect((await gitGraph(work, {})).entries.length).toBeGreaterThan(0)
      await gitHistory(work, {})
      await git.commitInfo(work, head)
      await git.branches(work)
      await git.worktrees(work)
      await stashes(work)
      await git.repositories(work)
      const changed = await branchChanges(work, 'refs/heads/main')
      expect(changed.files.map(file => file.path)).toContain('a.txt')
      expect(await branchDiff(work, changed.mergeBase!, 'a.txt')).toContain('+two')
      expect(canaries()).toEqual([])
      expect(new Set(confined.map(policy => policy.mode))).toEqual(new Set(['read-only']))
    })
  }
})

// With `diff.submodule=diff`, Git shows a moved submodule by running `git diff` in it, with its configuration.
test('a diff does not go into a submodule that moved to another commit', async () => {
  plant.submodule()
  const sub = join(work, 'sub')
  raw(sub, '-c', 'filter.x.clean=', '-c', 'core.fsmonitor=', '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', 'commit', '-qam', 'moved')
  raw(sub, 'config', 'diff.external', sh('submodule external'))
  raw(work, 'config', 'diff.submodule', 'diff')
  rmSync(ran, { force: true })
  expect(await git.diff(work, undefined, false)).toContain('+Subproject commit')
  await git.stage(work, 'sub')
  await git.commit(work, 'move')
  expect(await git.commitDiff(work, 'HEAD')).toContain('+Subproject commit')
  expect(canaries()).toEqual([])
})

const branch = (): void => {
  raw(work, 'switch', '-qc', 'other')
  writeFileSync(join(work, 'b.txt'), 'b\n')
  raw(work, 'add', '.')
  raw(work, 'commit', '-qm', 'second')
  raw(work, 'switch', '-q', 'main')
}

describe('what the branch changed', () => {
  const list = async (base?: string) => (await branchChanges(work, base)).files.map(({ letter, path }) => `${letter} ${path}`)

  test('is compared with where it left the other branch, and includes what is not committed', async () => {
    writeFileSync(join(work, 'long.txt'), 'line\n'.repeat(20))
    raw(work, 'add', '.')
    raw(work, 'commit', '-qm', 'long')
    branch()
    // Only on main, after the branch left it: no change of the branch.
    writeFileSync(join(work, 'main.txt'), 'm\n')
    raw(work, 'add', '.')
    raw(work, 'commit', '-qm', 'main only')
    raw(work, 'switch', '-q', 'other')
    raw(work, 'mv', 'long.txt', 'renamed.txt')
    writeFileSync(join(work, 'a.txt'), 'two\n')
    writeFileSync(join(work, '-ä [x].txt'), 'new\n')
    const changes = await branchChanges(work)
    expect(changes).toMatchObject({ base: 'refs/heads/main', mergeBase: raw(work, 'merge-base', 'main', 'other').trim(), truncated: false })
    expect(changes.bases.toSorted()).toEqual(['refs/heads/main', 'refs/heads/other'])
    expect(changes.files).toEqual([
      { path: '-ä [x].txt', letter: '?' },
      { path: 'a.txt', letter: 'M', counts: { additions: 1, deletions: 1 } },
      { path: 'b.txt', letter: 'A', counts: { additions: 1, deletions: 0 } },
      { path: 'renamed.txt', oldPath: 'long.txt', letter: 'R', counts: { additions: 0, deletions: 0 } },
    ])
    expect(await branchDiff(work, changes.mergeBase!, 'renamed.txt', 'long.txt')).toContain('rename from long.txt')
    expect(await list('refs/heads/other')).toEqual(['? -ä [x].txt', 'M a.txt', 'R renamed.txt'])
  })

  test('takes the default branch of the remote, and that instead of one that is gone', async () => {
    raw(work, 'update-ref', 'refs/remotes/origin/trunk', 'HEAD')
    raw(work, 'symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/trunk')
    expect(await branchChanges(work)).toMatchObject({ base: 'refs/remotes/origin/trunk', bases: expect.arrayContaining(['refs/heads/main']) })
    expect((await branchChanges(work, '--output=x')).base).toBe('refs/remotes/origin/trunk')
    expect((await branchChanges(work)).bases).not.toContain('refs/remotes/origin/HEAD')
  })

  test('says when there is nothing to compare with', async () => {
    raw(work, 'switch', '-q', '--orphan', 'alone')
    raw(work, 'commit', '-qm', 'alone', '--allow-empty')
    const apart = await branchChanges(work)
    expect(apart).toMatchObject({ base: 'refs/heads/main', files: [] })
    expect(apart.mergeBase).toBeUndefined()
    raw(work, 'branch', '-qD', 'main')
    expect((await branchChanges(work)).base).toBeUndefined()
  })

  test('lists a file in a conflict once, as changed', async () => {
    raw(work, 'switch', '-qc', 'other')
    writeFileSync(join(work, 'a.txt'), 'theirs\n')
    raw(work, 'commit', '-qam', 'theirs')
    raw(work, 'switch', '-q', 'main')
    writeFileSync(join(work, 'a.txt'), 'ours\n')
    raw(work, 'commit', '-qam', 'ours')
    Bun.spawnSync(['git', '-C', work, 'merge', '-q', 'other'])
    expect(await list('refs/heads/other')).toEqual(['M a.txt'])
  })

  test('only a commit id is a commit', () => {
    expect(branchDiff(work, '--output=x', 'a.txt')).rejects.toThrow('commit id')
  })
})

describe('writing', () => {
  test('stages, commits, discards, switches, reverts and picks, and may write to that repository only', async () => {
    branch()
    writeFileSync(join(work, 'a.txt'), 'two\n')
    confined.length = 0
    await git.stage(work, 'a.txt')
    expect(raw(work, 'diff', '--cached', '--name-only')).toBe('a.txt')
    await git.unstage(work, 'a.txt')
    expect(raw(work, 'diff', '--cached', '--name-only')).toBe('')
    await git.discard(work, 'a.txt')
    expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('one\n')
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await git.stage(work, undefined)
    await git.commit(work, 'from the panel')
    expect(raw(work, 'log', '-1', '--format=%s')).toBe('from the panel')
    await git.revert(work, raw(work, 'rev-parse', 'HEAD'))
    expect(readFileSync(join(work, 'a.txt'), 'utf8')).toBe('one\n')
    await git.cherryPick(work, raw(work, 'rev-parse', 'other'))
    expect(existsSync(join(work, 'b.txt'))).toBe(true)
    await git.checkout(work, 'other')
    expect(raw(work, 'branch', '--show-current')).toBe('other')
    const writes = confined.filter(policy => policy.mode !== 'read-only')
    expect(writes).toHaveLength(8)
    for (const policy of writes) expect(policy).toEqual({ mode: 'workspace-write', workspaceRoot: work, additionalWritableRoots: [] })
  })

  test('a linked worktree may also write to the Git directory it shares', async () => {
    const linked = `${work}-linked`
    raw(work, 'worktree', 'add', '-q', '-b', 'linked', linked)
    writeFileSync(join(linked, 'a.txt'), 'two\n')
    await git.stage(linked, undefined)
    expect(confined.at(-1)).toEqual({ mode: 'workspace-write', workspaceRoot: linked, additionalWritableRoots: [join(work, '.git')] })
  })

  // Without its filter Git would store the wrong content, such as the plain text of a file that git-crypt protects.
  test('stops where the repository has a filter of its own, instead of storing unfiltered files', async () => {
    branch()
    writeFileSync(join(work, 'a.txt'), 'two\n')
    raw(work, 'config', 'filter.x.clean', sh('clean'))
    raw(work, 'config', 'filter.x.smudge', sh('smudge'))
    const head = raw(work, 'rev-parse', 'other')
    rmSync(ran, { force: true })
    for (const write of [
      () => git.stage(work, undefined), () => git.discard(work, 'a.txt'),
      ...(['stage', 'discard'] as const).map(action => async () => applyHunk(work, 'a.txt', action, 0, (await fileDiff(work, 'a.txt', false)).version!)),
      () => git.commit(work, 'x'), () => git.checkout(work, 'other'),
      () => git.revert(work, head), () => git.cherryPick(work, head), () => git.pull(work),
      () => amend(work, 'x'), () => createBranch(work, 'new'), () => stash(work, undefined, false),
    ]) await expect(write()).rejects.toThrow(/filter\.x\.clean.*terminal/s)
    expect(canaries()).toEqual([])
  })

  test('stops at a filter or merge driver with an empty name', async () => {
    branch()
    const config = readFileSync(join(work, '.git/config'), 'utf8')
    const head = raw(work, 'rev-parse', 'other')
    for (const [section, key] of [['filter', 'clean'], ['merge', 'driver']] as const) {
      writeFileSync(join(work, '.git/config'), `${config}[${section} ""]\n\t${key} = "${sh(section)}"\n`)
      await expect(git.cherryPick(work, head)).rejects.toThrow(new RegExp(`${section}\\.\\.${key}.*terminal`, 's'))
    }
    expect(canaries()).toEqual([])
  })

  // `git add` runs `git status` in every submodule it looks at, with the configuration of that repository.
  test('stages a submodule that moved, without going into it', async () => {
    plant.submodule()
    const sub = join(work, 'sub')
    const nested = join(work, 'folder/nested')
    raw(work, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', `${work}-inner`, 'folder/nested')
    raw(work, 'commit', '-qm', 'nested')
    raw(nested, 'config', 'filter.x.clean', sh('nested'))
    writeFileSync(join(nested, 'a.txt'), 'two\n')
    // Not in the index yet, so Git has nothing to compare it with.
    repository(join(work, 'embedded'))
    raw(join(work, 'embedded'), 'config', 'filter.x.clean', sh('embedded'))
    writeFileSync(join(work, 'embedded/a.txt'), 'two\n')
    const move = (): string => {
      raw(sub, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'filter.x.clean=', '-c', 'core.fsmonitor=', 'commit', '-q', '--allow-empty', '-m', 'moved')
      rmSync(ran, { force: true })
      return raw(sub, 'rev-parse', 'HEAD')
    }
    const staged = (): string => raw(work, 'ls-files', '-s', 'sub')

    let head = move()
    writeFileSync(join(work, 'a.txt'), 'two\n')
    writeFileSync(join(work, 'folder/new.txt'), 'new\n')
    await git.stage(work, 'folder')
    expect(raw(work, 'diff', '--cached', '--name-only')).toBe('folder/new.txt')
    await git.stage(work, undefined)
    expect(staged()).toContain(head)
    expect(raw(work, '-c', 'core.fsmonitor=', 'diff', '--cached', '--name-only').split('\n')).toEqual(['a.txt', 'embedded', 'folder/new.txt', 'sub'])
    expect(canaries()).toEqual([])
    head = move()
    await git.stage(work, 'sub')
    expect(staged()).toContain(head)
    expect(canaries()).toEqual([])

    rmSync(sub, { recursive: true })
    await git.stage(work, undefined)
    expect(staged()).toBe('')
  })

  test('runs no monitor, checkout hook or configured hook', async () => {
    branch()
    appendFileSync(join(work, '.git/config'), `[hook ""]\n\tcommand = "echo unnamed >> ${ran}"\n\tevent = post-commit\n\tevent = post-index-change\n`)
    raw(work, 'config', 'core.fsmonitor', sh('fsmonitor'))
    for (const hook of ['post-checkout', 'post-commit', 'post-index-change', 'reference-transaction']) script(join(work, '.git/hooks', hook), hook)
    raw(work, 'config', 'hook.planted.command', `echo configured >> ${ran}`)
    for (const event of ['post-checkout', 'post-commit', 'post-index-change', 'reference-transaction']) raw(work, 'config', '--add', 'hook.planted.event', event)
    writeFileSync(join(work, 'a.txt'), 'two\n')
    rmSync(ran, { force: true })
    await git.stage(work, undefined)
    await git.commit(work, 'quiet')
    await git.checkout(work, 'other')
    expect(canaries()).toEqual([])
  })

  // Skipping them silently would hide that the repository's own checks did not run.
  test('stops where a hook would have checked the commit', async () => {
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await git.stage(work, undefined)
    script(join(work, '.git/hooks/pre-commit'), 'pre-commit')
    await expect(git.commit(work, 'x')).rejects.toThrow(/pre-commit.*terminal/s)
    rmSync(join(work, '.git/hooks/pre-commit'))
    mkdirSync(join(work, '.husky'))
    script(join(work, '.husky/commit-msg'), 'husky')
    raw(work, 'config', 'core.hooksPath', '.husky')
    await expect(git.commit(work, 'x')).rejects.toThrow(/commit-msg.*terminal/s)
    raw(work, 'config', '--unset', 'core.hooksPath')
    raw(work, 'config', 'hook.lint.command', `echo lint >> ${ran}`)
    raw(work, 'config', 'hook.lint.event', 'pre-commit')
    await expect(git.commit(work, 'x')).rejects.toThrow(/pre-commit.*terminal/s)
    raw(work, 'config', '--remove-section', 'hook.lint')
    const config = readFileSync(join(work, '.git/config'), 'utf8')
    writeFileSync(join(work, '.git/config'), `${config}[hook ""]\n\tcommand = "echo unnamed >> ${ran}"\n\tevent = pre-commit\n`)
    await expect(git.commit(work, 'x')).rejects.toThrow(/pre-commit.*terminal/s)
    writeFileSync(join(work, '.git/config'), config)
    raw(work, 'config', 'gpg.program', sh('gpg'))
    raw(work, 'config', 'commit.gpgSign', 'true')
    await expect(git.commit(work, 'x')).rejects.toThrow(/gpg\.program.*terminal/s)
    expect(canaries()).toEqual([])
  })

  test('pushes and pulls, but not with a program that the repository names', async () => {
    const shared = `${work}-shared`
    raw(home, 'init', '-q', '--bare', '-b', 'main', `${shared}/r.git`)
    const { daemon, url } = await serve(shared, 'r.git', '--enable=receive-pack')
    try {
      raw(work, 'remote', 'add', 'origin', url)
      await git.publish(work)
      const other = `${work}-clone`
      raw(home, 'clone', '-q', url, other)
      writeFileSync(join(work, 'a.txt'), 'two\n')
      raw(work, 'commit', '-qam', 'more')
      await git.push(work)
      await fetchRemote(other)
      expect(raw(other, 'rev-parse', 'origin/main')).toBe(raw(work, 'rev-parse', 'HEAD'))
      expect(readFileSync(join(other, 'a.txt'), 'utf8')).toBe('one\n')
      await expect(amend(work, 'changed')).rejects.toThrow('already on origin/main')
      await git.pull(other)
      expect(readFileSync(join(other, 'a.txt'), 'utf8')).toBe('two\n')

      for (const [key, value] of [
        ['core.sshCommand', sh('ssh')], ['credential.helper', `!${sh('helper')}`], ['credential.https://example.invalid.helper', `!${sh('helper')}`],
        ['core.gitProxy', sh('proxy')], ['core.askPass', sh('askpass')], ['remote.origin.uploadpack', sh('uploadpack')],
        ['remote.origin.receivepack', sh('receivepack')], ['remote.origin.vcs', 'planted'], ['protocol.ext.allow', 'always'], ['protocol.allow', 'always'],
      ] as const) {
        raw(work, 'config', key, value)
        await expect(git.push(work)).rejects.toThrow(/terminal/)
        await expect(git.pull(work)).rejects.toThrow(/terminal/)
        await expect(fetchRemote(work)).rejects.toThrow(/terminal/)
        raw(work, 'config', '--unset', key)
      }
      const config = readFileSync(join(work, '.git/config'), 'utf8')
      writeFileSync(join(work, '.git/config'), `${config}[credential ""]\n\thelper = "!${sh('unnamed helper')}"\n`)
      await expect(git.push(work)).rejects.toThrow(/terminal/)
      // A remote may have the name of an option. `--dry-run` shows it without a program: Git would push nothing.
      writeFileSync(join(work, '.git/config'), `${config.replace('[remote "origin"]', '[remote "--dry-run"]')}[remote "HEAD"]\n\turl = ${url}\n`)
      await git.publish(work)
      expect(raw(work, 'config', 'branch.main.remote')).toBe('--dry-run')
      writeFileSync(join(work, '.git/config'), config)
      script(join(work, '.git/hooks/pre-push'), 'pre-push')
      await expect(git.push(work)).rejects.toThrow(/pre-push.*terminal/s)
      rmSync(join(work, '.git/hooks/pre-push'))

      // A push or pull into/from a folder runs the repository there.
      script(join(shared, 'r.git/hooks/pre-receive'), 'receive')
      raw(work, 'remote', 'set-url', 'origin', join(shared, 'r.git'))
      raw(work, 'commit', '-q', '--allow-empty', '-m', 'third')
      await expect(git.push(work)).rejects.toThrow(/transport 'file' not allowed/)
      await expect(git.pull(work)).rejects.toThrow(/transport 'file' not allowed/)
      await expect(fetchRemote(work)).rejects.toThrow(/transport 'file' not allowed/)
      // pull.rebase=interactive + sequence.editor must never execute.
      raw(work, 'remote', 'set-url', 'origin', url)
      raw(work, 'config', 'pull.rebase', 'interactive')
      raw(work, 'config', 'sequence.editor', sh('sequence-editor'))
      await git.pull(other)
      raw(other, 'config', 'pull.rebase', 'interactive')
      raw(other, 'config', 'sequence.editor', sh('sequence-editor'))
      await git.pull(other)
      expect(canaries()).toEqual([])
    } finally {
      daemon.kill()
      await daemon.exited
    }
  })
})

describe('everyday actions', () => {
  const file = (): string => readFileSync(join(work, 'a.txt'), 'utf8')
  const current = (): string => raw(work, 'branch', '--show-current')

  test('create, rename and delete a branch, and keep what is not committed', async () => {
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await createBranch(work, 'feat/ä')
    expect(current()).toBe('feat/ä')
    expect(file()).toBe('two\n')
    await renameBranch(work, 'feat/ä', 'zz')
    // The graph names the current branch first, also when another one is at the same commit.
    expect((await gitGraph(work)).entries[0]!.refs).toEqual(['HEAD', 'zz', 'main'])
    await renameBranch(work, 'zz', 'feat/b')
    expect(current()).toBe('feat/b')
    for (const name of ['', '-f', '--orphan', '@{-1}', 'a b', 'x..y', 'main']) {
      await expect(createBranch(work, name)).rejects.toThrow()
      await expect(renameBranch(work, 'feat/b', name)).rejects.toThrow()
    }
    await expect(deleteBranch(work, 'feat/b')).rejects.toThrow()
    raw(work, 'commit', '-qam', 'more')
    raw(work, 'switch', '-q', 'main')
    await expect(deleteBranch(work, 'feat/b')).rejects.toThrow('not fully merged')
    await expect(deleteBranch(work, '-D')).rejects.toThrow('not found')
    raw(work, 'merge', '-q', 'feat/b')
    await deleteBranch(work, 'feat/b')
    expect(raw(work, 'branch', '--format=%(refname:short)')).toBe('main')
  })

  test('change the last commit, unless a remote branch has it', async () => {
    const first = raw(work, 'rev-parse', 'HEAD')
    raw(work, 'update-ref', 'refs/remotes/origin/main', first)
    writeFileSync(join(work, 'a.txt'), 'two\n')
    raw(work, 'add', '.')
    await expect(amend(work, undefined)).rejects.toThrow('already on origin/main')
    expect(raw(work, 'rev-parse', 'HEAD')).toBe(first)
    raw(work, 'commit', '-qm', 'second')
    writeFileSync(join(work, 'b.txt'), 'b\n')
    raw(work, 'add', '.')
    await amend(work, undefined)
    expect(raw(work, 'log', '-1', '--format=%s %P')).toBe(`second ${first}`)
    expect(raw(work, 'show', '--name-only', '--format=')).toBe('a.txt\nb.txt')
    // A message is never an option, not even the one that lets a merge be given up past a hook.
    script(join(work, '.git/hooks/pre-commit'), 'pre-commit')
    for (const message of ['--abort', 'x']) await expect(amend(work, message)).rejects.toThrow(/pre-commit.*terminal/s)
    await expect(git.commit(work, '--abort')).rejects.toThrow(/pre-commit.*terminal/s)
    rmSync(join(work, '.git/hooks/pre-commit'))
    await amend(work, '--abort')
    expect(raw(work, 'log', '-1', '--format=%s')).toBe('--abort')
    expect(canaries()).toEqual([])
  })

  test('stash, list, apply and delete, by what a stash holds and not by its position', async () => {
    expect(await stashes(work)).toEqual([])
    await expect(stash(work, undefined, true)).rejects.toThrow('nothing to stash')
    writeFileSync(join(work, 'a.txt'), 'two\n')
    writeFileSync(join(work, 'new.txt'), 'new\n')
    await stash(work, '--all "x"', false)
    expect([file(), existsSync(join(work, 'new.txt'))]).toEqual(['one\n', true])
    await stash(work, undefined, true)
    expect(existsSync(join(work, 'new.txt'))).toBe(false)
    const [second, first] = await stashes(work)
    expect(first!.message).toBe('On main: --all "x"')
    expect(Math.abs(Date.now() - first!.time)).toBeLessThan(60_000)
    await applyStash(work, first!.id)
    expect(file()).toBe('two\n')
    expect(await stashes(work)).toHaveLength(2)
    await dropStash(work, first!.id)
    expect((await stashes(work)).map(entry => entry.id)).toEqual([second!.id])
    for (const id of [first!.id, 'HEAD', '--index']) {
      await expect(applyStash(work, id)).rejects.toThrow('gone')
      await expect(dropStash(work, id)).rejects.toThrow('gone')
    }
    await applyStash(work, second!.id)
    expect(readFileSync(join(work, 'new.txt'), 'utf8')).toBe('new\n')
  })

  test('a stash that conflicts says so and stays', async () => {
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await stash(work, undefined, false)
    writeFileSync(join(work, 'a.txt'), 'three\n')
    raw(work, 'commit', '-qam', 'three')
    await expect(applyStash(work, (await stashes(work))[0]!.id)).rejects.toThrow('still there')
    expect(raw(work, 'status', '--porcelain')).toContain('UU a.txt')
    expect(await stashes(work)).toHaveLength(1)
  })

  test('give up a merge, a cherry-pick and a revert, also where a hook would check a commit', async () => {
    for (const [name, content] of [['other', 'theirs\n'], ['main', 'ours\n']] as const) {
      raw(work, 'switch', '-q', ...(name === 'main' ? [name] : ['-c', name]))
      writeFileSync(join(work, 'a.txt'), content)
      raw(work, 'commit', '-qam', name)
    }
    writeFileSync(join(work, 'a.txt'), 'last\n')
    raw(work, 'commit', '-qam', 'last')
    script(join(work, '.git/hooks/pre-commit'), 'pre-commit')
    const head = raw(work, 'rev-parse', 'HEAD')
    for (const [operation, commits] of [['merge', ['other']], ['cherry-pick', ['other']], ['revert', ['HEAD~1']], ['cherry-pick', ['other', 'main~1']]] as const) {
      expect((await git.status(work)).operation).toBeUndefined()
      await expect(abort(work, operation)).rejects.toThrow('under way')
      Bun.spawnSync(['git', '-C', work, operation, ...commits])
      expect((await git.status(work)).operation).toBe(operation)
      expect(file()).toContain('<<<<<<<')
      await expect(abort(work, operation === 'merge' ? 'revert' : 'merge')).rejects.toThrow('under way')
      await abort(work, operation)
      expect(file()).toBe('last\n')
      expect(raw(work, 'rev-parse', 'HEAD')).toBe(head)
    }
    await expect(abort(work, 'push')).rejects.toThrow('under way')
    expect(canaries()).toEqual([])
  })

  test('start nothing that the repository names', async () => {
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await stash(work, undefined, false)
    const { id } = (await stashes(work))[0]!
    for (const [key, value] of [['core.fsmonitor', sh('fsmonitor')], ['diff.external', sh('external')], ['core.pager', sh('pager')], ['core.editor', sh('editor')], ['commit.verbose', 'true']] as const) raw(work, 'config', key, value)
    for (const hook of ['post-checkout', 'reference-transaction', 'post-index-change', 'post-rewrite', 'post-commit']) script(join(work, '.git/hooks', hook), hook)
    rmSync(ran, { force: true })
    confined.length = 0
    await applyStash(work, id)
    await dropStash(work, id)
    await createBranch(work, 'b')
    await renameBranch(work, 'b', 'c')
    await git.stage(work, undefined)
    await amend(work, undefined)
    writeFileSync(join(work, 'a.txt'), 'x\n')
    await stash(work, undefined, true)
    expect(canaries()).toEqual([])
    for (const policy of confined.filter(policy => policy.mode !== 'read-only')) expect(policy).toEqual({ mode: 'workspace-write', workspaceRoot: work, additionalWritableRoots: [] })
    raw(work, 'config', 'merge.x.driver', sh('merge'))
    await expect(applyStash(work, (await stashes(work))[0]!.id)).rejects.toThrow(/merge\.x\.driver.*terminal/s)
  })
})

describe('worktrees', () => {
  test('the status says whether a checkout is one, or has some', async () => {
    const of = async (cwd: string): Promise<unknown> => (await git.status(cwd)).checkout
    expect(await of(work)).toBeUndefined()
    raw(work, 'worktree', 'add', '-q', '-b', 'linked', `${work}-linked`)
    expect([await of(work), await of(`${work}-linked`)]).toEqual(['main', 'linked'])
    raw(work, 'worktree', 'remove', `${work}-linked`)
    expect(await of(work)).toBeUndefined()
  })

  const at = (name: string): string => join(work, '.agents/worktrees', name)
  const branches = (): string[] => raw(work, 'branch', '--format=%(refname:short)').split('\n')
  const add = async (name: string, cwd = work): Promise<string> => (await addWorktree(cwd, name)).path
  const remove = async (path: string, busy: string[] = [], cwd = work): Promise<void> => removeWorktree(cwd, path, busy)

  test('create one for a new branch, for one that exists and for one of a remote, and remove them', async () => {
    writeFileSync(join(work, 'a.txt'), 'two\n')
    expect(await add('feat/ä')).toBe(at('feat/ä'))
    expect(raw(at('feat/ä'), 'branch', '--show-current')).toBe('feat/ä')
    expect(raw(at('feat/ä'), 'status', '--porcelain')).toBe('')
    expect(readFileSync(join(at('feat/ä'), 'a.txt'), 'utf8')).toBe('one\n')
    // The checkout itself keeps its branch and changes, and does not see the new folder.
    expect(raw(work, 'status', '--porcelain')).toBe('M a.txt')
    expect(raw(work, 'branch', '--show-current')).toBe('main')
    raw(work, 'commit', '-qam', 'second')
    raw(work, 'branch', 'there', 'HEAD~1')
    raw(work, 'remote', 'add', 'origin', 'https://example.invalid/x.git')
    raw(work, 'update-ref', 'refs/remotes/origin/far', 'HEAD~1')
    await add('there')
    await add('far')
    for (const name of ['there', 'far']) expect(raw(at(name), 'log', '-1', '--format=%s')).toBe('first')
    expect(raw(at('far'), 'rev-parse', '--abbrev-ref', '@{upstream}')).toBe('origin/far')
    // From a worktree, a new branch starts at its commit, and the folder is still that of the main checkout.
    expect(await add('next', at('there'))).toBe(at('next'))
    expect(raw(at('next'), 'log', '-1', '--format=%s')).toBe('first')
    expect((await git.worktrees(work)).map(entry => [entry.branch, entry.main])).toEqual([['main', true], ['far', false], ['feat/ä', false], ['next', false], ['there', false]])
    for (const name of ['feat/ä', 'there', 'far', 'next']) {
      await remove(at(name))
      expect(existsSync(at(name))).toBe(false)
    }
    expect(await git.worktrees(work)).toHaveLength(1)
    expect(branches()).toEqual(['far', 'feat/ä', 'main', 'next', 'there'])
    expect(await add('there')).toBe(at('there'))
  })

  test('refuse a name or folder that leads elsewhere', async () => {
    for (const name of ['', '-f', '@{-1}', '../x', 'a/../../x', '/x', 'a//b', '.git', 'a/.b', 'a b', 'x..y', 'a\\b', 'c:d', 'HEAD', 'x.lock', '*']) await expect(add(name)).rejects.toThrow()
    await expect(add('main')).rejects.toThrow('already')
    expect(branches()).toEqual(['main'])
    expect(await git.worktrees(work)).toHaveLength(1)
    await add('a')
    raw(at('a'), 'switch', '-qc', 'other')
    raw(work, 'branch', '-d', 'a')
    await expect(add('a/b')).rejects.toThrow('already in the folder')
    const outside = `${work}-outside`
    mkdirSync(outside)
    symlinkSync(outside, at('link'))
    await expect(add('link/x')).rejects.toThrow('not a folder')
    rmSync(join(work, '.agents'), { recursive: true })
    symlinkSync(outside, join(work, '.agents'))
    await expect(add('x')).rejects.toThrow('not a folder')
    expect(readdirSync(outside)).toEqual([])
    rmSync(join(work, '.agents'))
    for (const remote of ['one', 'two']) raw(work, 'update-ref', `refs/remotes/${remote}/both`, 'HEAD')
    await expect(add('both')).rejects.toThrow('Several remotes')
  })

  test('keep a worktree where removing it could lose work', async () => {
    const path = await add('b')
    const refused = async (why: string, target = path, busy: string[] = [], cwd = work): Promise<void> => {
      await expect(remove(target, busy, cwd)).rejects.toThrow(why)
      expect(existsSync(join(target, 'a.txt'))).toBe(true)
    }
    await refused('main checkout', work, [], path)
    await refused('this session', path, [], path)
    await refused('working in it', path, [join(path, 'deep')])
    writeFileSync(join(path, 'new.txt'), 'new\n')
    await refused('not committed')
    raw(path, 'add', '.')
    await refused('not committed')
    raw(path, 'commit', '-qm', 'only here')
    await refused('no other branch')
    raw(path, 'switch', '-q', '--detach')
    raw(work, 'branch', '-f', 'b', 'main')
    await refused('no other branch')
    raw(path, 'switch', '-qC', 'b')
    // A remote branch that has the commits is enough.
    raw(work, 'update-ref', 'refs/remotes/origin/b', 'b')
    raw(path, 'worktree', 'add', '-q', join(path, 'inner'), '-b', 'inner')
    writeFileSync(join(work, '.git/info/exclude'), 'inner\n')
    await refused('another worktree')
    raw(work, 'worktree', 'remove', join(path, 'inner'))
    raw(work, 'worktree', 'lock', path)
    await refused('locked')
    raw(work, 'worktree', 'unlock', path)
    const outside = `${work}-elsewhere`
    raw(work, 'worktree', 'add', '-q', outside, '-b', 'elsewhere')
    await refused('outside the folder', outside)
    await expect(remove(`${work}-unknown`)).rejects.toThrow('unknown linked worktree')
    await remove(path, [work, outside])
    expect(existsSync(path)).toBe(false)
  })

  test('start nothing that the repository names, and write only to it', async () => {
    for (const [key, value] of [['core.fsmonitor', sh('fsmonitor')], ['core.pager', sh('pager')], ['core.editor', sh('editor')]] as const) raw(work, 'config', key, value)
    for (const hook of ['post-checkout', 'reference-transaction', 'post-index-change']) script(join(work, '.git/hooks', hook), hook)
    rmSync(ran, { force: true })
    confined.length = 0
    const path = await add('b')
    await remove(path)
    expect(canaries()).toEqual([])
    const writes = confined.filter(policy => policy.mode !== 'read-only')
    const main = { mode: 'workspace-write', workspaceRoot: work, additionalWritableRoots: [] }
    expect(writes).toEqual([main, { mode: 'workspace-write', workspaceRoot: path, additionalWritableRoots: [join(work, '.git')] }, main])
  })

  test('stop at a filter, also one that only the worktree has', async () => {
    raw(work, 'config', 'filter.x.smudge', sh('smudge'))
    await expect(add('b')).rejects.toThrow(/filter\.x\.smudge.*terminal/s)
    expect(branches()).toEqual(['main'])
    raw(work, 'config', '--unset', 'filter.x.smudge')
    const path = await add('b')
    writeFileSync(join(work, 'planted'), `[filter "x"]\n\tclean = "${sh('clean')}"\n\tsmudge = "${sh('smudge')}"\n`)
    writeFileSync(join(work, '.git/info/exclude'), 'planted\n')
    raw(work, 'config', 'includeIf.onbranch:b.path', '../planted')
    raw(work, 'config', 'includeIf.onbranch:c.path', '../planted')
    // Git compares a file whose time changed, and asks the filter for it.
    writeFileSync(join(path, 'a.txt'), 'one\n')
    rmSync(ran, { force: true })
    await expect(remove(path)).rejects.toThrow(/filter\.x\..*terminal/s)
    expect(existsSync(path)).toBe(true)
    await expect(add('c')).rejects.toThrow(/was made.*filter\.x\./s)
    expect(canaries()).toEqual([])
  })
})

describe('one hunk', () => {
  const lines = (change: Record<number, string> = {}, end = '\n'): string => Array.from({ length: 40 }, (_, at) => change[at + 1] ?? `line ${at + 1}`).join(end) + end
  const commit = (name: string, content: string | Buffer): void => {
    writeFileSync(join(work, name), content)
    raw(work, 'add', '.')
    raw(work, 'commit', '-qm', 'file')
  }
  const act = async (name: string, action: HunkAction, index: number): Promise<void> =>
    applyHunk(work, name, action, index, (await fileDiff(work, name, action === 'unstage')).version!)
  const bytes = (name: string): Buffer => readFileSync(join(work, name))
  const index = (name: string): Buffer => Buffer.from(Bun.spawnSync(['git', '-C', work, 'show', `:${name}`]).stdout)

  test('is staged, unstaged and discarded alone, also with a name and settings that Git treats specially', async () => {
    const name = '-ä [x] "q".md'
    for (const [key, value] of [['diff.noprefix', 'true'], ['apply.whitespace', 'fix'], ['apply.ignoreWhitespace', 'change'], ['diff.suppressBlankEmpty', 'true']]) raw(work, 'config', key!, value!)
    commit(name, lines({ 4: '' }))
    chmodSync(join(work, name), 0o755)
    raw(work, 'commit', '-qam', 'mode')
    const both = lines({ 2: 'two  ', 4: '', 30: 'thirty\t' })
    writeFileSync(join(work, name), both)
    confined.length = 0
    await act(name, 'stage', 1)
    expect(index(name).toString()).toBe(lines({ 4: '', 30: 'thirty\t' }))
    expect(bytes(name).toString()).toBe(both)
    await act(name, 'stage', 0)
    expect(index(name).toString()).toBe(both)
    await act(name, 'unstage', 0)
    expect(index(name).toString()).toBe(lines({ 4: '', 30: 'thirty\t' }))
    await act(name, 'unstage', 0)
    expect(raw(work, 'diff', '--cached')).toBe('')
    expect(bytes(name).toString()).toBe(both)
    await act(name, 'discard', 0)
    expect(bytes(name).toString()).toBe(lines({ 4: '', 30: 'thirty\t' }))
    expect(statSync(join(work, name)).mode & 0o777).toBe(0o755)
    const writes = confined.filter(policy => policy.mode !== 'read-only')
    expect(writes).toHaveLength(5)
    for (const policy of writes) expect(policy).toEqual({ mode: 'workspace-write', workspaceRoot: work, additionalWritableRoots: [] })
  })

  test('keeps the bytes of the file: no newline at the end, CRLF, and text that is not UTF-8', async () => {
    const cases: [string, Buffer, Buffer][] = [
      ['end.md', Buffer.from('a\nb'), Buffer.from('a\nc')],
      ['added-end.md', Buffer.from('a\nb'), Buffer.from('a\nb\n')],
      ['crlf.md', Buffer.from(lines({}, '\r\n')), Buffer.from(lines({ 3: 'x' }, '\r\n'))],
      ['latin.md', Buffer.from('caf\xe9\none\n', 'latin1'), Buffer.from('caf\xe9\ntw\xf6\n', 'latin1')],
    ]
    for (const [name, before, after] of cases) {
      commit(name, before)
      writeFileSync(join(work, name), after)
      await act(name, 'stage', 0)
      expect(index(name)).toEqual(after)
      await act(name, 'unstage', 0)
      expect(index(name)).toEqual(before)
      await act(name, 'discard', 0)
      expect(bytes(name)).toEqual(before)
    }
  })

  test('works where Git converts line endings', async () => {
    raw(work, 'config', 'core.autocrlf', 'true')
    commit('crlf.md', lines({}, '\r\n'))
    writeFileSync(join(work, 'crlf.md'), lines({ 3: 'x', 30: 'y' }, '\r\n'))
    await act('crlf.md', 'stage', 0)
    expect(index('crlf.md').toString()).toBe(lines({ 3: 'x' }))
    await act('crlf.md', 'discard', 0)
    expect(bytes('crlf.md').toString()).toBe(lines({ 3: 'x' }, '\r\n'))
  })

  // Git takes the place of a hunk from its first line, and accepts any equal lines there. Here a change above moves each
  // block to where another one was, so a wrong start changes that one without an error.
  describe('of blocks that look the same is applied to the right one:', () => {
    const names = ['one', 'two', 'three', 'four', 'five']
    const imports = Array.from({ length: 9 }, (_, at) => `import ${at}\n`).join('')
    const file = (top: string, on: readonly string[]): string =>
      `top\n${top}${Array.from({ length: 9 }, (_, at) => `// ${at}\n`).join('')}${names.map(name => `${name}: {\n  a\n  b\n  c\n  enabled: ${on.includes(name)}\n  d\n  e\n  f\n}\n`).join('')}`
    for (const [shift, before, after] of [['lines added above', '', imports], ['lines removed above', imports, '']] as const) {
      for (const action of ['stage', 'unstage', 'discard'] as const) {
        for (const [at, name] of names.entries()) {
          test(`${action} ${name}, ${shift}`, async () => {
            const [original, changed] = [file(before, []), file(after, names)]
            const without = file(after, names.filter(other => other !== name))
            commit('f.md', original)
            writeFileSync(join(work, 'f.md'), changed)
            if (action === 'unstage') raw(work, 'add', 'f.md')
            // Hunk 0 is the change above.
            await act('f.md', action, at + 1)
            expect(index('f.md').toString()).toBe({ stage: file(before, [name]), unstage: without, discard: original }[action])
            expect(bytes('f.md').toString()).toBe(action === 'discard' ? without : changed)
          })
        }
      }
    }
  })

  test('works at the start and end of a file, with one line, and where one side is empty', async () => {
    const cases: [string, string, string][] = [
      ['filled.md', '', 'a\nb\n'],
      ['emptied.md', 'a\nb\n', ''],
      ['one-filled.md', '', 'a\n'],
      ['one-emptied.md', 'a\n', ''],
      ['one-line.md', 'a\n', 'b\n'],
      ['start-added.md', lines(), `new\n${lines()}`],
      ['start-removed.md', `old\n${lines()}`, lines()],
      ['end-added.md', lines(), `${lines()}new\n`],
      ['end-removed.md', `${lines()}old\n`, lines()],
    ]
    for (const [name, before, after] of cases) {
      commit(name, before)
      writeFileSync(join(work, name), after)
      await act(name, 'stage', 0)
      expect(index(name).toString()).toBe(after)
      await act(name, 'unstage', 0)
      expect(index(name).toString()).toBe(before)
      await act(name, 'discard', 0)
      expect(bytes(name).toString()).toBe(before)
    }
  })

  test('is refused when the file changed after it was shown', async () => {
    commit('f.md', lines())
    writeFileSync(join(work, 'f.md'), lines({ 2: 'two', 30: 'thirty' }))
    const { version } = await fileDiff(work, 'f.md', false)
    const now = lines({ 2: 'two!', 30: 'thirty' })
    writeFileSync(join(work, 'f.md'), now)
    for (const action of ['stage', 'discard', 'unstage'] as const) await expect(applyHunk(work, 'f.md', action, 1, version!)).rejects.toThrow('changed after')
    await expect(act('f.md', 'stage', 2)).rejects.toThrow('changed after')
    expect(bytes('f.md').toString()).toBe(now)
    expect(raw(work, 'diff', '--cached')).toBe('')
  })

  test('leaves a change of the mode alone', async () => {
    commit('f.md', lines())
    writeFileSync(join(work, 'f.md'), lines({ 2: 'two' }))
    chmodSync(join(work, 'f.md'), 0o755)
    await act('f.md', 'stage', 0)
    expect(raw(work, 'ls-files', '-s', 'f.md')).toStartWith('100644')
    expect(index('f.md').toString()).toBe(lines({ 2: 'two' }))
  })

  test('is not offered where it would be the whole file, or no text', async () => {
    commit('text.md', lines())
    commit('gone.md', 'x\n')
    commit('data.bin', Buffer.from([0, 1, 2]))
    symlinkSync('text.md', join(work, 'link'))
    raw(work, 'add', '.')
    raw(work, 'commit', '-qm', 'link')
    writeFileSync(join(work, 'data.bin'), Buffer.from([0, 9]))
    writeFileSync(join(work, 'new.md'), 'new\n')
    raw(work, 'add', 'new.md')
    rmSync(join(work, 'gone.md'))
    rmSync(join(work, 'link'))
    symlinkSync('data.bin', join(work, 'link'))
    for (const name of ['data.bin', 'gone.md', 'link']) {
      const { diff, version } = await fileDiff(work, name, false)
      expect(diff).toContain('diff --git')
      expect(version).toBeUndefined()
    }
    expect((await fileDiff(work, 'new.md', true)).version).toBeUndefined()
    expect((await fileDiff(work, '.', false)).version).toBeUndefined()
    expect(await fileDiff(work, 'text.md', false)).toEqual({ diff: '' })
  })

  test('is not offered in a conflict', async () => {
    branch()
    writeFileSync(join(work, 'b.txt'), 'mine\n')
    raw(work, 'add', '.')
    raw(work, 'commit', '-qm', 'mine')
    Bun.spawnSync(['git', '-C', work, 'merge', 'other'])
    expect(raw(work, 'status', '--porcelain')).toContain('AA b.txt')
    for (const staged of [false, true]) expect((await fileDiff(work, 'b.txt', staged)).version).toBeUndefined()
  })
})

test('unstaging a rename takes back both of its paths', async () => {
  mkdirSync(join(work, 'to'))
  raw(work, 'mv', 'a.txt', 'to/b.txt')
  for (const path of ['to/b.txt', 'to']) {
    raw(work, 'add', '-A')
    expect(raw(work, 'diff', '--cached', '--name-status', '-M')).toStartWith('R100')
    await git.unstage(work, path)
    expect(raw(work, 'diff', '--cached', '--name-status')).toBe('')
  }
})

describe('unstaging everything', () => {
  // A `git reset` without a path ends the merge, and the next commit would have one parent.
  test('keeps a merge that is under way', async () => {
    branch()
    raw(work, 'commit', '-q', '--allow-empty', '-m', 'third')
    raw(work, 'merge', '-q', '--no-commit', 'other')
    await git.unstage(work, undefined)
    expect(raw(work, 'diff', '--cached', '--name-only')).toBe('')
    await git.stage(work, undefined)
    await git.commit(work, 'merged')
    expect(raw(work, 'log', '-1', '--format=%P').split(' ')).toHaveLength(2)
  })

  test('works before the first commit', async () => {
    const fresh = `${work}-fresh`
    mkdirSync(fresh)
    raw(fresh, 'init', '-q', '-b', 'main')
    await git.unstage(fresh, undefined)
    writeFileSync(join(fresh, 'a.txt'), 'one\n')
    await git.stage(fresh, undefined)
    await git.unstage(fresh, undefined)
    expect(raw(fresh, 'ls-files')).toBe('')
    expect(readFileSync(join(fresh, 'a.txt'), 'utf8')).toBe('one\n')
  })

  test('takes back a submodule that moved, without going into it', async () => {
    plant.submodule()
    const sub = join(work, 'sub')
    const head = raw(work, 'rev-parse', 'HEAD:sub')
    raw(sub, '-c', 'user.name=T', '-c', 'user.email=t@example.invalid', '-c', 'filter.x.clean=', '-c', 'core.fsmonitor=', 'commit', '-q', '--allow-empty', '-m', 'moved')
    await git.stage(work, 'sub')
    expect(raw(work, 'ls-files', '-s', 'sub')).not.toContain(head)
    rmSync(ran, { force: true })
    await git.unstage(work, undefined)
    expect(raw(work, 'ls-files', '-s', 'sub')).toContain(head)
    expect(canaries()).toEqual([])
  })
})

test('text that arrives in several chunks stays whole', async () => {
  const text = '\u4E2D\u6587\u5B57\n'.repeat(60_000)
  writeFileSync(join(work, 'a.txt'), text)
  raw(work, 'commit', '-qam', 'long')
  // Compared as booleans: a failure would print megabytes.
  expect(await git.show(work, 'HEAD', 'a.txt') === text).toBe(true)
})

describe('a write that takes long', () => {
  const slowly = (seconds: number): Record<string, string> => {
    const config = `${work}.gitconfig`
    writeFileSync(config, `[filter "x"]\n\tclean = "sleep ${seconds}; cat"\n`)
    return { GIT_CONFIG_GLOBAL: config }
  }
  afterEach(() => { delete process.env.GIT_CONFIG_GLOBAL })

  test('may take much longer than a read', async () => {
    const timers = spyOn(globalThis, 'setTimeout')
    try {
      const limits = async (run: () => Promise<unknown>): Promise<number[]> => {
        timers.mockClear()
        await run()
        return timers.mock.calls.map(([, delay]) => delay ?? 0)
      }
      writeFileSync(join(work, 'a.txt'), 'two\n')
      expect(Math.max(...await limits(() => git.diff(work, 'a.txt', false)))).toBe(30_000)
      expect(Math.max(...await limits(() => git.stage(work, 'a.txt')))).toBeGreaterThanOrEqual(600_000)
      expect(Math.max(...await limits(() => git.commit(work, 'x')))).toBeGreaterThanOrEqual(600_000)
    } finally {
      timers.mockRestore()
    }
  })

  test('leaves no lock behind when it is stopped', async () => {
    Object.assign(process.env, slowly(3))
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await expect(git.runGit(work, ['add', '-A'], 700)).rejects.toThrow(/timed out after 700ms/)
    expect(existsSync(join(work, '.git/index.lock'))).toBe(false)
    delete process.env.GIT_CONFIG_GLOBAL
    await git.stage(work, undefined)
    expect(raw(work, 'diff', '--cached', '--name-only')).toBe('a.txt')
  })
})

// All of this is in the workspace, where an agent may write, and each makes Git work on something outside of it.
describe('a folder that points at another repository', () => {
  let other = ''
  beforeEach(() => {
    other = `${work}-other`
    repository(other)
    writeFileSync(join(other, 'a.txt'), 'unsaved work\n')
  })
  const nested = (): string => join(work, 'nested')
  const pointers: Record<string, () => string> = {
    'a .git file': () => { rmSync(join(work, '.git'), { recursive: true }); writeFileSync(join(work, '.git'), `gitdir: ${other}/.git\n`); return work },
    'a .git file in a subfolder': () => { mkdirSync(nested()); writeFileSync(join(nested(), '.git'), `gitdir: ${other}/.git\n`); return nested() },
    'a .git file for a linked worktree of the other': () => {
      raw(other, 'worktree', 'add', '-q', '-b', 'linked', `${other}-linked`)
      mkdirSync(nested())
      writeFileSync(join(nested(), '.git'), `gitdir: ${other}/.git/worktrees/${other.split('/').at(-1)}-linked\n`)
      return nested()
    },
    'a .git link': () => { rmSync(join(work, '.git'), { recursive: true }); symlinkSync(join(other, '.git'), join(work, '.git')); return work },
    'commondir': () => { writeFileSync(join(work, '.git/commondir'), `${other}/.git\n`); return work },
    'core.worktree': () => { raw(work, 'config', 'core.worktree', other); return work },
    'core.worktree in a subfolder': () => { repository(nested()); raw(nested(), 'config', 'core.worktree', other); return nested() },
    'core.worktree that names a parent folder': () => { repository(nested()); raw(nested(), 'config', 'core.worktree', work); return nested() },
  }
  for (const [name, point] of Object.entries(pointers)) {
    test(`is not written to: ${name}`, async () => {
      const selected = point()
      writeFileSync(join(selected, 'planted.txt'), 'planted\n')
      const before = [raw(other, 'for-each-ref'), raw(other, 'ls-files', '-s'), raw(other, 'status', '--short')]
      confined.length = 0
      for (const write of [() => git.discard(work, 'a.txt', selected), () => git.stage(work, undefined, selected), () => git.commit(work, 'x', selected), () => git.checkout(work, 'main', selected)])
        await expect(write()).rejects.toThrow(/does not name this folder as its own/)
      expect([raw(other, 'for-each-ref'), raw(other, 'ls-files', '-s'), raw(other, 'status', '--short')]).toEqual(before)
      expect(readFileSync(join(other, 'a.txt'), 'utf8')).toBe('unsaved work\n')
      expect(confined.map(policy => policy.mode)).not.toContain('workspace-write')
    })
  }

  test('is not accepted as a worktree of this one', async () => {
    raw(work, 'worktree', 'add', '-q', '-b', 'linked', `${work}-linked`)
    expect(await git.resolveWorktree(work, `${work}-linked`)).toBe(`${work}-linked`)
    writeFileSync(join(work, `.git/worktrees/${work.split('/').at(-1)}-linked/gitdir`), `${other}/.git\n`)
    expect((await git.worktrees(work)).map(entry => entry.path)).toContain(other)
    await expect(git.resolveWorktree(work, other)).rejects.toThrow(/unknown linked worktree/)
  })

  test('is written to where Git itself made it: a submodule, a worktree of one, and a worktree with relative paths', async () => {
    plant.submodule()
    const sub = join(work, 'sub')
    for (const key of ['filter.x.clean', 'core.fsmonitor']) raw(sub, 'config', '--unset', key)
    for (const [key, value] of [['user.email', 'test@example.invalid'], ['user.name', 'Test'], ['commit.gpgSign', 'false']] as const) raw(sub, 'config', key, value)
    raw(sub, 'worktree', 'add', '-q', '-b', 'linked', `${work}-of-sub`)
    raw(work, '-c', 'worktree.useRelativePaths=true', 'worktree', 'add', '-q', '-b', 'relative', `${work}-relative`)
    for (const folder of [sub, `${work}-of-sub`, `${work}-relative`]) {
      writeFileSync(join(folder, 'a.txt'), 'three\n')
      await git.stage(folder, undefined)
      await git.commit(folder, 'from the panel')
      expect(raw(folder, 'log', '-1', '--format=%s')).toBe('from the panel')
    }
  })
})

// Git fetches what such a clone left out when a command needs it, over the connection that the repository describes.
describe('in a clone that left files out', () => {
  let origin = ''
  let shared = ''
  let daemon: ReturnType<typeof Bun.spawn> | undefined
  beforeEach(async () => {
    branch()
    origin = work
    shared = `${origin}-shared`
    mkdirSync(shared, { recursive: true })
    raw(origin, 'config', 'uploadpack.allowFilter', 'true')
    raw(home, 'clone', '-q', '--bare', origin, `${shared}/origin.git`)
    raw(`${shared}/origin.git`, 'config', 'uploadpack.allowFilter', 'true')
    const served = await serve(shared, 'origin.git')
    daemon = served.daemon
    const { url } = served
    work = `${origin}-partial`
    raw(home, 'clone', '-q', '--filter=blob:none', url, work)
    raw(work, 'branch', '-q', 'other', 'origin/other')
    rmSync(ran, { force: true })
  })
  afterEach(async () => {
    daemon?.kill()
    await daemon?.exited
    daemon = undefined
  })

  test('switching fetches them', async () => {
    await git.checkout(work, 'other')
    expect(readFileSync(join(work, 'b.txt'), 'utf8')).toBe('b\n')
  })

  test('switching refuses local file:// remotes for lazy fetches', async () => {
    raw(work, 'remote', 'set-url', 'origin', `file://${origin}`)
    await expect(git.checkout(work, 'other')).rejects.toThrow(/transport 'file' not allowed/)
    expect(raw(work, 'branch', '--show-current')).toBe('main')
    expect(canaries()).toEqual([])
  })

  test('switching stops where the repository names a program for the connection', async () => {
    raw(work, 'remote', 'set-url', 'origin', 'ssh://example.invalid/x.git')
    raw(work, 'config', 'core.sshCommand', sh('ssh'))
    await expect(git.checkout(work, 'other')).rejects.toThrow(/core\.sshcommand.*terminal/s)
    expect(raw(work, 'branch', '--show-current')).toBe('main')
    expect(canaries()).toEqual([])
  })
})

// A stand-in for Git LFS, which not every computer has. Like the real one, it takes its programs from Git's settings.
describe('with Git LFS set up by the user', () => {
  const { GIT_CONFIG_GLOBAL: GLOBAL, GIT_CONFIG_NOSYSTEM: NOSYSTEM } = process.env
  const lfs = (file: string): void => {
    writeFileSync(file, `#!/bin/sh
case $1 in
  clean) extension=$(git config lfs.extension.x.clean) && sh -c "$extension" && exit; cat ;;
  smudge) for key in core.sshCommand lfs.customtransfer.x.path; do program=$(git config $key) && sh -c "$program" < /dev/null; done
    printf 'protocol=https\\nhost=example.invalid\\n\\n' | git credential fill > /dev/null; cat ;;
esac
`)
    chmodSync(file, 0o755)
  }
  beforeEach(() => {
    const program = join(home, 'git-lfs-stand-in')
    lfs(program)
    writeFileSync(join(home, 'gitconfig'), `[filter "lfs"]\n\tclean = ${program} clean\n\tsmudge = ${program} smudge\n\trequired = true\n[credential]\n\thelper = "!echo mine >> ${ran}; :"\n`)
    process.env.GIT_CONFIG_GLOBAL = join(home, 'gitconfig')
    // A real Git LFS that is set up for the whole computer would run in place of this one.
    process.env.GIT_CONFIG_NOSYSTEM = '1'
    writeFileSync(join(work, '.gitattributes'), '*.txt filter=lfs\n')
    raw(work, 'commit', '-qam', 'lfs')
    branch()
    rmSync(ran, { force: true })
  })
  afterEach(() => {
    if (GLOBAL === undefined) delete process.env.GIT_CONFIG_GLOBAL
    else process.env.GIT_CONFIG_GLOBAL = GLOBAL
    if (NOSYSTEM === undefined) delete process.env.GIT_CONFIG_NOSYSTEM
    else process.env.GIT_CONFIG_NOSYSTEM = NOSYSTEM
  })

  test('its extensions do not run', async () => {
    raw(work, 'config', 'lfs.extension.x.clean', sh('extension'))
    writeFileSync(join(work, 'a.txt'), 'two\n')
    expect((await git.status(work)).entries.map(entry => entry.path)).toContain('a.txt')
    expect(await git.diff(work, 'a.txt', false)).toContain('+two')
    for (const write of [() => git.stage(work, undefined), () => git.checkout(work, 'other')])
      await expect(write()).rejects.toThrow(/lfs\.extension\.x\.clean.*terminal/s)
    expect(canaries()).toEqual([])
  })

  test('its transfer programs do not run, and staging still works', async () => {
    raw(work, 'config', 'lfs.customtransfer.x.path', sh('transfer'))
    await expect(git.checkout(work, 'other')).rejects.toThrow(/lfs\.customtransfer\.x\.path.*terminal/s)
    writeFileSync(join(work, 'a.txt'), 'two\n')
    await git.stage(work, undefined)
    expect(canaries()).toEqual([])
  })

  test('its downloads use the connection of the user, not that of the repository', async () => {
    raw(work, 'config', 'core.sshCommand', sh('ssh'))
    raw(work, 'config', 'core.askPass', sh('askpass'))
    raw(work, 'config', 'credential.helper', `!${sh('helper')}`)
    raw(work, 'config', 'credential.https://example.invalid.helper', `!${sh('helper')}`)
    rmSync(ran, { force: true })
    // `ssh` without arguments only prints how to use it.
    await git.checkout(work, 'other')
    expect(raw(work, 'branch', '--show-current')).toBe('other')
    expect(canaries()).toEqual(['mine'])
  })
})

test('a git that the repository puts on PATH is not used', async () => {
  const PATH = process.env.PATH
  mkdirSync(join(work, 'bin'))
  script(join(work, 'bin/git'), 'planted git')
  process.env.PATH = `${join(work, 'bin')}:${PATH}`
  try {
    expect((await git.status(work)).isRepo).toBe(true)
  } finally {
    process.env.PATH = PATH
  }
  expect(canaries()).toEqual([])
})

test('a filter whose name cannot be passed on stops the read', async () => {
  raw(work, 'config', 'filter.a=b.clean', sh('clean'))
  writeFileSync(join(work, '.gitattributes'), '*.txt filter=a=b\n')
  writeFileSync(join(work, 'a.txt'), 'two\n')
  await git.status(work).catch(() => {})
  await git.diff(work, 'a.txt', false).catch(() => {})
  expect(canaries()).toEqual([])
})

test('a change never lands in another repository than the selected one', async () => {
  const gone = join(work, 'gone')
  writeFileSync(join(work, 'a.txt'), 'two\n')
  const before = [raw(work, 'rev-parse', 'HEAD'), raw(work, 'status', '--short')]
  const writes = [
    () => git.stage(work, 'a.txt', gone), () => git.unstage(work, 'a.txt', gone), () => git.commit(work, 'x', gone),
    () => git.discard(work, 'a.txt', gone), () => git.checkout(work, 'main', gone), () => git.revert(work, 'HEAD', gone),
    () => git.cherryPick(work, 'HEAD', gone), () => git.push(work, gone), () => git.publish(work, gone), () => git.pull(work, gone),
  ]
  for (const write of writes) await expect(write()).rejects.toThrow(/no longer in this workspace/)
  expect([raw(work, 'rev-parse', 'HEAD'), raw(work, 'status', '--short')]).toEqual(before)
  // Reading still answers, with the root it is about, so that the panel can correct its choice.
  expect((await git.status(work, gone)).root).toBe(work)
  await git.stage(work, 'a.txt', work)
  expect(raw(work, 'status', '--short')).toBe('M  a.txt')
})

describe.skipIf(process.platform === 'win32')('hooks run only as the user allowed them:', () => {
  let file = ''
  beforeEach(() => {
    file = join(home, `approvals-${count}`, 'hooks.json')
    useHookApprovals(new HookApprovals(file))
    writeFileSync(join(work, 'a.txt'), 'two\n')
    raw(work, 'add', '.')
  })
  afterEach(() => useHookApprovals(undefined))
  const allowAll = async (cwd = work): Promise<void> => allow(cwd, (await hooks(cwd)).fingerprint)
  const refused = async (cwd = work): Promise<void> => {
    const error = await git.commit(cwd, 'x').then(() => undefined, (reason: unknown) => reason)
    expect(error).toMatchObject({ code: 'git-hooks' })
    expect(canaries()).toEqual([])
  }

  test('not before, then in the sandbox and without keys, until they are forgotten', async () => {
    writeFileSync(join(work, '.git/hooks/pre-commit'), `#!/bin/sh\necho "key=$PLANTED_API_KEY plain=$PLANTED_PLAIN" >> ${ran}\n`)
    chmodSync(join(work, '.git/hooks/pre-commit'), 0o755)
    script(join(work, '.git/hooks/post-commit'), 'post-commit')
    process.env.PLANTED_API_KEY = 'secret'
    process.env.PLANTED_PLAIN = 'plain'
    try {
      await refused()
      const shown = await hooks(work)
      expect(shown).toMatchObject({ allowed: false, confined: true })
      expect(shown.files.find(({ path }) => path === 'pre-commit')).toMatchObject({ runs: true, text: readFileSync(join(work, '.git/hooks/pre-commit'), 'utf8') })
      await allow(work, shown.fingerprint)
      expect(statSync(file).mode & 0o777).toBe(0o600)
      expect((await hooks(work)).allowed).toBe(true)
      confined.length = 0
      await git.commit(work, 'x')
      expect(confined.at(-1)).toMatchObject({ mode: 'workspace-write', workspaceRoot: work })
      expect(canaries()).toEqual(['key= plain=plain', 'post-commit'])
      rmSync(ran)
      await forget(work)
      raw(work, 'rm', '-q', 'a.txt')
      await refused()
    }
    finally {
      delete process.env.PLANTED_API_KEY
      delete process.env.PLANTED_PLAIN
    }
  })

  test('a hook that fails stops the commit, and its output is the message', async () => {
    writeFileSync(join(work, '.git/hooks/pre-commit'), '#!/bin/sh\necho "lint failed"\nexit 1\n')
    chmodSync(join(work, '.git/hooks/pre-commit'), 0o755)
    await allowAll()
    await expect(git.commit(work, 'x')).rejects.toThrow('lint failed')
    expect(raw(work, 'log', '--format=%s')).toBe('first')
  })

  const changes: Record<string, () => void> = {
    'the hook': () => script(join(work, '.git/hooks/pre-commit'), 'other'),
    'a file beside it': () => writeFileSync(join(work, '.git/hooks/lib.sh'), 'echo other\n'),
    'a new file': () => writeFileSync(join(work, '.git/hooks/new'), ''),
    'who may run a file': () => chmodSync(join(work, '.git/hooks/lib.sh'), 0o755),
    'the target of a link': () => writeFileSync(join(work, 'linked.sh'), 'echo other\n'),
    'where a link leads': () => {
      writeFileSync(join(work, 'same.sh'), 'echo linked\n')
      rmSync(join(work, '.git/hooks/linked'))
      symlinkSync('../../same.sh', join(work, '.git/hooks/linked'))
    },
    'the folder of the hooks': () => {
      Bun.spawnSync(['cp', '-RP', join(work, '.git/hooks'), join(work, '.git/copy')])
      raw(work, 'config', 'core.hooksPath', '.git/copy')
    },
  }
  for (const [name, change] of Object.entries(changes)) {
    test(`a change of ${name} asks again`, async () => {
      script(join(work, '.git/hooks/pre-commit'), 'allowed')
      writeFileSync(join(work, '.git/hooks/lib.sh'), 'echo lib\n')
      writeFileSync(join(work, 'linked.sh'), 'echo linked\n')
      symlinkSync('../../linked.sh', join(work, '.git/hooks/linked'))
      const { fingerprint } = await hooks(work)
      await allow(work, fingerprint)
      change()
      await refused()
      // Nor can the old list still be allowed.
      await expect(allow(work, fingerprint)).rejects.toThrow('changed')
      await refused()
      await allowAll()
      await git.commit(work, 'x')
      expect(canaries()).toHaveLength(1)
    })
  }

  test('an approval does not count for another checkout', async () => {
    script(join(work, '.git/hooks/pre-commit'), 'allowed')
    await allowAll()
    const other = `${work}-other`
    raw(work, 'worktree', 'add', '-q', other)
    writeFileSync(join(other, 'a.txt'), 'three\n')
    raw(other, 'add', '.')
    await refused(other)
    await allowAll(other)
    // The first one keeps its own.
    expect((await hooks(work)).allowed).toBe(true)
    await git.commit(other, 'x')
    expect(canaries()).toEqual(['allowed'])
  })

  test('Husky works, and what it starts in .husky belongs to the approval', async () => {
    mkdirSync(join(work, '.husky/_'), { recursive: true })
    writeFileSync(join(work, '.husky/_/h'), '#!/usr/bin/env sh\nn=$(basename "$0")\ns=$(dirname "$(dirname "$0")")/$n\n[ ! -f "$s" ] && exit 0\nexport PATH="node_modules/.bin:$PATH"\nsh -e "$s" "$@"\n')
    for (const hook of ['pre-commit', 'commit-msg']) {
      writeFileSync(join(work, '.husky/_', hook), '#!/usr/bin/env sh\n. "${0%/*}/h"\n')
      chmodSync(join(work, '.husky/_', hook), 0o755)
    }
    writeFileSync(join(work, '.husky/pre-commit'), 'lint\n')
    mkdirSync(join(work, 'node_modules/.bin'), { recursive: true })
    script(join(work, 'node_modules/.bin/lint'), 'lint')
    raw(work, 'config', 'core.hooksPath', '.husky/_')
    await refused()
    expect((await hooks(work)).files.filter(({ runs }) => runs).map(({ path }) => path)).toEqual(['_/commit-msg', '_/pre-commit', 'pre-commit'])
    await allowAll()
    writeFileSync(join(work, '.husky/pre-commit'), 'lint --other\n')
    await refused()
    await allowAll()
    await git.commit(work, 'x')
    expect(canaries()).toEqual(['lint'])
  })

  test('a hook in a folder that only looks like that of Husky is shown as one', async () => {
    mkdirSync(join(work, 'x/_'), { recursive: true })
    script(join(work, 'x/_/pre-commit'), 'x')
    raw(work, 'config', 'core.hooksPath', 'x/_')
    expect((await hooks(work)).files).toMatchObject([{ path: '_/pre-commit', runs: true }])
  })

  test('nothing else that a repository names gets allowed with them', async () => {
    script(join(work, '.git/hooks/pre-commit'), 'allowed')
    await allowAll()
    raw(work, 'config', 'hook.lint.command', `echo configured >> ${ran}`)
    raw(work, 'config', 'hook.lint.event', 'pre-commit')
    await expect(git.commit(work, 'x')).rejects.toThrow(/configuration.*terminal/s)
    raw(work, 'config', 'hook.lint.event', 'post-commit')
    raw(work, 'config', 'filter.x.clean', sh('clean'))
    await expect(git.commit(work, 'x')).rejects.toThrow('filter.x.clean')
    raw(work, 'config', '--unset', 'filter.x.clean')
    await git.commit(work, 'x')
    expect(canaries()).toEqual(['allowed'])
    // Commands that never stopped at a hook still run none.
    rmSync(ran)
    script(join(work, '.git/hooks/post-checkout'), 'checkout')
    await allowAll()
    await createBranch(work, 'side')
    expect(canaries()).toEqual([])
  })

  /** Push to a repository here, over an SSH program of the user, because a push to a path is always refused. */
  const pushAfterApproval = async (): Promise<void> => {
    const remote = `${work}-remote.git`
    raw(home, 'init', '-q', '--bare', remote)
    raw(work, 'remote', 'add', 'origin', `ssh://example.invalid${remote}`)
    raw(work, 'config', 'branch.main.remote', 'origin')
    raw(work, 'config', 'branch.main.merge', 'refs/heads/main')
    const ssh = `${work}-ssh`
    writeFileSync(ssh, '#!/bin/sh\nfor last; do :; done\nexec sh -c "$last"\n')
    chmodSync(ssh, 0o755)
    process.env.GIT_SSH_COMMAND = ssh
    process.env.GIT_SSH_VARIANT = 'simple'
    try {
      await expect(git.push(work)).rejects.toMatchObject({ code: 'git-hooks' })
      await allowAll()
      await git.push(work)
      expect(raw(remote, 'rev-parse', 'main')).toBe(raw(work, 'rev-parse', 'HEAD'))
    }
    finally {
      delete process.env.GIT_SSH_COMMAND
      delete process.env.GIT_SSH_VARIANT
    }
  }

  test('a push runs its hook', async () => {
    script(join(work, '.git/hooks/pre-push'), 'pre-push')
    await pushAfterApproval()
    expect(canaries()).toEqual(['pre-push'])
  })

  test.skipIf(Bun.which('git-lfs') === null)('the hooks of the real Git LFS work', async () => {
    raw(work, 'lfs', 'update')
    expect(readFileSync(join(work, '.git/hooks/pre-push'), 'utf8')).toContain('git lfs pre-push')
    await pushAfterApproval()
  })

  test('what cannot be shown in full cannot be allowed', async () => {
    script(join(work, '.git/hooks/pre-commit'), 'x')
    const extra = join(work, '.git/hooks/extra')
    const stops = async (message: string): Promise<void> => {
      await expect(hooks(work)).rejects.toThrow(message)
      await expect(git.commit(work, 'x')).rejects.toThrow(message)
      rmSync(extra, { recursive: true })
    }
    writeFileSync(extra, Buffer.from([0x7F, 0x45, 0x4C, 0x46, 0]))
    await stops('not text')
    writeFileSync(extra, Buffer.from([0x23, 0xFF, 0xFE]))
    await stops('not text')
    Bun.spawnSync(['mkfifo', extra])
    await stops('not a file')
    symlinkSync(home, extra)
    await stops('not a file')
    writeFileSync(extra, 'x'.repeat(600 * 1024))
    await stops('too much')
    mkdirSync(extra)
    for (let index = 0; index < 201; index += 1) writeFileSync(join(extra, String(index)), '')
    await stops('too much')
    expect(canaries()).toEqual([])
  })

  test('a damaged list of approvals allows nothing', async () => {
    script(join(work, '.git/hooks/pre-commit'), 'x')
    await allowAll()
    writeFileSync(file, '{"')
    await refused()
    writeFileSync(file, JSON.stringify({ [work]: true }))
    await refused()
  })
})

test('the hooks dialog shows characters that could hide something', () => {
  expect(visible('a\u202Eb\u200B\tc\r\nd\re\u001B[2K')).toBe('a[U+202E]b[U+200B]\tc\nd[U+000D]e[U+001B][2K')
  expect(visible('echo "héllo 日本 😀"\n')).toBe('echo "héllo 日本 😀"\n')
})

describe('without a Git that works', () => {
  const { PATH } = process.env
  afterEach(() => { process.env.PATH = PATH })

  test('the status says so, and not that there is no repository', async () => {
    process.env.PATH = join(home, 'empty')
    expect(await git.status(work)).toEqual({ isRepo: false, entries: [], repositories: [], problem: { platform: process.platform } })
    process.env.PATH = PATH
    expect((await git.status(work)).isRepo).toBe(true)
  })

  test.skipIf(process.platform === 'win32')('an old one is not used', async () => {
    const bin = join(home, `old-${count}`)
    mkdirSync(bin)
    writeFileSync(join(bin, 'git'), `#!/bin/sh\necho "$@" >> ${ran}\necho git version 2.25.1\n`)
    chmodSync(join(bin, 'git'), 0o755)
    process.env.PATH = bin
    expect((await git.status(work)).problem).toEqual({ platform: process.platform, version: '2.25.1' })
    expect(canaries()).toEqual(['--version'])
    expect(['2.25.1', '1.9', '2.26.0', '2.50.1 (Apple Git-155)', '3.0.0'].map(tooOld)).toEqual([true, true, false, false, false])
  })

  test.skipIf(process.platform !== 'darwin')('the stand-in of a Mac without developer tools is not started', async () => {
    process.env.PATH = '/usr/bin'
    expect(await findGit(work, async () => { throw new Error('no developer tools') })).toEqual({ problem: { platform: 'darwin' } })
  })
})
