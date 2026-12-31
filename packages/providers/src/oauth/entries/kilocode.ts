/**
 * The catalog row for Kilo's subscription sign-in: the device sign-in of Kilo's
 * own API (api.kilo.ai), beside the keyless `kilo` gateway row of `catalog.ts`,
 * which serves the same host's free models without an account.
 *
 * The endpoint speaks the OpenAI completions protocol on Kilo's
 * OpenRouter-compatible path, and its model ids carry the vendor slash that
 * path routes by. The flow module is `../flows/kilocode.ts`.
 */

import type { OAuthEntryModel, ProviderCatalogEntry } from '../../types.ts'

/** The models of the subscription endpoint, from OmniRoute's registry entry for kilocode. */
const models: readonly OAuthEntryModel[] = [
  { id: 'openrouter/free', name: 'Free Models Router' },
  { id: 'openai/gpt-5.6-sol', name: 'GPT-5.6 Sol' },
  { id: 'openai/gpt-5.6-terra', name: 'GPT-5.6 Terra' },
  { id: 'openai/gpt-5.6-luna', name: 'GPT-5.6 Luna' },
  { id: 'anthropic/claude-opus-5', name: 'Claude Opus 5' },
  { id: 'anthropic/claude-sonnet-5', name: 'Claude Sonnet 5' },
  { id: 'anthropic/claude-haiku-4.5', name: 'Claude Haiku 4.5' },
  { id: 'google/gemini-3.1-pro-preview', name: 'Gemini 3.1 Pro' },
  { id: 'google/gemini-3.7-flash', name: 'Gemini 3.7 Flash' },
  { id: 'google/gemini-3.5-flash-lite', name: 'Gemini 3.5 Flash Lite' },
  { id: 'qwen/qwen3.8-max', name: 'Qwen3.8 Max' },
  { id: 'qwen/qwen3.7-plus', name: 'Qwen3.7 Plus' },
  { id: 'deepseek/deepseek-v4-pro-0813', name: 'DeepSeek V4 Pro' },
  { id: 'deepseek/deepseek-v4-flash-0731', name: 'DeepSeek V4 Flash' },
  { id: 'moonshotai/kimi-k3', name: 'Kimi K3' },
]

const KILOCODE_TOS = 'This signs in with your Kilo account through the device sign-in of Kilo\'s'
  + ' own API. That means using it outside the tools it is sold with: Kilo\'s terms may forbid'
  + ' that, and its systems may refuse, throttle or restrict the account. Prompts go to Kilo under'
  + ' your own account.'

/** The row the page appends after the curated list, next to the other subscription providers. */
const entry: ProviderCatalogEntry = {
  provider: 'kilocode',
  displayName: 'Kilo Code (subscription)',
  group: 'hosted',
  api: 'openai-completions',
  baseURL: 'https://api.kilo.ai/api/openrouter',
  keyURL: 'https://app.kilo.ai',
  website: 'https://app.kilo.ai',
  authHint: 'Sign in here with your Kilo account. No API key is used.',
  tags: ['hosted', 'unofficial'],
  icon: 'kilocode',
  color: '#3B82F6',
  textIcon: 'KC',
  // The gateway requires the editor-name header on every request. It names the
  // tool that is calling, so it says `bundsh`, never another product's name.
  headers: { 'X-KILOCODE-EDITORNAME': 'bundsh' },
  oauth: { kind: 'plugin', tosNote: KILOCODE_TOS, models },
}

export default entry
