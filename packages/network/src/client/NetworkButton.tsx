/** The icon above Settings that opens the page. */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconGlobeOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './NetworkButton.module.css'

export interface NetworkButtonInjected {
  readonly panel: MainPanelId
  readonly open: () => void
}

export function NetworkButton({ wide, usePanelInfo, panel, open }: PropsRuntime<'sidebar.footer.action'> & NetworkButtonInjected) {
  const active = usePanelInfo(info => info.activePanelId === panel)
  return (
    <Tooltip label="Network" delayMs={500}>
      <button type="button" className={css.button} data-wide={wide || undefined} aria-label="Network" aria-current={active ? 'page' : undefined} onClick={open}>
        <IconGlobeOutlineRegular size={wide ? 16 : 18} />
      </button>
    </Tooltip>
  )
}
