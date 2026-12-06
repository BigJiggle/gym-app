import { describe, it, expect } from 'vitest'
import { countLoggedMealsInRange } from '../../src/utils/mealCompletions'

const C = (date: string, meal_index: number) => ({ date, meal_index })

// Reproduces the Check-In diet-adherence auto-fill orphan bug: a day logged fully
// under a larger plan keeps its now-removed indices after a mid-week meal-count
// reduction (clearOrphanedMealCompletions purges only date >= today). The auto-fill
// computes actual/expected where expected uses the CURRENT meal count, so a raw
// range count of `actual` inflates past expected and the submitted adherence.
describe('countLoggedMealsInRange (Check-In diet-adherence auto-fill)', () => {
  it('excludes orphaned indices so actual cannot exceed expected after a meal-count reduction', () => {
    // periodStart = last check-in; two days since, each logged 6/6 under the OLD plan.
    // Plan then shrank to 4 meals — indices 4 & 5 on those past days are orphans.
    const comps = [
      ...[0, 1, 2, 3, 4, 5].map((i) => C('2026-12-02', i)),
      ...[0, 1, 2, 3, 4, 5].map((i) => C('2026-12-03', i)),
    ]
    const mealCount = 4
    const actual = countLoggedMealsInRange(comps, '2026-12-01', '2026-12-03', mealCount)
    // Current-plan-mapped: 4 per day × 2 days = 8 (NOT the raw 12).
    expect(actual).toBe(8)
    const daysSince = 2
    const expected = mealCount * daysSince
    expect(actual).toBeLessThanOrEqual(expected) // would FAIL (12 > 8) with a raw count
  })

  it('honors the half-open (afterDate, throughDate] period window', () => {
    const comps = [
      C('2026-12-01', 0), // == periodStart → excluded (strictly after)
      C('2026-12-02', 0), // in range
      C('2026-12-03', 0), // == today → included
      C('2026-12-04', 0), // after today → excluded
    ]
    expect(countLoggedMealsInRange(comps, '2026-12-01', '2026-12-03', 4)).toBe(2)
  })

  it('drops corrupt negative indices', () => {
    const comps = [C('2026-12-02', -1), C('2026-12-02', 0)]
    expect(countLoggedMealsInRange(comps, '2026-12-01', '2026-12-03', 4)).toBe(1)
  })

  it('is a no-op (counts everything in range) when the plan grew — no orphans exist', () => {
    const comps = [0, 1, 2, 3].map((i) => C('2026-12-02', i))
    expect(countLoggedMealsInRange(comps, '2026-12-01', '2026-12-03', 6)).toBe(4)
  })

  it('returns 0 for a zero-meal plan', () => {
    expect(countLoggedMealsInRange([C('2026-12-02', 0)], '2026-12-01', '2026-12-03', 0)).toBe(0)
  })
})
