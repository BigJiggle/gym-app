import { describe, it, expect } from 'vitest'
import { nextWaterMl, displayWaterMl } from '../../src/utils/water'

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
