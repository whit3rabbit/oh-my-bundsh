/**
 * The icon above Settings that opens the page. Its dot shows that the proxy is on, because it is easy to forget. A number takes
 * its place while requests are paused: a program then waits for the user, who can be on any other page.
 */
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
  return <>
    <Tooltip label={label} delayMs={500}>
      <button type="button" className={css.button} data-wide={wide || undefined} aria-label={label} aria-current={active ? 'page' : undefined} onClick={open}>
        <IconShieldOutlineRegular size={wide ? 16 : 18} />
        {waiting > 0 ? <span className={css.count} aria-hidden="true">{waiting > 9 ? '9+' : waiting}</span>
          : running && <span className={css.dot} aria-hidden="true" />}
      </button>
    </Tooltip>
    {/* Always there: screen readers announce a change, not a new element. */}
    <span className={css.status} role="status">{waiting > 0 && `SSL inspection: ${waiting} paused ${waiting === 1 ? 'request waits' : 'requests wait'} for you`}</span>
  </>
}
