/** One note as a file: Claude Code's frontmatter, so that the files can be read and copied by hand, and then Markdown. */
import { createHash } from 'node:crypto'
import { AUTHORS, LIMITS, TYPES, type Author, type Note, type NoteType } from './shared.ts'

/** Also the name of the file. Windows opens a device instead of a file for the excluded ones. */
export const NAME = /^(?!(?:con|prn|aux|nul|com\d|lpt\d)$)[a-z\d][a-z\d_-]{0,63}$/u

export type Fields = Omit<Note, 'key' | 'name' | 'version'>

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value)
const oneOf = <T extends string>(values: readonly T[], value: unknown): T | undefined => values.find(candidate => candidate === value)

export const versionOf = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16)

export function write(name: string, { description, type, created, updated, by, session, turn, text }: Fields): string {
  // A JSON text is also one in YAML, whatever it holds.
  const quoted = (value: string): string => JSON.stringify(value)
  return [
    '---',
    `name: ${quoted(name)}`,
    `description: ${quoted(description)}`,
    `type: ${type}`,
    `created: ${quoted(created)}`,
    `updated: ${quoted(updated)}`,
    `by: ${by}`,
    ...session === undefined ? [] : [`session: ${quoted(session)}`],
    ...turn === undefined ? [] : [`turn: ${turn}`],
    '---',
    '',
    text,
    '',
  ].join('\n')
}

/** Fails for a file that is no note. One that was written by hand or by Claude Code needs only a description. `changed` stands in for dates it does not have. */
export function read(content: string, changed: Date): Fields {
  const match = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/u.exec(content)
  if (!match) throw new Error('It does not start with a --- block.')
  let data: unknown
  try { data = Bun.YAML.parse(match[1] as string) } catch { throw new Error('Its --- block is not valid YAML.') }
  if (!isRecord(data) || typeof data.description !== 'string' || !data.description.trim()) throw new Error('It has no description.')
  const text = content.slice(match[0].length).replace(/\r\n/gu, '\n').trim()
  const description = data.description.replace(/\s+/gu, ' ').trim()
  if (description.length > LIMITS.description) throw new Error(`Its description is longer than ${LIMITS.description} characters.`)
  if (text.length > LIMITS.text) throw new Error(`Its text is longer than ${LIMITS.text} characters.`)
  const type: NoteType = oneOf(TYPES, data.type) ?? oneOf(TYPES, isRecord(data.metadata) ? data.metadata.type : undefined) ?? 'project'
  const date = (value: unknown): string => {
    const at = value instanceof Date ? value : typeof value === 'string' ? new Date(value) : changed
    return (Number.isNaN(at.getTime()) ? changed : at).toISOString()
  }
  // Whoever wrote a file by hand is the user.
  const by: Author = oneOf(AUTHORS, data.by) ?? 'user'
  return {
    description, type, text, by, created: date(data.created), updated: date(data.updated),
    ...typeof data.session === 'string' && { session: data.session },
    ...Number.isSafeInteger(data.turn) && { turn: data.turn as number },
  }
}
