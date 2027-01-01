/** Names and states that the engine's half sends in English. The page shows those it knows in the language of the user, and any other, such as the name of an app, as it is. */
import type { Key, Translate } from './locales.ts'

const SOURCES: Readonly<Record<string, Key>> = {
  'Bundsh skills': 'sourceOwn',
  'Shared Agent': 'sourceShared',
  'Marketplace plugins': 'sourcePlugins',
  'Project Agent': 'sourceProjectShared',
}

const STATES: Readonly<Record<string, Key>> = {
  'connected': 'mcpConnected',
  'not started': 'mcpNotStarted',
  'stopped': 'mcpStopped',
  'failed': 'mcpFailed',
  'reconnecting': 'mcpReconnecting',
  'connecting': 'mcpConnecting',
  'closed': 'mcpClosed',
  'disabled': 'mcpDisabled',
  'waiting-credentials': 'mcpWaitingCredentials',
  'waiting-authorization': 'mcpWaitingAuthorization',
}

/** The folder that a skill comes from. */
export function sourceName(tr: Translate, label: string): string {
  if (Object.hasOwn(SOURCES, label)) return tr(SOURCES[label]!)
  const app = /^Project (.+)$/u.exec(label)?.[1]
  return app === undefined ? label : tr('sourceProject', { name: app })
}

/** How an MCP server of a plugin is doing. */
export const serverState = (tr: Translate, state: string): string => Object.hasOwn(STATES, state) ? tr(STATES[state]!) : state
