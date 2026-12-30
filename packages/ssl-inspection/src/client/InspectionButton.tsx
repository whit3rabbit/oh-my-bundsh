/** The icon above Settings that opens the page. Its dot shows that the proxy is on, because it is easy to forget. */
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { IconShieldOutlineRegular, Tooltip } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './InspectionButton.module.css'
import { useBrief } from './useInspection.ts'

export interface InspectionButtonInjected {
  readonly panel: MainPanelId
  readonly open: () => void
}

export function InspectionButton({ wide, usePanelInfo, panel, open }: PropsRuntime<'sidebar.footer.action'> & InspectionButtonInjected) {
  const active = usePanelInfo(info => info.activePanelId === panel)
  const { running, waiting } = useBrief()
  const label = `SSL inspection${waiting > 0 ? `, ${waiting} paused` : running ? ', on' : ''}`
  return (
    <Tooltip label={label} delayMs={500}>
      <button type="button" className={css.button} data-wide={wide || undefined} aria-label={label} aria-current={active ? 'page' : undefined} onClick={open}>
        <IconShieldOutlineRegular size={wide ? 16 : 18} />
        {(running || waiting > 0) && <span className={css.dot} data-waiting={waiting > 0 || undefined} aria-hidden="true" />}
      </button>
    </Tooltip>
  )
}
