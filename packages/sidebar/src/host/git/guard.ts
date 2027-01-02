/**
 * How every Git command of this plugin starts. A repository's own configuration can name programs for Git to run
 * (filters, monitors, hooks, diff drivers, credential helpers), and an agent that may only write to the workspace can
 * change that configuration. Git would then start those programs as the user, outside the agent's sandbox.
 *
 * So a command that reads runs with all of that switched off, and one that writes stops where switching it off would
 * give another result than Git in a terminal. As a second line of defense, for what a configuration change between
 * our check and the command or a future Git feature could still start, both run in the engine's sandbox: reads may
 * write nothing, and writes only to the repository.
 *
 * The same agent can also make a folder point at another repository of the user. A write stops there too.
 *
 * Hooks are the exception: those that check a commit or a push run after the user allowed exactly these files, in the
 * same sandbox and without the keys and tokens in the environment. See `hooks.ts`.
 */
import type { GitHooks } from '../../shared/review-types.ts'
import type { HookApprovals } from './hooks.ts'
import type { SandboxExecutionPolicy, SandboxPolicy } from '@deepseek-ai/dsh-sandbox'
import { execFile } from 'node:child_process'
import { constants } from 'node:fs'
import { access, lstat, readFile, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { scrubbedParentEnv } from '@deepseek-ai/dsh-subprocess'
import { trustedPath } from '../trusted-path.ts'
import { resolveMsysDrivePath } from '../session-path.ts'
import { readHooks } from './hooks.ts'
import { findGit } from './installed.ts'

/** The parts of the engine's sandbox used here. */
export interface GitSandbox {
  confine: (argv: readonly string[], policy: SandboxPolicy) => Promise<{ argv: string[] }>
  /** What the user set for the whole installation. Only full access turns the sandbox off, never one session's mode. */
  policy?: () => SandboxExecutionPolicy
}

let sandbox: GitSandbox | undefined

/** Set the sandbox that Git runs in. Without one, no Git command starts. */
export function useSandbox(provider: GitSandbox | undefined): void {
  sandbox = provider
}

let approvals: HookApprovals | undefined

/** Set where the approvals of hooks are kept. Without it, no hook is allowed. */
export function useHookApprovals(store: HookApprovals | undefined): void {
  approvals = store
}

export class GitRefusedError extends Error {}

/** The user can still allow the hooks that made a command stop. */
export class GitHooksError extends GitRefusedError {}

export interface GitLaunch {
  command: string
  args: string[]
  env: NodeJS.ProcessEnv
}

/** Commands that only look at refs and objects, so no filter, hook or monitor is involved. */
const PLAIN = new Set(['rev-parse', 'symbolic-ref', 'for-each-ref', 'remote', 'worktree', 'tag', 'shortlog', 'config', 'log', 'show', 'ls-files', 'merge-base'])
const READS = new Set([...PLAIN, 'status', 'diff', 'blame'])

const NO_DIFF_PROGRAMS = ['--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty']
/** `dirty`: to look for changes in a submodule, Git runs there, with the configuration of that repository. */
const FLAGS: Record<string, readonly string[]> = {
  status: ['--ignore-submodules=dirty'],
  diff: NO_DIFF_PROGRAMS,
  log: NO_DIFF_PROGRAMS,
  show: NO_DIFF_PROGRAMS,
  blame: ['--no-textconv'],
}

const FIXED = [
  'core.fsmonitor=false',
  'core.hooksPath=/dev/null',
  'log.showSignature=false',
  'diff.ignoreSubmodules=dirty',
  // `diff` would run `git diff` in the submodule.
  'diff.submodule=short',
  'submodule.recurse=false',
  'fetch.recurseSubmodules=false',
  'push.recurseSubmodules=no',
  'maintenance.auto=false',
  'gc.auto=0',
  'pull.rebase=false',
  'sequence.editor=:',
]

/** Variables that would point Git at another repository or add configuration. */
const CLEARED = [
  'GIT_DIR', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_INDEX_FILE', 'GIT_OBJECT_DIRECTORY',
  'GIT_ALTERNATE_OBJECT_DIRECTORIES', 'GIT_CONFIG', 'GIT_CONFIG_PARAMETERS', 'GIT_CONFIG_COUNT',
  'GIT_CEILING_DIRECTORIES', 'GIT_PREFIX', 'GIT_SHALLOW_FILE', 'GIT_GRAFT_FILE', 'GIT_REPLACE_REF_BASE',
  'GIT_ATTR_SOURCE', 'GIT_EXTERNAL_DIFF',
]

/**
 * Keys of the repository that name a program, by what a command does. The name in the middle may be empty (`.*`).
 * Git LFS lowercases its keys, so for those the case does not matter.
 */
const CONTENT = /^(?:filter\..*\.(?:clean|smudge|process)|merge\..*\.driver)$/su
const LFS_EXTENSION = /^lfs\.extension\..*\.(?:clean|smudge)$/isu
const LFS_TRANSFER = /^lfs\.customtransfer\..*\.(?:path|args)$/isu
const COMMIT = /^(?:gpg\.(?:.*\.)?(?:program|defaultkeycommand)|trailer\..*\.(?:cmd|command))$/su
const NETWORK = /^(?:core\.(?:sshcommand|gitproxy|askpass|alternaterefscommand)|credential\.(?:.*\.)?helper|remote\..*\.(?:vcs|uploadpack|receivepack)|protocol\.(?:.*\.)?allow)$/su
/** What makes a clone partial, so that Git fetches missing files whenever a command needs them. */
const PARTIAL = /^(?:remote\..*\.(?:promisor|partialclonefilter)|extensions\.partialclone)$/su
const STORE = [CONTENT, LFS_EXTENSION]
const CHECK_OUT = [...STORE, LFS_TRANSFER]
const COMMIT_HOOKS = ['pre-commit', 'prepare-commit-msg', 'commit-msg']

/** What makes a write stop. A command that is not listed here is refused, so that a new one gets a decision. */
const WRITES: Record<string, { keys: readonly RegExp[], hooks: readonly string[] }> = {
  'init': { keys: [], hooks: [] },
  'add': { keys: STORE, hooks: [] },
  'update-index': { keys: STORE, hooks: [] },
  'reset': { keys: STORE, hooks: [] },
  // Also used to write files, so it gets the stricter keys.
  'apply': { keys: CHECK_OUT, hooks: [] },
  'checkout': { keys: CHECK_OUT, hooks: [] },
  'switch': { keys: CHECK_OUT, hooks: [] },
  'commit': { keys: [...STORE, COMMIT], hooks: COMMIT_HOOKS },
  'revert': { keys: [...CHECK_OUT, COMMIT], hooks: COMMIT_HOOKS },
  'cherry-pick': { keys: [...CHECK_OUT, COMMIT], hooks: COMMIT_HOOKS },
  // `pre-push` is also how Git LFS uploads, so a push without it would publish pointers to files nobody has.
  'push': { keys: [COMMIT, NETWORK], hooks: ['pre-push'] },
  'fetch': { keys: [NETWORK], hooks: [] },
  'branch': { keys: [], hooks: [] },
  'stash': { keys: CHECK_OUT, hooks: [] },
  // Adding one writes files in a second step. Removing one first looks for changes, which runs the filters.
  'worktree': { keys: CHECK_OUT, hooks: [] },
  // Only to give one up, see `aborts`.
  'merge': { keys: [...CHECK_OUT, COMMIT], hooks: ['pre-merge-commit', ...COMMIT_HOOKS] },
  'pull': { keys: [...CHECK_OUT, COMMIT, NETWORK], hooks: ['pre-merge-commit', ...COMMIT_HOOKS] },
}

/** Whether a command only reads. `worktree` is the one that does both. */
function onlyReads(args: readonly string[], at: number): boolean {
  const command = args[at] ?? ''
  return READS.has(command) && (command !== 'worktree' || args[at + 1] === 'list')
}

/** Whether a command changes the repository, so that killing it can leave a lock behind. */
export function writesRepository(args: readonly string[]): boolean {
  const at = args.findIndex(argument => !argument.startsWith('-'))
  return Object.hasOwn(WRITES, args[at] ?? '') && !onlyReads(args, at)
}

interface Setting { key: string, value: string, own: boolean }

function prefix(cwd: string, overrides: readonly string[]): string[] {
  return ['-C', cwd, '--no-pager', '--no-optional-locks', ...overrides.flatMap(override => ['-c', override])]
}

function environment(cwd: string, base: NodeJS.ProcessEnv = process.env, safePath?: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...base }
  for (const name of CLEARED) delete env[name]
  return {
    ...env,
    PATH: safePath ?? trustedPath(cwd),
    // Stable output, so that messages can be parsed.
    LC_ALL: 'C',
    GIT_OPTIONAL_LOCKS: '0',
    GIT_TERMINAL_PROMPT: '0',
    // `:` is the one editor that Git does not start.
    GIT_EDITOR: ':',
    GIT_SEQUENCE_EDITOR: ':',
  }
}

