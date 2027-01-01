/** Settings > Auto mode: who judges tool calls. Every change is saved at once, like on the engine's own pages. */
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { API, AUTO_NS, BERT_KEY, INSTRUCTIONS, MAX_CHARS, ROUTER_PROVIDER, SERVICES, WAIT_SECONDS, addressProblem, destinationOf, isLocal, keyOf, limitOf, readChoice, type Choice, type Kind, type Scope, type ServiceId, type Status, type TestResult, type Tuning } from '../shared.ts'
import { hostText } from './host-text.ts'
import { en, type Key } from './locales.ts'
import css from './AutoPage.module.css'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
type Translate = (key: Key, params?: Record<string, string | number>) => string
interface Model { readonly id: string; readonly name: string; readonly reasoning?: { readonly efforts: readonly { readonly id: string; readonly name: string }[] } }
interface Catalog { readonly groups: readonly { readonly id: string; readonly name: string; readonly models: readonly Model[] }[] }
interface View { readonly ns: string; readonly value: unknown; readonly revision: number }

/** `source` is "file" for a key that was saved in the app, and "env" for one from the environment. */
interface KeyState { readonly configured: boolean; readonly source?: string }

export interface AutoRemote {
  settings: {
    describe(): Promise<Result<{ writable: boolean; namespaces: readonly View[] }>>
    mutate(ns: string, ops: { op: 'set'; path: string[]; value: unknown }[], revision: number | undefined): Promise<Result<View>>
  }
  models: { catalog(): Promise<Result<Catalog>> }
  credentials: {
    describe(refs: string[]): Promise<Result<Record<string, KeyState>>>
    set(ref: string, value: string): Promise<Result<unknown>>
    unset(ref: string): Promise<Result<unknown>>
  }
}

export interface AutoPageInjected {
  readonly remote: AutoRemote
  readonly t: Translate
  readonly onChanged: (listener: () => void) => () => void
}

/** How often the page asks again while auto mode is on but does not protect yet. */
const ASK_AGAIN = 2_000

interface Offer { readonly provider: string; readonly providerName: string; readonly model: string; readonly name: string; readonly efforts: readonly { readonly id: string; readonly name: string }[] }

const KINDS: readonly [Kind, Key, Key][] = [
  ['bert', 'kindBert', 'kindBertHint'],
  ['jev', 'kindJev', 'kindJevHint'],
  ['text', 'kindText', 'kindTextHint'],
]
const SCOPES: readonly [Scope, Key, Key][] = [
  ['destructive', 'scopeDestructive', 'scopeDestructiveHint'],
  ['all', 'scopeAll', 'scopeAllHint'],
]

function valueOf<T>(result: Result<T>): T {
  if (!result.ok) throw new Error(result.error.message)
  return result.value
}
const messageOf = (cause: unknown): string => cause instanceof Error ? cause.message : String(cause)
const percent = (p: number): string => `${Math.round(p * 100)}%`

const whole = ({ min, max }: { min: number; max: number }) => (value: string): string | undefined =>
  /^\d{1,6}$/u.test(value) && Number(value) >= min && Number(value) <= max ? undefined : `A whole number from ${min} to ${max}`
/** Another model's scores mean something else, so a limit does not follow to it. */
const withoutLimit = <T extends Tuning>({ askAt: _askAt, ...rest }: T): Omit<T, 'askAt'> => rest

async function request<T>(path: string, method: 'GET' | 'POST' = 'POST'): Promise<T> {
  const response = await fetch(`${API}/${path}`, { method, credentials: 'same-origin', ...method === 'POST' && { headers: { 'x-bundsh-auto': '1' } } })
  if (!response.ok) throw new Error(`The request failed (${response.status}).`)
  return await response.json() as T
}

/** Errors this page or its helpers raise in words, so that they translate. The rest pass through as they are. */
const KNOWN_ERRORS: Record<string, Key> = {
  'The engine has no settings for this plugin': 'noSettings',
  'The address is not a full one, such as https://example.com/v1': 'addressIncomplete',
  'The address must not contain a password. Save it as the key': 'addressPassword',
  'The address must begin with https://, except on this computer': 'addressHttps',
}

