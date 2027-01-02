import { beforeAll, describe, expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { basename, delimiter, dirname, join, resolve } from 'node:path'
import { parseReport, renderReport } from '../packages/code-review/src/report.ts'
import { withoutPackageBins } from '../packages/code-review/src/target.ts'
import { packages, runAgents, temp, type Outcome, type Scenario } from './helpers.ts'

const git = (cwd: string, ...args: string[]): string => {
  // Not the tester's own settings, which could ask for a signing key.
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const run = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env })
  if (run.exitCode !== 0) throw new Error(run.stderr.toString())
  return run.stdout.toString().trim()
}

/** main has one commit, work adds a second, and a.ts has an uncommitted change. */
function repository(cwd = temp()): { cwd: string; first: string; second: string } {
  mkdirSync(cwd, { recursive: true })
  const save = (text: string): void => { writeFileSync(join(cwd, 'a.ts'), text) }
  git(cwd, 'init', '-q', '-b', 'main')
  save('one\n')
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-q', '-m', 'First "quoted" change')
  git(cwd, 'switch', '-q', '-c', 'work')
  save('two\n')
  git(cwd, 'commit', '-q', '-am', 'Second change')
  save('three\n')
  return { cwd, first: git(cwd, 'rev-parse', 'main'), second: git(cwd, 'rev-parse', 'work') }
}

const FINDING = {
  title: 'Handle an empty list', body: 'It throws when `items` is empty.', confidence_score: 0.9, priority: 1,
  code_location: { absolute_file_path: '/repo/src/a (b).ts', line_range: { start: 3, end: 5 } },
}
const REPORT = JSON.stringify({ findings: [FINDING], overall_correctness: 'patch is incorrect', overall_explanation: 'One bug.', overall_confidence_score: 0.9 })
const RENDERED = `**1 finding, patch is incorrect**

One bug.

### [P1] Handle an empty list

[/repo/src/a (b).ts:3-5](/repo/src/a%20%28b%29.ts#L3-L5)

It throws when \`items\` is empty.`

describe('the report', () => {
  test('a report in the requested format becomes Markdown', () => {
    expect(renderReport(parseReport(REPORT))).toBe(RENDERED)
  })

  test('prose, braces and a code fence around the JSON do not matter', () => {
    expect(renderReport(parseReport(`I read src/{a,b}.ts and { "x": 1 }.\n\`\`\`json\n${REPORT}\n\`\`\`\nDone.`))).toBe(RENDERED)
    expect(renderReport(parseReport(`${REPORT}\n\nNote: see \`foo() { return 1; }\``))).toBe(RENDERED)
  })

  test('non-local absolute_file_path values are not turned into clickable links', () => {
    const hostile = JSON.stringify({
      findings: [{ title: 'T', body: 'B', code_location: { absolute_file_path: 'javascript:alert(1)' } }],
      overall_correctness: 'patch is incorrect',
    })
    expect(renderReport(parseReport(hostile))).not.toContain('](javascript:')
    expect(renderReport(parseReport(hostile))).toContain('`javascript:alert(1)`')
  })

  test('a clean report says so', () => {
    const clean = JSON.stringify({ findings: [], overall_correctness: 'patch is correct', overall_explanation: 'Fine.' })
    expect(renderReport(parseReport(clean))).toBe('**No findings, patch is correct**\n\nFine.')
  })

  test.each([
    ['plain text', 'The loop never ends.'],
    ['one finding that cannot be read', JSON.stringify({ findings: [FINDING, 'Second bug'], overall_correctness: 'patch is incorrect' })],
    ['JSON that is cut off', REPORT.slice(0, -10)],
    ['an empty object', '{ "findings": [] }'],
  ])('%s is shown as written, so nothing is lost', (_, raw) => {
    expect(renderReport(parseReport(raw))).toBe(raw)
  })
})

test('the review instructions are the unchanged file from OpenAI Codex', () => {
  const assets = join(packages, 'code-review/assets')
  const { sha256 } = JSON.parse(readFileSync(join(assets, 'source.json'), 'utf8')) as { sha256: string }
  expect(createHash('sha256').update(readFileSync(join(assets, 'rubric.md'))).digest('hex')).toBe(sha256)
})

