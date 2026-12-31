/**
 * The MiniMax Coding Plan row: a subscription the engine does not know, signed
 * in by this plugin's own device flow (`flows/minimax-code.ts`) and served by
 * MiniMax's managed gateway, which speaks the Anthropic Messages contract and
 * takes the access token as a bearer token.
 *
 * The models are the ones the MiniMax Code product lists (OmniRoute's registry,
 * `open-sse/config/providers/registry/minimax-code/`). No `maxTokens` is
 * claimed: the registry names none, and the gateway's own default is a
 * transport setting, not a cap of the model.
 */

import type { ProviderCatalogEntry } from '../../types.ts'

const MINIMAX_CODE_TOS = 'This signs in with your MiniMax Coding Plan (M Plan) through the device sign-in of'
  + ' MiniMax\'s own coding tools. That means using it outside the tools it is sold with: MiniMax\'s'
  + ' terms may forbid that, and its systems may refuse, throttle or restrict the account. Prompts'
  + ' go to MiniMax under your own account.'

const entry: ProviderCatalogEntry = {
  provider: 'minimax-code',
  displayName: 'MiniMax Coding Plan (subscription)',
  group: 'hosted',
  api: 'anthropic-messages',
  // The managed gateway behind the plan. The engine appends `/v1/messages` for
  // this protocol, which is the gateway's real address.
  baseURL: 'https://agent.minimax.io/mavis/api/v1/llm',
  keyURL: 'https://www.minimax.io/m-plan',
  website: 'https://www.minimax.io',
  authHint: 'Sign in with your MiniMax Coding Plan (M Plan) account. No API key is used.',
  tags: ['hosted', 'anthropic', 'unofficial', 'china'],
  icon: 'minimax',
  color: '#E73562',
  textIcon: 'MM',
  oauth: {
    kind: 'plugin',
    tosNote: MINIMAX_CODE_TOS,
    importHint: 'Paste the refresh token from MiniMax Code\'s own profile (~/.minimax/auth/<region>/mcode-public/). bundsh exchanges it once with MiniMax before storing. For a China-platform token, set MINIMAX_CODE_REGION=cn first.',
    models: [
      { id: 'MiniMax-M3.1-Flash', name: 'MiniMax M3.1 Flash', contextWindow: 1_048_576, input: ['text', 'image'] },
      { id: 'MiniMax-M3', name: 'MiniMax M3', contextWindow: 512_000, input: ['text', 'image'] },
    ],
  },
}

export { entry as minimaxCodeEntry }
export default entry
