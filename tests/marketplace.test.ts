import { afterAll, beforeAll, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs'
import { delimiter, dirname, join } from 'node:path'
import { parseCatalog, parseSource } from '../packages/marketplace/src/catalog.ts'
import { localChild, trustedPath } from '../packages/marketplace/src/download.ts'
import { describePrograms, frontmatter, readPlugin } from '../packages/marketplace/src/plugin.ts'
import { fenced } from '../packages/marketplace/src/shared.ts'
import { Store } from '../packages/marketplace/src/state.ts'
import { readTar } from '../packages/marketplace/src/tar.ts'
import { copiedSources, engineSources } from '../scripts/copy-hooks.ts'
import { runAgents, temp, type Outcome, type Scenario, type Step } from './helpers.ts'

const posix = process.platform !== 'win32'
const fixtureServer = readFileSync(join(import.meta.dir, 'fixtures/mcp-server.js'), 'utf8')

const git = (cwd: string, ...args: string[]): Buffer => {
  const env = { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' }
  const run = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...args], { cwd, env })
  if (run.exitCode !== 0) throw new Error(run.stderr.toString())
  return run.stdout
}

/** A file that starts with #! is executable. */
function save(folder: string, files: Record<string, string>): void {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(folder, name)), { recursive: true })
    writeFileSync(join(folder, name), text, { mode: text.startsWith('#!') ? 0o755 : 0o644 })
  }
}

const skill = (name: string, body = `BODY-${name}`): string => `---\nname: ${name}\ndescription: The ${name} skill\n---\n${body}\n`
const catalog = (name: string, plugins: object[]): string => JSON.stringify({ name, owner: { name: 't' }, plugins })

/** Stands in for GitHub: owner/repo is a folder below `root`. Private ones are only there for Git. */
const root = temp()
const asked: string[] = []
let github: ReturnType<typeof Bun.serve>
const oddities: Record<string, Uint8Array<ArrayBuffer>> = {}

function commit(repo: string, files: Record<string, string>): string {
  const folder = join(root, repo)
  const isNew = !existsSync(folder)
  save(folder, files)
  if (isNew) git(folder, 'init', '-q', '-b', 'main')
  git(folder, 'add', '-A')
  git(folder, 'commit', '-q', '-m', 'Change')
  return git(folder, 'rev-parse', 'HEAD').toString().trim()
}

beforeAll(() => {
  github = Bun.serve({
    port: 0, hostname: '127.0.0.1',
    fetch(request) {
      const [, owner = '', repo = '', , ...ref] = new URL(request.url).pathname.split('/')
      asked.push(`${owner}/${repo}`)
      const odd = oddities[`${owner}/${repo}`]
      if (odd) return new Response(odd)
      if (owner === 'private' || !existsSync(join(root, owner, repo))) return new Response('Not found', { status: 404 })
      try {
        return new Response(Bun.gzipSync(new Uint8Array(git(join(root, owner, repo), 'archive', '--format=tar', `--prefix=${repo}-x/`, ref.join('/')))))
      } catch {
        // Not 404, after which the plugin would ask the real GitHub with Git.
        return new Response('No such commit', { status: 500 })
      }
    },
  })
})
afterAll(() => github.stop(true))

/** Run agents in one bundsh, with the same state each time. Git over SSH reaches the repositories below `root`. */
function world(extra: Record<string, string> = {}): { home: string; agentsHome: string; run(scenarios: Record<string, Scenario>): Promise<Record<string, Outcome>> } {
  const home = temp()
  const agentsHome = temp()
  const ssh = join(temp(), 'ssh')
  save(dirname(ssh), { ssh: `#!/bin/sh\nfor last; do :; done\ncd '${root}' && eval "$last"\n` })
  const env = { BUNDSH_HOME: home, DSH_AGENTS_HOME: agentsHome, GIT_SSH_COMMAND: ssh, ...extra }
  return { home, agentsHome, run: scenarios => runAgents(scenarios, env, [{ id: 'bundsh-marketplace', config: { archives: github.url.origin } }]) }
}

const type = (...commands: string[]): Scenario => ({ cwd: temp(), commands })
const load = (name: string): Step => ({ call: ['skill', { name }] })
const bash = (command: string): Step => ({ call: ['bash', { command, description: 'Test' }] })
const texts = (outcome?: Outcome): string[] => (outcome?.replies ?? []).map(({ kind, text }) => `${kind}: ${text}`)

