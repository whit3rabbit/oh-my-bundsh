/** A tree with one stop for the Tab key, like the file tree. */
import type { RefObject } from 'react'
import { useEffect } from 'react'

/**
 * Tab reaches one row of the tree and the buttons in it, and the arrow keys go to the others. Otherwise every row and
 * button is a stop, which can be hundreds.
 *
 * It sets `tabindex` in the page, because the buttons belong to other components. React leaves it alone: its own value
 * never changes.
 * @param rows - a selector for the rows.
 */
export function useOneTabStop(ref: RefObject<HTMLElement | null>, rows: string): void {
  // After each render: a row can be new, or the one with the stop gone.
  useEffect(() => {
    const tree = ref.current
    if (tree === null)
      return
    const all = [...tree.querySelectorAll<HTMLElement>(rows)]
    const choose = (stop: HTMLElement | undefined): void => {
      for (const row of all) {
        for (const element of [row, ...row.querySelectorAll<HTMLElement>('button')])
          element.tabIndex = row === stop ? 0 : -1
        row.toggleAttribute('data-tab-stop', row === stop)
      }
    }
    const onFocus = (event: FocusEvent): void => {
      const row = (event.target as HTMLElement).closest<HTMLElement>(rows)
      if (row !== null)
        choose(row)
    }
    choose(all.find(row => row.contains(document.activeElement))
      ?? all.find(row => row.hasAttribute('data-tab-stop'))
      ?? all.find(row => row.hasAttribute('aria-current'))
      ?? all[0])
    tree.addEventListener('focusin', onFocus)
    return () => { tree.removeEventListener('focusin', onFocus) }
  })
}
