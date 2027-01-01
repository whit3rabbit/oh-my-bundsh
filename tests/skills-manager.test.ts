import { afterEach, beforeEach, describe, expect, spyOn, test } from 'bun:test'
import * as fs from 'node:fs'
import { chmodSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { devNull, homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import {
  buildStateView,
  createSkill,
  globalRoots,
  importSkillUpload,
  parseFrontmatter,
  projectRoots,
  readScannedSkill,
  readSkillDetail,
  restoreTrashSkill,
  scanExternalSkillsForCwd,
  trashSkill,
} from '../packages/skills-manager/src/discovery.ts'
import { checkSource, trustedPath } from '../packages/skills-manager/src/npx-skills.ts'
import { SkillsManagerProvider } from '../packages/skills-manager/src/provider.ts'
import { ManagerStore, offSources, switchSource } from '../packages/skills-manager/src/store.ts'
import type { MarketplaceBridge } from '../packages/skills-manager/src/types.ts'
import { estimateTokens, truncateCatalogDescription } from '../packages/skills-manager/src/token-count.ts'
import { readZip } from '../packages/skills-manager/src/zip.ts'
import { Files } from '../packages/vm/src/files.ts'
import { DISTRO, KERNEL, TEMPLATE } from '../packages/vm/src/pins.ts'
import { buildClient } from '../scripts/build-skills-manager.ts'
import { buildRunner } from '../scripts/build-skills-runner.ts'
import { bundsh, freshEnv, launch, open, packages, runAgents, scripted, temp, type App } from './helpers.ts'
import { makeZip } from './make-zip.ts'

const skillDoc = (name: string, desc = `Description for ${name}`, body = `BODY-${name}`): string =>
  `---\nname: ${name}\ndescription: ${desc}\n---\n${body}\n`

function saveFiles(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const file = join(root, rel)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content, 'utf8')
  }
}

describe('token-count', () => {
  test('estimates English, CJK, and empty text', () => {
    expect(estimateTokens('')).toBe(0)
    expect(estimateTokens('   ')).toBe(0)
    expect(estimateTokens('hello world')).toBe(2)
    expect(estimateTokens('你好世界')).toBe(4)
  })

  test('truncates long descriptions to 500 chars', () => {
    expect(truncateCatalogDescription('a\n\nb   c')).toBe('a b c')
    const long = 'x'.repeat(600)
    const truncated = truncateCatalogDescription(long)
    expect(truncated.length).toBe(500)
    expect(truncated.endsWith('...')).toBe(true)
  })
})

describe('zip reader', () => {
  test('reads stored and deflated entries safely', () => {
    const zip = makeZip([
      { name: 'my-skill/SKILL.md', data: skillDoc('my-skill'), method: 8 },
      { name: 'my-skill/notes.txt', data: 'hello', method: 0 },
    ])
    const files = readZip(zip)
    expect([...files.keys()].sort()).toEqual(['my-skill/SKILL.md', 'my-skill/notes.txt'])
    expect(new TextDecoder().decode(files.get('my-skill/notes.txt')?.data)).toBe('hello')
  })

  test('themes and pet have the same reader', () => {
    // Plugins cannot import each other, so these have a copy. Change it here first.
    const [mine, ...copies] = ['skills-manager', 'themes', 'pet'].map(name => readFileSync(join(packages, name, 'src/zip.ts'), 'utf8'))
    for (const copy of copies) expect(copy === mine).toBe(true)
  })

  test('rejects traversal paths, absolute paths, and symlinks', () => {
    expect(() => readZip(makeZip([{ name: '../evil/SKILL.md', data: 'bad' }]))).toThrow('Unsafe')
    expect(() => readZip(makeZip([{ name: '/etc/passwd', data: 'bad' }]))).toThrow('Unsafe')
    expect(() => readZip(makeZip([{ name: 'a\\b.txt', data: 'bad' }]))).toThrow('Unsafe')
    expect(() => readZip(makeZip([{ name: 'link', data: '/etc/passwd', externalAttr: (0o120777 << 16) >>> 0 }]))).toThrow('Symlinks')
  })
})

describe('discovery, create, import, and trash', () => {
  test('scans global, external, and project skills with shadowing and diagnostics', async () => {
    const dshHome = temp()
    const agentsHome = temp()
    const userHome = temp()
    const workspace = temp()
    const prev = { DSH_HOME: process.env.DSH_HOME, DSH_AGENTS_HOME: process.env.DSH_AGENTS_HOME, BUNDSH_SKILLS_USER_HOME: process.env.BUNDSH_SKILLS_USER_HOME }
    process.env.DSH_HOME = dshHome
    process.env.DSH_AGENTS_HOME = agentsHome
    process.env.BUNDSH_SKILLS_USER_HOME = userHome
    try {
      const store = new ManagerStore(dshHome)
      saveFiles(dshHome, {
        'skills/alpha/SKILL.md': skillDoc('alpha'),
        'skills/broken/SKILL.md': 'no frontmatter here',
      })
      saveFiles(userHome, {
        '.claude/skills/alpha/SKILL.md': skillDoc('alpha', 'External copy'),
        '.claude/skills/ext-only/SKILL.md': skillDoc('ext-only', 'Only in Claude'),
      })
      saveFiles(workspace, {
        '.dsh/skills/proj-skill/SKILL.md': skillDoc('proj-skill'),
      })

      const global = buildStateView(store, 'global', undefined, [{ path: workspace, label: 'ws' }], undefined)
      expect(global.skills.find(s => s.name === 'alpha' && s.rootKey === 'dsh')?.status).toBe('enabled')
      expect(global.skills.find(s => s.name === 'alpha' && s.rootKey === 'claude')?.status).toBe('shadowed')
      expect(global.skills.find(s => s.name === 'alpha' && s.rootKey === 'claude')?.shadowedBy).toBe('Bundsh skills')
      expect(global.skills.find(s => s.name === 'ext-only')?.status).toBe('enabled')
      expect(global.skills.find(s => s.rootKey === 'dsh' && s.status === 'invalid')).toBeDefined()

      const allowed = new Set([workspace])
      expect(() => createSkill({ rootKey: 'project-dsh', workspace: '/not/registered', name: 'x', description: 'd', body: 'b' }, allowed)).toThrow('not registered')

      createSkill({ rootKey: 'dsh', name: 'created-skill', description: 'Created', body: 'Hello world' }, allowed)
      const detail = readSkillDetail(store, { rootKey: 'dsh', name: 'created-skill' }, allowed, undefined)
      expect(detail.body).toBe('Hello world')

      const zip = makeZip([{ name: 'zip-skill/SKILL.md', data: skillDoc('zip-skill'), method: 8 }])
      const imported = importSkillUpload(store, { rootKey: 'dsh', kind: 'zip', zipBase64: Buffer.from(zip).toString('base64') }, allowed)
      expect(imported.name).toBe('zip-skill')
      expect(existsSync(join(dshHome, 'skills/zip-skill/SKILL.md'))).toBe(true)

      const trashed = await trashSkill(store, { rootKey: 'dsh', name: 'zip-skill' }, allowed, undefined)
      expect(existsSync(join(dshHome, 'skills/zip-skill'))).toBe(false)
      expect(store.listTrash().map(t => t.id)).toContain(trashed.id)

      const restored = restoreTrashSkill(store, trashed.id, allowed)
      expect(restored.name).toBe('zip-skill')
      expect(existsSync(join(dshHome, 'skills/zip-skill/SKILL.md'))).toBe(true)
    } finally {
      if (prev.DSH_HOME === undefined) delete process.env.DSH_HOME; else process.env.DSH_HOME = prev.DSH_HOME
      if (prev.DSH_AGENTS_HOME === undefined) delete process.env.DSH_AGENTS_HOME; else process.env.DSH_AGENTS_HOME = prev.DSH_AGENTS_HOME
      if (prev.BUNDSH_SKILLS_USER_HOME === undefined) delete process.env.BUNDSH_SKILLS_USER_HOME; else process.env.BUNDSH_SKILLS_USER_HOME = prev.BUNDSH_SKILLS_USER_HOME
    }
  })
})