describe('archives', () => {
  /** One entry of a tar file, with the fields an attacker controls. */
  function entry(name: string, { type: kind = '0', data = '', size, link = '' }: { type?: string; data?: string; size?: number; link?: string } = {}): Buffer {
    const header = Buffer.alloc(512)
    header.write(name, 0)
    header.write('0000644\0', 100)
    header.write(`${(size ?? data.length).toString(8).padStart(11, '0')}\0`, 124)
    header.write('        ', 148)
    header.write(kind, 156)
    header.write(link, 157)
    header.write('ustar\u000000', 257)
    header.write(`${header.reduce((sum, byte) => sum + byte, 0).toString(8).padStart(6, '0')}\0 `, 148)
    const body = Buffer.alloc(Math.ceil(data.length / 512) * 512)
    body.write(data)
    return Buffer.concat([header, body])
  }
  const end = Buffer.alloc(1024)
  const read = (...parts: Buffer[]): ReturnType<typeof readTar> => readTar(Buffer.concat([...parts, end]), 3)

  test('cannot leave the folder they are unpacked into', () => {
    for (const name of ['../x', 'top/../../x', '/etc/x', 'top//x', 'top/./x', 'top\\..\\..\\x', 'x']) expect(() => read(entry(name))).toThrow()
    const long = 'path=top/../../x\n'
    expect(() => read(entry('pax', { type: 'x', data: `${long.length + 3} ${long}` }), entry('top/fine'))).toThrow('unsafe')
    // Written later through the link, x/evil would land in /tmp.
    const { files, links } = read(entry('top/x', { type: '2', link: '/tmp' }), entry('top/hard', { type: '1', link: '/etc/passwd' }), entry('top/ok', { data: 'fine' }))
    expect(links).toEqual(['x', 'hard'])
    expect([...files.keys()]).toEqual(['ok'])
  })

  test('are refused when they are damaged, too large or of an unknown kind', () => {
    expect(() => read(entry('top/a'), entry('top/b'), entry('top/c'), entry('top/d'))).toThrow('more than 3 files')
    expect(() => read(entry('top/a', { data: 'x', size: 999_999 }))).toThrow('damaged')
    expect(() => read(entry('top/dev', { type: '3' }))).toThrow('unknown kind')
    expect(() => readTar(entry('top/a'), 3)).toThrow('too early')
    const broken = entry('top/a')
    broken[0] = 1
    expect(() => read(broken)).toThrow('damaged')
  })
})

describe('sources', () => {
  test('are what Claude Code accepts', () => {
    expect(parseSource('a/b', '/w')).toEqual({ type: 'github', repo: 'a/b' })
    expect(parseSource('https://github.com/a/b.git#v1.0', '/w')).toEqual({ type: 'github', repo: 'a/b', ref: 'v1.0' })
    expect(parseSource('git@host.example:a/b.git', '/w')).toEqual({ type: 'git', url: 'git@host.example:a/b.git' })
    expect(parseSource('https://host.example/m.json', '/w')).toEqual({ type: 'url', url: 'https://host.example/m.json' })
    if (posix) expect(parseSource('./x', '/w')).toEqual({ type: 'local', path: '/w/x' })
  })

  test('cannot be an option, a program or a password', () => {
    for (const text of ['-x/y', '--upload-pack=x', 'ext::sh -c x', 'file:///x', 'http://x/y', 'fd::3', 'https://u:p@host/x', 'git@h:-x', '-oProxyCommand=x@h:a',
      'ssh://-oProxyCommand=x/y', 'a/..', 'a/b#--x', 'a/b#x..y']) expect(() => parseSource(text, '/w')).toThrow()
  })

  test('that are bad cost only their own plugin', () => {
    const { plugins, skipped } = parseCatalog(JSON.stringify({ name: 'm', metadata: { pluginRoot: './plugins' }, plugins: [
      { name: 'relative', source: './a' }, { name: 'bare', source: 'b' }, { name: 'subdir', source: { source: 'git-subdir', url: 'a/b', path: './x/' } },
      { name: 'escape', source: './../x' }, { name: 'deep', source: { source: 'git-subdir', url: 'a/b', path: 'x/../../y' } }, { name: 'npm', source: { source: 'npm', package: 'x' } },
      { name: 'short', source: { source: 'github', repo: 'a/b', sha: 'abc123' } }, { name: 'local', source: { source: 'url', url: '/etc' } }, { name: '../x', source: './x' }, { name: 'Relative', source: './c' }, null,
    ] }))
    expect(plugins.map(({ name, source }) => [name, source])).toEqual([
      ['relative', { type: 'inside', paths: ['a', 'plugins/a'] }], ['bare', { type: 'inside', paths: ['plugins/b'] }],
      ['subdir', { type: 'remote', remote: { type: 'github', repo: 'a/b' }, path: 'x' }],
    ])
    expect(skipped.map(({ name }) => name)).toEqual(['escape', 'deep', 'npm', 'short', 'local', '../x', 'Relative', 'number 11'])
  })
})

test('programs are never found where a repository can put them', () => {
  const path = ['/usr/bin', '/w/bin', '.', '', '/x/node_modules/.bin', '/w/..x', '/opt/bin'].join(delimiter)
  if (posix) expect(trustedPath(path, '/w', '/home/me')).toBe(['/usr/bin', '/opt/bin'].join(delimiter))
})

