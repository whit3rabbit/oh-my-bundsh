/**
 * Turns the reviewer's JSON into Markdown.
 * Derived from https://github.com/MichengAI/dsh-code-review (Apache-2.0). Copyright 2026 MichengAI contributors.
 */

export interface Finding {
  title: string
  body: string
  priority?: number
  path?: string
  start?: number
  end?: number
}

export type Report = { findings: Finding[]; verdict: string; explanation: string } | { text: string }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string => typeof value === 'string' ? value.trim() : ''
const line = (value: unknown): number | undefined => Number.isInteger(value) && Number(value) > 0 ? Number(value) : undefined

/** Find the end index (exclusive) of the balanced JSON object starting at `start`, or -1. */
function balancedObjectEnd(input: string, start: number): number {
  let depth = 0
  let inString = false
  let escaped = false
  for (let i = start; i < input.length; i += 1) {
    const ch = input[i]
    if (inString) {
      if (escaped) escaped = false
      else if (ch === '\\') escaped = true
      else if (ch === '"') inString = false
      continue
    }
    if (ch === '"') inString = true
    else if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) return i + 1
    }
  }
  return -1
}

/**
 * Models wrap the JSON in prose or a code fence although they are told not to, so look for it.
 * Anything that does not fit is shown as written. A finding must never disappear because of its format.
 */
export function parseReport(raw: string): Report {
  for (const { index } of raw.matchAll(/\{\s*"/gu)) {
    const end = balancedObjectEnd(raw, index)
    if (end < 0) continue
    let value: unknown
    try {
      value = JSON.parse(raw.slice(index, end))
    } catch {
      continue
    }
    if (!isRecord(value) || !Array.isArray(value.findings)) continue
    const findings = value.findings.map(finding)
    if (!findings.every(item => item !== undefined)) continue
    const report = { findings, verdict: text(value.overall_correctness), explanation: text(value.overall_explanation) }
    if (findings.length === 0 && report.verdict === '' && report.explanation === '') continue
    return report
  }
  return { text: raw }
}

function finding(value: unknown): Finding | undefined {
  if (!isRecord(value)) return undefined
  const [title, body] = [text(value.title), text(value.body)]
  if (title === '' && body === '') return undefined
  const location = isRecord(value.code_location) ? value.code_location : {}
  const range = isRecord(location.line_range) ? location.line_range : {}
  const priority = value.priority
  const [path, start, end] = [text(location.absolute_file_path), line(range.start), line(range.end)]
  return {
    title, body,
    ...typeof priority === 'number' && [0, 1, 2, 3].includes(priority) ? { priority } : {},
    ...path === '' ? {} : { path },
    ...start === undefined ? {} : { start, end: Math.max(start, end ?? start) },
  }
}

export function renderReport(report: Report): string {
  if ('text' in report) return report.text
  const { findings, verdict, explanation } = report
  const count = findings.length === 0 ? 'No findings' : findings.length === 1 ? '1 finding' : `${findings.length} findings`
  return [
    `**${count}${verdict === '' ? '' : `, ${verdict}`}**`,
    explanation,
    ...findings.flatMap(({ title, body, priority, path, start, end }) => [
      `### ${priority === undefined || /^\[P\d\]/u.test(title) ? '' : `[P${priority}] `}${title || 'Untitled'}`,
      path === undefined ? '' : link(path, start, end),
      body,
    ]),
  ].filter(part => part !== '').join('\n\n')
}

function link(path: string, start?: number, end?: number): string {
  const lines = start === undefined ? '' : end === undefined || end === start ? `${start}` : `${start}-${end}`
  const isLocalPath = !/[\x00-\x1F\x7F]/u.test(path) && ((path.startsWith('/') && !path.startsWith('//')) || /^[A-Za-z]:[/\\]/u.test(path))
  if (!isLocalPath) {
    const safe = `${path}${lines === '' ? '' : `:${lines}`}`.replace(/[\r\n]+/gu, ' ')
    const longest = Math.max(0, ...[...safe.matchAll(/`+/gu)].map(match => match[0].length))
    const fence = '`'.repeat(longest + 1)
    const pad = safe.startsWith('`') || safe.endsWith('`') || (safe.length > 0 && safe.startsWith(' ') && safe.endsWith(' ')) ? ' ' : ''
    return `${fence}${pad}${safe}${pad}${fence}`
  }
  const anchor = lines === '' ? '' : `#L${lines.replace('-', '-L')}`
  // encodeURI leaves these alone, and each would end the link or its path early.
  const target = encodeURI(path.toWellFormed().replaceAll('\\', '/')).replace(/[?#()]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `[${path.replace(/[[\]\\]/gu, '\\$&')}${lines === '' ? '' : `:${lines}`}](${target}${anchor})`
}