function explain(text: string, tr: Translate): string {
  const failed = /^The request failed \((\d+)\)\.$/u.exec(text)
  if (failed?.[1] !== undefined) return tr('requestFailed', { status: failed[1] })
  const whole = /^A whole number from (\d+) to (\d+)$/u.exec(text)
  if (whole?.[1] !== undefined && whole?.[2] !== undefined) return tr('wholeNumber', { min: whole[1], max: whole[2] })
  const kept = /^Not saved: (.+)$/u.exec(text)
  if (kept?.[1] !== undefined) return tr('notSaved', { reason: kept[1] })
  const known = KNOWN_ERRORS[text]
  return known === undefined ? hostText(text, tr) : tr(known)
}

/** A check says why a value is wrong. Its words come back translated. */
const sayProblem = (check: (value: string) => string | undefined, tr: Translate) => (value: string): string | undefined => {
  const why = check(value)
  return why === undefined ? undefined : explain(why, tr)
}

function Options<T extends string>({ legend, options, value, disabled, onPick }: { legend: string; options: readonly (readonly [T, string, string])[]; value: T; disabled: boolean; onPick: (value: T) => void }) {
  const group = useId()
  return (
    <fieldset className={css.options} disabled={disabled}>
      <legend className={css.legend}>{legend}</legend>
      {options.map(([id, name, hint]) => (
        <label key={id} className={css.option}>
          <input type="radio" name={group} checked={value === id} onChange={() => { onPick(id) }} />
          <span><span className={css.name}>{name}</span><span className={css.hint}>{hint}</span></span>
        </label>
      ))}
    </fieldset>
  )
}

/** Saves when it is left or on Enter, and only a value that `problem` accepts. */
function Field({ label, value, placeholder, disabled, problem, onSave }: { label: string; value: string; placeholder?: string; disabled: boolean; problem?: (value: string) => string | undefined; onSave: (value: string) => void }) {
  const [wrong, setWrong] = useState<string | undefined>()
  const id = useId()
  return (
    <label className={css.field}>
      <span>{label}</span>
      <input
        // A saved value replaces what is in the field.
        key={value}
        className={css.input}
        aria-label={label}
        aria-invalid={wrong !== undefined || undefined}
        aria-describedby={wrong === undefined ? undefined : id}
        defaultValue={value}
        placeholder={placeholder}
        disabled={disabled}
        spellCheck={false}
        onKeyDown={(event) => { if (event.key === 'Enter' && !event.nativeEvent.isComposing) event.currentTarget.blur() }}
        onBlur={(event) => {
          const next = event.currentTarget.value.trim()
          const why = next === '' || next === value ? undefined : problem?.(next)
          setWrong(why)
          if (why === undefined && next !== value) onSave(next)
        }}
      />
      {wrong !== undefined && <span id={id} className={css.error} role="alert">{wrong}</span>}
    </label>
  )
}

function KeyField({ of, state, shared, optional, tr, onSave, onRemove }: { of: string; state: KeyState | undefined; shared: boolean; optional: boolean; tr: Translate; onSave: (value: string) => Promise<boolean>; onRemove: () => void }) {
  const [value, setValue] = useState('')
  const saved = state?.configured === true && state.source === 'file'
  return (
    <form
      className={css.field}
      onSubmit={(event) => {
        event.preventDefault()
        if (value.trim() !== '') void onSave(value.trim()).then((done) => { if (done) setValue('') })
      }}
    >
      <span>{tr('keyLabel')}{optional && tr('keyOptional')}</span>
      <div className={css.row}>
        <input
          className={css.input}
          type="password"
          autoComplete="off"
          aria-label={tr('keyFor', { name: of })}
          placeholder={saved ? tr('keySaved') : state?.configured ? tr('keyEnv') : tr('keyUnset')}
          value={value}
          onChange={(event) => { setValue(event.currentTarget.value) }}
        />
        <Button type="submit" variant="outline" size="sm" disabled={value.trim() === ''}>{tr('saveKey')}</Button>
        {/* One from the environment cannot be removed here, and a shared one is still needed elsewhere. */}
        {saved && !shared && <Button variant="ghost" size="sm" onClick={onRemove}>{tr('removeKey')}</Button>}
      </div>
    </form>
  )
}

