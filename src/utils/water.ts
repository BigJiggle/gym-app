// Water logging shares the `water_ml_<date>` localStorage key across two screens
// with DIFFERENT representations: the Dashboard widget (`useWaterLog`) stores an
// arbitrary ml amount — its imperial quick-adds persist 237 / 355 / 473 / 946 ml
// (8/12/16/32 oz) — while the Diet page tracks whole 250 ml "glasses".
//
// The Diet tracker used to WRITE `glasses * 250`, which overwrote and quantized
// away any sub-250ml value the Dashboard had logged: an 8 oz (237 ml) entry read
// back as 1 glass and, the moment the user tapped +/- in Diet, was rewritten as a
// 250 multiple — permanently destroying the original amount and desyncing the two
// screens (the Dashboard then showed the coarsened value).
//
// Apply the glass delta as a ±(mlPerGlass) change to the TRUE stored ml instead,
// so the Dashboard's finer-grained value is preserved and a +1/-1 round-trip is
// lossless. Result is clamped to [0, maxGlasses * mlPerGlass]; a non-finite stored
// value (corrupted / hand-edited localStorage) is treated as 0.
// Upper bound for the stored daily water amount (ml), shared by every water seam.
// 20 glasses × 250 ml — the ceiling nextWaterMl's default `maxGlasses` already
// enforces on the Diet tracker's write path. The Dashboard widget's write seam
// (useWaterLog.addWater) and all the load/display seams historically lacked it, so
// the shared `water_ml_<date>` key could hold a value ABOVE this cap — reachable by
// repeatedly tapping the Dashboard's +oz quick-adds, or a corrupt/hand-edited cell.
// That then (a) rendered an absurd amount ("1000000.0 L" / hundreds of glasses) and
// (b) caused a reachable DATA-LOSS desync: opening the Diet tracker and tapping
// "+1 glass" ran nextWaterMl(base>5000, +1) → min(5000, …) = 5000, so the add button
// SNAPPED the stored water DOWN by litres. Routing every seam through this cap keeps
// the two surfaces consistent on the app's own existing water ceiling.
export const WATER_MAX_ML = 20 * 250

// Clamp any stored/loaded water amount (ml) to the shared [0, WATER_MAX_ML] range,
// rounding to a whole ml. A non-finite / non-positive value (corrupt or hand-edited
// localStorage) reads as 0 — mirroring the write-seam floor and every sibling log
// store's load-seam sanitize (cardio/sleep/posing/daily-weight).
export function clampWaterMl(value: unknown): number {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n <= 0) return 0
  return Math.min(WATER_MAX_ML, n)
}

// The daily water TARGET (`water_target_ml`) is a GOAL, not a logged amount, so it
// has its own range: the Diet-page tracker clamps it to 4–20 glasses on read
// (`Math.max(4, Math.min(20, glasses))`) — i.e. [WATER_TARGET_MIN_ML, WATER_MAX_ML] ml.
// The Dashboard WaterWidget's target input (`setTarget`) and the useWaterLog LOAD
// seam had NO clamp (only a `> 0` floor), so a fat-fingered / pasted target
// ("99999", or an imperial-oz value that converts above 5000 ml) persisted verbatim:
// the widget then rendered an absurd "100.0 L" target with a near-0% bar, while the
// Diet page — which DOES clamp on read — showed a DIFFERENT target (20 glasses), a
// cross-surface desync. Clamp the target to the same range both surfaces agree on at
// the WaterWidget write/load seams. Returns null for a non-finite / non-positive
// value so the caller falls back to its default (load) or ignores the edit (write) —
// mirroring clampPosingMinutes / clampSleepHours.
export const WATER_TARGET_MIN_ML = 4 * 250 // 1000 ml — the Diet tracker's 4-glass floor
export function clampWaterTargetMl(value: unknown): number | null {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(WATER_MAX_ML, Math.max(WATER_TARGET_MIN_ML, n))
}

export function nextWaterMl(
  storedMl: number,
  deltaGlasses: number,
  mlPerGlass = 250,
  maxGlasses = 20,
): number {
  const base = Number.isFinite(storedMl) ? storedMl : 0
  const next = base + deltaGlasses * mlPerGlass
  return Math.max(0, Math.min(maxGlasses * mlPerGlass, next))
}

// The exact ml to DISPLAY next to the Diet tracker's whole-glass count. The ml
// label used to be derived as `glasses * 250`, which quantizes away any sub-250ml
// value the Dashboard logged (its oz quick-adds persist 237/355/473/946 ml): an
// 8 oz (237 ml) entry then rendered as "1 glass · 250ml" — a value that disagrees
// with both storage and the Dashboard's own readout. Show the TRUE stored ml
// instead. A non-finite / negative (corrupted / hand-edited) value reads as 0.
export function displayWaterMl(storedMl: number): number {
  // Route through the shared cap so a stored value above WATER_MAX_ML (a corrupt /
  // hand-edited cell, or a value the old uncapped Dashboard write seam persisted)
  // can't render an absurd "1000000.0 L" label. In-range values are unchanged.
  return clampWaterMl(storedMl)
}
