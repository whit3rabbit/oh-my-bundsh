/** What a model costs, beside its name. Shows nothing when that is not known, because a zero would say that it is free. */
import { priceText } from './filter.ts'
import { trOf, type Translate } from './locales.ts'
import { aboutOf, type AboutModels } from './model-list.ts'

/** Splits the helper's own words, so that the prices themselves stay as they are. */
const PRICE_RE = /^\$(.+) in, \$(.+) out$/u

export function ModelPrice({ about = {}, model, t }: { about: AboutModels | undefined; model: string; t?: Translate }) {
  // A composition without a `t` seat (the tests) reads English.
  const tr = trOf(t)
  const price = aboutOf(about, model)?.price
  if (price === undefined) return null
  const said = PRICE_RE.exec(priceText(price))
  return (
    <span
      className="bpv-model-price"
      title={tr('priceTitle')}
    >
      {said === null
        ? priceText(price)
        : tr('price', { input: `$${said[1]}`, output: `$${said[2]}` })}
    </span>
  )
}
