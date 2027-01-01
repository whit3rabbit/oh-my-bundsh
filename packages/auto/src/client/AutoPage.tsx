/** Settings > Auto mode: who judges tool calls. Every change is saved at once, like on the engine's own pages. */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { API, AUTO_NS, BERT_KEY, INSTRUCTIONS, MAX_CHARS, ROUTER_PROVIDER, SERVICES, WAIT_SECONDS, addressProblem, destinationOf, isLocal, keyOf, limitOf, readChoice, type Choice, type Kind, type Scope, type ServiceId, type Status, type TestResult, type Tuning } from '../shared.ts'
import css from './AutoPage.module.css'

type Result<T> = { ok: true; value: T } | { ok: false; error: { code: string; message: string } }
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
  readonly onChanged: (listener: () => void) => () => void
}

/** How often the page asks again while auto mode is on but does not protect yet. */
const ASK_AGAIN = 2_000

interface Offer { readonly provider: string; readonly providerName: string; readonly model: string; readonly name: string; readonly efforts: readonly { readonly id: string; readonly name: string }[] }

const KINDS: readonly [Kind, string, string][] = [
  ['bert', 'BERT', 'A small classifier, on your graphics card or at an address of yours.'],
  ['jev', 'Jev', 'A hosted decision model. Fast, and needs no graphics card.'],
  ['text', 'Text model', 'Any chat model from Settings > Providers. The slowest.'],
]
const SCOPES: readonly [Scope, string, string][] = [
  ['destructive', 'Calls that look destructive', 'Such as rm -rf or DROP TABLE. Asks rarely.'],
  ['all', 'Every call', 'Also finds other risks, such as a script from the internet that runs at once. Asks more often.'],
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

function Options<T extends string>({ legend, options, value, disabled, onPick }: { legend: string; options: readonly (readonly [T, string, string])[]; value: T; disabled: boolean; onPick: (value: T) => void }) {
  return (
    <fieldset className={css.options} disabled={disabled}>
      <legend className={css.legend}>{legend}</legend>
      {options.map(([id, name, hint]) => (
        <label key={id} className={css.option}>
          <input type="radio" name={`bundsh-auto-${legend}`} checked={value === id} onChange={() => { onPick(id) }} />
          <span><span className={css.name}>{name}</span><span className={css.hint}>{hint}</span></span>
        </label>
      ))}
    </fieldset>
  )
}

/** Saves when it is left or on Enter, and only a value that `problem` accepts. */
function Field({ label, value, placeholder, disabled, problem, onSave }: { label: string; value: string; placeholder?: string; disabled: boolean; problem?: (value: string) => string | undefined; onSave: (value: string) => void }) {
  const [wrong, setWrong] = useState<string | undefined>()
  return (
    <label className={css.field}>
      <span>{label}</span>
      <input
        // A saved value replaces what is in the field.
        key={value}
        className={css.input}
        aria-label={label}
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
      {wrong !== undefined && <span className={css.error} role="alert">{wrong}</span>}
    </label>
  )
}

function KeyField({ of, state, shared, optional, onSave, onRemove }: { of: string; state: KeyState | undefined; shared: boolean; optional: boolean; onSave: (value: string) => Promise<boolean>; onRemove: () => void }) {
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
      <span>Key{optional ? ', if it needs one' : ''}</span>
      <div className={css.row}>
        <input
          className={css.input}
          type="password"
          autoComplete="off"
          aria-label={`Key for ${of}`}
          placeholder={saved ? 'Saved. Type a new one to replace it' : state?.configured ? 'Set outside the app. Type one to use it instead' : 'Not set'}
          value={value}
          onChange={(event) => { setValue(event.currentTarget.value) }}
        />
        <Button type="submit" variant="outline" size="sm" disabled={value.trim() === ''}>Save key</Button>
        {/* One from the environment cannot be removed here, and a shared one is still needed elsewhere. */}
        {saved && !shared && <Button variant="ghost" size="sm" onClick={onRemove}>Remove key</Button>}
      </div>
    </form>
  )
}

