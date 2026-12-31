/** Addresses of Gitea and Forgejo, and the checks on names before they go into a request. */
import type { ChangeRequestRef, ForgeRepository } from '@deepseek-ai/dsh-experimental-forge/types'

const isName = (value: string): boolean => /^[\w.-]+$/u.test(value) && value !== '.' && value !== '..'

function repository(host: string, path: string): ForgeRepository | undefined {
  const [owner = '', name = '', ...rest] = path.split('/')
  return rest.length === 0 && isName(owner) && isName(name) ? { forge: 'gitea', host: host.toLowerCase(), owner, name } : undefined
}

/** Reads `https://host/owner/name`, `ssh://git@host:22/owner/name` and `git@host:owner/name`, also with `.git`. The port of SSH is not the server's. */
export function repositoryOf(remote: string): ForgeRepository | undefined {
  const url = remote.trim()
  const [, host, path] = /^https?:\/\/(?:[^@/]+@)?([^/:]+(?::\d+)?)\/(.+)$/iu.exec(url)
    ?? /^(?:ssh|git):\/\/(?:[^@/]+@)?([^/:]+)(?::\d+)?\/(.+)$/iu.exec(url)
    ?? /^(?:[^@/:]+@)?([^/:]+):(?!\/\/)\/?(.+)$/u.exec(url) ?? []
  return host === undefined ? undefined : repository(host, path!.replace(/\/+$/u, '').replace(/\.git$/iu, ''))
}

export function requestOf(address: string): ChangeRequestRef | undefined {
  const [, host, path, digits] = /^https?:\/\/([^/?#]+)\/([^/?#]+\/[^/?#]+)\/pulls\/([1-9]\d*)(?:[/?#].*)?$/iu.exec(address.trim()) ?? []
  const found = host === undefined ? undefined : repository(host, path!)
  return found && Number.isSafeInteger(Number(digits)) ? { repository: found, number: Number(digits) } : undefined
}

export const webUrl = ({ host, owner, name }: ForgeRepository): string => `https://${host}/${owner}/${name}`
export const requestUrl = ({ repository, number }: ChangeRequestRef): string => `${webUrl(repository)}/pulls/${number}`

/** @throws if a name could make the request mean something else. */
export function apiPath({ owner, name }: ForgeRepository): string {
  if (!isName(owner) || !isName(name)) throw new Error(`not a repository: ${JSON.stringify(`${owner}/${name}`)}`)
  return `repos/${owner}/${name}`
}

/** @throws as `apiPath()` does. */
export function requestPath({ repository, number }: ChangeRequestRef): string {
  if (!Number.isSafeInteger(number) || number <= 0) throw new Error(`not a pull request: ${number}`)
  return `${apiPath(repository)}/pulls/${number}`
}

/** The whole name of a commit, in a repository with SHA-1 or SHA-256. */
export const isCommit = (value: string): boolean => /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u.test(value)

/** @throws if the path leaves the repository. */
export function filePath(path: string): string {
  const parts = path.split('/')
  if (parts.some(part => part === '' || part === '.' || part === '..')) throw new Error(`not a file of the repository: ${JSON.stringify(path)}`)
  return parts.map(encodeURIComponent).join('/')
}
