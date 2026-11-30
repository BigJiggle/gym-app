import type { MealCompletion } from '../types'
import { localDateStr } from './dates'
import { countLoggedMeals } from './mealCompletions'

// Consecutive days — ending today — on which EVERY planned meal was logged.
// Drives the Diet tab's "{n}-day on-plan streak" card.
//
// The CURRENT day is in progress: an athlete who opens the app before they have
// logged all of today's meals has NOT broken their streak — those meals are
// still ahead of them in the day. So today counts toward the streak only once it
// is ALREADY complete; while it is still short it is SKIPPED (neither counted nor
// treated as a break) and counting continues into the fully-elapsed prior days. A
// PAST day that fell short still breaks the streak, exactly as before.
//
// The inline version this replaces started its back-walk AT today and `break`ed
// on the first incomplete day — so an unfinished current day collapsed a
// multi-day streak to 0 every morning until the athlete re-logged every meal that
// day (the single consistency metric the card exists to celebrate, wiped for most
// of each day). This mirrors the app-wide "don't let the in-progress period break
// the streak" rule the dashboard (`computeAdherenceStreak`, which counts back
// from yesterday) and the Training tab (`computeTrainingStreak`, current week
// skipped until met) already follow.
//
// Per-day counts go through countLoggedMeals so orphaned completions (a
// meal_index >= `required` left behind by a mid-week meal-count reduction) can't
// miscredit a past day as fully logged. `from` defaults to now and is injectable
// for deterministic tests.
export function computeMealAdherenceStreak(
  completions: Pick<MealCompletion, 'date' | 'meal_index'>[],
  required: number,
  from: Date = new Date(),
): number {
  if (!Number.isFinite(required) || required <= 0) return 0
  let streak = 0
  for (let i = 0; i <= 60; i++) {
    const d = new Date(from)
    d.setDate(from.getDate() - i)
    const ds = localDateStr(d)
    const logged = countLoggedMeals(completions, ds, required)
    if (logged >= required) {
      streak++
    } else if (i === 0) {
      // Today still in progress — skip it (don't reset the streak), keep walking back.
      continue
    } else {
      break
    }
  }
  return streak
}