async function confined(argv: readonly string[], policy: SandboxPolicy, env: NodeJS.ProcessEnv): Promise<GitLaunch> {
  if (sandbox === undefined)
    throw new GitRefusedError('The sandbox is not ready, so Git was not started')
  const [command, ...args] = sandbox.policy?.().mode === 'danger-full-access'
    ? argv
    : (await sandbox.confine(argv, policy)).argv
  return { command: command as string, args, env }
}

/** Run a command that only reads the repository's setup. */
async function ask(git: string, cwd: string, args: readonly string[], env: NodeJS.ProcessEnv, overrides = FIXED): Promise<string> {
  const launch = await confined([git, ...prefix(cwd, overrides), ...args], { mode: 'read-only', workspaceRoot: cwd }, env)
  return new Promise((resolvePromise, reject) => {
    execFile(launch.command, launch.args, { env: launch.env, timeout: 10_000, maxBuffer: 8 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      if (error)
        reject(new GitRefusedError(stderr.trim() || error.message))
      else resolvePromise(stdout)
    })
  })
}

/** Every setting that applies, with whether it comes from the repository or from the user. */
async function settings(git: string, cwd: string, env: NodeJS.ProcessEnv): Promise<Setting[]> {
  const fields = (await ask(git, cwd, ['config', '--show-scope', '--null', '--includes', '--list'], env)).split('\0')
  if (fields.pop() !== '' || fields.length % 2 !== 0)
    throw new GitRefusedError('Git listed its settings in a form that is not known, so it was not started')
  const found: Setting[] = []
  for (let index = 0; index < fields.length; index += 2) {
    const scope = fields[index] as string
    const entry = fields[index + 1] as string
    const end = entry.indexOf('\n')
    if (scope !== 'command')
      found.push({ key: end < 0 ? entry : entry.slice(0, end), value: end < 0 ? '' : entry.slice(end + 1), own: scope !== 'global' && scope !== 'system' })
  }
  return found
}

