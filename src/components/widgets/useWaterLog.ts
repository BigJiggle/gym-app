import { useEffect, useState } from 'react'

export function useWaterLog(units: 'metric' | 'imperial') {
  const todayStr = new Date().toLocaleDateString('en-CA')
  const [waterMl, setWaterMl] = useState(0)
  const [waterTargetMl, setWaterTargetMl] = useState(units === 'imperial' ? 3785 : 3000)

  useEffect(() => {
    const stored = parseInt(localStorage.getItem(`water_ml_${todayStr}`) ?? '0', 10)
    // Mirror the addWater write seam's Math.max(0, …) floor. localStorage is
    // user-editable, so a corrupt / hand-edited water_ml_<date> can hold a
    // negative ("-1000") that the old `isNaN(stored)` guard let straight through
    // — rendering "-1000 ml" / "-33% of goal", with the Reset button (shown only
    // when waterMl > 0) hidden so it read wrong until the next add. Clamp any
    // non-finite / negative value to 0, matching the write seam and every sibling
    // log store's load-seam sanitize (cardio/sleep/posing/daily-weight).
    setWaterMl(Number.isFinite(stored) && stored > 0 ? stored : 0)
    const storedTarget = parseInt(localStorage.getItem('water_target_ml') ?? '0', 10)
    if (storedTarget > 0) setWaterTargetMl(storedTarget)
    else setWaterTargetMl(units === 'imperial' ? 3785 : 3000)
  }, [todayStr, units])

  function addWater(ml: number) {
    const newVal = Math.max(0, waterMl + ml)
    setWaterMl(newVal)
    localStorage.setItem(`water_ml_${todayStr}`, String(newVal))
  }

  function setTarget(ml: number) {
    setWaterTargetMl(ml)
    localStorage.setItem('water_target_ml', String(ml))
  }

  return { waterMl, waterTargetMl, addWater, setTarget }
}
