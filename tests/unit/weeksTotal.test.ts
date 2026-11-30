import { describe, it, expect } from 'vitest'
import {
  clampWeeksTotal,
  computeWeeksTotal,
  WEEKS_TOTAL_MAX,
  WEEKS_TOTAL_DEFAULT,
} from '../../electron/services/trainingEngine'

// The stored training_plans.weeks_total drives the Training tab's "Duration" card
// (rendered verbatim as "{weeks_total} weeks") and the show-day prep-% readout
// (prepPct = weeksDone / weeks_total). The rule-based engine always produces a sane
// positive integer in [1, 16] (or the 12-week default), but the Claude training
// paths stored claudeResult.weeks_total verbatim with only a `?? fallback` null
// guard — so untrusted model output (0, negative, fractional, enormous, or a
// non-number) could poison the Duration card / prep-%. clampWeeksTotal closes that.
describe('computeWeeksTotal — engine source of truth', () => {
  it('uses min(weeks_out, 16) for a dated prep', () => {
    expect(computeWeeksTotal(8)).toBe(8)
    expect(computeWeeksTotal(16)).toBe(16)
    expect(computeWeeksTotal(40)).toBe(WEEKS_TOTAL_MAX) // capped at 16
    expect(computeWeeksTotal(1)).toBe(1)
  })

  it('falls back to the 12-week default when there is no show (undefined or 0)', () => {
    expect(computeWeeksTotal(undefined)).toBe(WEEKS_TOTAL_DEFAULT)
    // weeksUntilShow can return 0 on show day; 0 must NOT become a "0 weeks" plan.
    expect(computeWeeksTotal(0)).toBe(WEEKS_TOTAL_DEFAULT)
  })
})

describe('clampWeeksTotal — guards untrusted (AI) weeks_total', () => {
  const FALLBACK = 12

  it('passes a sane in-range value through (rounded to a whole week)', () => {
    expect(clampWeeksTotal(8, FALLBACK)).toBe(8)
    expect(clampWeeksTotal(16, FALLBACK)).toBe(16)
    expect(clampWeeksTotal('10', FALLBACK)).toBe(10) // numeric string coerces
    expect(clampWeeksTotal(9.6, FALLBACK)).toBe(10)  // fractional rounds
  })

  it('caps an enormous value at WEEKS_TOTAL_MAX (the bug: "52 weeks" on the card)', () => {
    expect(clampWeeksTotal(52, FALLBACK)).toBe(WEEKS_TOTAL_MAX)
    expect(clampWeeksTotal(9999, FALLBACK)).toBe(WEEKS_TOTAL_MAX)
  })

  it('falls back on 0 / negative (the bug: "0 weeks" → divide-by prep-% skew)', () => {
    expect(clampWeeksTotal(0, FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal(-5, FALLBACK)).toBe(FALLBACK)
  })

  it('falls back on a non-number (NaN / Infinity / garbage string / null / undefined)', () => {
    expect(clampWeeksTotal(NaN, FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal(Infinity, FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal('twelve', FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal(null, FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal(undefined, FALLBACK)).toBe(FALLBACK)
    expect(clampWeeksTotal({}, FALLBACK)).toBe(FALLBACK)
  })

  it('threads the engine fallback so a missing AI value equals the rule-based plan', () => {
    // A keyed plan whose model omitted weeks_total for an 8-weeks-out prep should
    // store exactly what the rule-based engine would have (8), not a bare constant.
    expect(clampWeeksTotal(undefined, computeWeeksTotal(8))).toBe(8)
    expect(clampWeeksTotal(undefined, computeWeeksTotal(undefined))).toBe(WEEKS_TOTAL_DEFAULT)
  })
})
