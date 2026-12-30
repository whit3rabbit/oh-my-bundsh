/**
 * Whether diffs show both sides next to each other. The user chooses once for all diffs of this browser. Where the
 * panel is too narrow for two columns it shows one, and the choice stays for when there is room again.
 */
import { useEffect, useState, useSyncExternalStore } from 'react'

const KEY = 'dsh-sidebar:v1:diff-split'
/** Two columns of about 30 characters each. */
const MIN_WIDTH = 520

const listeners = new Set<() => void>()
let chosen: boolean | undefined

function read(): boolean {
  if (chosen === undefined) {
    try { chosen = localStorage.getItem(KEY) === '1' }
    catch { chosen = false }
  }
  return chosen
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function toggle(): void {
  chosen = !read()
  try { localStorage.setItem(KEY, chosen ? '1' : '0') }
  catch { /* storage unavailable: the choice lasts until the page is reloaded */ }
  for (const listener of listeners) listener()
}

export interface DiffLayout {
  /** What the user chose. */
  wanted: boolean
  /** What fits. */
  split: boolean
  toggle: () => void
  /** Put this on the element whose width decides. */
  ref: (element: HTMLElement | null) => void
}

export function useDiffLayout(): DiffLayout {
  const wanted = useSyncExternalStore(subscribe, read, () => false)
  const [element, ref] = useState<HTMLElement | null>(null)
  const [fits, setFits] = useState(false)
  useEffect(() => {
    if (element === null)
      return
    const measure = (): void => {
      // A hidden tab has no width. What fitted before still counts, so that nothing jumps when it is shown again.
      if (element.clientWidth > 0)
        setFits(element.clientWidth >= MIN_WIDTH)
    }
    measure()
    if (typeof ResizeObserver === 'undefined')
      return
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => { observer.disconnect() }
  }, [element])
  return { wanted, split: wanted && fits, toggle, ref }
}
