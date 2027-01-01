/** Adds a server, or changes one. */
import { useId, useRef, useState } from 'react'
import { Button, Checkbox, IconPlusOutlineRegular, Input, Modal, SegmentedControl } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { draftFromEntry, emptyDraft, validateDraft } from '../engine/server-form.ts'
import { HELD, SAVE_ROUTE, type AuthKind, type DraftProblem, type DraftRow, type Origin, type Server, type ServerDraft, type State, type Transport } from '../shared.ts'
import { messageOf, post, RequestError } from './api.ts'
import { Confirm } from './Confirm.tsx'
import type { Key, Tr } from './locales.ts'
import { Paste } from './Paste.tsx'
import css from './McpPage.module.css'

type Ready = Extract<State, { available: true }>

/** The problems of `validateDraft`, each said in the language of the page. */
const PROBLEM_KEYS: Record<DraftProblem, Key> = {
  'name-invalid': 'problemNameInvalid',
  'name-taken': 'problemNameTaken',
  'name-oauth': 'problemNameOauth',
  'url-invalid': 'problemUrlInvalid',
  'command-missing': 'problemCommandMissing',
  'token-missing': 'problemTokenMissing',
  'row-key-missing': 'problemRowKeyMissing',
  'row-key-duplicate': 'problemRowKeyDuplicate',
  'row-key-reserved': 'problemRowKeyReserved',
  'row-secret-missing': 'problemRowSecretMissing',
  'authorization-header': 'problemAuthorizationHeader',
}

/** A copy of a server of another app, whose secrets the page does not have. */
export interface Copy { readonly draft: ServerDraft; readonly origin: Origin; readonly label: string }

const savedText = (ref: string | undefined, tr: Tr): string | undefined => ref === undefined ? undefined : tr(ref.startsWith(HELD) ? 'copiedPlaceholder' : 'savedPlaceholder')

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

function Rows({ label, one, rows, onChange, tr }: { label: string; one: string; rows: readonly DraftRow[]; onChange: (rows: readonly DraftRow[]) => void; tr: Tr }) {
  const change = (index: number, values: Partial<DraftRow>): void => { onChange(rows.map((row, at) => at === index ? { ...row, ...values } : row)) }
  return (
    <fieldset className={css.pairs}>
      <legend>{label}</legend>
      {rows.map((row, index) => (
        <div key={index} className={css.pair}>
          <Input aria-label={tr('rowNameAria', { one, index: index + 1 })} placeholder={tr('namePlaceholder')} autoComplete="off" spellCheck={false} value={row.key} onChange={(event) => { change(index, { key: event.target.value }) }} />
          <Input aria-label={tr('rowValueAria', { one, index: index + 1 })} type={row.secret ? 'password' : 'text'} placeholder={savedText(row.ref, tr) ?? tr('valuePlaceholder')} autoComplete="off" spellCheck={false}
            value={row.value} onChange={(event) => { change(index, { value: event.target.value }) }} />
          {/* The page does not have the text of a saved secret, so a change of its kind starts empty. */}
          <Checkbox label={tr('secret')} checked={row.secret} onChange={(secret) => { change(index, { secret, ...row.ref !== undefined && { value: '' }, ref: undefined }) }} />
          <Button size="sm" aria-label={tr('rowRemoveAria', { one, index: index + 1 })} onClick={() => { onChange(rows.filter((_, at) => at !== index)) }}>×</Button>
        </div>
      ))}
      <Button size="sm" className={css.add} icon={<IconPlusOutlineRegular size={13} />} onClick={() => { onChange([...rows, { key: '', value: '', secret: true }]) }}>{tr('addOne', { one })}</Button>
    </fieldset>
  )
}

/** Whether an argument is the same after it was a line of the field. */
const fitsLine = (arg: string): boolean => arg !== '' && arg === arg.trim() && !/[\r\n]/u.test(arg)

