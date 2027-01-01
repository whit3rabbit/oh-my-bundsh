/** Why a run ended is saved in English by the engine's half. The page shows what it knows in the language of the user, and any other reason as it is. */
import type { Key, Tr } from './locales.ts'

const REASONS: Readonly<Record<string, Key>> = {
  'You stopped it.': 'whyStopped',
  'It asked for wider permissions, which a run never gets.': 'whyPermissions',
  'It asked for something that needs your answer.': 'whyAnswer',
  'The runs of the last 24 hours reached the limit of tokens you set.': 'whyTokens',
  'Its session was closed while it worked.': 'whyClosed',
  'bundsh ended while it worked.': 'whyEnded',
}

export function hostText(tr: Tr, text: string): string {
  const minutes = /^It worked for (\d+) minutes, which is the limit you set\.$/u.exec(text)?.[1]
  if (minutes !== undefined) return tr('whyMinutes', { minutes })
  const key = Object.hasOwn(REASONS, text) ? REASONS[text] : undefined
  return key === undefined ? text : tr(key)
}
