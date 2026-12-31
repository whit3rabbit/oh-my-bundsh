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

export const profilesFolder = profilesDir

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

/** The files of each rule. One folder can have several, also some that the user wrote. */
async function readIncludeIfMap(programs: Programs, file: string): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>()
  if (!existsSync(file)) return map
  const ran = await programs.run('git', ['config', '--file', file, '--null', '--get-regexp', '^includeif\\.gitdir:.*\\.path$'])
  if (ran.code !== 0) return map
  for (const entry of ran.stdout.split('\0')) {
    if (!entry) continue
    const sep = entry.indexOf('\n')
    if (sep < 0) continue
    const key = entry.slice(0, sep).toLowerCase()
    map.set(key, [...map.get(key) ?? [], entry.slice(sep + 1)])
  }
  return map
}

const includeKey = (directory: string): string => `includeIf.gitdir:${directory}.path`
/** Matches only our own file, because the user may have a rule for the same folder. */
const only = (file: string): string => `^${file.replaceAll('\\', '/').replaceAll(/[\\^$.*+?()[\]{}|]/gu, '\\$&')}$`

/** Puts our rule at the end of the user's file, where it wins over the settings above it. */
async function include(programs: Programs, user: string, directory: string, file: string): Promise<void> {
  await programs.run('git', ['config', '--file', user, '--unset-all', includeKey(directory), only(file)])
  const ran = await programs.run('git', ['config', '--file', user, '--add', includeKey(directory), file.replaceAll('\\', '/')])
  if (ran.code !== 0) throw new RefusedError(`Git did not save includeIf rule: ${said(ran)}`)
}

/** Git takes the last value. So after a new setting went to the end of the user's file, the rules that are there go below it again. */
export async function keepProfilesLast(programs: Programs, stateDir: string): Promise<void> {
  const user = userFile(programs)
  for (const { directory, file, active } of await listProfiles(programs, stateDir)) if (active) await include(programs, user, directory, file)
}

export async function listProfiles(programs: Programs, stateDir: string): Promise<GitProfile[]> {
  const metas = loadMeta(stateDir)
  if (metas.length === 0) return []
  const user = userFile(programs)
  const includes = await readIncludeIfMap(programs, user)
  return Promise.all(metas.map(async (meta): Promise<GitProfile> => {
    const file = configFile(stateDir, meta.id)
    const values = await readFile(programs, file).catch(() => ({}))
    const active = (includes.get(includeKey(meta.directory).toLowerCase()) ?? []).some(path => samePath(path, file))
    return { ...meta, file, active, values }
  }))
}

export interface SaveProfileInput {
  readonly id: string
  readonly label: string
  readonly directory: string
  readonly values: Values
  /** For a new one, so that it cannot take the place of another with the same id. */
  readonly create?: boolean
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

  if (input.create && metas.some(({ id }) => id === input.id)) throw new RefusedError(`There is already a profile "${input.id}". Choose another label.`)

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
    // Quoted, or Git would take a # for a comment, and a " or \ for a mistake that stops it in the whole folder.
    list.push(`\t${option} = "${value.replaceAll(/[\\"]/gu, '\\$&')}"`)
    grouped.set(section, list)
  }
  const content = entries.length === 0
    ? '# Managed by bundsh Settings > Git\n'
    : `# Managed by bundsh Settings > Git\n${[...grouped].map(([section, opts]) => `[${section}]\n${opts.join('\n')}`).join('\n')}\n`
  atomicWrite(file, content)

  mkdirSync(dirname(user), { recursive: true })
  // Remove old includeIf if directory changed.
  if (previous && previous.directory !== directory) {
    await programs.run('git', ['config', '--file', user, '--unset-all', includeKey(previous.directory), only(file)])
  }
  await include(programs, user, directory, file)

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
  if (existsSync(user)) await programs.run('git', ['config', '--file', user, '--unset-all', includeKey(target.directory), only(file)])
  rmSync(file, { force: true })
  saveMeta(stateDir, metas.filter(entry => entry.id !== id))
  return listProfiles(programs, stateDir)
}
