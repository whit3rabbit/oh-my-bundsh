/** Settings > Prices: how old the prices are, a button that fetches newer ones, and the user's own. */
import { useEffect, useState, type FormEvent } from 'react'
import type { PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots/client'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { count, dollars } from '../format.ts'
import { INFO_ROUTE, type OwnPrice, type PriceStatus } from '../shared.ts'
import { engineAnswered, useTranslate, type Key, type Translate } from './locales.ts'
import css from './PricesPage.module.css'

const FIELDS = [['input', 'input'], ['output', 'output'], ['cacheRead', 'cacheRead'], ['cacheWrite', 'cacheWrite']] as const satisfies readonly (readonly [name: string, key: Key])[]
const EMPTY = { model: '', input: '', output: '', cacheRead: '', cacheWrite: '' }

/** What the page receives from the slot registration. */
export interface PricesInjected {
  readonly t: Translate
}

async function ask(route: string, body?: object): Promise<PriceStatus> {
  const response = await fetch(`${INFO_ROUTE}/${route}`, {
    credentials: 'same-origin',
    ...(body === undefined ? {} : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  })
  const answer = await response.json().catch(() => ({})) as PriceStatus & { error?: string | null }
  if (!response.ok) throw new Error(answer.error ?? `The engine answered ${response.status}.`)
  return answer
}

/** The browser lets only a number or nothing through. */
const amount = (text: string): number | null => text === '' ? null : Number(text)

export function PricesPage({ t }: PropsRuntime<'settings.section'> & Partial<PricesInjected>) {
  const tr = useTranslate(t)
  const [status, setStatus] = useState<PriceStatus | undefined>(undefined)
  const [error, setError] = useState<string | undefined>(undefined)
  const [busy, setBusy] = useState<string | undefined>(undefined)
  const [form, setForm] = useState(EMPTY)

  /** Whether it worked. */
  const run = async (route: string, body?: object): Promise<boolean> => {
    setBusy(route)
    setError(undefined)
    try {
      setStatus(await ask(route, body))
      return true
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause))
      return false
    } finally {
      setBusy(undefined)
    }
  }
  useEffect(() => { void run('prices') }, [])

  const add = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const price = Object.fromEntries(FIELDS.map(([name]) => [name, amount(form[name])])) as unknown as OwnPrice
    if (await run('prices/own', { model: form.model.trim(), price })) setForm(EMPTY)
  }

  const problem = error !== undefined ? engineAnswered(tr, error) : (status?.error ? tr('notUpdated', { reason: status.error }) : undefined)
  return (
    <div className={css.section}>
      <h2 className={css.title}>{tr('prices')}</h2>
      <p className={css.intro}>{tr('pricesIntro')}</p>
      {problem !== undefined && <p className={css.error} role="alert">{problem}</p>}
      {status !== undefined && (
        <>
          <div className={css.row}>
            <div>
              <div>{tr('pricesOf', { date: status.date })}</div>
              <div className={css.hint}>{tr('modelsFrom', { count: count(status.models), source: status.fetched ? tr('sourceDownloaded') : tr('sourceShipped') })}</div>
            </div>
            <Button disabled={busy !== undefined} onClick={() => { void run('prices/update', {}) }} size="sm" variant="outline">{busy === 'prices/update' || status.busy ? tr('updating') : tr('updatePrices')}</Button>
          </div>
          <div className={css.row}>
            <div>
              <div>{tr('autoUpdate')}</div>
              <div className={css.hint}>{tr('autoUpdateHint')}</div>
            </div>
            <Switch checked={status.auto} disabled={busy !== undefined} label={tr('autoUpdate')} onChange={(auto) => { void run('prices/settings', { auto }) }} />
          </div>
          <h3 className={css.title}>{tr('ownPrices')}</h3>
          <p className={css.hint}>{tr('ownHint')}</p>
          <form className={css.form} onSubmit={(event) => { void add(event) }}>
            <label className={`${css.field} ${css.wide}`}>
              {tr('model')}
              <input onChange={({ currentTarget: { value } }) => { setForm((before) => ({ ...before, model: value })) }} placeholder="provider/model" required spellCheck={false} value={form.model} />
            </label>
            {FIELDS.map(([name, key]) => (
              <label className={css.field} key={name}>
                {tr(key)}
                <input max={100_000} min={0} onChange={({ currentTarget: { value } }) => { setForm((before) => ({ ...before, [name]: value })) }} required={name === 'input' || name === 'output'} step="any" type="number" value={form[name]} />
              </label>
            ))}
            <Button disabled={busy !== undefined} size="sm" type="submit" variant="primary">{tr('setPrice')}</Button>
          </form>
          {status.own.length > 0 && (
            <ul className={css.own}>
              {status.own.map(({ model, input, output, cacheRead, cacheWrite }) => (
                <li key={model}>
                  <div>
                    <div className={css.model}>{model}</div>
                    <div className={css.hint}>{tr('ownPriceHint', { cacheRead: dollars(cacheRead ?? input), cacheWrite: dollars(cacheWrite ?? input), input: dollars(input), output: dollars(output) })}</div>
                  </div>
                  <Button aria-label={tr('removePrice', { model })} disabled={busy !== undefined} onClick={() => { void run('prices/own', { model, price: null }) }} size="sm" variant="ghost">{tr('remove')}</Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
