/**
 * InfCode (Token Infinity): the subscription side of Token Infinity's coding
 * platform (tokensinfinity.com/infcode), signed in here by this plugin's own
 * browser flow (`flows/inf-code.ts`). The endpoint is OpenAI-compatible at
 * `/acode/v1/chat/completions` on the same host the sign-in runs on; the engine
 * appends `/chat/completions` to the base below, and `/models` names the live
 * list, which the gateway keeps behind its bearer token.
 *
 * The models are the ones OmniRoute's registry seeds for the endpoint
 * (`open-sse/config/providers/registry/inf-code/`): the families the InfCode
 * extension surfaces, since the live model list is auth-gated. No `maxTokens`
 * is claimed beyond what the registry names.
 */

import type { OAuthEntryModel, ProviderCatalogEntry } from '../../types.ts'

/** The models OmniRoute's registry seeds for the endpoint; `/acode/v1/models` serves the live list. */
const models: readonly OAuthEntryModel[] = [
  { id: 'deepseek-v4-pro', name: 'DeepSeek V4 Pro', contextWindow: 262_144, maxTokens: 64_000, input: ['text'] },
  { id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash', contextWindow: 262_144, maxTokens: 64_000, input: ['text'] },
  { id: 'qwen3.8-max', name: 'Qwen3.8 Max', contextWindow: 1_000_000, maxTokens: 64_000, input: ['text', 'image'] },
  { id: 'qwen3.7-plus', name: 'Qwen3.7 Plus', contextWindow: 1_000_000, maxTokens: 64_000, input: ['text', 'image'] },
  { id: 'glm-5.2', name: 'GLM 5.2', contextWindow: 1_000_000, maxTokens: 64_000, input: ['text'] },
  { id: 'kimi-k3', name: 'Kimi K3', contextWindow: 1_000_000, maxTokens: 64_000, input: ['text', 'image'] },
  { id: 'minimax-m3', name: 'MiniMax M3', contextWindow: 1_000_000, maxTokens: 64_000, input: ['text', 'image'] },
]

const INF_CODE_TOS = 'This signs in with your InfCode account (Token Infinity, tokensinfinity.com)'
  + ' through the browser sign-in InfCode built for its editor tools, used outside the tools it'
  + ' is sold with. Token Infinity\'s terms govern that, and its systems may refuse, throttle or'
  + ' restrict the account. Prompts go to InfCode under your own account.'

/** The row the page appends after the curated list, next to the other subscription providers. */
const infCodeEntry: ProviderCatalogEntry = {
  provider: 'inf-code',
  displayName: 'InfCode (subscription)',
  group: 'hosted',
  api: 'openai-completions',
  baseURL: 'https://www.tokensinfinity.com/acode/v1',
  keyURL: 'https://www.tokensinfinity.com/infcode',
  website: 'https://www.tokensinfinity.com',
  authHint: 'Sign in with your InfCode account (Token Infinity). No API key is used.',
  tags: ['hosted', 'unofficial'],
  icon: 'inf-code',
  color: '#00B8D9',
  textIcon: 'IC',
  oauth: {
    kind: 'plugin',
    tosNote: INF_CODE_TOS,
    models,
  },
}

export { infCodeEntry }
export default infCodeEntry
