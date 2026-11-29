import { describe, it, expect } from 'vitest'
import { computeTrainingStreak } from '../../src/utils/trainingStreak'

type Log = { status: 'in_progress' | 'completed' | 'skipped'; date: string }

// Helpers that mirror the util's week-Monday derivation so the test is
// weekday-agnostic (works no matter what day `from` happens to be).
function mondayOf(d: Date): Date {
  const jsDay = d.getDay()
  const daysFromMon = jsDay === 0 ? 6 : jsDay - 1
  const m = new Date(d)
  m.setDate(d.getDate() - daysFromMon)
  m.setHours(12, 0, 0, 0)
  return m
}
function addDays(d: Date, n: number): Date {
  const x = new Date(d)
  x.setDate(d.getDate() + n)
  return x
}
function ds(d: Date): string {
  return d.toLocaleDateString('en-CA')
}
// `count` distinct completed days (Mon, Tue, Wed, …) within the week starting at `weekMon`.
function completedWeek(weekMon: Date, count: number): Log[] {
  return Array.from({ length: count }, (_, i) => ({
    status: 'completed' as const,
    date: ds(addDays(weekMon, i)),
  }))
}

// A midweek "today" so the current week is genuinely in progress (a Wednesday).
const from = new Date(2026, 5, 17, 12, 0, 0) // deterministic anchor
const thisMon = mondayOf(from)

describe('computeTrainingStreak', () => {
  it('keeps a multi-week streak alive when the in-progress current week is only partial (the bug)', () => {
    // 3 fully-completed prior weeks (3/3 each) + current week only 1/3 so far.
    const logs: Log[] = [
      ...completedWeek(thisMon, 1), // current week — partial, NOT yet at target
      ...completedWeek(addDays(thisMon, -7), 3),
      ...completedWeek(addDays(thisMon, -14), 3),
      ...completedWeek(addDays(thisMon, -21), 3),
    ]
    // The old inline logic broke on the current partial week → 0. Correct answer: 3.
    expect(computeTrainingStreak(logs, 3, from)).toBe(3)
  })

  it('counts the current week too once it has met the target', () => {
    const logs: Log[] = [
      ...completedWeek(thisMon, 3), // current week already 3/3
      ...completedWeek(addDays(thisMon, -7), 3),
    ]
    expect(computeTrainingStreak(logs, 3, from)).toBe(2)
  })

  it('a fully-elapsed PAST week that fell short still breaks the streak', () => {
    const logs: Log[] = [
      ...completedWeek(thisMon, 1), // current week partial → skipped, not counted
      ...completedWeek(addDays(thisMon, -7), 3), // last week full → counts
      ...completedWeek(addDays(thisMon, -14), 2), // two weeks ago short → breaks here
      ...completedWeek(addDays(thisMon, -21), 3), // older full week never reached
    ]
    expect(computeTrainingStreak(logs, 3, from)).toBe(1)
  })

  it('returns 0 when the current week is short and no prior week met the target', () => {
    const logs: Log[] = [
      ...completedWeek(thisMon, 1),
      ...completedWeek(addDays(thisMon, -7), 2),
    ]
    expect(computeTrainingStreak(logs, 3, from)).toBe(0)
  })

  it('distinct days only — two workouts on the same day count once', () => {
    const sameDay = ds(thisMon)
    const logs: Log[] = [
      { status: 'completed', date: sameDay },
      { status: 'completed', date: sameDay }, // duplicate same-day session
      ...completedWeek(addDays(thisMon, -7), 2),
    ]
    // Current week has 1 distinct day (< 2) → skipped; last week 2/2 → streak 1.
    expect(computeTrainingStreak(logs, 2, from)).toBe(1)
  })

  it('ignores non-completed logs', () => {
    const logs: Log[] = [
      ...completedWeek(addDays(thisMon, -7), 2),
      { status: 'in_progress', date: ds(addDays(thisMon, -7)) },
      { status: 'skipped', date: ds(addDays(thisMon, -7)) },
    ]
    expect(computeTrainingStreak(logs, 2, from)).toBe(1)
  })

  it('guards: zero target or empty history → 0', () => {
    expect(computeTrainingStreak([], 3, from)).toBe(0)
    expect(computeTrainingStreak(completedWeek(thisMon, 3), 0, from)).toBe(0)
  })
})
