import { describe, it, expect } from 'vitest'
import { computePosingStreak } from '../../src/utils/posingStreak'

function ds(d: Date): string {
  return d.toLocaleDateString('en-CA')
}
function addDays(from: Date, n: number): string {
  const x = new Date(from)
  x.setDate(from.getDate() + n)
  return ds(x)
}

describe('computePosingStreak', () => {
  const from = new Date('2026-06-15T12:00:00')

  it('is 0 with no logged days', () => {
    expect(computePosingStreak([], from)).toBe(0)
  })

  it('counts today plus consecutive prior days when today IS logged', () => {
    const dates = [addDays(from, 0), addDays(from, -1), addDays(from, -2)]
    expect(computePosingStreak(dates, from)).toBe(3)
  })

  // The regression: an active streak ending YESTERDAY must not read as 0 just
  // because today has not been logged yet (in-progress today is not a break).
  it('does NOT reset to 0 when today is not yet logged but prior days form a streak', () => {
    const dates = [addDays(from, -1), addDays(from, -2), addDays(from, -3)]
    expect(computePosingStreak(dates, from)).toBe(3)
  })

  it('today-not-logged streak extends to the last unbroken prior day', () => {
    // yesterday + day before, then a gap two days before that
    const dates = [addDays(from, -1), addDays(from, -2), addDays(from, -4)]
    expect(computePosingStreak(dates, from)).toBe(2)
  })

  it('a gap on a past day still ends the streak', () => {
    // today logged, yesterday missing → only today counts
    const dates = [addDays(from, 0), addDays(from, -2), addDays(from, -3)]
    expect(computePosingStreak(dates, from)).toBe(1)
  })

  it('returns 0 when neither today nor yesterday is logged', () => {
    const dates = [addDays(from, -2), addDays(from, -3)]
    expect(computePosingStreak(dates, from)).toBe(0)
  })
})
