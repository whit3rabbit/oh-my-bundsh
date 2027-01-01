/** Reads values whose types nobody has checked. */
import type { Json } from '../vendor/types.ts'
import { say } from './locales.ts'

export const MAX_ROWS = 200
const MAX_TEXT = 4_000

export const list = (value: Json | undefined): Json[] => Array.isArray(value) ? value : []
export const num = (value: Json | undefined): number | undefined => typeof value === 'number' && Number.isFinite(value) ? value : undefined
export const str = (value: Json | undefined): string => typeof value === 'string' ? value.slice(0, MAX_TEXT) : typeof value === 'number' ? String(value) : ''

// `min2` leaves four digits alone, which are often a year.
const plain = new Intl.NumberFormat('en-US', { maximumFractionDigits: 6, useGrouping: 'min2' })
const short = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 })
export const compact = (value: number): string => Math.abs(value) >= 10_000 ? short.format(value) : plain.format(value)

/** A value as text. `grouped` writes 10,000 instead of 10000. */
export function shown(value: Json | undefined, grouped = true): string {
  if (typeof value === 'number') return grouped && Number.isFinite(value) ? plain.format(value) : String(value)
  if (typeof value === 'boolean') return say(value ? 'yes' : 'no')
  return str(value)
}
