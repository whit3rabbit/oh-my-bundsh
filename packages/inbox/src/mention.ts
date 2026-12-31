/** Which events belong in the inbox. Everything here reads text of strangers, so each step goes through it once. */
import type { ForgeEvent } from './engine.ts'
import type { Item } from './shared.ts'

const MAX_TEXT = 400

/** Removes CommonMark inline code spans (matching exact backtick run length) in linear time. */
function stripInlineCode(line: string): string {
  const runs: { start: number; end: number; len: number }[] = []
  const byLen = new Map<number, number[]>()
  for (let i = 0; i < line.length;) {
    if (line.charCodeAt(i) !== 96) { i++; continue }
    let end = i + 1
    while (end < line.length && line.charCodeAt(end) === 96) end++
    const len = end - i
    const list = byLen.get(len)
    if (list) list.push(runs.length)
    else byLen.set(len, [runs.length])
    runs.push({ start: i, end, len })
    i = end
  }
  if (runs.length < 2) return line
  const cursor = new Map<number, number>()
  let out = ''
  let pos = 0
  for (let i = 0; i < runs.length; i++) {
    const open = runs[i]!
    const bucket = byLen.get(open.len)!
    let at = cursor.get(open.len) ?? 0
    while (at < bucket.length && bucket[at]! <= i) at++
    cursor.set(open.len, at)
    if (at >= bucket.length) continue
    const closeIdx = bucket[at]!
    const close = runs[closeIdx]!
    out += `${line.slice(pos, open.start)} `
    pos = close.end
    i = closeIdx
    cursor.set(open.len, at + 1)
  }
  return pos === 0 ? line : out + line.slice(pos)
}

/** The text that a reader sees as the author's own words: without quotes, code and hidden comments. */
export function ownWords(body: string): string {
  const lines: string[] = []
  let fence = ''
  let inComment = false
  for (const line of body.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1]
    if (fence !== '') {
      if (mark !== undefined && mark[0] === fence[0] && mark.length >= fence.length && /^ {0,3}[`~]+[ \t]*\r?$/u.test(line)) {
        fence = ''
      }
      continue
    }
    if (!inComment && mark !== undefined) {
      fence = mark
      continue
    }
    if (!inComment && /^ {0,3}>/u.test(line)) continue
    let visible = ''
    let at = 0
    while (at < line.length) {
      if (inComment) {
        const end = line.indexOf('-->', at)
        if (end === -1) { at = line.length; break }
        inComment = false
        at = end + 3
      } else {
        const start = line.indexOf('<!--', at)
        if (start === -1) { visible += line.slice(at); break }
        visible += line.slice(at, start)
        inComment = true
        at = start + 4
      }
    }
    if (visible !== '') lines.push(stripInlineCode(visible))
  }
  return lines.join('\n')
}

/** Whether `body` calls `account` by `@name`. A longer name, a team, a path and an email address do not count. */
export function mentions(body: string, account: string): boolean {
  const name = account.replaceAll(/[.*+?^${}()|[\]\\]/gu, String.raw`\$&`)
  return new RegExp(String.raw`(?<![\w@/.-])@${name}(?!\.?[\w-]|/)`, 'iu').test(ownWords(body))
}

const same = (a: string | undefined, b: string): boolean => a?.toLowerCase() === b.toLowerCase()

/** @param since - a description that is older does not count as news, even if somebody answered it today. */
export function itemOf(event: ForgeEvent, account: string, since: number, done: ReadonlySet<string>, card: number | null = null): Item | undefined {
  const assigned = event.kind === 'subject' && event.open && event.assignees.some(login => same(login, account))
  const mentioned = !same(event.author?.login, account) && Date.parse(event.at) >= since && mentions(event.body, account)
  if (!assigned && !mentioned) return undefined
  const { id, number, request, title, open, url, author, body, at, edited } = event
  const text = body.trim()
  return {
    id, reason: mentioned ? 'mention' : 'assigned', number, request, title, open, url, author: author && { login: author.login, bot: author.bot },
    text: text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT).replace(/[\uD800-\uDBFF]$/u, '')}…` : text, at, edited, done: done.has(id), card,
  }
}
