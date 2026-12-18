// Reproduces a backend crash in the AI Assistant settings-apply path
// (`plan:applyAIRequest`, action `update`).
//
// `settingChanges` is UNTRUSTED LLM output. The handler already defends it against
// hallucinated column names, non-finite `maxSetsOverride`, malformed JSON arrays,
// and out-of-range numeric values — but it wrote the three columns that carry a DB
// CHECK constraint (`goal`, `equipment_access`, `activity_level`) straight into a
// raw UPDATE with no enum validation.
//
// Three of the ALLOWED settingChanges columns are constrained in the schema:
//   goal             IN ('cut','maintain','recomp','bulk')
//   equipment_access IN ('full_gym','home','minimal')
//   activity_level   IN ('sedentary','light','moderate','active')
// A plausible AI deviation — e.g. the user says "I train at a commercial gym" and
// Claude returns equipment_access:"commercial_gym" — makes the UPDATE throw
// `CHECK constraint failed: ...`, which propagates out of the handler as an opaque
// SQLite error and rejects the ENTIRE request (even the valid changes alongside it).
//
// Fix: validate the CHECK-constrained enum columns against their allowed value sets
// in the same change-application loop, DROPPING an out-of-enum value like a
// hallucinated column, so a bad enum can neither throw nor reject the whole request.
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

const processAIRequestMock = vi.fn()
vi.mock('../../electron/services/claudeService', () => ({
  processAIRequest: (...args: unknown[]) => processAIRequestMock(...args),
  refineDietPlan: vi.fn(),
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

describe('plan:applyAIRequest (update) — out-of-enum settingChanges from untrusted LLM output', () => {
  let handlers: Map<string, Handler>
  const USER = 1

  beforeEach(() => {
    testDb = buildDb()
    processAIRequestMock.mockReset()
    testDb.prepare(
      `INSERT INTO users (id, name, age, sex, height_cm, weight_kg, goal, equipment_access, activity_level, meal_count)
       VALUES (?, 'Test', 30, 'male', 180, 85, 'cut', 'full_gym', 'moderate', 4)`
    ).run([USER])
    testDb.prepare(`INSERT OR REPLACE INTO settings (key, value) VALUES ('claude_api_key', 'test-key')`).run([])
    handlers = collectHandlers()
  })

  it('does not throw a CHECK-constraint error on an invalid equipment_access; drops it and keeps the stored value', async () => {
    processAIRequestMock.mockResolvedValue({
      action: 'update',
      message: 'Switching to commercial gym programming.',
      settingChanges: { equipment_access: 'commercial_gym' },
      regenerateTraining: false,
      regenerateDiet: false,
    })

    const res = await handlers.get('plan:applyAIRequest')!({}, USER, 'I train at a commercial gym', 'training')
    expect((res as any).action).toBe('update')

    // The bad enum was dropped — the stored value is unchanged (never CHECK-violated).
    const row = testDb.prepare('SELECT equipment_access FROM users WHERE id=?').get([USER]) as { equipment_access: string }
    expect(row.equipment_access).toBe('full_gym')
  })

  it('applies a VALID change in the same request even when another field is an invalid enum', async () => {
    processAIRequestMock.mockResolvedValue({
      action: 'update',
      message: 'Updated.',
      // activity_level is a bad enum; meal_count is a valid, in-range change.
      settingChanges: { activity_level: 'ultra', meal_count: 6 },
      regenerateTraining: false,
      regenerateDiet: false,
    })

    const res = await handlers.get('plan:applyAIRequest')!({}, USER, 'bump my meals and activity', 'general')
    expect((res as any).action).toBe('update')

    const row = testDb.prepare('SELECT activity_level, meal_count FROM users WHERE id=?').get([USER]) as { activity_level: string; meal_count: number }
    expect(row.activity_level).toBe('moderate') // bad enum dropped
    expect(row.meal_count).toBe(6)              // valid change still applied
  })

  it('still applies a VALID enum change', async () => {
    processAIRequestMock.mockResolvedValue({
      action: 'update',
      message: 'Home gym it is.',
      settingChanges: { equipment_access: 'home', goal: 'maintain' },
      regenerateTraining: false,
      regenerateDiet: false,
    })

    await handlers.get('plan:applyAIRequest')!({}, USER, 'home gym, switch to maintenance', 'general')

    const row = testDb.prepare('SELECT equipment_access, goal FROM users WHERE id=?').get([USER]) as { equipment_access: string; goal: string }
    expect(row.equipment_access).toBe('home')
    expect(row.goal).toBe('maintain')
  })
})
