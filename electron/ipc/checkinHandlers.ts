import { IpcMain } from 'electron'
import { getDb, namedParams } from '../database/db'
import { calculateAdjustments, clampCheckinWeightKg, parseAdjustments } from '../services/checkinEngine'
import { getNextCheckinDate, computeMissedSlots } from '../services/checkinSchedule'
import { clampWeightKg, MIN_CALORIE_TARGET, normalizeMeals } from '../services/nutritionEngine'

export { getNextCheckinDate, computeMissedSlots }

function readCheckinSettings(db: ReturnType<typeof getDb>): {
  scheduleType: 'day' | 'interval'
  checkinDay: number
  biweekly: boolean
  intervalDays: number
} {
  const get = (key: string, fallback: string) => {
    const row = db.prepare('SELECT value FROM settings WHERE key=?').get([key]) as { value: string } | null
    return row?.value ?? fallback
  }
  const scheduleType = get('checkin_schedule_type', 'day') as 'day' | 'interval'
  const checkinDay = parseInt(get('checkin_day', '1'), 10)
  const biweekly = get('checkin_biweekly', 'false') === 'true'
  const intervalDays = parseInt(get('checkin_interval_days', '7'), 10)
  return { scheduleType, checkinDay, biweekly, intervalDays }
}

export function registerCheckinHandlers(ipcMain: IpcMain): void {
  ipcMain.handle('checkin:submit', (_event, data) => {
    const db = getDb()

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(data.user_id) as Record<string, unknown>
    if (!user) throw new Error('User not found')

    // Clamp the weigh-in to the app's plausible 30-300 kg range at the write seam so
    // the STORED weight (charted in Progress + folded raw into the weight trend)
    // can't be poisoned by a fat-fingered extreme the Check-In UI's >0-only guard
    // lets through. Used for both the stored row and the adjustment math so they agree.
    const weightKg = clampCheckinWeightKg(data.weight_kg)
    if (weightKg === null) throw new Error('INVALID_WEIGHT')

    // Interval enforcement — ORDER BY check_in_date so retroactive inserts
    // (which have the highest id but an old date) don't break lock calculation.
    const lastCheckin = db
      .prepare('SELECT check_in_date FROM weekly_checkins WHERE user_id = ? ORDER BY check_in_date DESC LIMIT 1')
      .get(data.user_id) as { check_in_date: string } | null | undefined

    const s = readCheckinSettings(db)

    // Reject a second check-in on a date that already has one (e.g. interval_days=1
    // allows two same-day submits through the interval lock). One weigh-in per day
    // keeps week_numbers unique and the weight-trend chart correct.
    const submitDate = data.check_in_date ?? new Date().toLocaleDateString('en-CA')
    const sameDay = db
      .prepare('SELECT id FROM weekly_checkins WHERE user_id=? AND check_in_date=? LIMIT 1')
      .get([data.user_id, submitDate]) as { id: number } | undefined
    if (sameDay) {
      throw new Error(`DUPLICATE_CHECKIN:${submitDate}`)
    }

    if (lastCheckin) {
      const nextAllowed = getNextCheckinDate(
        lastCheckin.check_in_date,
        s.scheduleType,
        s.checkinDay,
        s.biweekly,
        s.intervalDays
      )
      if (new Date() < nextAllowed) {
        throw new Error(`EARLY_CHECKIN:${nextAllowed.toISOString()}`)
      }
    }

    const previous = db
      .prepare(
        'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id = ? ORDER BY week_number DESC LIMIT 1'
      )
      .get(data.user_id) as { weight_kg: number; week_number: number; check_in_date: string } | undefined

    // Recent prior check-ins (most-recent-first) feed the smoothed weight trend so
    // adaptation reflects the multi-week direction, not one noisy weigh-in.
    const recentCheckins = db
      .prepare(
        'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id = ? ORDER BY week_number DESC LIMIT 4'
      )
      .all(data.user_id) as { weight_kg: number; week_number: number; check_in_date: string }[]

    const dietPlan = db
      .prepare('SELECT calories_target FROM diet_plans WHERE user_id = ? ORDER BY id DESC LIMIT 1')
      .get(data.user_id) as { calories_target: number } | undefined

    const adjustments = calculateAdjustments(
      {
        weight_kg: weightKg,
        training_adherence: data.training_adherence,
        diet_adherence: data.diet_adherence,
        energy_level: data.energy_level,
        sleep_quality: data.sleep_quality,
        stress_level: data.stress_level,
        notes: data.notes,
        check_in_date: submitDate
      },
      previous ?? null,
      dietPlan?.calories_target ?? 2000,
      user.goal as string,
      recentCheckins
    )

    const weekNumber = (previous?.week_number ?? 0) + 1

    const result = db
      .prepare(
        `INSERT INTO weekly_checkins (
          user_id, week_number, check_in_date, weight_kg,
          waist_cm, chest_cm, hip_cm, arm_cm, thigh_cm,
          training_adherence, diet_adherence, energy_level,
          sleep_quality, stress_level, notes, adjustments,
          schedule_type, interval_days
        ) VALUES (
          @user_id, @week_number, @check_in_date, @weight_kg,
          @waist_cm, @chest_cm, @hip_cm, @arm_cm, @thigh_cm,
          @training_adherence, @diet_adherence, @energy_level,
          @sleep_quality, @stress_level, @notes, @adjustments,
          @schedule_type, @interval_days
        )`
      )
      .run(namedParams({
        ...data,
        weight_kg: weightKg,
        week_number: weekNumber,
        check_in_date: submitDate,
        adjustments: JSON.stringify(adjustments),
        schedule_type: s.scheduleType,
        interval_days: s.intervalDays,
      }))

    if (dietPlan) {
      // Recalculate every check-in, not just ones with a non-zero calorie delta —
      // goals like bulk/maintain (and an "on track" cut) leave calories_delta at 0,
      // but protein/fat targets are derived straight from bodyweight and must still
      // track the athlete's latest weigh-in even when the calorie target doesn't move.
      // Coerce the stored target before adding the delta. calories_target is the same
      // reachable corruption surface getDiet / recalculateMacros / refineDiet already
      // defend (user-accessible SQLite, hand-edited / legacy / pre-sanitize rows — SQLite
      // being dynamically typed, an INTEGER NOT NULL cell can still hold non-numeric
      // TEXT). Read verbatim, a text value makes `(x as number) + delta` a STRING concat
      // ("corrupt" + 0 → "corrupt0" → Math.max coerces to NaN; or a numeric "2000" → the
      // absurd "2000150"), so newCalories goes NaN and the UPDATE below binds NaN as NULL
      // → "NOT NULL constraint failed: diet_plans.calories_target" throws AFTER the
      // weekly_checkins row was already inserted (no transaction) — the check-in records
      // but the handler surfaces a DB error and the plan never heals. The ratio divisor on
      // the very next lines already uses `Number(…) || 0`; mirror it here so newCalories
      // floors to MIN_CALORIE_TARGET instead. Identity for any valid stored target.
      const newCalories = Math.max(1200, (Number(dietPlan.calories_target) || 0) + adjustments.calories_delta)
      // Use the just-submitted weigh-in (current bodyweight), not the stale onboarding
      // weight on the user record — protein/fat targets must track the athlete's
      // actual weight as it changes week to week through their cut. Guard against a
      // 0/negative/non-finite weigh-in falling straight through to 0g protein/fat.
      const macroWeightKg = clampWeightKg(weightKg, clampWeightKg(user.weight_kg as number))
      const protein_g = Math.round(macroWeightKg * 2.3)
      const fat_g = Math.round(macroWeightKg * 0.9)
      const carbs_g = Math.max(0, Math.round((newCalories - protein_g * 4 - fat_g * 9) / 4))
      const currentPlanRow = db
        .prepare('SELECT meals FROM diet_plans WHERE user_id=? ORDER BY id DESC LIMIT 1')
        .get(data.user_id) as { meals: string } | undefined
      let mealsJson = currentPlanRow?.meals ?? '[]'
      try {
        // Scale meal calories by calorie ratio; recalculate protein/fat/carbs
        // within each meal using new plan-level macro ratios so per-meal values
        // stay consistent with plan totals (protein fixed by body weight, not ratio).
        // Floor the divisor so a pre-existing calories_target=0 plan can't make
        // ratio === Infinity and scale every meal to NaN calories/macros.
        const ratio = newCalories / Math.max(MIN_CALORIE_TARGET, Number(dietPlan.calories_target) || 0)
        const proteinCalRatio = (protein_g * 4) / newCalories
        const fatCalRatio = (fat_g * 9) / newCalories
        // Read the stored meals through normalizeMeals (exactly like plan:getDiet /
        // plan:recalculateMacros / plan:swapMeal / plan:reorderMeals), not a raw
        // JSON.parse(...).map(...). The diet_plans.meals cell is a reachable corruption
        // surface (user-accessible SQLite, hand-edited / legacy / pre-sanitize / AI-verbatim
        // rows) that can carry a droppable null / non-object entry which the renderer's
        // source (plan:getDiet) FILTERS OUT. A raw map here throws on such an entry
        // ("Cannot read properties of null") — the try/catch then swallows it and writes the
        // ORIGINAL, UNSCALED cell back while the header macros below still advance, so the
        // plan targets and the meal cards desync and the corrupt entry never heals.
        // normalizeMeals filters the entry before the map, so the real meals are scaled and
        // the row is healed; it is a shape-preserving no-op for a valid meals array.
        const existingMeals = normalizeMeals(mealsJson) as unknown as Array<Record<string, unknown>>
        const scaledMeals = existingMeals.map((m) => {
          const newMealCal = Math.round((m.calories as number) * ratio)
          const pro = Math.round((newMealCal * proteinCalRatio) / 4)
          const fat = Math.round((newMealCal * fatCalRatio) / 9)
          const carb = Math.max(0, Math.round((newMealCal - pro * 4 - fat * 9) / 4))
          return { ...m, calories: newMealCal, protein_g: pro, fat_g: fat, carbs_g: carb }
        })
        mealsJson = JSON.stringify(scaledMeals)
      } catch { /* keep existing meals if parsing fails */ }
      db.prepare(`
        UPDATE diet_plans
        SET calories_target=?, protein_g=?, carbs_g=?, fat_g=?, meals=?
        WHERE id = (SELECT id FROM diet_plans WHERE user_id=? ORDER BY id DESC LIMIT 1)
      `).run([newCalories, protein_g, carbs_g, fat_g, mealsJson, data.user_id])
    }

    const saved = db
      .prepare('SELECT * FROM weekly_checkins WHERE id = ?')
      .get(result.lastInsertRowid) as Record<string, unknown>
    return { ...saved, adjustments: parseAdjustments(saved.adjustments) }
  })

  // ── Retroactive "fill in a missed slot" ────────────────────────────────
  ipcMain.handle('checkin:submitMissed', (_event, data) => {
    const db = getDb()

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(data.user_id) as Record<string, unknown>
    if (!user) throw new Error('User not found')

    if (!data.check_in_date || !/^\d{4}-\d{2}-\d{2}$/.test(data.check_in_date)) {
      throw new Error('check_in_date (YYYY-MM-DD) is required for a missed check-in')
    }

    // Same write-seam clamp as checkin:submit — keep the retroactive entry point
    // from persisting an out-of-range weight into the chart/trend.
    const weightKg = clampCheckinWeightKg(data.weight_kg)
    if (weightKg === null) throw new Error('INVALID_WEIGHT')

    const s = readCheckinSettings(db)

    // Reject a duplicate check-in on a date that already has one. Two rows sharing
    // a check_in_date would receive overlapping week_numbers (the new row gets
    // priorCount+1 while existing same-date rows are shifted), producing duplicate
    // week_numbers that make the "previous" lookup nondeterministic and corrupt the
    // weight-trend chart. One weigh-in per calendar day.
    const dupe = db
      .prepare('SELECT id FROM weekly_checkins WHERE user_id=? AND check_in_date=? LIMIT 1')
      .get([data.user_id, data.check_in_date]) as { id: number } | undefined
    if (dupe) {
      throw new Error(`DUPLICATE_CHECKIN:${data.check_in_date}`)
    }

    // Chronological week_number: count check-ins strictly before this date
    const priorCount = (db
      .prepare('SELECT COUNT(*) as cnt FROM weekly_checkins WHERE user_id=? AND check_in_date<?')
      .get([data.user_id, data.check_in_date]) as { cnt: number }).cnt
    const weekNumber = priorCount + 1

    // Make room: push all existing check-ins with a date >= provided date
    db.prepare(
      `UPDATE weekly_checkins SET week_number = week_number + 1
       WHERE user_id=? AND check_in_date>=?`
    ).run([data.user_id, data.check_in_date])

    // Find previous check-in for adjustment calculation
    const previous = db
      .prepare(
        'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id=? AND check_in_date<? ORDER BY check_in_date DESC LIMIT 1'
      )
      .get([data.user_id, data.check_in_date]) as { weight_kg: number; week_number: number; check_in_date: string } | undefined

    // Trend window uses the check-ins chronologically before this retroactive date.
    const recentCheckins = db
      .prepare(
        'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id=? AND check_in_date<? ORDER BY check_in_date DESC LIMIT 4'
      )
      .all([data.user_id, data.check_in_date]) as { weight_kg: number; week_number: number; check_in_date: string }[]

    const dietPlan = db
      .prepare('SELECT calories_target FROM diet_plans WHERE user_id=? ORDER BY id DESC LIMIT 1')
      .get(data.user_id) as { calories_target: number } | undefined

    const adjustments = calculateAdjustments(
      {
        weight_kg: weightKg,
        training_adherence: data.training_adherence,
        diet_adherence: data.diet_adherence,
        energy_level: data.energy_level,
        sleep_quality: data.sleep_quality,
        stress_level: data.stress_level,
        notes: data.notes,
        check_in_date: data.check_in_date,
      },
      previous ?? null,
      dietPlan?.calories_target ?? 2000,
      user.goal as string,
      recentCheckins
    )

    const result = db
      .prepare(
        `INSERT INTO weekly_checkins (
          user_id, week_number, check_in_date, weight_kg,
          waist_cm, chest_cm, hip_cm, arm_cm, thigh_cm,
          training_adherence, diet_adherence, energy_level,
          sleep_quality, stress_level, notes, adjustments,
          schedule_type, interval_days
        ) VALUES (
          @user_id, @week_number, @check_in_date, @weight_kg,
          @waist_cm, @chest_cm, @hip_cm, @arm_cm, @thigh_cm,
          @training_adherence, @diet_adherence, @energy_level,
          @sleep_quality, @stress_level, @notes, @adjustments,
          @schedule_type, @interval_days
        )`
      )
      .run(namedParams({
        ...data,
        weight_kg: weightKg,
        week_number: weekNumber,
        adjustments: JSON.stringify(adjustments),
        schedule_type: s.scheduleType,
        interval_days: s.intervalDays,
      }))

    const saved = db
      .prepare('SELECT * FROM weekly_checkins WHERE id = ?')
      .get(result.lastInsertRowid) as Record<string, unknown>
    return { ...saved, adjustments: parseAdjustments(saved.adjustments) }
  })

  ipcMain.handle('checkin:nextAllowed', (_event, userId: number) => {
    const db = getDb()
    const last = db
      .prepare('SELECT check_in_date FROM weekly_checkins WHERE user_id = ? ORDER BY check_in_date DESC LIMIT 1')
      .get(userId) as { check_in_date: string } | null | undefined
    if (!last) return null
    const s = readCheckinSettings(db)
    const nextAllowed = getNextCheckinDate(
      last.check_in_date,
      s.scheduleType,
      s.checkinDay,
      s.biweekly,
      s.intervalDays
    )
    return nextAllowed.toISOString()
  })

  ipcMain.handle('checkin:history', (_event, userId: number) => {
    const db = getDb()
    const rows = db
      .prepare('SELECT * FROM weekly_checkins WHERE user_id = ? ORDER BY check_in_date DESC')
      .all(userId) as Record<string, unknown>[]
    return rows.map((r) => ({ ...r, adjustments: parseAdjustments(r.adjustments) }))
  })

  ipcMain.handle('checkin:latest', (_event, userId: number) => {
    const db = getDb()
    const row = db
      .prepare('SELECT * FROM weekly_checkins WHERE user_id = ? ORDER BY check_in_date DESC LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined
    if (!row) return null
    return { ...row, adjustments: parseAdjustments(row.adjustments) }
  })

  ipcMain.handle('checkin:update', (_event, checkinId: number, data: Record<string, unknown>) => {
    const db = getDb()
    const existing = db.prepare('SELECT * FROM weekly_checkins WHERE id=?').get(checkinId) as Record<string, unknown> | undefined
    if (!existing) throw new Error('Check-in not found')

    // Guard the "one weigh-in per calendar day" invariant that submit/submitMissed
    // enforce. Moving a check-in's date onto a day that already has a DIFFERENT
    // check-in would create duplicate same-day rows — two points on the weight-trend
    // chart for one day and an ambiguous "previous"/week_number lookup.
    let dateChanged = false
    if (data.check_in_date != null) {
      const newDate = data.check_in_date as string
      if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
        throw new Error('check_in_date must be YYYY-MM-DD')
      }
      if (newDate !== existing.check_in_date) {
        dateChanged = true
        const clash = db
          .prepare('SELECT id FROM weekly_checkins WHERE user_id=? AND check_in_date=? AND id<>? LIMIT 1')
          .get([existing.user_id as number, newDate, checkinId]) as { id: number } | undefined
        if (clash) throw new Error(`DUPLICATE_CHECKIN:${newDate}`)
      }
    }

    // Clamp an edited weight to the plausible 30-300 kg range (same write-seam guard
    // as submit/submitMissed) so an edit can't poison the stored/charted/trended
    // weight either. Only applies when the edit actually sets a finite weight; an
    // explicitly-provided non-finite/<=0 weight is rejected.
    let editedWeightKg: number | undefined
    if (data.weight_kg !== undefined && data.weight_kg !== null) {
      const clamped = clampCheckinWeightKg(data.weight_kg)
      if (clamped === null) throw new Error('INVALID_WEIGHT')
      editedWeightKg = clamped
    }

    const user = db.prepare('SELECT * FROM users WHERE id=?').get(existing.user_id as number) as Record<string, unknown>
    const dietPlan = db.prepare('SELECT calories_target FROM diet_plans WHERE user_id=? ORDER BY id DESC LIMIT 1').get(existing.user_id as number) as { calories_target: number } | undefined

    // Select the "previous" check-in and the trend window by DATE, not insertion
    // id — matching submit (week_number == date order) and submitMissed
    // (check_in_date < ?). Insertion id only tracks date order when every
    // check-in was logged live in sequence; submitMissed back-fills a retroactive
    // weigh-in with the HIGHEST id but an OLD date, so `id < checkinId` could pull
    // a chronologically-LATER weigh-in as the "previous" and feed the adaptive
    // engine a backwards weight-change signal (wrong feedback + wrong calorie
    // delta stored on the edited check-in). Scope to the edited row's EFFECTIVE
    // date (the new date when this edit changes it, else its current date) so a
    // date-correcting edit recomputes relative to the corrected position, and
    // exclude the row itself.
    const effectiveDate = (data.check_in_date as string | undefined) ?? (existing.check_in_date as string)
    const previous = db.prepare(
      'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id=? AND id<>? AND check_in_date < ? ORDER BY check_in_date DESC LIMIT 1'
    ).get([existing.user_id as number, checkinId, effectiveDate]) as { weight_kg: number; week_number: number; check_in_date: string } | undefined

    // Trend window: the check-ins dated before the one being edited.
    const recentCheckins = db.prepare(
      'SELECT weight_kg, week_number, check_in_date FROM weekly_checkins WHERE user_id=? AND id<>? AND check_in_date < ? ORDER BY check_in_date DESC LIMIT 4'
    ).all([existing.user_id as number, checkinId, effectiveDate]) as { weight_kg: number; week_number: number; check_in_date: string }[]

    const adjustments = calculateAdjustments(
      {
        weight_kg: (editedWeightKg ?? existing.weight_kg) as number,
        training_adherence: (data.training_adherence ?? existing.training_adherence) as number,
        diet_adherence: (data.diet_adherence ?? existing.diet_adherence) as number,
        energy_level: (data.energy_level ?? existing.energy_level) as number,
        sleep_quality: (data.sleep_quality ?? existing.sleep_quality) as number,
        stress_level: (data.stress_level ?? existing.stress_level) as number,
        notes: (data.notes ?? existing.notes) as string | undefined,
        check_in_date: (data.check_in_date ?? existing.check_in_date) as string | undefined
      },
      previous ?? null,
      dietPlan?.calories_target ?? 2000,
      user.goal as string,
      recentCheckins
    )

    const allowed = new Set(['weight_kg', 'waist_cm', 'chest_cm', 'hip_cm', 'arm_cm', 'thigh_cm',
      'training_adherence', 'diet_adherence', 'energy_level', 'sleep_quality', 'stress_level', 'notes',
      'check_in_date'])
    const updates: Array<[string, unknown]> = Object.entries(data)
      // check_in_date is TEXT NOT NULL and the chronological ordering/identity key,
      // so it must never be written null/empty. A null slips past the date guard
      // above (`!= null`) — e.g. the user cleared the date field, so saveEdit sent
      // `editDate || null` → null. Dropping it here preserves the existing date and
      // lets the rest of the edit save, instead of the whole UPDATE failing the
      // NOT NULL constraint and silently discarding the weight/measurement changes.
      .filter(([k, v]) => allowed.has(k) && !(k === 'check_in_date' && (v == null || v === '')))
      .map(([k, v]) => {
        if (k === 'weight_kg' && editedWeightKg !== undefined) return [k, editedWeightKg]
        if (v === undefined || v === null) return [k, null]
        if (typeof v === 'number' && isNaN(v)) return [k, null]
        return [k, v]
      })
    if (!updates.length) throw new Error('No valid fields to update')
    const sql = `UPDATE weekly_checkins SET ${updates.map(([k]) => `${k}=?`).join(', ')}, adjustments=? WHERE id=?`
    db.prepare(sql).run([...updates.map(([, v]) => v as string | number | null), JSON.stringify(adjustments), checkinId])

    // Editing a check-in's date can move it out of chronological order relative to
    // the other check-ins, but week_number is not part of the UPDATE — so the row
    // keeps its old rank. That desyncs week_number from date order, which
    // progress:entries (ORDER BY week_number) and the Progress page's
    // "Current Weight"/first→latest math all rely on. submit/submitMissed keep
    // week_number == chronological rank; a date edit must too. Renumber the user's
    // check-ins by (date, id) whenever the date actually changed.
    if (dateChanged) {
      const ordered = db
        .prepare('SELECT id FROM weekly_checkins WHERE user_id=? ORDER BY check_in_date ASC, id ASC')
        .all([existing.user_id as number]) as { id: number }[]
      ordered.forEach((row, i) => {
        db.prepare('UPDATE weekly_checkins SET week_number=? WHERE id=?').run([i + 1, row.id])
      })
    }

    const saved = db.prepare('SELECT * FROM weekly_checkins WHERE id=?').get(checkinId) as Record<string, unknown>
    return { ...saved, adjustments: parseAdjustments(saved.adjustments) }
  })
}
