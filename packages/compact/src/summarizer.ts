/**
 * Resilient multi-stage LLM summarization:
 *   1. Cache-reusing call (keeps live system prompt, tools, and message prefix).
 *   2. Stripped fallback (dedicated summarizer system prompt, plain transcript, no tools)
 *      when attempt 1 emits tool calls or returns no text.
 *   3. Single retry if the reply omits <summary>...</summary> tags (still accepting
 *      non-empty plain text after retry so small/local models never fail needlessly).
 *   4. Fallback to the currently selected model on non-input, non-abort errors.
 * A short provider error is retried first, and a reply that the output limit cut off is asked for once more, shorter.
 */
import { setTimeout as sleep } from 'node:timers/promises'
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
  type ResolvedRetryPolicy,
  type TokenUsage,
  type ToolSchema,
} from '@deepseek-ai/dsh-llm'
import {
  disarmLabels,
  extractSummary,
  hasToolCalls,
  holdsWholeSummary,
  RETRY_SUMMARY_PROMPT,
  shorterPrompt,
  STRIPPED_SYSTEM_PROMPT,
} from './prompt.ts'
import { estimateTextTokens, OMISSION_NOTE_TEXT } from './range.ts'

const MARGIN_TOKENS = 32_768
const MARGIN_ROOM_SHARE = 4
const DEFAULT_MAX_TOKENS = 65_536
const DEFAULT_MIN_SUMMARY_TOKENS = 16_384
/** Fewer than the engine makes for a reply: a summary can hold up a turn, and another model may be there to write it. */
const MAX_RETRIES = 2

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

/** The reply was cut off twice. `roomHelps` says whether the window set the limit, so that less input leaves more room. */
export class SummaryCutError extends HarnessError {
  constructor(readonly roomHelps: boolean) {
    super('summarization truncated at the token cap (incomplete checkpoint)', 'MAX_TOKENS')
    this.name = 'SummaryCutError'
  }
}

/** The requests that one summary took, with their tokens. */
export class SummarySpend {
  requests = 0
  private readonly routes = new Map<string, TokenUsage>()

  add({ provider, model }: SummaryRoute, usage: TokenUsage | undefined): void {
    this.requests += 1
    if (usage === undefined) return
    const key = JSON.stringify([provider, model])
    const before = this.routes.get(key)
    this.routes.set(key, before === undefined ? usage : addUsage(before, usage))
  }

  /** What `route` used, or nothing if another model used some too: the event names one model, whose price would count for all. */
  usageOn({ provider, model }: SummaryRoute): TokenUsage | undefined {
    return this.routes.size > 1 ? undefined : this.routes.get(JSON.stringify([provider, model]))
  }
}

