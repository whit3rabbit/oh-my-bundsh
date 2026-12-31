/** What the label beside the message box shows, from the state that the engine's panel streams. */

/** The parts of the engine's `ForgePanelState` that we read. Its package is not on npm. */
export interface PanelState {
  readonly repository: { readonly forge: string; readonly host: string } | null
  readonly readiness: {
    readonly state: 'ready' | 'unauthenticated' | 'tool-missing' | 'unavailable'
    readonly message: string | null
    readonly signIn: { readonly command: string } | null
  } | null
  readonly changeRequests: readonly ChangeRequest[]
}

interface ChangeRequest {
  readonly url: string
  readonly ref: { readonly repository: { readonly owner: string; readonly name: string }; readonly number: number } | null
  readonly forge: { readonly label: string; readonly changeRequestNoun: 'pull-request' | 'merge-request' } | null
  readonly snapshot: {
    readonly title: string
    readonly state: 'open' | 'closed' | 'merged'
    readonly draft: boolean
    readonly checks: readonly { readonly name: string; readonly state: string }[]
    readonly checksRollup: 'none' | 'pending' | 'success' | 'failure'
  } | null
}

export type Tone = 'failure' | 'pending' | 'success' | 'quiet'

export type Label =
  | { readonly kind: 'help'; readonly text: string; readonly explanation: string; readonly command: string | null }
  | {
    readonly kind: 'request'
    /** Such as `#12` on GitHub and Gitea, and `!12` on GitLab. */
    readonly text: string
    readonly noun: string
    readonly host: string
    readonly title: string
    readonly state: string
    readonly checks: string
    readonly tone: Tone
    readonly failed: readonly string[]
    readonly url: string
    /** Undefined unless a check failed on a request that is still open. */
    readonly fix: string | undefined
  }

export const INSTALL = {
  gh: { product: 'GitHub', tool: 'GitHub CLI', page: 'https://cli.github.com', host: '--hostname' },
  glab: { product: 'GitLab', tool: 'GitLab CLI', page: 'https://gitlab.com/gitlab-org/cli', host: '--hostname' },
  gt: { product: 'Gitea', tool: 'Gitea CLI', page: 'https://gitea.com/gitea/cli', host: '--host' },
} as const
const PROGRAM: Record<string, keyof typeof INSTALL> = { github: 'gh', gitlab: 'glab', gitea: 'gt' }

const MAX_NAMES = 10
const MAX_NAME = 80

/** A check's name comes from the repository. It must not look like more than a name in the message. */
function plain(name: string): string {
  const line = name.replaceAll(/[\p{C}\s"]+/gu, ' ').trim()
  return line.length > MAX_NAME ? `${line.slice(0, MAX_NAME)}...` : line
}

const CHECKS = { none: 'No checks', pending: 'Checks are running', success: 'All checks passed', failure: 'Checks failed' } as const
const TONES: Record<keyof typeof CHECKS, Tone> = { none: 'quiet', pending: 'pending', success: 'success', failure: 'failure' }

/** Open ones first, those that need the user before the others. Of equals, the newest. */
function urgency({ snapshot }: ChangeRequest): number {
  if (snapshot === null) return 1
  if (snapshot.state !== 'open') return 0
  return snapshot.checksRollup === 'failure' ? 3 : 2
}

function helpOf({ repository, readiness }: PanelState): Label | null {
  if (repository === null || readiness === null || readiness.state === 'ready') return null
  const command = PROGRAM[repository.forge]
  const tool = command && INSTALL[command]
  const product = tool?.product ?? repository.host
  if (readiness.state === 'unauthenticated') {
    return { kind: 'help', text: `Sign in to ${product}`, explanation: `To see and review changes on ${repository.host}, run this in a terminal:`, command: readiness.signIn?.command ?? null }
  }
  if (readiness.state === 'tool-missing' && tool) {
    return { kind: 'help', text: `${command} not found`, explanation: `To see and review changes on ${repository.host}, install ${tool.tool} from ${tool.page} and sign in with it. Then restart bundsh.`, command: `${command} auth login ${tool.host} ${repository.host}` }
  }
  return { kind: 'help', text: `${product} not reached`, explanation: readiness.message ?? `${repository.host} did not answer.`, command: null }
}

export function labelOf(state: PanelState): Label | null {
  const request = state.changeRequests.reduce<ChangeRequest | undefined>((best, next) => best === undefined || urgency(next) >= urgency(best) ? next : best, undefined)
  // Without a sign-in nothing is known about a request, and what is known is old.
  const help = helpOf(state)
  if (help !== null) return help
  if (request?.ref == null || request.snapshot === null) return null

  const { ref, snapshot, forge, url } = request
  const merge = forge?.changeRequestNoun === 'merge-request'
  const noun = merge ? 'merge request' : 'pull request'
  const text = `${merge ? '!' : '#'}${ref.number}`
  const open = snapshot.state === 'open'
  const failed = snapshot.checks.filter(check => check.state === 'failure').map(check => plain(check.name)).filter(Boolean)
  const named = failed.slice(0, MAX_NAMES).map(name => `"${name}"`).join(', ')
  const more = failed.length - MAX_NAMES
  const safeUrl = isWebPage(url) && !/[\p{C}\s]/u.test(url) ? url : ''
  return {
    kind: 'request', text, noun, title: snapshot.title, url, failed,
    host: forge?.label ?? 'the website',
    state: open ? snapshot.draft ? 'Draft' : 'Open' : snapshot.state === 'merged' ? 'Merged' : 'Closed',
    checks: CHECKS[snapshot.checksRollup],
    tone: open ? TONES[snapshot.checksRollup] : 'quiet',
    fix: open && snapshot.checksRollup === 'failure'
      ? `Checks failed on ${noun} ${text} of ${ref.repository.owner}/${ref.repository.name}${named === '' ? '' : `: ${named}${more > 0 ? ` and ${more} more` : ''}`}. Read their logs, find the cause and fix it here. Do not push before I have seen the change.${safeUrl ? `\n\n${safeUrl}` : ''}`
      : undefined,
  }
}

/** The address comes from the network. Only a web page may open. */
export function isWebPage(url: string): boolean {
  return URL.canParse(url) && /^https?:$/u.test(new URL(url).protocol)
}
