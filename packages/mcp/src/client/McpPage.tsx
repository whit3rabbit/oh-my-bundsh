/** The MCP servers of the profile, and what each is doing. */
import { useState, type ReactNode } from 'react'
import type { PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconPlusOutlineRegular, Modal, SegmentedTabs, StateDot, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { RECONNECT_ROUTE, REMOVE_ROUTE, SWITCH_ROUTE, TEST_ROUTE, type OtherServer, type Server, type State, type TestResult } from '../shared.ts'
import { messageOf, post, useServers } from './api.ts'
import { AppsTab } from './AppsTab.tsx'
import { Confirm, type Local } from './Confirm.tsx'
import { ServerForm } from './ServerForm.tsx'
import { connectionText, errorOf, statusOf, targetOf } from './text.ts'
import css from './McpPage.module.css'

type Dialog = { kind: 'add' } | { kind: 'edit' | 'remove' | 'start'; server: Server }
interface Note { readonly failed: boolean; readonly text: string }

function localOf({ name, raw }: Server): Local {
  const folder = String(raw?.cwd ?? '')
  return {
    name, folder, startFolder: folder.trim() === '', args: Array.isArray(raw?.args) ? raw.args.map(String) : [],
    ...raw !== undefined && { command: String(raw.command ?? '') },
  }
}

function resultOf(result: TestResult): Note {
  if (!result.ok) return { failed: true, text: `The test failed: ${result.message}` }
  if (result.tools.length === 0) return { failed: false, text: 'It works, but has no tools.' }
  return { failed: false, text: `It works. Tools: ${result.tools.join(', ')}${result.truncated ? ' and more' : ''}` }
}

function Other({ name, connection }: OtherServer) {
  const { dot, text } = connectionText(connection)
  const error = errorOf({ connection })
  return (
    <li className={css.row}>
      <StateDot state={dot} />
      <div className={css.name}>{name}</div>
      <span className={css.status}>{text}</span>
      {error !== undefined && <p className={css.error}>{error}</p>}
    </li>
  )
}

function Row({ server, busy, note, account, onSwitch, onTest, onReconnect, onOpen }: {
  server: Server
  busy: boolean
  note: Note | undefined
  account: ReactNode
  onSwitch: (on: boolean) => void
  onTest: () => void
  onReconnect: () => void
  onOpen: (kind: 'edit' | 'remove') => void
}) {
  const { name, state, raw, inherited } = server
  const { dot, text } = statusOf(server)
  const error = errorOf(server)
  return (
    <li className={css.row} data-server={name}>
      <StateDot state={dot} />
      <div className={css.name}>{name}</div>
      <span className={css.status}>{text}</span>
      <Switch label={`Use ${name}`} checked={state !== 'off'} disabled={busy} onChange={onSwitch} />
      <div className={css.target}>{targetOf(server)}</div>
      {error !== undefined && <p className={css.error}>{error}</p>}
      {account}
      <div className={css.actions}>
        {state === 'on' && <Button size="sm" variant="outline" disabled={busy} onClick={onTest}>Test</Button>}
        {state === 'on' && <Button size="sm" variant="outline" disabled={busy} onClick={onReconnect}>Reconnect</Button>}
        {raw !== undefined && <Button size="sm" variant="outline" disabled={busy} onClick={() => { onOpen('edit') }}>Edit</Button>}
        {!inherited && <Button size="sm" variant="outline" disabled={busy} onClick={() => { onOpen('remove') }}>Remove</Button>}
      </div>
      <div role="status" style={{ display: 'contents' }}>{note !== undefined && <p className={note.failed ? css.error : css.note}>{note.text}</p>}</div>
    </li>
  )
}

function Servers({ state, offline, refresh, renderFactorySlot }: { state: Extract<State, { available: true }>; offline: boolean; refresh: () => Promise<State | undefined> } & PropsRenderFactories) {
  const [dialog, setDialog] = useState<Dialog>()
  const [busy, setBusy] = useState<string>()
  const [notes, setNotes] = useState<Readonly<Record<string, Note | undefined>>>({})
  const { revision, servers, others } = state
  const close = (): void => { setDialog(undefined) }
  /** Runs one thing at a time, and says under its server how it went. */
  const act = async (id: string, run: () => Promise<Note | undefined>): Promise<void> => {
    setBusy(id)
    setNotes(before => ({ ...before, [id]: undefined }))
    let note: Note | undefined
    try { note = await run() } catch (error) { note = { failed: true, text: messageOf(error) } }
    await refresh()
    setNotes(before => ({ ...before, [id]: note }))
    setBusy(undefined)
  }
  const change = (server: Server, route: string, body: object = {}): void => {
    close()
    void act(server.id, async () => { await post(route, { revision, id: server.id, ...body }); return undefined })
  }
  const turn = (server: Server, on: boolean): void => {
    if (on && server.raw?.transport !== 'streamable-http') setDialog({ kind: 'start', server })
    else change(server, SWITCH_ROUTE, { enabled: on })
  }
  return (
    <>
      <section className={css.group} aria-labelledby="bundsh-mcp-yours">
        <div className={css.heading}>
          <h2 id="bundsh-mcp-yours">Your servers</h2>
          <Button size="sm" variant="outline" icon={<IconPlusOutlineRegular size={13} />} disabled={offline} onClick={() => { setDialog({ kind: 'add' }) }}>Add a server</Button>
        </div>
        {servers.length === 0
          ? <p className={css.empty}>No servers yet. A server gives the agent more tools, such as those of an issue tracker or a database.</p>
          : (
              <ul className={css.rows}>
                {servers.map(server => (
                  <Row key={server.id} server={server} busy={offline || busy !== undefined} note={busy === server.id ? { failed: false, text: 'One moment…' } : notes[server.id]}
                    account={server.state === 'on' && server.raw?.oauth !== undefined
                      ? <div className={css.account}>{renderFactorySlot('connector.account', { account: `mcp:${server.name}`, presentation: 'section' })}</div>
                      : null}
                    onSwitch={(on) => { turn(server, on) }}
                    onTest={() => { void act(server.id, async () => resultOf(await post<TestResult>(TEST_ROUTE, { name: server.name }))) }}
                    onReconnect={() => { void act(server.id, async () => { await post(RECONNECT_ROUTE, { name: server.name }); return undefined }) }}
                    onOpen={(kind) => { setDialog({ kind, server }) }} />
                ))}
              </ul>
            )}
      </section>
      {others.length > 0 && (
        <section className={css.group} aria-labelledby="bundsh-mcp-others">
          <h2 id="bundsh-mcp-others">Other servers</h2>
          <p className={css.note}>From Claude Code plugins, which you manage under Skills, or from the settings of the engine.</p>
          <ul className={css.rows}>{others.map(other => <Other key={other.name} {...other} />)}</ul>
        </section>
      )}
      {dialog?.kind === 'add' && <ServerForm state={state} refresh={refresh} onClose={close} />}
      {dialog?.kind === 'edit' && <ServerForm state={state} server={dialog.server} refresh={refresh} onClose={close} />}
      {dialog?.kind === 'start' && <Confirm local={localOf(dialog.server)} action="Start" onCancel={close} onConfirm={() => { change(dialog.server, SWITCH_ROUTE, { enabled: true }) }} />}
      {dialog?.kind === 'remove' && (
        <Modal open title={`Remove ${dialog.server.name}?`} closeLabel="Close" onClose={close}
          footer={(
            <>
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button variant="primary" onClick={() => { change(dialog.server, REMOVE_ROUTE) }}>Remove</Button>
            </>
          )}>
          <p className={css.confirm}>This also deletes the secrets and the sign-in that bundsh saved for it.</p>
        </Modal>
      )}
    </>
  )
}

const TABS = [['yours', 'Your servers'], ['apps', 'From other apps']] as const
type Tab = (typeof TABS)[number][0]
const tabOf = ([value, label]: (typeof TABS)[number]) => ({ value, label, id: `bundsh-mcp-tab-${value}`, panelId: `bundsh-mcp-panel-${value}` })

export function McpPage({ renderFactorySlot }: PropsRuntime<'main'> & PropsRenderFactories) {
  const { state, error, refresh } = useServers()
  const [tab, setTab] = useState<Tab>('yours')
  const offline = error !== undefined
  return (
    <main className={css.main}>
      <div className={css.column}>
        <h1>MCP</h1>
        <p className={css.intro}>Connect the agent to the tools of other programs and services.</p>
        {error !== undefined && <p className={css.problem} role="alert">{error}</p>}
        {state?.available === false
          ? <p className={css.empty}>This profile has no support for MCP servers.</p>
          : (
              <>
                <SegmentedTabs<Tab> label="MCP servers" size="sm" className={css.tabs} value={tab} onChange={setTab} items={[tabOf(TABS[0]), tabOf(TABS[1])]} />
                <div role="tabpanel" id={`bundsh-mcp-panel-${tab}`} aria-labelledby={`bundsh-mcp-tab-${tab}`}>
                  {state !== undefined && (tab === 'yours'
                    ? <Servers state={state} offline={offline} refresh={refresh} renderFactorySlot={renderFactorySlot} />
                    : <AppsTab state={state} offline={offline} refresh={refresh} />)}
                </div>
              </>
            )}
      </div>
    </main>
  )
}