function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  const sum: TokenUsage = { inputTokens: a.inputTokens + b.inputTokens, outputTokens: a.outputTokens + b.outputTokens }
  if (a.totalTokens !== undefined && b.totalTokens !== undefined) sum.totalTokens = a.totalTokens + b.totalTokens
  for (const key of ['cacheReadTokens', 'cacheWriteTokens', 'reasoningTokens'] as const) {
    if (a[key] !== undefined || b[key] !== undefined) sum[key] = (a[key] ?? 0) + (b[key] ?? 0)
  }
  return sum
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
      const text = disarmLabels(blocksToText(message.content))
      if (text) sections.push(`[Context]\n${text}`)
      continue
    }
    if (message.role === 'user') {
      const text = disarmLabels(blocksToText(message.content))
      if (text) sections.push(`[User]\n${text}`)
      continue
    }
    if (message.role === 'assistant') {
      const parts: string[] = []
      const text = disarmLabels(blocksToText(message.content))
      if (text) parts.push(`[Assistant]\n${text}`)
      for (const block of message.content) {
        if (block.type === 'tool-call') {
          parts.push(`[Tool call: ${block.name}(${disarmLabels(block.arguments)})]`)
        }
      }
      if (parts.length > 0) sections.push(parts.join('\n'))
      continue
    }
    if (message.role === 'tool') {
      const label = message.isError ? '[Tool error]' : '[Tool result]'
      const text = disarmLabels(blocksToText(message.content))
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

interface Reply {
  readonly blocks: ContentBlock[]
  /** Whether the output limit cut it off. */
  readonly cut: boolean
}

async function runSingleCall(ctx: Context, options: GenerateOptions, spend: SummarySpend): Promise<Reply> {
  const assembler = new BlockAssembler()
  try {
    for await (const chunk of ctx.llm.stream(options)) assembler.push(chunk)
  } finally {
    spend.add(options, assembler.usage)
  }
  const error = finishError(assembler.finish)
  if (error !== undefined) throw error
  return { blocks: assembler.blocks(), cut: assembler.finish.kind === 'max-tokens' }
}

/** How long to wait before the same request again, by the rules the provider has for replies. Nothing if that would not help. */
function retryDelay(error: unknown, policy: ResolvedRetryPolicy, retry: number): number | undefined {
  if (!(error instanceof LlmError) || isSummaryInputFailure(error)) return undefined
  if (policy.mode === 'normal' && !policy.retryableCodes.includes(error.failure.code)) return undefined
  const asked = error.failure.providerRetryAfterMs
  if (asked !== undefined) return asked > policy.maxDelayMs ? undefined : asked
  const jitter = 1 - policy.jitterRatio + 2 * policy.jitterRatio * Math.random()
  return Math.min(policy.initialDelayMs * 2 ** (retry - 1) * jitter, policy.maxDelayMs)
}

async function summarizeOnRoute(
  ctx: Context,
  config: SummaryConfig,
  input: SummarizationInput,
  compactPrompt: string,
  agent: Agent,
  route: SummaryRoute,
  spend: SummarySpend,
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

  const policy = ctx.llm.providerRetryPolicy(route.provider)
  // For all requests on this route together, so that a provider with trouble does not hold up the turn at each step.
  const maxRetries = policy.mode === 'normal' ? Math.min(MAX_RETRIES, policy.maxRetries) : MAX_RETRIES
  let retries = 0
  const call = async (options: GenerateOptions): Promise<Reply> => {
    for (;;) {
      try {
        return await runSingleCall(ctx, options, spend)
      } catch (error) {
        const delay = retries < maxRetries && !signal?.aborted ? retryDelay(error, policy, retries + 1) : undefined
        if (delay === undefined) throw error
        retries += 1
        ctx.logger.warn(`compact: summary request on ${route.provider}/${route.model} failed (${String(error)}); retry ${retries} of ${maxRetries} in ${Math.round(delay)} ms`)
        await sleep(delay, undefined, signal === undefined ? {} : { signal })
      }
    }
  }
  /** Ask for the summary. If the output limit cuts it off, ask once more for a shorter one, after the same messages. */
  const ask = async (request: (prompt: string) => GenerateOptions): Promise<ContentBlock[]> => {
    const reply = await call(request(compactPrompt))
    if (!reply.cut || hasToolCalls(reply.blocks) || holdsWholeSummary(reply.blocks)) return reply.blocks
    const shorter = await call(request(`${compactPrompt}\n\n${shorterPrompt(maxTokens)}`))
    if (shorter.cut && !holdsWholeSummary(shorter.blocks)) {
      throw new SummaryCutError(maxTokens < budgets.maxTokens)
    }
    return shorter.blocks
  }

  // Attempt 1: cache-reusing call sharing the conversation's system prompt, tools, and prefix.
  const first = await ask(prompt => ({
    ...baseOptions,
    messages: [...input.messages, { role: 'user', content: [{ type: 'text', text: prompt }] }],
    toolHistory: agent.session.toolHistory(),
    ...(input.tools === undefined ? {} : { tools: [...input.tools] }),
    ...(reasoningEffort === undefined ? {} : { reasoningEffort }),
  }))

  let chosen = hasToolCalls(first) ? null : extractSummary(first)
  let chosenRaw = first
  let chosenMode: 'cache-prefix' | 'stripped' = 'cache-prefix'

  // Attempt 2: stripped fallback if attempt 1 emitted tool calls or returned no text.
  if (chosen === null) {
    const transcript = serializeForStrippedFallback(input.messages)
    const stripped = await ask(prompt => ({
      ...baseOptions,
      messages: [
        createSystemMessage(STRIPPED_SYSTEM_PROMPT),
        { role: 'user', content: [{ type: 'text', text: transcript ? `${transcript}\n\n${prompt}` : prompt }] },
      ],
    }))
    chosenMode = 'stripped'
    chosenRaw = stripped
    chosen = hasToolCalls(stripped) ? null : extractSummary(stripped)
  }

  if (chosen === null) {
    throw new Error('summarization produced no text summary content')
  }

  // If the model replied with plain text (missing <summary> tags), ask once more to format it.
  if (!chosen.structured) {
    try {
      const retry = await call({
        ...baseOptions,
        messages: [
          createSystemMessage(STRIPPED_SYSTEM_PROMPT),
          { role: 'user', content: [{ type: 'text', text: `Draft summary:\n\n${chosen.summary}\n\n${RETRY_SUMMARY_PROMPT}` }] },
        ],
      })
      const retryExtracted = hasToolCalls(retry.blocks) || (retry.cut && !holdsWholeSummary(retry.blocks)) ? null : extractSummary(retry.blocks)
      // Without the tags, the reply may be a question or an apology. The draft is worth more.
      if (retryExtracted?.structured) {
        chosen = retryExtracted
        chosenRaw = retry.blocks
        chosenMode = 'stripped'
      }
    } catch (error) {
      if (signal?.aborted) throw error
      // Keep the non-empty plain-text summary from the previous attempt.
    }
  }

  const usage = spend.usageOn(route)
  return {
    summaryText: chosen.summary,
    summaryBlocks: [{ type: 'text', text: chosen.summary }],
    rawOutput: chosenRaw,
    provider: route.provider,
    model: route.model,
    maxTokens,
    ...(usage === undefined ? {} : { usage }),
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
  spend: SummarySpend,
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
    return await summarizeOnRoute(ctx, config, input, compactPrompt, agent, route, spend, signal)
  } catch (error) {
    if (signal?.aborted || configured !== undefined || isSummaryInputFailure(error)) throw error
    const selected = completeRoute(agent.model.current())
    if (selected === undefined || (selected.provider === route.provider && selected.model === route.model)) {
      throw error
    }
    ctx.logger.warn(
      `compact: summary on ${route.provider}/${route.model} failed (${String(error)}); retrying on ${selected.provider}/${selected.model}`,
    )
    return summarizeOnRoute(ctx, config, input, compactPrompt, agent, selected, spend, signal)
  }
}
