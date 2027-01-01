/** The links of the start page, one below the other, each with the key that opens it. */
import type { ReactNode } from 'react'
import { ShortcutKeys } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { Tip } from '../ui/index.ts'
import type { NativeGuideEntry } from './guide-catalog.ts'
import { GuideEntryIcon } from './guide-icon.tsx'
import css from './guide.module.css'

/** What a link needs of a command in the engine's list of shortcuts. */
export interface GuideShortcut {
  readonly id: string
  readonly keys: readonly string[]
  readonly aria: string | undefined
  /** Other commands with the same key. The engine then runs none of them. */
  readonly conflicts: readonly string[]
}

/** The key that opens this entry now. The user can change or remove it, so it is never written down here. */
export function shortcutOf(entry: NativeGuideEntry, shortcuts: readonly GuideShortcut[]): GuideShortcut | undefined {
  const found = entry.commandId === undefined ? undefined : shortcuts.find(({ id }) => id === entry.commandId)
  return found === undefined || found.keys.length === 0 || found.conflicts.length > 0 ? undefined : found
}

export function GuideRow({ entry, shortcut, menu, onOpen }: {
  entry: NativeGuideEntry
  shortcut: GuideShortcut | undefined
  /** A menu of its own, such as the shells of a terminal. */
  menu?: ReactNode
  onOpen: (entry: NativeGuideEntry) => void
}) {
  const description = entry.description?.()
  const row = (
    <button
      type="button"
      className={css.rowMain}
      aria-description={description}
      aria-keyshortcuts={shortcut?.aria}
      onClick={() => { onOpen(entry) }}
    >
      <span className={css.rowIcon} aria-hidden="true"><GuideEntryIcon icon={entry.icon} /></span>
      <span className={css.rowTitle}>{entry.title()}</span>
      {/* Hidden, because `aria-keyshortcuts` says it in words. */}
      {shortcut !== undefined && <span aria-hidden="true"><ShortcutKeys keys={shortcut.keys} className={css.rowKeys} /></span>}
    </button>
  )
  return (
    <div className={css.row} data-sidebar-right-guide-entry={entry.kind}>
      {description === undefined ? row : <Tip label={description} row>{row}</Tip>}
      {menu}
    </div>
  )
}
