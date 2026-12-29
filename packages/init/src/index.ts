/** /init: the agent reads the project and writes or improves its AGENTS.md. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-commands'
import { createUserMessage } from '@deepseek-ai/dsh-llm'
import { prompt } from './prompt.ts'

export const name = 'bundsh-init'

export const inject = ['commands']

export function apply(ctx: Context): void {
  ctx.commands.register({
    name: 'init',
    description: 'Have the agent read the project and write its AGENTS.md, or improve the one it has',
    input: { hint: 'Leave empty, or say what matters in this project' },
    handler({ agent, rawInput }) {
      agent.followup(createUserMessage({
        content: [{ type: 'text', text: prompt(rawInput.trim()) }],
        // The user asked for this. Smart routes and auto mode look for the user's message, and would not count another kind.
        source: { kind: 'user' },
      }))
      return { kind: 'success' }
    },
  })
}
