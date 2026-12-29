/** Settings > Prices: how old the prices are, a button that fetches newer ones, and the user's own. */
import { useEffect, useState, type FormEvent } from 'react'
import { Button, Switch } from '@deepseek-ai/dsh-client-ui-primitives/client'
import { count, dollars } from '../format.ts'
import { INFO_ROUTE, type OwnPrice, type PriceStatus } from '../shared.ts'
import css from './PricesPage.module.css'

const FIELDS = [['input', 'Input'], ['output', 'Output'], ['cacheRead', 'Cache read'], ['cacheWrite', 'Cache write']] as const
const EMPTY = { model: '', input: '', output: '', cacheRead: '', cacheWrite: '' }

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

export function PricesPage() {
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

  const problem = error ?? (status?.error ? `Not updated: ${status.error}` : undefined)
  return (
    <div className={css.section}>
      <h2 className={css.title}>Prices</h2>
      <p className={css.intro}>
        Session info estimates what a session costs from these prices. It is not your bill: discounts, free allowances and subscriptions are not in it.
      </p>
      {problem !== undefined && <p className={css.error} role="alert">{problem}</p>}
      {status !== undefined && (
        <>
          <div className={css.row}>
            <div>
              <div>{`Prices of ${status.date}`}</div>
              <div className={css.hint}>{`${count(status.models)} models from models.dev, ${status.fetched ? 'downloaded' : 'shipped with bundsh'}`}</div>
            </div>
            <Button disabled={busy !== undefined} onClick={() => { void run('prices/update', {}) }} size="sm" variant="outline">{busy === 'prices/update' || status.busy ? 'Updating…' : 'Update prices'}</Button>
          </div>
          <div className={css.row}>
            <div>
              <div>Update them for me</div>
              <div className={css.hint}>When you open Session info and the prices are more than a day old. Contacts models.dev, and does not tell it which models you use.</div>
            </div>
            <Switch checked={status.auto} disabled={busy !== undefined} label="Update them for me" onChange={(auto) => { void run('prices/settings', { auto }) }} />
          </div>
          <h3 className={css.title}>Your own prices</h3>
          <p className={css.hint}>
            For a model without a price, or with another one for you. They come before the list. In US dollars for a million tokens. Copy the model from Usage by model in Session info. Without cache prices, those tokens count as input.
          </p>
          <form className={css.form} onSubmit={(event) => { void add(event) }}>
            <label className={`${css.field} ${css.wide}`}>
              Model
              <input onChange={({ currentTarget: { value } }) => { setForm((before) => ({ ...before, model: value })) }} placeholder="provider/model" required spellCheck={false} value={form.model} />
            </label>
            {FIELDS.map(([name, label]) => (
              <label className={css.field} key={name}>
                {label}
                <input max={100_000} min={0} onChange={({ currentTarget: { value } }) => { setForm((before) => ({ ...before, [name]: value })) }} required={name === 'input' || name === 'output'} step="any" type="number" value={form[name]} />
              </label>
            ))}
            <Button disabled={busy !== undefined} size="sm" type="submit" variant="primary">Set price</Button>
          </form>
          {status.own.length > 0 && (
            <ul className={css.own}>
              {status.own.map(({ model, input, output, cacheRead, cacheWrite }) => (
                <li key={model}>
                  <div>
                    <div className={css.model}>{model}</div>
                    <div className={css.hint}>{`Input ${dollars(input)}, output ${dollars(output)}, cache read ${dollars(cacheRead ?? input)}, cache write ${dollars(cacheWrite ?? input)}`}</div>
                  </div>
                  <Button aria-label={`Remove the price of ${model}`} disabled={busy !== undefined} onClick={() => { void run('prices/own', { model, price: null }) }} size="sm" variant="ghost">Remove</Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
