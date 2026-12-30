/**
 * The few requests that the bot makes, for each kind of host. A commit is made by the host from the content of its files,
 * so no Git runs here that could start a hook or filter of the repository, or use the user's sign-in.
 */
import type { ChangedFile, Thread } from './bot.ts'
import type { Repository } from './requests.ts'
import { fields, list, text, web } from './gitea/read.ts'

/** @throws for every answer but a good one. */
export type Ask = (method: 'GET' | 'POST', path: string, body: object | undefined, signal: AbortSignal) => Promise<unknown>

/** A file of the commit that the run started from. */
export interface Base { readonly text: string; readonly sha: string; readonly mode: string }
export interface From {
  readonly sha: string
  /** The default branch. */
  readonly target: string
  file(path: string, signal: AbortSignal): Promise<Base | undefined>
  /** Only GitHub needs it. */
  readonly tree?: string
}
type Changed = ChangedFile & { readonly old: Base | undefined }

export interface Api {
  who(signal: AbortSignal): Promise<{ login: string; admin: boolean }>
  /** Whether it may change the settings of the repository, or undefined if the host does not say. */
  isAdmin(signal: AbortSignal): Promise<boolean | undefined>
  comment(thread: Thread, body: string, signal: AbortSignal): Promise<string>
  /** @returns undefined if the host has no such commit. */
  base(sha: string, signal: AbortSignal): Promise<From | undefined>
  ahead(target: string, sha: string, signal: AbortSignal): Promise<number>
  /** Makes the branch with one commit. Fails if there is such a branch. */
  push(from: From, branch: string, message: string, files: readonly Changed[], signal: AbortSignal): Promise<void>
  draft(branch: string, target: string, title: string, body: string, signal: AbortSignal): Promise<string>
}

const need = (value: unknown, what: string): string => {
  const found = text(value)
  if (found === null || found === '') throw new Error(`The host sent no ${what}.`)
  return found
}
const statusOf = (error: unknown): number | undefined => (Object(error) as { status?: number }).status
const base64 = (value: string): string => Buffer.from(value).toString('base64')

/** Only text: a run writes nothing else, and nobody could check it. */
function decode(content: unknown, path: string): string {
  try {
    const found = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(Buffer.from(need(content ?? null, 'content'), 'base64'))
    if (!found.includes('\0')) return found
  } catch { /* Said below. */ }
  throw new Error(`${path} is no text on the host, or too large.`)
}

async function orMissing<T>(asked: Promise<T>): Promise<T | undefined> {
  try { return await asked } catch (error) {
    if (statusOf(error) === 404) return undefined
    throw error
  }
}

const NAME = /^(?!\.{1,2}$)[\w.-]+$/u
const pathOf = (path: string): string => path.split('/').map(encodeURIComponent).join('/')

export function apiOf(repository: Repository, ask: Ask): Api {
  const path = `${repository.owner}/${repository.name}`
  if (!path.split('/').every(part => NAME.test(part))) throw new Error('That is not the name of a repository.')
  switch (repository.forge) {
    case 'github': return github(`repos/${path}`, ask)
    case 'gitea': return gitea(`repos/${path}`, ask)
    case 'gitlab': return gitlab(`projects/${encodeURIComponent(path)}`, ask)
    default: throw new Error('This host has no bot.')
  }
}

/** What GitHub and Gitea have in common. */
function shared(root: string, ask: Ask, rights: readonly string[]): Pick<Api, 'who' | 'isAdmin' | 'comment'> & { target(signal: AbortSignal): Promise<string> } {
  const about = async (signal: AbortSignal): Promise<Readonly<Record<string, unknown>>> => fields(await ask('GET', root, undefined, signal))
  return {
    async who(signal) {
      const user = fields(await ask('GET', 'user', undefined, signal))
      return { login: need(user.login, 'account'), admin: user.site_admin === true || user.is_admin === true }
    },
    async isAdmin(signal) {
      const permissions = fields((await about(signal)).permissions)
      const held = rights.map(right => permissions[right])
      return held.includes(true) ? true : held.every(right => right === false) ? false : undefined
    },
    async comment({ number }, body, signal) {
      return web(fields(await ask('POST', `${root}/issues/${number}/comments`, { body }, signal)).html_url) ?? ''
    },
    target: async signal => need((await about(signal)).default_branch, 'default branch'),
  }
}

