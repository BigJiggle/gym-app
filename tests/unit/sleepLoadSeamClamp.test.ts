// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { sleepStore, SLEEP_MAX_HOURS } from '../../src/components/widgets/competitionLogs'

// Regression: the sleep WRITE seam (SleepWidget.logSleep) only stores hours in
// (0, 24], but the LOAD seam (`validSleep`) checked just `Number.isFinite(e.hours)`
// — so a corrupt / hand-edited `sleep_log` carrying a finite-but-out-of-range hours
// (999, -5, 0) survived load and inflated the SleepWidget "7 days avg"
// (recentWithData.reduce(...)/length) and rendered verbatim. This mirrors the posing
// / cardio load-seam clamp: the load seam must enforce the same invariant the write
// seam does. Unlike posing minutes, fractional hours (0.5 steps) are valid and must
// NOT be rounded.

function seed(value: unknown) {
  localStorage.setItem('sleep_log', JSON.stringify(value))
  sleepStore.reset()
}

beforeEach(() => {
  localStorage.clear()
  sleepStore.reset()
})

describe('sleepStore load seam — out-of-range hours', () => {
  it('clamps a huge stored hours value to the max on load', () => {
    seed([{ date: '2026-12-01', hours: 999 }])
    const rows = sleepStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0].hours).toBe(SLEEP_MAX_HOURS)
  })

  it('drops a non-positive (negative / zero) stored hours value on load', () => {
    seed([
      { date: '2026-12-01', hours: -5 },
      { date: '2026-12-02', hours: 0 },
      { date: '2026-12-03', hours: 7.5 },
    ])
    const rows = sleepStore.getSnapshot()
    // Only the one valid 7.5-hour entry survives; the negative and zero are dropped.
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({ date: '2026-12-03', hours: 7.5 })
  })

  it('preserves a valid fractional hours value unchanged (no rounding)', () => {
    seed([{ date: '2026-12-01', hours: 6.5 }])
    const rows = sleepStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0].hours).toBe(6.5)
  })

  it('still drops non-object / missing-field entries (prior validSleep behavior)', () => {
    seed([
      null,
      { hours: 8 },                          // missing date
      { date: '2026-12-02', hours: 'eight' }, // non-numeric hours -> non-finite -> dropped
      { date: '2026-12-03', hours: 8 },       // valid
    ])
    const rows = sleepStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({ date: '2026-12-03', hours: 8 })
  })

  it('leaves a well-formed in-range log unchanged', () => {
    const good = [
      { date: '2026-12-01', hours: 7 },
      { date: '2026-12-02', hours: 8.5 },
    ]
    seed(good)
    expect(sleepStore.getSnapshot()).toEqual(good)
  })
})
