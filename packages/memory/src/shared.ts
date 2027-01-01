/** What the page, the chat and the engine agree on. No imports, because the browser build reads it too. */

export const NOTES_ROUTE = '/api/bundsh-memory/notes'
export const SESSION_ROUTE = '/api/bundsh-memory/session'
export const CHANGE_ROUTE = '/api/bundsh-memory/change'
export const CLIENT_MARKER_HEADER = 'x-bundsh-memory'

/** The types of Claude Code's notes, whose file format this shares. */
export const TYPES = ['user', 'feedback', 'project', 'reference'] as const
export type NoteType = (typeof TYPES)[number]

/** Who wrote a note as it is now. Always from the runtime, never from what a model says about itself. */
export const AUTHORS = ['user', 'agent', 'background'] as const
export type Author = (typeof AUTHORS)[number]

/** The notes for all projects. Every other key names the folder of one project. */
export const GLOBAL = 'global'

export const LIMITS = { notes: 200, name: 64, description: 200, text: 4_000 } as const

export interface Note {
  /** `global`, or the folder of its project. */
  readonly key: string
  readonly name: string
  readonly description: string
  readonly type: NoteType
  readonly text: string
  /** ISO dates. */
  readonly created: string
  readonly updated: string
  readonly by: Author
  /** Where it was last saved, which is how the chat finds it. */
  readonly session?: string
  readonly turn?: number
  /** Of the file, so that nobody overwrites what they did not see. */
  readonly version: string
}

export interface Broken { readonly file: string; readonly problem: string }
export interface Project { readonly key: string; readonly path: string; readonly notes: number; /** Nothing is read or saved there. */ readonly off: boolean }

export interface Overview {
  /** Where the files are. */
  readonly folder: string
  /** Look at a quiet session once more, with a model. */
  readonly background: boolean
  readonly projects: readonly Project[]
  /** How many notes there are for all projects. */
  readonly global: number
  /** Of the scope that was asked for. */
  readonly notes: readonly Note[]
  readonly broken: readonly Broken[]
}

/** The notes that one session saved, and in how many milliseconds the background pass may add more. */
export interface SessionNotes { readonly notes: readonly Note[]; readonly due?: number }

export type Change =
  | { readonly action: 'add'; readonly key: string; readonly description: string; readonly type: NoteType; readonly text: string }
  | { readonly action: 'edit'; readonly key: string; readonly name: string; readonly version: string; readonly description: string; readonly type: NoteType; readonly text: string }
  | { readonly action: 'delete'; readonly key: string; readonly name: string; readonly version: string }
  | { readonly action: 'clear'; readonly key: string }
  | { readonly action: 'background'; readonly on: boolean }
  | { readonly action: 'project'; readonly key: string; readonly on: boolean }

/** Characters that show nothing or reorder what is around them could hide part of a note from the person who reads it. */
export function spellOut(text: string): string {
  return text.replace(/[\p{Default_Ignorable_Code_Point}\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, (character, offset: number, whole: string) => {
    if (character === '\n' || character === '\t') return character
    if (character === '\uFE0F' && offset > 0 && /\p{Extended_Pictographic}$/u.test(whole.slice(0, offset))) return character
    return `[U+${(character.codePointAt(0) as number).toString(16).toUpperCase().padStart(4, '0')}]`
  })
}