function ModelPicker({ offers, tr, onPick }: { offers: readonly Offer[]; tr: Translate; onPick: (offer: Offer) => void }) {
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = offers.filter(({ providerName, name, model }) => words.every(word => `${providerName} ${name} ${model}`.toLowerCase().includes(word)))
  return (
    <div className={css.list}>
      <input type="search" className={css.input} aria-label={tr('findModel')} placeholder={tr('findPlaceholder')} value={query} onChange={(event) => { setQuery(event.currentTarget.value) }} />
      <ul className={css.choices}>
        {found.map(offer => (
          <li key={JSON.stringify([offer.provider, offer.model])}>
            <button type="button" className={css.choice} onClick={() => { onPick(offer) }}>
              <span>{offer.name}</span>
              <span className={css.hint}>{offer.providerName}</span>
            </button>
          </li>
        ))}
      </ul>
      {found.length === 0 && <p className={css.hint}>{offers.length === 0 ? tr('noProviders') : tr('noMatch')}</p>}
    </div>
  )
}

const LABELS: Record<'jev' | 'text', [Key, Key]> = {
  jev: ['questionLabel', 'questionHint'],
  text: ['rulesLabel', 'rulesHint'],
}

/** What to change for a model of one's own. A field that is emptied goes back to the default. */
function Advanced({ of, tuning, disabled, tr, onSave }: { of: 'jev' | 'text'; tuning: Tuning; disabled: boolean; tr: Translate; onSave: (change: Pick<Tuning, 'instructions' | 'maxChars' | 'waitSeconds'>) => void }) {
  const [label, hint] = LABELS[of]
  const { instructions, maxChars, waitSeconds } = tuning
  const changed = instructions !== undefined || maxChars !== undefined || waitSeconds !== undefined
  const shown = instructions ?? INSTRUCTIONS[of]
  const number = (value: string): number | undefined => value === '' ? undefined : Number(value)
  return (
    <details className={css.advanced}>
      <summary>{tr('advanced')}{changed && tr('changed')}</summary>
      <label className={css.field}>
        <span>{tr(label)}</span>
        <textarea
          key={shown}
          className={css.input}
          aria-label={tr(label)}
          defaultValue={shown}
          disabled={disabled}
          rows={of === 'jev' ? 3 : 8}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim()
            if (next === '') event.currentTarget.value = INSTRUCTIONS[of]
            if (next !== shown) onSave({ instructions: next === '' || next === INSTRUCTIONS[of] ? undefined : next })
          }}
        />
        <span className={css.hint}>{tr(hint)}</span>
      </label>
      <Field label={tr('maxCharsLabel')} value={maxChars === undefined ? '' : String(maxChars)} placeholder={String(MAX_CHARS.standard)} disabled={disabled} problem={sayProblem(whole(MAX_CHARS), tr)} onSave={(value) => { onSave({ maxChars: number(value) }) }} />
      <p className={css.hint}>{tr('maxCharsHint')}</p>
      <Field label={tr('waitLabel')} value={waitSeconds === undefined ? '' : String(waitSeconds)} placeholder={String(WAIT_SECONDS.standard)} disabled={disabled} problem={sayProblem(whole(WAIT_SECONDS), tr)} onSave={(value) => { onSave({ waitSeconds: number(value) }) }} />
      <p className={css.hint}>{tr('waitHint')}</p>
      <div className={css.row}>
        <Button variant="outline" size="sm" disabled={disabled || !changed} onClick={() => { onSave({ instructions: undefined, maxChars: undefined, waitSeconds: undefined }) }}>{tr('resetDefaults')}</Button>
        <span className={css.hint}>{tr('afterChangeHint')}</span>
      </div>
    </details>
  )
}

/** What leaves the computer with this choice, in one sentence. */
function sentence(choice: Choice, tr: Translate): string {
  if (isLocal(choice)) return tr('sentenceLocal')
  const what = choice.scope === 'all' ? tr('sentenceAll') : tr('sentenceDestructive')
  const to = destinationOf(choice)
  const target = to === 'the provider of the model' ? tr('destinationNoProvider') : to === 'the address' ? tr('destinationNoAddress') : to
  const results = choice.approver === 'bert'
    ? tr('sentenceBertResults')
    : tr('sentenceNoResults')
  return tr('sentenceTemplate', { what, to: target, results })
}

