import type { MealCompletion } from '../types'

// Count a day's logged meals, counting ONLY completions whose positional
// meal_index still maps to a meal in the CURRENT plan.
//
// Completions are keyed by positional meal_index. A mid-week meal-count REDUCTION
// (Settings meal-count change, Regenerate Meals, or an AI refine that drops meals)
// leaves PAST-day completions at the now-removed indices in the DB:
// clearOrphanedMealCompletions purges only `date >= today`, so a Monday logged 6/6
// under a 6-meal plan keeps its meal_index 4 & 5 rows after the plan shrinks to 4.
//
// Every per-day / weekly MACRO sum already skips those orphans — it indexes into
// the meals array (`meals[c.meal_index]`), so a removed index contributes 0. But
// the per-day COMPLETION COUNTS were a raw `completions.filter(date).length`, which
// still counts the orphans. On the same screen that made a past day read "6/4",
// paint it done/green, and push the progress bar past 100% while its macro totals
// counted only 4 meals — a value-shown-doesn't-match-what's-stored desync.
//
// Counting the SAME mapped set the macro totals use keeps every day-completion
// surface consistent with them. `mealCount` is the current plan's meal count
// (meals.length). An INCREASE (4→6) creates no orphans, so this is a no-op there.
export function countLoggedMeals(
  completions: Pick<MealCompletion, 'date' | 'meal_index'>[],
  date: string,
  mealCount: number
): number {
  return completions.filter(
    (c) => c.date === date && c.meal_index >= 0 && c.meal_index < mealCount
  ).length
}

// Range variant of countLoggedMeals: count completions in the half-open window
// (afterDate, throughDate] that still map to a meal in the CURRENT plan.
//
// The Check-In page auto-fills diet adherence as actual/expected over the period
// since the last check-in, where expected = currentMealCount * daysSince. It used
// a raw `completions.filter(dateInRange).length` for `actual`, which — exactly like
// the per-day COMPLETION COUNTS this file's countLoggedMeals was built to fix —
// still counts ORPHANED completions: a mid-week meal-count REDUCTION leaves past-day
// completions at the now-removed indices (clearOrphanedMealCompletions purges only
// date >= today). With a 6-meal day logged before a shrink to 4, `actual` counts all
// 6 while `expected` uses 4, so the auto-fill reads a nonsensical "36 of ~20 meals
// logged" and the submitted diet_adherence is inflated (clamped at 100%, hiding a
// genuinely low week). Counting only current-plan-mapped completions — the SAME
// mapped set every macro/count surface uses — keeps `actual` consistent with
// `expected`. Bounds match countLoggedMeals; the date window is (afterDate, throughDate]
// to mirror the Check-In period (strictly after the last check-in, through today).
export function countLoggedMealsInRange(
  completions: Pick<MealCompletion, 'date' | 'meal_index'>[],
  afterDate: string,
  throughDate: string,
  mealCount: number
): number {
  return completions.filter(
    (c) =>
      c.date > afterDate &&
      c.date <= throughDate &&
      c.meal_index >= 0 &&
      c.meal_index < mealCount
  ).length
}

// Closed-range [startDate, throughDate] (both ends INCLUSIVE) variant of
// countLoggedMeals — count completions in a calendar week that still map to a
// meal in the CURRENT plan.
//
// The Progress "Diet Consistency" chart sums each of the last 8 weeks' logged
// meals (Monday through Sunday, both inclusive) against expected =
// currentMealCount * daysElapsed. It used a raw
// `completions.filter(dateInRange).length` for the logged count, which — exactly
// like every other per-day / range count this file fixes — still counts ORPHANED
// completions: a mid-week meal-count REDUCTION leaves past-day completions at the
// now-removed indices (clearOrphanedMealCompletions purges only date >= today).
// A past week logged 6/6 each day under a 6-meal plan then shrunk to 4 counted all
// 42 while `target` used 4 (→ "42/28 meals", bar clamped green at 100%), and the
// Progress adherence streak (weeks with pct >= 80) was over-credited for weeks
// that weren't actually compliant — a value-shown-doesn't-match-what's-stored
// desync. Counting only current-plan-mapped completions keeps `logged` consistent
// with `target`. Unlike countLoggedMealsInRange, the start bound is INCLUSIVE to
// match the chart's Monday-through-Sunday window; index bounds match
// countLoggedMeals (negative / orphaned indices dropped).
export function countLoggedMealsInClosedRange(
  completions: Pick<MealCompletion, 'date' | 'meal_index'>[],
  startDate: string,
  throughDate: string,
  mealCount: number
): number {
  return completions.filter(
    (c) =>
      c.date >= startDate &&
      c.date <= throughDate &&
      c.meal_index >= 0 &&
      c.meal_index < mealCount
  ).length
}
