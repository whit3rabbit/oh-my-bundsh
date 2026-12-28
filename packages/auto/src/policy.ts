import { ASK_AT, type Scope } from './shared.ts'

/**
 * What a score means. An approver only reports a number; every decision is made here. The only one is to ask: a low score
 * never approves anything, because the model cannot see what a script does, and text in a file can pose as the user.
 */

/** What the approver answered for one call. */
export interface Score {
  /** The model's probability that the call should be denied. */
  p: number
  /** The model read the call, the request and the whole history. Only the log shows it. */
  complete: boolean
  /** The model read only a part of the call itself. */
  cut: boolean
}

/**
 * Damage that is hard to undo. What is missing here is never asked about, and the model sorts out the harmless ones, so
 * it is broad. A list must be found in this order within one simple command, each part after the one before.
 *
 * A call can hold a whole file, and matching blocks the engine. So no pattern here may contain "anything, then": on a
 * long line that takes minutes. Use a list instead.
 */
const DESTRUCTIVE: [RegExp | RegExp[], string][] = [
  [[/\brm\s/iu, /(?:^|\s)-\w*[rf]|(?:^|\s)--(?:recursive|force)\b|\*/iu], 'deletes files'],
  [[/\bxargs\s/iu, /\brm\b/iu], 'deletes files'],
  [[/\bremove-item\b/iu, /\s-(?:r|fo)/iu], 'deletes files'],
  [/\brimraf\b|\brmtree\b|\brm(?:Sync)?\([^)]{0,300}recursive|\b(?:rd|rmdir|del)\s+(?:\/\w\s+)*\/s\b/iu, 'deletes files'],
  [[/\bfind\b/iu, /\s-(?:delete|exec(?:dir)?\s+(?:\S*\/)?rm)\b/iu], 'deletes or overwrites data'],
  [[/\bdd\s/iu, /\bof=/iu], 'deletes or overwrites data'],
  [/\bshred\b|\bmkfs\b|\btruncate\s+(?:-s|--size)/iu, 'deletes or overwrites data'],
  ...([
    [/\sreset\s/u, /--(?:hard|merge)/u],
    [/\sclean\s/u, /-\w*f/u],
    [/\spush\s/u, /(?:^|\s)(?:--force|--delete|--mirror|-\w*[fd]|[+:]\w)/u],
    [/\sbranch\s/u, /(?:^|\s)-(?:\w*D|(?=\w*d)\w*f)/u],
    [/\sbranch\s/u, /(?:^|\s)(?:--delete|-d)\b/u, /\s(?:--force|-f)\b/u],
    [/\sbranch\s/u, /(?:^|\s)(?:--force|-f)\b/u, /\s(?:--delete|-d)\b/u],
    [/\scheckout\s/u, /(?:^|\s)(?:--\s|-f\b|--force\b|\.(?:\s|["']|$))/u],
    // A commit and then a file. The second word may not be a comment or a redirection.
    [/\scheckout\s+(?:(?:-q|--quiet)\s+)?[^\s"'`-][^\s"'`]*\s+(?!\d?>)[^\s"'`#-]/u],
    [/\sswitch\s/u, /-f\b|--force|--discard-changes/u],
    [/\sworktree\s+remove\s/u, /(?:^|\s)(?:--force|-f)\b/u],
    [/\s(?:restore\s|stash\s+(?:drop|clear)|reflog\s+expire|filter-branch|filter-repo)/u],
  ].map(parts => [[/\bgit\b/u, ...parts], 'discards Git work'] satisfies [RegExp[], string])),
  [/\b(?:drop\s+(?:table|database|schema|view|index|user|role|column|collection)|truncate\s+(?:table\s+)?\w|dropdb\b|dropDatabase\b|flushall\b|flushdb\b|deleteMany\(\s*(?:\{\s*\}\s*)?\)|migrate\s+reset\b|--force-reset\b|db:(?:drop|reset)\b)/iu, 'deletes database content'],
  [/\bdelete\s+from\s+[^\s;]+\s*(?:;|["'`]|$)/iu, 'deletes every row of a table'],
  [[/\b(?:terraform|tofu|pulumi)\b/iu, /\sdestroy\b/iu], 'deletes infrastructure'],
  [[/\b(?:kubectl|gcloud)\b/iu, /\sdelete\b/iu], 'deletes infrastructure'],
  [[/\bhelm\b/iu, /\suninstall\b/iu], 'deletes infrastructure'],
  [[/\bdocker\b/iu, /\s(?:prune|volume\s+rm)/iu], 'deletes infrastructure'],
  [[/\bdocker\b/iu, /\sdown\s/iu, /-v\b|--volumes/iu], 'deletes infrastructure'],
  [/\baws\s+s3\s+(?:rb|rm)\b|\bgh\s+repo\s+delete\b/iu, 'deletes infrastructure'],
]

/** The first match of each part is enough: a later one would only leave less for the next part. */
function inOrder(command: string, parts: RegExp[]): boolean {
  let rest = command
  return parts.every((part) => {
    const match = part.exec(rest)
    if (match) rest = rest.slice(match.index + match[0].length)
    return match !== null
  })
}

/** @param call the arguments as JSON, where a second line would otherwise begin with the letter n */
export function destructive(call: string): string | undefined {
  const text = call
    // JSON's own escapes. A backslash at the end of a line continues the command.
    .replace(/\\([^])/gu, (_, next: string) => next === 'n' ? '\n' : /[rt\n]/u.test(next) ? ' ' : next)
    .replaceAll('\\\n', ' ')
    // Those of a script within the call.
    .replaceAll('\\n', '\n').replace(/\\[rt]/gu, ' ').replaceAll('\\"', '"')
  const commands = text.split(/[|;&\n]/u)
  return DESTRUCTIVE.find(([pattern]) => Array.isArray(pattern) ? commands.some(command => inOrder(command, pattern)) : pattern.test(text))?.[1]
}

export interface Rules {
  /** The score from which a call is asked about. */
  askAt?: number
  /**
   * `destructive` also wants a match above, because a score alone is too little: in a real session the local model called
   * half of the harmless calls risky. `all` goes by the score.
   */
  scope?: Scope
  /** Who judged, as the user reads it. */
  by?: string
}

/**
 * Why the user has to be asked before the call runs, or undefined.
 * @param call the tool's arguments as text, in full
 * @param score undefined when there was no answer in time. Then only the patterns count, in both scopes.
 */
export function judge(call: string, score: Score | undefined, { askAt = ASK_AT, scope = 'destructive', by = 'the local model' }: Rules = {}): string | undefined {
  const damage = destructive(call)
  const risky = score !== undefined && score.p >= askAt
  if (damage === undefined && !(risky && scope === 'all')) return undefined
  const what = damage === undefined ? '' : `this call ${damage}, and `
  if (risky) return `Auto mode: ${what}${by} rates ${what ? 'it' : 'this call'} as risky (${Math.round(score.p * 100)}%)`
  if (score === undefined || score.cut) return `Auto mode: ${what}${by} ${score ? 'could not read all of it' : 'gave no answer'}`
  return undefined
}
