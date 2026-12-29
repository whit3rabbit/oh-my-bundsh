/** What a model costs, beside its name. Shows nothing when that is not known, because a zero would say that it is free. */
import { priceText } from './filter.ts'
import { aboutOf, type AboutModels } from './model-list.ts'

export function ModelPrice({ about = {}, model }: { about: AboutModels | undefined; model: string }) {
  const price = aboutOf(about, model)?.price
  return price === undefined ? null : (
    <span className="bpv-model-price" title="US dollars for a million tokens. An estimate from Settings > Prices.">{priceText(price)}</span>
  )
}
