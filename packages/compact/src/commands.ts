/**
 * Per-agent /compact (shadows the preset's argument-free command so custom
 * instructions work everywhere) and global /autocompact configuration command.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import { brandString } from '@deepseek-ai/dsh-brand'
import type { CommandDefinitionId, CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import { ManualCompactionError } from '@deepseek-ai/dsh-compaction'
import type { SmartCompactionEngine } from './engine.ts'
import { formatTokens, parsePctArg, parseWindowArg } from './settings.ts'

const AUTOCOMPACT_USAGE = 'Usage: /autocompact [status | on | off | auto | <window> | <pct>% | mode reactive | mode full | reset]'

function manualFailure(error: ManualCompactionError): CommandResult {
  switch (error.code) {
    case 'busy':
      return { kind: 'error', text: 'Compaction is unavailable because another compaction is active, or the agent is not idle.' }
    case 'cancelled':
      return { kind: 'error', text: error.message || 'Compaction cancelled.' }
    case 'changed':
      return { kind: 'error', text: 'The history selected for compaction changed before it could be replaced. The attempt is recorded in the session log.' }
    case 'summary':
      return { kind: 'error', text: 'Compaction could not produce a useful summary. The attempt is recorded in the session log.' }
    case 'commit':
      return { kind: 'error', text: 'Compaction did not finish cleanly; some session history may have changed. Inspect the session before retrying.' }
    case 'persistence':
      return { kind: 'error', text: 'Compaction finished, but the session could not be saved.' }
  }
}

export function registerCompactCommandForAgent(engine: SmartCompactionEngine, agent: Agent): { ready: Promise<void>; dispose: () => void } {
  const handler = async (invocation: CommandInvocation): Promise<CommandResult> => {
    const customInstructions = invocation.rawInput.trim()
    try {
      const result = await engine.compactManual(
        invocation.agent,
        invocation.signal,
        invocation.commandId,
        customInstructions || undefined,
      )
      if (result === null) return { kind: 'success', text: 'No compactable history yet.' }
      return {
        kind: 'success',
        text: `Compacted ${result.shadowedSeqs.length} history items (~${formatTokens(result.shadowedTokenCount)} tokens).`,
        sourceEventSeq: result.summarySeq,
      }
    } catch (error) {
      if (invocation.signal.aborted) return { kind: 'error', text: 'Compaction cancelled.' }
      if (error instanceof ManualCompactionError) return manualFailure(error)
      throw error
    }
  }

  let registered = false
  let resolveReady!: () => void
  const ready = new Promise<void>((resolve) => { resolveReady = resolve })
  const fiber = agent.ctx.inject(['commands'], (scoped) => {
    scoped.commands.register({
      definitionId: brandString<CommandDefinitionId>('@deepseek-ai/dsh-command-compact'),
      name: 'compact',
      description: 'Compact older conversation history (optionally pass focus instructions)',
      input: { hint: 'Optional focus instructions for the summary' },
      handler,
    })
    registered = true
    resolveReady()
  })
  // If inject already rejected or stays pending until disposal, never leak the promise.
  void fiber.await().then(() => resolveReady(), () => resolveReady())
  return {
    ready: registered ? Promise.resolve() : ready,
    dispose: () => { void fiber.dispose() },
  }
}

async function formatStatus(ctx: Context, engine: SmartCompactionEngine, agent: Agent): Promise<string> {
  const settings = engine.resolveSettings()
  const lines: string[] = [
    `Auto-compact: ${settings.compactDisabled ? 'disabled (DISABLE_COMPACT)' : settings.autoCompactEnabled ? 'on' : `off (${settings.sources.enabled})`}`,
    `Mode: ${settings.mode}${settings.autoCompactWindow === 'auto' ? ' (reactive overflow-only)' : ''}`,
    `Window setting: ${settings.autoCompactWindow === undefined ? 'model default' : settings.autoCompactWindow === 'auto' ? 'auto' : formatTokens(settings.autoCompactWindow)} (${settings.sources.window})`,
  ]
  if (settings.autoCompactPct !== undefined) {
    lines.push(`Threshold override: ${settings.autoCompactPct}% (${settings.sources.pct})`)
  }
  const header = agent.session.requestHeader()
  const resolved = await engine.resolveBudgets(agent, header)
  if (resolved) {
    const { budgets, target } = resolved
    const current = ctx.tokenMeter.measure(agent.session, header).totalTokens
    const targetKey = `${target.provider}/${target.model}`
    const guard = engine.guard.getStatus(agent, targetKey)
    lines.push(`Model: ${targetKey} (${formatTokens(budgets.window)} token window)`)
    lines.push(`Current tokens: ~${formatTokens(current)} / ${formatTokens(budgets.effectiveWindow)} effective`)
    if (budgets.reactiveOnly) {
      lines.push('Proactive threshold: skipped (auto window — compacts on overflow only)')
    } else {
      lines.push(
        `Trigger: ${formatTokens(budgets.threshold)}`
        + `${budgets.clampedByEngine ? ` (clamped below stock engine threshold ${formatTokens(budgets.stockThreshold)}; desired ${formatTokens(budgets.claudeThreshold)})` : ''}`
        + ` | Warn: ${formatTokens(budgets.warnThreshold)} | Block: ${formatTokens(budgets.blockThreshold)}`,
      )
    }
    if (guard.paused !== null) {
      lines.push(`Guard: paused (${guard.paused}) — run /compact or switch models to resume`)
    } else if (guard.failures > 0 || guard.rapidRefills > 0) {
      lines.push(`Guard: ${guard.failures}/3 failures, ${guard.rapidRefills}/3 rapid refills`)
    }
  } else {
    lines.push('Model: not resolved yet (send a message first to see live thresholds)')
  }
  if (!engine.engineSupportsHandoff) {
    lines.push('Note: this engine runs stock compaction-basic alongside this plugin; higher thresholds and off/auto suppression take full effect after an engine handoff hook lands.')
  }
  return lines.join('\n')
}

export function registerAutoCompactCommand(ctx: Context, engine: SmartCompactionEngine): () => void {
  return ctx.commands.register({
    name: 'autocompact',
    description: 'Inspect or configure automatic conversation compaction',
    input: { hint: 'status | on | off | auto | <window> | <pct>% | mode reactive|full | reset' },
    async handler({ agent, rawInput }): Promise<CommandResult> {
      const arg = rawInput.trim()
      if (arg === '' || arg.toLowerCase() === 'status') {
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      const lower = arg.toLowerCase()
      if (lower === 'on') {
        await engine.settings.update({ autoCompactEnabled: true })
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      if (lower === 'off') {
        await engine.settings.update({ autoCompactEnabled: false })
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      if (lower === 'reset') {
        await engine.settings.reset()
        return { kind: 'success', text: `Reset compaction settings.\n${await formatStatus(ctx, engine, agent)}` }
      }
      if (lower === 'mode reactive' || lower === 'mode full') {
        const mode = lower === 'mode reactive' ? 'reactive' : 'full'
        await engine.settings.update({ mode })
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      if (arg.endsWith('%')) {
        const pct = parsePctArg(arg)
        if (pct === undefined) return { kind: 'error', text: 'Percentage must be between 10% and 99%.' }
        await engine.settings.update({ autoCompactPct: pct })
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      const windowVal = parseWindowArg(arg)
      if (windowVal !== undefined) {
        await engine.settings.update({ autoCompactWindow: windowVal })
        return { kind: 'success', text: await formatStatus(ctx, engine, agent) }
      }
      return { kind: 'error', text: AUTOCOMPACT_USAGE }
    },
  })
}
