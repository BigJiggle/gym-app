// Reproduces a data-loss / needless-churn bug in the "add show" flow (the Settings
// "My Shows" add form, which lets the athlete register additional shows at any time).
//
// The diet plan is generated for the PRIMARY (nearest-upcoming) show's weeks-out,
// which drives the phase + calorie deficit (see getPhaseAwareDeficit in
// nutritionEngine). The athlete may customize that plan — swap/reorder meals — and
// those edits live in the single diet_plans row.
//
// shows:add regenerated the diet UNCONDITIONALLY after every add (any time
// users.show_date was set once syncPrimaryToNearest ran). But adding a LATER show
// while an earlier show remains the nearest-upcoming leaves the primary show — and
// therefore the diet's weeks-out — completely unchanged. Regenerating anyway does a
// DELETE+INSERT of diet_plans, discarding the athlete's meal customizations and
// reshuffling the plan for no reason.
//
// shows:update and shows:delete already guard this exact case (they regenerate only
// when the edit actually moved the PRIMARY show_date — see showUpdateDiet.test.ts /
// showDeleteDiet.test.ts "no needless churn"). shows:add was the remaining path that
// over-regenerated; it must match: regenerate only when the add actually changed the
// nearest-upcoming (primary) show.
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { Database } from 'node-sqlite3-wasm'
import type { IpcMain } from 'electron'
import { SCHEMA_SQL, MIGRATIONS } from '../../electron/database/schema'
import { weeksUntilShow } from '../../electron/services/showDates'

let testDb: Database
vi.mock('../../electron/database/db', () => ({
  getDb: () => testDb,
  namedParams: (obj: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(obj).map(([k, v]) => [`@${k}`, v ?? null])),
}))

import { registerShowHandlers, syncPrimaryToNearest, regenerateDietForGoal } from '../../electron/ipc/showHandlers'

function buildDb(): Database {
  const db = new Database(':memory:')
  const run = (sql: string) => {
    for (const stmt of sql.split(';').map((s) => s.trim()).filter(Boolean)) db.prepare(stmt).run([])
  }
  run(SCHEMA_SQL)
  for (const m of MIGRATIONS) run(m.sql)
  return db
}

const USER = 1

function seedUser(): void {
  testDb.prepare(
    `INSERT INTO users (id, name, age, sex, height_cm, weight_kg, activity_level, goal, meal_count, show_date, division)
     VALUES (?, 'Test', 30, 'male', 180, 90, 'moderate', 'cut', 4, NULL, NULL)`
  ).run([USER])
}

function addShowRow(name: string, date: string, division: string | null = null): number {
  const r = testDb.prepare(
    `INSERT INTO shows (user_id, name, show_date, division, is_primary) VALUES (?, ?, ?, ?, 0)`
  ).run([USER, name, date, division])
  return r.lastInsertRowid as number
}

function dietPlan(): { id: number; generated_at_weeks_out: number | null } | undefined {
  return testDb
    .prepare('SELECT id, generated_at_weeks_out FROM diet_plans WHERE user_id=?')
    .get([USER]) as { id: number; generated_at_weeks_out: number | null } | undefined
}

function captureHandlers(): Record<string, (...args: unknown[]) => unknown> {
  const handlers: Record<string, (...args: unknown[]) => unknown> = {}
  const fakeIpc = { handle: (name: string, fn: (...a: unknown[]) => unknown) => { handlers[name] = fn } } as unknown as IpcMain
  registerShowHandlers(fakeIpc)
  return handlers
}

// Dates relative to real "today" — syncPrimaryToNearest's default uses the local
// date, so upcoming shows must be genuinely in the future.
function shiftDays(n: number): string {
  const d = new Date()
  d.setDate(d.getDate() + n)
  return d.toLocaleDateString('en-CA')
}

describe('shows:add — regenerates the diet only when the PRIMARY show context changes', () => {
  beforeEach(() => {
    testDb = buildDb()
    seedUser()
  })

  it('leaves the diet plan untouched when a LATER (non-primary) show is added (no needless churn)', async () => {
    const nearDate = shiftDays(14)  // ~2 weeks out → the primary / nearest show
    addShowRow('Regional (near)', nearDate, 'Classic Physique')
    syncPrimaryToNearest(testDb, USER)                         // near is primary
    // The user's own customized diet, generated for the near show's weeks-out.
    regenerateDietForGoal(testDb, USER, 'cut', weeksUntilShow(nearDate))
    const before = dietPlan()
    expect(before).toBeDefined()

    // Add a LATER show. The nearest-upcoming / primary show — and the diet's
    // weeks-out — do NOT change, so the stored diet must be left exactly as it is.
    const handlers = captureHandlers()
    await handlers['shows:add'](null, USER, { name: 'Nationals (far)', show_date: shiftDays(126), division: 'Mens Physique' })

    const u = testDb.prepare('SELECT show_date FROM users WHERE id=?').get([USER]) as { show_date: string }
    expect(u.show_date).toBe(nearDate)                         // still the near show

    const after = dietPlan()
    // Same row (not DELETE+INSERT'd) → the athlete's meal customizations survive.
    expect(after!.id).toBe(before!.id)
    expect(after!.generated_at_weeks_out).toBe(before!.generated_at_weeks_out)
  })

  it('regenerates the diet when the added show becomes the new primary (nearer show)', async () => {
    const farDate = shiftDays(70)   // ~10 weeks out → the current primary
    addShowRow('Nationals (far)', farDate, 'Mens Physique')
    syncPrimaryToNearest(testDb, USER)
    regenerateDietForGoal(testDb, USER, 'cut', weeksUntilShow(farDate))
    const before = dietPlan()

    // Add a NEARER show — it becomes the nearest-upcoming / primary, so weeks-out
    // (and phase/calories) change and the diet must regenerate for the new context.
    const nearDate = shiftDays(14)  // ~2 weeks out
    const handlers = captureHandlers()
    await handlers['shows:add'](null, USER, { name: 'Regional (near)', show_date: nearDate, division: 'Classic Physique' })

    const u = testDb.prepare('SELECT show_date FROM users WHERE id=?').get([USER]) as { show_date: string }
    expect(u.show_date).toBe(nearDate)                         // re-pointed to the nearer show

    const after = dietPlan()
    expect(after!.id).not.toBe(before!.id)                     // DELETE+INSERT → fresh row
    expect(after!.generated_at_weeks_out).toBe(weeksUntilShow(nearDate))
  })

  it('regenerates the diet when the FIRST show is added (no prior primary)', async () => {
    // No shows yet → no diet. Adding the first upcoming show sets the primary and
    // must generate a diet for its weeks-out.
    const nearDate = shiftDays(42)  // ~6 weeks out
    const handlers = captureHandlers()
    await handlers['shows:add'](null, USER, { name: 'First Show', show_date: nearDate, division: 'Classic Physique' })

    const u = testDb.prepare('SELECT show_date FROM users WHERE id=?').get([USER]) as { show_date: string }
    expect(u.show_date).toBe(nearDate)

    const after = dietPlan()
    expect(after).toBeDefined()
    expect(after!.generated_at_weeks_out).toBe(weeksUntilShow(nearDate))
  })
})