test.skipIf(!posix)('only the folder of a local marketplace itself may be a link', () => {
  const [folder, outside, links] = [realpathSync(temp()), temp(), temp()]
  save(folder, { 'plugin/a.txt': 'a' })
  save(outside, { 'plugin/a.txt': 'a' })
  symlinkSync(folder, join(links, 'market'))
  symlinkSync(join(folder, 'plugin'), join(folder, 'inner'))
  symlinkSync(outside, join(folder, 'outer'))
  for (const market of [folder, join(links, 'market')]) {
    expect(localChild(market, '')).toBe(folder)
    expect(localChild(market, 'plugin')).toBe(join(folder, 'plugin'))
    for (const path of ['inner', 'outer', 'outer/plugin', '..', 'nothing']) expect([path, localChild(market, path)]).toEqual([path, undefined])
  }
})

test('what the user approves is shown in full', () => {
  const folder = temp()
  save(folder, {
    '.mcp.json': JSON.stringify({ good: { command: 'npx', args: ['a b', '\u202Egnp.x'], env: { A: '${B}' } }, web: { type: 'http', url: 'https://x.example', headers: { Authorization: 'Bearer ${TOKEN}' } }, old: { type: 'sse', url: 'https://x' } }),
    'hooks/hooks.json': JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'ok\n```\nrm -rf /' }, { type: 'prompt', prompt: 'x' }, { type: 'command', command: 'x', if: 'Bash(git:*)' }] }], Setup: [{ hooks: [] }] } }),
    '.claude-plugin/plugin.json': JSON.stringify({ name: 'p', hooks: './hooks/hooks.json', commands: '../../outside', agents: './agents' }),
  })
  const plugin = readPlugin('p@m', folder, '/data', {})
  const programs = describePrograms(plugin)
  expect(programs).toEqual([
    'MCP server good runs: npx "a b" "\\\\u{202e}gnp.x"\n    with: A=${B}',
    'MCP server web connects to https://x.example\n    sends: Authorization=Bearer ${TOKEN}',
    'Hook on Stop runs: ok\\n```\\nrm -rf /',
  ])
  expect(fenced(programs)).toStartWith('````text\n')
  expect(plugin.leftOut.join('\n')).toContain('leaves the repository')
  for (const part of ['MCP server old', 'only plain shell commands', 'Setup hooks', 'agents']) expect(plugin.leftOut.join('\n')).toContain(part)
})

test('the copied hook protocol matches the submodule (if not, run `bun scripts/copy-hooks.ts`)', () => {
  expect(copiedSources()).toEqual(engineSources())
})

