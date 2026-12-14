// Reproduces a DB↔UI desync in the training READ seam (`plan:getTraining`).
//
// `plan:getTraining` already heals the `training_sessions.exercises` cell through
// `normalizeExercises` (a documented corruption surface: "SQLite is dynamically
// typed and the DB file is user-accessible"). But it returned the scalar
// `training_plans.weeks_total` column straight from the row, unsanitized — the one
// part of the training read seam left unhealed.
//
// `weeks_total` is `INTEGER NOT NULL` (so NULL is blocked), but SQLite's dynamic
// typing + the user-accessible DB file mean a corrupt / hand-edited / legacy row
// (one predating the clampWeeksTotal write guard) can hold 0, a negative, or a
// non-numeric text value. The Training tab renders it verbatim on the Duration card
// ("{weeks_total} weeks") while the prep-% readout uses `weeks_total || 20`, so a bad
// scalar makes the two disagree on the same screen — a value-shown-doesn't-match
// desync on what the engine comments call the app's single most important prep
// metric (the same class the getDiet scalar / normalizeMeals / weeks_total write-path
// clamps were built for).
//
// Fix: sanitize the scalar at the read seam through the SAME helper the write paths
// use (`clampWeeksTotal`), falling back to the stored originating weeks-out
// (`computeWeeksTotal(generated_at_weeks_out)`) — mirroring normalizeExercises beside
// it. Identity for any valid in-range plan.
//
// Exercises the REAL handler against an in-memory node-sqlite3-wasm database.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Database } from 'node-sqlite3-wasm'
import { SCHEMA_SQL, MIGRATIONS } from '../../electron/database/schema'
import { WEEKS_TOTAL_MAX, WEEKS_TOTAL_DEFAULT } from '../../electron/services/trainingEngine'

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

const EXERCISES = JSON.stringify([
  { name: 'Barbell Bench Press', sets: 4, reps: '8-12', rir: 2 },
])

function insertPlan(weeksTotal: unknown, generatedAtWeeksOut: number | null): void {
  testDb.prepare(
    `INSERT INTO training_plans (id, user_id, name, weeks_total, phase, generated_at_weeks_out)
     VALUES (1, 1, 'Plan', ?, 'hypertrophy', ?)`
  ).run([weeksTotal as any, generatedAtWeeksOut])
  testDb.prepare(
    `INSERT INTO training_sessions (plan_id, week_number, day_of_week, session_name, exercises)
     VALUES (1, 1, 1, 'Push', ?)`
  ).run([EXERCISES])
}

describe('plan:getTraining — heals corrupt/legacy weeks_total at the read seam', () => {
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

  it('heals a pre-existing 0 weeks_total to the stored originating weeks-out', () => {
    // Plan was generated 12 weeks out, so the healed value must be 12 — matching what
    // the write path (computeWeeksTotal) would have stored.
    insertPlan(0, 12)
    const plan = handlers.get('plan:getTraining')!({}, USER) as any
    expect(plan.weeks_total).toBe(12)
  })

  it('heals a non-numeric-text weeks_total (SQLite dynamic typing) instead of surfacing NaN', () => {
    // INTEGER affinity keeps a non-numeric literal as TEXT, so a hand-edited cell can
    // read back as 'abc'. Verbatim it would render "NaN weeks" / the raw string.
    insertPlan('abc', 10)
    const plan = handlers.get('plan:getTraining')!({}, USER) as any
    expect(Number.isFinite(plan.weeks_total)).toBe(true)
    expect(plan.weeks_total).toBe(10)
  })

  it('heals a negative weeks_total, falling back to the default when no originating weeks-out is stored', () => {
    // generated_at_weeks_out NULL (legacy / pre-migration) → computeWeeksTotal default.
    insertPlan(-5, null)
    const plan = handlers.get('plan:getTraining')!({}, USER) as any
    expect(plan.weeks_total).toBe(WEEKS_TOTAL_DEFAULT)
  })

  it('is a shape-preserving no-op for a valid in-range plan', () => {
    insertPlan(8, 8)
    const plan = handlers.get('plan:getTraining')!({}, USER) as any
    expect(plan.weeks_total).toBe(8)
    expect(Array.isArray(plan.sessions)).toBe(true)
    expect(plan.sessions).toHaveLength(1)
    expect(plan.sessions[0].exercises[0].name).toBe('Barbell Bench Press')
  })

  it('clamps an absurdly large weeks_total down to the engine max', () => {
    insertPlan(999, 999)
    const plan = handlers.get('plan:getTraining')!({}, USER) as any
    expect(plan.weeks_total).toBe(WEEKS_TOTAL_MAX)
  })

  it('returns null when there is no training plan (unchanged)', () => {
    expect(handlers.get('plan:getTraining')!({}, USER)).toBeNull()
  })
})
