/**
 * How demanding a message is, from its text alone. No model is asked and nothing leaves the machine.
 *
 * OmniRoute scores the whole conversation and the number of tools. In a coding agent both only grow, so soon every
 * request would count as hard. That is why this reads only what the user wrote last.
 */
import type { Level } from './shared.ts'

/** A pasted log can hold megabytes, and its start says enough. */
const READ = 20_000

// Each pattern starts at a word or line boundary and has no second open part, so it takes linear time.
const STRONG = /\b(?:refactor\w*|redesign\w*|architect\w*|migrat(?:e|es|ing|ion)|race conditions?|deadlocks?|root cause|vulnerabilit(?:y|ies)|rewrite)\b/giu
const MEDIUM = /\b(?:debug\w*|investigat\w*|optimi[sz]\w*|performance|concurren\w*|security|design|implement\w*|plan|analy[sz]e|why (?:does|do|did|is|are|was))\b/giu
const EASY = /\b(?:typo|rename|what is|what's|where is|which file|list|show|print|format|commit|bump|spelling|translate|explain)\b/iu
const TRACE = /^[ \t]*(?:at \S|File "|Traceback|panic:|Caused by:|error\[|npm ERR!)/mu
const FILES = /\.(?:tsx?|jsx?|mjs|cjs|py|rs|go|java|kt|swift|rb|php|c|cc|cpp|h|hpp|cs|vue|svelte|css|html|sql|sh|ya?ml|toml|json|md)\b/gu
const ITEMS = /^[ \t]*(?:[-*]|\d{1,3}[.)])[ \t]/gmu

const distinct = (text: string, pattern: RegExp): string[] => [...new Set(Array.from(text.matchAll(pattern), match => match[0].toLowerCase()))]
const count = (text: string, pattern: RegExp): number => Array.from(text.matchAll(pattern)).length

export interface Verdict {
  /** Undefined when the message says nothing about it, such as "yes, go on". */
  readonly level: Level | undefined
  readonly reasons: readonly string[]
}

export function classify(message: string): Verdict {
  const text = message.slice(0, READ)
  const reasons: string[] = []
  let points = 0
  const add = (more: number, reason: string): void => { points += more; reasons.push(reason) }

  const strong = distinct(text, STRONG)
  if (strong.length > 0) add(3, strong.slice(0, 2).join(', '))
  const medium = distinct(text, MEDIUM)
  if (medium.length > 0) add(Math.min(3, medium.length), medium.slice(0, 2).join(', '))
  if (TRACE.test(text)) add(2, 'stack trace or error output')
  const files = count(text, FILES)
  if (files >= 2) add(files >= 4 ? 2 : 1, 'several files')
  const items = count(text, ITEMS)
  if (items >= 4) add(items >= 8 ? 2 : 1, 'many points')
  if (message.length > 1_500) add(message.length > 6_000 ? 2 : 1, 'long message')
  if (text.includes('```')) add(1, 'code')

  if (points >= 3) return { level: 'hard', reasons }
  if (points > 0) return { level: 'normal', reasons }
  if (text.length <= 240 && EASY.test(text)) return { level: 'simple', reasons: ['short, simple request'] }
  // "Yes, do that" continues the work before it, whatever that was.
  return text.trim().length <= 80 ? { level: undefined, reasons: [] } : { level: 'normal', reasons: [] }
}