function github(root: string, ask: Ask): Api {
  const { target, ...common } = shared(root, ask, ['admin', 'maintain'])
  return {
    ...common,
    async base(sha, signal) {
      const commit = await orMissing(ask('GET', `${root}/git/commits/${sha}`, undefined, signal))
      if (commit === undefined) return undefined
      const top = need(fields(fields(commit).tree).sha, 'tree')
      // Folder by folder, since the list of a whole repository can be cut off. Only this tells the mode of a file.
      const folders = new Map<string, Promise<Map<string, { sha: string; mode: string }>>>()
      const open = (tree: string): Promise<Map<string, { sha: string; mode: string }>> => {
        const known = folders.get(tree)
        if (known) return known
        const reading = ask('GET', `${root}/git/trees/${tree}`, undefined, signal).then((answer) => {
          const { tree: entries, truncated } = fields(answer)
          if (truncated === true) throw new Error('A folder of the repository has too many files.')
          return new Map(list(entries).map(entry => [need(entry.path, 'name'), { sha: need(entry.sha, 'id'), mode: need(entry.mode, 'mode') }]))
        })
        folders.set(tree, reading)
        return reading
      }
      return {
        sha, tree: top, target: await target(signal),
        async file(path, stop) {
          let at = { sha: top, mode: '040000' }
          for (const part of path.split('/')) {
            const next = at.mode === '040000' ? (await open(at.sha)).get(part) : undefined
            if (next === undefined) return undefined
            at = next
          }
          if (at.mode !== '100644' && at.mode !== '100755') throw new Error(`${path} is no usual file on the host.`)
          const blob = fields(await ask('GET', `${root}/git/blobs/${at.sha}`, undefined, stop))
          return { ...at, text: blob.size === 0 ? '' : decode(blob.content, path) }
        },
      }
    },
    async ahead(target, sha, signal) {
      return Number(fields(await ask('GET', `${root}/compare/${encodeURIComponent(target)}...${sha}?per_page=1`, undefined, signal)).ahead_by) || 0
    },
    async push(from, branch, message, files, signal) {
      // Nobody sees any of this before the last step makes the branch, which fails if there is one.
      const tree = await ask('POST', `${root}/git/trees`, { base_tree: from.tree, tree: files.map(({ path, after, old }) => ({ path, mode: old?.mode ?? '100644', type: 'blob', content: after })) }, signal)
      const commit = await ask('POST', `${root}/git/commits`, { message, tree: need(fields(tree).sha, 'tree'), parents: [from.sha] }, signal)
      await ask('POST', `${root}/git/refs`, { ref: `refs/heads/${branch}`, sha: need(fields(commit).sha, 'commit') }, signal)
    },
    async draft(head, base, title, body, signal) {
      return web(fields(await ask('POST', `${root}/pulls`, { title, body, head, base, draft: true }, signal)).html_url) ?? ''
    },
  }
}

