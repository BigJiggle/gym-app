// Reproduces a DB↔UI / data-loss desync in the "edit show" flow (the Settings
// "My Shows" edit form, which lets the athlete change the date of ANY tracked
// show — primary or not).
//
// The diet plan is generated for the PRIMARY show's weeks-out (which drives the
// phase + calorie deficit — see getPhaseAwareDeficit in nutritionEngine). The
// athlete may customize that plan (swap/reorder meals) — those edits live in the
// single diet_plans row.
//
// shows:update regenerated the diet whenever ANY show's date changed
// (`if (dateChanged)`), reading users.show_date AFTER syncPrimaryToNearest. But
// editing a NON-primary show (e.g. correcting a LATER show's date) leaves the
// nearest-upcoming / primary show — and therefore the diet's weeks-out — totally
// unchanged. Regenerating anyway does a DELETE+INSERT of diet_plans, discarding
// the athlete's meal customizations and reshuffling the plan for no reason.
//
// shows:delete already guards this exact case (it regenerates only when the
// DELETED show was primary — see showDeleteDiet.test.ts "no needless churn").
// shows:update must match: regenerate the diet only when the edit actually moved
// the PRIMARY show_date.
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

function addShow(name: string, date: string, division: string | null = null): number {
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

describe('shows:update — regenerates the diet only when the PRIMARY show context moves', () => {
  beforeEach(() => {
    testDb = buildDb()
    seedUser()
  })

  it('leaves the diet plan untouched when a NON-primary show date is edited (no needless churn)', () => {
    const nearDate = shiftDays(14)   // ~2 weeks out → primary
    const farDate = shiftDays(126)   // ~18 weeks out → non-primary
    addShow('Regional (near)', nearDate, 'Classic Physique')
    const farShow = addShow('Nationals (far)', farDate, 'Mens Physique')

    syncPrimaryToNearest(testDb, USER)                        // near is primary
    regenerateDietForGoal(testDb, USER, 'cut', weeksUntilShow(nearDate))
    const before = dietPlan()
    expect(before).toBeDefined()

    // Edit the FAR (non-primary) show to ANOTHER far-future date that is still
    // later than the near show — so the nearest-upcoming / primary show, and the
    // diet's weeks-out, do not change.
    const farDate2 = shiftDays(140)
    const handlers = captureHandlers()
    handlers['shows:update'](null, farShow, { show_date: farDate2, division: 'Mens Physique' })

    const u = testDb.prepare('SELECT show_date FROM users WHERE id=?').get([USER]) as { show_date: string }
    expect(u.show_date).toBe(nearDate)                        // still the near show

    const after = dietPlan()
    // Same row (not DELETE+INSERT'd) → the athlete's meal customizations survive.
    expect(after!.id).toBe(before!.id)
    expect(after!.generated_at_weeks_out).toBe(before!.generated_at_weeks_out)
  })

  it('regenerates the diet when the PRIMARY show date is edited (weeks-out follows)', () => {
    const nearDate = shiftDays(14)
    const nearShow = addShow('Regional (near)', nearDate, 'Classic Physique')

    syncPrimaryToNearest(testDb, USER)                        // near is the only/primary show
    regenerateDietForGoal(testDb, USER, 'cut', weeksUntilShow(nearDate))
    const before = dietPlan()

    // Push the primary show further out — weeks-out changes, so the diet must
    // regenerate for the new context.
    const newDate = shiftDays(70)                             // ~10 weeks out
    const handlers = captureHandlers()
    handlers['shows:update'](null, nearShow, { show_date: newDate, division: 'Classic Physique' })

    const u = testDb.prepare('SELECT show_date FROM users WHERE id=?').get([USER]) as { show_date: string }
    expect(u.show_date).toBe(newDate)

    const after = dietPlan()
    expect(after!.id).not.toBe(before!.id)                    // DELETE+INSERT → fresh row
    expect(after!.generated_at_weeks_out).toBe(weeksUntilShow(newDate))
  })
})
