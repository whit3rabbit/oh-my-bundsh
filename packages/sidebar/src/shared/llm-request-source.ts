/**
 * The producer-owned source kind for the plugin's ONE-SHOT LLM requests.
 *
 * The commit-message suggestion and the selection translation call the
 * harness LLM service directly (no agent, no session event).
 */
import type {} from '@deepseek-ai/dsh-llm'

/** Source kind stamped on a one-shot request's synthetic user message. */
export const LLM_REQUEST_SOURCE_KIND = 'plugin:bundsh-sidebar:llm'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'bundsh-sidebar-llm-request': {
      readonly kind: typeof LLM_REQUEST_SOURCE_KIND
      readonly form: 'catalog'
    }
  }
}
