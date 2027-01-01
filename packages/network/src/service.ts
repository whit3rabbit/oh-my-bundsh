/**
 * The requests of one session for other plugins, as the service `bundshNetwork`. Plugins may not import each other, so
 * `@bundsh/session-info` asks for it by name and does without it when this plugin is off. It only reads, and it does not
 * make anyone look at the system's list of connections: those that Bun did not report belong to no session.
 */
import type { Audit } from './audit.ts'
import type { Detail, NetworkEvent } from './shared.ts'
import { belongsTo, type Store } from './store.ts'

export interface NetworkService {
  /** What the session and its subagents did, oldest first: what is in memory, and before it what the log has from earlier runs of the engine. */
  events(session: string): Promise<NetworkEvent[]>
  /** Moves when `events` has something new. It starts again with the engine. */
  revision(session: string): number
  /** What is inside a request, masked. Undefined when it is not kept any more. */
  inside(id: number, at: number): Promise<Detail | undefined>
}

/** Of the log. The memory has a limit of its own. */
const MAX_SAVED = 1_000
/** Reading the log means reading its files, so what the sessions looked at last had is kept. */
const MAX_SESSIONS = 8

export interface SessionEvents extends NetworkService {
  /** After the log was deleted. */
  forget(): void
  stop(): void
}

const MAX_REVISIONS = 512

export function sessionEvents(store: Store, audit: Pick<Audit, 'read'>, inside: NetworkService['inside'], startedAt = Date.now()): SessionEvents {
  const revisions = new Map<string, number>()
  const saved = new Map<string, Promise<NetworkEvent[]>>()
  const stop = store.onChange(({ session, parents = [] }) => {
    if (session === undefined) return
    for (const id of [session, ...parents]) {
      const next = (revisions.get(id) ?? 0) + 1
      revisions.delete(id)
      revisions.set(id, next)
      while (revisions.size > MAX_REVISIONS) {
        const oldest = revisions.keys().next().value
        if (oldest === undefined) break
        revisions.delete(oldest)
      }
    }
  })

  /** An earlier run of the engine writes nothing more, so this is read once. */
  function earlier(session: string): Promise<NetworkEvent[]> {
    const known = saved.get(session)
    if (known) return known
    const read = audit.read({ session, before: startedAt, limit: MAX_SAVED })
      // One that was open when the engine stopped ended with it.
      .then(entries => entries.reverse().map(entry => entry.state === 'open' ? { ...entry, state: 'done' as const } : entry))
      .catch(() => {
        saved.delete(session)
        return []
      })
    saved.set(session, read)
    if (saved.size > MAX_SESSIONS) saved.delete(saved.keys().next().value!)
    return read
  }

  return {
    events: async session => [...await earlier(session), ...store.all().filter(event => belongsTo(event, session))],
    revision: session => revisions.get(session) ?? 0,
    inside,
    forget: () => { saved.clear() },
    stop,
  }
}