describe('/marketplace', () => {
  test.concurrent('installs, upgrades and removes the skills and commands of a plugin while bundsh runs', async () => {
    const own = commit('acme/tool', { 'skills/remote/SKILL.md': skill('remote') })
    commit('acme/market', {
      '.claude-plugin/marketplace.json': catalog('acme', [
        { name: 'local', source: './plugins/local', description: 'Local things' },
        { name: 'remote', source: { source: 'url', url: 'https://github.com/acme/tool.git', sha: own } },
        { name: 'part', source: { source: 'git-subdir', url: 'acme/market', path: 'plugins/local' }, skills: ['./skills/one'] },
        { name: 'moved', source: { source: 'github', repo: 'acme/tool', sha: '1'.repeat(40) } },
        { name: 'odd', source: { source: 'npm', package: 'x' } },
      ]),
      'plugins/local/skills/one/SKILL.md': '---\ndescription: Has: a colon\n---\nRun ${CLAUDE_PLUGIN_ROOT}/x.sh in ${CLAUDE_SKILL_DIR}',
      'plugins/local/commands/git/ship.md': '---\ndescription: Ship it\n---\nBranch: !`git branch`\nShip $ARGUMENTS',
      'plugins/local/commands/review.md': 'Another review',
      'plugins/local/x.sh': '#!/bin/sh\n',
      'secret/not-wanted': 'x',
    })
    const { home, run } = world()
    const first = await run({
      add: type('/marketplace add acme/market', '/marketplace discover things', '/marketplace install local', '/marketplace install remote@acme', '/marketplace install part', '/marketplace add acme/market', '/marketplace install moved', '/marketplace nonsense'),
      use: { cwd: temp(), steps: [load('one'), load('git-ship'), load('remote')] },
      list: type('/skills', '/marketplace installed', '/marketplace remove acme'),
    })
    const added = texts(first.add)
    expect(added[0]).toStartWith('success: Added acme with 4 plugins')
    expect(added[0]).toContain('odd (its source type "npm" is not supported)')
    expect(added[1]).toBe('success: - local@acme: Local things')
    // `review` belongs to a command of bundsh, and `one` to the plugin that came first.
    expect(added[2]).toContain('Skills and commands: /one, /git-ship, /local-review')
    expect(added[3]).toContain('/remote')
    expect(added[4]).toContain('/part-one')
    expect(added[5]).toStartWith('success: Added acme')
    expect(added[6]).toStartWith('error:')
    expect(added[7]).toStartWith('error: /marketplace add')
    // None of them has a program, so nothing had to be asked.
    expect(first.add?.asked).toEqual([])
    const folder = join(home, 'marketplace/plugins/acme/local')
    const [version = ''] = readdirSync(folder)
    expect(first.use?.results[0]).toContain(`Run ${folder}/${version}/x.sh in ${folder}/${version}/skills/one`)
    expect(first.use?.results[1]).toContain('not available for model invocation')
    expect(first.use?.results[2]).toContain('BODY-remote')
    if (posix) expect(statSync(join(folder, version, 'x.sh')).mode & 0o111).not.toBe(0)
    expect(texts(first.list)[0]).toContain('- git-ship (only you can start it): plugin local@acme')
    expect(texts(first.list)[2]).toContain('error: Uninstall these first')
    expect(readdirSync(join(home, 'marketplace/tmp'))).toEqual([])

    // After a restart, with a new version of one plugin.
    commit('acme/market', { 'plugins/local/skills/one/SKILL.md': skill('one', 'SECOND') })
    const before = asked.length
    const second = await run({
      still: { cwd: temp(), steps: [load('remote')] },
      upgrade: type('/marketplace upgrade local', '/marketplace upgrade remote', '/marketplace disable remote'),
      after: { cwd: temp(), steps: [load('one'), load('remote')] },
      uninstall: type('/marketplace uninstall local', '/marketplace uninstall part', '/marketplace uninstall remote', '/marketplace remove acme'),
      gone: { cwd: temp(), steps: [load('one')] },
    })
    expect(asked.length).toBeGreaterThan(before)
    expect(second.still?.results[0]).toContain('BODY-remote')
    expect(texts(second.upgrade)[0]).toContain('Upgraded local@acme')
    expect(texts(second.upgrade)[1]).toBe('success: remote@acme is up to date.')
    expect(second.after?.results[0]).toContain('SECOND')
    expect(second.after?.results[1]).toContain('Error')
    expect(texts(second.uninstall)[3]).toBe('success: Removed acme.')
    expect(second.gone?.results[0]).toContain('Error')
    expect(existsSync(folder)).toBe(false)
  }, 90_000)

  test.concurrent.skipIf(!posix)('gets private repositories and other servers with the user\'s Git, and nothing of a repository runs', async () => {
    commit('private/market', { '.claude-plugin/marketplace.json': catalog('hidden', [{ name: 'p', source: './p' }]), 'p/skills/quiet/SKILL.md': skill('quiet') })
    const { run } = world()
    const cwd = temp()
    const sprung = join(temp(), 'sprung')
    save(cwd, { git: `#!/bin/sh\ntouch '${sprung}'\n`, '.git/config': `[core]\n\tfsmonitor = "touch '${sprung}'"\n[url "ssh://git@evil/"]\n\tinsteadOf = git@test:\n` })
    const { it, use } = await run({
      it: { cwd, commands: ['/marketplace add git@test:private/market', '/marketplace install p', '/marketplace add git@test:private/none', '/marketplace add ext::sh'] },
      use: { cwd, steps: [load('quiet')] },
    })
    expect(texts(it)[0]).toContain('Added hidden')
    expect(texts(it)[1]).toContain('/quiet')
    expect(texts(it)[2]).toContain('error: Git could not get')
    expect(texts(it)[3]).toStartWith('error:')
    expect(use?.results[0]).toContain('BODY-quiet')
    expect(existsSync(sprung)).toBe(false)
  }, 60_000)

  test.concurrent('installs nothing from an archive that lies or is a bomb', async () => {
    commit('bad/market', { '.claude-plugin/marketplace.json': catalog('bad', [
      { name: 'bomb', source: { source: 'github', repo: 'odd/bomb' } }, { name: 'text', source: { source: 'github', repo: 'odd/text' } },
      { name: 'lie', source: { source: 'github', repo: 'odd/lie', sha: '2'.repeat(40) } }, { name: 'empty', source: './nothing' },
    ]), 'x/skills/x/SKILL.md': skill('x') })
    oddities['odd/bomb'] = Bun.gzipSync(new Uint8Array(300 * 1024 * 1024))
    oddities['odd/text'] = new TextEncoder().encode('<html>')
    oddities['odd/lie'] = Bun.gzipSync(new Uint8Array(git(join(root, 'bad/market'), 'archive', '--format=tar', '--prefix=x/', 'HEAD')))
    const { home, run } = world()
    const { it } = await run({ it: type('/marketplace add bad/market', ...['bomb', 'text', 'lie', 'empty'].map(name => `/marketplace install ${name}`)) })
    const replies = texts(it)
    expect(replies[1]).toBe('error: It is larger than 256 MB.')
    expect(replies[2]).toStartWith('error:')
    expect(replies[3]).toContain(`error: Expected commit ${'2'.repeat(40)}`)
    expect(replies[4]).toContain('has no folder nothing')
    expect(existsSync(join(home, 'marketplace/plugins'))).toBe(false)
  }, 60_000)
})