export function ServerForm({ state, server, copy, refresh, onClose, tr }: { state: Ready; server?: Server | undefined; copy?: Copy | undefined; refresh: () => Promise<State | undefined>; onClose: () => void; tr: Tr }) {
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
    return <Confirm local={{ name: complete.name, command: complete.command.trim(), args: complete.args, folder: complete.cwd }} action={tr('confirmSaveStart')} onCancel={() => { setConfirming(false) }} onConfirm={() => { void save() }} tr={tr} />
  }
  return (
    <Modal open title={server !== undefined ? tr('editServer', { name: server.name }) : copy !== undefined ? tr('addServerFrom', { app: copy.label }) : tr('addServer')} closeLabel={tr('close')} onClose={onClose} className={css.dialog as string}
      footer={(
        <>
          <Button variant="outline" onClick={onClose}>{tr('cancel')}</Button>
          <Button variant="primary" disabled={busy} onClick={submit}>{tr('save')}</Button>
        </>
      )}>
      <div className={`${css.form} ${css.scroll}`}>
        {copy !== undefined && <p className={css.note}>{tr('copyNote', { app: copy.label })}</p>}
        {server === undefined && copy === undefined && (pasting
          ? <Paste onTake={take} onCancel={() => { setPasting(false) }} tr={tr} />
          : <Button size="sm" variant="outline" className={css.add} onClick={() => { setPasting(true) }}>{tr('pasteJson')}</Button>)}
        <Field first label={tr('name')} problem={problemOf('name-')} value={draft.name} disabled={server !== undefined} hint={server === undefined ? tr('nameHint') : undefined} onChange={(name) => { set({ name }) }} />
        <SegmentedControl<Transport> id={`${id}-transport`} label={tr('kindOfServer')} value={draft.transport} onChange={(transport) => { set({ transport }) }}
          options={[{ value: 'streamable-http', label: tr('transportRemote') }, { value: 'stdio', label: tr('transportLocal') }]} />
        <div role="tabpanel" id={`${id}-transport-${draft.transport}-panel`} aria-labelledby={`${id}-transport-${draft.transport}`} className={css.form}>
          {local
            ? (
                <>
                  <Field label={tr('command')} problem={problemOf('command-')} value={draft.command} placeholder="npx" hint={tr('commandHint')} onChange={(command) => { set({ command }) }} />
                  <div className={css.field}>
                    <label htmlFor={`${id}-args`}>{tr('argsLabel')}</label>
                    <textarea id={`${id}-args`} aria-describedby={`${id}-args-hint`} rows={3} spellCheck={false} value={args} disabled={fixed} onChange={(event) => { setArgs(event.target.value) }} />
                    <small id={`${id}-args-hint`}>{fixed ? tr('argsFixedHint') : tr('argsHint')}</small>
                  </div>
                  <Rows label={tr('envLabel')} one={tr('envOne')} rows={draft.env} onChange={(env) => { set({ env }) }} tr={tr} />
                  <Field label={tr('folder')} value={draft.cwd} placeholder={tr('folderPlaceholder')} hint={tr('folderHint')} onChange={(cwd) => { set({ cwd }) }} />
                </>
              )
            : (
                <>
                  <Field label={tr('address')} problem={problemOf('url-')} value={draft.url} placeholder="https://example.com/mcp" onChange={(url) => { set({ url }) }} />
                  <SegmentedControl<AuthKind> id={`${id}-auth`} label={tr('signIn')} value={draft.auth} onChange={(auth) => { set({ auth }) }}
                    options={[{ value: 'none', label: tr('authNone') }, { value: 'token', label: tr('authToken') }, { value: 'oauth', label: tr('authOauth') }]} />
                  <div role="tabpanel" id={`${id}-auth-${draft.auth}-panel`} aria-labelledby={`${id}-auth-${draft.auth}`} className={css.form}>
                    {draft.auth === 'token' && <Field label={tr('tokenLabel')} problem={problemOf('token-')} type="password" value={draft.token} placeholder={savedText(draft.tokenRef, tr) ?? ''} onChange={(token) => { set({ token }) }} />}
                    {draft.auth === 'oauth' && (
                      <>
                        <p className={css.note}>{tr('oauthNote')}</p>
                        <Field label={tr('clientId')} value={draft.clientId} placeholder={tr('optional')} onChange={(clientId) => { set({ clientId }) }} />
                        <Field label={tr('scope')} value={draft.scope} placeholder={tr('optional')} onChange={(scope) => { set({ scope }) }} />
                      </>
                    )}
                  </div>
                  <Rows label={tr('headersLabel')} one={tr('headerOne')} rows={draft.headers} onChange={(headers) => { set({ headers }) }} tr={tr} />
                </>
              )}
        </div>
        {shown && problems.length > 0 && <ul className={css.error} role="alert">{problems.map(problem => <li key={problem} id={`${id}-${problem}`}>{tr(PROBLEM_KEYS[problem])}</li>)}</ul>}
        {error !== undefined && <p className={css.error} role="alert">{error}</p>}
      </div>
    </Modal>
  )
}
