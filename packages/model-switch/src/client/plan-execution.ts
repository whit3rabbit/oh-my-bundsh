/**
 * Switch a session temporarily to the plan execution model and restore the
 * target main model afterwards.
 */

import { sameModelSelection, type ModelSelectionConfig } from '../shared.ts'

export interface TemporaryModelExecution<T> {
  /** Model currently active on the session (may be the planning model). */
  current: ModelSelectionConfig | undefined
  /** Model to restore after execution completes (defaults to `current`). */
  restoreTo?: ModelSelectionConfig | undefined
  /** Model that should execute the approved plan. */
  selected: ModelSelectionConfig
  setModel: (selection: ModelSelectionConfig) => Promise<void>
  waitUntilIdle: () => Promise<void>
  execute: () => Promise<T>
  onRestoreError: (cause: unknown) => void
}

/** Run one operation with a temporary model and restore the prior main model. */
export async function executeWithTemporaryModel<T>(
  input: TemporaryModelExecution<T>,
): Promise<T> {
  const { current, selected, setModel, waitUntilIdle, execute, onRestoreError } = input
  const restoreTo = input.restoreTo ?? current
  if (current === undefined || restoreTo === undefined) {
    throw new Error('Cannot determine the current session model; refusing a non-restorable plan switch')
  }

  const needsSwitch = !sameModelSelection(current, selected)
  const needsRestore = !sameModelSelection(selected, restoreTo)
  if (!needsSwitch && !needsRestore) return execute()

  let switched = false
  try {
    if (needsSwitch) {
      // Mark before dispatch so an ambiguous response still attempts rollback.
      switched = true
      await setModel(selected)
    }
    return await execute()
  } finally {
    if (needsRestore && (switched || !needsSwitch)) {
      try {
        await waitUntilIdle()
        await setModel(restoreTo)
      } catch (cause: unknown) {
        onRestoreError(cause)
      }
    }
  }
}
