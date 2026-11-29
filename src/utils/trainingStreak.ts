import type { WorkoutLog } from '../types'

// Consecutive full weeks (Mon–Sun) in which the number of DISTINCT days carrying a
// completed workout met or exceeded the weekly session target. Shown as the
// "🔥 N-week training streak" line on the Training tab's "Sessions This Week" widget.
//
// The CURRENT week is still in progress, so it must NOT be allowed to reset the
// streak before it is over. The inline version this replaces started counting at the
// current week and BROKE on the very first iteration whenever that in-progress week
// had not yet hit the target — so an athlete who completed every planned session for
// the last N weeks saw their streak collapse to 0 every Monday morning and stay there
// until they finished all of the new week's sessions again (a demoralising, incorrect
// display of the prep metric they care about most). That is the same "don't let the
// in-progress period break the streak" rule computeAdherenceStreak already applies by
// counting back from YESTERDAY rather than today.
//
// So the current week counts toward the streak only once it has ALREADY met the
// target; while it is still short it is SKIPPED — neither counted nor treated as a
// break — and counting continues into the fully-elapsed prior weeks. A PAST week that
// fell short still breaks the streak, exactly as before.
//
// `from` defaults to now and is injectable for deterministic tests. Weekdays are
// noon-anchored (`T12:00:00`) so the Monday-of-week derivation is DST/timezone-stable.
export function computeTrainingStreak(
  workoutHistory: Pick<WorkoutLog, 'status' | 'date'>[],
  totalSessions: number,
  from: Date = new Date(),
): number {
  if (totalSessions <= 0 || workoutHistory.length === 0) return 0

  // Distinct completed-workout days bucketed by their week's Monday (local).
  const completedByWeek = new Map<string, Set<string>>()
  for (const log of workoutHistory) {
    if (log.status !== 'completed') continue
    const d = new Date(log.date + 'T12:00:00')
    const jsDay = d.getDay()
    const daysFromMon = jsDay === 0 ? 6 : jsDay - 1
    const mon = new Date(d)
    mon.setDate(d.getDate() - daysFromMon)
    const key = mon.toLocaleDateString('en-CA')
    if (!completedByWeek.has(key)) completedByWeek.set(key, new Set())
    completedByWeek.get(key)!.add(log.date)
  }

  const jsDay = from.getDay()
  const daysFromMon = jsDay === 0 ? 6 : jsDay - 1
  const checkMon = new Date(from)
  checkMon.setDate(from.getDate() - daysFromMon)
  const currentWeekKey = checkMon.toLocaleDateString('en-CA')

  let streak = 0
  while (true) {
    const key = checkMon.toLocaleDateString('en-CA')
    const metTarget = (completedByWeek.get(key)?.size ?? 0) >= totalSessions
    if (metTarget) {
      streak++
      checkMon.setDate(checkMon.getDate() - 7)
    } else if (key === currentWeekKey) {
      // Current week is still in progress — not yet a broken streak. Skip it (no
      // increment) and keep counting the completed prior weeks.
      checkMon.setDate(checkMon.getDate() - 7)
    } else {
      break
    }
  }
  return streak
}
