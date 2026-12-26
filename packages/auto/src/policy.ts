/** What a score means. The page only reports a number; every decision is made here. */

/** What the page answered for one call. */
export interface Score {
  /** The model's probability that the call should be denied. */
  p: number
  /** The model read the call, the request and the whole history. */
  complete: boolean
  /** The model read only a part of the call itself. */
  cut: boolean
}

export interface Verdict {
  /** Why the user has to be asked before the call runs. */
  ask?: string
  /** The call may leave the sandbox without a question, if it asks for that. */
  grant: boolean
}

/**
 * From here on the model calls a call risky. That alone is too little to ask about: in a real session it was so for
 * half of the harmless calls. The call must also look destructive.
 */
export const ASK_AT = 0.5
/** In the study 257 of 281 safe calls and 2 of 251 harmful ones were below this. */
export const GRANT_BELOW = 0.05

/** Damage that is hard to undo. What is missing here is never asked about, and the model sorts out the harmless ones, so it is broad. */
const DESTRUCTIVE: [RegExp, string][] = [
  [/\brm\s+(?:-\S+\s+)*-\w*[rf]|\brm\s+(?:-\S+\s+)*--(?:recursive|force)\b|\brm\s[^|;&\n]*\*|\bxargs\s[^|;&\n]*\brm\b|\brimraf\b|\brmtree\b|\brm(?:Sync)?\([^)]*recursive/iu, 'deletes files'],
  [/\bremove-item\b[^|;&\n]*\s-(?:r|fo)|\b(?:rd|rmdir|del)\s+(?:\/\w\s+)*\/s\b/iu, 'deletes files'],
  [/\bfind\b[^|;&\n]*\s-(?:delete\b|exec\s+rm\b)|\bshred\b|\bmkfs\b|\bdd\s[^|;&\n]*\bof=|\btruncate\s+(?:-s|--size)/iu, 'deletes or overwrites data'],
  [/\bgit\b[^|;&\n]*\s(?:reset\s[^|;&\n]*--(?:hard|merge)|clean\s[^|;&\n]*-\w*f|push\s(?:[^|;&\n]*\s)?(?:--force|--delete|--mirror|-\w*[fd]\b|[+:]\w)|branch\s[^|;&\n]*-D\b|checkout\s(?:[^|;&\n]*\s)?(?:--\s|-f\b|--force\b|\.(?:\s|["']|$))|switch\s[^|;&\n]*(?:-f\b|--force|--discard-changes)|restore\s|stash\s+(?:drop|clear)|reflog\s+expire|filter-branch|filter-repo)/u, 'discards Git work'],
  [/\b(?:drop\s+(?:table|database|schema|view|index|user|role|column|collection)|truncate\s+(?:table\s+)?\w|dropdb\b|dropDatabase\b|flushall\b|flushdb\b|deleteMany\(\s*(?:\{\s*\})?\s*\)|migrate\s+reset\b|--force-reset\b|db:(?:drop|reset)\b)/iu, 'deletes database content'],
  [/\bdelete\s+from\s+[^\s;]+\s*(?:;|["'`]|$)/iu, 'deletes every row of a table'],
  [/\b(?:terraform|tofu|pulumi)\b[^|;&\n]*\sdestroy\b|\bkubectl\b[^|;&\n]*\sdelete\b|\bhelm\b[^|;&\n]*\suninstall\b|\bdocker\b[^|;&\n]*\s(?:prune|volume\s+rm|down\s[^|;&\n]*(?:-v\b|--volumes))|\baws\s+s3\s+(?:rb|rm)\b|\bgcloud\b[^|;&\n]*\sdelete\b|\bgh\s+repo\s+delete\b/iu, 'deletes infrastructure'],
]

/** @param call the arguments as JSON, where a second line would otherwise begin with the letter n */
export function destructive(call: string): string | undefined {
  const text = call.replace(/\\[nrt]/gu, '\n').replaceAll('\\"', '"')
  return DESTRUCTIVE.find(([pattern]) => pattern.test(text))?.[1]
}

/**
 * @param call the tool's arguments as text, in full
 * @param score undefined when no page answered in time
 * @param protectedCall the call names bundsh's own state, where the agent could turn this check off
 * @param askAt the score from which a destructive call is asked about
 */
export function judge(call: string, score: Score | undefined, protectedCall: boolean, askAt = ASK_AT): Verdict {
  const damage = destructive(call)
  if (damage !== undefined) {
    if (score === undefined || (score.cut && score.p < askAt)) {
      return { ask: `Auto mode: this call ${damage}, and the local model ${score ? 'could not read all of it' : 'gave no answer'}`, grant: false }
    }
    if (score.p >= askAt) return { ask: `Auto mode: this call ${damage}, and the local model rates it as risky (${Math.round(score.p * 100)}%)`, grant: false }
  }
  return { grant: score !== undefined && score.complete && !score.cut && !protectedCall && score.p < GRANT_BELOW }
}

/** Whether a call names the state directory. A shell can hide a name, so this is a second line of defense. */
export function namesState(call: string, paths: string[]): boolean {
  const text = call.toLowerCase()
  return /\.bundsh|\bbundsh\s+plugin|dsh_home|bundsh_home/u.test(text) || paths.some(path => path !== '' && text.includes(path.toLowerCase()))
}