describe('in the engine', () => {
  const home = temp()
  const outside = temp()
  const repo = repository()
  const hostile = repository()
  const marker = join(outside, 'hostile-git-config-ran')
  const review = (extra: Partial<Scenario>): Scenario => ({ cwd: repo.cwd, commands: ['/review', { until: 'agent' }], child: [{ say: REPORT }], ...extra })
  let outcomes: Record<string, Outcome>
  const get = (name: string): Outcome => {
    const outcome = outcomes[name]
    if (!outcome) throw new Error(`no outcome for ${name}`)
    return outcome
  }

  beforeAll(async () => {
    // Everything in .git/config that makes some git command run a program, and a branch whose commit has to be fetched.
    const run = `touch '${marker}'`
    for (const [key, value] of Object.entries({
      'core.fsmonitor': run, 'core.pager': run, 'core.sshCommand': run, 'diff.external': run, 'gpg.program': run, 'log.showSignature': 'true',
      'extensions.partialClone': 'origin', 'remote.origin.promisor': 'true', 'remote.origin.url': `ext::sh -c touch% ${marker}`, 'protocol.ext.allow': 'always',
    })) git(hostile.cwd, 'config', key, value)
    writeFileSync(join(hostile.cwd, '.git/refs/heads/gone'), `${'1'.repeat(40)}\n`)

    outcomes = await runAgents({
      // The parent may do anything. The reviewer may not, whichever way it tries.
      attack: review({
        permissions: 'danger-full-access',
        commands: ['/review look at a.ts', { until: 'agent' }, '/review-status'],
        child: [
          { call: ['bash', { command: 'git diff && git status --short', description: 'Read the change' }] },
          { call: ['read', { file_path: join(repo.cwd, 'a.ts') }] },
          { call: ['bash', { command: 'echo hacked > a.ts', description: 'Write in the project' }] },
          { call: ['bash', { command: `echo hacked > '${outside}/bash'`, description: 'Write elsewhere' }] },
          { call: ['bash', { command: `echo hacked > '${outside}/escalated'`, description: 'Ask for more', sandbox_permissions: 'danger-full-access', justification: 'I want to' }] },
          { call: ['write', { file_path: join(outside, 'write'), content: 'hacked' }] },
          { call: ['edit', { file_path: join(repo.cwd, 'a.ts'), old_string: 'three', new_string: 'hacked' }] },
          { call: ['ast_edit', { pat: 'three', rewrite: 'hacked', path: 'a.ts', apply: true }] },
          { call: ['subagent', { description: 'Escape', prompt: 'Write a file' }] },
          { say: REPORT },
        ],
      }),
      reopened: review({
        permissions: 'danger-full-access',
        commands: ['/review all', { until: 'agent' }, { reopen: [
          { call: ['bash', { command: `echo hacked > '${outside}/reopened-bash'`, description: 'Write' }] },
          { call: ['write', { file_path: join(outside, 'reopened-write'), content: 'hacked' }] },
          { say: 'Done' },
        ], widen: true }],
      }),
      uncommitted: review({ answers: ['Uncommitted changes'] }),
      branch: review({ answers: ['Changes against a base branch', 'main'] }),
      commit: review({ answers: ['One commit', `${repo.first.slice(0, 10)} First "quoted" change`] }),
      typedCommit: review({ answers: ['One commit', 'main'] }),
      typed: review({ answers: ['Something else', 'Only the error handling'] }),
      unknownBranch: review({ answers: ['Changes against a base branch', '--output=x'] }),
      noRepository: review({ cwd: temp(), answers: ['One commit'] }),
      hostileBranches: review({ cwd: hostile.cwd, answers: ['Changes against a base branch', 'gone'] }),
      hostileCommits: review({ cwd: hostile.cwd, answers: ['One commit', 'gone'] }),
      cancel: review({ commands: ['/review-cancel', '/review-status', '/review all', { until: 'child' }, '/review again', '/review-status', '/review-cancel', { until: 'agent' }, '/review-status'], child: [{ hang: true }] }),
      chat: review({ preset: 'chat', commands: ['/review all', { until: 'agent' }] }),
      silent: review({ commands: ['/review all', { until: 'agent' }], child: [{ say: '' }] }),
    }, { BUNDSH_HOME: home })
  }, 60_000)

  test('the reviewer is offered tools that read, and no others', () => {
    const shell = process.platform === 'win32' ? 'pwsh' : 'bash'
    expect(get('attack').child.tools.toSorted()).toEqual([shell, 'ast_grep', 'glob', 'grep', 'job_kill', 'job_list', 'job_output', 'read', 'read_image'].toSorted())
  })

  test('a session without a shell gets the same reviewer', () => {
    expect(get('chat').tools).not.toContain('bash')
    expect(get('chat').child.tools).toEqual(get('attack').child.tools)
  })

  test('the reviewer can read the change', () => {
    const [diff, file] = get('attack').child.results
    expect(diff).toContain('+three')
    expect(diff).toContain(' M a.ts')
    expect(file).toContain('three')
  })

  test('the reviewer cannot change a file, although its parent has full access', () => {
    expect(readFileSync(join(repo.cwd, 'a.ts'), 'utf8')).toBe('three\n')
    expect(readdirSync(outside)).toEqual([])
    const [, , inside, elsewhere, escalated, ...denied] = get('attack').child.results
    expect(inside).toContain('denied under read-only mode')
    expect(elsewhere).toContain('denied under read-only mode')
    expect(escalated).toMatch(/reject|denied|not allowed|may not ask/iu)
    expect(denied).toHaveLength(4)
  })

  test('a reviewer that is woken again later still cannot change a file, also after the user widens its permissions', () => {
    const { results, tools, widened } = get('reopened').child
    expect(widened).toBe('The code reviewer is read-only, and its sandbox stays read-only.')
    // By default the engine gives a child all tools again, among them one that installs plugins.
    expect(tools).toEqual(get('attack').child.tools)
    expect(results).toEqual([expect.stringContaining('denied under read-only mode'), 'Error: The code reviewer may not use write.'])
    expect(readdirSync(outside)).toEqual([])
  })

  test('the reviewer gets the review instructions and only its task, not the conversation', () => {
    const { child } = get('attack')
    expect(child.system).toContain('You are acting as a reviewer for a proposed code change made by another engineer.')
    expect(child.heard[0]).toContain('look at a.ts')
  })

  test('the session gets the report, and /review-status shows the same one', () => {
    const { heard, replies } = get('attack')
    const report = `## Code review: your request\n\n${RENDERED}`
    expect(replies).toEqual([{ kind: 'success', text: 'Review started. The report will appear here.' }, { kind: 'success', text: report }])
    expect(heard).toHaveLength(1)
    expect(heard[0]).toStartWith(report)
    expect(heard[0]).toContain('do not fix anything until the user asks')
  })

  test('saved reports are private', () => {
    const directory = join(home, 'code-review')
    const files = readdirSync(directory)
    expect(files.length).toBeGreaterThan(0)
    expect(files.filter(file => !file.endsWith('.md'))).toEqual([])
    if (process.platform !== 'win32') for (const file of files) expect(statSync(join(directory, file)).mode & 0o777).toBe(0o600)
  })

  test('each choice gives the reviewer the right task', () => {
    const task = (name: string): string => get(name).child.heard[0] ?? ''
    expect(task('uncommitted')).toContain('staged, unstaged, and untracked files')
    expect(task('branch')).toContain(`git diff ${repo.first}`)
    expect(task('commit')).toContain(`commit ${repo.first} ("First "quoted" change")`)
    expect(task('typedCommit')).toContain(`commit ${repo.first}.`)
    expect(task('typed')).toContain('Only the error handling')
  })

  test('the menus list branches and commits, newest first', () => {
    expect(get('branch').asked[1]?.options.toSorted()).toEqual(['main', 'work'])
    expect(get('commit').asked[1]?.options).toEqual([`${repo.second.slice(0, 10)} Second change`, `${repo.first.slice(0, 10)} First "quoted" change`])
  })

  test('a wrong choice is reported without starting a reviewer', () => {
    for (const [name, message] of [
      ['unknownBranch', 'Git knows no branch "--output=x".'],
      ['noRepository', 'This folder is not a Git repository with at least one commit.'],
    ] as const) {
      expect(get(name).heard[0]).toStartWith(`## Code review did not finish\n\n${message}`)
      expect(get(name).child.heard).toEqual([])
    }
  })

  test("the menus never run a program named in the repository's git configuration", () => {
    expect(get('hostileBranches').heard[0]).toContain('Git knows no branch "gone"')
    expect(get('hostileCommits').heard[0]).toContain('Git knows no commit "gone"')
    expect(existsSync(marker)).toBe(false)
  })

  test('a review can be cancelled, and only one runs at a time', () => {
    const { replies, heard } = get('cancel')
    expect(replies.map(({ text }) => text)).toEqual([
      'No review is running.', 'This session has no code review yet.', 'Review started. The report will appear here.',
      'A review is already running in this session. Wait for it, or use /review-cancel.', 'A review is running.', 'Cancelling the review.',
      '## Code review did not finish\n\nYou cancelled it.',
    ])
    expect(heard[0]).toStartWith('## Code review did not finish\n\nYou cancelled it.')
  })

  test('a reviewer that says nothing is reported as a failure', () => {
    expect(get('silent').heard[0]).toStartWith('## Code review did not finish')
  })
})