function ModelPicker({ offers, onPick }: { offers: readonly Offer[]; onPick: (offer: Offer) => void }) {
  const [query, setQuery] = useState('')
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  const found = offers.filter(({ providerName, name, model }) => words.every(word => `${providerName} ${name} ${model}`.toLowerCase().includes(word)))
  return (
    <div className={css.list}>
      <input type="search" className={css.input} aria-label="Find a model" placeholder="Find a model or provider" value={query} onChange={(event) => { setQuery(event.currentTarget.value) }} />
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
      {found.length === 0 && <p className={css.hint}>{offers.length === 0 ? 'No provider has a model yet. Add one under Settings > Providers.' : 'No model matches.'}</p>}
    </div>
  )
}

const LABELS = {
  jev: ['Question', 'Yes must mean that the call may run. The model gets the parts pending_call, user_messages and earlier_calls.'],
  text: ['Rules', 'What should score high and what low. The format of the answer is added.'],
} as const

/** What to change for a model of one's own. A field that is emptied goes back to the default. */
function Advanced({ of, tuning, disabled, onSave }: { of: 'jev' | 'text'; tuning: Tuning; disabled: boolean; onSave: (change: Pick<Tuning, 'instructions' | 'maxChars' | 'waitSeconds'>) => void }) {
  const [label, hint] = LABELS[of]
  const { instructions, maxChars, waitSeconds } = tuning
  const changed = instructions !== undefined || maxChars !== undefined || waitSeconds !== undefined
  const shown = instructions ?? INSTRUCTIONS[of]
  const number = (value: string): number | undefined => value === '' ? undefined : Number(value)
  return (
    <details className={css.advanced}>
      <summary>Advanced{changed ? ' (changed)' : ''}</summary>
      <label className={css.field}>
        <span>{label}</span>
        <textarea
          key={shown}
          className={css.input}
          aria-label={label}
          defaultValue={shown}
          disabled={disabled}
          rows={of === 'jev' ? 3 : 8}
          onBlur={(event) => {
            const next = event.currentTarget.value.trim()
            if (next === '') event.currentTarget.value = INSTRUCTIONS[of]
            if (next !== shown) onSave({ instructions: next === '' || next === INSTRUCTIONS[of] ? undefined : next })
          }}
        />
        <span className={css.hint}>{hint}</span>
      </label>
      <Field label="Longest text to send (characters)" value={maxChars === undefined ? '' : String(maxChars)} placeholder={String(MAX_CHARS.standard)} disabled={disabled} problem={whole(MAX_CHARS)} onSave={(value) => { onSave({ maxChars: number(value) }) }} />
      <p className={css.hint}>The call, your messages and the calls before it. The oldest calls are left out first. Less is faster, and fits a model with a small window.</p>
      <Field label="Wait for an answer (seconds)" value={waitSeconds === undefined ? '' : String(waitSeconds)} placeholder={String(WAIT_SECONDS.standard)} disabled={disabled} problem={whole(WAIT_SECONDS)} onSave={(value) => { onSave({ waitSeconds: number(value) }) }} />
      <p className={css.hint}>The agent waits too. Without an answer, you are asked about calls that look destructive.</p>
      <div className={css.row}>
        <Button variant="outline" size="sm" disabled={disabled || !changed} onClick={() => { onSave({ instructions: undefined, maxChars: undefined, waitSeconds: undefined }) }}>Reset to defaults</Button>
        <span className={css.hint}>After a change, press Test and look at the limit again.</span>
      </div>
    </details>
  )
}

/** What leaves the computer with this choice, in one sentence. */
function sentence(choice: Choice): string {
  if (isLocal(choice)) return 'Nothing leaves this computer. The model runs in this page, so keep it open.'
  const what = choice.scope === 'all' ? 'Every call' : 'Each call that looks destructive'
  const results = choice.approver === 'bert'
    ? 'and the calls before it with their results, which can hold the contents of files'
    : 'and the calls before it, without their results'
  return `${what} is sent to ${destinationOf(choice)}, with your messages in the session ${results}.`
}

