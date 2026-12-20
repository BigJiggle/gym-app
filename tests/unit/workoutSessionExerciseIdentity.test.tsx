// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { buildInitialStates } from '../../src/pages/Training/WorkoutSession'
import type { TrainingSession } from '../../src/types'

// WorkoutSession builds its per-exercise live state and renders its ExerciseCards
// keyed by POSITION, not by exercise name. Two exercises in one session can share a
// name: the read seam `normalizeExercises` assigns the fallback name 'Exercise' to
// every entry with a missing / blank / non-string name, and the AI refine paths
// persist model sessions verbatim (validating only the array LENGTH, never per-entry
// uniqueness). So a hand-edited/corrupt `training_sessions.exercises` cell or an AI
// that emits the same lift twice yields ≥2 exercises with an identical name.
//
// The previous name-keyed Map collapsed same-named exercises into ONE entry: the
// duplicate's logged sets were silently dropped on completion, both ExerciseCards
// shared a single state object (editing one edited the other), and React received a
// duplicate `key`. buildInitialStates must therefore produce exactly one INDEPENDENT
// state per exercise position regardless of name.
describe('WorkoutSession exercise identity (positional, not name-keyed)', () => {
  function session(exercises: TrainingSession['exercises']): TrainingSession {
    return { day_of_week: 1, session_name: 'Test', exercises }
  }

  it('builds one independent state per exercise even when names are identical', () => {
    // Two distinct exercises both coerced to the 'Exercise' fallback name (the exact
    // output of normalizeExercises for name-less entries), plus a third real one.
    const s = session([
      { name: 'Exercise', sets: 3, reps: '8-12', rir: 2 },
      { name: 'Exercise', sets: 2, reps: '10', rir: 1 },
      { name: 'Barbell Squat', sets: 4, reps: '6-10', rir: 2 },
    ])
    const states = buildInitialStates(s)

    // One state per exercise position — the name collision must NOT collapse them.
    expect(states).toHaveLength(3)
    // Each carries its own clamped set count from its OWN exercise, not a shared one.
    expect(states[0].sets).toHaveLength(3)
    expect(states[1].sets).toHaveLength(2)
    expect(states[2].sets).toHaveLength(4)
    // The two 'Exercise' states are independent objects (mutating one can't leak).
    expect(states[0]).not.toBe(states[1])
    states[0].sets[0].done = true
    expect(states[1].sets[0].done).toBe(false)
  })

  it('also keeps genuinely duplicated named exercises separate (AI emits the same lift twice)', () => {
    const s = session([
      { name: 'Barbell Bench Press', sets: 4, reps: '4-6', rir: 1 },
      { name: 'Barbell Bench Press', sets: 2, reps: '12-15', rir: 2 },
    ])
    const states = buildInitialStates(s)
    expect(states).toHaveLength(2)
    expect(states[0].sets).toHaveLength(4)
    expect(states[1].sets).toHaveLength(2)
  })

  it('seeds each position with its own clamp (corrupt/huge set count does not OOM or vanish)', () => {
    const s = session([
      { name: 'A', sets: 999999, reps: '8', rir: 2 },  // clamps to 20
      { name: 'A', sets: -3, reps: '8', rir: 2 },       // clamps to 1
    ])
    const states = buildInitialStates(s)
    expect(states).toHaveLength(2)
    expect(states[0].sets).toHaveLength(20)
    expect(states[1].sets).toHaveLength(1)
  })
})
