// Reproduces a partial-write + crash in the adaptive-nutrition path (`checkin:submit`).
//
// Submitting a weekly check-in recalculates the diet plan from the athlete's latest
// weigh-in. The new calorie target is `Math.max(1200, storedTarget + calories_delta)`.
// `diet_plans.calories_target` is the SAME reachable corruption surface that
// plan:getDiet / plan:recalculateMacros / plan:refineDietWithPrompt already defend
// (user-accessible SQLite, hand-edited / legacy / pre-sanitize rows — and SQLite being
// dynamically typed, an INTEGER NOT NULL cell can still hold non-numeric TEXT).
//
// That line read the cell verbatim (`(dietPlan.calories_target as number) + delta`), so
// a text value became a STRING concat ("corrupt" + 0 → "corrupt0" → Math.max coerces to
// NaN). newCalories went NaN, and the diet UPDATE bound NaN as NULL → the NOT NULL
// constraint threw — but only AFTER the weekly_checkins INSERT had already committed
// (the handler is not wrapped in a transaction). So the check-in recorded while the
// handler surfaced a raw DB error to the renderer (Check-In success screen has no error
// boundary) and the corrupt plan never healed. The ratio divisor two lines down already
// used `Number(…) || 0`; the fix mirrors that guard on the newCalories line, flooring a
// corrupt/non-finite target to MIN_CALORIE_TARGET.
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

import { registerCheckinHandlers } from '../../electron/ipc/checkinHandlers'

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
  registerCheckinHandlers(fakeIpc as any)
  return handlers
}

const mkMeal = (i: number) => ({ name: `Meal ${i}`, time: '12:00', calories: 500, protein_g: 40, carbs_g: 40, fat_g: 15, foods: [`food ${i}`] })

const checkinData = (userId: number) => ({
  user_id: userId,
  weight_kg: 84,
  training_adherence: 100,
  diet_adherence: 100,
  energy_level: 3,
  sleep_quality: 3,
  stress_level: 3,
})

describe('checkin:submit — tolerates a corrupt diet_plans.calories_target', () => {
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

  it('does not throw and heals the target when calories_target is non-numeric TEXT', () => {
    const meals = Array.from({ length: 3 }, (_, i) => mkMeal(i))
    // Hand-edited / corrupt row: a text value in the INTEGER calories_target cell.
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 'corrupt', 196, 200, 76, 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(meals)])
    // Precondition: the cell really is stored as text (SQLite dynamic typing).
    const pre = testDb.prepare("SELECT typeof(calories_target) AS t FROM diet_plans WHERE id=1").get([]) as { t: string }
    expect(pre.t).toBe('text')

    expect(() => handlers.get('checkin:submit')!({}, checkinData(USER))).not.toThrow()

    // The diet plan healed to a finite, floored target (not left corrupt, not NaN/NULL).
    const row = testDb.prepare('SELECT calories_target, carbs_g FROM diet_plans WHERE id=1').get([]) as { calories_target: number; carbs_g: number }
    expect(typeof row.calories_target).toBe('number')
    expect(Number.isFinite(row.calories_target)).toBe(true)
    expect(row.calories_target).toBeGreaterThanOrEqual(1200)
    expect(Number.isFinite(row.carbs_g)).toBe(true)

    // The check-in was recorded exactly once.
    const c = testDb.prepare('SELECT COUNT(*) AS c FROM weekly_checkins').get([]) as { c: number }
    expect(c.c).toBe(1)
  })

  it('leaves a valid calories_target on the normal adaptive path (identity)', () => {
    const meals = Array.from({ length: 3 }, (_, i) => mkMeal(i))
    testDb.prepare(
      `INSERT INTO diet_plans (id, user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase)
       VALUES (1, ?, 'Plan', 2400, 196, 200, 76, 3, ?, 'deficit')`
    ).run([USER, JSON.stringify(meals)])

    // On-track cut (adherence high, recovery neutral) → calories_delta 0, so the target
    // is unchanged; protein tracks the new 84 kg weigh-in.
    handlers.get('checkin:submit')!({}, checkinData(USER))

    const row = testDb.prepare('SELECT calories_target, protein_g FROM diet_plans WHERE id=1').get([]) as { calories_target: number; protein_g: number }
    expect(row.calories_target).toBe(2400)
    expect(row.protein_g).toBe(Math.round(84 * 2.3))
  })
})
