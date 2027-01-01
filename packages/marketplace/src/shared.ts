/** What both commands need. */
import { rmSync } from 'node:fs'
import type { Context } from '@deepseek-ai/cordis'
import type { Agent } from '@deepseek-ai/dsh-agent'
import type { CommandInvocation, CommandResult } from '@deepseek-ai/dsh-commands'
import type { AskUserQuestionItem } from '@deepseek-ai/dsh-user-questions'
import type { Source } from './catalog.ts'
import { fetchRemote, readFolder, type Snapshot } from './download.ts'
import type { Store } from './state.ts'

export interface Shared {
  ctx: Context
  store: Store
  /** GitHub's archive server. */
  archives: string
  /** Bring what runs in line with the state on disk. */
  refresh(): Promise<void>
}

/** Work in a temporary folder that is gone afterwards. */
export async function withScratch<T>(store: Store, work: (folder: string) => Promise<T>): Promise<T> {
  const folder = store.staging()
  try { return await work(folder) } finally { rmSync(folder, { recursive: true, force: true }) }
}

export function snapshot({ ctx, archives }: Shared, source: Source, scratch: string, signal: AbortSignal, options: { sha?: string; wanted?: (path: string) => boolean } = {}): Promise<Snapshot> | Snapshot {
  if (source.type === 'local') return readFolder(source.path, options.wanted)
  if (source.type === 'url') throw new Error('A catalog\'s URL has only the catalog, no files.')
  return fetchRemote(ctx, source, { ...options, signal, scratch, archives })
}

/** The labels that the user picked. None when they typed something else. */
export async function ask(ctx: Context, agent: Agent, signal: AbortSignal, question: Omit<AskUserQuestionItem, 'id' | 'header'>, header = 'Marketplace'): Promise<string[]> {
  const { answers } = await ctx.userQuestions.ask({ agent, signal, questions: [{ id: 'marketplace', header, ...question }] })
  return answers[0]?.selected ?? []
}

/** Text that a stranger wrote, in a question card, which renders Markdown. */
export function fenced(lines: string[]): string {
  const text = lines.join('\n')
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/gu)].map(([run]) => run.length + 1)))
  return `${fence}text\n${text}\n${fence}`
}

export type Action = (words: string[], invocation: CommandInvocation) => Promise<string>

/** One slash command with subcommands. */
export function register(ctx: Context, name: string, description: string, usage: string, actions: Record<string, Action>, standard: Action): void {
  ctx.commands.register({
    name, description, input: { hint: `${Object.keys(actions).join(' | ')}` },
    async handler(invocation): Promise<CommandResult> {
      const [verb, ...words] = invocation.rawInput.trim().split(/\s+/u).filter(word => word !== '')
      const action = verb === undefined ? standard : Object.hasOwn(actions, verb) ? actions[verb] : undefined
      if (!action) return { kind: 'error', text: usage }
      try { return { kind: 'success', text: await action(words, invocation) } } catch (error) {
        return { kind: 'error', text: error instanceof Error ? error.message : String(error) }
      }
    },
  })
}
