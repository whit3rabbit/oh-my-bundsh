/**
 * Durable backups of unsaved editor drafts.
 *
 * Why this exists: the two host-owned paths that can take an editor tab away
 * without asking are not interceptable with a confirmation.
 *
 * - The native right column's tab strip (its × / middle click / context menu /
 *   page.close) runs `ctx.sidebarRight.registerCloseHandler` before removing
 *   the record, but that hook is a synchronous CLEANUP callback
 *   ("Failure preserves the tab"), not a confirmation channel: vetoing means
 *   throwing, which the host logs as "Sidebar tab close failed:" and which
 *   escapes from `replaceTab` and the public `close()` callers. It may flush a
 *   draft, never ask.
 * - The Desktop shell quits on its own (Electron main intercepts `before-quit`
 *   and the page receives no cancellable quit event), so Cmd+Q cannot show a
 *   page-level prompt either.
 *
 * The remaining protection is to keep the draft somewhere that survives both,
 * keyed by `sessionId::path`, and to offer it back when the same file is
 * opened again (TextEditor shows the restore prompt).
 *
 * Where a draft is:
 * - localStorage, if it is small and there is room. A write there is done when
 *   the call returns, so it also survives a quit in the same moment. But the
 *   quota is about 5 million characters for the whole page, the engine's own
 *   settings included, so our share has limits, and a file that can be edited
 *   may not fit at all.
 * - IndexedDB otherwise. Its writes end later, so until then the draft is also
 *   in {@link Shared.kept}, where a file opened again finds it.
 * - Only in `kept`, if both refuse. The editor then says that there is no
 *   backup, and the page asks before it unloads.
 *
 * Rules:
 * - No draft is ever dropped for another one, or for its size.
 * - Each copy has the time it was written and the newest one counts, so a copy
 *   that is about to be replaced can stay until the new one is safe.
 * - Writing is a single trailing throttle armed only by an edit and disarmed
 *   by the flush; idle tabs hold no timer and no polling is added.
 * - A draft is deleted the moment it stops being unsaved (save, or a confirmed
 *   discard).
 */

/** localStorage prefix; every key under it is one of our drafts. */
const STORAGE_PREFIX = 'bundsh-sidebar:draft:'

/** How many drafts localStorage takes; more go to IndexedDB. */
export const DRAFT_BACKUP_LIMIT = 8

/** Longest draft for localStorage, in characters. */
export const DRAFT_BACKUP_CHARS = 200_000

/** Total characters of all drafts in localStorage. */
export const DRAFT_BACKUP_TOTAL_CHARS = 600_000

/** Delay after an edit before the draft is written. */
export const DRAFT_BACKUP_THROTTLE_MS = 1000

/** How long opening a file waits for a browser that does not answer. */
const LOAD_TIMEOUT_MS = 3000

/** The database and its only object store. */
const DATABASE = 'bundsh-sidebar'
const DRAFTS = 'drafts'

/** What one stored entry carries. */
interface StoredDraft {
  text: string
  /** Write time: of two copies, the newer one counts. */
  savedAt: number
  /**
   * The file's mtime the draft was typed against (the editor's save baseline).
   *  Absent when the editor had none, and on entries from before this field.
   */
  baseMtimeMs?: number
}

/** One mounted editor's live readers (see {@link registerDraftSource}). */
interface DraftSource {
  read: () => string | null
  readBase: (() => number | null) | undefined
}

/** A draft that is not in localStorage. */
interface KeptDraft {
  draft: StoredDraft
  /** `loaded` was read from IndexedDB for an editor that is about to open. */
  state: 'writing' | 'stored' | 'failed' | 'loaded'
}

interface Shared {
  /**
   * One mounted editor's live text reader, keyed by `sessionId::path`.
   * Reading at flush time (rather than per keystroke) keeps the backup free of
   * the O(document) stringification the editor deliberately avoids on every key.
   */
  sources: Map<string, DraftSource>
  /** Keys whose draft changed since the last write. */
  pending: Set<string>
  timer: ReturnType<typeof setTimeout> | null
  kept: Map<string, KeptDraft>
  listeners: Set<() => void>
  database: Promise<IDBDatabase> | null
}

/**
 * The editor is a file of its own (chunks/editor.tsx), with its own copy of
 * this module. The close handler and the unload guard are in the main one and
 * must reach the same drafts, so the state belongs to the page.
 */