function gitea(root: string, ask: Ask): Api {
  const { target, ...common } = shared(root, ask, ['admin'])
  return {
    ...common,
    async base(sha, signal) {
      if (await orMissing(ask('GET', `${root}/git/commits/${sha}`, undefined, signal)) === undefined) return undefined
      return {
        sha, target: await target(signal),
        async file(path, stop) {
          const answer = await orMissing(ask('GET', `${root}/contents/${pathOf(path)}?ref=${sha}`, undefined, stop))
          if (answer === undefined) return undefined
          const found = fields(answer)
          if (found.type !== 'file') throw new Error(`${path} is no usual file on the host.`)
          return { sha: need(found.sha, 'id'), mode: '', text: found.size === 0 ? '' : decode(found.content, path) }
        },
      }
    },
    async ahead(target, sha, signal) {
      return Number(fields(await ask('GET', `${root}/compare/${encodeURIComponent(target)}...${sha}`, undefined, signal)).total_commits) || 0
    },
    async push(from, branch, message, files, signal) {
      // Its commits start from a branch, never from a commit, so the branch comes first. This fails if there is one.
      await ask('POST', `${root}/branches`, { new_branch_name: branch, old_ref_name: from.sha }, signal)
      try {
        await ask('POST', `${root}/contents`, {
          branch, message,
          files: files.map(({ path, after, old }) => ({ operation: old ? 'update' : 'create', path, content: base64(after), ...old && { sha: old.sha } })),
        }, signal)
      } catch (error) {
        // Not certain any more: there is a new branch.
        throw new Error(`The branch ${branch} was made, but may be without the changes: ${error instanceof Error ? error.message : String(error)}`)
      }
    },
    async draft(head, base, title, body, signal) {
      return web(fields(await ask('POST', `${root}/pulls`, { title: `WIP: ${title}`, body, head, base }, signal)).html_url) ?? ''
    },
  }
}

/** From this level on, somebody can change the protection of branches. */
const MAINTAINER = 40

function gitlab(root: string, ask: Ask): Api {
  const about = async (signal: AbortSignal): Promise<Readonly<Record<string, unknown>>> => fields(await ask('GET', root, undefined, signal))
  return {
    async who(signal) {
      const user = fields(await ask('GET', 'user', undefined, signal))
      return { login: need(user.username, 'account'), admin: user.is_admin === true }
    },
    async isAdmin(signal) {
      // `permissions` of the project leaves out groups that were invited. This is the level that GitLab enforces, from all
      // of them. An account finds itself here if it is a member in any way, so "not found" is no answer to trust.
      const id = Number(fields(await ask('GET', 'user', undefined, signal)).id)
      if (!Number.isSafeInteger(id)) return undefined
      const member = await orMissing(ask('GET', `${root}/members/all/${id}`, undefined, signal))
      const { id: found, access_level: level } = fields(member)
      return found === id && typeof level === 'number' ? level >= MAINTAINER : undefined
    },
    async comment({ number, request }, body, signal) {
      const kind = request ? 'merge_requests' : 'issues'
      const { id } = fields(await ask('POST', `${root}/${kind}/${number}/notes`, { body }, signal))
      const page = web((fields(await ask('GET', `${root}/${kind}/${number}`, undefined, signal).catch(() => ({})))).web_url)
      return page === null ? '' : `${page}#note_${Number(id)}`
    },
    async base(sha, signal) {
      if (await orMissing(ask('GET', `${root}/repository/commits/${sha}`, undefined, signal)) === undefined) return undefined
      return {
        sha, target: need((await about(signal)).default_branch, 'default branch'),
        async file(path, stop) {
          const answer = await orMissing(ask('GET', `${root}/repository/files/${encodeURIComponent(path)}?ref=${sha}`, undefined, stop))
          if (answer === undefined) return undefined
          const found = fields(answer)
          return { sha: need(found.blob_id, 'id'), mode: '', text: found.size === 0 ? '' : decode(found.content, path) }
        },
      }
    },
    async ahead(target, sha, signal) {
      return list(fields(await ask('GET', `${root}/repository/compare?from=${encodeURIComponent(target)}&to=${sha}`, undefined, signal)).commits).length
    },
    async push(from, branch, message, files, signal) {
      // One step. Without `force`, it fails if there is such a branch.
      await ask('POST', `${root}/repository/commits`, {
        branch, start_sha: from.sha, commit_message: message,
        actions: files.map(({ path, after, old }) => ({ action: old ? 'update' : 'create', file_path: path, content: base64(after), encoding: 'base64' })),
      }, signal)
    },
    async draft(source, target, title, body, signal) {
      return web(fields(await ask('POST', `${root}/merge_requests`, { source_branch: source, target_branch: target, title: `Draft: ${title}`, description: body }, signal)).web_url) ?? ''
    },
  }
}
