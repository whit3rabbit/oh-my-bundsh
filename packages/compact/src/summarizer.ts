/**
 * Resilient multi-stage LLM summarization:
 *   1. Cache-reusing call (keeps live system prompt, tools, and message prefix).
 *   2. Stripped fallback (dedicated summarizer system prompt, plain transcript, no tools)
 *      when attempt 1 emits tool calls or returns no text.
 *   3. Single retry if the reply omits <summary>...</summary> tags (still accepting
 *      non-empty plain text after retry so small/local models never fail needlessly).
 *   4. Fallback to the currently selected model on non-input, non-abort errors.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import {
  BlockAssembler,
  CONTEXT_WINDOW_EXCEEDED_CODE,
  createSystemMessage,
  HarnessError,
  IMAGE_OFFLOAD_REQUIRED_CODE,
  LlmError,
  type ContentBlock,
  type FinishReason,
  type GenerateOptions,
  type RequestMessage,
  type TokenUsage,
  type ToolSchema,
} from '@deepseek-ai/dsh-llm'
import {
  extractSummary,
  hasToolCalls,
  RETRY_SUMMARY_PROMPT,
  STRIPPED_SYSTEM_PROMPT,
} from './prompt.ts'
import { estimateTextTokens, OMISSION_NOTE_TEXT } from './range.ts'

const MARGIN_TOKENS = 32_768
const MARGIN_ROOM_SHARE = 4
const DEFAULT_MAX_TOKENS = 65_536
const DEFAULT_MIN_SUMMARY_TOKENS = 16_384

export const OMISSION_NOTE: RequestMessage = Object.freeze({
  role: 'user' as const,
  content: [{ type: 'text' as const, text: OMISSION_NOTE_TEXT }],
})

export class SummaryTooLargeError extends HarnessError {
  constructor(message: string, readonly inputBudgetTokens: number) {
    super(message, 'COMPACTION_SUMMARY_TOO_LARGE')
    this.name = 'SummaryTooLargeError'
  }
}

export function isSummarySizeFailure(error: unknown): boolean {
  return error instanceof SummaryTooLargeError
    || (error instanceof LlmError && error.code === CONTEXT_WINDOW_EXCEEDED_CODE)
}

export function isSummaryInputFailure(error: unknown): boolean {
  return isSummarySizeFailure(error)
    || (error instanceof LlmError && error.code === IMAGE_OFFLOAD_REQUIRED_CODE)
}

export function fittedOutputCap(maxTokens: number, contextWindow: number, inputTokens: number): number {
  const room = contextWindow - inputTokens
  return Math.min(maxTokens, Math.floor(room - Math.min(MARGIN_TOKENS, room / MARGIN_ROOM_SHARE)))
}

export function inputBudget(minSummaryTokens: number, contextWindow: number): number {
  const room = minSummaryTokens <= MARGIN_TOKENS * (MARGIN_ROOM_SHARE - 1)
    ? Math.ceil(minSummaryTokens * MARGIN_ROOM_SHARE / (MARGIN_ROOM_SHARE - 1))
    : minSummaryTokens + MARGIN_TOKENS
  return contextWindow - room
}

export interface SummaryRoute {
  provider: string
  model: string
}

export interface SummarizationInput {
  readonly tools?: readonly ToolSchema[]
  readonly messages: readonly RequestMessage[]
  readonly inputTokens: number
}

export interface SummaryConfig {
  summarizationProvider?: string
  summarizationModel?: string
  maxTokens?: number
  minSummaryTokens?: number
}

export interface SummaryResult {
  summaryText: string
  summaryBlocks: ContentBlock[]
  rawOutput: ContentBlock[]
  provider: string
  model: string
  maxTokens: number
  usage?: TokenUsage
  structured: boolean
  mode: 'cache-prefix' | 'stripped'
}

export function serializeForStrippedFallback(messages: readonly RequestMessage[]): string {
  const sections: string[] = []
  for (const message of messages) {
    if (message.role === 'system') continue
    if (message.role === 'developer') {
      const text = blocksToText(message.content)
      if (text) sections.push(`[Context]\n${text}`)
      continue
    }
    if (message.role === 'user') {
      const text = blocksToText(message.content)
      if (text) sections.push(`[User]\n${text}`)
      continue
    }
    if (message.role === 'assistant') {
      const parts: string[] = []
      const text = blocksToText(message.content)
      if (text) parts.push(`[Assistant]\n${text}`)
      for (const block of message.content) {
        if (block.type === 'tool-call') {
          parts.push(`[Tool call: ${block.name}(${block.arguments})]`)
        }
      }
      if (parts.length > 0) sections.push(parts.join('\n'))
      continue
    }
    if (message.role === 'tool') {
      const label = message.isError ? '[Tool error]' : '[Tool result]'
      const text = blocksToText(message.content)
      sections.push(`${label}\n${text}`)
    }
  }
  return sections.join('\n\n')
}

function blocksToText(blocks: readonly ContentBlock[]): string {
  const parts: string[] = []
  for (const block of blocks) {
    if (block.type === 'text') parts.push(block.text)
    else if (block.type === 'image') parts.push(block.attachment.name ? `[image: ${block.attachment.name}]` : '[image]')
    else if (block.type === 'file') parts.push(`[file: ${block.attachment.name ?? 'attachment'}]`)
  }
  return parts.join('\n').trim()
}

function finishError(finish: FinishReason): Error | undefined {
  switch (finish.kind) {
    case 'error':
    case 'aborted':
      return LlmError.fromFailure(finish.failure)
    case 'max-tokens': {
      const error = new Error('summarization truncated at the token cap (incomplete checkpoint)') as Error & { code?: string }
      error.code = 'MAX_TOKENS'
      return error
    }
    default:
      return undefined
  }
}

function resolveRouteBudgets(config: SummaryConfig, contextWindow: number | undefined): { maxTokens: number; minSummaryTokens: number } {
  const baseMax = config.maxTokens ?? DEFAULT_MAX_TOKENS
  const scaledMin = contextWindow !== undefined
    ? Math.min(DEFAULT_MIN_SUMMARY_TOKENS, Math.ceil(contextWindow / 16))
    : DEFAULT_MIN_SUMMARY_TOKENS
  const minSummaryTokens = Math.min(config.minSummaryTokens ?? scaledMin, baseMax)
  return { maxTokens: baseMax, minSummaryTokens }
}

function completeRoute(route: { provider?: string; model?: string } | undefined): SummaryRoute | undefined {
  if (!route?.provider || !route.model) return undefined
  return { provider: route.provider, model: route.model }
}

async function runSingleCall(
  ctx: Context,
  options: GenerateOptions,
): Promise<{ blocks: ContentBlock[]; usage?: TokenUsage }> {
  const assembler = new BlockAssembler()
  for await (const chunk of ctx.llm.stream(options)) assembler.push(chunk)
  const error = finishError(assembler.finish)
  if (error !== undefined) throw error
  return {
    blocks: assembler.blocks(),
    ...(assembler.usage === undefined ? {} : { usage: assembler.usage }),
  }
}

async function summarizeOnRoute(
  ctx: Context,
  config: SummaryConfig,
  input: SummarizationInput,
  compactPrompt: string,
  agent: Agent,
  route: SummaryRoute,
  signal?: AbortSignal,
): Promise<SummaryResult> {
  const instructionTokens = estimateTextTokens(compactPrompt)
  const info = await ctx.llm.resolveModelInfo(route.provider, route.model, signal)
  const budgets = resolveRouteBudgets(config, info.context?.contextWindow)
  let maxTokens = budgets.maxTokens
  if (info.context !== undefined) {
    const { contextWindow } = info.context
    maxTokens = fittedOutputCap(budgets.maxTokens, contextWindow, input.inputTokens + instructionTokens)
    if (maxTokens < budgets.minSummaryTokens) {
      throw new SummaryTooLargeError(
        `summarization input of about ${input.inputTokens} tokens leaves fewer than ${budgets.minSummaryTokens} output tokens `
        + `in the ${contextWindow}-token context window of ${route.provider}/${route.model}`,
        inputBudget(budgets.minSummaryTokens, contextWindow) - instructionTokens,
      )
    }
  }

  const baseOptions = {
    provider: route.provider,
    model: route.model,
    maxTokens,
    sessionId: agent.session.id,
    purpose: 'compaction' as unknown as GenerateOptions['purpose'],
    ...(signal === undefined ? {} : { signal }),
  }

  const headerConfig = agent.session.requestHeader()?.config
  const reasoningEffort = headerConfig?.provider === route.provider
    && headerConfig.model === route.model
    && headerConfig.reasoningEffort !== undefined
    && info.reasoning?.efforts?.some(effort => (typeof effort === 'string' ? effort : effort.id) === headerConfig.reasoningEffort)
    ? headerConfig.reasoningEffort
    : undefined

  // Attempt 1: cache-reusing call sharing the conversation's system prompt, tools, and prefix.
  const cacheMessages: RequestMessage[] = [
    ...input.messages,
    { role: 'user', content: [{ type: 'text', text: compactPrompt }] },
  ]
  const first = await runSingleCall(ctx, {
    ...baseOptions,
    messages: cacheMessages,
    toolHistory: agent.session.toolHistory(),
    ...(input.tools === undefined ? {} : { tools: [...input.tools] }),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
  })

  const firstToolCalls = hasToolCalls(first.blocks)
  const firstExtracted = firstToolCalls ? null : extractSummary(first.blocks)

  let chosen = firstExtracted
  let chosenRaw = first.blocks
  let chosenUsage = first.usage
  let chosenMode: 'cache-prefix' | 'stripped' = 'cache-prefix'

  // Attempt 2: stripped fallback if attempt 1 emitted tool calls or returned no text.
  if (chosen === null) {
    const transcript = serializeForStrippedFallback(input.messages)
    const strippedContent = transcript ? `${transcript}\n\n${compactPrompt}` : compactPrompt
    const strippedMessages: RequestMessage[] = [
      createSystemMessage(STRIPPED_SYSTEM_PROMPT),
      { role: 'user', content: [{ type: 'text', text: strippedContent }] },
    ]
    const stripped = await runSingleCall(ctx, {
      ...baseOptions,
      messages: strippedMessages,
    })
    chosenMode = 'stripped'
    chosenRaw = stripped.blocks
    chosenUsage = stripped.usage ?? first.usage
    chosen = hasToolCalls(stripped.blocks) ? null : extractSummary(stripped.blocks)
  }

  if (chosen === null) {
    throw new Error('summarization produced no text summary content')
  }

  // If the model replied with plain text (missing <summary> tags), ask once more to format it.
  if (!chosen.structured) {
    try {
      const retry = await runSingleCall(ctx, {
        ...baseOptions,
        messages: [
          createSystemMessage(STRIPPED_SYSTEM_PROMPT),
          { role: 'user', content: [{ type: 'text', text: `Draft summary:\n\n${chosen.summary}\n\n${RETRY_SUMMARY_PROMPT}` }] },
        ],
      })
      const retryExtracted = hasToolCalls(retry.blocks) ? null : extractSummary(retry.blocks)
      // Without the tags, the reply may be a question or an apology. The draft is worth more.
      if (retryExtracted?.structured) {
        chosen = retryExtracted
        chosenRaw = retry.blocks
        chosenUsage = retry.usage ?? chosenUsage
        chosenMode = 'stripped'
      }
    } catch (error) {
      if (signal?.aborted) throw error
      // Keep the non-empty plain-text summary from the previous attempt.
    }
  }

  return {
    summaryText: chosen.summary,
    summaryBlocks: [{ type: 'text', text: chosen.summary }],
    rawOutput: chosenRaw,
    provider: route.provider,
    model: route.model,
    maxTokens,
    ...(chosenUsage === undefined ? {} : { usage: chosenUsage }),
    structured: chosen.structured,
    mode: chosenMode,
  }
}

export async function summarizeConversation(
  ctx: Context,
  config: SummaryConfig,
  input: SummarizationInput,
  compactPrompt: string,
  agent: Agent,
  preferredRoute: SummaryRoute | undefined,
  signal?: AbortSignal,
): Promise<SummaryResult> {
  const configured = config.summarizationProvider && config.summarizationModel
    ? { provider: config.summarizationProvider, model: config.summarizationModel }
    : undefined
  const route = configured ?? preferredRoute ?? completeRoute(agent.model.current()) ?? completeRoute(agent.options)
  if (route === undefined) {
    throw new Error(
      'no provider/model available for summarization: configure summarizationProvider/summarizationModel or route one request first',
    )
  }
  try {
    return await summarizeOnRoute(ctx, config, input, compactPrompt, agent, route, signal)
  } catch (error) {
    if (signal?.aborted || configured !== undefined || isSummaryInputFailure(error)) throw error
    const selected = completeRoute(agent.model.current())
    if (selected === undefined || (selected.provider === route.provider && selected.model === route.model)) {
      throw error
    }
    ctx.logger.warn(
      `compact: summary on ${route.provider}/${route.model} failed (${String(error)}); retrying on ${selected.provider}/${selected.model}`,
    )
    return summarizeOnRoute(ctx, config, input, compactPrompt, agent, selected, signal)
  }
}
