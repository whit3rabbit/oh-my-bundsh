/**
 * What another plugin may do with the boards, through the service `bundshKanbanCards`: put something that a person wrote
 * elsewhere into **To do**, when the user clicks on it. Starting the card stays a click of its own.
 */
import type { Engine } from './engine.ts'
import { BoardError, type BoardStore } from './store.ts'

export interface NewCard {
  readonly title: string
  readonly body: string
  /** Who wrote the text, as the host says. The user is warned about it before the card starts. */
  readonly writer: { readonly login: string; readonly host: string }
}

export interface Cards {
  /** The workspaces that have a board. */
  boards(): { readonly id: string; readonly title: string }[]
  has(card: number): boolean
  /** @returns the number of the card. */
  add(board: string, card: NewCard): number
}

export function cardsOf({ workspaceRegistry: workspaces }: Pick<Engine, 'workspaceRegistry'>, store: BoardStore): Cards {
  return {
    boards: () => workspaces.list().filter(({ id }) => store.hasBoard(id)).map(({ id, title }) => ({ id, title })),
    has(card) {
      try {
        store.get(card)
        return true
      } catch (error) {
        if (error instanceof BoardError && error.code === 'not-found') return false
        throw error
      }
    },
    add(board, { title, body, writer: { login, host } }) {
      if (!workspaces.get(board)) throw new BoardError('not-found', 'There is no such workspace.')
      return store.create({ kind: 'person', login, host }, board, title, body, { kind: 'user' }).id
    },
  }
}
