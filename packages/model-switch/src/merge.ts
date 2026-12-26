/**
 * Pure merge helper for subagent `agentOptions` overrides.
 */

import type { AgentOptions } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import type { ModelSelectionConfig } from './shared.ts'

/**
 * Apply a custom subagent model selection only when the caller did not specify
 * an explicit `provider` or `model`. When an explicit route is present, it is
 * returned untouched so the configured `reasoningEffort` never leaks onto a
 * different model.
 */
export function mergeAgentOptions(
  requested: AgentOptions | undefined,
  selection: ModelSelectionConfig,
): AgentOptions {
  if (requested?.provider !== undefined || requested?.model !== undefined) {
    return requested
  }
  return {
    ...requested,
    provider: selection.provider,
    model: selection.model,
    ...(selection.reasoningEffort !== undefined && requested?.reasoningEffort === undefined
      ? { reasoningEffort: brandString<ReasoningEffortId>(selection.reasoningEffort) }
      : {}),
  }
}
