/** A key that opens one of our tabs, in the engine's list of shortcuts, where the user can change it. */
import type { Context } from '../../shared/context-types.ts'
import type { TabDescriptor } from '../service.ts'
import { t } from '../locales/index.ts'

interface Command {
  readonly id: string
  readonly label: () => string
  readonly aliases: readonly string[]
  readonly defaults: Readonly<Record<string, { code: string, modifiers: readonly string[] }>>
  readonly regions: readonly string[]
  readonly modals: readonly string[]
  resolve: (context: { target: Element | null }) => { status: 'handled', run: () => void } | { status: 'blocked', reason: string }
}
interface Sidebar {
  commandTarget: (element: Element | null) => object | undefined
  openTabFromTarget: (kind: string, target: object) => void
}

export const tabCommandId = (descriptor: Pick<TabDescriptor, 'id'>): string => `bundsh.sidebar.${descriptor.id}`

/** Not for a browser on Linux: the engine allows it three keys, and all are taken. The user can still set one in the app. */
export const tabKeys = (code: string): Command['defaults'] => Object.fromEntries(
  ['desktop:macos', 'desktop:windows', 'desktop:linux', 'web:macos', 'web:windows']
    .map(profile => [profile, { code, modifiers: ['primary', 'shift'] }]),
)

/** Lives as long as the tab: a tab that the user switched off has no key either. */
export function registerTabShortcut(ctx: Context, descriptor: TabDescriptor, kind: string, failed: (error: unknown) => void): () => void {
  const code = descriptor.shortcut
  if (code === undefined)
    return () => {}
  // The desktop window drops every shortcut of the app when one id has another form.
  if (!/^[a-z][a-z0-9-]*$/iu.test(descriptor.id)) {
    failed(new Error(`a tab with a shortcut needs an id of letters, digits and hyphens: ${descriptor.id}`))
    return () => {}
  }
  const title = (): string => typeof descriptor.title === 'function' ? descriptor.title() : descriptor.title
  const seat = ctx.inject(['shortcuts', 'sidebarRight'] as never, (scope) => {
    const shortcuts = scope.get('shortcuts') as unknown as { register: (command: Command) => () => void }
    const sidebar = scope.get('sidebarRight') as unknown as Sidebar
    try {
      return shortcuts.register({
        id: tabCommandId(descriptor),
        label: title,
        aliases: [descriptor.id],
        defaults: tabKeys(code),
        regions: ['page', 'editable', 'terminal'],
        modals: [],
        resolve: ({ target: element }) => {
          const target = sidebar.commandTarget(element)
          return target === undefined
            ? { status: 'blocked', reason: t('shortcutNoSession') }
            : { status: 'handled', run: () => { sidebar.openTabFromTarget(kind, target) } }
        },
      })
    }
    catch (error) {
      // Another plugin may have the same key. The tab must still be there.
      failed(error)
      return undefined
    }
  })
  return () => { void seat.dispose() }
}