const SHARED_KEY = Symbol.for('@bundsh/sidebar.draft-backups')
const shared: Shared = (globalThis as { [SHARED_KEY]?: Shared })[SHARED_KEY] ??= {
  sources: new Map(),
  pending: new Set(),
  timer: null,
  kept: new Map(),
  listeners: new Set(),
  database: null,
}
const { sources, pending, kept, listeners } = shared

/** The map/storage key of one draft: ids and paths only mean something in a session. */
function keyOf(sessionId: string, path: string): string {
  return `${sessionId}::${path}`
}

/** localStorage, when this runtime has it (specs, SSR). */
function storage(): Storage | undefined {
  try {
    return typeof localStorage === 'undefined'
      ? undefined
      : localStorage
  }
  catch {
    return undefined
  }
}

/** One stored value, or undefined when it is malformed. */
function parseDraft(value: unknown): StoredDraft | undefined {
  if (typeof value !== 'object' || value === null)
    return undefined
  const { text, savedAt, baseMtimeMs } = value as { text?: unknown, savedAt?: unknown, baseMtimeMs?: unknown }
  if (typeof text !== 'string' || typeof savedAt !== 'number')
    return undefined
  return typeof baseMtimeMs === 'number'
    ? { text, savedAt, baseMtimeMs }
    : { text, savedAt }
}

/** One entry of localStorage; malformed values are treated as absent. */
function readStored(key: string): StoredDraft | undefined {
  try {
    const raw = storage()?.getItem(STORAGE_PREFIX + key)
    return typeof raw === 'string'
      ? parseDraft(JSON.parse(raw))
      : undefined
  }
  catch {
    return undefined
  }
}

/** The newest copy of one draft that can be read at once. */
function newest(key: string): StoredDraft | undefined {
  const stored = readStored(key)
  const other = kept.get(key)?.draft
  return stored === undefined || (other !== undefined && other.savedAt >= stored.savedAt)
    ? other
    : stored
}

const lastWritten = new Map<string, StoredDraft>()

/** Put one draft into localStorage, if our share of it has room. */
function writeStored(key: string, draft: StoredDraft): boolean {
  const store = storage()
  if (store === undefined || draft.text.length > DRAFT_BACKUP_CHARS)
    return false
  let [count, chars] = [1, draft.text.length]
  for (let index = 0; index < store.length; index += 1) {
    const other = store.key(index)
    if (other === null || !other.startsWith(STORAGE_PREFIX) || other === STORAGE_PREFIX + key)
      continue
    count += 1
    // Raw serialized length avoids JSON.parsing every other draft on each 1s flush.
    chars += store.getItem(other)?.length ?? 0
  }
  if (count > DRAFT_BACKUP_LIMIT || chars > DRAFT_BACKUP_TOTAL_CHARS)
    return false
  try {
    store.setItem(STORAGE_PREFIX + key, JSON.stringify(draft))
    lastWritten.set(key, draft)
    return true
  }
  catch {
    // The quota is used up, maybe by the engine.
    return false
  }
}

function openDatabase(): Promise<IDBDatabase> {
  if (shared.database !== null)
    return shared.database
  const opening = new Promise<IDBDatabase>((resolve, reject) => {
    // Throws where the browser has none, which rejects this promise.
    const request = indexedDB.open(DATABASE, 1)
    request.onupgradeneeded = () => { request.result.createObjectStore(DRAFTS) }
    request.onerror = () => { reject(request.error) }
    request.onsuccess = () => {
      const forget = (): void => { shared.database = null }
      request.result.onclose = forget
      request.result.onversionchange = () => {
        request.result.close()
        forget()
      }
      resolve(request.result)
    }
  })
  shared.database = opening
  // The next draft tries again.
  opening.catch(() => { shared.database = null })
  return opening
}

/**
 * Run one transaction. They take effect in the order of the calls, so a read
 * sees every write that was asked for before it.
 */
async function transact(run: (drafts: IDBObjectStore) => void): Promise<void> {
  const database = await openDatabase()
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(DRAFTS, 'readwrite')
    transaction.oncomplete = () => { resolve() }
    transaction.onabort = () => { reject(transaction.error) }
    run(transaction.objectStore(DRAFTS))
  })
}

/** Delete one draft from IndexedDB. If that fails, there is nothing left to try. */
function removeKept(key: string): void {
  transact((drafts) => { drafts.delete(key) }).catch(() => {})
}

/** Notify every subscriber (the editors' notice). */
function notify(): void {
  for (const listener of [...listeners]) listener()
}

