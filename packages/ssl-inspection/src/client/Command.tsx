/** Text to copy into a terminal. */
import { useState } from 'react'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'

type Translate = (key: Key, params?: Record<string, string | number>) => string

/**
 * False when the browser does not allow it. Safari and the window on a Mac allow copying only during a click, so what
 * still has to come from the engine is given to them as a promise.
 */
export async function copyText(text: string | Promise<string>): Promise<boolean> {
  const coming = Promise.resolve(text)
  try {
    const item = typeof ClipboardItem === 'undefined' ? undefined : new ClipboardItem({ 'text/plain': coming.then(plain => new Blob([plain], { type: 'text/plain' })) })
    await (item ? navigator.clipboard.write([item]) : navigator.clipboard.writeText(await coming))
    return true
  } catch {
    // So that it is no error that nobody caught.
    await coming.catch(() => {})
    return false
  }
}

export function Command({ title, text, tr }: { title: string; text: string; tr: Translate }) {
  const [copied, setCopied] = useState<boolean | undefined>(undefined)
  const copy = async (): Promise<void> => {
    const done = await copyText(text)
    setCopied(done)
    if (done) setTimeout(() => { setCopied(undefined) }, 1_500)
  }
  return (
    <section>
      <div className={css.bar}>
        <h3 className={css.grow}>{title}</h3>
        <Button size="sm" variant="outline" aria-label={tr('copyOf', { title })} onClick={() => { void copy() }}>{copied ? tr('copied') : tr('copy')}</Button>
      </div>
      <div role="status" style={{ display: 'contents' }}>{copied === false && <p className={css.error}>{tr('copyFailed')}</p>}</div>
      <pre tabIndex={0}>{text}</pre>
    </section>
  )
}
