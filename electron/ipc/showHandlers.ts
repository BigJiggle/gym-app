import { IpcMain } from 'electron'
import { getDb } from '../database/db'
import { generateTrainingPlan } from '../services/trainingEngine'
import { generateNutritionPlan } from '../services/nutritionEngine'
import { generateWorkoutWithClaude, refineWorkoutForSafety } from '../services/claudeService'
import { weeksUntilShow, localToday } from '../services/showDates'
import { clearOrphanedMealCompletions } from './mealCompletionHandlers'

// Always keeps users.show_date pointing to the nearest upcoming show.
// Called after every add / delete / update so the state is always consistent.
// `today` (YYYY-MM-DD, local) is injectable for deterministic tests; production
// uses the local date so this agrees with the rest of the app rather than
// SQLite's UTC `date('now')` (see localToday).
export function syncPrimaryToNearest(
  db: ReturnType<typeof getDb>,
  userId: number,
  today: string = localToday(),
): void {
  const next = db.prepare(
    "SELECT * FROM shows WHERE user_id=? AND show_date >= ? ORDER BY show_date ASC LIMIT 1"
  ).get([userId, today]) as Record<string, unknown> | null

  db.prepare('UPDATE shows SET is_primary=0 WHERE user_id=?').run([userId])

  if (next) {
    db.prepare('UPDATE shows SET is_primary=1 WHERE id=?').run([next.id as number])
    db.prepare('UPDATE users SET show_date=?, division=? WHERE id=?').run([
      next.show_date as string | null,
      (next.division as string | null) ?? null,
      userId,
    ])
  } else {
    // No upcoming shows — clear show_date AND division so sidebar shows goal label only
    db.prepare('UPDATE users SET show_date=NULL, division=NULL WHERE id=?').run([userId])
  }
}

// Persist a show_date that was set OUTSIDE the "My Shows" UI — currently the AI
// assistant's plan:applyAIRequest, whose settingChanges can carry a show_date
// ("my show is in 8 weeks"). Shows are stored in the `shows` table, which is the
// single source of truth that syncPrimaryToNearest and plan:startupRefresh rebuild
// users.show_date from on EVERY launch. Writing show_date to the users row ALONE
// (as plan:applyAIRequest did) is therefore silently reverted on the next launch —
// the shows query finds nothing, so users.show_date is nulled — which both loses the
// date and misfires the "your show has passed" off-season transition (showTransitioned
// true → plans regenerated to off-season) even though the show is in the future.
// Route it through the shows table exactly like shows:add so it survives, then
// re-sync the primary. `today` is forwarded to syncPrimaryToNearest (undefined keeps
// its local-date default); it exists only for deterministic tests. A malformed or
// empty date is ignored (no show row) so a bad AI value can't corrupt the table.
export function persistProfileShowDate(
  db: ReturnType<typeof getDb>,
  userId: number,
  showDate: string,
  division: string | null = null,
  today?: string,
): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(showDate)) return
  const existing = db.prepare(
    'SELECT id FROM shows WHERE user_id=? AND show_date=?'
  ).get([userId, showDate]) as { id: number } | undefined
  if (existing) {
    // Same date already tracked — only attach/refresh the division if one was given.
    if (division !== null) {
      db.prepare('UPDATE shows SET division=? WHERE id=?').run([division, existing.id])
    }
  } else {
    db.prepare(
      "INSERT INTO shows (user_id, name, show_date, division, federation, notes, is_primary) VALUES (?, 'Competition', ?, ?, NULL, NULL, 0)"
    ).run([userId, showDate, division])
  }
  syncPrimaryToNearest(db, userId, today)
}

// Persist a DIVISION set OUTSIDE the "My Shows" UI WITHOUT a new show date —
// currently the AI assistant's plan:applyAIRequest, whose settingChanges can carry
// a bare `division` ("switch me to Classic Physique"). users.division is a DERIVED
// column: syncPrimaryToNearest and plan:startupRefresh rebuild it from the nearest
// upcoming show on EVERY launch. So writing division to the users row ALONE (as
// plan:applyAIRequest did) is silently reverted on the next launch — back to the
// backing show's OLD division if one exists (losing the user's edit), or to NULL if
// none does (a value shown now that vanishes). Stamp the division onto the nearest
// upcoming show so the derivation reproduces it, then re-sync. With no upcoming show
// there is nothing to back a division, so syncPrimaryToNearest nulls it (matching the
// state the next launch would derive) instead of leaving an orphan that flashes then
// disappears. Mirrors persistProfileShowDate / shows:add. `today` is injectable for
// deterministic tests; undefined keeps syncPrimaryToNearest's local-date default.
export function persistProfileDivision(
  db: ReturnType<typeof getDb>,
  userId: number,
  division: string,
  today?: string,
): void {
  const nearest = db.prepare(
    "SELECT id FROM shows WHERE user_id=? AND show_date >= ? ORDER BY show_date ASC LIMIT 1"
  ).get([userId, today ?? localToday()]) as { id: number } | undefined
  if (nearest) {
    db.prepare('UPDATE shows SET division=? WHERE id=?').run([division, nearest.id])
  }
  syncPrimaryToNearest(db, userId, today)
}

