/**
 * /review, /review-status and /review-cancel.
 * Derived from https://github.com/MichengAI/dsh-code-review (Apache-2.0). Changed: see README.md.
 * Copyright 2026 MichengAI contributors.
 */
import { join } from 'node:path'
import { homedir } from 'node:os'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type {} from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import z from '@deepseek-ai/schemastery'
import { parseReport, renderReport } from './report.ts'
import { limitReviewers, runReviewer } from './reviewer.ts'
import { SavedReports } from './saved.ts'
import { chooseTarget } from './target.ts'

declare module '@deepseek-ai/dsh-llm' {
  interface MessageSourceMap {
    'bundsh-code-review': { readonly kind: 'bundsh-code-review' }
  }
}

export const name = 'bundsh-code-review'

export const inject = ['commands', 'shell', 'sandboxPolicy', 'sessionProjections', 'subagents', 'subprocess', 'systemPrompt', 'tools', 'userQuestions', 'workingDirectory']

export interface Config {
  /** Model for the reviewer, from the provider the session uses. The default is the session's model. */
  model?: string
}

export const Config: z<Config> = z.object({ model: z.string() })

export function apply(ctx: Context, config: Config): void {
  const saved = new SavedReports(join(process.env.DSH_HOME ?? join(homedir(), '.dsh'), 'code-review'))
  const starting = limitReviewers(ctx)
  /** One review at a time for each session. */
  const active = new Map<string, AbortController>()
  const runs = new Set<Promise<void>>()
  const cleanups = new Set<Promise<void>>()
  /** Reports that their session already has, and that are still being written. */
  const saving = new Map<string, Promise<void>>()

  ctx.effect(() => async () => {
    for (const controller of active.values()) controller.abort(new Error('The code review plugin was turned off.'))
    await Promise.all(runs)
    await Promise.allSettled(cleanups)
  }, 'bundsh-code-review.runs')

  ctx.commands.register({
    name: 'review',
    description: 'Have a separate agent review your changes. It cannot change files.',
    input: { hint: 'Leave empty to choose, or give a pull request (#12) or say what to look at' },
    handler({ agent, rawInput }) {
      if (active.has(agent.id)) return { kind: 'error', text: 'A review is already running in this session. Wait for it, or use /review-cancel.' }
      const controller = new AbortController()
      active.set(agent.id, controller)
      const run = review(agent, rawInput.trim(), controller.signal).finally(() => {
        active.delete(agent.id)
        runs.delete(run)
      })
      runs.add(run)
      // The review outlives this request, so it does not listen to the request's own cancel signal.
      return { kind: 'success', text: rawInput.trim() ? 'Review started. The report will appear here.' : 'Choose what to review.' }
    },
  })

  ctx.commands.register({
    name: 'review-cancel',
    description: 'Stop the code review that is running in this session',
    handler({ agent }) {
      const controller = active.get(agent.id)
      controller?.abort(new Error('You cancelled it.'))
      return { kind: 'success', text: controller ? 'Cancelling the review.' : 'No review is running.' }
    },
  })

  ctx.commands.register({
    name: 'review-status',
    description: 'Show the last code review of this session',
    async handler({ agent }) {
      const unsaved = saving.get(agent.id)
      if (unsaved) await unsaved
      else if (active.has(agent.id)) return { kind: 'success', text: 'A review is running.' }
      return { kind: 'success', text: await saved.read(agent.id) ?? 'This session has no code review yet.' }
    },
  })

  /** Never rejects: whatever happens is reported in the session. */
  async function review(agent: Agent, input: string, signal: AbortSignal): Promise<void> {
    let text: string
    let instruction: string
    try {
      const target = await chooseTarget(ctx, agent, input, signal)
      // Replaced by the report. If bundsh stops first, this is what /review-status finds.
      await save(agent, `## Code review: ${target.label}\n\nThis review did not finish, because bundsh stopped while it was running.`)
      const report = parseReport(await runReviewer(ctx, starting, agent, target.prompt, signal, config.model, cleanups))
      text = `## Code review: ${target.label}\n\n${renderReport(report)}`
      instruction = 'Show this report to the user word for word. Do not add, remove or rewrite findings, and do not fix anything until the user asks.'
    } catch (error) {
      const reason: unknown = signal.aborted ? signal.reason : error
      text = `## Code review did not finish\n\n${reason instanceof Error ? reason.message : String(reason)}`
      instruction = 'Tell the user this, word for word. Do not try again and do not review the code yourself.'
    }
    // Not awaited before the reply: no agent runs in between, so a slow disk would make bundsh look idle.
    const written = save(agent, text)
    saving.set(agent.id, written)
    try {
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: `${text}\n\n---\n${instruction}` }],
        source: { kind: 'bundsh-code-review' },
      }))
    } catch (error) {
      // The session was closed in the meantime. /review-status still has the report.
      ctx.logger.warn(`code review: could not deliver the report: ${String(error)}`)
    }
    await written
    saving.delete(agent.id)
  }

  /** A full disk must not cost the user the report, which the session also gets. */
  async function save(agent: Agent, text: string): Promise<void> {
    try {
      await saved.write(agent.id, text)
    } catch (error) {
      ctx.logger.warn(`code review: could not save the report: ${String(error)}`)
    }
  }
}
