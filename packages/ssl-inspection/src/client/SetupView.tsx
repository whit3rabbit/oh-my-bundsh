/** How programs and browsers use the proxy, and the certificate that they have to trust. */
import { useState } from 'react'
import { Button, Input, Modal, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CA_ROUTE, CERTIFICATE_ROUTE, SETTINGS_ROUTE, type State } from '../shared.ts'
import { parseHosts, setVariables, trustCommands, type Shell } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Key } from './locales.ts'
import type { Inspection } from './useInspection.ts'

type Translate = (key: Key, params?: Record<string, string | number>) => string

function Command({ title, text, tr }: { title: string; text: string; tr: Translate }) {
  const [copied, setCopied] = useState(false)
  const copy = (): void => {
    navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => { setCopied(false) }, 1_500)
    }, () => {})
  }
  return (
    <section>
      <div className={css.bar}>
        <h3 className={css.grow}>{title}</h3>
        <Button size="sm" variant="outline" aria-label={tr('copyOf', { title })} onClick={copy}>{copied ? tr('copied') : tr('copy')}</Button>
      </div>
      <pre tabIndex={0}>{text}</pre>
    </section>
  )
}

type Question = 'replace' | 'delete' | 'memory'

const QUESTIONS: Record<Question, { title: Key; text: Key; yes: Key }> = {
  replace: { title: 'qReplaceTitle', text: 'qReplaceText', yes: 'qReplaceYes' },
  delete: { title: 'qDeleteTitle', text: 'qDeleteText', yes: 'qDeleteYes' },
  memory: { title: 'qMemoryTitle', text: 'qMemoryText', yes: 'qMemoryYes' },
}

export function SetupView({ state, busy, send, tr }: { state: State } & Pick<Inspection, 'busy' | 'send'> & { tr: Translate }) {
  const [shell, setShell] = useState<Shell>('posix')
  const [port, setPort] = useState(String(state.wantedPort || ''))
  const passed = state.passthrough.join('\n')
  // Requests can add to the list, too, but this view does not exist then, so it starts right each time.
  const [hosts, setHosts] = useState(passed)
  const [question, setQuestion] = useState<Question | undefined>(undefined)
  const { ca, env, browserFlags, login } = state
  const commands = ca?.mode === 'saved' ? trustCommands(ca) : undefined
  const wantedPort = port.trim() === '' ? 0 : Number(port)
  const asked = question && QUESTIONS[question]
  const confirm = (): void => {
    if (question === 'memory') void send(SETTINGS_ROUTE, { mode: 'memory' })
    else void send(CA_ROUTE, { action: question })
    setQuestion(undefined)
  }
  return (
    <>
      {env
        ? (
            <div className={css.inside}>
              <p>{tr('setupIntro')}</p>
              <SegmentedControl id="bundsh-ssl-shell" value={shell} onChange={setShell} label={tr('shellLabel')} options={[{ value: 'posix', label: tr('shellPosix') }, { value: 'fish', label: tr('shellFish') }, { value: 'powershell', label: tr('shellPowershell') }]} />
              <div id={`bundsh-ssl-shell-${shell}-panel`} role="tabpanel" aria-labelledby={`bundsh-ssl-shell-${shell}`}><Command title={tr('forProgram')} text={setVariables(env, shell)} tr={tr} /></div>
              {browserFlags !== undefined && <Command title={tr('forBrowser')} text={browserFlags} tr={tr} />}
              {login && <p>{tr('loginNote')}<code>{login.user}</code>{tr('loginAnd')}<code>{login.password}</code></p>}
            </div>
          )
        : <p className={css.empty}>{tr('emptySetup')}</p>}

      <div className={css.setting}>
        <div>
          <strong>{tr('saveCert')}</strong>
          <p>{tr('saveCertHint')}</p>
        </div>
        <Switch checked={state.mode === 'saved'} disabled={busy} label={tr('saveCert')} onChange={(on) => { if (on) void send(SETTINGS_ROUTE, { mode: 'saved' }); else setQuestion('memory') }} />
      </div>
      <div className={css.setting}>
        <div>
          <strong>{tr('autoStart')}</strong>
          <p>{tr('autoStartHint')}</p>
        </div>
        <Switch checked={state.autoStart} disabled={busy} label={tr('autoStart')} onChange={(autoStart) => { void send(SETTINGS_ROUTE, { autoStart }) }} />
      </div>
      <form className={css.setting} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { port: wantedPort }) }}>
        <div>
          <strong>{tr('portTitle')}</strong>
          <p>{tr('portHint')}</p>
        </div>
        <div className={css.bar}>
          <Input className={css.method!} value={port} inputMode="numeric" placeholder={tr('portPlaceholder')} aria-label={tr('portAria')} onChange={(event) => { setPort(event.target.value) }} />
          <Button size="sm" variant="outline" type="submit" disabled={busy || wantedPort === state.wantedPort}>{tr('save')}</Button>
        </div>
      </form>
      <form className={css.inside} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { passthrough: parseHosts(hosts) }) }}>
        <section>
          <h3>{tr('hostsTitle')}</h3>
          <p>{tr('hostsHint')}</p>
        </section>
        <textarea className={css.text} rows={3} value={hosts} aria-label={tr('hostsTitle')} spellCheck={false} onChange={(event) => { setHosts(event.target.value) }} />
        <div className={css.bar}><Button size="sm" variant="outline" type="submit" disabled={busy || parseHosts(hosts).join('\n') === passed}>{tr('save')}</Button></div>
      </form>

      {ca && (
        <div className={css.inside}>
          <section>
            <h3>{tr('certTitle')}</h3>
            <dl className={css.pairs}>
              <div><dt>{tr('certName')}</dt><dd>{ca.subject.split('\n').join(', ')}</dd></div>
              <div><dt>SHA-256</dt><dd>{ca.fingerprint}</dd></div>
              <div><dt>{tr('certValidUntil')}</dt><dd>{new Date(ca.notAfter).toLocaleDateString()}</dd></div>
              <div><dt>{tr('certFile')}</dt><dd>{ca.certificatePath}</dd></div>
            </dl>
          </section>
          <div className={css.bar}>
            <a className={css.link} href={CERTIFICATE_ROUTE} download>{tr('download')}</a>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setQuestion('replace') }}>{tr('replace')}</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setQuestion('delete') }}>{tr('delete')}</Button>
          </div>
          {commands && (
            <details className={css.limits}>
              <summary>{tr('trustSummary')}</summary>
              <p>{tr('trustHint')}</p>
              <Command title={tr('mac')} text={commands.mac} tr={tr} />
              <Command title={tr('macUndo')} text={commands.macUndo} tr={tr} />
              <Command title={tr('linux')} text={commands.linux} tr={tr} />
              <Command title={tr('linuxUndo')} text={commands.linuxUndo} tr={tr} />
            </details>
          )}
        </div>
      )}
      <Modal
        open={asked !== undefined} onClose={() => { setQuestion(undefined) }} title={asked === undefined ? '' : tr(asked.title)} closeLabel={tr('close')} tone="warning" description={asked === undefined ? '' : tr(asked.text)}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setQuestion(undefined) }}>{tr('cancel')}</Button>
            <Button variant="primary" onClick={confirm}>{asked === undefined ? '' : tr(asked.yes)}</Button>
          </>
        )}
      >
        {commands && (
          <div className={css.dialog}>
            <p>{tr('trustWarning')}</p>
            <Command title={tr('mac')} text={commands.macUndo} tr={tr} />
            <Command title={tr('linux')} text={commands.linuxUndo} tr={tr} />
          </div>
        )}
      </Modal>
    </>
  )
}
