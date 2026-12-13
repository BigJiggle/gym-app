import { useEffect, useState } from 'react'
import { clampWaterMl, clampWaterTargetMl } from '../../utils/water'

export function useWaterLog(units: 'metric' | 'imperial') {
  const todayStr = new Date().toLocaleDateString('en-CA')
  const [waterMl, setWaterMl] = useState(0)
  const [waterTargetMl, setWaterTargetMl] = useState(units === 'imperial' ? 3785 : 3000)

  useEffect(() => {
    const stored = parseInt(localStorage.getItem(`water_ml_${todayStr}`) ?? '0', 10)
    // Mirror the addWater write seam via the shared clampWaterMl. localStorage is
    // user-editable, so a corrupt / hand-edited water_ml_<date> can hold a negative
    // ("-1000" → "-33% of goal", Reset hidden) OR a value ABOVE the 20-glass
    // (5000 ml) ceiling the Diet tracker enforces ("1000000.0 L"). Clamp to
    // [0, WATER_MAX_ML] on load, matching the write seam and every sibling log
    // store's load-seam sanitize (cardio/sleep/posing/daily-weight).
    setWaterMl(clampWaterMl(stored))
    // Clamp the loaded target to the [WATER_TARGET_MIN_ML, WATER_MAX_ML] range both
    // this widget and the Diet tracker agree on, so a legacy / hand-edited over- or
    // under-range target can't render an absurd goal here (the Diet page already
    // clamps the same value on read). A missing / unusable value falls back to the
    // unit-appropriate default.
    const clampedTarget = clampWaterTargetMl(localStorage.getItem('water_target_ml'))
    setWaterTargetMl(clampedTarget ?? (units === 'imperial' ? 3785 : 3000))
  }, [todayStr, units])

  function addWater(ml: number) {
    // Clamp to the shared [0, WATER_MAX_ML] range. The old floor-only write let
    // repeated +oz quick-adds accumulate ABOVE the 20-glass (5000 ml) ceiling the
    // Diet tracker's nextWaterMl enforces — so the shared key desynced, and the
    // Diet "+1 glass" tap then snapped the stored water DOWN by litres. Capping
    // here keeps both surfaces on the same ceiling.
    const newVal = clampWaterMl(waterMl + ml)
    setWaterMl(newVal)
    localStorage.setItem(`water_ml_${todayStr}`, String(newVal))
  }

  function setTarget(ml: number) {
    // Bound the target to the shared [WATER_TARGET_MIN_ML, WATER_MAX_ML] range. The
    // widget's target <input> min/max are only hints — a typed/pasted extreme (e.g.
    // "99999", or an imperial oz value that converts above 5000 ml) reaches here
    // unbounded and would persist an absurd goal that desyncs from the Diet page's
    // clamped target. An unusable (non-finite / non-positive) value is ignored.
    const clamped = clampWaterTargetMl(ml)
    if (clamped === null) return
    setWaterTargetMl(clamped)
    localStorage.setItem('water_target_ml', String(clamped))
  }

  return { waterMl, waterTargetMl, addWater, setTarget }
}
