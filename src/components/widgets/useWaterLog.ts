import { useEffect, useState } from 'react'
import { clampWaterMl } from '../../utils/water'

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
    const storedTarget = parseInt(localStorage.getItem('water_target_ml') ?? '0', 10)
    if (storedTarget > 0) setWaterTargetMl(storedTarget)
    else setWaterTargetMl(units === 'imperial' ? 3785 : 3000)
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
    setWaterTargetMl(ml)
    localStorage.setItem('water_target_ml', String(ml))
  }

  return { waterMl, waterTargetMl, addWater, setTarget }
}