// Computes weeks_out from a show_date string. Returns undefined if no date.
// Delegates to the shared local-midnight helper so the generated plan's weeks-out
// matches the UI countdown (see weeksUntilShow) instead of drifting with time of day.
function computeWeeksOut(showDate: string | null | undefined): number | undefined {
  if (!showDate) return undefined
  return weeksUntilShow(showDate)
}

// Immediately recalculates and saves a fresh diet plan using the current show context.
export function regenerateDietForGoal(
  db: ReturnType<typeof getDb>,
  userId: number,
  goal?: string,
  weeksOut?: number
): void {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get([userId]) as Record<string, unknown> | null
  if (!user) return
  const effectiveGoal = goal ?? (user.goal as string)
  const newDiet = generateNutritionPlan({
    weight_kg: user.weight_kg as number,
    height_cm: user.height_cm as number,
    age: user.age as number,
    sex: user.sex as string,
    activity_level: user.activity_level as string,
    goal: effectiveGoal,
    dietary_preference: user.dietary_preference as string,
    meal_count: (user.meal_count as number) ?? 4,
    weeks_out: weeksOut,
    dietary_restrictions: (() => { try { return JSON.parse((user.dietary_restrictions as string) ?? '[]') } catch { return [] } })(),
    food_exclusions: (() => { try { return JSON.parse((user.food_exclusions as string) ?? '[]') } catch { return [] } })(),
    food_preferences: (() => { try { return JSON.parse((user.food_preferences as string) ?? '[]') } catch { return [] } })(),
    cooking_time_pref: (user.cooking_time_pref as string) ?? 'medium',
    meal_prep_style: (user.meal_prep_style as string) ?? 'daily',
    snack_count: (user.snack_count as number) ?? 0,
    culture_pref: (user.culture_pref as string) ?? 'any',
  })
  const planLabel = weeksOut !== undefined
    ? `${newDiet.phase.charAt(0).toUpperCase() + newDiet.phase.slice(1)} Nutrition Plan`
    : effectiveGoal === 'bulk' ? 'Off-Season Bulk Plan'
    : effectiveGoal === 'maintain' ? 'Maintenance Nutrition Plan'
    : 'Off-Season Nutrition Plan'
  db.prepare('DELETE FROM diet_plans WHERE user_id=?').run([userId])
  clearOrphanedMealCompletions(db, userId, newDiet.meal_count)
  db.prepare(
    `INSERT INTO diet_plans (user_id, name, calories_target, protein_g, carbs_g, fat_g, meal_count, meals, phase, generated_at_weeks_out, engine_version)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run([
    userId, planLabel,
    newDiet.calories_target, newDiet.protein_g, newDiet.carbs_g, newDiet.fat_g,
    newDiet.meal_count, JSON.stringify(newDiet.meals), newDiet.phase, weeksOut ?? null, 3,
  ])
}

// Training-only portion of the off-season transition — does NOT touch diet.
export async function transitionTrainingToOffSeason(
  db: ReturnType<typeof getDb>,
  userId: number
): Promise<{ trainingUpdated: boolean; message: string }> {
  const user = db.prepare('SELECT * FROM users WHERE id=?').get([userId]) as Record<string, unknown> | null
  if (!user) return { trainingUpdated: false, message: 'Off-season.' }

  const lastTraining = db.prepare('SELECT * FROM training_plans WHERE user_id=? ORDER BY id DESC LIMIT 1').get([userId]) as Record<string, unknown> | null
  const userModified = (lastTraining?.user_modified as number) === 1

  if (userModified) {
    if (lastTraining) {
      db.prepare('UPDATE training_plans SET generated_at_weeks_out=NULL WHERE id=?').run([lastTraining.id as number])
    }
    return { trainingUpdated: false, message: 'Show cancelled. Your custom training plan has been kept.' }
  }

  const apiKeyRow = db.prepare("SELECT value FROM settings WHERE key='claude_api_key'").get([]) as { value: string } | null
  const claudeKey = apiKeyRow?.value?.trim() ?? ''

  const trainingInput = {
    training_frequency: user.training_frequency as number,
    training_experience_years: user.training_experience_years as number,
    equipment_access: user.equipment_access as string,
    goal: user.goal as string,
    split_preference: (user.split_preference as string) ?? 'auto',
    exercises_per_session: (user.exercises_per_session as number) ?? 6,
    sets_per_exercise: (user.sets_per_exercise as number) ?? 4,
    weeks_out: undefined,
    recovery_notes: (user.recovery_notes as string) || undefined,
  }

  let finalSessions: { day_of_week: number; session_name: string; exercises: unknown[] }[] | null = null
  let planName = 'Off-Season Strength Training'
  const planPhase = 'strength'

  if (claudeKey) {
    try {
      const result = await generateWorkoutWithClaude(claudeKey, {
        ...trainingInput,
        division: user.division,
        max_sets_per_exercise: (trainingInput.sets_per_exercise ?? 4) + 1,
      }) as any
      const valid = result?.sessions?.filter((s: any) => Array.isArray(s?.exercises) && s.exercises.length > 0)
      if (valid?.length) {
        finalSessions = valid
        planName = result.name ?? planName
        if (user.recovery_notes) {
          const refined = await refineWorkoutForSafety(
            claudeKey,
            finalSessions as any[],
            `CONSTRAINTS: ${user.recovery_notes}\nOff-season strength phase. Rep range 4-6 compounds, 8-12 isolation, RIR 1-2.`,
            trainingInput.sets_per_exercise ?? 4,
            (trainingInput.sets_per_exercise ?? 4) + 1
          )
          if (refined?.length) finalSessions = refined as typeof finalSessions
        }
      }
    } catch { /* fall through to rule-based */ }
  }

  if (!finalSessions) {
    const ruleResult = generateTrainingPlan(trainingInput)
    finalSessions = ruleResult.sessions
    planName = ruleResult.name
  }

  const existingT = db.prepare('SELECT id FROM training_plans WHERE user_id=?').get([userId]) as { id: number } | undefined
  if (existingT) {
    db.prepare('UPDATE workout_logs SET session_id = NULL WHERE session_id IN (SELECT id FROM training_sessions WHERE plan_id = ?)').run([existingT.id])
    db.prepare('DELETE FROM training_sessions WHERE plan_id=?').run([existingT.id])
    db.prepare('DELETE FROM training_plans WHERE id=?').run([existingT.id])
  }
  const tRes = db.prepare(
    `INSERT INTO training_plans (user_id, name, weeks_total, phase, generated_at_weeks_out, user_modified) VALUES (?, ?, ?, ?, NULL, 0)`
  ).run([userId, planName, 12, planPhase])
  const tId = tRes.lastInsertRowid
  const ins = db.prepare(`INSERT INTO training_sessions (plan_id, week_number, day_of_week, session_name, exercises) VALUES (?, ?, ?, ?, ?)`)
  for (const s of finalSessions) {
    ins.run([tId, 1, (s as any).day_of_week, (s as any).session_name, JSON.stringify((s as any).exercises)])
  }

  return { trainingUpdated: true, message: 'Show cancelled. Off-season strength training plan generated.' }
}

export function registerShowHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('shows:list', (_event, userId: number) => {
    const db = getDb()
    return db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([userId])
  })

  ipcMain.handle('shows:add', async (_event, userId: number, data: Record<string, unknown>) => {
    const db = getDb()
    // The PRIMARY show_date drives the diet's weeks-out (phase + calorie deficit).
    // Capture it BEFORE the add so the diet is regenerated only when the add
    // actually MOVES the primary context (a new first show, or a nearer show that
    // becomes the nearest-upcoming). Adding a LATER, non-primary show leaves the
    // nearest-upcoming show — and thus the diet's weeks-out — unchanged;
    // regenerating anyway DELETE+INSERTs the diet_plan and discards the athlete's
    // meal swaps/reorders for no reason. shows:update / shows:delete already guard
    // this exact "no needless churn" case via the same before/after comparison.
    const prevPrimaryDate = (db
      .prepare('SELECT show_date FROM users WHERE id=?')
      .get([userId]) as { show_date: string | null } | undefined)?.show_date ?? null
    db.prepare(`
      INSERT INTO shows (user_id, name, show_date, division, federation, notes, is_primary)
      VALUES (?, ?, ?, ?, ?, ?, 0)
    `).run([
      userId,
      (data.name as string | undefined) ?? 'Competition',
      data.show_date as string,
      (data.division as string | null) ?? null,
      (data.federation as string | null) ?? null,
      (data.notes as string | null) ?? null,
    ])
    syncPrimaryToNearest(db, userId)

    // Recalculate the diet only when the add changed the PRIMARY show_date — the
    // value weeks-out (and thus phase/calories) is derived from. Adding a show that
    // does not become the nearest-upcoming keeps the same diet context, so skip the
    // regeneration that would otherwise discard the user's meal customizations.
    const user = db.prepare('SELECT * FROM users WHERE id=?').get([userId]) as Record<string, unknown> | null
    const newPrimaryDate = (user?.show_date as string | null) ?? null
    if (newPrimaryDate && newPrimaryDate !== prevPrimaryDate) {
      const weeksOut = computeWeeksOut(newPrimaryDate)
      regenerateDietForGoal(db, userId, user!.goal as string, weeksOut)
    }

    return db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([userId])
  })

  ipcMain.handle('shows:update', (_event, showId: number, data: Record<string, unknown>) => {
    const db = getDb()
    const show = db.prepare('SELECT * FROM shows WHERE id=?').get([showId]) as Record<string, unknown> | null
    if (!show) throw new Error('Show not found')
    // The PRIMARY show_date drives the diet's weeks-out (phase + calorie deficit).
    // Capture it BEFORE the edit so the diet is regenerated only when the edit
    // actually MOVES the primary context — gating on a bare "this show's date
    // changed" needlessly DELETE+INSERTs the diet_plan (discarding the athlete's
    // meal swaps/reorders) when a NON-primary show (e.g. a later show's date) is
    // edited but the nearest-upcoming show is unchanged. shows:delete already
    // guards this exact "no needless churn" case via its is_primary check.
    const prevPrimaryDate = (db
      .prepare('SELECT show_date FROM users WHERE id=?')
      .get([show.user_id as number]) as { show_date: string | null } | undefined)?.show_date ?? null
    db.prepare('UPDATE shows SET name=?, show_date=?, division=?, federation=?, notes=? WHERE id=?').run([
      (data.name as string | undefined) ?? (show.name as string),
      (data.show_date as string | undefined) ?? (show.show_date as string),
      (data.division as string | null) ?? null,
      (data.federation as string | null) ?? null,
      (data.notes as string | null) ?? null,
      showId,
    ])
    syncPrimaryToNearest(db, show.user_id as number)

    // Regenerate the diet only when the edit changed the PRIMARY show_date — the
    // value weeks-out (and thus phase/calories) is derived from. A date edit to a
    // non-primary show that leaves the nearest upcoming show unchanged keeps the
    // same diet context, so skip the regeneration that would otherwise discard the
    // user's meal customizations.
    const user = db.prepare('SELECT * FROM users WHERE id=?').get([show.user_id as number]) as Record<string, unknown> | null
    const newPrimaryDate = (user?.show_date as string | null) ?? null
    if (newPrimaryDate && newPrimaryDate !== prevPrimaryDate) {
      const weeksOut = computeWeeksOut(newPrimaryDate)
      regenerateDietForGoal(db, show.user_id as number, user!.goal as string, weeksOut)
    }

    return db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([show.user_id as number])
  })

  ipcMain.handle('shows:delete', async (_event, showId: number) => {
    const db = getDb()
    const show = db.prepare('SELECT * FROM shows WHERE id=?').get([showId]) as Record<string, unknown> | null
    if (!show) return { shows: [], message: null, needs_goal_selection: false }
    db.prepare('DELETE FROM shows WHERE id=?').run([showId])
    syncPrimaryToNearest(db, show.user_id as number)
    const remaining = db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([show.user_id as number]) as Record<string, unknown>[]
    const today = new Date().toLocaleDateString('en-CA')
    const hasUpcoming = remaining.some(s => (s.show_date as string) >= today)

    if (!hasUpcoming) {
      // Transition training immediately; let user pick goal for diet
      const result = await transitionTrainingToOffSeason(db, show.user_id as number)
      return {
        shows: remaining,
        message: result.message,
        needs_goal_selection: true,
      }
    }

    // Another upcoming show remains. If the DELETED show was the primary,
    // syncPrimaryToNearest just re-pointed users.show_date at the next upcoming
    // show — whose weeks-out drives the diet's phase + calorie deficit. The stored
    // diet plan was generated for the deleted show's weeks-out, so it must be
    // regenerated for the new context; otherwise the Diet page keeps serving the
    // deleted show's macros while the sidebar countdown / prep timeline show the new
    // show — the same DB↔UI desync shows:cancelShow and setPrimaryShow already fix.
    if ((show.is_primary as number) === 1) {
      const user = db.prepare('SELECT * FROM users WHERE id=?').get([show.user_id as number]) as Record<string, unknown> | null
      if (user?.show_date) {
        const weeksOut = computeWeeksOut(user.show_date as string)
        regenerateDietForGoal(db, show.user_id as number, user.goal as string, weeksOut)
      }
    }

    return { shows: remaining, message: null, needs_goal_selection: false }
  })

  // Cancel a show — clearer UX messaging than delete for upcoming shows
  ipcMain.handle('shows:cancelShow', async (_event, showId: number) => {
    const db = getDb()
    const show = db.prepare('SELECT * FROM shows WHERE id=?').get([showId]) as Record<string, unknown> | null
    if (!show) return { shows: [], transitionType: 'offseason', message: null, needs_goal_selection: false }
    db.prepare('DELETE FROM shows WHERE id=?').run([showId])
    syncPrimaryToNearest(db, show.user_id as number)
    const remaining = db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([show.user_id as number]) as Record<string, unknown>[]
    const today = new Date().toLocaleDateString('en-CA')
    const hasNextShow = remaining.some((s) => (s.show_date as string) >= today)

    if (!hasNextShow) {
      // Transition training immediately; let user pick goal for diet via goal picker
      const result = await transitionTrainingToOffSeason(db, show.user_id as number)
      return {
        shows: remaining,
        transitionType: 'offseason' as const,
        nextShowName: null,
        message: result.message,
        needs_goal_selection: true,
      }
    }

    // Another show coming — immediately recalculate diet for the next show
    const user = db.prepare('SELECT * FROM users WHERE id=?').get([show.user_id as number]) as Record<string, unknown> | null
    if (user?.show_date) {
      const weeksOut = computeWeeksOut(user.show_date as string)
      regenerateDietForGoal(db, show.user_id as number, user.goal as string, weeksOut)
    }

    return {
      shows: remaining,
      transitionType: 'next_show' as const,
      nextShowName: (remaining.find(s => (s.show_date as string) >= today) as any)?.name ?? null,
      message: null,
      needs_goal_selection: false,
    }
  })

  ipcMain.handle('shows:setPrimary', (_event, showId: number, userId: number) => {
    const db = getDb()
    return setPrimaryShow(db, showId, userId)
  })
}

// Promotes a show to primary and re-points users.show_date/division at it.
// `today` (YYYY-MM-DD, local) is injectable for deterministic tests; production
// uses the local date so the "past show" guard agrees with the rest of the app.
export function setPrimaryShow(
  db: ReturnType<typeof getDb>,
  showId: number,
  userId: number,
  today: string = localToday(),
): unknown[] {
  const show = db.prepare('SELECT * FROM shows WHERE id=?').get([showId]) as Record<string, unknown> | null
  if (!show) throw new Error('Show not found')
  if ((show.show_date as string) < today) throw new Error('Cannot set a past show as primary')
  db.prepare('UPDATE shows SET is_primary=0 WHERE user_id=?').run([userId])
  db.prepare('UPDATE shows SET is_primary=1 WHERE id=?').run([showId])
  db.prepare('UPDATE users SET show_date=?, division=? WHERE id=?').run([show.show_date, show.division ?? null, userId])

  // Switching the primary show changes weeks-out — and therefore the diet's phase
  // and calorie deficit. Every other show-context change (add / update-date /
  // cancel) regenerates the diet for the new context; setPrimary must too, or the
  // Diet page keeps showing the OLD show's phase/macros while the sidebar countdown
  // and prep timeline show the NEW show — a DB↔UI desync.
  const user = db.prepare('SELECT * FROM users WHERE id=?').get([userId]) as Record<string, unknown> | null
  if (user?.show_date) {
    // Anchor weeks-out to the same local day the past-guard used (local midnight of
    // `today`) so the value is deterministic in tests and, in production, matches the
    // real local date exactly as computeWeeksOut's default would.
    const weeksOut = weeksUntilShow(user.show_date as string, new Date(today + 'T00:00:00'))
    regenerateDietForGoal(db, userId, user.goal as string, weeksOut)
  }

  return db.prepare('SELECT * FROM shows WHERE user_id=? ORDER BY show_date ASC').all([userId])
}