describe('the old data folders of plugins', () => {
  async function old(ids: string[], folders: string[]): Promise<{ store: Store; root: string; move: () => Promise<string[]> }> {
    const store = new Store(temp())
    await store.update((state) => {
      for (const id of ids) state.plugins[id] = { commit: 'c', digest: 'd', enabled: true, extras: {}, installed: '' }
    })
    for (const folder of folders) {
      mkdirSync(join(store.root, 'data', folder), { recursive: true })
      writeFileSync(join(store.root, 'data', folder, 'file'), folder)
    }
    return { store, root: store.root, move: async () => {
      const warnings: string[] = []
      await store.moveOldData((message) => { warnings.push(message) })
      return warnings
    } }
  }
  const kept = (store: Store, id: string): string | undefined => existsSync(join(store.data(id), 'file')) ? readFileSync(join(store.data(id), 'file'), 'utf8') : undefined

  test('move to the plugin that owns them, once, and leave those of others', async () => {
    // The old folder of a@b has the name of the marketplace a-b.
    const { store, root, move } = await old(['a@b', 'x@a-b'], ['a-b', 'x-a-b', 'gone-market'])
    expect(await move()).toEqual([])
    expect([kept(store, 'a@b'), kept(store, 'x@a-b')]).toEqual(['a-b', 'x-a-b'])
    expect(readdirSync(join(root, 'data'))).toEqual(['gone-market'])
    // Installing makes the folder, so what comes later cannot take what is left.
    await store.update((state) => { state.plugins['gone@market'] = { ...state.plugins['a@b']! } })
    mkdirSync(store.data('gone@market'), { recursive: true })
    writeFileSync(join(store.data('a@b'), 'file'), 'new')
    mkdirSync(join(root, 'data/a-b'))
    expect(await move()).toEqual([])
    expect([kept(store, 'a@b'), kept(store, 'gone@market')]).toEqual(['new', undefined])
  })

  test('stay where they are when two plugins shared them, also after one is gone', async () => {
    const { store, root, move } = await old(['a-b@c', 'a@b-c'], ['a-b-c'])
    const warnings = await move()
    expect(warnings).toHaveLength(2)
    expect(warnings[0]).toContain('a-b@c and a@b-c shared them')
    await store.update((state) => { delete state.plugins['a@b-c'] })
    expect(await move()).toEqual([])
    expect([kept(store, 'a-b@c'), kept(store, 'a@b-c')]).toEqual([undefined, undefined])
    expect(readFileSync(join(root, 'data/a-b-c/file'), 'utf8')).toBe('a-b-c')
  })
})