/** Put one draft into IndexedDB, and keep it here until it is there. */
function keep(key: string, draft: StoredDraft): void {
  const entry: KeptDraft = { draft, state: 'writing' }
  // A failure stays on screen until a write succeeds, instead of blinking at each try.
  const failedBefore = kept.get(key)?.state === 'failed'
  if (failedBefore)
    entry.state = 'failed'
  kept.set(key, entry)
  transact((drafts) => { drafts.put(draft, key) }).then(() => {
    entry.state = 'stored'
    const old = readStored(key)
    if (old !== undefined && old.savedAt <= draft.savedAt)
      storage()?.removeItem(STORAGE_PREFIX + key)
    // Without an editor, nobody needs the copy in memory any more. After a rename it has another key.
    for (const [name, other] of kept) {
      if (other === entry && !sources.has(name))
        kept.delete(name)
    }
    notify()
  }, (error: unknown) => {
    console.error('[bundsh-sidebar] an unsaved draft has no backup:', error)
    entry.state = 'failed'
    const name = [...kept].find(([, other]) => other === entry)?.[0]
    if (name !== undefined) {
      // What is stored is older than this draft, and would be offered in its place.
      storage()?.removeItem(STORAGE_PREFIX + name)
      lastWritten.delete(name)
      removeKept(name)
    }
    notify()
  })
}

/** Persist one draft. */
function writeDraft(key: string, text: string, baseMtimeMs: number | undefined): void {
  const previous = lastWritten.get(key) ?? newest(key)
  const entry = kept.get(key)
  // An unchanged draft keeps its time, so that a restored one does not look new.
  if (previous?.text === text && entry?.state !== 'failed')
    return
  const draft: StoredDraft = {
    text,
    // Newer than the copy before, also when the clock was set back.
    savedAt: Math.max(Date.now(), (previous?.savedAt ?? 0) + 1),
    ...(baseMtimeMs === undefined
      ? {}
      : { baseMtimeMs }),
  }
  if (!writeStored(key, draft)) {
    keep(key, draft)
    return
  }
  if (entry !== undefined) {
    kept.delete(key)
    removeKept(key)
    notify()
  }
}

/** Write every pending draft now (the close / unload flush). */
export function flushDraftBackups(): void {
  if (shared.timer !== null) {
    clearTimeout(shared.timer)
    shared.timer = null
  }
  const keys = [...pending]
  pending.clear()
  for (const key of keys) {
    const source = sources.get(key)
    const text = source?.read()
    if (text !== null && text !== undefined)
      writeDraft(key, text, source?.readBase?.() ?? undefined)
  }
}

/**
 * Remember one mounted editor's live text and return its disposer.
 *
 * The reader runs at flush time and must answer `null` once its editor is
 * gone, so a flush after an unmount can never write a destroyed view's text.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 * @param read - the live document's text, or null.
 * @param readBase - the mtime the live document is based on, stored with the draft.
 * @returns the disposer (idempotent; a newer source for the same file wins).
 */
export function registerDraftSource(
  sessionId: string,
  path: string,
  read: () => string | null,
  readBase?: () => number | null,
): () => void {
  const key = keyOf(sessionId, path)
  const source: DraftSource = { read, readBase }
  sources.set(key, source)
  return () => {
    if (sources.get(key) !== source)
      return
    sources.delete(key)
    // A reload registers the next editor in the same moment, and that one needs the copy in memory.
    setTimeout(() => {
      const state = kept.get(key)?.state
      if (!sources.has(key) && (state === 'stored' || state === 'loaded'))
        kept.delete(key)
    }, 0)
  }
}

/**
 * Mark one draft as changed; a single shared throttle writes the pending set
 * once {@link DRAFT_BACKUP_THROTTLE_MS} has passed since the first change.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 */
export function scheduleDraftBackup(sessionId: string, path: string): void {
  const key = keyOf(sessionId, path)
  if (!sources.has(key))
    return
  pending.add(key)
  if (shared.timer !== null)
    return
  shared.timer = setTimeout(() => {
    shared.timer = null
    flushDraftBackups()
  }, DRAFT_BACKUP_THROTTLE_MS)
}

/**
 * Whether two spellings are the SAME document — byte-equal, or equal once
 *  line endings are normalized CRLF/CR → LF. Line endings are not content:
 *  CodeMirror keeps every document with `\n` endings whatever the file used,
 *  so the live document of a freshly opened CRLF file differs from the bytes
 *  it was loaded from by line endings alone.
 */
export function sameDocument(a: string, b: string): boolean {
  return a === b || a.replace(/\r\n?/g, '\n') === b.replace(/\r\n?/g, '\n')
}

/**
 * Fetch what IndexedDB has of one file, so that {@link readDraftBackup} finds
 * it. Call it before the editor opens. It never fails: without the database,
 * the file must still open.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 */
