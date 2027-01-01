/** What a divider does with the keyboard. */
import type { KeyboardEvent } from 'react'

/** The way an arrow key moves a divider along its axis, `undefined` for every other key. Takes the key from the page. */
export function arrowStep(event: KeyboardEvent, axis: 'x' | 'y'): 1 | -1 | undefined {
  // The same key with one of these belongs to the browser or a shortcut.
  if (event.altKey || event.ctrlKey || event.metaKey)
    return undefined
  const [back, on] = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown']
  const step = event.key === back ? -1 : event.key === on ? 1 : undefined
  if (step !== undefined) {
    event.preventDefault()
    event.stopPropagation()
  }
  return step
}