function refuse(what: string, command: string): never {
  throw new GitRefusedError(`This repository ${what}, which the sidebar does not run. Use git ${command} in a terminal instead.`)
}

/** `-c` overrides that switch off what the settings name. */
function switchedOff(found: readonly Setting[]): string[] {
  const off = new Set<string>()
  // Git LFS would run the extensions that the repository adds to it.
  const extended = found.some(({ key, own }) => own && LFS_EXTENSION.test(key))
  for (const { key, own } of found) {
    // Git LFS and the like, set up by the user for all repositories, otherwise stay on.
    const filter = own || extended ? /^(filter\..*)\.(?:clean|smudge|process|required)$/su.exec(key)?.[1] : undefined
    const hook = /^(hook\..*)\.(?:command|event)$/su.exec(key)?.[1]
    for (const name of [filter, hook]) {
      // Git ends the key of `-c` at the first `=`, so such a name would switch off nothing.
      if (name !== undefined && /[=\n\uFFFD]/u.test(name))
        throw new GitRefusedError(`Git was not started: the setting ${JSON.stringify(name)} of this repository cannot be switched off`)
    }
    if (filter !== undefined)
      for (const part of ['clean=', 'smudge=', 'process=', 'required=false']) off.add(`${filter}.${part}`)
    if (hook !== undefined)
      off.add(`${hook}.enabled=false`)
  }
  return [...off]
}

