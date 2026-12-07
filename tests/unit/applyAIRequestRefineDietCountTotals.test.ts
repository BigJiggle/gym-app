// Reproduces a reachable DB↔UI desync in the AI Assistant diet-refine path:
// `plan:applyAIRequest` with a request Claude classifies as `refine_diet` (the
// handler the Diet page's "AI refine" button actually invokes).
//
// refineDietPlan() only swaps foods and keeps each meal's own macros authoritative,
// but it is NOT forced to keep the meal COUNT — the handler explicitly anticipates a
// different count and already persists the new meal_count + clears orphaned
// completions. It did NOT, however, update the plan-level calories_target / protein_g /
// carbs_g / fat_g columns. Those were generated for the OLD meal set, so when a refine
// returns a different number of meals the stored totals no longer match the sum of the
// new meals: the Diet page header ("X kcal", "Yg protein") then shows the old totals
// beside a smaller/larger plate — a value-shown-doesn't-match-what's-stored desync.
//
// Fix: when the refine changes the meal count, recompute the plan-level totals from the
// (authoritative) refined meals so header == meals sum. The common same-count food-swap
// is left byte-identical.
//
// Exercises the REAL handler against an in-memory node-sqlite3-wasm database.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Database } from 'node-sqlite3-wasm'
import { SCHEMA_SQL, MIGRATIONS } from '../../electron/database/schema'

let testDb: Database
vi.mock('../../electron/database/db', () => ({
  getDb: () => testDb,
  namedParams: (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [`@${k}`, v ?? null])),
}))

const refineDietPlanMock = vi.fn()
const processAIRequestMock = vi.fn()
vi.mock('../../electron/services/claudeService', () => ({
  refineDietPlan: (...args: unknown[]) => refineDietPlanMock(...args),
  processAIRequest: (...args: unknown[]) => processAIRequestMock(...args),
  generateDietWithClaude: vi.fn(),
  generateWorkoutWithClaude: vi.fn(),
  refineWorkoutWithClaude: vi.fn(),
  refineWorkoutForSafety: vi.fn(),
}))

import { registerPlanHandlers } from '../../electron/ipc/planHandlers'

type Handler = (event: unknown, ...args: any[]) => any

function buildDb(): Database {
  const db = new Database(':memory:')
  const run = (sql: string) => {
    for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) db.prepare(stmt).run([])
  }
  run(SCHEMA_SQL)
  for (const m of MIGRATIONS) run(m.sql)
  return db
}

function collectHandlers(): Map<string, Handler> {
  const handlers = new Map<string, Handler>()
  const fakeIpc = { handle: (channel: string, fn: Handler) => handlers.set(channel, fn) }
  registerPlanHandlers(fakeIpc as any)
  return handlers
}

const mkMeal = (i: number) => ({
  name: `Meal ${i}`, time: '12:00', calories: 600, protein_g: 48, carbs_g: 48, fat_g: 18, foods: [`food ${i}`],
})

describe('plan:applyAIRequest (refine_diet) — plan totals stay consistent with meals when the count changes', () => {
  let handlers: Map<string, Handler>
  const USER = 1

  beforeEach(() => {
    testDb = buildDb()
    refineDietPlanMock.mockReset()
    processAIRequestMock.mockReset()
    testDb.prepare(
      `INSERT INTO users (id, name, age, sex, height_cm, weight_kg, goal, meal_count)
       VALUES (?, 'Test', 30, 'male', 180, 85, 'cut', 5)`
    ).run([USER])
    // 5 meals × 600 kcal / 48p / 48c / 18f → plan totals 3000 / 240 / 240 / 90.
    const meals5 = Array.from({ length: 5 }, (_, i) => mkMeal(i))
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 3000, 240, 240, 90, 5, ?, 'deficit')`
    ).run([USER, JSON.stringify(meals5)])
    testDb.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('claude_api_key', 'test-key')`).run([])
    processAIRequestMock.mockResolvedValue({ action: 'refine_diet', message: 'Reduced to 3 meals.' })
  })

  it('recomputes calories_target + macros from the refined meals when the count shrinks', async () => {
    handlers = collectHandlers()
    // Model returns FEWER meals (3), keeping each meal's macros identical — the
    // behavior refineDietPlan instructs. New meals sum to 1800 / 144 / 144 / 54.
    refineDietPlanMock.mockResolvedValue({
      meals: Array.from({ length: 3 }, (_, i) => mkMeal(i)),
    })

    const res = await handlers.get('plan:applyAIRequest')!({}, USER, 'give me 3 meals instead of 5', 'diet')
    expect((res as any).action).toBe('update')

    const row = testDb.prepare('SELECT calories_target, protein_g, carbs_g, fat_g, meal_count, meals FROM diet_plans WHERE id=1')
      .get([]) as { calories_target: number; protein_g: number; carbs_g: number; fat_g: number; meal_count: number; meals: string }
    const stored = JSON.parse(row.meals) as Array<{ calories: number; protein_g: number; carbs_g: number; fat_g: number }>

    // Meals shrank to 3.
    expect(row.meal_count).toBe(3)
    expect(stored.length).toBe(3)

    // The header totals must match the sum of the stored meals — not the stale 5-meal
    // totals. This is the assertion that fails before the fix (totals stay 3000/240/...).
    const calSum = stored.reduce((s, m) => s + m.calories, 0)
    const proSum = stored.reduce((s, m) => s + m.protein_g, 0)
    const carbSum = stored.reduce((s, m) => s + m.carbs_g, 0)
    const fatSum = stored.reduce((s, m) => s + m.fat_g, 0)
    expect(row.calories_target).toBe(calSum)   // 1800, was 3000
    expect(row.protein_g).toBe(proSum)         // 144, was 240
    expect(row.carbs_g).toBe(carbSum)          // 144, was 240
    expect(row.fat_g).toBe(fatSum)             // 54, was 90
  })

  it('leaves the plan totals untouched for a same-count food swap', async () => {
    handlers = collectHandlers()
    // Same count (5), same per-meal macros, only foods differ — the common case.
    refineDietPlanMock.mockResolvedValue({
      meals: Array.from({ length: 5 }, (_, i) => ({ ...mkMeal(i), foods: [`swapped ${i}`] })),
    })

    const res = await handlers.get('plan:applyAIRequest')!({}, USER, 'swap my chicken for salmon', 'diet')
    expect((res as any).action).toBe('update')

    const row = testDb.prepare('SELECT calories_target, protein_g, carbs_g, fat_g, meal_count FROM diet_plans WHERE id=1')
      .get([]) as { calories_target: number; protein_g: number; carbs_g: number; fat_g: number; meal_count: number }
    // Totals unchanged (byte-identical to before the fix for the common path).
    expect(row.meal_count).toBe(5)
    expect(row.calories_target).toBe(3000)
    expect(row.protein_g).toBe(240)
    expect(row.carbs_g).toBe(240)
    expect(row.fat_g).toBe(90)
  })
})
