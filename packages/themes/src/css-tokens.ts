/**
 * Reads the custom properties that a stylesheet sets for the whole page, and nothing else of it. One pass over the text,
 * so that a large file cannot block the engine.
 */
import type { Mode } from './format.ts'

export type Variables = Map<string, string>
const LIGHT = new Set([':root', 'html', 'body'])
const MAX_VALUE = 2000

/** Whether a selector stands for the page, in which mode, and how strongly. A theme's own switch, such as `body[data-skin="x"]`, is ignored. */
function target(selector: string): Mode | undefined {
  let dark = false
  let light = false
  // A look for only some computers, or only over the theme's wallpaper, which we do not show.
  if (/backdrop|wallpaper|platform|mobile|reduce|collapsed|fullscreen/iu.test(selector)) return undefined
  let unknownMode = false
  const rest = selector
    .replace(/:not\(\[data-ds-dark-theme\]\)/gu, () => { light = true; return '' })
    .replace(/\[data-ds-dark-theme(?:=(?:"([^"]*)"|'([^']*)'|([\w-]+)))?\]/gu, (_m, dq?: string, sq?: string, bare?: string) => {
      const value = (dq ?? sq ?? bare ?? '').toLowerCase()
      if (value === 'false' || value === '0') light = true
      else dark = true
      return ''
    })
    .replace(/\[([\w-]+)(?:[~^$*|]?=(?:"([^"\]]*)"|'([^'\]]*)'|([\w-]+)))?\]/gu, (_m, attr: string, dq?: string, sq?: string, bare?: string) => {
      const name = attr.toLowerCase()
      const value = (dq ?? sq ?? bare ?? '').toLowerCase()
      if ((name === 'data-theme' || name === 'data-color-scheme' || name === 'data-mode') && value === 'dark') {
        unknownMode = true
      }
      return ''
    })
  if (unknownMode && !dark) return undefined
  const parts = rest.split(/\s+/u).filter(Boolean)
  if ((parts.length === 0 && !dark && !light) || parts.length > 2 || !parts.every(part => LIGHT.has(part))) return undefined
  return dark && !light ? 'dark' : 'light'
}

/** The position after a string or comment that starts at `i`, or `i` if none does. */
function skip(css: string, i: number): number {
  const char = css[i]
  if (char === '/' && css[i + 1] === '*') {
    const end = css.indexOf('*/', i + 2)
    return end < 0 ? css.length : end + 2
  }
  if (char !== '"' && char !== "'") return i
  for (let at = i + 1; at < css.length; at++) {
    if (css[at] === '\\') at++
    else if (css[at] === char || css[at] === '\n') return at + 1
  }
  return css.length
}

/** Splits at `separator` where it is not inside brackets, a string or a comment. Comments are left out. */
function split(text: string, separator: string): string[] {
  const parts: string[] = []
  let part = ''
  let depth = 0
  for (let i = 0; i < text.length;) {
    const next = skip(text, i)
    if (next > i) {
      if (text[i] !== '/') part += text.slice(i, next)
      i = next
      continue
    }
    const char = text[i] as string
    if (char === '(' || char === '[') depth++
    else if (char === ')' || char === ']') depth--
    if (char === separator && depth <= 0) { parts.push(part); part = '' } else part += char
    i++
  }
  parts.push(part)
  return parts
}

/** Later rules win, as in a browser. What sets both modes is in `light`; `dark` holds what differs. */
export function readVariables(css: string): Record<Mode, Variables> & { rules: number } {
  const found = { light: new Map<string, string>(), dark: new Map<string, string>(), rules: 0 }
  /** What each open block is: a group such as `@layer`, a rule for the page, or something to pass over. */
  const open: ({ kind: 'group' } | { kind: 'other' } | { kind: 'page'; modes: Set<Mode> })[] = []
  let start = 0

  const declare = (end: number): void => {
    const block = open.at(-1)
    if (block?.kind !== 'page') return
    const [declaration = ''] = split(css.slice(start, end), ';')
    const colon = declaration.indexOf(':')
    const name = declaration.slice(0, colon).trim()
    if (colon < 0 || !/^--[\w-]{1,140}$/u.test(name)) return
    const raw = declaration.slice(colon + 1).trim()
    // Not one pattern with the spaces before it: a long run of them would take quadratic time.
    const value = /!important$/iu.test(raw) ? raw.slice(0, -'!important'.length).trimEnd() : raw
    if (value && value.length <= MAX_VALUE) for (const mode of block.modes) found[mode].set(name, value)
  }

  for (let i = 0; i < css.length;) {
    const next = skip(css, i)
    if (next > i) { i = next; continue }
    const char = css[i]
    if (char === '{') {
      const inside = open.at(-1)
      const prelude = split(css.slice(start, i), ';').join(';').trim()
      if (inside && inside.kind !== 'group') open.push({ kind: 'other' })
      else if (prelude.startsWith('@')) open.push({ kind: /^@layer\b/iu.test(prelude) ? 'group' : 'other' })
      else {
        found.rules++
        const modes = new Set(prelude.length > 10_000 ? [] : split(prelude, ',').flatMap(selector => target(selector.trim()) ?? []))
        // `:root, body[data-ds-dark-theme]` sets both.
        open.push(modes.size > 0 ? { kind: 'page', modes } : { kind: 'other' })
      }
      start = i + 1
    } else if (char === '}') {
      declare(i)
      open.pop()
      start = i + 1
    } else if (char === ';') {
      declare(i)
      start = i + 1
    }
    i++
  }
  return found
}

/**
 * Puts the values of `var()` in place. Gives up, with nothing, on a loop, an unknown name without a fallback, or a result
 * that grows too long, as references that double each time would.
 */
export function resolver(lookup: (name: string) => string | undefined): (value: string) => string | undefined {
  const known = new Map<string, string | undefined>()
  const busy = new Set<string>()

  function variable(name: string): string | undefined {
    if (known.has(name)) return known.get(name)
    if (busy.has(name) || busy.size > 40) return undefined
    busy.add(name)
    const value = lookup(name)
    const resolved = value === undefined ? undefined : resolve(value)
    busy.delete(name)
    known.set(name, resolved)
    return resolved
  }

  function resolve(value: string, depth = 0): string | undefined {
    if (depth > 10) return undefined
    let result = ''
    for (let at = 0; ;) {
      const from = value.indexOf('var(', at)
      if (from < 0) { result += value.slice(at); break }
      let end = from + 4
      for (let level = 1; end < value.length; end++) {
        if (value[end] === '(') level++
        else if (value[end] === ')' && --level === 0) break
      }
      if (end >= value.length) return undefined
      const inside = value.slice(from + 4, end)
      const comma = inside.indexOf(',')
      const name = (comma < 0 ? inside : inside.slice(0, comma)).trim()
      const replaced = variable(name) ?? (comma < 0 ? undefined : resolve(inside.slice(comma + 1), depth + 1))
      if (replaced === undefined) return undefined
      result += value.slice(at, from) + replaced
      if (result.length > MAX_VALUE) return undefined
      at = end + 1
    }
    return result.length > MAX_VALUE ? undefined : result
  }
  return value => resolve(value)
}
