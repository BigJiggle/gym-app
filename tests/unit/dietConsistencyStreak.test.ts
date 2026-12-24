import { describe, it, expect } from 'vitest'
import { computeDietConsistencyStreak } from '../../src/utils/dietConsistencyStreak'

// `weeks` are oldest → newest, exactly as the Progress "8-Week Diet Consistency"
// card builds them (off = -7 … 0); the LAST element is the current, in-progress
// week whose pct is prorated to the days elapsed so far.
const w = (pct: number) => ({ pct })

describe('computeDietConsistencyStreak', () => {
  it('REGRESSION: a routine morning dip in the in-progress current week must not erase a real streak', () => {
    // Prior 7 weeks all compliant (>=80%); the current week reads 0% because today's
    // meals have not been logged yet (Monday morning). The old findIndex-from-current
    // logic returned 0 here — the badge vanished every morning. The current week is
    // skipped (not a break), so the 7 completed prior weeks still count.
    const weeks = [w(100), w(95), w(88), w(100), w(90), w(100), w(82), w(0)]
    expect(computeDietConsistencyStreak(weeks)).toBe(7)
  })

  it('counts the current week too when it has already met the threshold', () => {
    const weeks = [w(100), w(90), w(100), w(85)] // current week (last) is compliant
    expect(computeDietConsistencyStreak(weeks)).toBe(4)
  })

  it('a fully-elapsed prior week below threshold still breaks the streak', () => {
    // current week low (skipped), week-1 compliant, week-2 below threshold → break.
    const weeks = [w(100), w(100), w(50), w(90), w(60)]
    //                                   ^break  ^count  ^skip(current)
    expect(computeDietConsistencyStreak(weeks)).toBe(1)
  })

  it('matches the old behavior when the current week is compliant and an earlier week breaks', () => {
    const weeks = [w(100), w(40), w(90), w(100)] // current(100), w-1(90), w-2(40) break
    expect(computeDietConsistencyStreak(weeks)).toBe(2)
  })

  it('current week low with no compliant priors yields 0', () => {
    expect(computeDietConsistencyStreak([w(10), w(20), w(30)])).toBe(0)
  })

  it('returns 0 for an empty window', () => {
    expect(computeDietConsistencyStreak([])).toBe(0)
  })

  it('all weeks compliant counts every week', () => {
    expect(computeDietConsistencyStreak([w(80), w(100), w(99), w(81)])).toBe(4)
  })
})
