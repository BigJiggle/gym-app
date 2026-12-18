// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, act, fireEvent, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUserStore } from '../../src/store/userStore'
import { usePlanStore } from '../../src/store/planStore'
import { useSettingsStore } from '../../src/store/settingsStore'
import CheckIn from '../../src/pages/CheckIn'

// The last check-in the DB holds (weight 84 kg). The profile weight is a
// DIFFERENT value (85 kg) so we can tell which one the field prefilled from.
const PRIOR = {
  id: 7, user_id: 1, week_number: 3, weight_kg: 84, check_in_date: '2026-08-01',
  waist_cm: null, chest_cm: null, hip_cm: null, arm_cm: null, thigh_cm: null,
  training_adherence: 90, diet_adherence: 90, energy_level: 3, sleep_quality: 3, stress_level: 2,
  notes: null, schedule_type: 'day', interval_days: 7,
  adjustments: { notes: ['ok'], calories_delta: 0, cardio_change: 'no change', training_volume_change: 'no change' },
}

beforeEach(() => {
  localStorage.clear()
  ;(window as unknown as { api: unknown }).api = {
    getNextCheckinDate: vi.fn().mockResolvedValue(null), // unlocked → OPEN form
    getCheckinHistory: vi.fn().mockResolvedValue([PRIOR]),
    getLatestCheckin: vi.fn().mockResolvedValue(PRIOR),
    getWorkoutHistory: vi.fn().mockResolvedValue([]),
    getTrainingPlan: vi.fn().mockResolvedValue(null),
    getDietPlan: vi.fn().mockResolvedValue(null),
    getMealCompletions: vi.fn().mockResolvedValue([]),
  }
  useUserStore.setState({
    user: { id: 1, name: 'Test', weight_kg: 85, sex: 'male', height_cm: 180, age: 30,
      goal: 'cut', training_frequency: 4 } as never,
    shows: [],
  } as never)
  // Empty store at mount — simulates the app being reloaded directly on /checkin
  // before any page has loaded check-in data, so the prefill useState initializer
  // can only see the profile weight.
  usePlanStore.setState({
    trainingPlan: null, dietPlan: null,
    latestCheckin: null, checkinHistory: [],
    mealCompletions: [], workoutHistory: [],
  } as never)
  useSettingsStore.setState({ settings: { units: 'metric' } } as never)
})

afterEach(() => cleanup())

describe('CheckIn open-form weight prefill syncs with the loaded last check-in', () => {
  it('shows the last check-in weight (not the profile weight) once history loads after mount', async () => {
    render(<MemoryRouter><CheckIn /></MemoryRouter>)
    // Flush mount effects → getNextCheckinDate (unlock) + loadCheckinHistory
    // (populates latestCheckin from the mocked api).
    await act(async () => {})

    const weightInput = screen.getByPlaceholderText('84.0') as HTMLInputElement
    // Before the fix the field kept its mount-time value "85" (profile weight)
    // even though latestCheckin (84 kg) loaded afterward and the "Pre-filled from
    // Week N" caption claims it — a DB↔UI mismatch. It must now read "84".
    expect(weightInput.value).toBe('84')
  })

  it('does not clobber a value the user has typed when a newer check-in arrives', async () => {
    render(<MemoryRouter><CheckIn /></MemoryRouter>)
    await act(async () => {})

    const weightInput = screen.getByPlaceholderText('84.0') as HTMLInputElement
    // User overrides the prefill with today's weigh-in.
    fireEvent.change(weightInput, { target: { value: '90' } })
    expect(weightInput.value).toBe('90')

    // A missed "since last" slot gets filled elsewhere → a newer-dated check-in
    // becomes latestCheckin. The sync effect must NOT overwrite the typed value.
    await act(async () => {
      usePlanStore.setState({ latestCheckin: { ...PRIOR, id: 8, weight_kg: 83, check_in_date: '2026-08-08' } } as never)
    })
    expect(weightInput.value).toBe('90')
  })
})