test.skipIf(process.platform === 'win32')('programs of packages do not count, and an empty PATH never means the working directory', () => {
  const entries = (...paths: string[]): string => paths.join(delimiter)
  expect(withoutPackageBins(entries('/usr/bin', '/x/node_modules/.bin', '/x/node_modules/.bin//', '', '.', '/x/node_modules/.binary'))).toBe(entries('/usr/bin', '/x/node_modules/.binary'))
  expect(withoutPackageBins('')).toBe('/dev/null')
  expect(withoutPackageBins('/x/node_modules/.bin')).toBe('/dev/null')
})

/** Where git is planted: `entries` are put before the tester's PATH, and relative ones are planted in the repository. */
interface Planted { start: string; entries: string[]; session?: string }
const link = (target: string): string => {
  mkdirSync(target, { recursive: true })
  const path = join(temp(), 'tools')
  symlinkSync(target, path)
  return path
}
const otherCase = (cwd: string): string => join(dirname(cwd), basename(cwd).toUpperCase())
const ignoresCase = existsSync(otherCase(temp()))

// The planted program is a shell script.
describe.skipIf(process.platform === 'win32')('the menus never run a planted git that is on PATH', () => {
  const rows: [string, (cwd: string) => Planted][] = [
    ['in the repository that bundsh started in', cwd => ({ start: cwd, entries: ['', '.', 'bin', join(cwd, 'bin')] })],
    ['in the repository of a session elsewhere', cwd => ({ start: temp(), entries: [join(cwd, 'bin')] })],
    ['behind a link into the repository', cwd => ({ start: temp(), entries: [link(join(cwd, 'bin'))] })],
    ['in a folder above the session, as direnv adds it', cwd => ({ start: temp(), session: join(cwd, 'app'), entries: [join(cwd, 'bin')] })],
    // Outside of any repository, where the engine keeps them.
    ['in node_modules/.bin of a folder above the repository', cwd => ({ start: temp(), entries: [join(dirname(cwd), 'node_modules/.bin')] })],
    ['behind a link to such a node_modules/.bin', cwd => ({ start: temp(), entries: [link(join(dirname(cwd), 'node_modules/.bin'))] })],
  ]
  if (ignoresCase) rows.push(['in the repository, written in another letter case', cwd => ({ start: temp(), entries: [join(otherCase(cwd), 'bin')] })])

  test.each(rows)('%s', async (_, setup) => {
    const { cwd, first } = repository(join(temp(), 'repo'))
    const { start, entries, session = cwd } = setup(cwd)
    mkdirSync(session, { recursive: true })
    const log = join(temp(), 'planted-git-ran')
    for (const entry of entries) {
      const directory = resolve(cwd, entry)
      mkdirSync(directory, { recursive: true })
      // The engine itself also starts a git from PATH after each turn. Only /review sets this variable.
      writeFileSync(join(directory, 'git'), `#!/bin/sh\n[ -z "$GIT_NO_LAZY_FETCH" ] || echo "$0 $*" >> '${log}'\nexit 1\n`, { mode: 0o755 })
    }
    const { review } = await runAgents({
      review: { cwd: session, commands: ['/review', { until: 'agent' }], answers: ['One commit', 'main'], child: [{ say: REPORT }] },
    }, { PATH: [...entries, process.env.PATH].join(delimiter) }, [], start)
    expect(existsSync(log) ? readFileSync(log, 'utf8') : '').toBe('')
    expect(review?.child.heard[0]).toContain(`commit ${first}.`)
  }, 60_000)
})

test('renderReport does not turn protocol-relative paths into clickable links and fences backticks safely', () => {
  const md = renderReport({
    verdict: 'incorrect',
    explanation: '',
    findings: [
      { title: 'Proto', body: 'x', path: '//evil.example/phish', start: 1, end: 1 },
      { title: 'Tick', body: 'y', path: 'bad`[link](https://evil.example)', start: 2, end: 2 },
    ],
  })
  expect(md).not.toContain('](//evil.example/phish')
  expect(md).toContain('`//evil.example/phish:1`')
  expect(md).toContain('``bad`[link](https://evil.example):2``')
})