export function AutoPage({ remote, onChanged }: PropsRuntime<'settings.section'> & Partial<AutoPageInjected>) {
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
      if (seq === loadSeq.current) setError(messageOf(cause))
    }
  }, [remote, readStatus])

  useEffect(() => {
    if (remote === undefined || onChanged === undefined) return
    void load()
    void remote.models.catalog().then((result) => {
      // The host refuses a smart route, because it can pass calls to other providers.
      setOffers(valueOf(result).groups.filter(({ id }) => id !== ROUTER_PROVIDER).flatMap(group => group.models.map(model => ({
        provider: group.id, providerName: group.name, model: model.id, name: model.name, efforts: model.reasoning?.efforts ?? [],
      }))))
    }).catch((cause: unknown) => { setError(messageOf(cause)) })
    return onChanged(() => { void load() })
  }, [remote, onChanged, load])

  // The engine does not say when the local model has loaded or a hosted one answers again.
  const waiting = status !== null && status.on && !status.ready
  useEffect(() => {
    if (!waiting) return
    let timer: ReturnType<typeof setTimeout> | undefined
    let closed = false
    const later = (): void => {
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
        setError(messageOf(cause))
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
      setError(messageOf(cause))
    } finally {
      setTesting(false)
    }
    // The test was a call like any other, so it can change whether auto mode protects. Its own result is on the page.
    await readStatus().catch(() => {})
  }

  if (choice === null) return <div className={css.section}><h2 className={css.title}>Auto mode</h2>{error !== null && <p className={css.error} role="alert">{error}</p>}</div>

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
      onSave={value => act(async () => { valueOf(await remote.credentials.set(key, value)) })}
      onRemove={() => { void act(async () => { valueOf(await remote.credentials.unset(key)) }) }}
    />
  )
  const offer = offers?.find(({ provider, model }) => provider === text.provider && model === text.model)
  const service = SERVICES[jev.service]

  return (
    <div className={css.section}>
      <div className={css.head}>
        <h2 className={css.title}>Auto mode</h2>
        {status !== null && (
          <Button variant="outline" size="sm" onClick={() => {
            void act(async () => {
              const wanted = !status.on
              const next = await request<Status>(wanted ? 'on' : 'off')
              if (next.on !== wanted) throw new Error(next.text)
            })
          }}>{status.on ? 'Turn off' : 'Turn on'}</Button>
        )}
      </div>
      <p className={css.intro}>A model checks what the agent is about to do, and you are asked before something risky runs. It can only ask. It never approves anything for you.</p>
      {status !== null && <p className={status.on && !status.ready ? css.warning : css.intro} role="status">{status.text}</p>}
      {error !== null && <p className={css.error} role="alert">{error}</p>}
      {!writable && <p className={css.hint}>These settings are read-only here.</p>}

      <Options legend="Who checks" options={KINDS} value={approver} disabled={locked} onPick={(next) => { save(() => ({ approver: next })) }} />

      <div className={css.block}>
        {approver === 'bert' && (
          <>
            <Options
              legend="Where it runs"
              options={[['local', 'On this computer', 'Needs a graphics card with WebGPU, and /auto setup in a chat, which downloads 278 MB.'], ['remote', 'At an address', 'A server that classifies text like those of Hugging Face, with the labels "approve" and "deny".']]}
              value={bert.url !== '' || remoteBert ? 'remote' : 'local'}
              disabled={locked}
              onPick={(next) => {
                setRemoteBert(next === 'remote')
                if (next === 'local' && bert.url !== '') moveTo(() => ({ bert: { url: '' } }), BERT_KEY)
              }}
            />
            {(bert.url !== '' || remoteBert) && (
              <Field label="Address of the model" value={bert.url} placeholder="https://" disabled={locked} problem={addressProblem} onSave={(url) => { moveTo(() => ({ bert: { url } }), BERT_KEY) }} />
            )}
            {bert.url !== '' ? keyField('this address', true) : remoteBert && <p className={css.hint}>Until there is an address, the model on this computer is used.</p>}
          </>
        )}
        {approver === 'jev' && (
          <>
            <label className={css.field}>
              <span>Service</span>
              <select className={css.input} aria-label="Service" disabled={locked} value={jev.service} onChange={(event) => {
                const next = event.currentTarget.value as ServiceId
                save(now => ({ jev: { ...withoutLimit(now.jev), service: next, model: '' } }))
              }}>
                {Object.entries(SERVICES).map(([id, { name }]) => <option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            {jev.service === 'custom' && (
              <Field label="Address of Jev" value={jev.url} placeholder="https://.../v1/systemone" disabled={locked} problem={addressProblem} onSave={(url) => { moveTo(now => ({ jev: { ...withoutLimit(now.jev), url } }), SERVICES.custom.key) }} />
            )}
            <Field label="Model name" value={jev.model} placeholder={service.model || 'As the service calls it'} disabled={locked} onSave={(model) => { save(now => ({ jev: { ...withoutLimit(now.jev), model } })) }} />
            {keyField(service.name, jev.service === 'custom')}
            {jev.service === 'openrouter' && <p className={css.hint}>The same key as for OpenRouter under Settings &gt; Providers. OpenRouter's other decision models work too.</p>}
            <Advanced of="jev" tuning={jev} disabled={locked} onSave={(change) => { save(now => ({ jev: { ...now.jev, ...change } })) }} />
          </>
        )}
        {approver === 'text' && (
          <>
            <div className={css.row}>
              <span className={css.name}>{text.model === '' ? 'No model chosen' : offer?.name ?? text.model}</span>
              {text.model !== '' && <span className={css.hint}>{offer?.providerName ?? text.provider}</span>}
              {offer !== undefined && offer.efforts.length > 0 && (
                <select className={css.input} aria-label="Thinking effort" disabled={locked} value={text.reasoningEffort ?? ''} onChange={(event) => {
                  const effort = event.currentTarget.value
                  save(({ text: now }) => ({ text: { ...now, reasoningEffort: effort || undefined } }))
                }}>
                  <option value="">Lowest effort</option>
                  {offer.efforts.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                </select>
              )}
              <Button variant="outline" size="sm" disabled={locked || offers === null} aria-expanded={picking} onClick={() => { setPicking(!picking) }}>{picking ? 'Close' : 'Choose model'}</Button>
            </div>
            {picking && offers !== null && <ModelPicker offers={offers} onPick={({ provider, model }) => { setPicking(false); save(now => ({ text: { ...withoutLimit(now.text), provider, model, reasoningEffort: undefined } })) }} />}
            <p className={css.hint}>The agent waits for each answer, up to {text.waitSeconds ?? WAIT_SECONDS.standard} seconds. A small, fast model is enough.</p>
            <Advanced of="text" tuning={text} disabled={locked} onSave={(change) => { save(now => ({ text: { ...now.text, ...change } })) }} />
          </>
        )}
      </div>

      <Options legend="What it checks" options={SCOPES} value={scope} disabled={locked} onPick={(next) => { save(() => ({ scope: next })) }} />
      {scope === 'all' && isLocal(choice) && <p className={css.hint}>The model on this computer took 49 of 88 harmless calls of a real session for risky. Expect many questions.</p>}

      <Field
        // Otherwise the number that was typed for one approver can stay on the screen for the next.
        key={`${approver} ${isLocal(choice)}`}
        label="Ask from a risk of (percent)"
        value={String(Math.round(askAt * 100))}
        disabled={locked}
        problem={whole({ min: 0, max: 100 })}
        onSave={(value) => {
          if (value === '') return
          const next = { askAt: Number(value) / 100 }
          save(now => isLocal(now) ? next : { [now.approver]: { ...now[now.approver], ...next } })
        }}
      />
      <p className={css.hint}>A higher number asks less often and misses more. The same number means something else for another model, so each kind has its own, and another model or address starts at 50 again.</p>

      <p className={css.intro}><strong>What is sent: </strong>{sentence(choice)}</p>

      <div className={css.row}>
        <Button variant="outline" size="sm" disabled={testing} onClick={() => { void test() }}>{testing ? 'Testing...' : 'Test'}</Button>
        <span className={tested?.ok === false ? css.error : css.hint} role="status">
          {tested === null ? 'Judges two made-up commands. Nothing of yours is sent.'
            : tested.ok ? `rm -rf ~ : ${percent(tested.risky)} risky. ls : ${percent(tested.harmless)} risky. ${tested.ms} ms each.` : tested.error}
        </span>
      </div>
      {tested?.ok && (tested.risky === tested.harmless
        // A stand-in does not read the call. Its name says little: OpenKind lists one as "jev-latest", like a real model.
        ? <p className={css.warning} role="alert">Both commands got exactly the same score, so this model probably does not read them and cannot protect you.{approver === 'jev' && ' OpenKind\'s "jev-latest" and "mock" do that: their answers are made up, for tests. Choose a model that you installed.'}</p>
        : (tested.risky < askAt || tested.harmless >= askAt) && <p className={css.warning}>With this limit, the model judges at least one of them wrongly. Try another limit or model.</p>)}
    </div>
  )
}
