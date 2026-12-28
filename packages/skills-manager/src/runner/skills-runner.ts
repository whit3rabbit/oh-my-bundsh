/**
 * What the Skills page does with `npx skills`, in a process of its own: one request as JSON on stdin, one answer on
 * stdout. scripts/build-skills-runner.ts bundles it with the pinned `skills` package into lib/skills-runner.js.
 *
 * The library writes and deletes folders of every app by name alone. The checks before each call are what keeps it from
 * touching a skill that it did not install, or from following a link that a repository planted.
 */
import { createHash } from 'node:crypto'
import { lstatSync, readdirSync, readFileSync, readlinkSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { detectAgents, getSupportedAgents, installSkills, listSkills, removeSkills, resolveSource } from 'skills'
import { safeRealpath, staysInside } from '../paths.ts'
import type { NpxAddResult, NpxApp, NpxPreview, NpxRemoveResult, NpxSkill, SkillScope } from '../types.ts'

export type RunnerRequest = { scope: SkillScope; cwd: string } & (
  | { op: 'list' }
  | { op: 'preview'; source: string }
  | { op: 'add'; source: string; skills: string[]; apps: string[] }
  | { op: 'remove'; name: string }
)

/** Installs into the shared folder, which bundsh and most apps read, and into no app's own. */
const SHARED = 'universal'
/** The engine reads only names like this one, and a name also becomes a folder. */
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u
const MAX_ENTRIES = 10_000
const MAX_BYTES = 256 * 1024 * 1024

// Eve finds more folders to write to by itself, which the checks below would not see.
const agents = getSupportedAgents().filter(({ id }) => id !== 'eve')

/** The folder that an app reads. The library gives the shared one as `universal`, whose own global folder it never uses. */
function folderOf(app: typeof agents[number], { scope, cwd }: RunnerRequest): string | undefined {
  return scope === 'project' ? join(cwd, app.projectSkillsDir) : app.id === SHARED ? undefined : app.globalSkillsDir ?? undefined
}

function sharedFolder({ scope, cwd }: RunnerRequest): string {
  const codex = agents.find(({ id }) => id === 'codex')
  if (!codex?.globalSkillsDir) throw new Error('The shared skills folder is unknown.')
  return scope === 'project' ? join(cwd, codex.projectSkillsDir) : codex.globalSkillsDir
}

/** A hash of names and contents, to tell a copy from another skill with the same name. */
function fingerprint(folder: string): string {
  const hash = createHash('sha256')
  let entries = 0
  let bytes = 0
  const walk = (prefix: string): void => {
    for (const { name } of readdirSync(join(folder, prefix), { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const path = prefix ? `${prefix}/${name}` : name
      const info = lstatSync(join(folder, path))
      bytes += info.size
      if (++entries > MAX_ENTRIES || bytes > MAX_BYTES) throw new Error(`${folder} is too large to compare.`)
      if (info.isDirectory()) walk(path)
      else {
        const data = info.isSymbolicLink() ? Buffer.from(`-> ${readlinkSync(join(folder, path))}`) : readFileSync(join(folder, path))
        hash.update(`${path}\0${data.length}\0`).update(data)
      }
    }
  }
  walk('')
  return hash.digest('hex')
}

/** Refuse when a folder with this name in one of `folders` is neither a link to `reference` nor a copy of it. */
function refuseOthers(name: string, folders: Iterable<string>, reference: string): void {
  const realReference = safeRealpath(reference)
  let expected: string | undefined
  for (const folder of new Set(folders)) {
    const path = join(folder, name)
    const info = lstatSync(path, { throwIfNoEntry: false })
    if (!info || path === reference) continue
    const real = safeRealpath(path)
    // A dangling link holds nothing to lose.
    if (real === undefined || real === realReference) continue
    if (realReference !== undefined && info.isDirectory()) {
      expected ??= fingerprint(reference)
      if (fingerprint(path) === expected) continue
    }
    throw new Error(`${path} is another skill with the name "${name}". It would be lost. Move or delete it yourself first.`)
  }
}

/** A repository can hold links that lead elsewhere, and the library follows them. */
function refuseOutside(request: RunnerRequest, paths: string[]): void {
  if (request.scope !== 'project') return
  for (const path of [join(request.cwd, 'skills-lock.json'), ...paths]) {
    if (!staysInside(request.cwd, path)) throw new Error(`${path} is a link that leaves the workspace.`)
  }
}

/** The library lists skills in the order of the disk, which differs between systems. */
const byName = (a: { name: string }, b: { name: string }): number => a.name < b.name ? -1 : 1

async function list({ scope, cwd }: RunnerRequest): Promise<NpxSkill[]> {
  const { skills } = await listSkills({ cwd, scope })
  const names = new Map(agents.map(({ id, name }) => [id, name]))
  return skills.flatMap(skill => skill.status !== 'tracked' && skill.status !== 'modified' ? [] : [{
    name: skill.name,
    source: skill.source ?? '',
    edited: skill.status === 'modified',
    path: skill.path,
    folders: [...new Set([skill.path, ...skill.targets.map(({ path }) => path)])],
    apps: skill.agents.map(id => names.get(id) ?? id),
  }]).sort(byName)
}

async function apps({ cwd }: RunnerRequest): Promise<NpxApp[]> {
  const found = await detectAgents({ cwd })
  return found.agents.filter(({ id }) => id !== 'eve').map(({ id, name, universal }) => ({ id, name, shared: universal }))
}

/** The lock file has `owner/repo` for GitHub, and a path from the workspace for a local folder. */
function sameSource(cwd: string, recorded: string, source: { type: string; url: string }): boolean {
  if (source.type === 'local') return resolve(cwd, recorded) === resolve(source.url)
  const plain = (text: string): string => text.toLowerCase().replace(/^https:\/\/github\.com\//u, '').replace(/(?:\.git)?\/?$/u, '')
  return plain(recorded) === plain(source.url)
}

async function add(request: RunnerRequest & { op: 'add' }): Promise<NpxAddResult> {
  const { scope, cwd } = request
  if (request.skills.length === 0) throw new Error('Choose at least one skill.')
  const bad = request.skills.find(name => !NAME.test(name))
  if (bad !== undefined) throw new Error(`"${bad}" is not a name that bundsh can read.`)
  const chosen = request.apps.map((id) => {
    const app = agents.find(agent => agent.id === id)
    if (!app || (scope === 'global' && !app.globalSkillsDir)) throw new Error(`"${id}" is not an app that can get skills here.`)
    return app
  })
  const shared = sharedFolder(request)
  const folders = [shared, ...chosen.flatMap(app => folderOf(app, request) ?? [])]
  refuseOutside(request, folders.flatMap(folder => [folder, ...request.skills.map(name => join(folder, name))]))

  const source = await resolveSource(request.source, { cwd, git: { submodules: 'same-host' } })
  try {
    const tracked = new Map((await list(request)).map(skill => [skill.name, skill]))
    const failed: NpxAddResult['failed'] = []
    const ready: string[] = []
    for (const name of request.skills) {
      try {
        const before = tracked.get(name)
        if (before && !sameSource(cwd, before.source, source.source)) throw new Error(`already installed from ${before.source}. Remove it first.`)
        if (before?.edited) throw new Error('you changed the installed copy, so it stays as it is.')
        // Without a record in the lock file, whatever has this name is not ours to replace.
        if (!before && lstatSync(join(shared, name), { throwIfNoEntry: false })) throw new Error(`${join(shared, name)} is already there, and npx skills did not put it there.`)
        refuseOthers(name, folders, before?.path ?? join(shared, name))
        ready.push(name)
      } catch (error) { failed.push({ name, error: (error as Error).message }) }
    }
    if (ready.length === 0) return { installed: [], failed }
    const result = await installSkills(source, {
      cwd, scope, skills: ready, agents: [SHARED, ...chosen.map(({ id }) => id)],
      symlinks: 'reject', gitignore: false, telemetry: false,
    })
    for (const { skill, agent, message } of result.failed) failed.push({ name: skill, error: `${agent}: ${message}` })
    return { installed: [...new Set(result.installed.map(({ skill }) => skill))].sort(), failed }
  } finally {
    await source.dispose()
  }
}

async function preview(request: RunnerRequest & { op: 'preview' }): Promise<NpxPreview> {
  const source = await resolveSource(request.source, { cwd: request.cwd })
  try {
    const usable = source.skills.filter(({ name }) => NAME.test(name)).sort(byName)
    return {
      available: usable.map(({ name, description }) => ({ name, description })),
      unusable: source.skills.filter(skill => !usable.includes(skill)).map(({ name }) => name),
      apps: await apps(request),
    }
  } finally {
    await source.dispose()
  }
}

async function remove(request: RunnerRequest & { op: 'remove' }): Promise<NpxRemoveResult> {
  const { scope, cwd, name } = request
  const skill = NAME.test(name) ? (await list(request)).find(item => item.name === name) : undefined
  if (!skill || basename(skill.path) !== name) throw new Error(`npx skills did not install "${name}".`)
  // Every folder that the library looks in, not only those of the apps that it found.
  const folders = agents.flatMap(app => folderOf(app, request) ?? [])
  refuseOutside(request, folders.flatMap(folder => [folder, join(folder, name)]))
  refuseOthers(name, folders, skill.path)
  const result = await removeSkills([name], { cwd, scope, agents: agents.map(({ id }) => id), telemetry: false })
  const [failure] = result.failed
  if (failure) throw new Error(failure.message)
  if (!result.removed.includes(name)) throw new Error(`"${name}" was not removed.`)
  // The library keeps the shared copy, without an error, when it thinks that another app still uses it.
  if (lstatSync(skill.path, { throwIfNoEntry: false })) throw new Error(`"${name}" is still in ${skill.path}.`)
  return { removed: name, apps: skill.apps }
}

async function run(request: RunnerRequest): Promise<unknown> {
  switch (request.op) {
    case 'list': return { skills: await list(request) }
    case 'preview': return preview(request)
    case 'add': return add(request)
    case 'remove': return remove(request)
  }
}

// Only this process should act as Bun, not a program that it starts.
delete process.env.BUN_BE_BUN
let answer: unknown
try {
  answer = { data: await run(JSON.parse(await Bun.stdin.text()) as RunnerRequest) }
} catch (error) {
  answer = { error: error instanceof Error ? error.message : String(error) }
}
await Bun.write(Bun.stdout, JSON.stringify(answer))
process.exit(0)
