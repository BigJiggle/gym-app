import type { WorkoutLog, CheckIn, User } from '../types'

// MET value for vigorous resistance training (ACSM standard).
export const TRAINING_MET = 5.5

// Upper bound (minutes) on a single session's duration used for the kcal-burn
// estimate. A workout left in-progress (app closed) and completed/resumed hours
// or days later — a flow the Training tab's auto-resume explicitly supports —
// keeps its original started_at, so ended_at − started_at spans that whole real
// gap rather than the time actually spent training. Uncapped, such a row burns
// MET 5.5 × bodyweight × (gap in hours), e.g. a 48h span ≈ 21,000 kcal, which
// blows out the dashboard and Training-tab "kcal burned" widgets and drives the
// net-kcal/day readout deeply negative. No real single resistance session runs
// this long, so clamp the per-session duration at a generous ceiling — the
// upper-tail counterpart of the non-positive-duration skip below, mirroring the
// cardio per-session minutes cap and the reps/weight write-seam clamps.
export const MAX_SESSION_MINUTES = 240

// The athlete's CURRENT bodyweight (kg) for training energy-expenditure math.
//
// Prefers the most recent check-in weigh-in — which tracks the cut week to week —
// and falls back to users.weight_kg (the onboarding / Settings value). That
// fallback is NEVER updated when a check-in is submitted, so it goes stale the
// moment the athlete's weight changes. The dashboard "This Week's Volume" widget
// and the Training tab's "This Week's Calorie Burn" widget show the SAME MET-5.5
// kcal-burned metric over the SAME completed workouts, so they must read bodyweight
// from the same source — otherwise the two surfaces report DIFFERENT kcal for the
// identical set of workouts the instant a check-in weight differs from the
// onboarding weight (i.e. after the first weigh-in of any cut) — a routine UI↔UI
// desync. A non-finite / non-positive stored check-in weight falls through to the
// onboarding weight rather than poisoning the estimate.
export function currentBodyweightKg(
  latestCheckin: Pick<CheckIn, 'weight_kg'> | null | undefined,
  user: Pick<User, 'weight_kg'>,
): number {
  const ci = latestCheckin?.weight_kg
  if (typeof ci === 'number' && Number.isFinite(ci) && ci > 0) return ci
  return user.weight_kg
}

export interface TrainingBurnEntry {
  date: string
  kcal: number
  mins: number
}

// Estimated training calories burned across `logs`, using
// MET 5.5 × bodyweight(kg) × session-duration(hours). kcal is rounded PER LOG and
// then summed (matching both widgets' prior inline math), and the per-log breakdown
// is returned for the Training tab's daily chips. Logs missing either timestamp —
// or carrying a non-positive / non-finite duration (a corrupt/hand-edited row, or
// ended_at before started_at) — are skipped so no NaN/negative burn reaches the UI,
// and an implausibly long (left-open) span is clamped to MAX_SESSION_MINUTES so it
// can't inflate the estimate. A non-finite / non-positive bodyweight yields 0 total
// (empty breakdown).
export function weeklyTrainingKcalBurned(
  logs: Pick<WorkoutLog, 'date' | 'started_at' | 'ended_at'>[],
  bodyweightKg: number,
): { total: number; perLog: TrainingBurnEntry[] } {
  if (!Number.isFinite(bodyweightKg) || bodyweightKg <= 0) return { total: 0, perLog: [] }
  const perLog: TrainingBurnEntry[] = []
  let total = 0
  for (const log of logs) {
    if (!log.started_at || !log.ended_at) continue
    const ms = new Date(log.ended_at).getTime() - new Date(log.started_at).getTime()
    if (!Number.isFinite(ms) || ms <= 0) continue
    // Clamp a stale/left-open span to a plausible single-session length so one
    // such row can't inflate the burn estimate (see MAX_SESSION_MINUTES).
    const mins = Math.min(MAX_SESSION_MINUTES, ms / (1000 * 60))
    const hours = mins / 60
    const kcal = Math.round(hours * TRAINING_MET * bodyweightKg)
    total += kcal
    perLog.push({ date: log.date, kcal, mins: Math.round(mins) })
  }
  return { total, perLog }
}