/**
 * `-c` overrides that put the user's own connection programs in the place of the repository's. Git itself does not
 * connect in the commands that get these, but Git LFS does, to download the files of another commit.
 */
function ownConnection(found: readonly Setting[]): string[] {
  const planted = (pattern: RegExp): boolean => found.some(({ key, own }) => own && pattern.test(key))
  const mine = (key: string, fallback: string): string => found.findLast(entry => !entry.own && entry.key === key)?.value ?? fallback
  const overrides: string[] = []
  if (planted(/^core\.sshcommand$/u))
    overrides.push(`core.sshCommand=${mine('core.sshcommand', 'ssh')}`)
  if (planted(/^core\.askpass$/u))
    overrides.push(`core.askPass=${mine('core.askpass', '')}`)
  const helper = /^credential\.(?:.*\.)?helper$/su
  if (planted(helper)) {
    // An empty helper drops all before it. A key with `=` cannot be passed on, so that helper stays off.
    overrides.push('credential.helper=')
    for (const { key, value, own } of found)
      if (!own && helper.test(key) && !key.includes('=')) overrides.push(`${key}=${value}`)
  }
  return overrides
}

/** Where Git looks for hooks. Without our own core.hooksPath, which would be the answer. `rev-parse` runs no hook. */
async function hooksFolder(git: string, cwd: string, env: NodeJS.ProcessEnv): Promise<string> {
  // Only the line break that Git adds, because a name may end with a space.
  const reported = (await ask(git, cwd, ['rev-parse', '--git-path', 'hooks'], env, ['core.fsmonitor=false'])).replace(/\r?\n$/u, '')
  return resolve(cwd, resolveMsysDrivePath(reported))
}

/** The first hook that a command would start. `folder` is missing for one that the configuration defines. */
async function hookOf(git: string, cwd: string, env: NodeJS.ProcessEnv, names: readonly string[], found: readonly Setting[]): Promise<{ name: string, folder?: string } | undefined> {
  if (names.length === 0)
    return undefined
  const configured = found.find(({ key, value }) => /^hook\..*\.event$/su.test(key) && names.includes(value))
  if (configured !== undefined)
    return { name: configured.value }
  const folder = await hooksFolder(git, cwd, env)
  for (const name of names) {
    const usable = await access(join(folder, name), process.platform === 'win32' ? constants.F_OK : constants.X_OK).then(() => true, () => false)
    if (usable)
      return { name, folder }
  }
  return undefined
}

async function gitFor(cwd: string, safePath?: string): Promise<string> {
  const found = await findGit(cwd, undefined, safePath)
  if ('git' in found)
    return found.git
  const { version } = found.problem
  throw new GitRefusedError(version === undefined ? 'Git is not installed' : `Git ${version} is too old`)
}

/** The hooks of a repository, for the user to look at. */
export async function repositoryHooks(cwd: string): Promise<GitHooks> {
  const safePath = trustedPath(cwd)
  const git = await gitFor(cwd, safePath)
  const hooks = await readHooks(cwd, await hooksFolder(git, cwd, environment(cwd, process.env, safePath)))
  const { folder, files, fingerprint } = hooks
  return { folder, files, fingerprint, allowed: approvals?.has(hooks) ?? false, confined: sandbox?.policy?.().mode !== 'danger-full-access' }
}

