import type { ExerciseLogEntry } from '../types'

// The heaviest *real* working set per exercise within a single workout log,
// used to draw the per-exercise strength figures and progression arrows (↑/↓)
// in the Training tab's workout-history list.
//
// A set counts only when it has BOTH a real weight AND a real rep count. The
// reps guard (`!s.reps_actual`, which rejects null AND 0) matches every other
// strength surface in the app — computePRs, exercisePRs, lastPerfBySession,
// computeExerciseTrend, detectNewPRs, and WorkoutSession's
// lastPerformance/allTimePR all use the same falsy-reps check.
//
// The history list previously computed the CURRENT log's top sets with this
// reps guard but the PREVIOUS log's top sets WITHOUT it (it guarded only
// `!s.weight_kg`). A "phantom" set — a weight entered with reps left blank or
// cleared to 0 — is reachable from normal use: the live WorkoutSession stores a
// completed-with-weight-but-reps-0 set as `reps_actual: 0` (its reps input is
// `value={s.reps || ''}` and the ✓ button is not rep-gated), and tapping ✓ on a
// weight-only pending row in WorkoutLogEditor logs `reps_actual: null`. If such a
// phantom set was the HEAVIEST in the previous session for an exercise, it became
// that session's "top weight" on the previous side only, so the ↑/↓ progression
// arrow compared the current real top against a phantom previous top and could
// point the WRONG way (showing a regression on a lift that actually improved, or
// vice-versa) — a UI↔UI desync. Computing both sides through this single helper
// keeps the criteria identical so the arrow always compares like with like.
export function topSetByExercise(
  sets: Pick<ExerciseLogEntry, 'exercise_name' | 'weight_kg' | 'reps_actual' | 'skipped'>[] | null | undefined,
): Map<string, { weightKg: number; reps: number }> {
  const result = new Map<string, { weightKg: number; reps: number }>()
  for (const s of sets ?? []) {
    if (s.skipped || !s.weight_kg || !s.reps_actual) continue
    const existing = result.get(s.exercise_name)
    if (!existing || s.weight_kg > existing.weightKg) {
      result.set(s.exercise_name, { weightKg: s.weight_kg, reps: s.reps_actual })
    }
  }
  return result
}