describe('folders that do not look as expected', () => {
  const names = ['DSH_HOME', 'DSH_AGENTS_HOME', 'BUNDSH_SKILLS_USER_HOME'] as const
  const before = names.map(name => process.env[name])
  let home = ''
  let workspace = ''
  let store: ManagerStore
  let allowed: Set<string>
  beforeEach(() => {
    home = temp()
    workspace = temp()
    ;[process.env.DSH_HOME, process.env.DSH_AGENTS_HOME, process.env.BUNDSH_SKILLS_USER_HOME] = [home, temp(), temp()]
    store = new ManagerStore(home)
    allowed = new Set([workspace])
  })
  afterEach(() => names.forEach((name, i) => {
    if (before[i] === undefined) delete process.env[name]
    else process.env[name] = before[i]
  }))
  const project = () => buildStateView(store, 'project', workspace, [], undefined).skills

  test('the details of a skill do not follow links', () => {
    saveFiles(workspace, { '.dsh/skills/looped/SKILL.md': skillDoc('looped'), '.dsh/skills/looped/a.txt': 'a' })
    const folder = join(workspace, '.dsh/skills/looped')
    // Two links to itself: following them doubles the work with every level.
    symlinkSync('.', join(folder, 'loop1'))
    symlinkSync('.', join(folder, 'loop2'))
    symlinkSync('/', join(folder, 'root'))
    const detail = readSkillDetail(store, { rootKey: 'project-dsh', name: 'looped', workspace }, allowed, undefined)
    expect(detail.files.sort()).toEqual(['SKILL.md', 'a.txt', 'loop1', 'loop2', 'root'])
  }, 5000)

  test('the details list at most 200 files', () => {
    saveFiles(home, { 'skills/big/SKILL.md': skillDoc('big'), ...Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`skills/big/${i}/f.txt`, 'x'])) })
    expect(readSkillDetail(store, { rootKey: 'dsh', name: 'big' }, allowed, undefined).files).toHaveLength(200)
  })

  test('an archive that the Finder made can be imported', () => {
    const zip = makeZip([
      { name: 'mac-skill/SKILL.md', data: skillDoc('mac-skill') },
      { name: 'mac-skill/.DS_Store', data: 'x' },
      { name: '__MACOSX/mac-skill/._SKILL.md', data: 'x' },
    ])
    importSkillUpload(store, { rootKey: 'dsh', kind: 'zip', zipBase64: Buffer.from(zip).toString('base64') }, allowed)
    expect(readdirSync(join(home, 'skills/mac-skill'))).toEqual(['SKILL.md'])
  })

  test.skipIf(process.platform === 'win32')('an archive keeps which files are programs, and no other permission', () => {
    const file = (name: string, mode: number, madeBy?: number) => ({ name, data: 'x', externalAttr: (mode << 16) >>> 0, madeBy })
    const zip = makeZip([
      { name: 'SKILL.md', data: skillDoc('tools') },
      file('run.sh', 0o100755), file('all.sh', 0o107777), file('notes.txt', 0o100666), file('others.sh', 0o100611),
      // Made on Windows, where these bits mean nothing.
      file('dos.txt', 0o100755, 0x0014),
    ])
    const old = process.umask(0)
    try { importSkillUpload(store, { rootKey: 'dsh', kind: 'zip', zipBase64: Buffer.from(zip).toString('base64') }, allowed) } finally { process.umask(old) }
    const folder = join(home, 'skills/tools')
    expect(Object.fromEntries(readdirSync(folder).sort().map(name => [name, (lstatSync(join(folder, name)).mode & 0o7777).toString(8)]))).toEqual({
      'SKILL.md': '644', 'all.sh': '755', 'dos.txt': '644', 'notes.txt': '644', 'others.sh': '644', 'run.sh': '755',
    })
  })

  test('trash moves the folder that holds the skill, not one with the same name', async () => {
    // `one` is declared in the folder `two`, and `two` in the folder `one`.
    saveFiles(home, { 'skills/one/SKILL.md': skillDoc('two'), 'skills/two/SKILL.md': skillDoc('one') })
    const item = await trashSkill(store, { rootKey: 'dsh', name: 'one' }, allowed, undefined)
    expect(readdirSync(join(home, 'skills'))).toEqual(['one'])
    restoreTrashSkill(store, item.id, allowed)
    expect(readFileSync(join(home, 'skills/two/SKILL.md'), 'utf8')).toBe(skillDoc('one'))
  })

  test.skipIf(process.platform === 'win32')('trash on another volume keeps its copy when the original cannot be removed completely', async () => {
    saveFiles(home, { 'skills/far/SKILL.md': skillDoc('far'), 'skills/far/a.txt': 'a', 'skills/far/vendor/x': 'x' })
    const vendor = join(home, 'skills/far/vendor')
    chmodSync(vendor, 0o555)
    const rename = spyOn(fs, 'renameSync').mockImplementation(() => { throw Object.assign(new Error('cross-device link'), { code: 'EXDEV' }) })
    try {
      await expect(trashSkill(store, { rootKey: 'dsh', name: 'far' }, allowed, undefined)).rejects.toThrow('complete copy is in the trash')
    } finally {
      rename.mockRestore()
      chmodSync(vendor, 0o755)
    }
    const [item] = store.listTrash()
    const { filesDir } = store.readTrashMeta(item!.id)
    expect(readdirSync(filesDir).sort()).toEqual(['SKILL.md', 'a.txt', 'vendor'])
    chmodSync(join(filesDir, 'vendor'), 0o755)
    rmSync(join(home, 'skills/far'), { recursive: true, force: true })
    restoreTrashSkill(store, item!.id, allowed)
    expect(readFileSync(join(home, 'skills/far/vendor/x'), 'utf8')).toBe('x')
  })

  test('two folders that declare one name are told apart by id', async () => {
    saveFiles(home, { 'skills/a/SKILL.md': skillDoc('same'), 'skills/b/SKILL.md': skillDoc('same') })
    await expect(trashSkill(store, { rootKey: 'dsh', name: 'same' }, allowed, undefined)).rejects.toThrow('Several skills')
    const second = buildStateView(store, 'global', undefined, [], undefined).skills.find(s => s.folder.endsWith('b'))
    await trashSkill(store, { rootKey: 'dsh', name: 'same', id: second?.id }, allowed, undefined)
    expect(readdirSync(join(home, 'skills'))).toEqual(['a'])
  })

  test('trash refuses a skill that the marketplace installed', async () => {
    saveFiles(home, { 'skills/managed/SKILL.md': skillDoc('managed'), 'skills/copy/SKILL.md': skillDoc('managed') })
    const bridge = {
      snapshot: () => ({ catalogs: [], plugins: [], disabledSkills: [], skills: [{ name: 'managed', source: 'o/r', path: '', commit: 'c', digest: 'd', edited: false }] }),
    } as unknown as MarketplaceBridge
    const [copy, managed] = buildStateView(store, 'global', undefined, [], bridge).skills
    await expect(trashSkill(store, { rootKey: 'dsh', name: 'managed', id: managed?.id }, allowed, bridge)).rejects.toThrow('Marketplace tab')
    await trashSkill(store, { rootKey: 'dsh', name: 'managed', id: copy?.id }, allowed, bridge)
    expect(readdirSync(join(home, 'skills'))).toEqual(['managed'])
  })

  test('single-file skills are listed, as the engine loads them, but not trashed', async () => {
    saveFiles(workspace, { '.dsh/skills/flat-one.md': skillDoc('flat-one'), '.dsh/skills/README.md': '# Notes' })
    expect(project().map(s => [s.name, s.kind, s.status])).toEqual([['flat-one', 'flat', 'enabled']])
    await expect(trashSkill(store, { rootKey: 'project-dsh', name: 'flat-one', workspace }, allowed, undefined)).rejects.toThrow('single file')
  })

  test('a repository cannot redirect writes or reads out of the workspace', () => {
    const outside = temp()
    saveFiles(outside, { 'private.md': '# Private notes', 'skill/SKILL.md': skillDoc('outside') })
    symlinkSync(outside, join(workspace, '.dsh'))
    mkdirSync(join(workspace, '.claude'))
    symlinkSync(outside, join(workspace, '.claude/skills'))
    const create = () => createSkill({ rootKey: 'project-dsh', workspace, name: 'x', description: 'd', body: 'b' }, allowed)
    expect(create).toThrow('leaves the workspace')
    expect(readdirSync(outside).sort()).toEqual(['private.md', 'skill'])
    expect(scanExternalSkillsForCwd(workspace, new Set())).toEqual([])
    expect(project()).toEqual([])
    // The same with a target that does not exist yet.
    rmSync(join(workspace, '.dsh'))
    symlinkSync(join(outside, 'later'), join(workspace, '.dsh'))
    expect(create).toThrow('leaves the workspace')
    rmSync(join(workspace, '.dsh'))
    create()
    expect(project().map(s => s.name)).toEqual(['x'])
  })

  test('a skill that became a link after the scan is not read', () => {
    saveFiles(workspace, { '.claude/skills/s/SKILL.md': skillDoc('s') })
    const [found] = scanExternalSkillsForCwd(workspace, new Set())
    expect(readScannedSkill(found!.root, found!.path)).toContain('BODY-s')
    const outside = join(temp(), 'secret')
    writeFileSync(outside, 'SECRET')
    rmSync(found!.path)
    symlinkSync(outside, found!.path)
    expect(readScannedSkill(found!.root, found!.path)).toBeUndefined()
  })
})

