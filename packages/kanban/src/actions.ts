/** What every agent may do with a board, whether it works in bundsh or reaches it over MCP. */
import { STATUSES, spellOut, type Actor, type CardSummary, type Status } from './shared.ts'
import { BoardError, type BoardStore } from './store.ts'

export const ACTIONS = ['list', 'show', 'create', 'edit', 'comment'] as const
export type Action = (typeof ACTIONS)[number]
export interface ActionArgs {
  readonly action: Action
  readonly id?: number | undefined; readonly after?: number | undefined; readonly revision?: number | undefined
  readonly status?: Status | undefined; readonly title?: string | undefined; readonly body?: string | undefined; readonly text?: string | undefined
}

/** Their JSON schema, in the form that both tools use. */
export const FIELDS = {
  status: { type: 'string', enum: STATUSES, description: 'list: only this column.' },
  after: { type: 'integer', description: 'list: continue after this card.' },
  title: { type: 'string', description: 'create, edit.' },
  body: { type: 'string', description: 'create, edit: everything that a session starting from this card has to know.' },
  revision: { type: 'integer', description: 'edit: the revision that you read.' },
} as const

const PAGE = 50
const SHOWN_COMMENTS = 20

const same = (one: Actor, other: Actor): boolean => one.kind === 'agent' && other.kind === 'agent' && one.session === other.session
function who(actor: Actor, self: Actor): string {
  if (actor.kind === 'user') return 'user'
  if (actor.kind === 'mcp') return 'an agent outside bundsh'
  if (actor.kind === 'person') return spellOut(`${actor.login} on ${actor.host}`)
  return same(actor, self) ? 'this session' : `agent ${actor.session}`
}

function line(card: CardSummary, self: Actor): string {
  return `#${card.id} [${card.status}]${card.archived ? ' [archived]' : ''} revision ${card.revision}, text by ${who(card.editor, self)}${card.comments ? `, ${card.comments} comments` : ''}${card.block ? `, blocked: ${card.block.kind}` : ''}: ${spellOut(card.title)}`
}

/** Marks each line that someone wrote, so that no text can pass for a line of this tool, such as who wrote a comment. */
const quote = (text: string): string => spellOut(text).replace(/^/gmu, '> ')

/** `actor` and `workspace` come from the session or the token, never from what the model wrote. */
export function perform(store: BoardStore, actor: Actor, workspace: string, args: ActionArgs): string {
  const need = <T>(name: string, value: T | undefined): T => {
    if (value === undefined) throw new BoardError('invalid', `${args.action} needs ${name}.`)
    return value
  }
  switch (args.action) {
    case 'list': {
      const cards = store.list(workspace, args.status ? { status: args.status } : {})
      const start = args.after === undefined ? 0 : cards.findIndex(card => card.id === args.after) + 1
      if (args.after !== undefined && start === 0) throw new BoardError('not-found', `Card ${args.after} is no longer in this list. Call list again without after.`)
      const page = cards.slice(start, start + PAGE)
      const left = cards.length - start - page.length
      if (page.length === 0) return args.after === undefined ? 'No cards.' : 'No more cards.'
      return [...page.map(card => line(card, actor)), ...left > 0 ? [`${left} more. Continue with after: ${page.at(-1)?.id}.`] : []].join('\n')
    }
    case 'show': {
      const card = store.get(need('id', args.id), workspace)
      const comments = store.comments(card.id)
      const omitted = comments.length - SHOWN_COMMENTS
      return [
        line(card, actor),
        ...card.block ? ['Blocked:', quote(card.block.reason)] : [],
        '', card.body ? quote(card.body) : '(no text)',
        ...omitted > 0 ? [`\n(${omitted} earlier comments omitted; showing latest ${SHOWN_COMMENTS} of ${comments.length})`] : [],
        ...comments.slice(-SHOWN_COMMENTS).map(({ author, text }) => `\nComment by ${who(author, actor)}:\n${quote(text)}`),
        ...store.runs(card.id).slice(-1).flatMap(({ summary }) => summary ? [`\nEnd of the latest run:\n${quote(summary)}`] : []),
      ].join('\n')
    }
    case 'create': return `Created ${line(store.create(actor, workspace, need('title', args.title), args.body), actor)}. The user decides when it starts.`
    case 'edit': return `Changed ${line(store.edit(actor, need('id', args.id), need('revision', args.revision), { ...args.title !== undefined && { title: args.title }, ...args.body !== undefined && { body: args.body } }, workspace), actor)}`
    case 'comment': {
      const id = need('id', args.id)
      store.comment(actor, id, need('text', args.text), workspace)
      return `Added a comment to #${id}.`
    }
  }
}
