/** The icon above Settings that opens the page. */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconGlobeOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { en, type Key } from './locales.ts'
import css from './NetworkButton.module.css'

type Translate = (key: Key, params?: Record<string, string | number>) => string

export interface NetworkButtonInjected {
  readonly panel: MainPanelId
  readonly t: Translate
  readonly open: () => void
}

export function NetworkButton({ wide, usePanelInfo, panel, open, t }: PropsRuntime<'sidebar.footer.action'> & PropsLocale<'bundsh-network'> & Partial<NetworkButtonInjected>) {
  const active = usePanelInfo(info => info.activePanelId === panel)
  // A composition without an injected `t` (the tests) reads English.
  const label = t ?? ((key: Key) => en[key] ?? key)
  return (
    <Tooltip label={label('nav')} delayMs={500}>
      <button type="button" className={css.button} data-wide={wide || undefined} aria-label={label('nav')} aria-current={active ? 'page' : undefined} onClick={open}>
        <IconGlobeOutlineRegular size={wide ? 16 : 18} />
      </button>
    </Tooltip>
  )
}
