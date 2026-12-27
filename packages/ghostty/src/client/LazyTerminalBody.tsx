/** Loads the terminal, about 2 MB, when a terminal tab is first shown. */
import { lazy, Suspense, type ReactNode } from 'react'
import type { TerminalBodyProps } from './terminal.tsx'

let LoadedTerminalBody: ReturnType<typeof load> | undefined
function load(failed: (error: unknown) => void) {
  return lazy(async () => {
    try {
      return { default: (await import('./terminal.tsx')).TerminalBody }
    } catch (error) {
      LoadedTerminalBody = undefined
      failed(error)
      return { default: () => null }
    }
  })
}

export function LazyTerminalBody(props: TerminalBodyProps): ReactNode {
  LoadedTerminalBody ??= load(props.failed)
  return <Suspense fallback={null}><LoadedTerminalBody {...props} /></Suspense>
}
