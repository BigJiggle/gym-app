import { describe, it, expect } from 'vitest'
import { topSetByExercise } from '../../src/utils/topSetByExercise'
import type { ExerciseLogEntry } from '../../src/types'

function set(partial: Partial<ExerciseLogEntry>): ExerciseLogEntry {
  return {
    id: 1,
    workout_log_id: 1,
    exercise_name: 'Bench',
    set_number: 1,
    reps_prescribed: null,
    reps_actual: 5,
    weight_kg: 100,
    rir_actual: null,
    skipped: false,
    notes: null,
    ...partial,
  }
}

describe('topSetByExercise', () => {
  it('returns the heaviest real working set per exercise', () => {
    const sets = [
      set({ exercise_name: 'Bench', weight_kg: 100, reps_actual: 5 }),
      set({ exercise_name: 'Bench', weight_kg: 110, reps_actual: 3 }),
      set({ exercise_name: 'Squat', weight_kg: 140, reps_actual: 5 }),
    ]
    const map = topSetByExercise(sets)
    expect(map.get('Bench')).toEqual({ weightKg: 110, reps: 3 })
    expect(map.get('Squat')).toEqual({ weightKg: 140, reps: 5 })
  })

  it('EXCLUDES a heavier phantom set with reps_actual === null (weight-only log)', () => {
    // Regression guard: the history-list progression arrow previously folded a
    // weight-only previous-session set into the "top weight", flipping the arrow.
    const sets = [
      set({ exercise_name: 'Bench', weight_kg: 100, reps_actual: 5 }),
      set({ exercise_name: 'Bench', weight_kg: 120, reps_actual: null }),
    ]
    const map = topSetByExercise(sets)
    // The 120 phantom must NOT win — the real top is the 100 × 5 set.
    expect(map.get('Bench')).toEqual({ weightKg: 100, reps: 5 })
  })

  it('EXCLUDES a heavier phantom set with reps_actual === 0 (reps cleared in live session)', () => {
    const sets = [
      set({ exercise_name: 'Bench', weight_kg: 100, reps_actual: 5 }),
      set({ exercise_name: 'Bench', weight_kg: 125, reps_actual: 0 }),
    ]
    const map = topSetByExercise(sets)
    expect(map.get('Bench')).toEqual({ weightKg: 100, reps: 5 })
  })

  it('excludes skipped sets and sets with no/zero weight', () => {
    const sets = [
      set({ exercise_name: 'Bench', weight_kg: 150, reps_actual: 5, skipped: true }),
      set({ exercise_name: 'Bench', weight_kg: null, reps_actual: 5 }),
      set({ exercise_name: 'Bench', weight_kg: 0, reps_actual: 5 }),
      set({ exercise_name: 'Bench', weight_kg: 90, reps_actual: 8 }),
    ]
    const map = topSetByExercise(sets)
    expect(map.get('Bench')).toEqual({ weightKg: 90, reps: 8 })
  })

  it('returns an empty map for null/undefined/empty input', () => {
    expect(topSetByExercise(null).size).toBe(0)
    expect(topSetByExercise(undefined).size).toBe(0)
    expect(topSetByExercise([]).size).toBe(0)
  })
})
