import { db, type Cadence } from '../db'
import { todayIso } from './cadenceDates'
import { advanceRecurringDueDate } from './radarLifecycle'

type SavedCadence = Cadence & { id: number }

/**
 * Completes a cadence. A recurring one rolls straight to its next due date
 * (one step from the date it was due, keeping its day-of-month) and stays on
 * the Radar, where it re-buckets itself. A one-time task keeps its date and
 * moves to Completed, with a snapshot so it can be undone.
 */
export async function completeCadence(cadence: SavedCadence): Promise<void> {
  const today = todayIso()

  if (cadence.frequencyMonths > 0) {
    await db.cadences.update(cadence.id, {
      lastPaidDate: today,
      lastCompletedDate: today,
      nextDueDate: advanceRecurringDueDate(cadence.nextDueDate, cadence.frequencyMonths, cadence.anchorDay),
      history: [...(cadence.history ?? []), { completedDate: today }],
      pendingUndo: undefined,
    })
    return
  }

  const nextDueDate = cadence.nextDueDate

  await db.cadences.update(cadence.id, {
    lastPaidDate: today,
    lastCompletedDate: today,
    nextDueDate,
    history: [...(cadence.history ?? []), { completedDate: today }],
    pendingUndo: { prevDueDate: cadence.nextDueDate, prevCompletedDate: cadence.lastCompletedDate },
  })
}

/** Restores the state captured by `completeCadence`, if any. */
export async function undoCadence(cadence: SavedCadence): Promise<void> {
  const snapshot = cadence.pendingUndo
  if (!snapshot) return

  await db.cadences.update(cadence.id, {
    nextDueDate: snapshot.prevDueDate,
    lastCompletedDate: snapshot.prevCompletedDate,
    history: (cadence.history ?? []).slice(0, -1),
    pendingUndo: undefined,
  })
}
