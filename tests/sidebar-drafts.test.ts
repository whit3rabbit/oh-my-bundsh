/** The backups of unsaved edits in the sidebar's editor. `sidebar-previews.test.ts` uses them in the editor itself. */
import { afterAll, beforeEach, expect, spyOn, test } from 'bun:test'
import { fakeIndexedDB } from './fixtures/fake-indexeddb.ts'

type Backups = typeof import('../packages/sidebar/src/client/editor/editor-draft-backup.ts')
const module = '../packages/sidebar/src/client/editor/editor-draft-backup.ts'
const globals = globalThis as Record<string, any>
const before = ['localStorage', 'indexedDB'].map(name => [name, Object.getOwnPropertyDescriptor(globalThis, name)] as const)
const logged = spyOn(console, 'error').mockImplementation(() => {})
afterAll(async () => {
  // The next file in this process would go on with our database.
  await Bun.sleep(30)
  delete (globalThis as any)[SHARED]
  logged.mockRestore()
  for (const [name, descriptor] of before) {
    if (descriptor) Object.defineProperty(globalThis, name, descriptor)
    else delete globals[name]
  }
})

let page = 0
let local: Map<string, string>
let localFull: boolean
let database: ReturnType<typeof fakeIndexedDB>
let backups: Backups
const SHARED = Symbol.for('@bundsh/sidebar.draft-backups')

/** A page that knows nothing of the one before, except what was stored. */
const reload = async (): Promise<void> => {
  await Bun.sleep(30)
  delete (globalThis as any)[SHARED]
  backups = await import(`${module}?page=${page++}`)
}
beforeEach(async () => {
  local = new Map()
  localFull = false
  database = fakeIndexedDB()
  Object.defineProperty(globalThis, 'indexedDB', { configurable: true, value: database })
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
    get length() { return local.size },
    key: (index: number) => [...local.keys()][index] ?? null,
    getItem: (key: string) => local.get(key) ?? null,
    setItem: (key: string, value: string) => { if (localFull) throw new Error('QuotaExceededError'); local.set(key, value) },
    removeItem: (key: string) => { local.delete(key) },
  } })
  await reload()
})

/** An open editor. Closing it does what the sidebar does. */
const edit = (path: string, base = 1) => {
  let live = ''
  const release = backups.registerDraftSource('s', path, () => live, () => base)
  return {
    type(text: string) { live = text; backups.scheduleDraftBackup('s', path); backups.flushDraftBackups() },
    close: release,
  }
}
/** What the user is offered on opening the file. */
const offered = async (path: string, disk = 'disk'): Promise<string | null> => {
  await backups.loadDraftBackup('s', path)
  return backups.readDraftBackup('s', path, disk)
}
const large = (letter: string, length = 300_000): string => letter.repeat(length)

test('a draft of 300 KB, and one of 5 MB, is offered again, at once and after a reload', async () => {
  for (const [path, text] of [['/w/300k.json', large('a')], ['/w/5m.json', large('b', 5 * 1024 * 1024)]] as const) {
    const editor = edit(path, 7)
    editor.type(text)
    editor.close()
    expect(await offered(path) === text).toBe(true)
    await reload()
    expect(await offered(path) === text).toBe(true)
    expect(backups.draftBackupBaseMtime('s', path)).toBe(7)
  }
  // The same text as on disk is no draft.
  expect(await offered('/w/300k.json', large('a'))).toBeNull()
  await reload()
  expect(await offered('/w/300k.json')).toBeNull()
})

test('only the newest text is offered when a draft grows past the limit, shrinks or becomes empty', async () => {
  let editor = edit('/w/a.json')
  for (const text of [large('a', 199_990), large('b', 204_990), large('c', 100), large('d'), '']) {
    editor.type(text)
    expect(await offered('/w/a.json') === text).toBe(true)
    await reload()
    expect(await offered('/w/a.json') === text).toBe(true)
    // One copy, not one in each place.
    expect(local.size + database.rows.size).toBe(1)
    // The editor of the page before goes on in this one.
    editor = edit('/w/a.json')
  }
})

