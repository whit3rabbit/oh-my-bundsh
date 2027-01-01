/** The tab's building blocks: a titled block, a row of figures, key and value pairs, a fold, and raw text or JSON with Copy. */
import { useState, type ReactNode } from 'react'
import { writeClipboard } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { useTranslate, type Translate } from './locales.ts'
import css from './SessionInfo.module.css'

/** A section's block: its heading with what stands at its end, an optional note, and its content. */
export function Block({ title, end, note, children }: { title: string; end?: ReactNode; note?: string; children?: ReactNode }) {
  return (
    <section className={css.block}>
      <h3 className={css.heading}>
        <span>{title}</span>
        {end}
      </h3>
      {note === undefined ? null : <p className={css.note}>{note}</p>}
      {children}
    </section>
  )
}

/** A row of figures, each a label over its value. */
export function Figures({ figures }: { figures: readonly (readonly [label: string, value: ReactNode])[] }) {
  return (
    <div className={css.figures}>
      {figures.map(([label, value]) => (
        <div className={css.figure} key={label}>
          <span className={css.figureLabel}>{label}</span>
          <span className={css.figureValue}>{value}</span>
        </div>
      ))}
    </div>
  )
}

/** Key and value pairs, one a line. A pair whose value is null is left out. */
export function Pairs({ pairs }: { pairs: readonly (readonly [key: string, value: ReactNode | null])[] }) {
  return (
    <dl className={css.pairs}>
      {pairs.filter(([, value]) => value !== null).map(([key, value]) => (
        <div className={css.pair} key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/** A fold whose content is drawn only while it is open, so that a list of hundreds of them costs their titles. */
export function Fold({ title, end, open: initial = false, children }: { title: ReactNode; end?: ReactNode; open?: boolean; children: ReactNode }) {
  const [open, setOpen] = useState(initial)
  return (
    <details className={css.fold} onToggle={(event) => { setOpen(event.currentTarget.open) }} open={open}>
      <summary className={css.foldTrigger}>
        <span className={css.foldTitle}>{title}</span>
        {end}
      </summary>
      {open ? <div className={css.foldPanel}>{children}</div> : null}
    </details>
  )
}

/** Text as stored, selectable, with a Copy button. */
export function Raw({ text, t }: { text: string; t: Translate | undefined }) {
  return (
    <div className={css.raw}>
      <div className={css.rawBar}><Copy text={text} t={t} /></div>
      <pre className={css.pre}>{text}</pre>
    </div>
  )
}

/** A JSON value pretty-printed (see `Raw`). */
export function Json({ value, t }: { value: unknown; t: Translate | undefined }) {
  return <Raw text={JSON.stringify(value, null, 2) ?? 'undefined'} t={t} />
}

/** How long the button says that it copied. */
const COPIED_MS = 1500

/** Copies `text` to the clipboard, and says so for a moment. */
export function Copy({ text, label, t }: { text: string; label?: string; t: Translate | undefined }) {
  const tr = useTranslate(t)
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle')
  const copy = async (): Promise<void> => {
    setCopied(await writeClipboard(text) ? 'done' : 'failed')
    setTimeout(() => { setCopied('idle') }, COPIED_MS)
  }
  return (
    <button className={css.copy} onClick={() => { void copy() }} type="button">
      {copied === 'done' ? tr('copied') : copied === 'failed' ? tr('copyFailed') : label ?? tr('copy')}
    </button>
  )
}

/** A name in the engine's own spelling, such as a tool, a model or an id. */
export function Mono({ children }: { children: ReactNode }) {
  return <span className={css.mono}>{children}</span>
}
