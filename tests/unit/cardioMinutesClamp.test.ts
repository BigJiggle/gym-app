// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { useCardioStore, loadInitial, clampCardioMinutes } from '../../src/store/cardioStore'

const TODAY = new Date().toLocaleDateString('en-CA')

// A cardio SESSION's minutes must stay within the supported 1–180 range — the
// per-session cap cardio.ts documents ("each up to 180 min") and the CardioWidget
// input's own max={180}. But HTML max/min never block a typed/pasted value, and
// the widget's save() only guards `mins > 0`, so a fat-fingered extreme (e.g.
// "99999" — an extra digit on "180") reached addEntry unclamped. The dashboard
// CardioWidget then rendered "· 99999 min" (weekMins = reduce(+e.minutes)) and
// summed the garbage into the week. This is the cardio counterpart of the already-
// clamped workout reps/weight (MAX 9999) and daily weigh-in (30–300) seams.
describe('clampCardioMinutes — bound a session to the supported 1–180 range', () => {
  it('caps a fat-fingered huge value at 180', () => {
    expect(clampCardioMinutes(99999)).toBe(180)
    expect(clampCardioMinutes(181)).toBe(180)
  })
  it('passes an in-range value through (rounded to whole minutes)', () => {
    expect(clampCardioMinutes(30)).toBe(30)
    expect(clampCardioMinutes(1)).toBe(1)
    expect(clampCardioMinutes(180)).toBe(180)
    expect(clampCardioMinutes(45.4)).toBe(45)
    expect(clampCardioMinutes('20')).toBe(20) // hand-edited string coerced
  })
  it('rejects a non-positive / non-finite value as unusable (null)', () => {
    expect(clampCardioMinutes(0)).toBeNull()
    expect(clampCardioMinutes(-30)).toBeNull()
    expect(clampCardioMinutes(NaN)).toBeNull()
    expect(clampCardioMinutes(Infinity)).toBeNull()
    expect(clampCardioMinutes('abc')).toBeNull()
    expect(clampCardioMinutes(null)).toBeNull()
  })
})

describe('cardioStore write seam clamps session minutes', () => {
  beforeEach(() => {
    localStorage.clear()
    useCardioStore.setState({ cardioLog: [] })
  })

  it('addEntry caps a huge typed duration at 180 (dashboard total stays sane)', () => {
    useCardioStore.getState().addEntry('LISS', 99999)
    const log = useCardioStore.getState().cardioLog
    expect(log).toHaveLength(1)
    expect(log[0].minutes).toBe(180)
    // The exact reduce CardioWidget uses for "· N min" this week.
    expect(log.reduce((s, e) => s + e.minutes, 0)).toBe(180)
  })

  it('updateEntry caps an edited duration at 180', () => {
    useCardioStore.getState().addEntry('LISS', 30)
    const id = useCardioStore.getState().cardioLog[0].id
    useCardioStore.getState().updateEntry(id, 'HIIT', 50000)
    expect(useCardioStore.getState().cardioLog[0].minutes).toBe(180)
  })
})

describe('loadInitial — clamps/drops out-of-range minutes from corrupt storage', () => {
  beforeEach(() => localStorage.clear())

  it('caps a huge stored value and drops a negative one, then persists the repair', () => {
    localStorage.setItem('cardio_log', JSON.stringify([
      { id: 'a', date: TODAY, type: 'LISS', minutes: 99999 }, // fat-finger / hand-edit
      { id: 'b', date: TODAY, type: 'HIIT', minutes: -30 },   // garbage negative
      { id: 'c', date: TODAY, type: 'Bike', minutes: 40 },    // valid
    ]))
    const log = loadInitial()
    // negative dropped, huge clamped, valid kept
    expect(log).toHaveLength(2)
    expect(log.find((e) => e.id === 'a')?.minutes).toBe(180)
    expect(log.find((e) => e.id === 'c')?.minutes).toBe(40)
    expect(log.some((e) => e.minutes < 1 || e.minutes > 180)).toBe(false)
    // repair persisted back
    expect(JSON.parse(localStorage.getItem('cardio_log')!)).toHaveLength(2)
  })
})
