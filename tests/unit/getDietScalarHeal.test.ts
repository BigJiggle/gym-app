// Reproduces a DB↔UI desync in the diet READ seam (`plan:getDiet`).
//
// `plan:getDiet` already heals the `diet_plans.meals` cell through `normalizeMeals`
// (its own contract documents that cell as a reachable corruption surface:
// "SQLite is dynamically typed and the DB file is user-accessible, so a corrupt /
// hand-edited / legacy cell can hold non-JSON text"). But it returned the SCALAR
// columns — `calories_target`, `protein_g`, `carbs_g`, `fat_g` — straight from the
// row, unsanitized. They are `INTEGER NOT NULL`, so NULL is blocked, but 0, a
// negative, or (SQLite being dynamically typed) a non-numeric text value can all be
// present in a corrupt / hand-edited / legacy row — and a pre-existing 0 row is
// exactly the case the engine's own `sanitizeCalorieTarget` / `sanitizeMacroGrams`
// comments call out ("any pre-existing 0 row makes (protein_g*4)/calories === Infinity").
//
// The renderer consumes these verbatim: the Diet page's Calories/Protein/Carbs/Fat
// StatCards render `calories_target` / `protein_g` etc. directly, so a 0 row shows
// "0 kcal" / "0 g" while the (already-healed) meal cards below show real food — and a
// non-numeric text row renders literal "NaN"/the raw string. The weekly-target and
// macro-% math all guard their divisors, so there's no crash, but the header totals
// disagree with the meals on the same screen (a value-shown-doesn't-match-what's-stored
// desync, the class the targetWeight / calcBMR / normalizeMeals fixes were built for).
//
// Fix: sanitize the scalars at the read seam through the SAME helpers the write paths
// already use (`sanitizeCalorieTarget` / `sanitizeMacroGrams`), falling back to the
// healed meals' summed values — mirroring `normalizeMeals` right beside them. Identity
// for any valid in-range plan.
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

vi.mock('../../electron/services/claudeService', () => ({
  refineDietPlan: vi.fn(),
  generateDietWithClaude: vi.fn(),
  generateWorkoutWithClaude: vi.fn(),
  refineWorkoutWithClaude: vi.fn(),
  processAIRequest: vi.fn(),
  refineWorkoutForSafety: vi.fn(),
}))

import { registerPlanHandlers } from '../../electron/ipc/planHandlers'
import { MIN_CALORIE_TARGET } from '../../electron/services/nutritionEngine'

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

const mkMeal = (i: number) => ({ name: `Meal ${i}`, time: '12:00', calories: 700, protein_g: 55, carbs_g: 70, fat_g: 20, foods: [`food ${i}`] })
const MEALS = Array.from({ length: 3 }, (_, i) => mkMeal(i))
// Summed over 3 meals: calories 2100, protein 165, carbs 210, fat 60.
const SUM = { cal: 2100, pro: 165, carb: 210, fat: 60 }

describe('plan:getDiet — heals corrupt/legacy scalar macro fields at the read seam', () => {
  let handlers: Map<string, Handler>
  const USER = 1

  beforeEach(() => {
    testDb = buildDb()
    testDb.prepare(
      `INSERT INTO users (id, name, age, sex, height_cm, weight_kg, goal, meal_count)
       VALUES (?, 'Test', 30, 'male', 180, 85, 'cut', 3)`
    ).run([USER])
    handlers = collectHandlers()
  })

  it('heals a pre-existing 0 scalar row from the (healed) meals so totals match the cards', () => {
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 0, 0, 0, 0, 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(MEALS)])

    const plan = handlers.get('plan:getDiet')!({}, USER) as any
    // Must never surface a 0 / sub-floor target to the renderer.
    expect(plan.calories_target).toBeGreaterThanOrEqual(MIN_CALORIE_TARGET)
    // Falls back to the real summed macros from the healed meals.
    expect(plan.calories_target).toBe(SUM.cal)
    expect(plan.protein_g).toBe(SUM.pro)
    expect(plan.carbs_g).toBe(SUM.carb)
    expect(plan.fat_g).toBe(SUM.fat)
  })

  it('heals a non-numeric-text scalar (SQLite dynamic typing) instead of surfacing NaN', () => {
    // INTEGER affinity keeps a non-numeric literal as TEXT, so a hand-edited cell
    // can read back as 'abc'. Verbatim it would render NaN / the raw string.
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 'abc', 'xx', 'yy', 'zz', 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(MEALS)])

    const plan = handlers.get('plan:getDiet')!({}, USER) as any
    expect(Number.isFinite(plan.calories_target)).toBe(true)
    expect(Number.isFinite(plan.protein_g)).toBe(true)
    expect(Number.isFinite(plan.carbs_g)).toBe(true)
    expect(Number.isFinite(plan.fat_g)).toBe(true)
    expect(plan.calories_target).toBe(SUM.cal)
    expect(plan.protein_g).toBe(SUM.pro)
  })

  it('heals a negative scalar', () => {
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', -500, -10, 210, 60, 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(MEALS)])

    const plan = handlers.get('plan:getDiet')!({}, USER) as any
    expect(plan.calories_target).toBe(SUM.cal)     // -500 → summed 2100
    expect(plan.protein_g).toBe(SUM.pro)           // -10 → summed 165
    expect(plan.carbs_g).toBe(210)                 // valid → unchanged
    expect(plan.fat_g).toBe(60)                    // valid → unchanged
  })

  it('is a shape-preserving no-op for a valid in-range plan', () => {
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 2400, 196, 200, 76, 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(MEALS)])

    const plan = handlers.get('plan:getDiet')!({}, USER) as any
    expect(plan.calories_target).toBe(2400)
    expect(plan.protein_g).toBe(196)
    expect(plan.carbs_g).toBe(200)
    expect(plan.fat_g).toBe(76)
    expect(Array.isArray(plan.meals)).toBe(true)
    expect(plan.meals).toHaveLength(3)
    expect(plan.meals[0].name).toBe('Meal 0')
  })

  it('returns null when there is no diet plan (unchanged)', () => {
    expect(handlers.get('plan:getDiet')!({}, USER)).toBeNull()
  })
})
