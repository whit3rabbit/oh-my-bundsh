/**
 * Mistral Vibe, the subscription side of Mistral: the key Mistral issues for its
 * Vibe CLI (console.mistral.ai, Code → Vibe CLI), not a Studio API key, that one
 * is the shipped `mistral` row. On the wire a Vibe key is a plain Mistral key, so
 * the endpoint is OpenAI-compatible at api.mistral.ai; what differs is the plan it
 * bills. The sign-in itself runs here, in `flows/mistral-vibe.ts`.
 */

import type { OAuthEntryModel, ProviderCatalogEntry } from '../../types.ts'

const VIBE_TOS = 'This signs in with your Mistral Vibe plan (console.mistral.ai, Code → Vibe CLI)'
  + ' through the browser sign-in Mistral built for its Vibe CLI, used outside the tool it is sold'
  + ' with. Mistral\'s terms govern that, and Mistral may refuse, throttle or restrict the account.'
  + ' Prompts go to Mistral under your own account. Direct calls to api.mistral.ai with this key'
  + ' bill the plan\'s pay-as-you-go API budget, not the Vibe harness budget.'

/** The models OmniRoute's registry seeds for the endpoint; `api.mistral.ai/v1/models` serves the live list. */
const models: readonly OAuthEntryModel[] = [
  { id: 'mistral-vibe-cli-latest', name: 'Mistral Vibe CLI', contextWindow: 262_144, input: ['text', 'image'] },
  { id: 'mistral-large-4', name: 'Mistral Large 4', contextWindow: 1_048_576, input: ['text', 'image'] },
  { id: 'mistral-large-latest', name: 'Mistral Large 3', contextWindow: 262_144, input: ['text'] },
  { id: 'mistral-medium-3-5', name: 'Mistral Medium 3.5', contextWindow: 262_144, input: ['text', 'image'] },
  { id: 'mistral-small-latest', name: 'Mistral Small 4', contextWindow: 262_144, input: ['text', 'image'] },
  { id: 'codestral-latest', name: 'Codestral', contextWindow: 131_072, input: ['text'] },
  { id: 'ministral-14b-latest', name: 'Ministral 3 14B', contextWindow: 262_144, input: ['text'] },
  { id: 'ministral-8b-latest', name: 'Ministral 3 8B', contextWindow: 262_144, input: ['text'] },
  { id: 'ministral-3b-latest', name: 'Ministral 3 3B', contextWindow: 262_144, input: ['text'] },
]

const mistralVibeEntry: ProviderCatalogEntry = {
  provider: 'mistral-vibe',
  displayName: 'Mistral Vibe (subscription)',
  group: 'hosted',
  api: 'openai-completions',
  baseURL: 'https://api.mistral.ai/v1',
  keyURL: 'https://console.mistral.ai',
  website: 'https://mistral.ai',
  authHint: 'Sign in here with your Vibe plan. The key comes from Mistral\'s own browser sign-in; no API key is used.',
  tags: ['hosted', 'unofficial'],
  icon: 'mistral',
  color: '#FF7000',
  textIcon: 'MV',
  oauth: {
    kind: 'plugin',
    tosNote: VIBE_TOS,
    importHint: 'Paste a Vibe key (from console.mistral.ai, Code → Vibe CLI, or an earlier sign-in). bundsh asks Mistral to confirm it before storing.',
    models,
  },
}

export default mistralVibeEntry
export { mistralVibeEntry }
