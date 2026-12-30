/** How programs and browsers use the proxy, and the certificate that they have to trust. */
import { useState } from 'react'
import { Button, Input, Modal, SegmentedControl, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { CA_ROUTE, CERTIFICATE_ROUTE, SETTINGS_ROUTE, type State } from '../shared.ts'
import { parseHosts, setVariables, trustCommands, type Shell } from '../view.ts'
import css from './InspectionPage.module.css'
import type { Inspection } from './useInspection.ts'

function Command({ title, text }: { title: string; text: string }) {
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
        <Button size="sm" variant="outline" aria-label={`Copy: ${title}`} onClick={copy}>{copied ? 'Copied' : 'Copy'}</Button>
      </div>
      <pre tabIndex={0}>{text}</pre>
    </section>
  )
}

type Question = 'replace' | 'delete' | 'memory'

const QUESTIONS: Record<Question, { title: string; text: string; yes: string }> = {
  replace: { title: 'Replace the certificate?', text: 'Programs and browsers that trust the present one refuse the new one until you set them up again. The password changes, too.', yes: 'Replace' },
  delete: { title: 'Delete the certificate?', text: 'This stops the proxy and deletes the key. The next start makes a new one.', yes: 'Delete' },
  memory: { title: 'Keep the key only in memory?', text: 'This deletes the saved key and password and makes new ones, which are gone when bundsh stops.', yes: 'Delete the saved key' },
}

export function SetupView({ state, busy, send }: { state: State } & Pick<Inspection, 'busy' | 'send'>) {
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
              <p>Run these in a terminal, then start the program there. They are valid only in that terminal. They hold the password of the proxy, so do not share them.</p>
              <SegmentedControl id="bundsh-ssl-shell" value={shell} onChange={setShell} label="Shell" options={[{ value: 'posix', label: 'bash and zsh' }, { value: 'fish', label: 'fish' }, { value: 'powershell', label: 'PowerShell' }]} />
              <div id={`bundsh-ssl-shell-${shell}-panel`} role="tabpanel" aria-labelledby={`bundsh-ssl-shell-${shell}`}><Command title="For a program" text={setVariables(env, shell)} /></div>
              {browserFlags !== undefined && <Command title="For Chrome or Chromium, with a profile of its own (add --user-data-dir)" text={browserFlags} />}
              {login && <p>The browser then asks for a name and a password: <code>{login.user}</code> and <code>{login.password}</code></p>}
            </div>
          )
        : <p className={css.empty}>Turn the proxy on to see how a program uses it.</p>}

      <div className={css.setting}>
        <div>
          <strong>Save the certificate</strong>
          <p>So that programs that trust it still do after a restart. Its key and the password of the proxy are then in files, which every program of yours can read, and also an agent with only reading rights. If your system trusts the certificate, whoever has the key can pretend to be any website to you.</p>
        </div>
        <Switch checked={state.mode === 'saved'} disabled={busy} label="Save the certificate" onChange={(on) => { if (on) void send(SETTINGS_ROUTE, { mode: 'saved' }); else setQuestion('memory') }} />
      </div>
      <div className={css.setting}>
        <div>
          <strong>Start with bundsh</strong>
          <p>Turns the proxy on each time bundsh starts.</p>
        </div>
        <Switch checked={state.autoStart} disabled={busy} label="Start with bundsh" onChange={(autoStart) => { void send(SETTINGS_ROUTE, { autoStart }) }} />
      </div>
      <form className={css.setting} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { port: wantedPort }) }}>
        <div>
          <strong>Port</strong>
          <p>Empty for any free one.</p>
        </div>
        <div className={css.bar}>
          <Input className={css.method!} value={port} inputMode="numeric" placeholder="Any" aria-label="Port" onChange={(event) => { setPort(event.target.value) }} />
          <Button size="sm" variant="outline" type="submit" disabled={busy || wantedPort === state.wantedPort}>Save</Button>
        </div>
      </form>
      <form className={css.inside} onSubmit={(event) => { event.preventDefault(); void send(SETTINGS_ROUTE, { passthrough: parseHosts(hosts) }) }}>
        <section>
          <h3>Hosts that are not opened up</h3>
          <p>One on each line, such as bank.example or *.bank.example. Their connections pass as they are, and you see only the host and how much was sent.</p>
        </section>
        <textarea className={css.text} rows={3} value={hosts} aria-label="Hosts that are not opened up" spellCheck={false} onChange={(event) => { setHosts(event.target.value) }} />
        <div className={css.bar}><Button size="sm" variant="outline" type="submit" disabled={busy || parseHosts(hosts).join('\n') === passed}>Save</Button></div>
      </form>

      {ca && (
        <div className={css.inside}>
          <section>
            <h3>Certificate</h3>
            <dl className={css.pairs}>
              <div><dt>Name</dt><dd>{ca.subject.split('\n').join(', ')}</dd></div>
              <div><dt>SHA-256</dt><dd>{ca.fingerprint}</dd></div>
              <div><dt>Valid until</dt><dd>{new Date(ca.notAfter).toLocaleDateString()}</dd></div>
              <div><dt>File</dt><dd>{ca.certificatePath}</dd></div>
            </dl>
          </section>
          <div className={css.bar}>
            <a className={css.link} href={CERTIFICATE_ROUTE} download>Download</a>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setQuestion('replace') }}>Replace</Button>
            <Button size="sm" variant="outline" disabled={busy} onClick={() => { setQuestion('delete') }}>Delete</Button>
          </div>
          {commands && (
            <details className={css.limits}>
              <summary>Trust it in the whole system</summary>
              <p>Only for programs that ignore the variables. bundsh never does this by itself. Undo it when you are done.</p>
              <Command title="macOS" text={commands.mac} />
              <Command title="macOS, undo" text={commands.macUndo} />
              <Command title="Debian and Ubuntu" text={commands.linux} />
              <Command title="Debian and Ubuntu, undo" text={commands.linuxUndo} />
            </details>
          )}
        </div>
      )}
      <Modal
        open={asked !== undefined} onClose={() => { setQuestion(undefined) }} title={asked?.title ?? ''} closeLabel="Close" tone="warning" description={asked?.text ?? ''}
        footer={(
          <>
            <Button variant="outline" onClick={() => { setQuestion(undefined) }}>Cancel</Button>
            <Button variant="primary" onClick={confirm}>{asked?.yes}</Button>
          </>
        )}
      >
        {commands && (
          <div className={css.dialog}>
            <p>If your system trusts the present certificate, take that back first. bundsh cannot do it for you.</p>
            <Command title="macOS" text={commands.macUndo} />
            <Command title="Debian and Ubuntu" text={commands.linuxUndo} />
          </div>
        )}
      </Modal>
    </>
  )
}
