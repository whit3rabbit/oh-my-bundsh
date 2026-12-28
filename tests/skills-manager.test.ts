import { afterEach, beforeEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { deflateRawSync } from 'node:zlib'
import {
  buildStateView,
  createSkill,
  importSkillUpload,
  parseFrontmatter,
  readScannedSkill,
  readSkillDetail,
  restoreTrashSkill,
  scanExternalSkillsForCwd,
  trashSkill,
} from '../packages/skills-manager/src/discovery.ts'
import { ManagerStore } from '../packages/skills-manager/src/store.ts'
import type { MarketplaceBridge } from '../packages/skills-manager/src/types.ts'
import { estimateTokens, truncateCatalogDescription } from '../packages/skills-manager/src/token-count.ts'
import { readZip } from '../packages/skills-manager/src/zip.ts'
import { buildClient } from '../scripts/build-skills-manager.ts'
import { bundsh, freshEnv, launch, open, packages, runAgents, temp, type App } from './helpers.ts'

const skillDoc = (name: string, desc = `Description for ${name}`, body = `BODY-${name}`): string =>
  `---\nname: ${name}\ndescription: ${desc}\n---\n${body}\n`

function saveFiles(root: string, files: Record<string, string>): void {
  for (const [rel, content] of Object.entries(files)) {
    const file = join(root, rel)
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, content, 'utf8')
  }
}

/** Build a minimal ZIP buffer with stored (method 0) or deflated (method 8) entries. */
function makeZip(entries: { name: string; data: string | Uint8Array; method?: 0 | 8; externalAttr?: number }[]): Uint8Array {
  const localParts: Buffer[] = []
  const centralParts: Buffer[] = []
  let offset = 0
  for (const entry of entries) {
    const raw = typeof entry.data === 'string' ? Buffer.from(entry.data, 'utf8') : Buffer.from(entry.data)
    const method = entry.method ?? 0
    const comp = method === 8 ? deflateRawSync(raw) : raw
    const nameBuf = Buffer.from(entry.name, 'utf8')

    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0, 6)
    local.writeUInt16LE(method, 8)
    local.writeUInt32LE(0, 14) // crc unused by reader
    local.writeUInt32LE(comp.length, 18)
    local.writeUInt32LE(raw.length, 22)
    local.writeUInt16LE(nameBuf.length, 26)
    local.writeUInt16LE(0, 28)
    localParts.push(local, nameBuf, comp)

    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(0x0314, 4)
    central.writeUInt16LE(20, 6)
    central.writeUInt16LE(0, 8)
    central.writeUInt16LE(method, 10)
    central.writeUInt32LE(0, 16)
    central.writeUInt32LE(comp.length, 20)
    central.writeUInt32LE(raw.length, 24)
    central.writeUInt16LE(nameBuf.length, 28)
    central.writeUInt16LE(0, 30)
    central.writeUInt16LE(0, 32)
    central.writeUInt32LE(entry.externalAttr ?? 0, 38)
    central.writeUInt32LE(offset, 42)
    centralParts.push(central, nameBuf)

    offset += local.length + nameBuf.length + comp.length
  }
  const cd = Buffer.concat(centralParts)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(entries.length, 8)
  eocd.writeUInt16LE(entries.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)
  return new Uint8Array(Buffer.concat([...localParts, cd, eocd]))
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
    expect(new TextDecoder().decode(files.get('my-skill/notes.txt'))).toBe('hello')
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

  test('trash moves the folder that holds the skill, not one with the same name', async () => {
    // `one` is declared in the folder `two`, and `two` in the folder `one`.
    saveFiles(home, { 'skills/one/SKILL.md': skillDoc('two'), 'skills/two/SKILL.md': skillDoc('one') })
    const item = await trashSkill(store, { rootKey: 'dsh', name: 'one' }, allowed, undefined)
    expect(readdirSync(join(home, 'skills'))).toEqual(['one'])
    restoreTrashSkill(store, item.id, allowed)
    expect(readFileSync(join(home, 'skills/two/SKILL.md'), 'utf8')).toBe(skillDoc('one'))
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

  test('ManagerStore.read recovers from corrupted state.json', () => {
    const home = temp()
    const store = new ManagerStore(home)
    const stateFile = join(home, 'skills-manager', 'state.json')
    mkdirSync(dirname(stateFile), { recursive: true })
    writeFileSync(stateFile, '{not json')
    expect(store.read()).toEqual({ version: 1, disabledSkills: [], disabledSources: [], entryLocation: 'both' })
    writeFileSync(stateFile, 'null')
    expect(store.read()).toEqual({ version: 1, disabledSkills: [], disabledSources: [], entryLocation: 'both' })
  })
})
