/**
 * Keeps the keyboard where it was on the pages of our plugins. A browser drops the focus when the control that has it is
 * disabled, as most buttons are while they work, or removed, as with a row that was just deleted. A screen reader then
 * starts at the top of the page again. One watcher does it for every plugin, so that no page has to think of it.
 */
const OURS = '[data-plugin^="@bundsh/"]'
const DIALOG = '[role="dialog"][aria-modal="true"]'
const MENU = '[role="menu"], [role="listbox"], [data-menu-popup]'
const CONTROL = 'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled), a[href], summary, [tabindex="0"]'

interface Spot {
  root: Element
  element: HTMLElement
  /** The element and what it is in, up to the root, each with its place among its siblings. */
  trail: { node: Element; index: number }[]
}

function spot(element: HTMLElement, root: Element): Spot {
  const trail: Spot['trail'] = []
  for (let node: Element | null = element; node; node = node === root ? null : node.parentElement) {
    trail.push({ node, index: node.parentElement ? [...node.parentElement.children].indexOf(node) : 0 })
  }
  return { root, element, trail }
}

const visible = (element: Element): boolean => element.getClientRects().length > 0 && !element.closest('[inert]')

/** Focus something that is not a control, for as long as it has the focus. */
function rest(element: HTMLElement): void {
  if (!element.hasAttribute('tabindex')) {
    element.tabIndex = -1
    element.addEventListener('blur', () => { element.removeAttribute('tabindex') }, { once: true })
  }
  element.focus({ preventScroll: true })
}

/** Go to what is now at the place of a control that is gone. */
function goNear({ root, trail }: Spot): void {
  const at = trail.findIndex(({ node }) => root.contains(node))
  const home = trail[at]?.node
  const gone = trail[at - 1]
  if (!(home instanceof HTMLElement) || !gone) return
  // Only the control was replaced, such as by a question with Yes and No. A second Enter must not answer it.
  if (at === 1 && visible(home)) {
    rest(home)
    return
  }
  for (const index of [gone.index, gone.index - 1]) {
    const row = home.children[index]
    if (row?.tagName !== gone.node.tagName || row.className !== gone.node.className) continue
    const [control, more] = [row, ...row.querySelectorAll(CONTROL)].filter(element => element.matches(CONTROL) && visible(element))
    if (control instanceof HTMLElement && row instanceof HTMLElement) {
      // The only control of a row is often what deletes it. A second Enter must not delete this one too.
      if (more) control.focus({ preventScroll: true })
      else rest(row)
      return
    }
  }
  for (let area: Element | null = home; area; area = area === root ? null : area.parentElement) {
    const heading = [...area.querySelectorAll<HTMLElement>('h1, h2, h3, h4')].find(visible)
    if (heading) {
      rest(heading)
      return
    }
  }
}

/** Watch the document. Returns what stops it. */
export function keepFocus(document: Document): () => void {
  let page: Spot | undefined
  /** In a dialog that a page of ours opened. Dialogs are outside of the page. */
  let dialog: Spot | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const lost = (): boolean => document.activeElement === null || document.activeElement === document.body

  const settle = (): void => {
    timer = undefined
    if (!lost()) return
    const last = [dialog, page].find(place => place?.root.isConnected)
    if (!last) return
    if (!last.root.contains(last.element)) goNear(last)
    else if (!last.element.matches(':disabled')) last.element.focus({ preventScroll: true })
  }
  // A page that sets the focus itself does so first.
  const observer = new MutationObserver(() => { if (lost()) timer ??= setTimeout(settle, 50) })
  const watch = (): void => {
    observer.disconnect()
    for (const place of [page, dialog]) {
      if (place) observer.observe(place.root, { subtree: true, childList: true, attributes: true, attributeFilter: ['disabled'] })
    }
    // Where a dialog comes and goes
    if (page) observer.observe(document.body, { childList: true })
  }

  const focusin = ({ target }: FocusEvent): void => {
    if (!(target instanceof HTMLElement)) return
    const before = [page?.root, dialog?.root]
    const over = target.closest(DIALOG)
    const own = target.closest(OURS)
    // Not the dialog that the page itself is in: that is the engine's Settings, which has pages of the engine too.
    if (over && page?.root.isConnected && !over.contains(page.root)) dialog = spot(target, over)
    else if (own) {
      page = spot(target, own)
      dialog = undefined
    } else if (!target.closest(MENU)) page = dialog = undefined
    if (before[0] !== page?.root || before[1] !== dialog?.root) watch()
  }
  const focusout = ({ target }: FocusEvent): void => {
    // The user left it, such as with a click beside it. Only then is it still enabled now, and still there in a moment.
    if (!(target instanceof HTMLElement) || target.matches(':disabled')) return
    setTimeout(() => {
      if (!lost() || !target.isConnected || !document.hasFocus()) return
      if (target === (dialog ?? page)?.element) {
        page = dialog = undefined
        watch()
      }
    })
  }
  // No event tells that the focus left when it was already lost, such as with a click on text while a button is busy.
  const pointerdown = (): void => {
    if (!lost() || !page) return
    page = dialog = undefined
    watch()
  }
  document.addEventListener('pointerdown', pointerdown, true)
  document.addEventListener('focusin', focusin)
  document.addEventListener('focusout', focusout)
  return () => {
    clearTimeout(timer)
    observer.disconnect()
    document.removeEventListener('pointerdown', pointerdown, true)
    document.removeEventListener('focusin', focusin)
    document.removeEventListener('focusout', focusout)
  }
}
