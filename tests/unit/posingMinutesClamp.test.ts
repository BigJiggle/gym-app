import { describe, it, expect } from 'vitest'
import { clampPosingMinutes, POSING_MAX_MINUTES } from '../../src/components/widgets/competitionLogs'

describe('clampPosingMinutes — posing custom-minutes write-seam guard', () => {
  it('passes a normal session through unchanged', () => {
    expect(clampPosingMinutes(15)).toBe(15)
    expect(clampPosingMinutes('20')).toBe(20)
    expect(clampPosingMinutes(POSING_MAX_MINUTES)).toBe(POSING_MAX_MINUTES)
  })

  it('clamps a huge typed/pasted value down to the max (was persisted verbatim)', () => {
    // The bug: HTML max={120} never blocks a typed/pasted number, and the old
    // guard only rejected NaN / <= 0, so "99999" stored 99999 → "· 99999 min".
    expect(clampPosingMinutes(99999)).toBe(POSING_MAX_MINUTES)
    expect(clampPosingMinutes('1500')).toBe(POSING_MAX_MINUTES)
    expect(clampPosingMinutes(121)).toBe(POSING_MAX_MINUTES)
  })

  it('rounds to a whole minute', () => {
    expect(clampPosingMinutes(15.6)).toBe(16)
    expect(clampPosingMinutes('14.2')).toBe(14)
  })

  it('returns null for unusable values (skips the save, as the old guard did)', () => {
    expect(clampPosingMinutes(0)).toBeNull()
    expect(clampPosingMinutes(-30)).toBeNull()
    expect(clampPosingMinutes(NaN)).toBeNull()
    expect(clampPosingMinutes(Infinity)).toBeNull()
    expect(clampPosingMinutes('')).toBeNull()
    expect(clampPosingMinutes('abc')).toBeNull()
    expect(clampPosingMinutes(0.4)).toBeNull() // rounds to 0 → unusable
  })
})
