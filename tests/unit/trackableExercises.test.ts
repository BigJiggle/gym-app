import { describe, it, expect } from 'vitest'
import { computeTrackableExercises, computeExerciseProgression } from '../../src/pages/Training/WorkoutStats'
import type { WorkoutLog, ExerciseLogEntry } from '../../src/types'

// Build a completed workout log with a single weighted+repped set for `exercise`.
let nextId = 1
function log(date: string, exercise: string, weightKg = 100, reps = 5): WorkoutLog {
  const set: ExerciseLogEntry = {
    id: nextId++,
    workout_log_id: nextId,
    exercise_name: exercise,
    set_number: 1,
    reps_prescribed: '5',
    reps_actual: reps,
    weight_kg: weightKg,
    rir_actual: 2,
    skipped: false,
    notes: null,
  }
  return {
    id: nextId++,
    user_id: 1,
    session_id: 1,
    date,
    status: 'completed',
    started_at: `${date}T10:00:00`,
    ended_at: `${date}T11:00:00`,
    notes: null,
    sets: [set],
  }
}

describe('computeTrackableExercises — dropdown matches what the chart can draw', () => {
  // The Lift Progression chart groups points BY DATE, so eligibility must count
  // distinct dates. Two completed sessions of the same exercise on the SAME day
  // (reachable via "↺ Redo") are two logs but a single progression point.
  it('does NOT list an exercise trained twice on the SAME day (only 1 progression point)', () => {
    const history = [log('2026-03-01', 'Bench Press'), log('2026-03-01', 'Bench Press', 105)]
    // The chart can only plot one point for that single date:
    expect(computeExerciseProgression(history, 'Bench Press')).toHaveLength(1)
    // So the dropdown must not advertise it (prior log-count logic listed it → the
    // user selected it and saw "Log at least 2 sessions..." — a dead dropdown entry).
    expect(computeTrackableExercises(history)).toEqual([])
  })

  it('lists an exercise trained on TWO distinct days (2 progression points)', () => {
    const history = [log('2026-03-01', 'Squat'), log('2026-03-03', 'Squat', 110)]
    expect(computeExerciseProgression(history, 'Squat')).toHaveLength(2)
    expect(computeTrackableExercises(history)).toEqual(['Squat'])
  })

  it('invariant: every trackable exercise yields >= 2 chartable progression points', () => {
    const history = [
      log('2026-03-01', 'Bench Press'),
      log('2026-03-01', 'Bench Press', 105), // same-day redo — must not qualify
      log('2026-03-02', 'Deadlift'),
      log('2026-03-05', 'Deadlift', 140),     // two distinct days — qualifies
      log('2026-03-02', 'Row'),               // single day only — must not qualify
    ]
    const trackable = computeTrackableExercises(history)
    expect(trackable).toEqual(['Deadlift'])
    for (const ex of trackable) {
      expect(computeExerciseProgression(history, ex).length).toBeGreaterThanOrEqual(2)
    }
  })

  it('ignores skipped / weightless / rep-less sets when counting dates', () => {
    const history = [
      log('2026-03-01', 'Curl', 0, 10),  // no weight → not a data point
      log('2026-03-02', 'Curl', 20, 0),  // no reps → not a data point
      log('2026-03-03', 'Curl', 20, 10), // real → 1 date only
    ]
    expect(computeTrackableExercises(history)).toEqual([])
    expect(computeExerciseProgression(history, 'Curl')).toHaveLength(1)
  })
})
