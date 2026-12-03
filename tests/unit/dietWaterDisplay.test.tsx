// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, act } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUserStore } from '../../src/store/userStore'
import { usePlanStore } from '../../src/store/planStore'
import { useSettingsStore } from '../../src/store/settingsStore'
import Diet from '../../src/pages/Diet'

// The Diet "Water Intake" tracker shows a whole-glass count (for its tap UI) next
// to the exact ml. It shares the `water_ml_<date>` localStorage key with the
// Dashboard water widget, whose oz quick-adds persist non-250 multiples
// (237/355/473/946 ml). The ml label used to be derived as `glasses * 250`, so an
// 8 oz (237 ml) Dashboard entry rendered on the Diet screen as "1 glass · 250ml" —
// a displayed value that disagreed with both storage and the Dashboard readout
// (a DB↔UI desync). It must show the TRUE stored ml.

const todayStr = new Date().toLocaleDateString('en-CA')

function meal(name: string) {
  return {
    name,
    time: '12:00',
    calories: 500,
    protein_g: 40,
    carbs_g: 50,
    fat_g: 15,
    foods: ['Chicken Breast (150g)', 'White Rice (100g cooked)'],
  }
}
const PLAN = {
  id: 10, user_id: 1, name: 'Deficit Nutrition Plan', calories_target: 3000,
  protein_g: 240, carbs_g: 300, fat_g: 90, meal_count: 4,
  meals: Array.from({ length: 4 }, (_, i) => meal(`Meal ${i + 1}`)), phase: 'deficit',
}

beforeEach(() => {
  localStorage.clear()
  const api: Record<string, ReturnType<typeof vi.fn>> = {
    getDietPlan: vi.fn().mockResolvedValue(PLAN),
    getMealCompletions: vi.fn().mockResolvedValue([]),
  }
  ;(window as unknown as { api: unknown }).api = new Proxy(api, {
    get(target, prop: string) {
      if (prop in target) return target[prop]
      return (target[prop] = vi.fn().mockResolvedValue(null))
    },
  })
  useUserStore.setState({
    user: {
      id: 1, name: 'Test', weight_kg: 85, sex: 'male', height_cm: 180, age: 30,
      goal: 'cut', training_frequency: 4, meal_count: 4, snack_count: 0,
    } as never,
    shows: [],
  } as never)
  usePlanStore.setState({
    trainingPlan: null, dietPlan: PLAN,
    latestCheckin: null, checkinHistory: [],
    mealCompletions: [], workoutHistory: [],
  } as never)
  useSettingsStore.setState({ settings: { units: 'metric' } } as never)
})

afterEach(() => cleanup())

describe('Diet water tracker displays the true stored ml', () => {
  it('shows 237ml (an 8 oz Dashboard entry), not a glass-rounded 250ml', async () => {
    // As if the user tapped "8oz" on the Dashboard water widget.
    localStorage.setItem(`water_ml_${todayStr}`, '237')

    const { container } = render(<MemoryRouter><Diet /></MemoryRouter>)
    await act(async () => {}) // flush mount effects

    const text = container.textContent ?? ''
    // The ml label must reflect what is actually stored…
    expect(text).toContain('237ml')
    // …and must NOT show the old quantized value that disagreed with storage.
    expect(text).not.toContain('250ml')
  })
})
