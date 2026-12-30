import type { DiffLayout } from './use-diff-layout.ts'
/** The switch between one column and two, in the header of every diff. */
import { t } from '../locales/index.ts'
import { Chip } from '../ui/index.ts'

export function SplitToggle({ layout }: { layout: DiffLayout }) {
  return (
    <Chip
      active={layout.wanted}
      title={layout.wanted && !layout.split
        ? t('diffSplitNarrow')
        : t('diffSplitHint')}
      onClick={layout.toggle}
    >
      {t('diffSplit')}
    </Chip>
  )
}