export async function loadDraftBackup(sessionId: string, path: string): Promise<void> {
  const key = keyOf(sessionId, path)
  let timeout: ReturnType<typeof setTimeout> | undefined
  let request: IDBRequest<unknown> | undefined
  try {
    await Promise.race([
      transact((drafts) => { request = drafts.get(key) }),
      new Promise((_, reject) => { timeout = setTimeout(() => { reject(new Error('IndexedDB does not answer')) }, LOAD_TIMEOUT_MS) }),
    ])
  }
  catch {
    return
  }
  finally {
    clearTimeout(timeout)
  }
  const state = kept.get(key)?.state
  // Newer than what was read.
  if (state === 'writing' || state === 'failed')
    return
  const draft = parseDraft(request?.result)
  if (draft === undefined)
    kept.delete(key)
  else
    kept.set(key, { draft, state: 'loaded' })
}

/**
 * Whether the draft of one file could not be stored, so that it is lost with the page.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 */
export function draftBackupFailed(sessionId: string, path: string): boolean {
  return kept.get(keyOf(sessionId, path))?.state === 'failed'
}

/** Whether a draft is only in memory, also of a closed tab (the unload guard). */
export function hasUnstoredDrafts(): boolean {
  return [...kept.values()].some(({ state }) => state === 'writing' || state === 'failed')
}

/** Subscribe to {@link draftBackupFailed}; returns the disposer. */
export function subscribeDraftBackups(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

/**
 * The pending draft of one file, if its content differs from the bytes on
 * disk (line endings aside, see {@link sameDocument}); otherwise the stale
 * entry is dropped. {@link loadDraftBackup} must have run before.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 * @param content - the bytes just loaded from disk.
 * @returns the stored text, or null.
 */
export function readDraftBackup(sessionId: string, path: string, content: string): string | null {
  const entry = newest(keyOf(sessionId, path))
  if (entry === undefined)
    return null
  if (sameDocument(entry.text, content)) {
    clearDraftBackup(sessionId, path)
    return null
  }
  return entry.text
}

/**
 * The mtime one file's stored draft was typed against.
 * @param sessionId - the session owning the tab.
 * @param path - the file the draft belongs to.
 * @returns the baseline, or undefined when the entry carries none.
 */
export function draftBackupBaseMtime(sessionId: string, path: string): number | undefined {
  return newest(keyOf(sessionId, path))?.baseMtimeMs
}

/** Drop one file's backup (saved, discarded, or restored). Idempotent. */
export function clearDraftBackup(sessionId: string, path: string): void {
  const key = keyOf(sessionId, path)
  pending.delete(key)
  storage()?.removeItem(STORAGE_PREFIX + key)
  lastWritten.delete(key)
  removeKept(key)
  if (kept.delete(key))
    notify()
}

/**
 * Move the backup of a renamed file whose editor is not mounted, so that the next open under the new name offers it.
 * A mounted editor moves its own, which is newer than what is stored. The entry is moved as it is: its time says which
 * draft is newer, and its base what a save may replace.
 * @param sessionId - the session owning the tab.
 * @param from - the path before.
 * @param to - the path now.
 */
export function moveDraftBackup(sessionId: string, from: string, to: string): void {
  const [old, next] = [keyOf(sessionId, from), keyOf(sessionId, to)]
  if (old === next || sources.has(old) || sources.has(next))
    return
  const entry = newest(old)
  // Otherwise both stay, so neither is lost.
  if (entry !== undefined && (newest(next)?.savedAt ?? -Infinity) < entry.savedAt) {
    const held = kept.get(old)
    // Removed first, because there may be no room for both.
    storage()?.removeItem(STORAGE_PREFIX + old)
    lastWritten.delete(old)
    if (held?.draft === entry) {
      kept.delete(old)
      kept.set(next, held)
    }
    else if (!writeStored(next, entry)) {
      keep(next, entry)
    }
  }
  // Only the database knows whether it has one of these.
  transact((drafts) => {
    const from = drafts.get(old)
    from.onsuccess = () => {
      const draft = parseDraft(from.result)
      if (draft === undefined)
        return
      const to = drafts.get(next)
      to.onsuccess = () => {
        const newer = Math.max(parseDraft(to.result)?.savedAt ?? -Infinity, readStored(next)?.savedAt ?? -Infinity)
        if (newer >= draft.savedAt)
          return
        drafts.put(draft, next)
        drafts.delete(old)
      }
    }
  }).catch(() => {})
}
