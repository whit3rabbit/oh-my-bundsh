/**
 * The Openference subscription row: the account OAuth of openference.com, the
 * gateway behind its app, signed in here by this plugin's own PKCE loopback
 * flow (`flows/openference.ts`). On the wire it is an OpenAI-compatible
 * endpoint at api.openference.com/v1 that takes the OAuth access token, an
 * ES256 JWT, as a plain bearer credential, exactly as its `sk-…` API keys are
 * sent (OmniRoute's registry: `format: "openai"`, `authHeader: "bearer"`,
 * executor "default", verified in their DefaultExecutor source).
 *
 * The models are the ones the gateway's own catalog served at
 * `api.openference.com/v1/models` (checked live 2026-12-30), reduced to the
 * ids this catalog can carry: OmniRoute's offline seeds (`GLM-5.2`,
 * `Qwen3.8 27b`, `Llama 3.2 3B`) hold a stale id and ids with spaces, which
 * the catalog's model-id rule refuses, and the gateway itself routes on the
 * live list (`passthroughModels`). The catalog is public and updates often;
 * the page's model editor takes any id the gateway serves.
 */

import type { OAuthEntryModel, ProviderCatalogEntry } from '../../types.ts'

const OPENFERENCE_TOS = 'This signs in with your Openference account (openference.com) with the client that'
  + ' OmniRoute, another open-source program, registered there. Openference\'s page therefore names OmniRoute, not bundsh.'
  + ' Openference\'s terms govern that, and Openference may refuse, throttle or restrict the account.'
  + ' Prompts go to Openference under your own account and bill its plan as the gateway reports it.'

/** From the live `api.openference.com/v1/models` of 2026-12-30; the ids pass the catalog's model-id rule. */
const models: readonly OAuthEntryModel[] = [
  { id: 'GLM-5.4', name: 'GLM 5.4', contextWindow: 1_048_576, maxTokens: 128_000, input: ['text', 'image'] },
  { id: 'GLM-5.3', name: 'GLM 5.3', contextWindow: 524_288, maxTokens: 128_000, input: ['text'] },
  { id: 'GLM-5.3-Flash', name: 'GLM 5.3 Flash', contextWindow: 1_048_576, maxTokens: 128_000, input: ['text', 'image'] },
  { id: 'GLM-4.7-Flash', name: 'GLM 4.7 Flash', contextWindow: 131_072, maxTokens: 128_000, input: ['text'] },
  { id: 'DeepSeek-V4.1-Flash-1214', name: 'DeepSeek V4.1 Flash', contextWindow: 1_048_576, maxTokens: 384_000, input: ['text', 'image'] },
  { id: 'DeepSeek-V4-Pro-0813', name: 'DeepSeek V4 Pro', contextWindow: 655_360, maxTokens: 384_000, input: ['text'] },
  { id: 'GPT-5.5', name: 'GPT-5.5', contextWindow: 272_000, input: ['text', 'image'] },
  { id: 'GPT-OSS-120B', name: 'GPT-OSS 120B', contextWindow: 131_072, input: ['text'] },
  { id: 'GPT-OSS-20B', name: 'GPT-OSS 20B', contextWindow: 131_072, input: ['text'] },
  { id: 'ERNIE-5.5-Flash-Preview', name: 'ERNIE 5.5 Flash Preview', contextWindow: 1_024_000, input: ['text'] },
  { id: 'MiMo-V2.6-Flash', name: 'MiMo V2.6 Flash', contextWindow: 1_048_576, maxTokens: 131_072, input: ['text', 'image'] },
  { id: 'MiMo-V2.6-Pro', name: 'MiMo V2.6 Pro', contextWindow: 1_048_576, maxTokens: 131_072, input: ['text', 'image'] },
  { id: 'Hy4', name: 'Hy4', contextWindow: 1_048_576, maxTokens: 65_536, input: ['text', 'image'] },
]

const entry: ProviderCatalogEntry = {
  provider: 'openference',
  displayName: 'Openference (subscription)',
  group: 'hosted',
  api: 'openai-completions',
  // The engine appends `/chat/completions` for this protocol, which is the
  // address OmniRoute's executor really posts to.
  baseURL: 'https://api.openference.com/v1',
  keyURL: 'https://openference.com',
  website: 'https://openference.com',
  authHint: 'Sign in here with your Openference account. No API key is used.',
  tags: ['hosted', 'unofficial'],
  icon: 'openference',
  color: '#0EA5E9',
  textIcon: 'OF',
  oauth: {
    kind: 'plugin',
    tosNote: OPENFERENCE_TOS,
    models,
  },
}

export { entry as openferenceEntry }
export default entry
