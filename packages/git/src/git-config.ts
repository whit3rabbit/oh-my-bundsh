/** Reads and writes the settings of Git, in the user's file or in that of one repository. */
import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { said, type Programs } from './run.ts'
import { KEYS, wrongValue, type Changes, type Key, type Values } from './shared.ts'

export class RefusedError extends Error {}

const real = (path: string): string => existsSync(path) ? realpathSync(path) : path

/** Where `git config --global` writes: the second file only if there is no first one. */
export function userFile({ home, env }: Pick<Programs, 'home' | 'env'>): string {
  if (env.GIT_CONFIG_GLOBAL) return real(env.GIT_CONFIG_GLOBAL)
  const [first, second] = [join(home, '.gitconfig'), join(env.XDG_CONFIG_HOME || join(home, '.config'), 'git/config')]
  return real(!existsSync(first) && existsSync(second) ? second : first)
}

/** The file with the settings of the repository in `folder`. Worktrees share it. It can lie elsewhere, so the page shows it. */
export async function repositoryFile(programs: Programs, folder: string): Promise<string> {
  // Only looks for the repository, and starts no program that it names.
  const ran = await programs.run('git', ['-C', folder, 'rev-parse', '--git-common-dir'])
  if (ran.stderr.includes('not a git repository')) throw new RefusedError(`${folder} is not a Git repository.`)
  if (ran.code !== 0) throw new RefusedError(`Git cannot use the repository in ${folder}: ${said(ran)}`)
  return real(join(resolve(folder, ran.stdout.trim()), 'config'))
}

function parse(text: string): Values {
  const values: Values = {}
  for (const entry of text.split('\0')) {
    const end = entry.indexOf('\n')
    const key = end < 0 ? entry : entry.slice(0, end)
    // The last one wins. A name without a value means yes.
    if ((KEYS as readonly string[]).includes(key)) values[key as Key] = end < 0 ? 'true' : entry.slice(end + 1)
  }
  return values
}

export async function readFile(programs: Programs, file: string): Promise<Values> {
  if (!existsSync(file)) return {}
  const ran = await programs.run('git', ['config', '--file', file, '--null', '--list'])
  if (ran.code !== 0) throw new RefusedError(`Git cannot read ${file}: ${said(ran)}`)
  return parse(ran.stdout)
}

/** What Git uses, in `folder` or outside of every repository. `git config` starts no program that the settings name. */
export async function readEffective(programs: Programs, folder?: string): Promise<Values> {
  const ran = await programs.run('git', [...folder === undefined ? [] : ['-C', folder], 'config', '--includes', '--null', '--list'])
  if (ran.code !== 0) throw new RefusedError(`Git cannot read its settings: ${said(ran)}`)
  return parse(ran.stdout)
}

/**
 * Write what the page showed.
 * @param seen - the values that the page had for the changed settings. If the file says something else now, nothing is written.
 */
export async function write(programs: Programs, file: string, changes: Changes, seen: Values): Promise<void> {
  const entries = Object.entries(changes) as [Key, string | null][]
  const now = await readFile(programs, file)
  for (const [key, value] of entries) {
    const wrong = value === null ? undefined : wrongValue(key, value)
    if (wrong !== undefined) throw new RefusedError(`${key}: ${wrong}`)
    if (now[key] !== seen[key]) throw new RefusedError(`${file} was changed elsewhere, so nothing was saved. Look at the new values, then try again.`)
  }
  if (entries.some(([, value]) => value !== null)) mkdirSync(dirname(file), { recursive: true })
  for (const [key, value] of entries) {
    if (value === null && now[key] === undefined) continue
    const ran = await programs.run('git', ['config', '--file', file, ...value === null ? ['--unset-all', key] : ['--replace-all', key, value]])
    if (ran.code !== 0) throw new RefusedError(`Git did not save ${key}: ${said(ran)}`)
  }
}
