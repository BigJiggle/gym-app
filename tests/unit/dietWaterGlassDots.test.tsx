// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { render, cleanup, act, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useUserStore } from '../../src/store/userStore'
import { usePlanStore } from '../../src/store/planStore'
import { useSettingsStore } from '../../src/store/settingsStore'
import Diet from '../../src/pages/Diet'

// The Diet "Water Intake" tracker renders a row of whole-glass dots. Each dot i
// (0-indexed) carries the tooltip `Set to ${i+1} glass…` — the control's stated
// contract: clicking dot i sets the day's glass count to exactly i+1. The EMPTY
// dot branch honored that (`i + 1 - waterGlasses` → new count = i+1), but the
// FILLED dot branch used `-(waterGlasses - i)` → new count = i, i.e. one glass
// FEWER than the label promises. So a user at 7 glasses who clicks the 5th dot
// ("Set to 5 glasses") to correct their log landed on 4 glasses, and the shared
// `water_ml_<date>` key (read by the Dashboard water widget) was written 250 ml
// low — a direct value-shown-doesn't-match-what's-stored defect on a user action.
//
// These tests pin the fixed behavior: clicking ANY dot stores exactly its labeled
// glass count. The first case (reducing by clicking a lower filled dot) FAILS
// against the old off-by-one branch.

const todayStr = new Date().toLocaleDateString('en-CA')
const ML_PER_GLASS = 250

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

async function renderDiet() {
  const utils = render(<MemoryRouter><Diet /></MemoryRouter>)
  await act(async () => {}) // flush mount effects
  return utils
}

describe('Diet water glass dots set exactly the labeled glass count', () => {
  it('clicking a lower FILLED dot sets the count the tooltip promises (not one fewer)', async () => {
    // 7 glasses already logged.
    localStorage.setItem(`water_ml_${todayStr}`, String(7 * ML_PER_GLASS))
    const { container } = await renderDiet()

    // Dot index 4 → tooltip "Set to 5 glasses"; it is filled (4 < 7).
    const dot = container.querySelector('[title="Set to 5 glasses"]') as HTMLButtonElement
    expect(dot).toBeTruthy()
    await act(async () => { fireEvent.click(dot) })

    // The user asked to set 5 glasses → 1250 ml must be stored, NOT 1000 ml (4).
    expect(localStorage.getItem(`water_ml_${todayStr}`)).toBe(String(5 * ML_PER_GLASS))
  })

  it('clicking an EMPTY dot fills up to exactly that glass (unchanged)', async () => {
    localStorage.setItem(`water_ml_${todayStr}`, String(2 * ML_PER_GLASS))
    const { container } = await renderDiet()

    // Dot index 5 → tooltip "Set to 6 glasses"; it is empty (5 >= 2).
    const dot = container.querySelector('[title="Set to 6 glasses"]') as HTMLButtonElement
    expect(dot).toBeTruthy()
    await act(async () => { fireEvent.click(dot) })

    expect(localStorage.getItem(`water_ml_${todayStr}`)).toBe(String(6 * ML_PER_GLASS))
  })

  it('clicking the current top filled dot is a no-op (stays at its label)', async () => {
    localStorage.setItem(`water_ml_${todayStr}`, String(5 * ML_PER_GLASS))
    const { container } = await renderDiet()

    // Dot index 4 → tooltip "Set to 5 glasses"; already at 5, so it must stay 5.
    const dot = container.querySelector('[title="Set to 5 glasses"]') as HTMLButtonElement
    expect(dot).toBeTruthy()
    await act(async () => { fireEvent.click(dot) })

    expect(localStorage.getItem(`water_ml_${todayStr}`)).toBe(String(5 * ML_PER_GLASS))
  })
})
