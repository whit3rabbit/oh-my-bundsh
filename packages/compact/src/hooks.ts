/**
 * Decoupled Cordis event contracts emitted around compaction so other plugins
 * (such as @bundsh/marketplace) can run PreCompact/PostCompact hooks without
 * importing @bundsh/compact.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'

export type HookTrigger = 'manual' | 'auto' | 'overflow'

export interface PreCompactPayload {
  agent: Agent
  trigger: HookTrigger
  customInstructions?: string
  signal: AbortSignal
}

export interface PreCompactOutcome {
  blocked?: boolean
  reason?: string
  additionalInstructions: string[]
}

export interface PostCompactPayload {
  agent: Agent
  trigger: HookTrigger
  summary: string
  signal: AbortSignal
}

export async function runPreCompactHooks(
  ctx: Context,
  payload: PreCompactPayload,
): Promise<PreCompactOutcome> {
  const events = ctx as unknown as {
    waterfall(
      name: 'bundsh-compact/pre-compact',
      payload: PreCompactPayload,
      next: () => Promise<PreCompactOutcome>,
    ): Promise<PreCompactOutcome>
  }
  return events.waterfall(
    'bundsh-compact/pre-compact',
    payload,
    () => Promise.resolve<PreCompactOutcome>({ additionalInstructions: [] }),
  )
}

export async function runPostCompactHooks(
  ctx: Context,
  payload: PostCompactPayload,
): Promise<void> {
  const events = ctx as unknown as {
    serial(name: 'bundsh-compact/post-compact', payload: PostCompactPayload): Promise<void>
  }
  await events.serial('bundsh-compact/post-compact', payload)
}