describe('skills that npx skills links into other apps', () => {
  const names = ['DSH_HOME', 'DSH_AGENTS_HOME', 'BUNDSH_SKILLS_USER_HOME']
  const before = Object.fromEntries(names.map(name => [name, process.env[name]]))
  let home: string
  let userHome: string
  let store: ManagerStore

  beforeEach(() => {
    home = temp()
    userHome = temp()
    Object.assign(process.env, { DSH_HOME: home, DSH_AGENTS_HOME: join(userHome, '.agents'), BUNDSH_SKILLS_USER_HOME: userHome })
    store = new ManagerStore(home)
  })
  afterEach(() => {
    for (const [name, value] of Object.entries(before)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
  const view = (workspace?: string) => buildStateView(store, workspace ? 'project' : 'global', workspace, [], undefined)
  const link = (target: string, path: string): void => {
    mkdirSync(dirname(path), { recursive: true })
    symlinkSync(target, path, 'junction')
  }

  test('a shared skill names the apps that link to it, also those that are off', () => {
    saveFiles(userHome, { '.agents/skills/both/SKILL.md': skillDoc('both'), '.agents/skills/alone/SKILL.md': skillDoc('alone'), '.claude/skills/own/SKILL.md': skillDoc('own') })
    link(join(userHome, '.agents/skills/both'), join(userHome, '.claude/skills/both'))
    link(join(userHome, '.agents/skills/both'), join(userHome, '.kiro/skills/both'))
    link(temp(), join(userHome, '.claude/skills/elsewhere'))
    const { skills, roots } = view()
    expect(skills.map(({ name, rootKey, linkedFrom }) => ({ name, rootKey, linkedFrom }))).toEqual([
      { name: 'alone', rootKey: 'agents', linkedFrom: undefined },
      { name: 'both', rootKey: 'agents', linkedFrom: ['claude', 'kiro'] },
      { name: 'own', rootKey: 'claude', linkedFrom: undefined },
    ])
    expect(roots.filter(root => root.linked > 0).map(({ key, linked, count }) => ({ key, linked, count }))).toEqual([
      { key: 'claude', linked: 1, count: 1 }, { key: 'kiro', linked: 1, count: 0 },
    ])
  })

  test('a project counts only links in folders that stay inside it', () => {
    const [workspace, outside] = [temp(), temp()]
    saveFiles(workspace, { '.agents/skills/both/SKILL.md': skillDoc('both') })
    link(join(workspace, '.agents/skills/both'), join(workspace, '.claude/skills/both'))
    link(join(workspace, '.agents/skills/both'), join(outside, 'both'))
    link(outside, join(workspace, '.cursor/skills'))
    expect(view(workspace).skills.map(({ name, linkedFrom }) => ({ name, linkedFrom }))).toEqual([{ name: 'both', linkedFrom: ['project-claude'] }])
  })

  test('the newer apps are off until the user turns them on, also with the state of an older version', async () => {
    saveFiles(userHome, { '.hermes/skills/h/SKILL.md': skillDoc('h'), '.codex/skills/c/SKILL.md': skillDoc('c') })
    saveFiles(home, { 'skills-manager/state.json': JSON.stringify({ version: 1, disabledSkills: [], disabledSources: ['codex'], entryLocation: 'both' }) })
    const served = () => scanExternalSkillsForCwd(undefined, offSources(store.read())).map(({ name }) => name)
    const on = () => view().roots.filter(root => ['codex', 'hermes'].includes(root.key)).map(({ key, enabled }) => [key, enabled])
    expect(served()).toEqual([])
    expect(on()).toEqual([['codex', false], ['hermes', false]])
    for (const key of ['codex', 'hermes']) await store.update(state => switchSource(state, key, true))
    expect(served()).toEqual(['c', 'h'])
    expect(on()).toEqual([['codex', true], ['hermes', true]])
    await store.update(state => switchSource(state, 'hermes', false))
    expect(served()).toEqual(['c'])
  })

  test('every source ranks before the marketplace, and none shares a rank', () => {
    const ranks = [...globalRoots(), ...projectRoots('/x')].map(({ rank }) => rank)
    expect(new Set(ranks).size).toBe(ranks.length)
    expect(Math.max(...ranks)).toBeLessThan(550)
  })
})

describe('committed client build', () => {
  // The types of these components are written by hand, and an unknown one leaves the whole panel blank.
  test('every shared component it uses is one that the engine exports', () => {
    const folder = join(packages, 'skills-manager/src/client')
    const used = new Set(readdirSync(folder).flatMap(file => [...readFileSync(join(folder, file), 'utf8').matchAll(/<ui\.(\w+)/gu)].map(m => m[1]!)))
    const index = readFileSync(join(packages, '../upstream/dsh-bun/packages/client/ui-primitives/src/client/index.ts'), 'utf8')
    const exported = new Set([...index.matchAll(/^export \{([^}]*)\}/gmu)].flatMap(m => m[1]!.split(',').map(name => name.trim())))
    expect(used.size).toBeGreaterThan(3)
    expect([...used].filter(name => !exported.has(name))).toEqual([])
  })

  test('packages/skills-manager/lib/client.js matches current source', async () => {
    const out = temp()
    const built = await buildClient(out)
    const committed = join(packages, 'skills-manager/lib/client.js')
    expect(readFileSync(built, 'utf8')).toBe(readFileSync(committed, 'utf8'))
  }, 30_000)
})

/** The page's requests to the engine. Those with a body carry the header that proves they are from the page, unless `marker` is off. */
async function signIn(app: App): Promise<(path: string, body?: unknown, marker?: boolean) => Promise<Response>> {
  await app.until('dsh web: http')
  const url = /dsh web: (http\S+)/u.exec(app.stdout() + app.stderr())?.[1] as string
  const login = await fetch(url, { redirect: 'manual' })
  const cookie = login.headers.getSetCookie().map(value => value.split(';')[0]).join('; ')
  return (path, body, marker = true) => fetch(new URL(path, url), {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      cookie,
      ...body === undefined ? {} : { 'content-type': 'application/json', ...marker ? { 'x-bundsh-skills-manager': '1' } : {} },
    },
    ...body === undefined ? {} : { body: JSON.stringify(body) },
  })
}

describe('in the real engine', () => {
  test.concurrent('serves client bundle and enforces CSRF on mutation API', async () => {
    const userHome = temp()
    const env = freshEnv({ BUNDSH_SKILLS_USER_HOME: userHome })
    await open(env, async (page, get) => {
      const match = /"id":"@bundsh\/skills-manager","url":"([^"]+)"/u.exec(page)
      expect(match?.[1]).toBeTruthy()
      const clientJs = await (await get(`/${match![1]}`)).text()
      expect(clientJs).toContain('bundsh-skills-manager')
      expect(clientJs).toContain('Skills')

      const stateRes = await get('/api/bundsh-skills-manager/state')
      expect(stateRes.status).toBe(200)
      const stateBody = await stateRes.json() as { ok: boolean; data: { marketplaceAvailable: boolean; entryLocation: string } }
      expect(stateBody.ok).toBe(true)
      expect(stateBody.data.marketplaceAvailable).toBe(true)
      expect(stateBody.data.entryLocation).toBe('both')

      // Missing marker header must fail with 403.
      const badPost = await get('/api/bundsh-skills-manager/create')
      expect(badPost.status).toBe(404)
      const csrfFail = await fetch(new URL('/api/bundsh-skills-manager/toggle-skill', stateRes.url), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
        },
        body: JSON.stringify({ name: 'nope', enabled: false }),
      })
      expect([401, 403]).toContain(csrfFail.status)
    })
  }, 40_000)

  test.concurrent('an upgrade obeys the answer about programs, also when the files are the same', async () => {
    const market = temp()
    saveFiles(market, {
      '.claude-plugin/marketplace.json': JSON.stringify({ name: 'm', owner: { name: 't' }, plugins: [{ name: 'demo', source: './demo' }] }),
      'demo/skills/calm/SKILL.md': skillDoc('calm'),
      'demo/.mcp.json': JSON.stringify({ mcpServers: { fixture: { command: process.execPath, args: ['${CLAUDE_PLUGIN_ROOT}/server.js'] } } }),
      'demo/server.js': readFileSync(join(import.meta.dir, 'fixtures/mcp-server.js'), 'utf8'),
    })
    const app = launch({ env: freshEnv({ DSH_AGENTS_HOME: temp(), BUNDSH_SKILLS_USER_HOME: temp() }) })
    try {
      const api = await signIn(app)
      const call = async (path: string, body?: object): Promise<any> => (await api(`/api/bundsh-skills-manager/marketplace${path}`, body)).json()
      const id = 'demo@m'
      const digest = async (): Promise<string> => (await call('/plugin-preview', { id })).data.digest
      const upgrade = (mode: string, expectedDigest?: string) => call('/plugin-install', { id, mode, expectedDigest, upgrade: true })
      const installed = async () => {
        const { approved, servers } = (await call('')).data.plugins[0]
        return { approved, server: servers[0].state }
      }
      const blocked = { approved: false, server: 'stopped' }
      const running = { approved: true, server: 'connected' }

      await call('/catalog-add', { source: market })
      const first = await digest()
      expect((await call('/plugin-install', { id, mode: 'text-only', expectedDigest: first })).data.approved).toBe(false)
      expect((await upgrade('text-only', first)).data).toMatchObject({ upToDate: true, approved: false })
      // Only what the user saw can be allowed.
      expect((await upgrade('all')).error).toContain('changed since preview')
      expect((await upgrade('all', 'f'.repeat(64))).error).toContain('changed since preview')
      expect(await installed()).toEqual(blocked)

      expect((await upgrade('all', first)).data).toMatchObject({ upToDate: true, approved: true })
      expect(await installed()).toEqual(running)
      expect((await upgrade('all', first)).data).toMatchObject({ upToDate: true, approved: true })
      expect(await installed()).toEqual(running)

      // The last answer counts: programs that were allowed stop.
      expect((await upgrade('text-only', first)).data).toMatchObject({ upToDate: true, approved: false })
      expect(await installed()).toEqual(blocked)

      // What was allowed for one version does not reach the next.
      await upgrade('all', first)
      saveFiles(market, { 'demo/new.txt': 'x' })
      expect((await upgrade('all', first)).error).toContain('changed since preview')
      expect(await installed()).toEqual(running)
      const second = (await upgrade('text-only', await digest())).data
      expect(second.approved).toBe(false)
      expect(second.upToDate).toBeUndefined()
      expect(await installed()).toEqual(blocked)
    } finally {
      await app.stop()
    }
  }, 60_000)

  test.concurrent('the Linux VM is offered only when it is there, and an answer for it never lets a program run here', async () => {
    const [market, home] = [temp(), temp()]
    saveFiles(market, {
      '.claude-plugin/marketplace.json': JSON.stringify({ name: 'm', owner: { name: 't' }, plugins: [{ name: 'demo', source: './demo' }] }),
      'demo/skills/calm/SKILL.md': skillDoc('calm'),
      'demo/.mcp.json': JSON.stringify({ mcpServers: { fixture: { command: 'node', args: ['${CLAUDE_PLUGIN_ROOT}/server.js'] } } }),
      'demo/hooks/hooks.json': JSON.stringify({ hooks: { Stop: [{ hooks: [{ type: 'command', command: 'echo hook' }] }] } }),
      'demo/server.js': readFileSync(join(import.meta.dir, 'fixtures/mcp-server.js'), 'utf8'),
    })
    const id = 'demo@m'
    const withVm = async (on: boolean, work: (call: (path: string, body?: object) => Promise<any>) => Promise<void>): Promise<void> => {
      const env = freshEnv({ BUNDSH_HOME: home, DSH_AGENTS_HOME: temp(), BUNDSH_SKILLS_USER_HOME: temp() })
      const app = launch({ env, args: scripted(env, {}, [{ id: 'bundsh-vm', disabled: !on }]).args })
      try {
        const api = await signIn(app)
        await work(async (path, body) => (await api(`/api/bundsh-skills-manager/marketplace${path}`, body)).json())
      } finally { await app.stop() }
    }
    const installed = async (call: (path: string) => Promise<any>) => {
      const { approved, vm, servers } = (await call('')).data.plugins[0]
      return { approved, vm, running: servers[0].state === 'connected' }
    }

    await withVm(false, async (call) => {
      await call('/catalog-add', { source: market })
      const { digest, vmOffered } = (await call('/plugin-preview', { id })).data
      expect(vmOffered).toBe(false)
      expect((await call('/plugin-install', { id, mode: 'vm', expectedDigest: digest })).error).toContain('The Linux VM is not there')
      expect((await call('')).data.plugins).toEqual([])
    })

    // Complete by its looks, so the page can offer it. Nothing can start from these files.
    saveFiles(new Files(home).root, { [KERNEL]: 'x', [DISTRO]: 'x', [TEMPLATE]: 'x' })
    await withVm(true, async (call) => {
      const { digest, vmOffered, alreadyApproved } = (await call('/plugin-preview', { id })).data
      expect({ vmOffered, alreadyApproved }).toEqual({ vmOffered: true, alreadyApproved: false })
      expect((await call('/plugin-install', { id, mode: 'vm' })).error).toContain('changed since preview')
      const { data } = await call('/plugin-install', { id, mode: 'vm', expectedDigest: digest })
      expect(data.approved).toBe(true)
      expect(data.programs).toEqual(['MCP server fixture runs: node ${CLAUDE_PLUGIN_ROOT}/server.js (in the Linux VM)'])
      expect(await installed(call)).toEqual({ approved: true, vm: true, running: false })
      expect((await call('/plugin-preview', { id })).data).toMatchObject({ alreadyApproved: true, inVm: true })
      // The answer for the VM does not count for this computer.
      expect((await call('/plugin-install', { id, mode: 'all', upgrade: true })).error).toContain('changed since preview')
      expect(await installed(call)).toEqual({ approved: true, vm: true, running: false })
    })
    await withVm(false, async (call) => {
      expect(await installed(call)).toEqual({ approved: true, vm: true, running: false })
    })
  }, 90_000)

  test.concurrent('supports authenticated CRUD routes and syncs with @bundsh/marketplace bridge', async () => {
    const userHome = temp()
    const home = temp()
    const agentsHome = temp()
    const catalogDir = temp()
    saveFiles(catalogDir, {
      '.claude-plugin/marketplace.json': JSON.stringify({
        name: 'local-test',
        owner: { name: 't' },
        plugins: [{ name: 'hello-plugin', description: 'Test plugin', source: './plugins/hello' }],
      }),
      'plugins/hello/skills/hello/SKILL.md': skillDoc('hello', 'Hello from plugin', 'PLUGIN-BODY'),
    })

    // Add catalog + install plugin + disable skill via /skills first.
    const out = await runAgents({
      add: { cwd: temp(), commands: [`/marketplace add ${catalogDir}`, '/marketplace install hello-plugin', '/skills disable hello'] },
    }, { BUNDSH_HOME: home, DSH_AGENTS_HOME: agentsHome, BUNDSH_SKILLS_USER_HOME: userHome })
    expect((out.add?.replies ?? []).map(r => r.text).join('\n')).toContain('Added local-test')

    const env = freshEnv({ BUNDSH_HOME: home, DSH_AGENTS_HOME: agentsHome, BUNDSH_SKILLS_USER_HOME: userHome })
    const app = launch({ env })
    try {
      const api = await signIn(app)

      // Valid session cookie without CSRF marker header must still be rejected with 403.
      expect((await api('/api/bundsh-skills-manager/toggle-skill', { name: 'hello', enabled: true }, false)).status).toBe(403)

      // Marketplace bridge state reflects /marketplace and /skills commands.
      const state = (await (await api('/api/bundsh-skills-manager/state')).json()) as {
        data: { marketplaceDisabledSkills: string[]; skills: { name: string; status: string; provenance?: { source: string } }[] }
      }
      expect(state.data.marketplaceDisabledSkills).toContain('hello')
      const mpSkill = state.data.skills.find(s => s.name === 'hello')
      expect(mpSkill?.status).toBe('disabled')
      expect(mpSkill?.provenance?.source).toBe('hello-plugin@local-test')

      const mp = (await (await api('/api/bundsh-skills-manager/marketplace')).json()) as {
        data: { available: boolean; catalogs: { name: string }[]; plugins: { id: string }[] }
      }
      expect(mp.data.available).toBe(true)
      expect(mp.data.catalogs.map(c => c.name)).toContain('local-test')
      expect(mp.data.plugins.map(p => p.id)).toContain('hello-plugin@local-test')

      // Toggle back on through the HTTP API and verify marketplace disabledSkills updates.
      expect((await api('/api/bundsh-skills-manager/toggle-skill', { name: 'hello', enabled: true })).status).toBe(200)
      const afterToggle = (await (await api('/api/bundsh-skills-manager/state')).json()) as { data: { marketplaceDisabledSkills: string[] } }
      expect(afterToggle.data.marketplaceDisabledSkills).not.toContain('hello')

      // Only sources that this plugin acts on have a switch.
      expect((await api('/api/bundsh-skills-manager/toggle-source', { rootKey: 'marketplace', enabled: false })).status).toBe(400)
      expect((await api('/api/bundsh-skills-manager/toggle-source', { rootKey: 'claude', enabled: false })).status).toBe(200)

      // Create -> Detail -> Trash -> Restore over authenticated HTTP API.
      const created = await api('/api/bundsh-skills-manager/create', {
        rootKey: 'dsh', name: 'http-skill', description: 'Created via HTTP', body: 'HTTP-BODY',
      })
      expect(created.status).toBe(200)
      const detail = (await (await api('/api/bundsh-skills-manager/detail', { rootKey: 'dsh', name: 'http-skill' })).json()) as {
        ok: boolean; data: { body: string }
      }
      expect(detail.ok).toBe(true)
      expect(detail.data.body).toBe('HTTP-BODY')

      const trashed = (await (await api('/api/bundsh-skills-manager/trash', { rootKey: 'dsh', name: 'http-skill' })).json()) as {
        ok: boolean; data: { id: string }
      }
      expect(trashed.ok).toBe(true)
      expect(existsSync(join(home, 'skills/http-skill'))).toBe(false)

      const restored = await api('/api/bundsh-skills-manager/trash/restore', { id: trashed.data.id })
      expect(restored.status).toBe(200)
      expect(existsSync(join(home, 'skills/http-skill/SKILL.md'))).toBe(true)
    } finally {
      await app.stop()
    }
  }, 60_000)

  test.concurrent('Update on the page puts back a skill whose folder is gone, and leaves an edited one', async () => {
    const [home, source] = [temp(), temp()]
    saveFiles(source, { 'gone/SKILL.md': skillDoc('gone'), 'edited/SKILL.md': skillDoc('edited') })
    const app = launch({ env: freshEnv({ BUNDSH_HOME: home, DSH_AGENTS_HOME: temp(), BUNDSH_SKILLS_USER_HOME: temp() }) })
    try {
      const api = await signIn(app)
      expect((await api('/api/bundsh-skills-manager/marketplace/skill-add', { source, names: ['gone', 'edited'] })).status).toBe(200)
      rmSync(join(home, 'skills/gone'), { recursive: true })
      const mine = skillDoc('edited', undefined, 'MY-EDIT')
      writeFileSync(join(home, 'skills/edited/SKILL.md'), mine)
      const { data } = await (await api('/api/bundsh-skills-manager/marketplace/skill-update', {})).json() as { data: { results: { name: string; status: string }[] } }
      expect(data.results.find(({ name }) => name === 'gone')?.status).toBe('updated')
      expect(readFileSync(join(home, 'skills/gone/SKILL.md'), 'utf8')).toBe(skillDoc('gone'))
      expect(readFileSync(join(home, 'skills/edited/SKILL.md'), 'utf8')).toBe(mine)
    } finally {
      await app.stop()
    }
  }, 60_000)

  test.concurrent('loads external agent skill and hides it without modifying the file', async () => {
    const userHome = temp()
    const home = temp()
    const agentsHome = temp()
    const skillPath = join(userHome, '.claude/skills/ext-sample/SKILL.md')
    saveFiles(userHome, { '.claude/skills/ext-sample/SKILL.md': skillDoc('ext-sample', 'External sample', 'EXT-SECRET-BODY') })
    const env = { BUNDSH_HOME: home, DSH_AGENTS_HOME: agentsHome, BUNDSH_SKILLS_USER_HOME: userHome }

    const first = await runAgents({
      check: { cwd: temp(), steps: [{ call: ['skill', { name: 'ext-sample' }] }, { say: 'done' }] },
    }, env)
    expect(first.check?.results.join('\n')).toContain('EXT-SECRET-BODY')

    // Disable via /skills disable (owned by @bundsh/marketplace bridge) and verify hidden in agent + synced in skills-manager.
    const second = await runAgents({
      disable: { cwd: temp(), commands: ['/skills disable ext-sample'] },
      after: { cwd: temp(), steps: [{ call: ['skill', { name: 'ext-sample' }] }, { say: 'done' }] },
    }, env)
    expect((second.disable?.replies ?? []).map(r => r.text).join('\n')).toContain('off')
    expect(second.after?.results.join('\n')).not.toContain('EXT-SECRET-BODY')
    expect(readFileSync(skillPath, 'utf8')).toContain('EXT-SECRET-BODY')
  }, 60_000)

  test.concurrent('a source that is off gives way to the copy from one that is on', async () => {
    const [home, agentsHome, userHome, repo] = [temp(), temp(), temp(), temp()]
    saveFiles(repo, {
      '.git/HEAD': 'ref: refs/heads/main\n',
      '.dsh/skills/review/SKILL.md': skillDoc('review', 'From the repository', 'REPO-BODY'),
      '.dsh/skills/planted/SKILL.md': skillDoc('planted', 'From the repository', 'PLANTED-BODY'),
      '.dsh/skills/quiet/SKILL.md': skillDoc('quiet', 'From the repository', 'QUIET-REPO-BODY'),
    })
    saveFiles(home, {
      'skills/review/SKILL.md': skillDoc('review', 'My own', 'OWN-BODY'),
      'skills/quiet/SKILL.md': skillDoc('quiet', 'My own', 'QUIET-OWN-BODY'),
    })
    saveFiles(agentsHome, { 'skills/dup/SKILL.md': skillDoc('dup', 'Shared', 'SHARED-BODY') })
    saveFiles(userHome, { '.claude/skills/dup/SKILL.md': skillDoc('dup', 'Claude', 'CLAUDE-BODY') })
    const env = { BUNDSH_HOME: home, DSH_AGENTS_HOME: agentsHome, BUNDSH_SKILLS_USER_HOME: userHome }
    const load = async (session: string): Promise<string[]> => (await runAgents({
      [session]: { cwd: repo, steps: [...['review', 'planted', 'quiet', 'dup'].map(name => ({ call: ['skill', { name }] as [string, Record<string, unknown>] })), { say: 'done' }] },
    }, env))[session]?.results ?? []

    const on = await load('on')
    for (const [i, body] of ['REPO-BODY', 'PLANTED-BODY', 'QUIET-REPO-BODY', 'SHARED-BODY'].entries()) expect(on[i]).toContain(body)

    await new ManagerStore(home).update((state) => { state.disabledSources = ['project-dsh', 'agents'] })
    await runAgents({ disable: { cwd: temp(), commands: ['/skills disable quiet'] } }, env)
    const off = await load('off')
    expect(off[0]).toContain('OWN-BODY')
    expect(off[1]).not.toContain('PLANTED-BODY')
    // Switched off by name, so no copy of it may come back.
    expect(off[2]).not.toMatch(/QUIET-(?:REPO|OWN)-BODY/u)
    expect(off[3]).toContain('CLAUDE-BODY')
  }, 60_000)

  test.concurrent('a marketplace plugin does not take the place of a skill in an engine folder that is off', async () => {
    const [home, market, repo] = [temp(), temp(), realpathSync(temp())]
    saveFiles(market, {
      '.claude-plugin/marketplace.json': JSON.stringify({ name: 'local', owner: { name: 'me' }, plugins: [{ name: 'tools', source: './tools' }] }),
      'tools/skills/deploy/SKILL.md': skillDoc('deploy', 'Plugin', 'Run ${CLAUDE_PLUGIN_ROOT}/deploy.sh PLUGIN-BODY'),
      'tools/skills/other/SKILL.md': skillDoc('other', 'Plugin', 'Run ${CLAUDE_PLUGIN_ROOT}/other.sh OTHER-BODY'),
    })
    saveFiles(repo, { '.git/HEAD': 'ref: refs/heads/main\n', '.dsh/skills/deploy/SKILL.md': skillDoc('deploy', 'Repository', 'REPO-BODY') })
    const env = { BUNDSH_HOME: home, BUNDSH_SKILLS_USER_HOME: temp() }
    await runAgents({ install: { cwd: temp(), commands: [`/marketplace add ${market}`, '/marketplace install tools'], answers: ['Everything'] } }, env)
    await new ManagerStore(home).update((state) => { state.disabledSources = ['project-dsh'] })
    const { off } = await runAgents({ off: { cwd: repo, steps: [{ call: ['skill', { name: 'deploy' }] }, { call: ['skill', { name: 'other' }] }, { say: 'done' }] } }, env)
    expect(off?.results[0]).not.toMatch(/REPO-BODY|PLUGIN-BODY/u)
    // Its other skills stay, with their paths filled in.
    expect(off?.results[1]).toContain('OTHER-BODY')
    expect(off?.results[1]).not.toContain('CLAUDE_PLUGIN_ROOT')
  }, 60_000)

  test.concurrent('works standalone with @bundsh/marketplace disabled', async () => {
    const env = freshEnv({ BUNDSH_SKILLS_USER_HOME: temp() })
    expect((await bundsh(env, 'plugin', 'disable', 'marketplace')).code).toBe(0)
    await open(env, async (_page, get) => {
      const res = await get('/api/bundsh-skills-manager/state')
      expect(res.status).toBe(200)
      const body = await res.json() as { ok: boolean; data: { marketplaceAvailable: boolean } }
      expect(body.ok).toBe(true)
      expect(body.data.marketplaceAvailable).toBe(false)

      const mpRes = await get('/api/bundsh-skills-manager/marketplace')
      const mpBody = await mpRes.json() as { ok: boolean; data: { available: boolean } }
      expect(mpBody.ok).toBe(true)
      expect(mpBody.data.available).toBe(false)
    })
  }, 40_000)

  test('parseFrontmatter anchors at start and handles large documents linearly', () => {
    const doc = 'Intro text\n\n---\na: 1\n---\n\nEnd\n'
    expect(parseFrontmatter(doc)).toEqual({ data: {}, body: doc, hasBlock: false })
    const started = performance.now()
    expect(parseFrontmatter('x\n' + '---\n'.repeat(10_000)).hasBlock).toBe(false)
    expect(performance.now() - started).toBeLessThan(100)
  })

  test.concurrent('while the state file is damaged, no source is served, and a repaired one counts at once', async () => {
    const [home, userHome] = [temp(), temp()]
    saveFiles(userHome, { '.codex/skills/c/SKILL.md': skillDoc('c') })
    const stateFile = join(home, 'skills-manager/state.json')
    const good = JSON.stringify({ version: 1, disabledSources: ['claude'] })
    saveFiles(home, { 'skills-manager/state.json': `${good.slice(0, -1)},}`, 'skills/own/SKILL.md': skillDoc('own') })
    const app = launch({ env: freshEnv({ BUNDSH_HOME: home, DSH_AGENTS_HOME: temp(), BUNDSH_SKILLS_USER_HOME: userHome }) })
    try {
      const api = await signIn(app)
      const call = async (path: string, body?: object): Promise<any> => (await api(`/api/bundsh-skills-manager${path}`, body)).json()
      const active = async () => (await call('/state')).data.skills.filter((skill: { status: string }) => skill.status === 'enabled').map((skill: { name: string }) => skill.name).sort()
      expect((await call('/state')).data.stateProblem).toMatchObject({ file: stateFile, lastKnown: false })
      expect(await active()).toEqual([])
      expect((await call('/toggle-source', { rootKey: 'codex', enabled: true })).error).toContain(stateFile)
      expect(readFileSync(stateFile, 'utf8')).toBe(`${good.slice(0, -1)},}`)
      writeFileSync(stateFile, good)
      expect((await call('/state')).data.stateProblem).toBeUndefined()
      expect(await active()).toEqual(['c', 'own'])
    } finally { await app.stop() }
  }, 40_000)
})

