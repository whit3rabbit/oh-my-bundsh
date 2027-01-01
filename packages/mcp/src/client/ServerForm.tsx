/** Adds a server, or changes one. */
import { useId, useRef, useState } from 'react'
import { Button, Checkbox, IconPlusOutlineRegular, Input, Modal, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { draftFromEntry, emptyDraft, validateDraft } from '../engine/server-form.ts'
import { HELD, PROBLEMS, SAVE_ROUTE, type AuthKind, type DraftRow, type Origin, type Server, type ServerDraft, type State, type Transport } from '../shared.ts'
import { messageOf, post, RequestError } from './api.ts'
import { Confirm } from './Confirm.tsx'
import { Paste } from './Paste.tsx'
import css from './McpPage.module.css'

type Ready = Extract<State, { available: true }>

/** A copy of a server of another app, whose secrets the page does not have. */
export interface Copy { readonly draft: ServerDraft; readonly origin: Origin; readonly label: string }

const savedText = (ref: string | undefined): string | undefined => ref === undefined ? undefined : ref.startsWith(HELD) ? 'Copied when you save' : 'Saved'

function Field({ label, hint, problem, value, onChange, first, ...rest }: { label: string; hint?: string | undefined; /** The id of what is wrong with it. */ problem?: string | undefined; value: string; onChange: (value: string) => void; first?: boolean; type?: string; placeholder?: string; disabled?: boolean }) {
  const id = useId()
  return (
    <div className={css.field}>
      <label htmlFor={id}>{label}</label>
      <Input {...rest} id={id} value={value} autoComplete="off" spellCheck={false} aria-invalid={problem !== undefined || undefined} aria-describedby={[hint !== undefined && `${id}-hint`, problem].filter(Boolean).join(' ') || undefined} data-modal-autofocus={first || undefined} onChange={(event) => { onChange(event.target.value) }} />
      {hint !== undefined && <small id={`${id}-hint`}>{hint}</small>}
    </div>
  )
}

function Rows({ label, one, rows, onChange }: { label: string; one: string; rows: readonly DraftRow[]; onChange: (rows: readonly DraftRow[]) => void }) {
  const change = (index: number, values: Partial<DraftRow>): void => { onChange(rows.map((row, at) => at === index ? { ...row, ...values } : row)) }
  return (
    <fieldset className={css.pairs}>
      <legend>{label}</legend>
      {rows.map((row, index) => (
        <div key={index} className={css.pair}>
          <Input aria-label={`Name of ${one} ${index + 1}`} placeholder="Name" autoComplete="off" spellCheck={false} value={row.key} onChange={(event) => { change(index, { key: event.target.value }) }} />
          <Input aria-label={`Value of ${one} ${index + 1}`} type={row.secret ? 'password' : 'text'} placeholder={savedText(row.ref) ?? 'Value'} autoComplete="off" spellCheck={false}
            value={row.value} onChange={(event) => { change(index, { value: event.target.value }) }} />
          {/* The page does not have the text of a saved secret, so a change of its kind starts empty. */}
          <Checkbox label="Secret" checked={row.secret} onChange={(secret) => { change(index, { secret, ...row.ref !== undefined && { value: '' }, ref: undefined }) }} />
          <Button size="sm" aria-label={`Remove ${one} ${index + 1}`} onClick={() => { onChange(rows.filter((_, at) => at !== index)) }}>×</Button>
        </div>
      ))}
      <Button size="sm" className={css.add} icon={<IconPlusOutlineRegular size={13} />} onClick={() => { onChange([...rows, { key: '', value: '', secret: true }]) }}>{`Add ${one}`}</Button>
    </fieldset>
  )
}

/** Whether an argument is the same after it was a line of the field. */
const fitsLine = (arg: string): boolean => arg !== '' && arg === arg.trim() && !/[\r\n]/u.test(arg)

export function ServerForm({ state, server, copy, refresh, onClose }: { state: Ready; server?: Server | undefined; copy?: Copy | undefined; refresh: () => Promise<State | undefined>; onClose: () => void }) {
  const id = useId()
  const [draft, setDraft] = useState<ServerDraft>(() => server?.raw === undefined ? copy?.draft ?? emptyDraft() : draftFromEntry(server.name, server.raw))
  const [args, setArgs] = useState(() => draft.args.join('\n'))
  const [pasting, setPasting] = useState(false)
  const fixed = !draft.args.every(fitsLine)
  const [shown, setShown] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  // What the person saw when they opened the form. The page itself moves on every two seconds.
  const revision = useRef(state.revision)
  const set = (change: Partial<ServerDraft>): void => { setDraft(before => ({ ...before, ...change })) }
  const complete: ServerDraft = { ...draft, name: draft.name.trim(), args: fixed ? draft.args : args.split('\n').map(arg => arg.trim()).filter(arg => arg !== '') }
  const problems = validateDraft(complete, state.servers.filter(other => other.id !== server?.id).map(other => other.name), server?.raw)
  const problemOf = (start: string): string | undefined => {
    const found = shown ? problems.find(problem => problem.startsWith(start)) : undefined
    return found && `${id}-${found}`
  }
  const local = draft.transport === 'stdio'
  const take = (pasted: ServerDraft): void => {
    setDraft(pasted)
    setArgs(pasted.args.join('\n'))
    setPasting(false)
    setShown(false)
  }

  const save = async (): Promise<void> => {
    setConfirming(false)
    setBusy(true)
    setError(undefined)
    try {
      await post(SAVE_ROUTE, { server: complete, revision: revision.current, ...server !== undefined && { id: server.id }, ...copy !== undefined && { origin: copy.origin } })
      await refresh()
      onClose()
    } catch (failure) {
      setError(messageOf(failure))
      setBusy(false)
      const next = await refresh()
      if (failure instanceof RequestError && failure.conflict && next?.available) revision.current = next.revision
    }
  }
  const submit = (): void => {
    setShown(true)
    if (problems.length > 0) return
    if (local && server?.state !== 'off') setConfirming(true)
    else void save()
  }

  if (confirming) {
    return <Confirm local={{ name: complete.name, command: complete.command.trim(), args: complete.args, folder: complete.cwd }} action="Save and start" onCancel={() => { setConfirming(false) }} onConfirm={() => { void save() }} />
  }
  return (
    <Modal open title={server !== undefined ? `Edit ${server.name}` : copy !== undefined ? `Add a server from ${copy.label}` : 'Add a server'} closeLabel="Close" onClose={onClose} className={css.dialog as string}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>Save</Button>
        </>
      )}>
      <div className={`${css.form} ${css.scroll}`}>
        {copy !== undefined && <p className={css.note}>This makes a copy. {copy.label} keeps its own, and later changes there do not reach bundsh. Values of headers, variables and tokens stay hidden, and bundsh copies them when you save. A key in the address or the arguments is not hidden, and is saved with them.</p>}
        {server === undefined && copy === undefined && (pasting
          ? <Paste onTake={take} onCancel={() => { setPasting(false) }} />
          : <Button size="sm" variant="outline" className={css.add} onClick={() => { setPasting(true) }}>Paste JSON</Button>)}
        <Field first label="Name" problem={problemOf('name-')} value={draft.name} disabled={server !== undefined} hint={server === undefined ? 'Part of the name of each tool. It cannot change later.' : undefined} onChange={(name) => { set({ name }) }} />
        <SegmentedControl<Transport> id={`${id}-transport`} label="Kind of server" value={draft.transport} onChange={(transport) => { set({ transport }) }}
          options={[{ value: 'streamable-http', label: 'Remote' }, { value: 'stdio', label: 'Local program' }]} />
        <div role="tabpanel" id={`${id}-transport-${draft.transport}-panel`} aria-labelledby={`${id}-transport-${draft.transport}`} className={css.form}>
          {local
            ? (
                <>
                  <Field label="Command" problem={problemOf('command-')} value={draft.command} placeholder="npx" hint="The name of a program, or its full path." onChange={(command) => { set({ command }) }} />
                  <div className={css.field}>
                    <label htmlFor={`${id}-args`}>Arguments</label>
                    <textarea id={`${id}-args`} aria-describedby={`${id}-args-hint`} rows={3} spellCheck={false} value={args} disabled={fixed} onChange={(event) => { setArgs(event.target.value) }} />
                    <small id={`${id}-args-hint`}>{fixed ? 'One of them is empty, has several lines or has spaces around it, which this field cannot show. Change them in cordis.patch.yml.' : 'One in each line.'}</small>
                  </div>
                  <Rows label="Environment variables" one="variable" rows={draft.env} onChange={(env) => { set({ env }) }} />
                  <Field label="Folder" value={draft.cwd} placeholder="Your home folder" hint="Where the program runs. Use the full path." onChange={(cwd) => { set({ cwd }) }} />
                </>
              )
            : (
                <>
                  <Field label="Address" problem={problemOf('url-')} value={draft.url} placeholder="https://example.com/mcp" onChange={(url) => { set({ url }) }} />
                  <SegmentedControl<AuthKind> id={`${id}-auth`} label="Sign-in" value={draft.auth} onChange={(auth) => { set({ auth }) }}
                    options={[{ value: 'none', label: 'No sign-in' }, { value: 'token', label: 'Token' }, { value: 'oauth', label: 'OAuth' }]} />
                  <div role="tabpanel" id={`${id}-auth-${draft.auth}-panel`} aria-labelledby={`${id}-auth-${draft.auth}`} className={css.form}>
                    {draft.auth === 'token' && <Field label="Token" problem={problemOf('token-')} type="password" value={draft.token} placeholder={savedText(draft.tokenRef) ?? ''} onChange={(token) => { set({ token }) }} />}
                    {draft.auth === 'oauth' && (
                      <>
                        <p className={css.note}>Save the server, then sign in on this page. Most servers need nothing here.</p>
                        <Field label="Client ID" value={draft.clientId} placeholder="Optional" onChange={(clientId) => { set({ clientId }) }} />
                        <Field label="Scope" value={draft.scope} placeholder="Optional" onChange={(scope) => { set({ scope }) }} />
                      </>
                    )}
                  </div>
                  <Rows label="Headers" one="header" rows={draft.headers} onChange={(headers) => { set({ headers }) }} />
                </>
              )}
        </div>
        {shown && problems.length > 0 && <ul className={css.error} role="alert">{problems.map(problem => <li key={problem} id={`${id}-${problem}`}>{PROBLEMS[problem]}</li>)}</ul>}
        {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
