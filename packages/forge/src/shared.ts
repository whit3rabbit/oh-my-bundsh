/** What the engine half and the page both need. */

export const FORGE_NS = 'bundsh-forge'

/** Which of the programs are installed, plus zero-network local auth hints. */
export const PROGRAMS_ROUTE = '/api/bundsh-forge/programs'
export const PROGRAMS = ['gh', 'glab', 'gt'] as const
export type Installed = Record<(typeof PROGRAMS)[number], boolean>

export interface AuthSummaryEntry {
  readonly kind: 'github' | 'gitlab' | 'gitea'
  readonly host: string
  readonly hasPat: boolean
  readonly login?: string
  readonly envVar?: string
  readonly envAllowed: boolean
}

export interface ProgramsResponse extends Installed {
  readonly authSummary?: readonly AuthSummaryEntry[]
  readonly discoveredGlabHosts?: readonly string[]
}

/** A host name with an optional port, as the engine's providers accept it. */
export const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d+)?$/iu

export const PUBLIC = { github: 'github.com', gitlab: 'gitlab.com', gitea: 'gitea.com' } as const

export interface Hosts {
  readonly github: readonly string[]
  readonly gitlab: readonly string[]
  readonly gitea: readonly string[]
}

/** What each provider serves. A host has one provider, or the engine refuses the later list. */
export function served({ github, gitlab, gitea }: Hosts): Hosts {
  const clean = (hosts: readonly string[], taken: readonly string[]): string[] =>
    [...new Set(hosts.map(host => host.toLowerCase()))].filter(host => !taken.includes(host))
  const first = clean([PUBLIC.github, ...github], [PUBLIC.gitlab, PUBLIC.gitea])
  const second = clean([PUBLIC.gitlab, ...gitlab], [...first, PUBLIC.gitea])
  return { github: first, gitlab: second, gitea: clean([PUBLIC.gitea, ...gitea], [...first, ...second]) }
}

/** Reads what the user typed: names between spaces, commas or lines. An address is cut down to its host. */
export function parseHosts(text: string): { hosts: string[]; wrong: string[] } {
  const names = text.split(/[\s,]+/u).filter(Boolean).map(name => name.replace(/^https?:\/\//iu, '').replace(/\/.*$/u, '').toLowerCase())
  return { hosts: [...new Set(names.filter(name => HOST.test(name)))], wrong: names.filter(name => !HOST.test(name)) }
}
