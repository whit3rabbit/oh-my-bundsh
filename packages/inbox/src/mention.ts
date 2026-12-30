/** Which events belong in the inbox. Everything here reads text of strangers, so each step goes through it once. */
import type { ForgeEvent } from './engine.ts'
import type { Item } from './shared.ts'

const MAX_TEXT = 400

/** The text that a reader sees as the author's own words: without quotes, code and hidden comments. */
export function ownWords(body: string): string {
  let shown = ''
  for (let at = 0; ;) {
    const start = body.indexOf('<!--', at)
    shown += body.slice(at, start === -1 ? undefined : start)
    const end = start === -1 ? -1 : body.indexOf('-->', start + 4)
    if (end === -1) break
    at = end + 3
  }
  const lines: string[] = []
  let fence = ''
  for (const line of shown.split('\n')) {
    const mark = /^ {0,3}(`{3,}|~{3,})/u.exec(line)?.[1]
    if (fence !== '') {
      if (mark !== undefined && mark.startsWith(fence)) fence = ''
    } else if (mark !== undefined) fence = mark
    else if (!/^ {0,3}>/u.test(line)) lines.push(line.replaceAll(/`[^`]*`/gu, ' '))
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