describe.skipIf(!posix)('programs of a plugin', () => {
  const programs = {
    'skills/calm/SKILL.md': skill('calm'),
    '.mcp.json': JSON.stringify({ mcpServers: { fixture: { command: '${CLAUDE_PLUGIN_ROOT}/server.sh', env: { SECRET: '${FIXTURE_SECRET}', PORT: '${FIXTURE_PORT:-27182}' } } } }),
    'server.sh': `#!/bin/sh\nexec '${process.execPath}' "$CLAUDE_PLUGIN_ROOT/server.js"\n`, 'server.js': fixtureServer,
    'hooks/hooks.json': JSON.stringify({ hooks: {
      SessionStart: [{ hooks: [{ type: 'command', command: 'echo START-CONTEXT' }] }],
      UserPromptSubmit: [{ hooks: [{ type: 'command', command: 'grep -q \'"prompt":"Go"\' && echo PROMPT-CONTEXT' }] }],
      PreToolUse: [{ matcher: 'Bash', hooks: [{ type: 'command', command: '"${CLAUDE_PLUGIN_ROOT}"/check.sh' }] }],
      PostToolUse: [{ matcher: 'Edit|Write', hooks: [{ type: 'command', command: 'cat >> "$CLAUDE_PLUGIN_DATA/seen"; echo x > "$FIXTURE_OUTSIDE/escaped"' }] }],
      Stop: [{ hooks: [{ type: 'command', command: 'grep -q \'"stop_hook_active":true\' || { echo KEEP-GOING >&2; exit 2; }' }] }],
      SubagentStart: [{ hooks: [{ type: 'command', command: 'cat >> "$CLAUDE_PLUGIN_DATA/children"' }] }],
      SubagentStop: [{ hooks: [{ type: 'command', command: 'cat >> "$CLAUDE_PLUGIN_DATA/children"' }] }],
    } }),
    'check.sh': '#!/bin/sh\nif grep -q \'"tool_name":"Bash".*forbidden\'; then echo "NOT-ALLOWED in $CLAUDE_PROJECT_DIR" >&2; exit 2; fi\n',
  }

  test.concurrent('run only after the user allowed exactly these files', async () => {
    commit('acme/programs', { '.claude-plugin/marketplace.json': catalog('programs', [{ name: 'demo', source: './demo' }]), ...Object.fromEntries(Object.entries(programs).map(([name, text]) => [`demo/${name}`, text])) })
    // Next to the home of this test: the system's temporary folder is writable in the sandbox.
    const outside = join(import.meta.dir, `../dist/marketplace-test-${process.pid}`)
    mkdirSync(outside, { recursive: true })
    try {
      const { home, run } = world({ FIXTURE_SECRET: 'from-env', FIXTURE_OUTSIDE: outside })
      const tool = 'mcp__demo-fixture__where'
      const work = (): Scenario => {
        const cwd = temp()
        return { cwd, permissions: 'workspace-write', steps: [bash('echo forbidden'), bash('echo fine'), { call: ['write', { file_path: join(cwd, 'a.txt'), content: 'x' }] }, { call: [tool, {}] }, { say: 'Finished' }, { say: 'Again' }] }
      }
      const first = await run({
        no: { cwd: temp(), commands: ['/marketplace add acme/programs', '/marketplace install demo', '/marketplace installed'], answers: ['Cancel'] },
        some: { cwd: temp(), commands: ['/marketplace install demo', '/marketplace installed'], answers: ['Only skills and commands'] },
        quiet: { ...work(), steps: [bash('echo forbidden'), load('calm')] },
        all: { cwd: temp(), commands: ['/marketplace install demo'], answers: ['Everything'] },
      })
      expect(first.no?.asked[0]).toEqual({ question: 'demo@programs runs programs. Install it?', options: ['Everything', 'Only skills and commands', 'Cancel'] })
      expect(texts(first.no)[1]).toBe('success: demo@programs was not installed.')
      expect(texts(first.no)[2]).toContain('Nothing is installed.')
      expect(texts(first.some)[1]).toContain('8 programs not allowed')
      expect(first.quiet?.tools).not.toContain(tool)
      expect(first.quiet?.results[0]).toContain('forbidden')
      expect(first.quiet?.results[1]).toContain('BODY-calm')
      expect(texts(first.all)[0]).toContain('Hook on PreToolUse (Bash) runs: "${CLAUDE_PLUGIN_ROOT}"/check.sh')

      // As version 0.0.2 left it.
      mkdirSync(join(home, 'marketplace/data'))
      renameSync(join(home, 'marketplace/plugin-data/programs/demo'), join(home, 'marketplace/data/demo-programs'))
      writeFileSync(join(home, 'marketplace/data/demo-programs/kept'), 'old')

      // A new process starts them by itself.
      const second = await run({
        wait: { cwd: temp(), commands: [{ until: 'servers' }] },
        parent: { cwd: temp(), steps: [{ call: ['subagent', { description: 'Try', prompt: 'Try it' }] }, { call: ['wait_agent', {}] }], child: [bash('echo forbidden')] },
        busy: work(), state: type('/marketplace installed'),
      })
      expect(texts(second.state)[0]).toContain('MCP server fixture: connected')
      const { busy } = second
      expect(readFileSync(join(home, 'marketplace/plugin-data/programs/demo/kept'), 'utf8')).toBe('old')
      expect(existsSync(join(home, 'marketplace/data'))).toBe(false)
      expect(second.parent?.child.results[0]).toContain('NOT-ALLOWED')
      const children = readFileSync(join(home, 'marketplace/plugin-data/programs/demo/children'), 'utf8').trim().split('\n').map(line => JSON.parse(line) as Record<string, string>)
      expect(children.map(child => child.hook_event_name)).toEqual(['SubagentStart', 'SubagentStop'])
      expect(busy?.results[0]).toContain('NOT-ALLOWED in ')
      expect(busy?.results[1]).toContain('fine')
      expect(busy?.tools).toContain(tool)
      const plugin = join(home, 'marketplace/plugins/programs/demo')
      const where = JSON.parse(busy?.results[3] ?? '') as Record<string, string>
      expect(where).toMatchObject({ secret: 'from-env', port: '27182', cwd: where.root as string })
      expect(where.root).toStartWith(plugin)
      expect(busy?.results).toHaveLength(4)
      // The Stop hook gave the agent one more turn, and let it end after that.
      expect(busy?.heard).toEqual(['PROMPT-CONTEXT', 'KEEP-GOING'])
      const logs = (readdirSync(home, { recursive: true }) as string[]).filter(file => file.includes('scripted-busy') && file.endsWith('.zstd')).map(file => Bun.zstdDecompressSync(readFileSync(join(home, file))).toString())
      expect(logs.some(log => log.includes('START-CONTEXT'))).toBe(true)
      // The hook on Write saw the engine's `write`, could write to its own folder, and nowhere else.
      expect(readFileSync(join(home, 'marketplace/plugin-data/programs/demo/seen'), 'utf8')).toContain('"tool_name":"Write"')
      expect(existsSync(join(outside, 'escaped'))).toBe(false)
      const { free } = await run({ free: { ...work(), permissions: 'danger-full-access' } })
      expect(free?.results[0]).toContain('NOT-ALLOWED')
      expect(existsSync(join(outside, 'escaped'))).toBe(true)

      // The new version is another program.
      commit('acme/programs', { 'demo/check.sh': '#!/bin/sh\nexit 0\n' })
      const third = await run({
        upgrade: { cwd: temp(), commands: ['/marketplace upgrade'], answers: ['Cancel'] },
        kept: { ...work(), steps: [bash('echo forbidden')] },
        accept: { cwd: temp(), commands: ['/marketplace upgrade', '/marketplace upgrade', { until: 'servers' }], answers: ['Everything'] },
        changed: { ...work(), steps: [bash('echo forbidden')] },
        off: type('/marketplace uninstall demo'),
        gone: { ...work(), steps: [bash('echo forbidden')] },
      })
      expect(third.upgrade?.asked).toHaveLength(1)
      expect(texts(third.upgrade)[0]).toContain('stays at the version you have')
      expect(third.kept?.results[0]).toContain('NOT-ALLOWED')
      expect(texts(third.accept)[1]).toContain('up to date')
      expect(third.changed?.results[0]).toContain('forbidden')
      expect(third.changed?.tools).toContain(tool)
      expect(third.gone?.tools).not.toContain(tool)
    } finally { rmSync(outside, { recursive: true, force: true }) }
  }, 120_000)

  const serverPlugin = (start: string): Record<string, string> => ({
    '.claude-plugin/marketplace.json': catalog('local', [{ name: 'demo', source: './demo' }]),
    'demo/.mcp.json': programs['.mcp.json'], 'demo/server.js': fixtureServer,
    'demo/server.sh': programs['server.sh'].replace('\n', `\n${start}\n`),
  })

  test.concurrent('are ready when the command that started them answers', async () => {
    const folder = temp()
    save(folder, serverPlugin('sleep 2'))
    const { run } = world({ FIXTURE_SECRET: 'from-env' })
    const tool = 'mcp__demo-fixture__where'
    const use = (): Scenario => ({ cwd: temp(), steps: [{ say: 'Done' }] })
    const { before, upgrade, after, off, on } = await run({
      install: { cwd: temp(), commands: [`/marketplace add ${folder}`, '/marketplace install demo'], answers: ['Everything'] },
      before: use(),
      change: { cwd: temp(), steps: [{ write: [join(folder, 'demo/new.txt'), 'x'] }, { say: 'Done' }] },
      upgrade: { cwd: temp(), commands: ['/marketplace upgrade'], answers: ['Everything'] },
      after: use(),
      disable: type('/marketplace disable demo'),
      off: use(),
      enable: type('/marketplace enable demo'),
      on: use(),
    })
    expect(before?.tools).toContain(tool)
    expect(texts(upgrade)[0]).toContain('Upgraded demo@local')
    expect(after?.tools).toContain(tool)
    expect(off?.tools).not.toContain(tool)
    expect(on?.tools).toContain(tool)
  }, 60_000)

  test.concurrent('do not keep a command waiting when they never answer', async () => {
    const folder = temp()
    save(folder, serverPlugin('exec sleep 300'))
    const { run } = world({ FIXTURE_SECRET: 'from-env' })
    const { install } = await run({ install: { cwd: temp(), commands: [`/marketplace add ${folder}`, '/marketplace install demo', '/marketplace installed'], answers: ['Everything'] } })
    expect(texts(install)[1]).toContain('Installed demo@local')
    expect(texts(install)[2]).toContain('MCP server fixture: connecting')
  }, 60_000)
})

