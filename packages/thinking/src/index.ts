/**
 * @bundsh/thinking — quick thinking-effort switching via `/effort`, an inline
 * composer control, and `Ctrl+Shift+E`, complementing built-in `/model` and `ModelSelect`.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ModelSelection } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandDefinitionId, CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { buildEffortChoices, effectiveEffortOf, effortLabelOf, parseEffortArg } from './effort.ts'

export {
  buildEffortChoices,
  cycleEffortChoice,
  effectiveEffortOf,
  effortLabelOf,
  OFF_HIDDEN_PROVIDERS,
  parseEffortArg,
} from './effort.ts'
export type { EffortChoice, EffortOption, ParsedEffortArg, ReasoningSpec } from './effort.ts'

export const name = 'bundsh-thinking'

export const inject = ['commands', 'llm']

export function apply(ctx: Context): void {
  ctx.effect(() => ctx.commands.register({
    definitionId: brandString<CommandDefinitionId>('@bundsh/thinking/effort'),
    name: 'effort',
    description: 'Show or change the thinking effort level for the current model',
    input: { hint: '[level | default | next | prev]' },
    handler: async (invocation: CommandInvocation): Promise<CommandResult> => {
      const current = invocation.agent.model.current() ?? ctx.get('agentDefaultModel')?.currentSelection()
      if (!current) {
        return { kind: 'error', text: 'No model is selected for this session. Pick a model with /model first.' }
      }
      let info
      try {
        info = await ctx.llm.resolveModelInfo(current.provider, current.model, invocation.signal)
      } catch (error) {
        return {
          kind: 'error',
          text: `Could not resolve model ${current.provider}/${current.model}: ${error instanceof Error ? error.message : String(error)}`,
        }
      }
      const choices = buildEffortChoices(info.reasoning, current.provider)
      if (choices.length === 0) {
        return {
          kind: 'error',
          text: `Model ${info.name} (${current.provider}/${current.model}) does not advertise thinking effort levels.`,
        }
      }
      const effective = effectiveEffortOf(current.reasoningEffort, info.reasoning)
      const parsed = parseEffortArg(invocation.rawInput, choices, effective, info.reasoning?.defaultEffort)
      if (parsed.kind === 'status') {
        return {
          kind: 'success',
          text: `Thinking effort for ${info.name}: ${effortLabelOf(choices, effective)} (available: ${choices.map(choice => choice.effort ?? 'default').join(', ')})`,
        }
      }
      if (parsed.kind === 'invalid') {
        return {
          kind: 'error',
          text: `Unknown effort "${invocation.rawInput.trim()}". Available for ${info.name}: ${parsed.valid.join(', ')}, next, prev, default.`,
        }
      }
      const nextSelection: ModelSelection = {
        provider: current.provider,
        model: current.model,
        ...(parsed.choice.effort === undefined ? {} : { reasoningEffort: brandString<ReasoningEffortId>(parsed.choice.effort) }),
      }
      try {
        await ctx.llm.resolveCallConfig(nextSelection, invocation.signal)
      } catch (error) {
        return {
          kind: 'error',
          text: `Could not set thinking effort to ${parsed.choice.label}: ${error instanceof Error ? error.message : String(error)}`,
        }
      }
      invocation.agent.model.select(nextSelection)
      if (invocation.agent.session.header.origin !== 'subagent') {
        void ctx.get('agentDefaultModel')?.saveSelection(nextSelection).catch(() => {})
      }
      return {
        kind: 'success',
        text: `Thinking effort set to ${parsed.choice.label} for ${info.name}.`,
      }
    },
  }), 'bundsh-thinking: /effort command')
}
