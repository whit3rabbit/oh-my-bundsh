/** What the two halves say to each other. */
import type { Breakdown } from './breakdown.ts'

export const USAGE_ROUTE = '/api/bundsh-context/usage'
export const AUTO_COMPACT_ROUTE = '/api/bundsh-context/autocompact'

/**
 * The part of the optional service `bundshCompact` that is used here. `packages/compact/src/service.ts` describes it;
 * plugins may not import each other.
 */
export interface AutoCompactStatus {
  mode: 'window' | 'overflow' | 'off'
  window: number | null
  limit: number
  trigger: number | null
  choices: number[]
  lockedBy?: string
}

export interface CompactService {
  status(sessionId: string): Promise<AutoCompactStatus | undefined>
  setWindow(sessionId: string, window: number | null): Promise<void>
}

export interface Usage extends Breakdown {
  /** Absent when the compact plugin is off, or does not know the model yet. */
  autoCompact?: AutoCompactStatus
}
