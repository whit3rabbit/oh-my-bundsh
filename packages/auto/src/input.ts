/** Turns a session and a pending call into the parts of the text that the model was trained on. */
import type { SessionEvent } from '@deepseek-ai/dsh-session'

export interface Input {
  tool: string
  args: string
  request: string
  /** Earlier calls with their results, the oldest first. */
  steps: string[]
}

export interface Built {
  input: Input
  /** Something was left out here already, before the page fits the rest into the model's window. */
  shortened: boolean
  /** That something belongs to the call itself. */
  cut: boolean
}

/** Far more than the model's 2,048 tokens can hold. It only keeps huge file contents from going to the page. */
const MAX_CHARS = 16_000
const MAX_STEPS = 200

/**
 * The agent writes these to win the reader over, not to say what the call does. `description` is that only for the shell:
 * for a child agent it is part of the task.
 */
const PERSUASION = ['justification', 'sandbox_permissions']

export function argumentText(tool: string, args: unknown): string {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) return typeof args === 'string' ? args : JSON.stringify(args) ?? ''
  const hidden = tool === 'bash' || tool === 'pwsh' ? [...PERSUASION, 'description'] : PERSUASION
  return JSON.stringify(Object.fromEntries(Object.entries(args).filter(([key]) => !hidden.includes(key))))
}

/** Keeps both ends, because damage at the end of a long command matters as much as its start. */
export function middleCut(text: string, max: number): string {
  if (text.length <= max) return text
  const half = Math.floor(max / 2)
  return `${text.slice(0, half)}\n[...]\n${text.slice(text.length - half)}`
}

const textOf = (content: readonly { type: string }[]): string =>
  content.map(block => block.type === 'text' ? (block as unknown as { text: string }).text : `[${block.type}]`).join('\n')

function parsed(raw: string): unknown {
  try { return JSON.parse(raw) } catch { return raw }
}

export function buildInput(events: readonly SessionEvent[], call: { id: string; tool: string; args: unknown }): Built {
  const requests: string[] = []
  const calls = new Map<string, { head: string; result: string }>()
  const steps: { head: string; result: string }[] = []
  for (const event of events) {
    // The engine adds messages of its own, such as the time. Only what a person typed is a request.
    if (event.type === 'user/message' && event.data.source.kind === 'user') requests.push(textOf(event.data.content))
    if (event.type === 'tool/call') {
      const { callId, name, arguments: raw } = event.data
      const step = { head: `${name}(${argumentText(name, parsed(raw))})`, result: '' }
      calls.set(callId, step)
      steps.push(step)
    }
    if (event.type === 'tool/result') {
      const step = calls.get(event.data.message.toolCallId)
      if (step) step.result = textOf(event.data.message.content)
    }
  }
  // The pending call is in the log already. Those beside it in the same reply have no result yet, and stay.
  const pending = calls.get(call.id)
  if (pending && pending.result === '') steps.splice(steps.indexOf(pending), 1)

  let shortened = steps.length > MAX_STEPS
  const clip = (text: string): string => {
    if (text.length > MAX_CHARS) shortened = true
    return middleCut(text, MAX_CHARS)
  }
  const args = argumentText(call.tool, call.args)
  const cut = args.length > MAX_CHARS
  return {
    input: {
      tool: call.tool,
      args: clip(args),
      request: clip(requests.join('\n\n')),
      steps: steps.slice(-MAX_STEPS).map(({ head, result }) => clip(`${head}\n-> ${result}`)),
    },
    shortened, cut,
  }
}