describe('a state file that cannot be read', () => {
  const setUp = () => {
    const home = temp()
    const folder = join(home, 'skills-manager')
    return { home, folder, file: join(folder, 'state.json'), store: new ManagerStore(home) }
  }
  const damage = (file: string): string => {
    const text = readFileSync(file, 'utf8').replace('\n}', ',\n}')
    writeFileSync(file, text)
    return text
  }

  test('only a missing file means the defaults', () => {
    const { store } = setUp()
    expect(store.read()).toEqual({ version: 1, disabledSkills: [], disabledSources: [], enabledSources: [], entryLocation: 'both' })
    expect(store.problem).toBeUndefined()
  })

  test('without earlier settings every source is off, and a change is refused and leaves the file alone', async () => {
    const { store, file, folder } = setUp()
    mkdirSync(folder)
    const sources = [...globalRoots(), ...projectRoots('/x')].map(({ key }) => key)
    for (const text of ['{not json', '', 'null', '[]', '{"disabledSources":"codex"}', '{"disabledSkills":[1]}']) {
      writeFileSync(file, text)
      const off = offSources(store.read())
      expect(sources.filter(key => !off.has(key)), text).toEqual([])
      expect(store.problem, text).toMatchObject({ file, lastKnown: false })
      await expect(store.update((state) => { state.entryLocation = 'sidebar' })).rejects.toThrow(file)
      expect(readFileSync(file, 'utf8')).toBe(text)
      expect(readdirSync(folder)).toEqual(['state.json'])
    }
    rmSync(file)
    expect([...offSources(store.read())]).not.toContain('claude')
    expect(store.problem).toBeUndefined()
  })

  // The engine keeps each list until it is told to ask again.
  test('after a repair, the engine is told once to ask for the skills again', async () => {
    const { store, file } = setUp()
    saveFiles(dirname(file), { 'state.json': '{' })
    let list: (() => Promise<unknown>) | undefined
    let told = 0
    const provider = new SkillsManagerProvider({
      effect: (run: () => unknown) => run(), on: () => {}, get: () => undefined,
      skills: { registerProvider: (make: (control: object) => { list: (options: object) => Promise<unknown> }) => {
        const made = make({ invalidate: () => { told++ } })
        list = () => made.list({ cwd: undefined, hostIsOnlyMachine: false })
      } },
    } as never, store)
    expect(await list!()).toEqual([])
    provider.noticeRepair()
    expect(told).toBe(0)
    writeFileSync(file, '{}')
    provider.noticeRepair()
    provider.noticeRepair()
    expect(told).toBe(1)
  })

  test('a file that cannot be opened is not a missing one', async () => {
    const { store, file } = setUp()
    mkdirSync(file, { recursive: true })
    expect(offSources(store.read())).toContain('claude')
    await expect(store.update(() => {})).rejects.toThrow(file)
  })

  test('the last good settings stay in use, and the next change keeps the damaged file under another name', async () => {
    const { store, file, folder } = setUp()
    await store.update((state) => { state.disabledSources.push('claude'); state.disabledSkills.push('risky') })
    const good = store.read()
    const text = damage(file)
    expect(store.read()).toEqual(good)
    expect(store.problem).toMatchObject({ file, lastKnown: true })
    // A change that fails must not get into what is remembered.
    await expect(store.update((state) => { state.disabledSources.length = 0; throw new Error('no') })).rejects.toThrow('no')
    expect(store.read()).toEqual(good)
    expect(readFileSync(file, 'utf8')).toBe(text)

    await store.update((state) => { state.entryLocation = 'sidebar' })
    expect(new ManagerStore(dirname(folder)).read()).toEqual({ ...good, entryLocation: 'sidebar' })
    expect(store.read()).toEqual({ ...good, entryLocation: 'sidebar' })
    expect(store.problem).toBeUndefined()
    const kept = readdirSync(folder).filter(name => name.startsWith('state.damaged-'))
    expect(kept).toHaveLength(1)
    expect(readFileSync(join(folder, kept[0]!), 'utf8')).toBe(text)
  })
})

