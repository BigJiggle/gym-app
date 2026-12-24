// Consecutive recent weeks (newest → oldest) whose diet-adherence percentage met
// the compliance threshold — shown as the "N-wk streak" badge on the Progress
// tab's "8-Week Diet Consistency" card.
//
// The LAST element of `weeks` is the CURRENT, still-in-progress week. Its pct is
// computed against only the days elapsed SO FAR this week (including today), so
// before the day's meals are logged it necessarily reads low: on Monday morning
// nothing is logged yet (0%), and on most mid-week mornings one full elapsed day
// is still unlogged (e.g. Thu with Mon–Wed fully logged reads 3/4 days = 75%).
//
// The prior inline logic counted from the current week with a plain
// `findIndex(pct < threshold)`, so that routine morning dip made the current week
// read below the threshold and ZEROED OUT an otherwise real multi-week streak —
// a dedicated athlete who logged every meal for the last N weeks saw the
// "N-wk streak" badge vanish every morning until they finished logging the day.
// That is the same "don't let the in-progress period break the streak" problem
// computeTrainingStreak and computeAdherenceStreak already solve by never letting
// the current, unfinished period break the count.
//
// So the current (newest) week is SKIPPED when it is below the threshold — neither
// counted nor treated as a break — and the count continues into the fully-elapsed
// prior weeks. When the current week has ALREADY met the threshold it is counted
// as before. A below-threshold FULLY-ELAPSED (older) week still breaks the streak,
// exactly as before. For every other case this returns the same value as the
// previous findIndex-based logic; only the current-week-still-short case changes.
export function computeDietConsistencyStreak(
  weeks: { pct: number }[],
  threshold = 80,
): number {
  if (weeks.length === 0) return 0
  let streak = 0
  // Walk newest → oldest. The newest entry is the in-progress week.
  for (let i = weeks.length - 1; i >= 0; i--) {
    if (weeks[i].pct >= threshold) {
      streak++
      continue
    }
    // Below threshold: skip the still-in-progress current week (no break); a
    // fully-elapsed prior week that fell short ends the streak.
    if (i === weeks.length - 1) continue
    break
  }
  return streak
}
