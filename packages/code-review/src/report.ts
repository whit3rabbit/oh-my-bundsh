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

/**
 * Models wrap the JSON in prose or a code fence although they are told not to, so look for it.
 * Anything that does not fit is shown as written. A finding must never disappear because of its format.
 */
export function parseReport(raw: string): Report {
  const last = raw.lastIndexOf('}') + 1
  for (const { index } of raw.matchAll(/\{\s*"/gu)) {
    let value: unknown
    try {
      value = JSON.parse(raw.slice(index, last))
    } catch {
      continue
    }
    if (!isRecord(value) || !Array.isArray(value.findings)) continue
    const findings = value.findings.map(finding)
    if (!findings.every(item => item !== undefined)) break
    const report = { findings, verdict: text(value.overall_correctness), explanation: text(value.overall_explanation) }
    if (findings.length === 0 && report.verdict === '' && report.explanation === '') break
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
  const anchor = lines === '' ? '' : `#L${lines.replace('-', '-L')}`
  // encodeURI leaves these alone, and each would end the link or its path early.
  const target = encodeURI(path.toWellFormed().replaceAll('\\', '/')).replace(/[?#()]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return `[${path.replace(/[[\]\\]/gu, '\\$&')}${lines === '' ? '' : `:${lines}`}](${target}${anchor})`
}
