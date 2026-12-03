import { localDateStr } from './dates'

// Consecutive-day streak of logged posing practice, shown as the "🔥 N-day streak"
// on the Education → Posing Guide tab.
//
// The streak was computed inline starting at TODAY (offset 0): the first iteration
// broke the moment today was not yet in the log, so an athlete who posed every day
// for the last N days saw the streak collapse to 0 every morning until they logged
// again that day. That is the SAME "don't let the in-progress period reset the
// streak" bug computeTrainingStreak / computeAdherenceStreak were written to avoid
// (both deliberately skip or count-back-from-yesterday so an in-progress today is
// never treated as a break).
//
// Apply the same rule here: today counts toward the streak only once it has actually
// been logged; while it has not, it is SKIPPED (not a break) and counting continues
// into the fully-elapsed prior days. A gap on a PAST day still ends the streak.
//
// `from` defaults to now and is injectable for deterministic tests. Dates are
// compared as local YYYY-MM-DD strings (localDateStr) to stay timezone-stable.
export function computePosingStreak(dates: string[], from: Date = new Date()): number {
  const set = new Set(dates)
  // If today is not yet logged, start from yesterday so the in-progress day does
  // not reset an otherwise-active streak.
  let offset = set.has(localDateStr(from)) ? 0 : 1
  let streak = 0
  // Cap the look-back at ~a year beyond the possible one-day today offset.
  for (; offset <= 366; offset++) {
    const d = new Date(from)
    d.setDate(from.getDate() - offset)
    if (!set.has(localDateStr(d))) break
    streak++
  }
  return streak
}