test('all of nine drafts stay, and all of forty open editors have a backup', async () => {
  const names = Array.from({ length: 40 }, (_, index) => `/w/${index}`)
  const editors = names.map(name => edit(name))
  editors.forEach((editor, index) => { editor.type(`draft ${index}`) })
  await reload()
  for (const [index, name] of names.entries()) expect(await offered(name)).toBe(`draft ${index}`)
})

test('a full localStorage costs no draft, and leaves no older one', async () => {
  const [first, second] = [edit('/w/a'), edit('/w/b')]
  first.type('first')
  second.type('second')
  localFull = true
  second.type('second, longer')
  await reload()
  expect(await offered('/w/a')).toBe('first')
  expect(await offered('/w/b')).toBe('second, longer')
  expect(backups.draftBackupFailed('s', '/w/b')).toBe(false)
})

test('if nothing takes a draft, that is reported, and this page still has it', async () => {
  const told: boolean[] = []
  backups.subscribeDraftBackups(() => { told.push(backups.draftBackupFailed('s', '/w/a')) })
  const editor = edit('/w/a')
  editor.type('older')
  database.full = true
  editor.type(large('a'))
  // Not stored yet, so the page must not go away without a word.
  expect(backups.hasUnstoredDrafts()).toBe(true)
  await Bun.sleep(30)
  expect(told).toEqual([true])
  editor.close()
  expect(await offered('/w/a') === large('a')).toBe(true)
  expect(backups.hasUnstoredDrafts()).toBe(true)
  // The older text is not offered as if it were the last one.
  expect(local.size + database.rows.size).toBe(0)

  // With room again, the same text is stored.
  database.full = false
  edit('/w/a').type(large('a'))
  await Bun.sleep(30)
  expect(told.at(-1)).toBe(false)
  expect(backups.hasUnstoredDrafts()).toBe(false)
  await reload()
  expect(await offered('/w/a') === large('a')).toBe(true)
})

test('without IndexedDB, a small draft is safe and a large one is reported', async () => {
  database.broken = true
  edit('/w/small').type('small')
  edit('/w/large').type(large('a'))
  await Bun.sleep(30)
  expect([backups.draftBackupFailed('s', '/w/small'), backups.draftBackupFailed('s', '/w/large')]).toEqual([false, true])
  await reload()
  expect(await offered('/w/small')).toBe('small')
})

test('a draft that is saved or discarded is not offered again', async () => {
  for (const wait of [0, 30]) {
    edit('/w/a').type(large('a'))
    await Bun.sleep(wait)
    backups.clearDraftBackup('s', '/w/a')
    expect(backups.hasUnstoredDrafts()).toBe(false)
    expect(await offered('/w/a')).toBeNull()
    await reload()
    expect(await offered('/w/a')).toBeNull()
  }
})

test('a rename moves a large draft of a closed editor, but never over a newer one', async () => {
  const [older, newer] = [large('o'), large('n')]
  // Before and after it is stored, and in a page that has not read it.
  for (const step of [async () => {}, () => Bun.sleep(30), reload]) {
    const editor = edit('/w/a', 7)
    editor.type(older)
    editor.close()
    await step()
    backups.moveDraftBackup('s', '/w/a', '/w/b')
    expect(await offered('/w/b') === older).toBe(true)
    expect(backups.draftBackupBaseMtime('s', '/w/b')).toBe(7)
    await reload()
    expect(await offered('/w/b') === older).toBe(true)
    expect(await offered('/w/a')).toBeNull()

    const other = edit('/w/c')
    other.type(newer)
    other.close()
    await reload()
    backups.moveDraftBackup('s', '/w/b', '/w/c')
    await reload()
    expect(await offered('/w/c') === newer).toBe(true)
    expect(await offered('/w/b') === older).toBe(true)
    for (const path of ['/w/b', '/w/c']) backups.clearDraftBackup('s', path)
    await reload()
  }
})

test('the close handler reaches the editor, which is in another file with its own copy of the module', async () => {
  const editorChunk: Backups = await import(`${module}?chunk`)
  const live = 'typed in the last second'
  editorChunk.registerDraftSource('s', '/w/a', () => live, () => 1)
  editorChunk.scheduleDraftBackup('s', '/w/a')
  backups.flushDraftBackups()
  expect(await offered('/w/a')).toBe(live)
})
