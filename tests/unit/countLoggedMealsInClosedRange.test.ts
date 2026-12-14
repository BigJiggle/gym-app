import { describe, it, expect } from 'vitest'
import { countLoggedMealsInClosedRange } from '../../src/utils/mealCompletions'

const C = (date: string, meal_index: number) => ({ date, meal_index })

describe('countLoggedMealsInClosedRange', () => {
  it('counts only completions that map to the current plan (drops orphans)', () => {
    // A week (Mon 2026-11-16 … Sun 2026-11-22) logged 6/6 each day under an old
    // 6-meal plan, then the plan shrank to 4. clearOrphanedMealCompletions purges
    // only date >= today, so these PAST-day index-4/5 rows survive. The Progress
    // "Diet Consistency" chart's target uses the current 4-meal count, so a raw
    // filter(dateInRange).length counted all 42 (→ "42/28 meals"); the mapped
    // count must drop the orphans and report 28 (4 meals × 7 days).
    const comps = []
    for (let d = 16; d <= 22; d++) {
      for (let i = 0; i < 6; i++) comps.push(C(`2026-11-${d}`, i))
    }
    expect(countLoggedMealsInClosedRange(comps, '2026-11-16', '2026-11-22', 4)).toBe(28)
  })

  it('includes BOTH the start and the end date (closed range)', () => {
    const comps = [C('2026-11-16', 0), C('2026-11-22', 0), C('2026-11-23', 0)]
    // Mon (start) and Sun (end) counted; the following Mon excluded.
    expect(countLoggedMealsInClosedRange(comps, '2026-11-16', '2026-11-22', 4)).toBe(2)
  })

  it('ignores dates outside the window and negative indices', () => {
    const comps = [
      C('2026-11-15', 0), // before start
      C('2026-11-16', 0), // in window
      C('2026-11-16', -1), // corrupt negative index
      C('2026-11-23', 0), // after end
    ]
    expect(countLoggedMealsInClosedRange(comps, '2026-11-16', '2026-11-22', 4)).toBe(1)
  })

  it('is a no-op when the meal count grows (no orphans exist)', () => {
    const comps = [0, 1, 2, 3].map((i) => C('2026-11-16', i))
    expect(countLoggedMealsInClosedRange(comps, '2026-11-16', '2026-11-22', 6)).toBe(4)
  })

  it('returns 0 for a zero-meal plan', () => {
    expect(countLoggedMealsInClosedRange([C('2026-11-16', 0)], '2026-11-16', '2026-11-22', 0)).toBe(0)
  })
})
