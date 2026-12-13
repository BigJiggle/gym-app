import { describe, it, expect } from 'vitest'
import { nextWaterMl, displayWaterMl, clampWaterMl, clampWaterTargetMl, WATER_MAX_ML, WATER_TARGET_MIN_ML } from '../../src/utils/water'

// Regression guard for the Diet-page water tracker silently corrupting the ml value
// the Dashboard widget logs into the shared `water_ml_<date>` localStorage key.
// The old write (`glasses * 250`) quantized a Dashboard oz entry (e.g. 8 oz = 237 ml)
// to a 250 multiple; nextWaterMl applies the glass delta to the true stored ml instead.
describe('nextWaterMl — preserves the Dashboard ml amount through the Diet glasses tracker', () => {
  it('adds a glass by +250 ml without quantizing a non-250 stored value (237 + 1 → 487, not 500)', () => {
    expect(nextWaterMl(237, 1)).toBe(487)
  })

  it('a +1 / -1 round-trip is lossless — the original sub-glass ml survives', () => {
    const afterAdd = nextWaterMl(237, 1) // 487
    expect(nextWaterMl(afterAdd, -1)).toBe(237) // back to 237, NOT snapped to 250
  })

  it('preserves a 32 oz (946 ml) Dashboard entry when a glass is added', () => {
    expect(nextWaterMl(946, 1)).toBe(1196)
  })

  it('never goes below 0 (a -1 that would underflow clamps to 0)', () => {
    expect(nextWaterMl(100, -1)).toBe(0)
    expect(nextWaterMl(0, -1)).toBe(0)
  })

  it('clamps to the 20-glass ceiling (5000 ml)', () => {
    expect(nextWaterMl(4900, 1)).toBe(5000)
    expect(nextWaterMl(5000, 1)).toBe(5000)
  })

  it('treats a corrupted / non-finite stored value as 0', () => {
    expect(nextWaterMl(NaN, 1)).toBe(250)
    expect(nextWaterMl(Number('not-a-number'), 2)).toBe(500)
  })

  it('behaves identically to the old code for pure-Diet usage (250 multiples)', () => {
    expect(nextWaterMl(750, 1)).toBe(1000)
    expect(nextWaterMl(750, -1)).toBe(500)
    expect(nextWaterMl(0, 1)).toBe(250)
  })
})

// The ml LABEL on the Diet tracker used to read `glasses * 250`, so a Dashboard oz
// entry (237/355/473/946 ml) displayed a wrong, quantized ml that disagreed with
// both storage and the Dashboard. displayWaterMl returns the exact stored ml.
describe('displayWaterMl — shows the true stored ml, not a glass-rounded value', () => {
  it('returns a non-250 Dashboard oz entry verbatim (237 → 237, NOT 250)', () => {
    expect(displayWaterMl(237)).toBe(237)
    expect(displayWaterMl(355)).toBe(355)
    expect(displayWaterMl(473)).toBe(473)
    expect(displayWaterMl(946)).toBe(946)
  })

  it('leaves exact 250-multiples unchanged (matches the old display for pure-Diet use)', () => {
    expect(displayWaterMl(0)).toBe(0)
    expect(displayWaterMl(250)).toBe(250)
    expect(displayWaterMl(1000)).toBe(1000)
  })

  it('treats a corrupted / non-finite / negative stored value as 0', () => {
    expect(displayWaterMl(NaN)).toBe(0)
    expect(displayWaterMl(Number('not-a-number'))).toBe(0)
    expect(displayWaterMl(-100)).toBe(0)
    expect(displayWaterMl(Infinity)).toBe(0)
  })
})

// ── Upper-bound clamp: the shared `water_ml_<date>` key is capped at the app's
// existing 20-glass ceiling (WATER_MAX_ML = 5000) on EVERY seam. The Dashboard
// write/load seams and the Diet load/display seams historically lacked it, so a
// value above the cap (repeated Dashboard +oz taps, or a corrupt/hand-edited cell)
// rendered absurd ("1000000.0 L") and desynced the Diet "+1 glass" tap down to 5000.
describe('clampWaterMl — shared [0, WATER_MAX_ML] clamp for every water seam', () => {
  it('caps a value above the 20-glass ceiling at WATER_MAX_ML (5000)', () => {
    expect(clampWaterMl(999999)).toBe(WATER_MAX_ML)
    expect(clampWaterMl(5001)).toBe(5000)
    expect(clampWaterMl(10406)).toBe(5000) // ~11 Dashboard +32oz taps
  })

  it('passes an in-range value through unchanged (rounded to whole ml)', () => {
    expect(clampWaterMl(237)).toBe(237)
    expect(clampWaterMl(3000)).toBe(3000)
    expect(clampWaterMl(5000)).toBe(5000)
    expect(clampWaterMl(1250.4)).toBe(1250)
  })

  it('reads a non-finite / non-positive (corrupt) value as 0', () => {
    expect(clampWaterMl(NaN)).toBe(0)
    expect(clampWaterMl(-1000)).toBe(0)
    expect(clampWaterMl(0)).toBe(0)
    expect(clampWaterMl(Infinity)).toBe(0)
    expect(clampWaterMl('not-a-number')).toBe(0)
  })
})

describe('displayWaterMl — now also caps at WATER_MAX_ML', () => {
  it('caps an over-ceiling stored value instead of rendering an absurd label', () => {
    expect(displayWaterMl(999999)).toBe(WATER_MAX_ML)
    expect(displayWaterMl(6000)).toBe(5000)
  })
})

// ── Water TARGET clamp: the target is a goal (not a logged amount) with its own
// [WATER_TARGET_MIN_ML, WATER_MAX_ML] range — the 4–20 glasses the Diet tracker
// already clamps to on read. The Dashboard WaterWidget write/load seams had no
// clamp, so a typed/pasted extreme persisted an absurd "100.0 L" goal and desynced
// from the Diet page's clamped (20-glass) target.
describe('clampWaterTargetMl — bounds the daily water GOAL to the shared range', () => {
  it('caps an over-range target at WATER_MAX_ML (5000)', () => {
    expect(clampWaterTargetMl(99999)).toBe(WATER_MAX_ML)
    expect(clampWaterTargetMl(5001)).toBe(5000)
    expect(clampWaterTargetMl(14786)).toBe(5000) // ~500 oz typed in the imperial box
  })

  it('floors an under-range (but positive) target at WATER_TARGET_MIN_ML (1000)', () => {
    expect(clampWaterTargetMl(295)).toBe(WATER_TARGET_MIN_ML) // ~10 oz
    expect(clampWaterTargetMl(1)).toBe(1000)
    expect(clampWaterTargetMl(999)).toBe(1000)
  })

  it('passes an in-range target through unchanged (rounded to whole ml)', () => {
    expect(clampWaterTargetMl(1000)).toBe(1000)
    expect(clampWaterTargetMl(3000)).toBe(3000)
    expect(clampWaterTargetMl(3785)).toBe(3785) // imperial default (1 gal)
    expect(clampWaterTargetMl(5000)).toBe(5000)
    expect(clampWaterTargetMl(3500.4)).toBe(3500)
  })

  it('returns null for a non-finite / non-positive value so the caller defaults', () => {
    expect(clampWaterTargetMl(NaN)).toBeNull()
    expect(clampWaterTargetMl(0)).toBeNull()
    expect(clampWaterTargetMl(-1000)).toBeNull()
    expect(clampWaterTargetMl(Infinity)).toBeNull()
    expect(clampWaterTargetMl('not-a-number')).toBeNull()
    expect(clampWaterTargetMl(null)).toBeNull()
  })
})
