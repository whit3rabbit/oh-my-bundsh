/** What an empty list shows: one button that turns the proxy on and copies what a program needs to use it. */
import { useState } from 'react'
import { Button, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { SETTINGS_ROUTE, type Shell, type State } from '../shared.ts'
import { setVariables } from '../view.ts'
import { Command, copyText } from './Command.tsx'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import type { Inspection } from './useInspection.ts'

type Translate = (key: Key, params?: Record<string, string | number>) => string

export interface ShellChoice { shell: Shell; setShell: (shell: Shell) => void }

/** `name` keeps the ids apart. */
export function ShellControl({ name, shell, setShell, tr }: ShellChoice & { name: string; tr: Translate }) {
  return <SegmentedControl id={name} value={shell} onChange={setShell} label={tr('shellLabel')} options={[{ value: 'posix', label: tr('shellPosix') }, { value: 'fish', label: tr('shellFish') }, { value: 'powershell', label: tr('shellPowershell') }]} />
}

export function StartView({ state, busy, send, shell, setShell, tr }: { state: State } & Pick<Inspection, 'busy' | 'send'> & ShellChoice & { tr: Translate }) {
  const [copied, setCopied] = useState<boolean | undefined>(undefined)
  const line = state.env && setVariables(state.env, shell)
  const start = async (): Promise<void> => {
    setCopied(undefined)
    const started = line === undefined ? send(SETTINGS_ROUTE, { running: true }) : undefined
    const done = await copyText(line ?? started!.then((next) => {
      if (!next?.env) throw new Error('The proxy did not start.')
      return setVariables(next.env, shell)
    }))
    // The top of the page says why it did not start.
    if (!started || await started) setCopied(done)
  }
  return (
    <div className={css.inside}>
      <section>
        <h3>{tr('startTitle')}</h3>
        <p>{tr('startHint')}</p>
      </section>
      <ShellControl name="bundsh-ssl-start" shell={shell} setShell={(next) => { setShell(next); setCopied(undefined) }} tr={tr} />
      <div id={`bundsh-ssl-start-${shell}-panel`} role="tabpanel" aria-labelledby={`bundsh-ssl-start-${shell}`} className={css.panel}>
        <div className={css.bar}><Button size="sm" variant="primary" disabled={busy} onClick={() => { void start() }}>{state.running ? tr('copyLine') : tr('startButton')}</Button></div>
        {copied === false && line !== undefined && <Command title={tr('forProgram')} text={line} tr={tr} />}
      </div>
      <div role="status" style={{ display: 'contents' }}>{copied !== undefined && <p>{copied ? tr('startCopied') : tr('copyFailed')}</p>}</div>
      <p>{tr('startBrowser')}</p>
    </div>
  )
}
