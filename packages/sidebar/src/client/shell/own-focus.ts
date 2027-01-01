/** The keyboard in and out of windows and menus that are not the engine's dialogs. */
import type { KeyboardEvent, RefObject } from 'react'
import { useEffect } from 'react'

const isField = (element: Element | null): boolean => element?.matches('input, textarea, select, [contenteditable="true"]') === true

/**
 * Put the keyboard into `ref` once it is `shown`, and back where it was when it goes. Not out of a field: the user may be
 * writing while something opens a window.
 * @param target - what to focus inside, otherwise the element itself, which needs `tabIndex={-1}`.
 */
export function useOwnFocus(ref: RefObject<HTMLElement | null>, shown: boolean, target?: string): void {
  useEffect(() => {
    const element = ref.current
    const before = document.activeElement
    if (!shown || element === null || element.contains(before) || isField(before))
      return
    const first = target === undefined ? null : element.querySelector<HTMLElement>(target)
    ;(first ?? element).focus({ preventScroll: true })
    return () => {
      const now = document.activeElement
      // Not when the user already went elsewhere.
      if ((now === null || now === document.body || element.contains(now)) && before instanceof HTMLElement && before.isConnected)
        before.focus({ preventScroll: true })
    }
  }, [ref, shown, target])
}

/** Shift+F10 opens what a right click opens. Only Windows and Linux do that by themselves. */
export function menuByKey(event: KeyboardEvent<HTMLElement>): void {
  if (event.key !== 'F10' || !event.shiftKey)
    return
  event.preventDefault()
  const { left, bottom } = event.currentTarget.getBoundingClientRect()
  event.currentTarget.dispatchEvent(new window.MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: left + 8, clientY: bottom }))
}
