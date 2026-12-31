/**
 * What a session that works on words of strangers may do: read and change files of its own worktree, and nothing else. No
 * tool here runs a program or goes online. The text asks the model to behave, but only this file makes it.
 *
 * One way out is left: an answer can hold the address of an image, with content of the worktree in it. A browser loads the
 * image when it shows the answer. Only the engine's desktop window blocks that.
 */
import { lstatSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import type { AgentLike, Execution } from './engine.ts'

/** The confinement follows from the id, so it returns whenever the session is opened, also if the log is lost. */
const PREFIX = 'bundsh-inbox-run-'
export const newSessionId = (): string => `${PREFIX}${crypto.randomUUID()}`
export const isRunSession = (id: string): boolean => id.startsWith(PREFIX)

/** Which argument of a tool names a path, or null if it touches no file. Tools that run programs must never be added. */
const TOOLS: Readonly<Record<string, string | null>> = { read: 'file_path', read_image: 'file_path', write: 'file_path', edit: 'file_path', glob: 'path', grep: 'path', todo_write: null }
const MODE = 'workspace-write'

const fold = (path: string): string => path.normalize('NFKC').toUpperCase().toLowerCase().normalize('NFKC')

/**
 * Git's own files. The worktree plugin lets the session write to the whole Git directory of the repository, so that it can
 * commit. Hooks and settings there run programs the next time the user uses Git. Also in the spellings that Windows and
 * macOS take for the same name, including alternate data streams.
 */
const isGits = (path: string): boolean => path.split(/[/\\]/u).some(part => /^(?:\.git|git~\d+)(?:[ .]*|:.*)$/iu.test(fold(part.replace(/\p{Default_Ignorable_Code_Point}/gu, ''))))

const badGlob = (pattern: string): boolean =>
  pattern.includes('\0') || /^[/\\~]/u.test(pattern) || /^[a-z]:/iu.test(pattern)
  || pattern.split(/[/\\]/u).some(part => part === '..' || isGits(part))

/** Where a path leads after all links, also if its last parts do not exist yet. */
function real(path: string): string {
  const missing: string[] = []
  for (let at = path; ; at = dirname(at)) {
    try {
      return join(realpathSync.native(at), ...missing)
    } catch (error) {
      // A link to nowhere exists, but has no real path. Writing to it would make its target, wherever that is.
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT' || dirname(at) === at || lstatSync(at, { throwIfNoEntry: false })) throw error
      missing.unshift(basename(at))
    }
  }
}

/** @param root - the worktree, without links in its path. */
export function isInside(root: string, path: string): boolean {
  // The engine reads `~` as the home folder, and follows a link before the `..` behind it.
  if (path === '' || path.startsWith('~') || path.includes('\0') || path.split(/[/\\]/u).includes('..') || isGits(path)) return false
  try {
    const from = relative(root, real(resolve(root, path)))
    return from !== '..' && !from.startsWith(`..${sep}`) && !isAbsolute(from) && !isGits(from)
  } catch {
    return false
  }
}

export interface Hold {
  /** The worktree. Until there is one, nothing is allowed. */
  root: string | undefined
  /** A file that the session may write now, with its real path. */
  writes(path: string): void
  /** A call that was refused. */
  refused(): void
  /** The session asked for wider permissions. */
  asked(): void
}

/** Why the session may not make this call, or undefined when it may. */
export function denial({ name, arguments: input }: Execution, hold: Hold): string | undefined {
  const args = Object(input) as Record<string, unknown>
  const wanted = args.sandbox_permissions
  if (wanted !== undefined && wanted !== MODE && wanted !== 'read-only') {
    hold.asked()
    return 'This session cannot get wider permissions.'
  }
  const key = Object.hasOwn(TOOLS, name) ? TOOLS[name] : undefined
  let reason: string | undefined
  if (key === undefined) reason = `This session may not use ${name}. It can only read and change files in its worktree.`
  else if (hold.root === undefined) reason = 'This session has no worktree, so it cannot work.'
  else if (key !== null) {
    const path = args[key] ?? (name === 'glob' || name === 'grep' ? '.' : undefined)
    if (typeof path !== 'string' || !isInside(hold.root, path)) reason = `This session may only use files in its worktree, ${hold.root}, and not those of Git.`
    else if (name === 'glob' && typeof args.pattern === 'string' && badGlob(args.pattern)) reason = `This session may only use files in its worktree, ${hold.root}, and not those of Git.`
    else if (name === 'grep' && typeof args.glob === 'string' && badGlob(args.glob.replace(/^!/u, ''))) reason = `This session may only use files in its worktree, ${hold.root}, and not those of Git.`
  }
  if (reason !== undefined) hold.refused()
  else if (hold.root !== undefined && (name === 'write' || name === 'edit')) {
    const target = real(resolve(hold.root, args.file_path as string))
    if (target !== hold.root && !lstatSync(target, { throwIfNoEntry: false })?.isDirectory()) hold.writes(target)
  }
  return reason
}

/** Called before the session gets its first message, and each time it is opened again. */
export function confine(agent: AgentLike, overrideOf: (session: AgentLike['session']) => string | undefined, hold: Hold): void {
  const { ctx, session } = agent
  // The user's default may be full access. Never widen a read-only run back to workspace-write.
  const current = overrideOf(session)
  if (current !== MODE && current !== 'read-only') session.append('sandbox/mode', { mode: MODE, source: 'delegation' })
  // An error here keeps the event out of the session, so the mode stays.
  ctx.on('internal/dispatch', (_mode, name, args) => {
    if (name !== 'session/event') return
    const [changed, event] = args as [unknown, { type: string; data: { mode?: string } }]
    if (changed !== session || event.type !== 'sandbox/mode' || event.data.mode === MODE || event.data.mode === 'read-only') return
    throw new Error('This session works on text of somebody else, so its permissions stay as they are. To go on with wider ones, fork it.')
  }, { global: true })
  ctx.tools.restrict({ allow: Object.keys(TOOLS).filter(name => ctx.tools.getRegistration(name, agent) !== undefined) })
  // Tools that come later, and those with a name that is allowed, pass this too.
  ctx.tools.guard(execution => denial(execution, hold))
}
