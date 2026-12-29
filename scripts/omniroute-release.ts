/**
 * Print the release of OmniRoute that the catalog should be made from, as lines for `$GITHUB_OUTPUT`: `tag` and `commit`,
 * or nothing when ours has it already.
 */
import { readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { FILE, isNewer, newestRelease, parseCatalog, REPOSITORY } from './omniroute-file.ts'

async function ask<T>(path: string): Promise<T> {
  // The token only raises GitHub's rate limit, which the runners share.
  const token = process.env.GITHUB_TOKEN
  const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} })
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path} of ${REPOSITORY}`)
  return await response.json() as T
}

const ours = parseCatalog(readFileSync(join(resolve(import.meta.dir, '..'), FILE), 'utf8'))
const tag = newestRelease(await ask('releases?per_page=50'))
const { sha } = await ask<{ sha: string }>(`commits/${tag}`)
if (!/^[0-9a-f]{40}$/u.test(sha)) throw new Error(`GitHub named no commit for ${tag}`)
const { status } = await ask<{ status: string }>(`compare/${ours.commit}...${sha}`)
if (isNewer(status, ours.version, tag)) console.log(`tag=${tag}\ncommit=${sha}`)
console.error(`Ours: ${ours.version} (${ours.commit}). Newest release: ${tag}, which is ${status}.`)
