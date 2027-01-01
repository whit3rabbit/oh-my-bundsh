/** The MCP servers of the profile, and what each is doing. */
import { useMemo, useState, type ReactNode } from 'react'
import type { PropsRenderFactories, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, IconPlusOutlineRegular, Modal, SegmentedTabs, StateDot, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { RECONNECT_ROUTE, REMOVE_ROUTE, SWITCH_ROUTE, TEST_ROUTE, type OtherServer, type Server, type State, type TestResult } from '../shared.ts'
import { messageOf, post, useServers } from './api.ts'
import { AppsTab } from './AppsTab.tsx'
import { Confirm, type Local } from './Confirm.tsx'
import { en, type Key, type Tr } from './locales.ts'
import { ServerForm } from './ServerForm.tsx'
import { connectionText, errorOf, statusOf, targetOf } from './text.ts'
import css from './McpPage.module.css'

type Dialog = { kind: 'add' } | { kind: 'edit' | 'remove' | 'start'; server: Server }
interface Note { readonly failed: boolean; readonly text: string }

export interface PageInjected { readonly t?: Tr }

/** English text for a key, with `{name}` interpolation. Compositions without an injected `t` (the tests) read it. */
const enOf = (key: Key, params?: Record<string, string | number>): string => {
  let text = en[key] ?? key
  if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
  return text
}

function localOf({ name, raw }: Server): Local {
  const folder = String(raw?.cwd ?? '')
  return {
    name, folder, startFolder: folder.trim() === '', args: Array.isArray(raw?.args) ? raw.args.map(String) : [],
    ...raw !== undefined && { command: String(raw.command ?? '') },
  }
}

function resultOf(result: TestResult, tr: Tr): Note {
  if (!result.ok) return { failed: true, text: tr('testFailed', { message: result.message }) }
  if (result.tools.length === 0) return { failed: false, text: tr('worksNoTools') }
  return { failed: false, text: tr('worksTools', { tools: result.tools.join(', ') }) + (result.truncated ? tr('worksMore') : '') }
}

function Other({ name, connection, tr }: OtherServer & { tr: Tr }) {
  const { dot, text } = connectionText(connection, tr)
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

function Row({ server, busy, note, account, tr, onSwitch, onTest, onReconnect, onOpen }: {
  server: Server
  busy: boolean
  note: Note | undefined
  account: ReactNode
  tr: Tr
  onSwitch: (on: boolean) => void
  onTest: () => void
  onReconnect: () => void
  onOpen: (kind: 'edit' | 'remove') => void
}) {
  const { name, state, raw, inherited } = server
  const { dot, text } = statusOf(server, tr)
  const error = errorOf(server)
  return (
    <li className={css.row} data-server={name}>
      <StateDot state={dot} />
      <div className={css.name}>{name}</div>
      <span className={css.status}>{text}</span>
      <Switch label={tr('useServer', { name })} checked={state !== 'off'} disabled={busy} onChange={onSwitch} />
      <div className={css.target}>{targetOf(server, tr)}</div>
      {error !== undefined && <p className={css.error}>{error}</p>}
      {account}
      <div className={css.actions}>
        {state === 'on' && <Button size="sm" variant="outline" disabled={busy} aria-label={`${tr('test')}: ${name}`} onClick={onTest}>{tr('test')}</Button>}
        {state === 'on' && <Button size="sm" variant="outline" disabled={busy} aria-label={`${tr('reconnect')}: ${name}`} onClick={onReconnect}>{tr('reconnect')}</Button>}
        {raw !== undefined && <Button size="sm" variant="outline" disabled={busy} aria-label={`${tr('edit')}: ${name}`} onClick={() => { onOpen('edit') }}>{tr('edit')}</Button>}
        {!inherited && <Button size="sm" variant="outline" disabled={busy} aria-label={`${tr('remove')}: ${name}`} onClick={() => { onOpen('remove') }}>{tr('remove')}</Button>}
      </div>
      <div role="status" style={{ display: 'contents' }}>{note !== undefined && <p className={note.failed ? css.error : css.note}>{note.text}</p>}</div>
    </li>
  )
}

function Servers({ state, offline, refresh, renderFactorySlot, tr }: { state: Extract<State, { available: true }>; offline: boolean; refresh: () => Promise<State | undefined>; tr: Tr } & PropsRenderFactories) {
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
          <h2 id="bundsh-mcp-yours">{tr('yourServers')}</h2>
          <Button size="sm" variant="outline" icon={<IconPlusOutlineRegular size={13} />} disabled={offline} onClick={() => { setDialog({ kind: 'add' }) }}>{tr('addServer')}</Button>
        </div>
        {servers.length === 0
          ? <p className={css.empty}>{tr('noServers')}</p>
          : (
              <ul className={css.rows}>
                {servers.map(server => (
                  <Row key={server.id} server={server} busy={offline || busy !== undefined} note={busy === server.id ? { failed: false, text: tr('oneMoment') } : notes[server.id]} tr={tr}
                    account={server.state === 'on' && server.raw?.oauth !== undefined
                      ? <div className={css.account}>{renderFactorySlot('connector.account', { account: `mcp:${server.name}`, presentation: 'section' })}</div>
                      : null}
                    onSwitch={(on) => { turn(server, on) }}
                    onTest={() => { void act(server.id, async () => resultOf(await post<TestResult>(TEST_ROUTE, { name: server.name }), tr)) }}
                    onReconnect={() => { void act(server.id, async () => { await post(RECONNECT_ROUTE, { name: server.name }); return undefined }) }}
                    onOpen={(kind) => { setDialog({ kind, server }) }} />
                ))}
              </ul>
            )}
      </section>
      {others.length > 0 && (
        <section className={css.group} aria-labelledby="bundsh-mcp-others">
          <h2 id="bundsh-mcp-others">{tr('otherServers')}</h2>
          <p className={css.note}>{tr('othersNote')}</p>
          <ul className={css.rows}>{others.map(other => <Other key={other.name} {...other} tr={tr} />)}</ul>
        </section>
      )}
      {dialog?.kind === 'add' && <ServerForm state={state} refresh={refresh} onClose={close} tr={tr} />}
      {dialog?.kind === 'edit' && <ServerForm state={state} server={dialog.server} refresh={refresh} onClose={close} tr={tr} />}
      {dialog?.kind === 'start' && <Confirm local={localOf(dialog.server)} action={tr('confirmStart')} onCancel={close} onConfirm={() => { change(dialog.server, SWITCH_ROUTE, { enabled: true }) }} tr={tr} />}
      {dialog?.kind === 'remove' && (
        <Modal open title={tr('removeConfirm', { name: dialog.server.name })} closeLabel={tr('close')} onClose={close}
          footer={(
            <>
              <Button variant="outline" onClick={close}>{tr('cancel')}</Button>
              <Button variant="primary" onClick={() => { change(dialog.server, REMOVE_ROUTE) }}>{tr('remove')}</Button>
            </>
          )}>
          <p className={css.confirm}>{tr('removeNote')}</p>
        </Modal>
      )}
    </>
  )
}

type Tab = 'yours' | 'apps'
const tabOf = (value: Tab, label: string) => ({ value, label, id: `bundsh-mcp-tab-${value}`, panelId: `bundsh-mcp-panel-${value}` })

export function McpPage({ renderFactorySlot, t }: PropsRuntime<'main'> & PropsRenderFactories & PageInjected) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? enOf, [t])
  const { state, error, refresh } = useServers()
  const [tab, setTab] = useState<Tab>('yours')
  const offline = error !== undefined
  return (
    <main className={css.main}>
      <div className={css.column}>
        <h1>{tr('title')}</h1>
        <p className={css.intro}>{tr('intro')}</p>
        {error !== undefined && <p className={css.problem} role="alert">{error}</p>}
        {state?.available === false
          ? <p className={css.empty}>{tr('noSupport')}</p>
          : (
              <>
                <SegmentedTabs<Tab> label={tr('tabsLabel')} size="sm" className={css.tabs} value={tab} onChange={setTab} items={[tabOf('yours', tr('yourServers')), tabOf('apps', tr('otherApps'))]} />
                <div role="tabpanel" id={`bundsh-mcp-panel-${tab}`} aria-labelledby={`bundsh-mcp-tab-${tab}`}>
                  {state !== undefined && (tab === 'yours'
                    ? <Servers state={state} offline={offline} refresh={refresh} renderFactorySlot={renderFactorySlot} tr={tr} />
                    : <AppsTab state={state} offline={offline} refresh={refresh} tr={tr} />)}
                </div>
              </>
            )}
      </div>
    </main>
  )
}
