import { describe, it, expect } from 'vitest'
import { computeMealAdherenceStreak } from '../../src/utils/mealAdherenceStreak'

type Completion = { date: string; meal_index: number }

// Deterministic anchor "today" so the test is weekday-agnostic.
const from = new Date(2026, 5, 17, 12, 0, 0)

function ds(offsetDays: number): string {
  const d = new Date(from)
  d.setDate(from.getDate() - offsetDays)
  return d.toLocaleDateString('en-CA')
}

// `required` logged meals (indices 0..required-1) on the day `offsetDays` back from today.
function fullDay(offsetDays: number, required: number): Completion[] {
  return Array.from({ length: required }, (_, i) => ({ date: ds(offsetDays), meal_index: i }))
}

describe('computeMealAdherenceStreak', () => {
  const REQUIRED = 4

  it('keeps a multi-day streak alive when today is not yet fully logged (the bug)', () => {
    // 3 fully-logged prior days (yesterday, -2, -3) but NOTHING logged today yet.
    const completions = [
      ...fullDay(1, REQUIRED),
      ...fullDay(2, REQUIRED),
      ...fullDay(3, REQUIRED),
    ]
    // Old inline code started at today (i=0), found 0 < 4, and broke → 0.
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(3)
  })

  it('counts a partially-logged today as in-progress (skipped, not a break)', () => {
    const completions = [
      // today partial: only 2 of 4 logged — must not break the streak
      { date: ds(0), meal_index: 0 },
      { date: ds(0), meal_index: 1 },
      ...fullDay(1, REQUIRED),
      ...fullDay(2, REQUIRED),
    ]
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(2)
  })

  it('includes today once it is already complete', () => {
    const completions = [
      ...fullDay(0, REQUIRED), // today complete
      ...fullDay(1, REQUIRED),
      ...fullDay(2, REQUIRED),
    ]
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(3)
  })

  it('a complete today with an incomplete yesterday yields a streak of 1', () => {
    const completions = [
      ...fullDay(0, REQUIRED),
      // yesterday only 1/4
      { date: ds(1), meal_index: 0 },
      ...fullDay(2, REQUIRED),
    ]
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(1)
  })

  it('a PAST incomplete day still breaks the streak', () => {
    const completions = [
      ...fullDay(1, REQUIRED),
      // day -2 missing a meal (3/4) → breaks
      { date: ds(2), meal_index: 0 },
      { date: ds(2), meal_index: 1 },
      { date: ds(2), meal_index: 2 },
      ...fullDay(3, REQUIRED),
    ]
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(1)
  })

  it('does not count orphaned completions at removed indices (meal-count reduction)', () => {
    // Plan shrank to 4 meals; yesterday has 2 real (0,1) + 2 orphaned (4,5) rows.
    const completions = [
      { date: ds(1), meal_index: 0 },
      { date: ds(1), meal_index: 1 },
      { date: ds(1), meal_index: 4 },
      { date: ds(1), meal_index: 5 },
    ]
    // Only 2 of 4 current meals logged yesterday → not a full day → streak 0.
    expect(computeMealAdherenceStreak(completions, REQUIRED, from)).toBe(0)
  })

  it('returns 0 for a non-positive / non-finite required count', () => {
    const completions = fullDay(1, 4)
    expect(computeMealAdherenceStreak(completions, 0, from)).toBe(0)
    expect(computeMealAdherenceStreak(completions, -1, from)).toBe(0)
    expect(computeMealAdherenceStreak(completions, NaN, from)).toBe(0)
  })

  it('returns 0 when nothing has ever been logged', () => {
    expect(computeMealAdherenceStreak([], REQUIRED, from)).toBe(0)
  })
})
