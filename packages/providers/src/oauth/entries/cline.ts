/**
 * Cline's subscription: an app.cline.bot account used against api.cline.bot, the
 * same address its gateway key already covers as the separate `cline-pass` row.
 */

import type { OAuthEntryModel, ProviderCatalogEntry } from '../../types.ts'

const CLINE_TOS = 'This signs in with your Cline account (app.cline.bot) and spends the credits or plan it carries,'
  + ' outside the Cline app: Cline\'s terms may forbid that, and its systems may refuse, throttle or restrict the'
  + ' account. Prompts go to Cline under your own account.'

/** Chat models on the live list, without the batch/tee and image variants. The endpoint rotates past these. */
const models: readonly OAuthEntryModel[] = [
  { id: 'anthropic/claude-opus-5.6' },
  { id: 'anthropic/claude-sonnet-5.6' },
  { id: 'openai/gpt-6.3-astra' },
  { id: 'google/gemini-helium' },
  { id: 'moonshotai/kimi-k3.2-flash' },
  { id: 'deepseek/deepseek-v4.1-flash-1214' },
  { id: 'qwen/qwen4-35b-a3b' },
  { id: 'minimax/minimax-m4' },
  { id: 'z-ai/glm-5.4' },
  { id: 'mistralai/mistral-5-flash' },
  { id: 'tencent/hy4.1-flash' },
  { id: 'meta/muse-glimmer-1.5' },
  { id: 'prime-intellect/intellect-4' },
]

/**
 * The row. No other headers: the gateway's `HTTP-Referer`/`X-Title` name another
 * app, and this package does not send headers that pose as one. The model ids
 * carry the `/` the gateway routes by.
 */
const row: ProviderCatalogEntry = {
  provider: 'cline',
  displayName: 'Cline',
  group: 'hosted',
  api: 'openai-completions',
  baseURL: 'https://api.cline.bot/api/v1',
  keyURL: 'https://app.cline.bot/',
  website: 'https://cline.bot/',
  authHint: 'Sign in here with your Cline account. No API key is used.',
  tags: ['hosted', 'unofficial'],
  icon: 'cline',
  color: '#18181B',
  textIcon: 'CL',
  oauth: { kind: 'plugin', tosNote: CLINE_TOS, models },
}

export default row