/** Allow the hooks that the user saw. */
export async function allowHooks(cwd: string, fingerprint: string): Promise<void> {
  const safePath = trustedPath(cwd)
  const git = await gitFor(cwd, safePath)
  if (approvals === undefined)
    throw new GitRefusedError('Hooks cannot be allowed now')
  const hooks = await readHooks(cwd, await hooksFolder(git, cwd, environment(cwd, process.env, safePath)))
  if (hooks.fingerprint !== fingerprint)
    throw new GitRefusedError('The hooks changed after you opened them, so they were not allowed. Look at them again.')
  approvals.allow(hooks)
}

export async function forgetHooks(cwd: string): Promise<void> {
  approvals?.forget(await realpath(cwd))
}

export function inside(parent: string, child: string): boolean {
  const between = relative(parent, child)
  return between === '' || (between !== '..' && !between.startsWith(`..${sep}`) && !isAbsolute(between))
}

/** Where the files and the Git directory of a repository really are. `common` differs from `own` in a linked worktree. */
interface Layout { files: string, own: string, common: string }

async function layoutOf(git: string, cwd: string, env: NodeJS.ProcessEnv): Promise<Layout> {
  const lines = (await ask(git, cwd, ['rev-parse', '--show-toplevel', '--git-dir', '--git-common-dir'], env)).trim().split(/\r?\n/)
  const [files, own, common] = await Promise.all([0, 1, 2].map(index => realpath(resolve(cwd, resolveMsysDrivePath(lines[index] ?? '')))))
  return { files: files as string, own: own as string, common: common as string }
}

/**
 * Whether the Git directory belongs to this folder. A `.git` file or link, `commondir` and `core.worktree` can each name
 * a repository or folder elsewhere, and all of them are in the workspace, where an agent may write. So a Git directory
 * that is not simply in the folder must itself name the folder, as Git makes it do for a linked worktree and a submodule.
 */
async function belongs(cwd: string, { files, own, common }: Layout, found: readonly Setting[]): Promise<boolean> {
  // Every write starts at the top. A folder above would be one that `core.worktree` names.
  if (files !== await realpath(cwd))
    return false
  const entry = join(files, '.git')
  if (own !== common) {
    const back = resolve(own, (await readFile(join(own, 'gitdir'), 'utf8').catch(() => '')).trim())
    return dirname(own) === join(common, 'worktrees') && basename(back) === '.git' && await realpath(dirname(back)).catch(() => '') === files
  }
  if (own === entry && (await lstat(entry)).isDirectory())
    return true
  const named = found.findLast(({ key, own: local }) => local && key === 'core.worktree')?.value
  return named !== undefined && await realpath(resolve(own, named)).catch(() => '') === files
}

/** Whether `other` is a checkout of the repository in `cwd`, which the list of worktrees in `cwd` claims. */
export async function sameRepository(cwd: string, other: string): Promise<boolean> {
  const git = await gitFor(cwd)
  const [here, there] = await Promise.all([cwd, other].map(folder => layoutOf(git, folder, environment(folder))))
  return here?.common === there?.common
}

/** The repository, and the Git directory that a linked worktree or submodule keeps elsewhere. */
async function writable(git: string, cwd: string, env: NodeJS.ProcessEnv, found: readonly Setting[]): Promise<SandboxPolicy> {
  const workspaceRoot = await realpath(cwd)
  const layout = await layoutOf(git, cwd, env)
  if (!await belongs(cwd, layout, found))
    throw new GitRefusedError(`Git was not started: "${cwd}" is set up to use the Git directory "${layout.own}" with the files in "${layout.files}", and that repository does not name this folder as its own. Use Git in a terminal if that is what you want.`)
  const roots = new Set([layout.own, layout.common])
  const outside = [...roots].filter(root => !inside(workspaceRoot, root))
  return { mode: 'workspace-write', workspaceRoot, additionalWritableRoots: outside.filter(root => !outside.some(other => other !== root && inside(other, root))) }
}

