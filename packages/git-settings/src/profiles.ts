/** Directory-scoped Git identity profiles backed by standard Git `[includeIf "gitdir:..."]` entries. */
import { randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { readFile, RefusedError, userFile } from './git-config.ts'
import { said, type Programs } from './run.ts'
import { isProfileId, KEYS, normalizeProfileDir, wrongValue, type GitProfile, type Key, type Values } from './shared.ts'

interface ProfileMeta { readonly id: string; readonly label: string; readonly directory: string }
interface ProfilesFile { readonly version: 1; readonly profiles: readonly ProfileMeta[] }

const profilesDir = (stateDir: string): string => join(stateDir, 'git-profiles')
const metaFile = (stateDir: string): string => join(profilesDir(stateDir), 'profiles.json')
const configFile = (stateDir: string, id: string): string => join(profilesDir(stateDir), `${id}.gitconfig`)

const samePath = (a: string, b: string): boolean => a.replaceAll('\\', '/') === b.replaceAll('\\', '/')

function atomicWrite(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  const partial = join(dirname(path), `.bundsh-${randomUUID()}`)
  try {
    writeFileSync(partial, content, { mode: 0o600, flag: 'wx' })
    renameSync(partial, path)
  } finally {
    rmSync(partial, { force: true })
  }
}

function loadMeta(stateDir: string): ProfileMeta[] {
  const file = metaFile(stateDir)
  if (!existsSync(file)) return []
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as Partial<ProfilesFile>
    if (!Array.isArray(parsed.profiles)) return []
    return parsed.profiles.filter((entry): entry is ProfileMeta =>
      typeof entry === 'object' && entry !== null
      && typeof entry.id === 'string' && isProfileId(entry.id)
      && typeof entry.label === 'string' && entry.label.trim() !== ''
      && typeof entry.directory === 'string' && normalizeProfileDir(entry.directory) === entry.directory,
    )
  } catch {
    return []
  }
}

function saveMeta(stateDir: string, profiles: readonly ProfileMeta[]): void {
  atomicWrite(metaFile(stateDir), `${JSON.stringify({ version: 1, profiles }, undefined, 2)}\n`)
}

async function readIncludeIfMap(programs: Programs, file: string): Promise<Map<string, string>> {
  const map = new Map<string, string>()
  if (!existsSync(file)) return map
  const ran = await programs.run('git', ['config', '--file', file, '--null', '--get-regexp', '^includeif\\.gitdir:.*\\.path$'])
  if (ran.code !== 0) return map
  for (const entry of ran.stdout.split('\0')) {
    if (!entry) continue
    const sep = entry.indexOf('\n')
    if (sep < 0) continue
    const key = entry.slice(0, sep)
    const value = entry.slice(sep + 1)
    map.set(key.toLowerCase(), value)
  }
  return map
}

const includeKey = (directory: string): string => `includeIf.gitdir:${directory}.path`

export async function listProfiles(programs: Programs, stateDir: string): Promise<GitProfile[]> {
  const metas = loadMeta(stateDir)
  if (metas.length === 0) return []
  const user = userFile(programs)
  const includes = await readIncludeIfMap(programs, user)
  return Promise.all(metas.map(async (meta): Promise<GitProfile> => {
    const file = configFile(stateDir, meta.id)
    const values = await readFile(programs, file).catch(() => ({}))
    const configured = includes.get(includeKey(meta.directory).toLowerCase())
    const active = configured !== undefined && samePath(configured, file)
    return { ...meta, file, active, values }
  }))
}

export interface SaveProfileInput {
  readonly id: string
  readonly label: string
  readonly directory: string
  readonly values: Values
}

function validateLabel(label: string): string {
  const trimmed = label.trim()
  // eslint-disable-next-line no-control-regex
  if (trimmed === '' || trimmed.length > 80 || /[\u0000-\u001F\u007F]/u.test(trimmed)) {
    throw new RefusedError('Profile label must be 1 to 80 characters on one line.')
  }
  return trimmed
}

export async function saveProfile(programs: Programs, stateDir: string, input: SaveProfileInput): Promise<GitProfile[]> {
  if (!isProfileId(input.id)) throw new RefusedError('Profile id must use lowercase letters, digits, and hyphens.')
  const label = validateLabel(input.label)
  const directory = normalizeProfileDir(input.directory)
  if (directory === undefined) throw new RefusedError('Directory must start with ~/, /, or a drive letter (e.g. ~/work/).')

  const entries = Object.entries(input.values).filter((entry): entry is [Key, string] =>
    (KEYS as readonly string[]).includes(entry[0]) && typeof entry[1] === 'string' && entry[1] !== '',
  )
  for (const [key, value] of entries) {
    const wrong = wrongValue(key, value)
    if (wrong !== undefined) throw new RefusedError(`${key}: ${wrong}`)
  }

  const metas = loadMeta(stateDir)
  const duplicateDir = metas.find(other => other.id !== input.id && other.directory === directory)
  if (duplicateDir !== undefined) throw new RefusedError(`Profile "${duplicateDir.label}" already matches ${directory}.`)

  const file = configFile(stateDir, input.id)
  const previous = metas.find(entry => entry.id === input.id)
  const user = userFile(programs)

  // Group keys by section so Git reads a tidy file.
  const grouped = new Map<string, string[]>()
  for (const [key, value] of entries) {
    const dot = key.indexOf('.')
    const section = key.slice(0, dot)
    const option = key.slice(dot + 1)
    const list = grouped.get(section) ?? []
    list.push(`\t${option} = ${value}`)
    grouped.set(section, list)
  }
  const content = entries.length === 0
    ? '# Managed by bundsh Settings > Git\n'
    : `# Managed by bundsh Settings > Git\n${[...grouped].map(([section, opts]) => `[${section}]\n${opts.join('\n')}`).join('\n')}\n`
  atomicWrite(file, content)

  mkdirSync(dirname(user), { recursive: true })
  // Remove old includeIf if directory changed.
  if (previous && previous.directory !== directory) {
    const oldKey = includeKey(previous.directory)
    await programs.run('git', ['config', '--file', user, '--unset-all', oldKey])
  }
  const targetPath = file.replaceAll('\\', '/')
  const setRan = await programs.run('git', ['config', '--file', user, '--replace-all', includeKey(directory), targetPath])
  if (setRan.code !== 0) throw new RefusedError(`Git did not save includeIf rule: ${said(setRan)}`)

  const next: ProfileMeta[] = previous
    ? metas.map(entry => entry.id === input.id ? { id: input.id, label, directory } : entry)
    : [...metas, { id: input.id, label, directory }]
  saveMeta(stateDir, next)
  return listProfiles(programs, stateDir)
}

export async function deleteProfile(programs: Programs, stateDir: string, id: string): Promise<GitProfile[]> {
  if (!isProfileId(id)) throw new RefusedError('Unknown profile.')
  const metas = loadMeta(stateDir)
  const target = metas.find(entry => entry.id === id)
  if (!target) throw new RefusedError('Profile not found.')

  const user = userFile(programs)
  const file = configFile(stateDir, id)
  if (existsSync(user)) {
    const includes = await readIncludeIfMap(programs, user)
    const configured = includes.get(includeKey(target.directory).toLowerCase())
    if (configured !== undefined && samePath(configured, file)) {
      await programs.run('git', ['config', '--file', user, '--unset-all', includeKey(target.directory)])
    }
  }
  rmSync(file, { force: true })
  saveMeta(stateDir, metas.filter(entry => entry.id !== id))
  return listProfiles(programs, stateDir)
}
