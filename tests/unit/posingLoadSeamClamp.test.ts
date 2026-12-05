// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { posingStore, POSING_MAX_MINUTES } from '../../src/components/widgets/competitionLogs'

// Regression: the posing WRITE seam (clampPosingMinutes, used by PosingWidget.logPosing)
// bounds a session to [1, POSING_MAX_MINUTES], but the LOAD seam only checked
// `Number.isFinite(e.minutes)` — so a corrupt / hand-edited `posing_log` carrying a
// finite-but-out-of-range minutes (99999, -30, 0) survived load and was summed into
// PosingWidget's "· N min this week" total and rendered verbatim. This mirrors the
// cardio store's sanitizeEntries, which clamps minutes on load and drops unusable rows.
// The load seam must enforce the same invariant the write seam does.

function seed(value: unknown) {
  localStorage.setItem('posing_log', JSON.stringify(value))
  posingStore.reset()
}

beforeEach(() => {
  localStorage.clear()
  posingStore.reset()
})

describe('posingStore load seam — out-of-range minutes', () => {
  it('clamps a huge stored minutes value to the max on load', () => {
    seed([{ date: '2026-12-01', focus: 'Full Routine', minutes: 99999 }])
    const rows = posingStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0].minutes).toBe(POSING_MAX_MINUTES)
  })

  it('drops a non-positive (negative / zero) stored minutes value on load', () => {
    seed([
      { date: '2026-12-01', focus: 'Full Routine', minutes: -30 },
      { date: '2026-12-02', focus: 'Quarter Turns', minutes: 0 },
      { date: '2026-12-03', focus: 'Side Poses', minutes: 20 },
    ])
    const rows = posingStore.getSnapshot()
    // Only the one valid 20-minute entry survives; the negative and zero are dropped.
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({ date: '2026-12-03', focus: 'Side Poses', minutes: 20 })
  })

  it('rounds a fractional stored minutes value on load', () => {
    seed([{ date: '2026-12-01', focus: 'Full Routine', minutes: 15.6 }])
    const rows = posingStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0].minutes).toBe(16)
  })

  it('still drops non-object / missing-field entries (prior validPosing behavior)', () => {
    seed([
      null,
      { date: '2026-12-01', minutes: 20 },            // missing focus
      { focus: 'Full Routine', minutes: 20 },         // missing date
      { date: '2026-12-02', focus: 'Mandatory Poses', minutes: 15 }, // valid
    ])
    const rows = posingStore.getSnapshot()
    expect(rows).toHaveLength(1)
    expect(rows[0]).toEqual({ date: '2026-12-02', focus: 'Mandatory Poses', minutes: 15 })
  })

  it('leaves a well-formed in-range log unchanged', () => {
    const good = [
      { date: '2026-12-01', focus: 'Full Routine', minutes: 15 },
      { date: '2026-12-02', focus: 'Quarter Turns', minutes: 20 },
    ]
    seed(good)
    expect(posingStore.getSnapshot()).toEqual(good)
  })
})
