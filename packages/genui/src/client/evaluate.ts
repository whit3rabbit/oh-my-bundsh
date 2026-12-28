/** Turns the source of a card into what to draw. Runs in the worker, and in the tests without one. */
import { isComponent, type Genui, type Json, type Library } from '../vendor/index.ts'
import spec from '../vendor/library.json'

export type State = Record<string, Json>

/** Complete in itself: the worker keeps nothing between two requests, so it can be stopped at any time. */
export interface Request {
  source: string
  /** The reply has ended, so an unfinished line is a mistake. */
  final: boolean
  /** What the user changed. */
  state: State
  /** A click on the action at `pointer` in the last tree. A button without an action sends its label. */
  click?: { pointer: string | null; label: string }
}

export interface Reply {
  /** Nothing to draw: null. */
  root: Json
  state: State
  /** The message that asks a model to repair the card, if there is something to repair. */
  repair?: string
  /** What the click wants to say to the assistant, or to open. */
  says?: string[]
  opens?: string[]
}

export const MAX_SOURCE = 32 * 1024
const MAX_NODES = 600
const MAX_DEPTH = 24
const MAX_RESULT = 400_000

/** genui limits the work of a program, but a result within its limits can still be too much for a page. */
function fits(root: Json): boolean {
  if (JSON.stringify(root).length > MAX_RESULT) return false
  let nodes = 0
  const walk = (value: Json, depth: number): boolean => {
    if (value === null || typeof value !== 'object') return true
    if (isComponent(value) && (++nodes > MAX_NODES || depth > MAX_DEPTH)) return false
    return Object.values(value).every(item => walk(item as Json, isComponent(value) ? depth + 1 : depth))
  }
  return walk(root, 0)
}

/**
 * Models write `$total` for a value that they defined as `total`. To genui that is state without a value, not a mistake,
 * so the card would show nothing in its place and not say so.
 */
function mixedUp(source: string, orphans: readonly string[]): string | undefined {
  const read = new Set(source.match(/\$\w+/gu))
  const names = orphans.filter(name => read.has(`$${name}`)).slice(0, 20)
  if (names.length === 0) return undefined
  return `The card uses ${names.map(name => `$${name}`).join(', ')}, but defines ${names.join(', ')} without the $. Only state that an input or @Set changes has a $.`
}

export const openLibrary = (genui: Genui): Library => genui.library(JSON.stringify(spec))

export function evaluate(library: Library, { source, final, state, click }: Request): Reply {
  const nothing: Reply = { root: null, state: {} }
  if (source.length > MAX_SOURCE) return nothing
  const stream = library.stream()
  try {
    stream.push(source)
    for (const [name, value] of Object.entries(state)) stream.setState(name, value)
    let result = final ? stream.finish() : stream.render()
    const says: string[] = []
    const opens: string[] = []
    if (final && click !== undefined) {
      // Queries and mutations would come back as `calls`. We have no tools for them, so they are ignored.
      for (const { type, params, humanFriendlyMessage } of stream.dispatch(click.pointer, { label: click.label }).events) {
        // `params.context` is for the assistant only, so the user would not see it. Leave it out.
        if (type === 'continue_conversation') says.push(humanFriendlyMessage)
        if (type === 'open_url' && typeof params.url === 'string') opens.push(params.url)
      }
      result = stream.finish()
    }
    if (!fits(result.root)) return nothing
    const broken = final && (result.root === null || result.incomplete || result.unresolved.length > 0
      || result.errors.some(error => error.severity !== 'warning') || result.diagnostics.some(({ severity }) => severity === 'error'))
    // genui ends by asking for only the lines that change, but the chat can only draw a whole card.
    const found = broken ? library.repairPrompt(source) : null
    const problem = found === null ? final ? mixedUp(source, result.orphans) : undefined : found.slice(0, found.lastIndexOf('\n\n'))
    return {
      root: result.root, state: result.state,
      ...(problem === undefined ? {} : { repair: `${problem}\n\nWrite the whole card again in one \`\`\`ui block.` }),
      ...(says.length > 0 ? { says } : {}), ...(opens.length > 0 ? { opens } : {}),
    }
  } finally {
    stream.free()
  }
}
