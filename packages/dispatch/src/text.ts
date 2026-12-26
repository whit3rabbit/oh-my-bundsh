/** Text limits that several tools share. */

/** Cut `text` to at most `max` UTF-16 units, marked with `...`. Never leaves half of a surrogate pair, which is not valid Unicode and which a provider may refuse. */
export function truncate(text: string, max: number): string {
  if (text.length <= max) return text
  return `${text.slice(0, Math.max(0, max - 3)).replace(/[\uD800-\uDBFF]$/, '')}...`
}
