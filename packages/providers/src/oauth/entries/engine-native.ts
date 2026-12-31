/**
 * The subscription providers whose OAuth the engine itself ships, as `shipped`
 * rows: the engine has their models and their sign-in flows (`llm-pi-ai`), so a
 * row here only surfaces them on the Providers page and carries the terms warning the page shows before one starts.
 *
 * No row disguises anything: the notes say plainly that a subscription signed in
 * here is used outside the tool it was sold with.
 */

import type { ProviderCatalogEntry } from '../../types.ts'

const CODEX_TOS = 'This signs in with your ChatGPT Plus or Pro subscription through the OAuth of OpenAI\'s'
  + ' Codex CLI. That means using it outside the tools it is sold with: OpenAI\'s terms may forbid'
  + ' that, and its systems may refuse, throttle or restrict the account. Prompts go to OpenAI under'
  + ' your own account.'

const COPILOT_TOS = 'This signs in with your GitHub Copilot subscription. Copilot is sold for use in'
  + ' specific tools, and GitHub\'s terms may forbid other uses; its systems may refuse or restrict'
  + ' the account. Prompts go to GitHub under your own account.'

const XAI_TOS = 'The sign-in uses your SuperGrok or X Premium subscription through the OAuth of xAI\'s'
  + ' own tooling. That means using it outside the apps it is sold with: xAI\'s terms may forbid'
  + ' that, and its systems may refuse or restrict the account. The API key path below is unaffected.'

const KIMI_TOS = 'The sign-in uses your Kimi coding subscription (Moonshot AI) through the OAuth of'
  + ' Kimi\'s own tooling. That means using it outside the apps it is sold with: Moonshot\'s terms'
  + ' may forbid that, and its systems may refuse or restrict the account. The API key path below is'
  + ' unaffected.'

/** The rows, in display order. */
const rows: readonly ProviderCatalogEntry[] = [
  {
    provider: 'openai-codex',
    displayName: 'OpenAI Codex (ChatGPT subscription)',
    group: 'hosted',
    shipped: true,
    keyURL: 'https://chatgpt.com/',
    authHint: 'Sign in here with your ChatGPT Plus or Pro plan. No API key is used.',
    tags: ['hosted', 'responses', 'unofficial'],
    icon: 'openai-codex',
    color: '#10A37F',
    textIcon: 'CX',
    curated: true,
    oauth: { kind: 'engine', engineKey: 'llm-pi-ai/openai-codex', tosNote: CODEX_TOS },
  },
  {
    provider: 'github-copilot',
    displayName: 'GitHub Copilot (subscription)',
    group: 'hosted',
    shipped: true,
    keyURL: 'https://github.com/features/copilot',
    authHint: 'Sign in here with your Copilot plan through GitHub. No API key is used.',
    tags: ['hosted', 'unofficial'],
    icon: 'github-copilot',
    color: '#238636',
    textIcon: 'GC',
    curated: true,
    oauth: { kind: 'engine', engineKey: 'llm-pi-ai/github-copilot', tosNote: COPILOT_TOS },
  },
]

/**
 * Enrichment for hybrid rows already in the curated list: the same provider also
 * signs in with a subscription, beside its API key path.
 */
export const engineOAuthEnrichment: Readonly<Record<string, { oauth: ProviderCatalogEntry['oauth'] }>> = {
  xai: { oauth: { kind: 'engine', engineKey: 'llm-pi-ai/xai', besideKey: true, tosNote: XAI_TOS } },
  'kimi-coding': { oauth: { kind: 'engine', engineKey: 'llm-pi-ai/kimi-coding', besideKey: true, tosNote: KIMI_TOS } },
}

export const engineOAuthEntries: readonly ProviderCatalogEntry[] = rows
