// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useWaterLog } from '../../src/components/widgets/useWaterLog'

const TODAY = new Date().toLocaleDateString('en-CA')

describe('useWaterLog', () => {
  beforeEach(() => localStorage.clear())

  it('defaults to 0 ml and the metric target', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterMl).toBe(0)
    expect(result.current.waterTargetMl).toBe(3000)
  })

  it('addWater accumulates and persists per-day', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.addWater(500))
    expect(result.current.waterMl).toBe(500)
    expect(localStorage.getItem(`water_ml_${TODAY}`)).toBe('500')
  })

  it('addWater never goes below zero', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.addWater(-999))
    expect(result.current.waterMl).toBe(0)
  })

  it('setTarget persists the global target', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.setTarget(3500))
    expect(result.current.waterTargetMl).toBe(3500)
    expect(localStorage.getItem('water_target_ml')).toBe('3500')
  })

  // Load seam mirrors the addWater write seam (Math.max(0, …)): a corrupt /
  // hand-edited water_ml_<date> holding a NEGATIVE survived the old `isNaN`
  // guard and rendered "-1000 ml" / "-33% of goal", with the Reset button
  // (shown only when waterMl > 0) hidden, reading wrong until the next add.
  it('clamps a corrupt negative stored water value to 0 on load', () => {
    localStorage.setItem(`water_ml_${TODAY}`, '-1000')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterMl).toBe(0)
  })

  it('ignores a non-numeric stored water value on load', () => {
    localStorage.setItem(`water_ml_${TODAY}`, 'not-a-number')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterMl).toBe(0)
  })

  it('loads a valid stored water value unchanged', () => {
    localStorage.setItem(`water_ml_${TODAY}`, '1250')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterMl).toBe(1250)
  })

  // Upper-bound seam: the Diet tracker caps water at the 20-glass (5000 ml)
  // ceiling, but the Dashboard write/load seams had no ceiling — so repeated +oz
  // quick-adds (or a corrupt/hand-edited cell) could store an over-cap value that
  // rendered absurd ("1000000.0 L") and desynced the shared key.
  it('clamps an over-ceiling stored water value to 5000 on load', () => {
    localStorage.setItem(`water_ml_${TODAY}`, '999999')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterMl).toBe(5000)
  })

  it('addWater never exceeds the 5000 ml ceiling (repeated +946 oz taps)', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.addWater(946))
    act(() => result.current.addWater(946))
    act(() => result.current.addWater(946))
    act(() => result.current.addWater(946))
    act(() => result.current.addWater(946))
    act(() => result.current.addWater(946)) // 5676 → capped
    expect(result.current.waterMl).toBe(5000)
    expect(localStorage.getItem(`water_ml_${TODAY}`)).toBe('5000')
  })

  // Target seam: the WaterWidget target <input> only guards `> 0`, so a typed/pasted
  // extreme reached setTarget unbounded and persisted an absurd goal that rendered
  // "100.0 L" here and desynced from the Diet page (which clamps the target to
  // 4–20 glasses on read). Both the write and load seams now share that clamp.
  it('setTarget caps an over-range target at the 5000 ml ceiling', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.setTarget(99999))
    expect(result.current.waterTargetMl).toBe(5000)
    expect(localStorage.getItem('water_target_ml')).toBe('5000')
  })

  it('setTarget floors an under-range (positive) target at 1000 ml', () => {
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.setTarget(295)) // ~10 oz
    expect(result.current.waterTargetMl).toBe(1000)
    expect(localStorage.getItem('water_target_ml')).toBe('1000')
  })

  it('setTarget ignores an unusable (<= 0) target rather than persisting it', () => {
    localStorage.setItem('water_target_ml', '3000')
    const { result } = renderHook(() => useWaterLog('metric'))
    act(() => result.current.setTarget(0))
    expect(result.current.waterTargetMl).toBe(3000) // unchanged
    expect(localStorage.getItem('water_target_ml')).toBe('3000')
  })

  it('clamps a legacy over-range stored target on load (99999 → 5000)', () => {
    localStorage.setItem('water_target_ml', '99999')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterTargetMl).toBe(5000)
  })

  it('falls back to the metric default when the stored target is unusable', () => {
    localStorage.setItem('water_target_ml', 'not-a-number')
    const { result } = renderHook(() => useWaterLog('metric'))
    expect(result.current.waterTargetMl).toBe(3000)
  })
})