export function AutoPage({ remote, onChanged, t }: PropsRuntime<'settings.section'> & Partial<AutoPageInjected>) {
  // A composition without an injected `t` (the tests) reads English.
  const tr = useMemo(() => t ?? ((key: Key, params?: Record<string, string | number>) => {
    let text = en[key] ?? key
    if (params !== undefined) for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, () => String(value))
    return text
  }), [t])
  const localError = useCallback((text: string): string => explain(text, tr), [tr])
  const [choice, setChoice] = useState<Choice | null>(null)
  const [status, setStatus] = useState<Status | null>(null)
  const [writable, setWritable] = useState(true)
  const [offers, setOffers] = useState<readonly Offer[] | null>(null)
  const [keyState, setKeyState] = useState<KeyState | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [tested, setTested] = useState<TestResult | null>(null)
  const [picking, setPicking] = useState(false)
  /** The user chose "At an address" but has not typed one yet. */
  const [remoteBert, setRemoteBert] = useState(false)
  const revision = useRef<number | undefined>(undefined)
  /** What is saved, also for work that was queued before the page showed it. */
  const saved = useRef<Choice | null>(null)
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  const failures = useRef(0)
  const changes = useRef(0)
  const reads = useRef(0)
  const loadSeq = useRef(0)

  /** An older answer that comes late must not replace a newer one. */
  const readStatus = useCallback(async (): Promise<void> => {
    const read = ++reads.current
    const next = await request<Status>('status', 'GET')
    if (read === reads.current) setStatus(next)
  }, [])

  const load = useCallback(async (): Promise<void> => {
    if (remote === undefined) return
    const seq = ++loadSeq.current
    try {
      const settings = valueOf(await remote.settings.describe())
      if (seq !== loadSeq.current) return
      const view = settings.namespaces.find(({ ns }) => ns === AUTO_NS)
      if (view === undefined) throw new Error('The engine has no settings for this plugin')
      revision.current = view.revision
      const next = readChoice(view.value)
      setWritable(settings.writable)
      saved.current = next
      setChoice(next)
      const key = keyOf(next)
      const described = key === undefined ? undefined : valueOf(await remote.credentials.describe([key]))[key]
      if (seq !== loadSeq.current) return
      setKeyState(described)
      await readStatus()
    } catch (cause) {
      if (seq === loadSeq.current) setError(localError(messageOf(cause)))
    }
  }, [remote, readStatus, localError])

  useEffect(() => {
    if (remote === undefined || onChanged === undefined) return
    void load()
    void remote.models.catalog().then((result) => {
      // The host refuses a smart route, because it can pass calls to other providers.
      setOffers(valueOf(result).groups.filter(({ id }) => id !== ROUTER_PROVIDER).flatMap(group => group.models.map(model => ({
        provider: group.id, providerName: group.name, model: model.id, name: model.name, efforts: model.reasoning?.efforts ?? [],
      }))))
    }).catch((cause: unknown) => { setError(localError(messageOf(cause))) })
    return onChanged(() => { void load() })
  }, [remote, onChanged, load, localError])

  // The engine does not say when the local model has loaded or a hosted one answers again.
  const waiting = status !== null && status.on && !status.ready
  useEffect(() => {
    if (!waiting) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let closed = false
    const later = (): void => {
      clearTimeout(timer)
      if (closed || (typeof document !== 'undefined' && document.visibilityState === 'hidden')) return
      timer = setTimeout(() => {
        // One that fails says nothing about auto mode, and the next one may work.
        void readStatus().catch(() => {}).then(() => { if (!closed) later() })
      }, ASK_AGAIN)
    }
    const onVisibility = (): void => {
      clearTimeout(timer)
      if (document.visibilityState !== 'hidden') later()
    }
    later()
    if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility)
    return () => {
      closed = true
      clearTimeout(timer)
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [waiting, readStatus])

  if (remote === undefined) return null

  /**
   * One thing after another, and afterwards the page shows what is really there. Nothing is locked meanwhile: leaving a
   * field saves it, and the click that left it would be lost. What was clicked before a failure showed is dropped, so that
   * a key for a new address is not saved for the old one.
   */
  const act = (work: () => Promise<void>): Promise<boolean> => {
    const before = failures.current
    const done = queue.current.then(async () => {
      if (failures.current !== before) return false
      changes.current++
      setError(null)
      setTested(null)
      try {
        await work()
        await load()
        return true
      } catch (cause) {
        failures.current++
        await load()
        setError(localError(messageOf(cause)))
        return false
      }
    })
    queue.current = done
    return done
  }
  const write = async (change: (now: Choice) => Partial<Choice>): Promise<void> => {
    if (saved.current === null) return
    const ops = Object.entries(change(saved.current)).map(([key, value]) => ({ op: 'set' as const, path: [key], value }))
    const result = await remote.settings.mutate(AUTO_NS, ops, revision.current)
    if (!result.ok) throw new Error(`Not saved: ${result.error.message}`)
  }
  const save = (change: (now: Choice) => Partial<Choice>): void => { void act(() => write(change)) }
  /** A key was saved for the old address, so it must not go to the new one. */
  const moveTo = (change: (now: Choice) => Partial<Choice>, key: string): void => {
    void act(async () => {
      valueOf(await remote.credentials.unset(key))
      await write(change)
    })
  }
  const test = async (): Promise<void> => {
    setTesting(true)
    await queue.current
    const before = changes.current
    setError(null)
    try {
      const result = await request<TestResult>('test')
      // After another change, it would speak for a model that is no longer chosen.
      if (changes.current === before) setTested(result)
    } catch (cause) {
      setError(localError(messageOf(cause)))
    } finally {
      setTesting(false)
    }
    // The test was a call like any other, so it can change whether auto mode protects. Its own result is on the page.
    await readStatus().catch(() => {})
  }

  if (choice === null) return <div className={css.section}><h2 className={css.title}>{tr('title')}</h2>{error !== null && <p className={css.error} role="alert">{error}</p>}</div>

  const { approver, bert, jev, text, scope } = choice
  const askAt = limitOf(choice)
  const locked = !writable
  const key = keyOf(choice)
  const keyField = (of: string, optional: boolean): ReactNode => key !== undefined && (
    <KeyField
      key={key}
      of={of}
      state={keyState}
      shared={key === SERVICES.openrouter.key}
      optional={optional}
      tr={tr}
      onSave={value => act(async () => { valueOf(await remote.credentials.set(key, value)) })}
      onRemove={() => { void act(async () => { valueOf(await remote.credentials.unset(key)) }) }}
    />
  )
  const offer = offers?.find(({ provider, model }) => provider === text.provider && model === text.model)
  const service = SERVICES[jev.service]
  const serviceName = (id: ServiceId): string => id === 'custom' ? tr('serviceCustom') : SERVICES[id].name

  return (
    <div className={css.section}>
      <div className={css.head}>
        <h2 className={css.title}>{tr('title')}</h2>
        {status !== null && (
          <Button variant="outline" size="sm" onClick={() => {
            void act(async () => {
              const wanted = !status.on
              const next = await request<Status>(wanted ? 'on' : 'off')
              if (next.on !== wanted) throw new Error(next.text)
            })
          }}>{status.on ? tr('turnOff') : tr('turnOn')}</Button>
        )}
      </div>
      <p className={css.intro}>{tr('intro')}</p>
      <div role="status" style={{ display: 'contents' }}>{status !== null && <p className={status.on && !status.ready ? css.warning : css.intro}>{hostText(status.text, tr)}</p>}</div>
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>{tr('readOnly')}</p>}

      <Options legend={tr('legendWho')} options={KINDS.map(([id, name, hint]) => [id, tr(name), tr(hint)] as const)} value={approver} disabled={locked} onPick={(next) => { save(() => ({ approver: next })) }} />

      <div className={css.block}>
        {approver === 'bert' && (
          <>
            <Options
              legend={tr('legendWhere')}
              options={[['local', tr('localTitle'), tr('localHint')], ['remote', tr('remoteTitle'), tr('remoteHint')]] as const}
              value={bert.url !== '' || remoteBert ? 'remote' : 'local'}
              disabled={locked}
              onPick={(next) => {
                setRemoteBert(next === 'remote')
                if (next === 'local' && bert.url !== '') moveTo(() => ({ bert: { url: '' } }), BERT_KEY)
              }}
            />
            {(bert.url !== '' || remoteBert) && (
              <Field label={tr('addressOfModel')} value={bert.url} placeholder="https://" disabled={locked} problem={sayProblem(addressProblem, tr)} onSave={(url) => { moveTo(() => ({ bert: { url } }), BERT_KEY) }} />
            )}
            {bert.url !== '' ? keyField(tr('thisAddress'), true) : remoteBert && <p className={css.hint}>{tr('untilAddress')}</p>}
          </>
        )}
        {approver === 'jev' && (
          <>
            <label className={css.field}>
              <span>{tr('service')}</span>
              <select className={css.input} aria-label={tr('service')} disabled={locked} value={jev.service} onChange={(event) => {
                const next = event.currentTarget.value as ServiceId
                save(now => ({ jev: { ...withoutLimit(now.jev), service: next, model: '' } }))
              }}>
                {(Object.keys(SERVICES) as ServiceId[]).map(id => <option key={id} value={id}>{serviceName(id)}</option>)}
              </select>
            </label>
            {jev.service === 'custom' && (
              <Field label={tr('addressOfJev')} value={jev.url} placeholder="https://.../v1/systemone" disabled={locked} problem={sayProblem(addressProblem, tr)} onSave={(url) => { moveTo(now => ({ jev: { ...withoutLimit(now.jev), url } }), SERVICES.custom.key) }} />
            )}
            <Field label={tr('modelName')} value={jev.model} placeholder={service.model || tr('asServiceNames')} disabled={locked} onSave={(model) => { save(now => ({ jev: { ...withoutLimit(now.jev), model } })) }} />
            {keyField(serviceName(jev.service), jev.service === 'custom')}
            {jev.service === 'openrouter' && <p className={css.hint}>{tr('openrouterHint')}</p>}
            <Advanced of="jev" tuning={jev} disabled={locked} tr={tr} onSave={(change) => { save(now => ({ jev: { ...now.jev, ...change } })) }} />
          </>
        )}
        {approver === 'text' && (
          <>
            <div className={css.row}>
              <span className={css.name}>{text.model === '' ? tr('noModel') : offer?.name ?? text.model}</span>
              {text.model !== '' && <span className={css.hint}>{offer?.providerName ?? text.provider}</span>}
              {offer !== undefined && offer.efforts.length > 0 && (
                <select className={css.input} aria-label={tr('effort')} disabled={locked} value={text.reasoningEffort ?? ''} onChange={(event) => {
                  const effort = event.currentTarget.value
                  save(({ text: now }) => ({ text: { ...now, reasoningEffort: effort || undefined } }))
                }}>
                  <option value="">{tr('lowestEffort')}</option>
                  {offer.efforts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}
              <Button variant="outline" size="sm" disabled={locked || offers === null} aria-expanded={picking} onClick={() => { setPicking(!picking) }}>{picking ? tr('close') : tr('chooseModel')}</Button>
            </div>
            {picking && offers !== null && <ModelPicker offers={offers} tr={tr} onPick={({ provider, model }) => { setPicking(false); save(now => ({ text: { ...withoutLimit(now.text), provider, model, reasoningEffort: undefined } })) }} />}
            <p className={css.hint}>{tr('textModelHint', { seconds: text.waitSeconds ?? WAIT_SECONDS.standard })}</p>
            <Advanced of="text" tuning={text} disabled={locked} tr={tr} onSave={(change) => { save(now => ({ text: { ...now.text, ...change } })) }} />
          </>
        )}
      </div>

      <Options legend={tr('legendScope')} options={SCOPES.map(([id, name, hint]) => [id, tr(name), tr(hint)] as const)} value={scope} disabled={locked} onPick={(next) => { save(() => ({ scope: next })) }} />
      {scope === 'all' && isLocal(choice) && <p className={css.hint}>{tr('localAllHint')}</p>}

      <Field
        // Otherwise the number that was typed for one approver can stay on the screen for the next.
        key={`${approver} ${isLocal(choice)}`}
        label={tr('askFrom')}
        value={String(Math.round(askAt * 100))}
        disabled={locked}
        problem={sayProblem(whole({ min: 0, max: 100 }), tr)}
        onSave={(value) => {
          if (value === '') return
          const next = { askAt: Number(value) / 100 }
          save(now => isLocal(now) ? next : { [now.approver]: { ...now[now.approver], ...next } })
        }}
      />
      <p className={css.hint}>{tr('askFromHint')}</p>

      <p className={css.intro}><strong>{tr('sentLabel')}</strong>{sentence(choice, tr)}</p>

      <div className={css.row}>
        <Button variant="outline" size="sm" disabled={testing} onClick={() => { void test() }}>{testing ? tr('testing') : tr('testLabel')}</Button>
        <span className={tested?.ok === false ? css.error : css.hint} role="status">
          {tested === null ? tr('testHint')
            : tested.ok ? tr('testResult', { risky: percent(tested.risky), harmless: percent(tested.harmless), ms: tested.ms }) : hostText(tested.error, tr)}
        </span>
      </div>
      {tested?.ok && (tested.risky === tested.harmless
        // A stand-in does not read the call. Its name says little: OpenKind lists one as "jev-latest", like a real model.
        ? <p className={css.warning} role="alert">{tr('warnSame')}{approver === 'jev' && tr('warnSameJev')}</p>
        : (tested.risky < askAt || tested.harmless >= askAt) && <p className={css.warning}>{tr('warnWrong')}</p>)}
    </div>
  )
}