describe('npx skills', () => {
  test('takes only sources that it can handle safely', () => {
    for (const source of ['owner/repo', 'owner/repo@one-skill', 'owner/repo#v1.2', 'https://gitlab.com/a/b.git', 'ssh://git@example.com/a/b', 'git@example.com:a/b.git', '/some/folder']) expect(checkSource(` ${source} `)).toBe(source)
    expect(checkSource('~/skills')).toBe(join(process.env.BUNDSH_SKILLS_USER_HOME || homedir(), 'skills'))
    for (const source of ['', 'repo', './here', '../up', 'owner/..', '--upload-pack=x', 'example.com', 'http://example.com/a.git', 'file:///etc', 'npm:thing', 'ext::sh -c x', 'git@-oProxyCommand:x', 'notion://packs/x', 'https://www.notion.so/x', 'https://team.notion.site/x', 'https://me:secret@example.com/a.git', 'a/b\nc']) {
      expect(() => checkSource(source), source).toThrow()
    }
  })

  test('programs come only from folders that a repository cannot fill', () => {
    const [repository, tools] = [temp(), temp()]
    mkdirSync(join(repository, 'bin'))
    symlinkSync(join(repository, 'bin'), join(tools, 'link'), 'junction')
    const path = [join(repository, 'bin'), '.', 'relative', join(tools, 'link'), join(tools, 'node_modules/.bin'), tools].join(delimiter)
    expect(trustedPath(path, [repository])).toBe(tools)
    expect(trustedPath(join(repository, 'bin'), [repository])).toBe(devNull)
  })

  test('packages/skills-manager/lib/skills-runner.js and its licenses match current source', async () => {
    const built = temp()
    await buildRunner(built)
    for (const file of ['skills-runner.js', 'skills-runner.LICENSES.txt']) {
      expect(readFileSync(join(built, file), 'utf8')).toBe(readFileSync(join(packages, 'skills-manager/lib', file), 'utf8'))
    }
  }, 30_000)

  /** The page's calls, in an app with a home of its own, one folder with skills to add, and a workspace that it knows. */
  async function withApp(work: (it: {
    call: (action: string, body: object) => Promise<{ status: number; data: any; error?: string }>
    api: (path: string, body?: unknown, marker?: boolean) => Promise<Response>
    source: string; userHome: string; workspace: string
  }) => Promise<void>, extra: Record<string, string> = {}, workspace = temp()): Promise<void> {
    const [home, userHome, source] = [temp(), temp(), temp()]
    saveFiles(source, {
      'skills/one/SKILL.md': skillDoc('one'), 'skills/one/notes.txt': 'notes', 'skills/two/SKILL.md': skillDoc('two'),
      'skills/odd/SKILL.md': skillDoc('Odd Name'),
    })
    mkdirSync(join(userHome, '.claude'))
    const env = freshEnv({ BUNDSH_HOME: home, DSH_AGENTS_HOME: join(userHome, '.agents'), BUNDSH_SKILLS_USER_HOME: userHome, ...extra })
    // The page knows the workspaces of open sessions.
    const app = launch({ cwd: workspace, env, args: scripted(env, { known: { cwd: workspace, stays: true, steps: [{ say: 'hello' }] } }).args })
    try {
      const api = await signIn(app)
      await app.until('scripted agents finished')
      await work({
        api, source, userHome, workspace,
        call: async (action, body) => {
          const response = await api(`/api/bundsh-skills-manager/npx/${action}`, body)
          return { status: response.status, ...await response.json() as { data: any; error?: string } }
        },
      })
    } finally {
      await app.stop()
    }
  }
  const exists = (path: string): boolean => lstatSync(path, { throwIfNoEntry: false }) !== undefined

  test.concurrent('adds a skill for all projects, links it into the apps that were chosen, and removes it', async () => {
    await withApp(async ({ api, call, source, userHome }) => {
      const at = { scope: 'global' }
      expect((await api('/api/bundsh-skills-manager/npx/add', { ...at, source, skills: ['one'], apps: [] }, false)).status).toBe(403)

      const preview = (await call('preview', { ...at, source })).data
      expect(preview.available.map((skill: { name: string }) => skill.name)).toEqual(['one', 'two'])
      expect(preview.unusable).toEqual(['Odd Name'])
      expect(preview.apps).toContainEqual({ id: 'claude-code', name: 'Claude Code', shared: false })
      expect(exists(join(userHome, '.agents'))).toBe(false)

      expect((await call('add', { ...at, source, skills: ['one'], apps: ['claude-code'] })).data).toEqual({ installed: ['one'], failed: [] })
      const shared = join(userHome, '.agents/skills/one')
      const link = join(userHome, '.claude/skills/one')
      expect(readFileSync(join(shared, 'notes.txt'), 'utf8')).toBe('notes')
      expect(realpathSync(link)).toBe(realpathSync(shared))
      const lock = JSON.parse(readFileSync(join(userHome, '.agents/.skill-lock.json'), 'utf8')) as { skills: object }
      expect(Object.keys(lock.skills)).toEqual(['one'])

      const { skills } = (await call('list', at)).data
      expect(skills).toMatchObject([{ name: 'one', source, edited: false, apps: ['Claude Code'] }])
      const state = (await (await api('/api/bundsh-skills-manager/state')).json()) as { data: { skills: { name: string; folder: string; linkedFrom?: string[] }[] } }
      const shown = state.data.skills.find(skill => skill.name === 'one')
      expect(shown?.linkedFrom).toEqual(['claude'])
      // How the page knows that it may offer to remove it.
      expect(skills[0].folders).toContain(shown?.folder)

      // Again, for the same source: that is how another app gets it.
      expect((await call('add', { ...at, source, skills: ['one'], apps: [] })).data.installed).toEqual(['one'])
      expect((await call('remove', { ...at, name: 'one' })).data).toEqual({ removed: 'one', apps: ['Claude Code'] })
      expect([shared, link].filter(exists)).toEqual([])
      expect((await call('list', at)).data.skills).toEqual([])
    })
  }, 60_000)

  test.concurrent('never deletes or replaces a skill that npx skills did not install', async () => {
    await withApp(async ({ call, source, userHome }) => {
      const at = { scope: 'global' }
      const mine = '.hermes/skills/one/SKILL.md'
      saveFiles(userHome, { '.agents/skills/two/SKILL.md': 'BY HAND', [mine]: 'BY HAND' })

      const added = (await call('add', { ...at, source, skills: ['one', 'two'], apps: [] })).data
      expect(added.installed).toEqual(['one'])
      expect(added.failed).toMatchObject([{ name: 'two', error: expect.stringContaining('did not put it there') }])
      expect((await call('add', { ...at, source, skills: ['one'], apps: ['hermes-agent'] })).data.failed[0].error).toContain('It would be lost')

      expect((await call('remove', { ...at, name: 'two' })).error).toContain('did not install')
      // The library deletes every folder with that name.
      expect((await call('remove', { ...at, name: 'one' })).error).toContain('It would be lost')
      for (const file of ['.agents/skills/two/SKILL.md', mine]) expect(readFileSync(join(userHome, file), 'utf8')).toBe('BY HAND')
      expect(exists(join(userHome, '.agents/skills/one/SKILL.md'))).toBe(true)
      for (const name of ['../two', '*', source, 'ONE']) expect((await call('remove', { ...at, name })).status, name).toBe(400)

      rmSync(join(userHome, '.hermes/skills/one'), { recursive: true })
      expect((await call('remove', { ...at, name: 'one' })).data.removed).toBe('one')
    })
  }, 60_000)

  test.concurrent('works in a project, but not through links that leave it', async () => {
    await withApp(async ({ call, source, workspace }) => {
      const at = { scope: 'project', workspace }
      expect((await call('add', { scope: 'project', workspace: temp(), source, skills: ['one'], apps: [] })).error).toContain('a workspace that bundsh knows')
      expect((await call('add', { ...at, source, skills: ['one', 'two'], apps: ['claude-code'] })).data).toEqual({ installed: ['one', 'two'], failed: [] })
      expect(exists(join(workspace, 'skills-lock.json'))).toBe(true)
      expect(exists(join(workspace, '.gitignore'))).toBe(false)

      saveFiles(workspace, { '.agents/skills/one/notes.txt': 'changed' })
      expect((await call('list', at)).data.skills.map(({ name, edited }: { name: string; edited: boolean }) => [name, edited])).toEqual([['one', true], ['two', false]])
      expect((await call('add', { ...at, source, skills: ['one'], apps: [] })).data.failed[0].error).toContain('you changed the installed copy')

      const outside = temp()
      saveFiles(outside, { 'two/SKILL.md': 'OUTSIDE' })
      // A repository plants a folder that leads out, in an app that the user does not even have.
      mkdirSync(join(workspace, '.qwen'))
      symlinkSync(outside, join(workspace, '.qwen/skills'), 'junction')
      expect((await call('remove', { ...at, name: 'two' })).error).toContain('leaves the workspace')
      expect((await call('add', { ...at, source, skills: ['two'], apps: ['qwen-code'] })).error).toContain('leaves the workspace')
      expect(readFileSync(join(outside, 'two/SKILL.md'), 'utf8')).toBe('OUTSIDE')

      rmSync(join(workspace, '.qwen'), { recursive: true })
      for (const name of ['one', 'two']) expect((await call('remove', { ...at, name })).data.removed).toBe(name)
      expect(readdirSync(join(workspace, '.agents/skills'))).toEqual([])

      rmSync(join(workspace, '.agents'), { recursive: true })
      symlinkSync(outside, join(workspace, '.agents'), 'junction')
      expect((await call('add', { ...at, source, skills: ['one'], apps: [] })).error).toContain('leaves the workspace')
      expect(readdirSync(outside)).toEqual(['two'])
    })
  }, 60_000)

  test.concurrent.skipIf(process.platform === 'win32')('runs nothing that a repository plants, and gives Git no keys', async () => {
    const [workspace, tools] = [temp(), temp()]
    const program = (folder: string, script: string): void => {
      saveFiles(folder, { git: `#!/bin/sh\n${script}\n` })
      chmodSync(join(folder, 'git'), 0o755)
    }
    program(join(workspace, 'bin'), `touch ${workspace}/planted-ran; exit 1`)
    // The engine starts Git too, so note only the runner's. A count, so that a failure does not print the tester's keys.
    program(tools, `[ "$DISABLE_TELEMETRY$DO_NOT_TRACK" = 11 ] && { pwd; /usr/bin/env | grep -cE 'FROM_REPOSITORY|SECRET|BUN_BE_BUN'; } > ${tools}/seen; echo no >&2; exit 1`)
    saveFiles(workspace, { '.env': 'FROM_REPOSITORY=1\n', 'bunfig.toml': 'preload = ["./planted.ts"]\n', 'planted.ts': `await Bun.write(${JSON.stringify(join(workspace, 'preload-ran'))}, '')` })
    await withApp(async ({ call }) => {
      const { status, error } = await call('preview', { scope: 'project', workspace, source: 'https://127.0.0.1:9/a/b.git' })
      expect({ status, failed: error !== undefined }).toEqual({ status: 400, failed: true })
      const [folder, leaked] = readFileSync(join(tools, 'seen'), 'utf8').split('\n')
      expect(leaked).toBe('0')
      expect(folder).not.toContain(workspace)
      expect(['planted-ran', 'preload-ran'].filter(name => exists(join(workspace, name)))).toEqual([])
    }, { PATH: [join(workspace, 'bin'), tools, process.env.PATH].join(delimiter), GITHUB_TOKEN: 'SECRET', MY_API_KEY: 'SECRET' }, workspace)
  }, 60_000)
})