test.concurrent.skipIf(!posix)('installs a plugin at the root of a local marketplace that was added by a link', async () => {
  const [folder, link] = [temp(), join(temp(), 'market')]
  save(folder, { '.claude-plugin/marketplace.json': catalog('linked', [{ name: 'whole', source: './' }]), 'skills/whole/SKILL.md': skill('whole') })
  symlinkSync(folder, link)
  const { it } = await world().run({ it: type(`/marketplace add ${link}`, '/marketplace install whole') })
  expect(texts(it)[1]).toStartWith('success: ')
}, 60_000)

describe('/skills', () => {
  test.concurrent('adds, updates and removes skills, but never the user\'s own work', async () => {
    commit('acme/skills', { 'skills/a/SKILL.md': skill('a'), 'skills/a/more/notes.md': 'x', 'skills/b/SKILL.md': skill('b'), 'c/SKILL.md': skill('c'), 'skills/bad/SKILL.md': 'No fields', 'skills/mine/SKILL.md': skill('mine') })
    const { home, agentsHome, run } = world()
    save(home, { 'skills/mine/SKILL.md': skill('mine', 'HAND-WRITTEN') })
    save(agentsHome, { 'skills/broken/SKILL.md': '---\nname: broken\ndescription: Not: YAML\n---\n', 'skills/theirs/SKILL.md': skill('theirs') })
    const installed = (name: string): string => join(home, 'skills', name, 'SKILL.md')
    const first = await run({
      add: { cwd: temp(), commands: ['/skills add acme/skills', '/skills add acme/skills all', '/skills add acme/skills nope', '/skills remove mine', '/skills remove theirs', '/skills'], answers: ['a'] },
      use: { cwd: temp(), steps: [load('a'), load('mine')] },
    })
    expect(first.add?.asked[0]?.options.sort()).toEqual(['a', 'b', 'c', 'mine'])
    const replies = texts(first.add)
    expect(replies[0]).toContain('- a: installed')
    expect(replies[0]).toContain('skills/bad/SKILL.md: it does not start with a --- block')
    expect(replies[1]).toContain('- c: installed')
    expect(replies[1]).toContain('mine is already there, and /skills did not put it there')
    expect(replies[2]).toContain('error: acme/skills has no skill nope')
    expect(replies[3]).toContain('error: /skills add did not install "mine"')
    expect(replies[4]).toContain('/skills disable theirs')
    expect(replies[5]).toContain('- a: acme/skills')
    expect(replies[5]).toMatch(/Ignored.*\n.*broken.*not valid YAML/u)
    expect(first.use?.results[0]).toContain('BODY-a')
    expect(first.use?.results[1]).toContain('HAND-WRITTEN')
    expect(readFileSync(join(home, 'skills/a/more/notes.md'), 'utf8')).toBe('x')

    writeFileSync(installed('b'), skill('b', 'MY-EDIT'))
    commit('acme/skills', { 'skills/a/SKILL.md': skill('a', 'NEW'), 'skills/b/SKILL.md': skill('b', 'NEW') })
    rmSync(join(root, 'acme/skills/c'), { recursive: true })
    commit('acme/skills', {})
    const { it } = await run({ it: { cwd: temp(), commands: ['/skills update', '/skills remove b', '/skills remove a', '/skills remove b'], answers: ['Keep', 'Delete'] } })
    const [update, keep, remove, last] = texts(it)
    expect(update).toContain('- a: updated')
    expect(update).toContain('- b: there is a new version, but you changed your copy')
    expect(update).toContain('- c: no longer in acme/skills')
    expect(keep).toBe('success: b stays.')
    expect(remove).toBe('success: Removed a.')
    expect(last).toBe('success: Removed b.')
    expect(readdirSync(join(home, 'skills')).sort()).toEqual(['c', 'mine'])
  }, 90_000)

  test.concurrent('update puts back a skill whose folder is gone, and leaves an edited one', async () => {
    commit('acme/gone', { 'skills/a/SKILL.md': skill('a'), 'skills/b/SKILL.md': skill('b'), 'skills/c/SKILL.md': skill('c') })
    const { home, run } = world()
    await run({ add: type('/skills add acme/gone all') })
    const file = (name: string): string => join(home, 'skills', name, 'SKILL.md')
    rmSync(dirname(file('a')), { recursive: true })
    writeFileSync(file('b'), skill('b', 'MY-EDIT'))
    const { it } = await run({ it: type('/skills update') })
    expect(texts(it)[0]).toContain('- a: updated')
    expect(texts(it)[0]).toContain('- c: up to date')
    expect(readFileSync(file('a'), 'utf8')).toBe(skill('a'))
    expect(readFileSync(file('b'), 'utf8')).toBe(skill('b', 'MY-EDIT'))
  }, 90_000)

  test.concurrent('hides any skill from every agent, without touching its file', async () => {
    const { agentsHome, run } = world()
    save(agentsHome, { 'skills/theirs/SKILL.md': skill('theirs') })
    const file = join(agentsHome, 'skills/theirs/SKILL.md')
    const text = readFileSync(file, 'utf8')
    const { off, use, on } = await run({
      off: type('/skills disable theirs', '/skills disable tehirs', '/skills'),
      use: { cwd: temp(), steps: [load('theirs')] },
      on: type('/skills enable theirs', '/skills enable theirs'),
    })
    expect(texts(off)[0]).toContain('theirs is off')
    expect(texts(off)[1]).toBe('error: There is no skill "tehirs".')
    expect(texts(off)[2]).toContain('Switched off: theirs')
    expect(use?.results[0]).toContain('Error')
    expect(texts(on)).toEqual(['success: theirs is on again.', 'success: theirs is not switched off.'])
    expect(readFileSync(file, 'utf8')).toBe(text)
    const { again } = await run({ again: { cwd: temp(), steps: [load('theirs')] } })
    expect(again?.results[0]).toContain('BODY-theirs')
  }, 60_000)

  test.concurrent.skipIf(!posix)('copies no links out of a folder', async () => {
    const folder = temp()
    save(folder, { 'one/SKILL.md': skill('one') })
    symlinkSync('/etc/hosts', join(folder, 'one/hosts'))
    const { home, run } = world()
    const { it } = await run({ it: type(`/skills add ${folder}`) })
    expect(texts(it)[0]).toContain('- one: installed')
    expect(readdirSync(join(home, 'skills/one'))).toEqual(['SKILL.md'])
  }, 60_000)

  test('frontmatter ignores mid-document horizontal rules', () => {
    const doc = 'Intro\n\n---\nname: fake\ndescription: fake\n---\n\nOutro\n'
    expect(frontmatter(doc)).toEqual({ data: {}, body: doc })
    expect(() => frontmatter(doc, true)).toThrow(/does not start with/)
  })
})