/**
 * Prepare one Git command.
 * @param cwd - directory of the repository.
 * @param args - global options, the command and its arguments.
 * @returns what to spawn.
 * @throws {GitRefusedError} when the command would need a program that the repository names.
 */
export async function guardedGit(cwd: string, args: readonly string[]): Promise<GitLaunch> {
  const at = args.findIndex(argument => !argument.startsWith('-'))
  const command = args[at] ?? ''
  const safePath = trustedPath(cwd)
  const git = await gitFor(cwd, safePath)
  let env = environment(cwd, process.env, safePath)
  let hook: Awaited<ReturnType<typeof hookOf>>
  const read = onlyReads(args, at)
  const write = read ? undefined : WRITES[command]
  if (!read && write === undefined)
    throw new GitRefusedError(`git ${command} is not a command of the sidebar`)
  const overrides = [...FIXED, 'color.ui=false', 'core.quotePath=false']
  let found: Setting[] = []
  if (!(read && PLAIN.has(command)) && command !== 'init') {
    found = await settings(git, cwd, env)
    // Git looks for changes in the worktree before it removes it, and settings can apply to that worktree alone.
    if (command === 'worktree' && args[at + 1] === 'remove')
      found.push(...await settings(git, args.at(-1) as string, env))
    if (write !== undefined) {
      const partial = found.some(({ key }) => PARTIAL.test(key))
      const keys = partial ? [...write.keys, NETWORK] : write.keys
      const named = found.find(({ key, own }) => own && keys.some(pattern => pattern.test(key)))
      if (named !== undefined)
        refuse(`sets ${named.key}`, command)
      // Giving up a merge, pick or revert makes no commit. Only as the one argument: `-m --abort` is a message.
      const aborts = args.length === at + 2 && args[at + 1] === '--abort'
      hook = await hookOf(git, cwd, env, aborts ? [] : write.hooks, found)
      if (hook !== undefined && hook.folder === undefined)
        refuse(`sets a ${hook.name} hook in its configuration`, command)
      if (!keys.includes(NETWORK)) {
        overrides.push(...ownConnection(found))
        // In case the repository turns into a partial clone after this check.
        env.GIT_NO_LAZY_FETCH = '1'
      }
    }
    overrides.push(...switchedOff(found))
  }
  // Reading must not go online, which it would in a clone that left objects out.
  if (read)
    env.GIT_NO_LAZY_FETCH = '1'
  // Local `file://` remotes run git-upload-pack/git-receive-pack without our config overrides or hooks.
  const partial = write !== undefined && found.some(({ key }) => PARTIAL.test(key))
  if (command === 'push' || command === 'pull' || command === 'fetch' || partial)
    overrides.push('protocol.file.allow=never')
  const policy: SandboxPolicy = read || command === 'init'
    ? { mode: read ? 'read-only' : 'workspace-write', workspaceRoot: read ? cwd : await realpath(cwd) }
    : await writable(git, cwd, env, found)
  // Last, so that as little time as possible is left to change a file after this look at it.
  if (hook?.folder !== undefined) {
    const hooks = await readHooks(cwd, hook.folder)
    if (approvals?.has(hooks) !== true)
      throw new GitHooksError(`This repository has a ${hook.name} hook that you have not allowed as it is now. Look at it under "Repository hooks" in the menu of the Git tab, or use git ${command} in a terminal.`)
    const { GIT_NO_LAZY_FETCH } = env
    env = { ...environment(cwd, scrubbedParentEnv(), safePath), ...(GIT_NO_LAZY_FETCH === undefined ? {} : { GIT_NO_LAZY_FETCH }) }
    // The last one counts.
    overrides.push(`core.hooksPath=${hooks.folder}`)
  }
  return confined([git, ...prefix(cwd, overrides), ...args.slice(0, at + 1), ...FLAGS[command] ?? [], ...args.slice(at + 1)], policy, env)
}
