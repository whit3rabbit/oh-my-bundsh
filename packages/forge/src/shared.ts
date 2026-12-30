/** What the engine half and the page both need. */

export const FORGE_NS = 'bundsh-forge'

/** A host name with an optional port, as the engine's providers accept it. */
export const HOST = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*(:\d+)?$/iu

export const PUBLIC = { github: 'github.com', gitlab: 'gitlab.com' } as const

export interface Hosts {
  readonly github: readonly string[]
  readonly gitlab: readonly string[]
}

/** What each provider serves. A host has one provider, or the engine refuses both lists. */
export function served({ github, gitlab }: Hosts): Hosts {
  const clean = (hosts: readonly string[], taken: readonly string[]): string[] =>
    [...new Set(hosts.map(host => host.toLowerCase()))].filter(host => !taken.includes(host))
  const first = clean([PUBLIC.github, ...github], [PUBLIC.gitlab])
  return { github: first, gitlab: clean([PUBLIC.gitlab, ...gitlab], first) }
}

/** Reads what the user typed: names between spaces, commas or lines. An address is cut down to its host. */
export function parseHosts(text: string): { hosts: string[]; wrong: string[] } {
  const names = text.split(/[\s,]+/u).filter(Boolean).map(name => name.replace(/^https?:\/\//iu, '').replace(/\/.*$/u, '').toLowerCase())
  return { hosts: [...new Set(names.filter(name => HOST.test(name)))], wrong: names.filter(name => !HOST.test(name)) }
}
