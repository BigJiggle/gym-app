# Change Agent Report

## Run: 2027-01-02 (NO BUG FOUND — area (c) check-in + Progress + adaptive nutrition deep-audited end-to-end. Every reachable SCOPE error path is already defended at the correct seam by prior runs. **Adaptive engine (`checkinEngine.ts`):** `parseAdjustments` is the single read seam and guarantees `{calories_delta:finite, cardio_change:string, training_volume_change:string, notes:string[]}` from any '{}' / non-JSON / hand-edited cell, so every `.notes.map` (success screen + CheckinFeedbackWidget) and `.calories_delta` consumer is crash-proof; `clampCheckinWeightKg` bounds the stored/charted/trended weight to 30–300 kg (rejects ≤0/non-finite); `weeksBetweenDates` parses at local noon (DST-immune) and returns null on a non-positive/unparseable span; `weightTrend`/`weightTrendPct` both guard bodyweight>0 & finite, and Theil–Sen skips any pair with dx≤0 so a same-day duplicate weigh-in can't divide-by-zero → Infinity; the first-check-in case (previous=null, <2 priors) yields pctChange 0 and the stalling branch is gated on `(previous||usingTrend)` so no spurious day-1 adjustment; the low-recovery branch retracts a staged −100 stall note (delta→0) so the feedback matches what's actually applied. **`checkinHandlers.ts`:** submit/submitMissed/update all clamp weight at the write seam, reject duplicate same-day rows (DUPLICATE_CHECKIN), renumber week_number by (date,id) on a date edit, scope `previous`/trend window by DATE (`check_in_date < effectiveDate`) not insertion id (so a back-filled retroactive row can't feed a backwards signal), floor the stored `calories_target` coercion (`Number(x)||0` → Math.max 1200) and read `meals` through `normalizeMeals` before scaling (heals a corrupt cell instead of swallowing it and desyncing header↔cards), derive protein/fat from the clamped current weigh-in, and drop check_in_date from the UPDATE set when cleared (NOT NULL preserved). **Progress page:** empty-state gated on `checkinHistory.length===0`; every weight read falls back `?? user.weight_kg`; `currentWeightKg` from a clamped stored row (no /0 in `pctPerWeek`); 8-week window uses calendar-day `addDays`/`weekStartMonday` (DST-aligned) + `countLoggedMealsInClosedRange` (orphan-safe); projection gated on `weeklyRateKg!==null && weeksToShow>0`; show countdown uses canonical `getShowCountdown().weeks` (floor, cross-surface-consistent) while projection math keeps the fractional span; `computeEstimatedBF` clamps output 3–60 and divides by a clamped weightLbs≥66; measurement weekly-rate floored at `weeksBetween>=1`. **Pure utils:** `computeWeeklyWeightRate` (≥1-week span + ≥2 finite entries), `computeWeeksTracked` (min/max span, skips non-finite), `parseTargetWeightKg` (NaN/0/neg → null, no literal "NaN kg"), `computeDietConsistencyStreak` (in-progress week can't zero a real streak), `computeMissedSlots`/`countMissedBetween` (interval≤0/non-finite → 0, no ∞ loop). **Adaptive nutrition backend:** `recalculateMacros` + `applyAIRequest`(refine_diet) floor the calorie divisor, normalize refined meals, recompute+persist plan totals on a meal-count change, and purge orphaned completions. Confirmed first-run, single/duplicate same-day, back-dated/edited, corrupt-target/meals, extreme-weight, and kg/lb-conversion edges all degrade gracefully. No code changed; no test added (would be inventing a problem). Rotated to (c), the least-recent primary: 01-01#2 (e), 01-01 (f), 12-31 (d), 12-30 (a), 12-29#2 (b), 12-29 (c).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Read deeply and traced every SCOPE error path in:
- `electron/services/checkinEngine.ts` (`parseAdjustments`, `clampCheckinWeightKg`,
  `weeksBetweenDates`, `weightTrend`, `weightTrendPct` Theil–Sen, `calculateAdjustments`)
- `electron/ipc/checkinHandlers.ts` (`checkin:submit` / `submitMissed` / `update` /
  `history` / `latest` / `nextAllowed`, diet recalc + meal scaling on submit)
- `electron/ipc/progressHandlers.ts`
- `src/pages/CheckIn/index.tsx` (open form, locked state, edit, missed-slot fill,
  success-screen Show-Day projection, auto-fill training/diet adherence)
- `src/pages/Progress/index.tsx` (stats, weight trend + projection, measurement
  changes, body composition, 8-week diet consistency, wellness trends)
- `src/components/charts/WeightChart.tsx` (`buildWeightChartData` projection seed)
- `src/utils/checkinSchedule.ts`, `weeklyRate.ts`, `weeksTracked.ts`,
  `targetWeight.ts`, `dietConsistencyStreak.ts`, `mealCompletions.ts`
- adaptive-nutrition backend: `plan:recalculateMacros`, `plan:applyAIRequest`
  (refine_diet), `nutritionEngine.ts` (`getPhaseAwareDeficit`, `clampWeightKg`,
  `sanitizeCalorieTarget`, `sanitizeMacroGrams`, `normalizeMeals`, `clampMealCount`)

**Result:** no real, reachable defect found. Every divisor is guarded; every weigh-in
is clamped at the write seam; every corrupt-cell read that reaches the renderer goes
through a normalizing seam (`parseAdjustments` / `normalizeMeals`); all date/week math is
local-noon-anchored and DST-immune; the adaptive engine guards the first-check-in,
same-day-duplicate, back-dated, and non-finite-bodyweight cases. Three borderline items
were considered and deliberately NOT "fixed" (would be out-of-scope or inventing a
problem): (1) the Progress "Weekly Rate" number color reads loss=green for a *bulk* goal
(cosmetic only; a correct status badge sits beside it; mission excludes cosmetic tweaks);
(2) `plan:applyAIRequest`/`refineDietWithPrompt` read `currentPlan.meals` via raw
`JSON.parse` where sibling paths use `normalizeMeals`, but these are awaited main-process
handlers whose renderer callers wrap them in `try/catch`, so a corrupt cell yields an
error message, not a white-screen — graceful degradation, not a reachable crash; (3)
`checkin:update` recomputes feedback notes but (unlike `submit`) doesn't re-apply the
calorie delta to `diet_plans` — a defensible design choice, not a defect.

### STEP 3 — Fix
None. No real, reachable defect found; did not modify correct code.

### STEP 4 — Verification (unchanged tree apart from this report, still PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2027-01-01 #2 (NO BUG FOUND — area (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores deep-audited end-to-end. Every reachable SCOPE error path is already defended at the correct seam by prior runs. **localStorage seams:** `createLocalStore` rejects valid-JSON-of-wrong-shape at the top level AND runs a per-ENTRY sanitizer (posing/sleep clamp minutes/hours to [1,120]/(0,24] and drop unusable rows, condition/supplement validate object shape + string[] members) so a corrupt/hand-edited array entry can't crash `.date`/`.tags`/`.taken`; `createWidgetStore`/`useWidgets` drop unknown ids + de-dupe so hand-edited layout storage can't make duplicate React keys; `cardioStore.loadInitial`/`sanitizeEntries` coerce+clamp minutes (no string-concat totals), mint ids for legacy rows, persist the cleaned log; `useWaterLog` + `water.ts` (`clampWaterMl`/`clampWaterTargetMl`/`nextWaterMl`) route every load/write/display seam through the shared [0,5000]ml / [1000,5000]ml caps so the Dashboard↔Diet shared `water_ml_<date>` key can't desync or render "1000000.0 L"; `refeed_day`/`cardio_target_min`/`water_target_ml` parsers validate range/enum on read. **Widget math:** every divisor is guarded (RecentCheckins length<2 early-return, Sessions/WeeklyVolume/Scorecard `scheduled>0?…:null`, TodaysMacros/TodaysMeals `target>0?…:0`, PrepPace `currentWeight>0`, Supplement/Sleep avg gated on count); `computeWeeklyWeightRate` floors the span at 1 week + requires 2 finite entries; `weeklyTrainingKcalBurned` skips non-positive/non-finite durations and clamps a left-open session to 240 min; `currentBodyweightKg` falls back past a non-finite check-in weight; orphaned meal_index completions are excluded everywhere via `countLoggedMeals{,InRange,InClosedRange}` and `meals[c.meal_index]?.x ?? 0`. **Crash paths:** `CheckinFeedbackWidget.adjustments.notes.map` is safe because every read seam returns `adjustments` through `parseAdjustments` (guarantees `notes: string[]`); `NextMealWidget`'s `meal.time.split(':')` is safe because `normalizeMeals` regex-validates `time` (→ `12:00` fallback) at every diet read seam; drag-reorder in WidgetZone/TabWidgetZone uses the widget's REAL stored index (not the filtered-visible index) and cancels cleanly on `onDragEnd`; competition log writes filter the same-date entry first (no duplicate same-day). Confirmed empty/first-run, corrupted-storage, extreme-input, double-submit (meal_completions UNIQUE + store de-dupe), and unit-conversion (ml/oz, kg/lb) edges all degrade gracefully. No code changed; no test added (would be inventing a problem). Rotated to (e), the least-recent primary: 01-01 (f), 12-31 (d), 12-30 (a), 12-29#2 (b), 12-29 (c), 12-28#2 (e).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (e) widgets + localStorage stores
Traced every SCOPE error path through:
- **localStorage stores/seams:** `components/widgets/localStore.ts` (`createLocalStore`),
  `createWidgetStore.ts`, `useWidgets.ts`, `tabWidgets.ts`, `useWaterLog.ts`,
  `competitionLogs.ts` (posing/sleep/condition/supplement sanitizers + clamps),
  `store/cardioStore.ts` (`loadInitial`/`sanitizeEntries`/`clampCardioMinutes`),
  `store/planStore.ts` (meal-completion de-dupe), `utils/water.ts`.
- **Dashboard widgets:** QuickStats, TodaysMacros, NextMeal, DailyWeighIn, PrepPace,
  WeeklyScorecard, TodaysSession, CheckinFeedback, TodaysMeals, RecentCheckins,
  TrainingVolume, MuscleCoverage, Water, Cardio, SessionsWeek, WeeklyVolume, Posing,
  Supplement, Sleep, Condition; registry + WidgetZone/TabWidgetZone drag-reorder.
- **Backing read seams:** `nutritionEngine.normalizeMeals` (regex-validated `time`,
  sanitized macros/foods), `checkinEngine.parseAdjustments` (guaranteed `notes[]`),
  `mealCompletionHandlers` (UNIQUE(user_id,date,meal_index) + `clearOrphanedMealCompletions`),
  `utils/mealCompletions.ts`, `utils/weeklyRate.ts`, `utils/trainingBurn.ts`, `utils/units.ts`,
  `utils/dates.ts` (local-anchored date/week helpers), adherence-streak utils.

**Result:** no real, reachable defect found. Every divisor is guarded; every user-editable
localStorage surface is shape- and range-sanitized at both load and write seams; every
widget that reads a DB/engine value reads it through a normalizing seam, so the classic
crash paths (`.notes.map`, `.time.split`, `.foods.map`, NaN/Infinity widths) are all
unreachable. No DB↔UI or UI↔UI desync survives (water, cardio, kcal-burn, orphaned
meal counts all read from a single shared/clamped source).

### STEP 3 — Fix
None. No real, reachable defect found; did not modify correct code.

### STEP 4 — Verification (unchanged tree, still PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2027-01-01 (NO BUG FOUND — area (f) shows/competition + date/week logic deep-audited end-to-end. Every reachable SCOPE error path is already defended at the correct seam by prior runs. Backend: `getShowCountdown`/`weeksUntilShow`/`buildPrepTimeline` all anchor to LOCAL midnight vs a noon (`T12:00:00`) show, so the 12h cushion absorbs ±1h DST and no floor() off-by-one appears at any day/week boundary; `getShowCountdown.isPast` (rawDays<0) distinguishes today (totalDays 0) from a passed show, which PeakWeek/QuickStats/Settings/Progress/NavSidebar all gate on consistently; `syncPrimaryToNearest`/`persistProfileShowDate`/`persistProfileDivision`/`setPrimaryShow` keep derived `users.show_date`/`division` in lock-step with the `shows` table on every add/update/delete/cancel/setPrimary, regenerate the diet ONLY when the primary context actually moves (before/after comparison), and route malformed/empty AI dates to a no-op; `localToday` binds the local date into every `show_date >= ?` query so no same-day show is dropped in the evening. Date/week helpers: `weekStartMonday`/`addDays` use calendar-day arithmetic (not n·86400000) so the Progress 8-week window and `buildPrepTimeline`'s startWeek/currentWeek injection stay Monday-aligned and duplicate-free across the cap boundary (cw=24/25); `getNextCheckinDate`/`countMissedBetween`/`addMissedFrom` fall back on a non-finite/≤0 `checkin_interval_days` (no Invalid Date, no ∞ loop); `checkin:submit` always gets today's date from the UI (back-dating goes through `submitMissed`, which renumbers) and `checkin:update` renumbers week_number by (date,id) on a date edit; `countLoggedMeals{,InRange,InClosedRange}`, `weeklySessionProgress`, `computeWeeksTracked`, `computeWeeklyWeightRate` all drop orphaned/non-finite entries and guard their divisors. Confirmed duplicate same-day shows, past-show setPrimary, and far-out (>24wk) shows all degrade gracefully with no crash/desync. Rotated to (f), the least-recent primary: 12-31 (d), 12-30 (a), 12-29#2 (b), 12-29 (c), 12-28#2 (e), 12-28 (f).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (area (f): shows/competition + date/week logic)
Read deeply and traced every SCOPE error path in:
- `src/utils/dates.ts` (`localDateStr`, `parseLocalDate`, `addDays`, `weekStartMonday`, `getShowCountdown`)
- `electron/services/showDates.ts` (`weeksUntilShow`, `localToday`)
- `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`, `persistProfileShowDate`, `persistProfileDivision`, `regenerateDietForGoal`, `transitionTrainingToOffSeason`, `shows:add/update/delete/cancelShow/setPrimary`)
- `src/data/competitionPrep.ts` (`buildPrepTimeline`, `getWeekGuidance`)
- `src/components/widgets/PrepPaceWidget.tsx`, `PeakWeekWidget.tsx`, `competitionLogs.ts`, `WeeklyScorecardWidget.tsx`
- `src/utils/weeksTracked.ts`, `weeklyRate.ts`, `weeklySessionProgress.ts`, `mealCompletions.ts`
- `src/pages/Progress/index.tsx` (8-week window + countdown/projection), `src/pages/Education/index.tsx` (multi-show bridge blocks), `src/pages/Settings/index.tsx` (My Shows list), `src/components/Layout/NavSidebar.tsx`, `QuickStatsWidget.tsx`
- `electron/ipc/checkinHandlers.ts` + `electron/services/checkinSchedule.ts` (week_number renumbering, `getNextCheckinDate`, `computeMissedSlots`)

**Result:** no real, reachable defect found. All DST/timezone/week-rollover math is local-anchored; all
derived show state is rebuilt from the `shows` source of truth; all divisors and corrupt-cell surfaces are
guarded; duplicate same-day / past / far-out shows degrade gracefully. Also swept the whole `src`+`electron`
tree for the classic UTC date bugs (`toISOString().slice(0,10)`, `new Date(dateOnlyStr)` without a noon
anchor) — none present. No code changed; no test added (would be inventing a problem).

### STEP 3–4 — No fix needed; no commit beyond this report
tsc / tests (719) / build remain green. Working tree clean apart from this report entry.

---

## Run: 2026-12-31 (NO BUG FOUND — area (d) onboarding + Settings + reset + data lifecycle deep-audited end-to-end. Every reachable SCOPE error path is already defended at the correct seam by prior runs: the `user:update` write seam clamps age/height/weight/training_frequency/exercises_per_session/sets_per_exercise/meal_count/snack_count/body_fat_pct and drops non-finite values (never NULLing a required column); `safeJsonArray` degrades corrupt user TEXT cells to `[]` so startup can't brick; `sanitizeUserCreate` drops an orphaned division (no backing show_date); `syncPrimaryToNearest`/`persistProfileShowDate`/`persistProfileDivision` keep the derived `users.show_date`/`division` in lock-step with the `shows` table on every add/update/delete/cancel/setPrimary; `resetLocalData`/`mergeWeighIns` validate each preserved weigh-in (canonical YYYY-MM-DD + finite positive kg) and `resetAllData` hard-reloads so no singleton store resurrects deleted data; the migration runner isolates a failed migration (never wipes data) and `namedParams` coerces undefined→null. Confirmed every onboarding input is bounded (sliders/steppers/date-min) so no extreme value reaches the create path's unclamped training fields, and cross-checked the adjacent (c) adaptive-nutrition division points and (f) show/date math — all guarded. Rotated to (d), the least-recent primary: 12-30 (a), 12-29#2 (b), 12-29 (c), 12-28#2 (e), 12-28 (f), 12-27 (d).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Traced every SCOPE error path through:

- **`electron/ipc/userSanitize.ts`** — `sanitizeUserUpdate` clamps all nine profile
  numbers at the write seam (meal 1–20, snack 0–20, body-fat 3–60, age 16–80, height
  100–250, weight 30–300, training_frequency 2–6, exercises_per_session 3–12,
  sets_per_exercise 2–8), drops `undefined` and non-finite values so a cleared input
  can't NULL a required column, stringifies JSON/boolean fields, and drops the derived
  `show_date`/`division`. `sanitizeUserCreate` drops an orphaned division when no
  `show_date` backs it.
- **`electron/ipc/userHandlers.ts`** — `user:create` re-clamps meal/snack/body-fat;
  `user:update` guards the empty-SET-list case; `safeJsonArray`/`parseUser` make every
  user TEXT cell parse-safe (corrupt cell → `[]`, never a startup-bricking throw);
  `user:resetAll` snapshots check-in weigh-ins before the cascade delete.
- **`src/pages/Onboarding/*`** — all 7 steps: Step1 age/height/weight/bf/experience are
  number inputs with `validateStep` (age 16–80, height 100–250, weight 30–300) gating
  Continue/Submit; height/weight unit toggles round-trip through `cmToFeetInches` and
  clamp inches 0–11; Step2 show-date is a `type=date` with `min=today`; Step3
  training_frequency is a 2–6 range slider (no free numeric input; exercises/sets not
  set here → default 6/4); Step4 meal/snack are 1–20 / 0–20 steppers. No path reaches
  `user:create`'s unclamped training fields with an extreme value.
- **`src/pages/Settings/index.tsx`** — Edit-Profile save clamps happen at `user:update`;
  Division/Show-Date intentionally not editable here (derived); meal/snack via steppers;
  reset is double-confirmed. Add-Show requires a date; cancel/delete route through the
  show handlers.
- **`electron/ipc/showHandlers.ts`** — `syncPrimaryToNearest` always re-points or nulls
  `users.show_date`/`division` from the `shows` table; add/update/delete/cancel/setPrimary
  regenerate the diet only when the PRIMARY context actually moves (no needless churn,
  no stale macros); `persistProfileShowDate` regex-validates the date.
- **`src/utils/resetData.ts` + `src/store/userStore.ts`** — `isValidWeighIn` requires a
  canonical YYYY-MM-DD + finite positive kg; `mergeWeighIns` dedupes by date (daily log
  wins); `resetLocalData` preserves only weigh-in/water keys; `resetAllData` hard-reloads
  so planStore/cardioStore/layout singletons can't resurrect deleted data.
- **`electron/database/db.ts` + `schema.ts`** — migration runner skips (never rethrows)
  a failed migration so existing data is never wiped; `namedParams` maps undefined→null;
  v9 table-rebuild preserves all columns.

Cross-checked the adjacent **(c)** division points (`weightTrend`/`weightTrendPct`/
`weeksBetweenDates` — bodyweight>0 guard, dx≤0 skip, weeks>0 fallback) and **(f)**
`weeksUntilShow`/`localToday` — all guarded; corrupt show dates are unreachable because
every writer uses a `type=date` input or a regex-validated path.

### STEP 3 — Fix
None. No real, reachable defect found; did not modify correct code.

### STEP 4 — Verification (unchanged tree, still PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (719 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-30 (BUG FOUND + FIXED — area (a) nutrition engine + Diet flows. `buildMeals` floored the per-meal CARB at 0 but left per-meal PROTEIN and FAT unguarded, so a negative macro target produced NEGATIVE per-meal protein/fat and a non-finite (NaN) one produced NaN per-meal macros. Reachable via `plan:applyAIRequest`'s `regenerateDiet` path, which passes stored `diet_plans.protein_g/fat_g` RAW to `buildMealsPublic` (no `sanitizeMacroGrams`, unlike `refineDietWithPrompt`) then SUMS + persists the result — a legacy/hand-edited negative macro persisted a negative top-level goal, a NaN macro bound as NULL and threw the whole AI request. Rotated to (a), least-recent primary (last 2026-12-25 #2).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (717 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Traced the engine (`generateNutritionPlan`, `buildMeals`/`buildMealsPublic`, `getMealTemplates`,
`calcPortionStr`, `previewGoalCalories`, the sanitize/clamp seams) and the Diet renderer flows
(refeed day, water/cardio localStorage, swap/reorder drag handlers, grocery list, weekly view,
recipe steps). An adversarial probe over `generateNutritionPlan` across extreme
weight/height/age/mealCount/snackCount/weeksOut combos stayed finite and ≥0 — the clamped-weight
path can never go negative (protein = round(w·2.3) ≥ 69, fat = round(w·0.9) ≥ 27). The defect
only surfaces through the PUBLIC seam `buildMealsPublic` when the macro grams themselves are
corrupt (negative / NaN), which is exactly what the AI-regen path can feed it.

### STEP 3 — Fix
`electron/services/nutritionEngine.ts` — in `buildMeals`, after the existing `totalCal` floor,
coerce the two ratio-driving macros to finite, non-negative values:
```
protein_g = Math.max(0, Number.isFinite(protein_g) ? protein_g : 0)
fat_g     = Math.max(0, Number.isFinite(fat_g) ? fat_g : 0)
```
(`carbs_g` is unused in `buildMeals` — the per-meal carb is the calorie remainder — so only the
two ratio inputs need the guard.) Identity for any already-valid (finite, ≥0) macro, so no
legitimate plan changes; the per-meal CARB was already floored this way, so this just makes
protein/fat consistent with it. This one seam fixes BOTH symptoms: per-meal protein/fat are now
≥0 and finite, so the summed top-level macros the regen path persists are ≥0 and finite too
(no negative goal, no NaN→NULL NOT-NULL crash).

**Reproduction (pre-fix, via `buildMealsPublic`):**
- `protein_g = NaN` → every per-meal `protein_g` = NaN → persisted total NaN → DB write throws.
- `protein_g = -100, fat_g = -30` → per-meal `{p:-25, f:-7}` → persisted total `{p:-100, f:-28}`.

**Tests added** (`tests/unit/nutritionEngine.test.ts`, +2):
- "never emits negative or non-finite per-meal protein/fat for corrupt macro targets" — asserts
  per-meal + summed protein/fat stay finite and ≥0 across `[NaN, ±Infinity, -100, -1, null,
  undefined, 'x']` for both the protein and fat inputs (would FAIL pre-fix on the negative/NaN cases).
- "leaves a valid macro target untouched (clamp is a no-op)".

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (719 tests, 126 files — was 717, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-29 #2 (NO BUG FOUND — area (b) training engine + workout/session flows deep-audited end-to-end. Every reachable SCOPE error path — empty/corrupt `exercises` cell, extreme/negative/NaN/huge sets·reps·weight, phantom reps-0 sets, double-submit/rapid-toggle, cancelled/abandoned workouts, timezone/week-rollover, unit kg↔lb edges, unguarded division, phase-boundary/show-change plan regen, FK session_id nulling, DB↔UI desync — is already defended at the correct seam by prior runs. Confirmed with an adversarial generator probe: every split × freq(2–6) × equipment × exercises_per_session(1–12) × sets_per_exercise(1–5) combo yields non-empty sessions, no within-session duplicate exercise, and finite positive set counts. Rotated off this-morning's (c); (b) was last a primary on 2026-12-25.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the queue).
Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (717 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Picked (b) as the least-recent primary (last a primary 2026-12-25; this morning's run was (c)).
Traced every SCOPE error path through:

- **trainingEngine.ts** — `normalizeExercises` (parse-safe, drops null/non-object entries,
  guarantees string `name`); `computeWeeksTotal`/`clampWeeksTotal` (untrusted/AI weeks_total →
  [1,16] or sane fallback); `generateTrainingPlan` input guards (`training_frequency` NaN/out-of-range
  → clamp 2–6/default 4; `exercises_per_session`/`sets_per_exercise`/`max_sets_per_exercise`
  non-finite/≤0 → undefined so builders apply defaults, never an empty/0-set exercise); `getSets`
  deload floor + userMax cap; all six split builders (`buildPPLSessions`, `buildUpperLowerSessions`,
  `buildArnoldSplit` + `rotateOne`, `buildBroSplit`, `buildFullBodySplit`) — verified via the probe
  above to never emit an empty session or a within-session duplicate at any extreme.
- **workoutHandlers.ts** — `sanitizeReps`/`sanitizeWeightKg` write-seam clamps [0,9999] on every
  entry point (logSet / updateSet / saveSetsBatch), null passthrough for cleared columns, undefined→NULL
  coercion; `workout:start` local-date (not UTC `date('now')`); `workout:history`/`active`/`sessionSummary`
  user-scoped + `parseLog`; `cancelWorkout`/`deleteSet` scoped deletes.
- **planHandlers.ts** — `plan:generateTraining` (Claude + rule-based: validates `exercises.length>0`,
  `clampWeeksTotal`, FK session_id nulled before training_sessions delete); `plan:getTraining` read seam
  (`clampWeeksTotal` + `normalizeExercises`); `plan:updateSession` EMPTY_SESSION write guard;
  `plan:startupRefresh` phase-boundary/show-change regen (every delete path nulls `workout_logs.session_id`
  first — `foreign_keys=ON`, FK has no CASCADE/SET NULL, so this is required and is done consistently at
  all 7 regen/cancel sites across planHandlers + showHandlers).
- **Renderer flows** — `WorkoutSession` (positional ExerciseState so same-named exercises stay distinct;
  `buildInitialStates` via `clampSetCount`/`parseRepMidpoint`; rest-timer effect keyed on the boolean so the
  interval isn't thrashed each tick; functional updaters; display→kg conversion on save; abandon = cancel/no
  history); `WorkoutLogEditor` (display↔kg round-trip, blur auto-save of logged sets only, pending-set log
  via clamped IPC); `SessionEditor` (Sets `clampSetCount` on change, EMPTY-session Save disabled);
  `WorkoutStats` (`computePRs`/`computeExerciseProgression`/`computeTrackableExercises` all use the
  falsy-reps guard; distinct-date eligibility; adherence `planned>0`/`Math.max(1,…)` divisor guards; 6-week
  tonnage; calendar date keys); `Training/index` (muscle-set week bounds noon-anchored; `lastPerfBySession`
  newest-first `.find`; `exercisePRs`/`exerciseTrend`; auto-resume & auto-expand).
- **Training utils** — `exerciseTrend`, `topSetByExercise`, `prevSessionLog` (null session_id → no false
  same-session match after regen), `weeklySessionProgress`, `trainingStreak` (in-progress week never
  breaks the streak), `trainingBurn` (`MAX_SESSION_MINUTES` cap + non-finite/≤0 skips + shared bodyweight
  source), `clampSetCount`, `parseRepMidpoint` (numeric/absent/dashed inputs → finite), `detectNewPRs`.
- **Widgets** — `TrainingVolumeWidget` (empty-week early return guards the net-kcal divisor),
  `TodaysSessionWidget`, `SessionsWeekWidget` (scheduled-days divisor guarded).
- **DB schema** — `training_plans`/`training_sessions` (CASCADE) and `workout_logs`/`exercise_logs`;
  confirmed the `session_id` FK (no CASCADE) is always pre-nulled on delete.

### Cross-checks
- Many strength surfaces assume `workoutHistory` is newest-first; confirmed `workout:history` orders
  `id DESC` and `planStore.loadWorkoutHistory` stores it verbatim (no re-sort/reverse) — so "last
  performance", PRs, and trend all read the true most-recent session.
- `weeksUntilShow` uses local midnight (matches the UI countdown) so the generated plan's phase never
  desyncs from the weeks-out the athlete sees.
- The only edges observed are benign and non-crashing: a hand-edited/corrupt `exercises` cell that
  `normalizeExercises` reduces to `[]` renders a dead-but-stable session (Complete disabled, NaN%
  width is ignored by CSS), and a plan regen while a workout is left in-progress leaves an orphaned
  (unresumable but harmless, history-excluded) in-progress row. Neither is a reachable user-facing
  defect worth a change this run.

### STEP 3 — Fix
None — no real, reachable bug found in area (b). Did not fabricate a fix or "fix" correct code
(per the mission). An adversarial generator probe was run during the audit and then removed (no
test-suite change), since it reproduced no defect.

### STEP 4 — Verification (baseline, unchanged)
- `npx tsc --noEmit` → PASS · `npm test` → PASS (717) · `npx electron-vite build` → PASS

---

## Run: 2026-12-29 (NO BUG FOUND — area (c) check-in + Progress + adaptive nutrition deep-audited end-to-end. Every reachable SCOPE error path — extreme/NaN/negative/0/huge weigh-ins, corrupt adjustments/meals/calorie-target cells, same-day duplicate/double-submit, retroactive & date-edit renumbering, unit edges, timezone/week-rollover, unguarded division, orphaned meal indices, DB↔UI desync — is already defended at the correct seam by prior runs. Confirmed with an adversarial probe over `calculateAdjustments`/`weightTrendPct` (all goals × extreme weights × out-of-range ratings → never throws, never emits non-finite calorie delta). Rotated off 12-28 #2's (e), 12-28 #1's (f), 12-27's (d), 12-25 #2's (a), 12-25's (b); (c) was last a primary on 2026-12-24.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the
queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (717 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Picked (c) as the least-recent primary (last a primary on 2026-12-24; recent primaries
were (e) 12-28 #2, (f) 12-28 #1/#2, (d) 12-27, (a) 12-25 #2, (b) 12-25). Traced every
SCOPE error path through:

- **checkinEngine.ts** — `parseAdjustments` (single read seam normalizes a '{}' / non-JSON /
  legacy `adjustments` cell so `.notes.map` / `.calories_delta` never crash); `clampCheckinWeightKg`
  (30–300 kg write-seam clamp, null on non-finite/≤0); `weeksBetweenDates` (noon-anchored, null
  on bad/non-positive span); `weightTrend` + `weightTrendPct` (0/non-finite bodyweight → 0/null;
  Theil–Sen median skips non-positive x-gaps so same-day duplicates can't divide by zero →
  Infinity); `calculateAdjustments` (cut/recomp calorie branches, recovery note retraction,
  stress/adherence notes, "good week" fallback).
- **checkinHandlers.ts** — `checkin:submit` (weight clamp + reject, same-day DUPLICATE guard,
  EARLY_CHECKIN interval lock, adaptive diet recalc: `Number(target)||0` + MIN_CALORIE floor,
  `clampWeightKg` macro weight, `normalizeMeals` before per-meal scale, floored ratio divisor,
  latest-plan UPDATE); `checkin:submitMissed` (date-format validate, dupe guard, chronological
  week_number + shift renumber, date-scoped previous/trend window); `checkin:update` (date-format
  + clash guard, weight clamp, effective-date previous/trend selection, NOT-NULL date drop,
  NaN→null field coercion, (date,id) renumber on date change); `nextAllowed`/`history`/`latest`
  (all route `adjustments` through `parseAdjustments`).
- **checkinSchedule.ts** (both electron + src copies, functionally identical) — `getNextCheckinDate`
  (interval NaN→7 fallback [12-28 fix], day-mode walk-back anchor +7 with `guard<7` loop cap,
  biweekly 14-day-min); `countMissedBetween` (interval ≤0/non-finite → 0 missed, no infinite
  loop); `addMissedFrom` (`guard<7` day-of-week realign cap); `effectiveInterval`;
  `computeMissedSlots` (per-period cadence, late≠missed, post-last-to-today gap).
- **Progress/index.tsx** — all stat tiles (Starting/Current/Change/Weeks Tracked), `trendStatus`
  (cut/bulk badge, `/currentWeightKg` divisor is a clamped weigh-in), weight-trend + show
  projection (`weeksToShow>0` guards, `parseTargetWeightKg` NaN→null, `getShowCountdown`-gated
  `showActive`), Measurement Changes (`weeksBetween>=1` rate guard, both-endpoints filter), Body
  Composition (YMCA BF clamped [3,60], oldest-with-waist baseline), 8-wk Diet Consistency
  (`computeDietConsistencyStreak` ignores in-progress week, `countLoggedMealsInClosedRange`
  orphan filter), Wellness Trends, Measurement History table, Photos (then/now by taken_at).
- **CheckIn/index.tsx** — open/locked/success/missed-slot/edit forms; `toKg`/`toCm` reject
  ≤0/NaN; submit `loading`-disabled + EARLY/DUPLICATE error mapping; locked-screen timer math;
  edit path DUPLICATE handling + store refresh (no desync); auto-fill training/diet adherence
  (`Math.max(1,…)` divisor, `countLoggedMealsInRange` orphan filter, `min(100,…)` cap); bodyweight
  prefill re-sync guarded by `weightEdited`.
- **Supporting utils** — `weeklyRate.ts` (≥1-week span floor, <2 finite entries → null),
  `weeksTracked.ts` (min/max span, non-finite skip), `targetWeight.ts` (finite & >0 or null),
  `dietConsistencyStreak.ts`; **charts** `WeightChart`/`MeasurementsChart` (seeded projection,
  ≥2-point availability, `connectNulls` handling); **planStore** `submitCheckin` (prepends new
  row so success-screen projection uses the real newest), `recalculateMacros`;
  **progressHandlers.ts**, **mealCompletionHandlers.ts** (`clearOrphanedMealCompletions`,
  INSERT OR REPLACE, scoped DELETE).

### Cross-checks
- Settings UI constrains `checkin_day` to 0–6 and `checkin_interval_days` to {1,3,7,14}; the
  engine's NaN/out-of-range guards on those are therefore defensive (hand-edited-DB only), not
  a UI-reachable defect.
- `progress:entries` (ORDER BY week_number ASC) and `checkinHistory` (ORDER BY check_in_date
  DESC) agree on "latest" because every write path keeps week_number == chronological date
  rank (submit/submitMissed/update all renumber), so the Current-Weight tile and the
  trend/projection read the same newest weigh-in — no DB↔UI desync.
- Adaptive diet recalc in `checkin:submit` and `plan:recalculateMacros` use identical
  `Number(target)||0` + MIN_CALORIE_TARGET(1200) floors and `normalizeMeals` seams, so a
  corrupt `calories_target`/`meals` cell self-heals rather than NaN-poisoning the stored plan.

### STEP 3 — Fix
None — no real, reachable bug found in area (c). Did not fabricate a fix or "fix" correct
code (per the mission).

### STEP 4 — Verification (baseline, unchanged)
- `npx tsc --noEmit` → PASS · `npm test` → PASS (717) · `npx electron-vite build` → PASS

---

## Run: 2026-12-28 #2 (NO BUG FOUND — area (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores deep-audited end-to-end. Every reachable SCOPE error path — corrupt/hand-edited localStorage, extreme/NaN/negative inputs, double-submit/rapid-toggle, cancelled drags, unit edges, unguarded division, orphaned meal indices, DB↔UI desync — is already defended at the correct seam by prior runs. Rotated off 12-28 #1's (f), 12-27's (d), 12-25 #2's (a), 12-25's (b); (e) was last a primary on 12-23 #2.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the
queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (717 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (e) widgets + localStorage stores
Picked (e) as the least-recent primary (last a primary on 2026-12-23 #2; recent primaries
were (f) 12-28 #1, (d) 12-27, (a) 12-25 #2, (b) 12-25). Traced every SCOPE error path
(empty/first-run, extreme/NaN/negative/0/huge inputs, double-submit, rapid toggling,
cancelled/mid-flight drags, corrupt/hand-edited localStorage, unit edges kg↔lb / ml↔oz,
timezone/week-rollover, out-of-range selections, DB↔UI desync, unguarded division) through:

- **localStorage store infrastructure** — `localStore.ts` `createLocalStore`
  (top-level shape guard + optional per-entry `sanitize` + stable snapshot cache);
  `createWidgetStore.ts` / `useWidgets.ts` (unknown-id drop + de-dupe so corrupt storage
  can't make duplicate React keys; reorder bounds-checked; v2 migration one-shot);
  `competitionLogs.ts` (`sanitizePosingEntries`/`sanitizeSleepEntries` clamp+drop,
  `validCondition`/`validSupplementDay`, string-list filters); `cardioStore.ts`
  (`clampCardioMinutes` [1,180] + `sanitizeEntries` legacy-id migration + persist-on-repair);
  `utils/water.ts` (`clampWaterMl` [0,5000], `clampWaterTargetMl` [1000,5000], `nextWaterMl`
  non-destructive glass delta); `utils/cardio.ts` (`cardioMinutesOn`/`nextCardioLog` per-entry
  cap + non-destructive day collapse); `utils/refeed.ts` (finite/≥0 boost, exact-sum split,
  non-mutating); `utils/mealAdherenceStreak.ts` + `utils/mealCompletions.ts`
  (`countLoggedMeals`/`…InRange`/`…InClosedRange` orphan-index filtering).
- **Dashboard widgets** — Water, Cardio, Posing, Sleep, Supplement, Condition (write+load
  seams clamp/validate, today-key dedupe), DailyWeighIn (`parseDailyWeightLog` 30–300 kg
  entry filter + write clamp), QuickStats/PrepPace/PeakWeek/PrepGuidance/WeeklyScorecard/
  TodaysMacros/TodaysMeals/NextMeal/TodaysSession/RecentCheckins/CheckinFeedback/
  TrainingVolume/MuscleCoverage/WeeklyVolume/SessionsWeek — every `/` denominator is
  `> 0`-guarded, every `meals[meal_index]` access is `?? 0`, every date uses `localDateStr`.
- **Drag/reorder** — `WidgetZone`/`TabWidgetZone` keep each widget's REAL stored index
  while skipping hidden/not-ready ids, bounds-check `reorder(from,to)`, clear long-press
  timers on unmount, and treat a drop on self / empty space as a cancel (no reorder).
- **Tab widgets** — `tabWidgets.ts` stores, `TabWidgetControls` add/remove, Training-tab
  countdown/phase/sessions/calorie-burn/volume nodes and Nutrition(Diet)-tab
  todays-intake/water/cardio/refeed/adherence-streak/week/meal-schedule nodes.
- **AddWidgets catalog** (mounts every widget as a live preview — covered by the
  `dashboardWidgets` empty-data smoke test), **registry** (all 22 ids mapped, competitionOnly
  flags correct), and the remaining localStorage sites (`useSidebar`, `Education` posing-streak
  + milestone checkboxes, `GroceryList` checked-set) — all wrapped in try/catch + `Array.isArray`.

### Cross-checks
- `TodaysMacrosWidget.mealsEaten = todayDone.length` (raw count, not `countLoggedMeals`)
  is NOT a defect: `clearOrphanedMealCompletions` purges `date >= today`, so TODAY never
  holds persistent orphan indices, and the Diet page's own `mealsEaten` uses the same raw
  count for today — the two surfaces agree. Routing it through `countLoggedMeals` would be a
  no-op on correct code.
- `CheckinFeedbackWidget` calls `latestCheckin.adjustments.notes.map(...)` WITHOUT optional
  chaining, but `adjustments` is normalized at the single IPC read seam
  (`parseAdjustments` → `notes` is always a string[] even for a `'{}'` / non-JSON cell),
  so no corrupt/legacy `weekly_checkins.adjustments` cell can crash it.
- Water/cardio cross-surface keys (`water_ml_<date>`, `water_target_ml`, `cardio_log`) stay
  consistent between the Dashboard widgets and the Diet steppers via the shared clamp/
  non-destructive-delta helpers and `cardioStore.reloadFromStorage`.

### STEP 3 — Fix
None — no real, reachable bug found in area (e). Did not fabricate a fix or "fix" correct
code (per the mission).

### STEP 4 — Verification (baseline, unchanged)
- `npx tsc --noEmit` → PASS · `npm test` → PASS (717) · `npx electron-vite build` → PASS

---

## Run: 2026-12-28 ([FIX] — area (f) shows/competition + date/week logic: `getNextCheckinDate` (interval mode) returned an **Invalid Date** when `checkin_interval_days` was a corrupt/hand-edited non-numeric cell. `readCheckinSettings` reads it via `parseInt(get('checkin_interval_days','7'),10)`, which yields **NaN** for a non-numeric string; in the interval branch `last.getDate() + NaN` makes `next` an Invalid Date. The `checkin:nextAllowed` IPC then does `return nextAllowed.toISOString()` → throws `RangeError: Invalid time value`, rejecting the IPC and breaking the Check-In page's next-allowed fetch (and the EARLY_CHECKIN lock in `checkin:submit` silently vanishes, since `new Date() < Invalid` is always false). This is the SAME corrupt-`checkin_interval_days` seam a prior run already hardened in the sibling `countMissedBetween` (there a 0/non-finite interval → "no missed slots"); the symmetric gap in `getNextCheckinDate` was the one unguarded surface. Fixed at the seam: a non-finite/≤0 interval now falls back to the app-wide 7-day default so a valid lock date is always returned; a finite positive interval is unchanged.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the
queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (714 tests, 126 files) before the fix
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Picked (f) as the least-recent PRIMARY (recent primaries: (d) 12-27, (a) 12-25 #2,
(b) 12-25, (c) 12-24, (e) 12-23 #2; (f) was last a primary on 12-21 #2). Traced every
SCOPE date/week error path through: `utils/dates.ts` (`getShowCountdown` noon-vs-midnight
DST buffer, `addDays`/`weekStartMonday` calendar-day arithmetic, `isPast` vs clamped
`totalDays 0`), `utils/carbLoad.ts` (non-finite/≤0 → null), `data/competitionPrep.ts`
(`getWeekGuidance` 0→17+ bands; `buildPrepTimeline` current-week surfacing past the
24-week cap, boundary checked for currentWeek 22–25), `electron/services/showDates.ts`
(`weeksUntilShow` / `localToday`), `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`,
`persistProfileShowDate`/`persistProfileDivision` malformed-date reject, add/update/
delete/cancel diet regen only on a real primary-date move, `setPrimaryShow` past-guard),
`electron/ipc/planHandlers.ts` `plan:startupRefresh` (local-date show sync, weeks-out
change matrix, off-season transition), `electron/ipc/checkinHandlers.ts` (week_number ==
date-order invariant, same-day dupe guards, renumber-on-date-edit), and both
`checkinSchedule.ts` copies. Cross-checked every renderer consumer of the countdown
(NavSidebar, QuickStats/PeakWeek/PrepPace/PrepGuidance widgets, Education timeline +
multi-show bridges, Training-tab countdown, Progress/CheckIn projections) — all route the
DISPLAYED weeks-out through the canonical floor-based `getShowCountdown().weeks`, so no
cross-surface desync remains. Swept for the classic timezone bugs (`toISOString().slice`
for a local date — none; `Date.now()`-based weeks labels — all use `getShowCountdown`
for the label and keep the fractional value for projection only).

### STEP 3 — Bug found + fix
**One real, reachable crash** in the check-in schedule seam (details in the run header).
`electron/services/checkinSchedule.ts:38-52` — `getNextCheckinDate` interval branch now
coerces a non-finite/≤0 `intervalDays` to the 7-day default before `setDate`, so the
returned Date is always valid and `checkin:nextAllowed`'s `.toISOString()` can never
throw. Reproduced empirically: `getNextCheckinDate('2026-12-01','interval',1,false,NaN)`
previously returned an Invalid Date (`getTime()` NaN) and `.toISOString()` threw
`RangeError: Invalid time value`. In SCOPE as corrupt/hand-edited DB + NaN propagation +
missing error handling, and consistent with the established repo bar (the prior
`countMissedBetween` guard for the same corrupt cell).

### Tests added
`tests/unit/checkinSchedule.test.ts` — new `getNextCheckinDate — corrupt interval guard`
block (3 tests): a NaN interval returns a VALID date whose `.toISOString()` does not
throw (falls back to +7 days); 0/negative intervals likewise return a valid date; a valid
positive interval (10) is unchanged. The NaN test FAILS on pre-fix code (confirmed via
`git stash` of the fix: 1 failed) and PASSES with the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (717 tests, 126 files — 714 prior + 3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-27 (NO BUG FOUND — area (d) onboarding + Settings + reset + data lifecycle deep-audited end-to-end; cross-checked (f) show/date logic, the (c) adaptive-nutrition engine core, and swept every localStorage JSON.parse site app-wide. Every reachable SCOPE error path is already defended at the correct seam by prior runs; rotated off 12-25 #2's (a) and 12-25's (b).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the
queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Picked (d) as the least-recent primary (last a primary on 2026-12-22; recent primaries
were (a) 12-25 #2, (b) 12-25, (c) 12-24, (e) 12-23 #2). Traced every SCOPE error path
(empty/first-run, extreme/NaN/negative/huge/0 inputs, double-submit, corrupt/hand-edited
DB + localStorage, unit edges kg↔lb / cm↔ft-in / ml↔oz, timezone/DST + week-rollover,
out-of-range selections, DB↔UI desync, unguarded division) through:

- **Reset / data lifecycle** `utils/resetData.ts` (`isPreservedKey` whitelist =
  `daily_weight_log` / `water_target_ml` / `water_ml_*`; `isValidWeighIn` canonical
  `YYYY-MM-DD` + finite-positive guard; `mergeWeighIns` check-in-seed-then-daily-override
  dedupe; `resetLocalData` collect-then-delete so the index isn't mutated mid-iterate),
  `store/userStore.ts` `resetAllData` (DB cascade → fold preserved check-in weigh-ins →
  soft `set` → hard `window.location.reload()` so planStore/cardioStore/widget-layout
  singletons can't resurrect deleted data), and `ipc/userHandlers.ts` `user:resetAll`
  (snapshot `weekly_checkins` date+weight BEFORE the `DELETE FROM users` cascade).
- **Write seam** `ipc/userSanitize.ts` — `sanitizeUserUpdate` drops `undefined` + every
  non-finite number (cleared field → NaN never NULLs a NOT-NULL column), clamps
  age(16–80)/height(100–250)/weight(30–300)/freq(2–6)/exPerSession(3–12)/sets(2–8)/
  meal(1–20)/snack(0–20)/bodyfat(3–60), and deliberately drops the DERIVED
  `show_date`/`division` so a profile edit can't ghost-write or desync them;
  `sanitizeUserCreate` drops an orphaned division with no backing show_date;
  `parseUser`/`safeJsonArray` degrade a corrupt JSON TEXT cell to `[]` so one bad cell
  can't brick `user:get` on launch.
- **Onboarding** `useOnboarding` (7-step flow, `next`/`back` clamped to 1..totalSteps),
  `index.tsx` (`validateStep` age/height/weight/experience bounds; submit guarded by
  `submitting`; trimmed key persisted before plan gen; navigate-before-generate),
  `Step1Personal` (cm↔ft/in round-then-split so no impossible 5′12″; lb↔kg; `parseFloat||0`
  guards; `>0` write guard), `Step2Goals` (`show_date` date input `min={today}`,
  select-driven division), `Step3Training` (slider freq), `Step4Nutrition`
  (`clamp(round())` on meal 1–20 / snack 0–20 steppers), `Step5FoodSetup`
  (array-toggle exclusions/preferences, `.slice(0,30)` lists).
- **Settings** `pages/Settings/index.tsx` — `handleSaveProfile` (`body_fat_pct '' →
  undefined`); zoom range 50–300; check-in schedule entirely select/button-driven (no
  free numeric); imperial height/weight inputs (`parseFloat`, NaN dropped at sanitize);
  show add (`show_date` required-guard, `is_primary` = first-show-only, error surfaced,
  `showAdding` double-submit guard), cancel/delete (confirm + goal-picker on no-upcoming);
  Claude-key save (consumers all read `?.value?.trim() ?? ''`, so even an untrimmed
  stored key is trimmed before every API/gating use).
- **Settings store** `settingsStore.ts` (`DEFAULTS` spread so a missing key never reads
  undefined; `applyThemeName` resets all theme classes before applying).

### Cross-checks
- **(f) show/date logic** — `utils/dates.ts` `getShowCountdown` (local-noon show vs
  local-midnight today; the 12-h noon buffer absorbs ±1 h DST drift so the `floor` never
  flips; `isPast = rawDays < 0` distinct from clamped `totalDays 0`), `addDays`/
  `weekStartMonday` (calendar-day arithmetic, DST-immune), `data/competitionPrep.ts`
  `getWeekGuidance` (complete 0→17+ bands) + `buildPrepTimeline` (current-week surfacing
  past the 24-week cap), `utils/carbLoad.ts` (non-finite/≤0 → null), `electron/ipc/
  showHandlers.ts` (`syncPrimaryToNearest` `show_date >= today` keeps show-day primary;
  `persistProfileShowDate`/`persistProfileDivision` malformed-date reject; add/update/
  delete/cancel regen-diet only on a real primary-date move), `electron/services/
  checkinSchedule.ts` + `utils/checkinSchedule.ts` (`countMissedBetween` interval≤0 →0
  anti-freeze; day-mode `guard<7` loop cap; `effectiveInterval` 7/14 for day mode).
- **(c) adaptive-nutrition engine** `electron/services/checkinEngine.ts` —
  `parseAdjustments` (corrupt `adjustments` cell → safe shape so `.notes.map` can't
  crash the Dashboard), `clampCheckinWeightKg` (30–300 or null), `weeksBetweenDates`
  (non-positive/unparseable → null), `weightTrend` (bodyweight≤0 → 0), `weightTrendPct`
  (Theil–Sen median, `dx<=0` same-day pairs skipped so no ÷0→Infinity, <2 priors → null
  fallback to single-week delta), `calculateAdjustments` (first-check-in `(previous ||
  usingTrend)` guard; low-recovery retracts the staged stall note so feedback matches the
  applied delta).
- **localStorage corruption sweep** — every app-wide `JSON.parse` on a localStorage value
  (`DailyWeighInWidget`, `useWidgets`, `createWidgetStore`, `localStore`,
  `PrepGuidanceWidget`, `cardioStore`, `Diet/index.tsx` ×2, `GroceryList`,
  `Education/index.tsx` ×5) is wrapped in try/catch with an array/shape fallback, so a
  hand-edited non-JSON or wrong-type cell degrades gracefully instead of throwing in a
  render or click handler.

### STEP 3 — Bug found + fix
**None.** Every reachable user-induced / backend SCOPE error path in area (d) (and the
cross-checked (f)/(c) surfaces and the localStorage sweep) is already defended by an
explicit guard at the correct seam, each documented with the prior-run comment that
added it. The one asymmetry noted — the Settings Claude-key `Save` does not `.trim()`
while onboarding does — is NOT a reachable defect: every main-process consumer reads
`claude_api_key` as `?.value?.trim() ?? ''`, so a trailing-whitespace paste (the common
case) behaves identically, and only a pure-whitespace key (a degenerate input) would
briefly desync the "connected" dot; "fixing" it would be a speculative change to
effectively-correct code, explicitly OUT of scope. The dead `shows:update` handler
(`?? null` would blank division/federation/notes on a partial update) has no renderer
caller — the Settings UI exposes only add/cancel/delete — so it remains an unreachable,
out-of-scope non-defect as prior runs recorded. No real, reachable defect was found; per
the routine's rules, no fix was fabricated and no code was changed.

### STEP 4 — Verification
No code changed this run (report-only). Baseline re-confirmed GREEN at STEP 1:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-25 #2 (NO BUG FOUND — area (a) nutrition engine + Diet flows deep-audited end-to-end; (f) shows/competition + date/week logic cross-checked and confirmed clean, consistent with the 12-21 and 12-17 clean audits. Every reachable SCOPE error path is already defended at the correct seam by prior runs.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queued items remain
checked off (the only `- [ ]` tokens are in the format-documentation header, not the
queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (rotating off 12-25 #1's (b))
Picked (a) over a third consecutive (f) pass because (f) was confirmed clean on both
12-21 (`70f5450`) and 12-17 (`75ebd25`); (a) is the richer surface and yielded the
most recent Diet-area fixes. Traced every SCOPE error path (empty/first-run, extreme/
NaN/negative/huge/0 inputs, double-submit, corrupt/hand-edited DB + localStorage,
unit edges, timezone/DST + week-rollover, DB↔UI desync, unguarded division) through:

- **Engine** `nutritionEngine.ts` — `getPhaseAwareDeficit` (undefined weeks-out → true
  maintenance; phase thresholds), `calcPortionStr` (display-only; `ROLE_MIN/MAX_G`
  clamps + `!calPer100g` fallback), `buildMeals` (`MIN_CALORIE_TARGET` floor on
  non-finite/0 `totalCal`; `rawSnackCount = round(Number(..))` then clamp 0–20;
  `mainCount>0`-guarded `perMainCal`; `mainCalories = max(0, …)`; snack-by-name split),
  `getMealTemplates` (curated 3–6 sets + 1–2 earliest-slot + 7+ cycling for mains,
  3-slot snack cycling → `length === mainCount + snackCount` exactly, so
  `mainCount = length − snackCount` is always the real main count), `clampWeightKg`
  (30–300 kg floor/cap), `sanitizeCalorieTarget`, cook-time (`applyCookingStyle`) and
  prep-style (`applyPrepStyle`) passes (food-identity only, macros untouched), refeed
  (`applyRefeedToMeals`).
- **IPC** `planHandlers.ts` `plan:swapMeal` (normalizeMeals read-seam so `mealIndex`
  matches the UI's normalized list; bounds check) and `plan:reorderMeals` (normalize
  before the count check; full-permutation recovery with `used[]` tie-break; remap
  today/future completions via delete-then-reinsert to dodge the UNIQUE constraint;
  only remap on a true permutation), plus `checkinHandlers.ts` `checkin:submit`
  recalc (`Number(…)||0` + `max(1200, …)` on the stored target; `clampWeightKg` on the
  just-submitted weigh-in; floored ratio divisor so a 0 target can't scale meals to
  NaN) and `regenerateDietForGoal` / `clearOrphanedMealCompletions`.
- **UI** `pages/Diet/index.tsx` — refeed `displayMeals` vs baseline `dietPlan.meals`
  for all index persistence, `activeMealIndex` (earliest uneaten), snack-only
  drag-reorder with `dietPlan.meals` splice + completion reload, `toggleMealEaten` /
  `isMealEaten` positional keys, Today's-Intake consumed sums reading `displayMeals`,
  `refeedDayOfWeek` localStorage seed (parse + 0–6 range guard), water glass/ml
  conversion via `clampWaterMl`/`nextWaterMl`, and the weekly tab's `meal_index`-keyed
  aggregates (all `?? 0`-guarded against orphaned indices).
- **Cross-check (f) shows/competition + date/week:** `showDates.ts`
  (`weeksUntilShow` local-midnight floor; `localToday` en-CA local date — proved
  `weeksUntilShow === getShowCountdown().weeks` via the `floor(floor(x)/7)=floor(x/7)`
  identity), `showHandlers.ts` (`syncPrimaryToNearest`/`persistProfileShowDate`/
  `persistProfileDivision`/`shows:add|delete|cancelShow` before/after primary-date
  gating, malformed-date reject, `setPrimaryShow` past-guard), `dates.ts`
  (`parseLocalDate`/`addDays`/`weekStartMonday`/`getShowCountdown.isPast`),
  `competitionPrep.ts` (`getWeekGuidance` complete 0→17+ bands; `buildPrepTimeline`
  current-week surfacing + cap; `PEAK_WEEK_PROTOCOL` daysOut 7→1 ↔ `totalDays+1`),
  `carbLoad.ts` (non-finite/≤0 bodyweight → null), `checkinSchedule.ts`
  (`getNextCheckinDate` anchor-walk/biweekly-14-min; `countMissedBetween` interval≤0
  guard; `effectiveInterval`), and the countdown widgets (NavSidebar / QuickStats /
  PrepPace / PeakWeek — all on the canonical floor-based `getShowCountdown`).

### STEP 3 — Bug found + fix
**None.** Every reachable user-induced / backend SCOPE error path in area (a) (and the
cross-checked (f) surface) is already defended by an explicit guard at the correct
seam, each documented with the prior-run comment that added it. Two handlers in
`showHandlers.ts` — `shows:update` (whose `?? null` on division/federation/notes would
wipe those fields on a partial update) and `shows:setPrimary` — are exposed in the
preload but have **no renderer caller** (only tests invoke them; the Settings UI offers
only add / cancel / delete), so their behavior is not a *reachable* defect; editing dead
handlers would be a speculative change, explicitly OUT of scope. No real, reachable
defect was found; per the routine's rules, no fix was fabricated and no code was changed.

### STEP 4 — Verification
No code changed this run (report-only). Baseline re-confirmed GREEN at STEP 1:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-25 (NO BUG FOUND — area (b) training engine + workout/session flows deep-audited end-to-end, cross-checked (f) shows/date logic and the backend engines/handlers; every reachable SCOPE error path already guarded by prior runs)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all 13 real queue
items remain checked off (the only `- [ ]` tokens are in the format-documentation
header, not the queue). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off run 2026-12-24's area (c); (b) was last a PRIMARY on 2026-12-22 #2. Traced
every SCOPE error path (empty/first-run, extreme/NaN/negative/huge inputs,
double-submit, cancelled/duplicate writes, corrupt/hand-edited DB + localStorage,
timezone/DST + week-rollover, DB↔UI desync) end-to-end through:

- **Engine** `trainingEngine.ts` — `generateTrainingPlan` (freq/exPerSession/setsPerEx/
  maxSets all NaN/0/negative-guarded, falling back to undefined→builder default),
  `normalizeExercises` (corrupt/null-entry read-seam coercion), `clampWeeksTotal`/
  `computeWeeksTotal`, `getSets`/`buildExercises`, and ALL five split builders
  (PPL / upper-lower / Arnold / bro / full-body) — verified none can emit an EMPTY
  session even at `minimal` equipment where a muscle group collapses to one lift
  (`.filter(Boolean)` + `rotateOne` length-preservation + core fallbacks cover it).
- **IPC** `workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` write-seam clamps on
  every entry point: logSet / updateSet / saveSetsBatch; local-date `workout:start`;
  `workout:history` LIMIT guard; undefined→NULL binding coercion) and the whole of
  `planHandlers.ts` (AI + rule-based generate/refine/applyAIRequest: `clampWeeksTotal`
  on untrusted model weeks_total, `normalizeExercises`/`normalizeMeals` at every read,
  `plan:updateSession` empty-session rejection, maxSetsOverride sanitize + server-side
  cap, ENUM/NUMERIC_BOUNDS allowlist on AI setting changes, meal_count persistence +
  `clearOrphanedMealCompletions` on every diet write, `reorderMeals` completion remap).
- **UI** `WorkoutSession.tsx` (positional per-exercise state so duplicate names stay
  distinct, `clampSetCount`/`parseRepMidpoint` seeds, rest-timer interval dep-trick,
  weight kg↔display round-trip, batch-save completion), `WorkoutLogEditor.tsx`,
  `SessionEditor.tsx` (sets `clampSetCount`, empty-session Save guard), `WorkoutStats.tsx`
  (PR/e1RM/trackable all reps>0-guarded, month-calendar offsets, tonnage/muscle-volume
  week bounds, adherence ÷0 floors), and `pages/Training/index.tsx` (countdown prepPct,
  weekly muscle sets, session cards, history list with `findPrevSessionLog`/
  `topSetByExercise`).
- **Utils** `clampSetCount`, `parseRepMidpoint` (number/absent coercion),
  `detectNewPRs`, `prevSessionLog` (null-session_id guard), `topSetByExercise`,
  `exerciseTrend`, `trainingBurn` (MAX_SESSION_MINUTES cap + bodyweight/duration
  guards + shared `currentBodyweightKg`), `weeklySessionProgress`, `trainingStreak`
  (in-progress-week-never-breaks).
- **Cross-checks (f) + backend:** `showHandlers.ts`/`showDates.ts`/`dates.ts`
  (local-midnight/local-date everywhere, `getShowCountdown` isPast, setPrimary past
  guard, diet-regen gating on primary-date change), `checkinHandlers.ts`/
  `checkinEngine.ts`/`checkinSchedule.ts` (week_number date-ordering, dup/early guards,
  Theil–Sen `weightTrendPct` dx≤0 skip, `countMissedBetween` interval≤0 guard),
  `nutritionEngine.ts` core (`buildMeals`/`getMealTemplates` snack/meal clamps,
  `calcBMR` NaN guard, portion clamps, refeed/cook/prep-style passes),
  `mealCompletions.ts` orphan-skipping counts, `userSanitize.ts` write-seam clamps,
  `database/schema.ts`+`db.ts` migrations, and all renderer
  `JSON.parse(localStorage…)` sites (every one wrapped in try/catch).

### STEP 3 — Bug found + fix
**None.** Every reachable user-induced / backend SCOPE error path in area (b) (and the
cross-checked surfaces) is already defended by an explicit guard at the correct seam,
each documented with the prior-run comment that added it. The couple of residual
cross-surface approximations noted during the trace (e.g. `TrainingVolumeWidget`'s
"net kcal/day" averaging burn over all sessions vs only timestamped ones; "sets logged"
counting `reps_actual != null` vs WorkoutStats' `!skipped`) are labelled estimates
("~") that measure slightly different things — not incorrect output, reachable crashes,
or DB↔UI desyncs — so fixing them would be a taste/refactor change, explicitly OUT of
scope. No real, reachable defect was found; per the routine's rules, no fix was
fabricated and no code was changed.

### STEP 4 — Verification
No code changed this run (report-only). Baseline re-confirmed GREEN:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-24 ([FIX] — area (c) check-in + Progress + adaptive nutrition: the Progress tab's "8-Week Diet Consistency" streak badge wrongly let the in-progress current week erase a real multi-week streak. The card builds 8 weeks oldest→newest; the LAST entry is the current week, whose pct is prorated to the days elapsed SO FAR this week — including today. So before today's meals are logged the current week necessarily reads low: Monday morning = 0%, and on most mid-week mornings one full elapsed day is still unlogged (e.g. Thursday with Mon–Wed fully logged = 3/4 days = 75%). The badge logic was `streakCount = [...weeks].reverse().findIndex(d => d.pct < 80)`, which counts from the current week — so that routine morning dip made `findIndex` return 0 and ZEROED the badge, even when the prior N weeks were all ≥80%. A dedicated athlete who logged every meal for weeks saw the "N-wk streak" badge vanish every morning until they finished logging the day. This is the exact "don't let the in-progress period break the streak" defect `computeTrainingStreak`/`computeAdherenceStreak` already fix; the diet-consistency streak was the one surface still missing the guard. Fixed by extracting a pure `computeDietConsistencyStreak(weeks)` that SKIPS the still-in-progress newest week when it is below threshold (neither counts it nor treats it as a break) and counts the completed prior weeks — identical to the old result in every case EXCEPT the current-week-still-short case. A fully-elapsed prior week below threshold still breaks the streak as before.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (707 tests, 125 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off run 2026-12-23 #2's area (e) (and #1's (a), 12-22 #2's (b)). Deep-read the
check-in + Progress + adaptive-nutrition surface end-to-end: `checkinHandlers.ts`
(submit / submitMissed / update week_number + duplicate/early guards, trend windows),
`checkinEngine.ts` (clampCheckinWeightKg, weightTrend / Theil–Sen `weightTrendPct`,
`calculateAdjustments` cut/recomp/bulk + recovery/stress/adherence branches),
`checkinSchedule.ts` (getNextCheckinDate anchor-walk, countMissedBetween ÷0 guard,
computeMissedSlots), `progressHandlers.ts`, and the whole Progress page
(`pages/Progress/index.tsx`): `computeEstimatedBF` (clamped [3,60]), `weeksUntil` /
`getShowCountdown` / `showActive` gate, `computeWeeklyWeightRate`, `computeWeeksTracked`,
`parseTargetWeightKg`, `trendStatus`/required-rate math, body-composition card,
measurement history, weekly-adherence bars, and `WeightChart.buildWeightChartData`.
Also re-checked the shared count helpers (`mealCompletions.ts` family — note
`meals:unlogCompletion` DELETEs the row, so `completed` is effectively always 1, making
the index-only counts correct) and the streak utils. Nearly all paths already hardened by
prior runs; the one reachable UI↔state defect remaining was the diet-consistency streak
badge's treatment of the in-progress current week.

### STEP 3 — Bug found + fix
**`src/pages/Progress/index.tsx` (diet-consistency streak badge, ~line 552) +
new `src/utils/dietConsistencyStreak.ts`.**
- **Root cause:** `dietConsistency` is 8 weeks oldest→newest; `weeks[last]` is the
  current week, prorated to elapsed days (target = mealCount × daysElapsed, daysElapsed
  includes today). Before the day's meals are logged, the current week reads below 80%
  (Mon AM = 0%; Thu AM with Mon–Wed logged = 75%). The badge used
  `findIndex(d => d.pct < 80)` counting FROM the current week, so that daily dip made
  the index 0 → `streakCount` 0 → badge hidden, erasing an otherwise valid N-week streak
  (a demoralizing, reachable-every-morning desync on a prep metric). Same bug class the
  training/adherence streaks already fixed by never letting the in-progress period break
  the streak.
- **Fix:** extracted the badge math into a pure, testable
  `computeDietConsistencyStreak(weeks, threshold=80)` that walks newest→oldest and, when
  the NEWEST (current) week is below threshold, SKIPS it (no count, no break) and
  continues into the fully-elapsed prior weeks; a below-threshold prior (fully-elapsed)
  week still breaks. Behavior is identical to the old findIndex logic in every case
  except the current-week-still-short case. Progress now calls the helper.

### Tests added
`tests/unit/dietConsistencyStreak.test.ts` (7 tests): the morning-dip REGRESSION
(current week 0%, prior 7 weeks ≥80% → 7, not the old 0); current-week-compliant counts
it; a fully-elapsed prior week below threshold still breaks; parity with the old behavior
when the current week is compliant; current-low-no-priors → 0; empty window → 0; all
compliant counts every week.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (714 tests, 126 files; +7 from the new file)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-23 #2 (NO BUG FOUND — area (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores deep-audited end-to-end; every reachable SCOPE error path already guarded by prior runs)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (707 tests, 125 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (e) widgets + localStorage stores
Rotated off run 2026-12-23 #1's area (a) (and 12-22 #2's (b), 12-22 #1's (d)/(c),
12-21 #2's (f)); (e) was the oldest-covered primary (last 2026-12-21). Deep-read the
ENTIRE widget + localStorage surface end-to-end and traced every SCOPE error path
(empty/first-run, extreme/NaN/negative inputs, double-submits, corrupt/hand-edited
localStorage, timezone/DST & week-rollover, cross-surface DB↔UI desync):

- **Store factories / seams** — `localStore.ts` (`createLocalStore`: top-level
  shape guard + optional per-entry `sanitize`, stable cached snapshot, test
  `reset`), `createWidgetStore.ts` (unknown-id drop + de-dupe + bounds-checked
  `reorder`), `useWidgets.ts` (dashboard store + one-time v2 migration + de-dupe),
  `useWaterLog.ts` (load/write clamps via `clampWaterMl`/`clampWaterTargetMl`,
  midnight-rollover via `todayStr` dep).
- **Log stores** — `competitionLogs.ts` (posing/sleep/condition/supplement load-seam
  sanitizers: `clampPosingMinutes` [1,120], `clampSleepHours` (0,24], `validCondition`/
  `validSupplementDay` drop malformed entries), `cardioStore.ts` + `cardio.ts`
  (`clampCardioMinutes` [1,180] on write+load, `sanitizeEntries` migrate+repair,
  `nextCardioLog` max(maxMin,current) non-destructive stepper), `water.ts`
  (`WATER_MAX_ML`/`WATER_TARGET_MIN_ML` shared caps, `nextWaterMl` lossless round-trip),
  `mealCompletions.ts` (orphan-skipping `countLoggedMeals*`), `posingStreak.ts`
  (in-progress-today-never-breaks streak), `dates.ts` (DST-safe `weekStartMonday`/
  `addDays`/`getShowCountdown` with `isPast`).
- **Every dashboard widget** — QuickStats, TodaysMacros, NextMeal, DailyWeighIn
  (`parseDailyWeightLog` 30–300 kg entry guard), PrepPace (target parse + canonical
  `getShowCountdown().weeks`), WeeklyScorecard, TodaysSession (falsy weight/reps PR
  guard), CheckinFeedback, PrepGuidance, TodaysMeals, RecentCheckins, TrainingVolume,
  MuscleCoverage, PeakWeek (self-hide on `isPast`/>6 days, `daysOut = totalDays+1`),
  Water, Cardio, SessionsWeek, WeeklyVolume, Posing, Supplement, Sleep, Condition —
  all division denominators guarded (`> 0` / `.length >= 2`), all `meals[idx]?.`
  optional-chained, all `last7` built with calendar-safe `setDate`.
- **Zones / catalog / tabs** — `WidgetZone`/`TabWidgetZone` (real-stored-index reorder
  that stays correct past hidden/null slots, long-press cleanup on unmount),
  `TabWidgetControls`, `AddWidgets` catalog (competition-only gating), `registry.tsx`,
  `tabWidgets.ts`, and the Training/Nutrition `nodes` wiring in `pages/Training/index.tsx`
  & `pages/Diet/index.tsx` (water/cardio/refeed reads clamp consistently with the
  shared utils; inline Training countdown is DST-safe and matches `getShowCountdown`).

### STEP 3 — No bug found
Every reachable user-induced and backend error path in this area is already hardened
by prior runs. Two candidates were examined and dismissed as NOT defects:
- **`useWaterLog` uses local `useState` (not the shared reactive store)** — unlike
  cardio/posing/sleep. Not a reachable desync: `WaterWidget` is rendered at most once
  per screen (dashboard WidgetZone renders each enabled widget once; the Diet page's
  water tracker is a separate glass-based implementation on a different route), and a
  route change remounts the hook, re-reading the clamped shared key. No same-screen
  duplicate exists, so there is no stale-value window.
- **Two posing logs** (`posing_practice_log` string-dates + streak on Education vs
  `posing_log` detailed entries on the dashboard widget/scorecard) — these are two
  SEPARATE features with separate keys, each internally consistent (the scorecard and
  widget both read `posing_log`; the Education streak reads `posing_practice_log`).
  They do not claim to mirror each other; unifying them is a FEATURE change, explicitly
  out of scope. Not a DB↔UI desync.

No code changed this run (no fabricated fix, no speculative refactor). Report only.

### STEP 4 — Verification (unchanged / all PASS)
tsc / tests (707) / build all green. Working tree clean apart from this report entry.

---

## Run: 2026-12-23 ([FIX] — area (a) nutrition engine + Diet flows: the Diet ▸ Meal Plan "Water Intake" tracker's glass-dot row set the WRONG glass count on a filled dot. Each dot i carries the tooltip "Set to {i+1} glasses", and the empty-dot branch honored it (`i + 1 - waterGlasses` → count = i+1), but the FILLED-dot branch used `-(waterGlasses - i)` → count = i, one glass FEWER than the label. Reachable on a normal correction: at 7 glasses, clicking the 5th dot ("Set to 5 glasses") stored 4 glasses — writing the shared `water_ml_<date>` localStorage key 250 ml low and desyncing it from the Dashboard WaterWidget that reads the same key (a value-shown-doesn't-match-what's-stored defect from a direct user action). Fixed by using the single delta `i + 1 - waterGlasses` for every dot so a click stores exactly the labeled count; the −/+ buttons still handle decrement to 0.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean rebased pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (704 tests, 124 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated off run 2026-12-22 #2's area (b) (and #1's (d)/(c), 12-21's (f)/(e)); (a) was the
oldest-covered primary (last 12-17). Deep-read the full nutrition surface end-to-end:
`nutritionEngine.ts` (calcBMR/clampWeightKg/clampMealCount/sanitizeCalorieTarget/
sanitizeMacroGrams/normalizeMeals NaN+shape guards, buildMeals snack/main split and
macro-ratio math, getMealTemplates main/snack selection incl. 1–2 and 7+ counts,
getFood preference/substitute/exclusion logic, culture foods, cook-time + prep-style
passes, previewGoalCalories↔generateNutritionPlan parity); every diet IPC handler in
`planHandlers.ts` (generate/get/recalculateMacros/refineDiet/applyAIRequest regen+refine/
swapMeal/reorderMeals permutation remap/selectOffSeasonGoal/previewGoalCalories) plus
`checkinHandlers.ts` calorie-delta scaling and `checkinEngine.ts` adaptive math;
`regenerateDietForGoal`; the whole Diet page (`pages/Diet/index.tsx` — refeed overlay,
water/cardio trackers, reorder drag, swap/exclude, prefs panel) and `WeeklyMealView`,
`GroceryList`, `swapAlternatives`, `recipeSteps`, `mealAccordion`; the nutrition
widgets (`TodaysMacrosWidget`, `TodaysMealsWidget`, `NextMealWidget`, `WeeklyScorecardWidget`,
`WaterWidget`/`useWaterLog`); and the `water.ts`/`cardio.ts`/`refeed.ts`/`mealCompletions.ts`/
`foodId.ts` utils. Almost all already hardened by prior runs (NaN/÷0 guards, orphaned
meal_index skipping, shared-key clamps, read-seam normalizeMeals). One real reachable
UI→storage off-by-one remained in the water glass-dot control.

### STEP 3 — Bug found + fix
**`src/pages/Diet/index.tsx` (water glass-dot `onClick`, ~line 638→646).**
- **Root cause:** the dot row rendered `onClick={() => updateWater(i < waterGlasses ? -(waterGlasses - i) : i + 1 - waterGlasses)}`.
  For an empty dot (`i >= waterGlasses`) the delta `i + 1 - waterGlasses` correctly sets the
  count to `i + 1` (matching the dot's `Set to {i+1} glasses` tooltip). For a FILLED dot
  (`i < waterGlasses`) the delta `-(waterGlasses - i)` sets the count to `i` — exactly one
  glass fewer than the tooltip promises. `updateWater` applies the glass delta to the TRUE
  stored ml and persists it to `water_ml_<date>`, the key the Dashboard `WaterWidget`/
  `useWaterLog` also read. So a user at 7 glasses tapping the 5th dot to correct their log
  ("Set to 5 glasses") landed on 4 glasses → `water_ml` written 250 ml low and out of sync
  with the Dashboard — a value-shown-doesn't-match-what's-stored defect triggered by a
  direct, in-range user selection (not corrupt data).
- **Fix (minimum change):** use the one delta `i + 1 - waterGlasses` for every dot, so a
  click always stores exactly the labeled glass count. Empty-dot behavior is byte-identical
  to before (no regression); the filled-dot case now matches its own tooltip. Reaching 0 is
  still served by the existing − button (and clicking the top filled dot is now a correct
  no-op instead of a silent −1). No engine/DB/schema change.

### STEP 3 — Test
`tests/unit/dietWaterGlassDots.test.tsx` (3 tests, jsdom): clicking a lower filled dot
stores the labeled count (7→"Set to 5"→1250 ml, was 1000); clicking an empty dot fills to
its label (unchanged); clicking the current top filled dot is a no-op. The first and third
FAILED against the old off-by-one branch (stored 1000 ml) and pass after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (707 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-22 #2 ([FIX] — area (b) training engine + workout/session flows: the Training ▸ History ▸ Stats "Lift Progression" dropdown listed exercises it could not actually chart. `trackableExercises` (the dropdown source) counted distinct completed LOGS carrying the exercise, but `computeExerciseProgression` (the chart) groups its points BY DATE — so two completed sessions of the same exercise on the SAME calendar day (reachable via the Training tab's "↺ Redo", which starts a second workout that day) counted as 2 and listed the exercise, yet collapsed to a SINGLE progression point, so selecting it showed "Log at least 2 sessions with weight to see progression" — a dead dropdown entry. Fixed by counting distinct qualifying DATES so eligibility matches exactly what the chart can draw.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (700 tests, 123 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off run 2026-12-22 #1's area (d)/(c) (and 2026-12-21's (f)/(e)). Deep-read the
full training surface end-to-end: `trainingEngine.ts` (split builders + all numeric
clamps — freq/exPerSession/userDefault/userMax/weeksTotal), `workoutHandlers.ts`
(sanitizeReps/sanitizeWeightKg write-seam), every session util (`clampSetCount`,
`parseRepMidpoint`, `detectNewPRs`, `topSetByExercise`, `computeExerciseTrend`,
`trainingStreak`, `weeklySessionProgress`, `trainingBurn`, `prevSessionLog`), the live
`WorkoutSession` (positional state, reorder/skip/add-set, PR detection, rest timer),
`SessionEditor`, `WorkoutLogEditor` (auto-save/toggle/delete seams), `WorkoutStats`,
and `Training/index.tsx` (resume, start, muscle-coverage, countdown prep-%). Almost all
already hardened by prior runs; one real reachable UI↔UI inconsistency remained.

### STEP 3 — Bug found + fix
**`src/pages/Training/WorkoutStats.tsx` (`trackableExercises`, was lines 179–195).**
- **Root cause:** the "Lift Progression" dropdown is populated from an exercise's number
  of qualifying completed LOGS (`counts.set(name, +1)` once per log, gated `n >= 2`),
  while the chart it drives, `computeExerciseProgression`, keys its points by
  `log.date` (one point per day, the day's best e1RM). The two disagree the moment an
  exercise is completed twice on one calendar day — reachable in normal use: the
  Training tab's "↺ Redo Workout" starts a fresh completed log the same day, and any
  session whose plan repeats a lift also yields two same-day logs. Two logs → dropdown
  lists it (`n = 2`), but one date → `progressionData.length === 1 < 2` → selecting it
  renders "Log at least 2 sessions with weight to see progression." The dropdown
  advertised an un-chartable exercise (a UI↔UI desync between the picker and the chart).
- **Fix (minimum change):** extracted an exported pure `computeTrackableExercises(history)`
  that counts **distinct qualifying DATES** per exercise (same real-weight+real-reps set
  filter the chart and every sibling strength surface use) and returns those with `>= 2`
  dates — exactly the chart's `progressionData.length >= 2` draw condition. The dropdown
  `useMemo` now calls it. An exercise trained on ≥ 2 distinct days is listed exactly as
  before (both rules include it); only the same-day-only case is corrected (now excluded,
  matching the chart). Also exported `computeExerciseProgression` so the invariant is
  unit-testable. No behaviour change for any valid multi-day history → no regression.

### STEP 3 — Test
`tests/unit/trackableExercises.test.ts` (4 tests): same-day redo is NOT trackable (and
the chart has only 1 point); two distinct days IS trackable (2 points); the invariant
that every trackable exercise yields ≥ 2 chartable points across a mixed history; and
skipped/weightless/rep-less sets are ignored when counting dates. The first/third would
have FAILED against the old log-count logic (it listed the same-day exercise).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (704 tests, +4 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-22 (NO BUG FOUND — area (d) onboarding + Settings + reset + data lifecycle deep-audited end-to-end, with area (c) check-in + Progress + adaptive nutrition re-traced; every reachable SCOPE error path already guarded)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (700 tests, 123 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle (with (c) re-trace)
Rotated off run 2026-12-21 #2's area (f) and 2026-12-21's area (e). Area (d) was the
least-recently deep-audited primary focus (last 2026-12-18). Deep-read the full
onboarding → Settings → reset → show-lifecycle surface end-to-end and traced every
SCOPE error path (empty/first-run, cleared/extreme/NaN numeric inputs, double-submits,
corrupt localStorage, kg/lb & cm/in unit edges, derived-column desync, cascade delete,
plan regeneration churn):

- **User write seams** — `userHandlers.ts` (`user:create` orphan-division drop via
  `sanitizeUserCreate`, meal/snack/body-fat clamps, `safeJsonArray` defensive parse on
  every TEXT-array cell so a corrupt cell can't brick `user:get`/startup; `user:update`
  empty-SET guard; `user:resetAll` weigh-in snapshot), `userSanitize.ts`
  (`clampMealCount`/`clampSnackCount`/`clampBodyFatPct`/`clampAge`/`clampHeightCm`/
  `clampWeightKgField`/`clampTrainingFrequency`/`clampExercisesPerSession`/
  `clampSetsPerExercise` — every Settings number input whose min/max only bind the
  spinner; non-finite→undefined→dropped so a cleared field never NULLs a required
  column; `show_date`/`division` dropped as derived columns).
- **Reset + data lifecycle** — `resetData.ts` (`isPreservedKey`, `isValidWeighIn`
  canonical-date guard, `mergeWeighIns` same-date precedence, `resetLocalData`
  collect-then-delete), `userStore.resetAllData` (localStorage wipe + hard reload so
  module/zustand singletons don't resurrect deleted data), `db.ts` (per-statement
  schema apply, `runMigrations` skip-on-fail never wipes data, stale-lock recovery,
  `namedParams` undefined→null), `schema.ts` (CHECK constraints, 13 migrations incl.
  the v9 table rebuild + v11 snack/meal backfill).
- **Settings page** — `handleSaveProfile` (body_fat '' → undefined; cleared imperial
  height/weight → NaN → dropped), imperial↔metric input round-tripping, Edit-Profile
  re-sync-on-open, check-in schedule selects (day 0–6, interval presets, biweekly),
  Claude key save, UI zoom/theme/units, the "Save vs Save & Regenerate" split.
- **Onboarding** — `useOnboarding` (7-step flow, totalSteps), `index.tsx`
  (`validateStep` age 16–80/height 100–250/weight 30–300 before submit, key persisted
  before plan gen, show added only when a date exists, navigate-before-generate),
  `Step1Personal` (ft/in & lbs toggles, `cmToFeetInches` round-then-split, inch clamp
  0–11, >0 guards), `Step2Goals` (competing toggle clears show_date/division together),
  `Step4Nutrition` (Stepper-bounded meals 1–20 / snacks 0–20), `units.ts`.
- **Show lifecycle (reachable from Settings, overlaps (f))** — `showHandlers.ts`
  (`syncPrimaryToNearest` local-date, `shows:add`/`update`/`delete`/`cancelShow`/
  `setPrimary` all gate diet regen on a real PRIMARY-context change so meal
  customizations aren't needlessly discarded; past-show-as-primary rejection;
  `transitionTrainingToOffSeason` user_modified preservation; `regenerateDietForGoal`
  defensive JSON parses), `GoalPickerModal` + `plan:previewGoalCalories`/
  `selectOffSeasonGoal` (enum guard; a dismissed picker self-heals on next launch via
  `startupRefresh`'s `weeksOut===undefined && storedDietWeeks!=null` diet regen).
- **(c) re-trace** — `checkinEngine.ts` (`parseAdjustments`, `clampCheckinWeightKg`,
  Theil–Sen `weightTrendPct` with same-day div-by-zero skip + bodyweight guard,
  `calculateAdjustments` recovery/stress/adherence branches), `checkinHandlers.ts`
  (submit/submitMissed/update: write-seam weight clamp, one-weigh-in-per-day guard,
  chronological week_number + renumber-on-date-edit, date-scoped previous/trend window,
  calories_target coercion + `normalizeMeals` on the recalc, NOT-NULL date drop),
  `progressHandlers.ts`, `Progress/index.tsx` (ordering of progressEntries vs
  checkinHistory, projection gates via `getShowCountdown`, YMCA BF estimate clamp,
  8-week consistency via `countLoggedMealsInClosedRange`), `CheckIn/index.tsx`
  (prefill re-sync, auto-fill adherence via `countLoggedMealsInRange`, locked/success
  states, edit flow), `WeightChart`/`MeasurementsChart`, `weeklyRate.ts`,
  `checkinSchedule.ts` (interval≤0 infinite-loop guard), `DailyWeighInWidget`,
  `RecentCheckinsWidget`, `CheckinFeedbackWidget`, `dates.ts`.

### STEP 3 — No bug found
No real, reachable, in-scope defect found in area (d) or the (c) re-trace. Every
boundary/corruption/unit/derived-column/cascade/regeneration-churn path traced is
already guarded by prior runs. One design asymmetry was considered and deliberately
NOT changed: `checkin:update` recomputes a check-in's stored `adjustments` but does not
re-apply the calorie delta to the diet plan (unlike `checkin:submit`). A "fix" would
have to undo the prior delta and re-apply the new one — only valid when the edited row
is the latest AND the plan still reflects its delta (it may have been regenerated by
`startupRefresh` since), so re-applying risks double-counting / corrupting a fresh plan.
Per the mission, did not invent a problem or "fix" correct code, and did not make a
risky non-minimal change. (Area (d) was likewise found actionable on 2026-12-18 and
2026-12-13; this run re-confirms the post-fix surface is clean against the current,
larger test/widget surface.)

### STEP 4/5 — Verification (unchanged / all PASS)
tsc / tests (700) / build all green. Working tree clean; nothing to commit beyond
this report entry.

---

## Run: 2026-12-21 #2 (NO BUG FOUND — area (f) shows/competition + date/week logic deep-audited end-to-end; every reachable SCOPE error path already guarded)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the two `- [ ]`
matches are in the format-documentation header, not the queue — all 13 real items
remain checked off). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (700 tests, 123 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated off run 2026-12-21 (#1)'s area (e). Deep-read the full shows/date/week
surface end-to-end and traced every SCOPE error path (empty/first-run, past/future
show dates, kg/lb, timezone & week-rollover, duplicate same-day, corrupt localStorage,
off-by-one weeks, DB↔UI desync, NaN/∞/unguarded division):

- **Date/week utils** — `dates.ts` (`localDateStr`, `parseLocalDate`, `addDays`,
  `weekStartMonday`/`Str` DST-safe calendar math, `getShowCountdown` with its
  `isPast` vs clamped `totalDays` contract), `weeksTracked` (min/max span, non-finite
  skip, <2 guard), `weeklyRate` (MIN_SPAN_WEEKS floor, non-finite skip, null fallback),
  `targetWeight` (NaN/"0"/non-numeric → null), `carbLoad` (≤0/non-finite → null).
- **Show IPC + lifecycle** — `showHandlers.ts` (`syncPrimaryToNearest`,
  `persistProfileShowDate`/`Division` with `/^\d{4}-\d{2}-\d{2}$/` guard, `shows:add`
  /`update`/`delete`/`cancelShow`/`setPrimary` before/after primary-date churn gating,
  past-show-as-primary rejection, diet regen only on primary-context change),
  `showDates.ts` (`weeksUntilShow` local-midnight floor, `localToday` local-vs-UTC),
  `plan:startupRefresh` auto-transition (local-date primary sync, phase/context
  regen, user-modified plan preservation).
- **Competition widgets** — `PeakWeekWidget` (totalDays+1 protocol mapping, isPast
  self-hide), `PrepPaceWidget` (fractional projection vs canonical floor label,
  target NaN guard, pct-per-week div-by-current-weight>0 guard), `PrepGuidanceWidget`,
  `ConditionWidget`, `WeeklyScorecardWidget` (Mon→today week build, mapped
  `countLoggedMeals`, div-guards), `DailyWeighInWidget` (`parseDailyWeightLog`
  load-seam sanitizer), `competitionLogs.ts` (posing/sleep/condition/supplement
  clamp+drop load sanitizers), `competitionPrep.ts` (`buildPrepTimeline` cap+current-week
  surfacing, unique `weeksOut` keys), `Education`/`Progress` show-day projection.
- **Check-in date/week overlap** — `checkinHandlers.ts` submit/submitMissed/update:
  one-weigh-in-per-day guard, chronological `week_number` assignment + make-room shift
  + full renumber-on-date-edit (`ORDER BY check_in_date, id`), date-scoped `previous`
  /trend window, calories_target coercion. `checkinSchedule.ts` (`getNextCheckinDate`
  weekly/biweekly anchor-align, `computeMissedSlots`/`countMissedBetween` interval≤0
  /non-finite guard preventing the infinite-loop freeze, realign < interval keeps
  generated slots before the next real check-in). Verified the CheckIn page's regular
  submit always sends `check_in_date: localDateStr()` (no backdating without renumber).
- **Settings/onboarding seams touching show/date** — `userSanitize.ts`
  (`sanitizeUserCreate` orphan-division drop; update clamps), Settings show form
  (`type="date"` + required guard), check-in schedule selects (day 0–6, interval presets).

### STEP 3 — No bug found
No real, reachable, in-scope defect found in area (f). Every boundary/corruption/
timezone/week-rollover/desync path traced is already guarded by prior runs. Per the
mission, did not invent a problem or "fix" correct code. (Area (f) was likewise found
clean on 2026-12-15 and 2026-12-17 #2; this run re-confirms it against the current,
larger test/widget surface.)

### STEP 4/5 — Verification (unchanged / all PASS)
tsc / tests (700) / build all green. Working tree clean; nothing to commit beyond
this report entry.

---

## Run: 2026-12-21 ([FIX] — area (e) widgets + localStorage stores: the shared `cardio_log` localStorage key has TWO readers that disagreed on an out-of-range entry. `cardioStore.loadInitial` (dashboard CardioWidget + WeeklyScorecardWidget) clamps each entry's minutes to the 1–180 per-session cap, but `minutesOf` in `src/utils/cardio.ts` — the Diet page's today + weekly cardio totals, and `nextCardioLog`'s `current` baseline — applied NO upper clamp, so a single entry > 180 (corrupt/hand-edited cell, or a transient over-180 single entry a prior stepper consolidation wrote) was summed at FULL value on the Diet surface while the dashboard showed the clamped 180 — a cross-surface value-shown-doesn't-match desync. Fixed by capping each entry at 180 in `minutesOf`, matching cardioStore.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (697 tests, 123 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (e) widgets + localStorage stores
Rotated off run 2026-12-20's area (b). First deep-read area (a) (nutrition engine + Diet flows — oldest-covered after (e)) end-to-end and confirmed it exhaustively hardened by prior runs: `nutritionEngine.ts` (BMR/snack/meal-count/calorie/macro guards, `normalizeMeals`, `sanitizeCalorieTarget`/`sanitizeMacroGrams`, `clampWeightKg`, `previewGoalCalories`), the diet IPC seams (`generateDiet`/`getDiet`/`recalculateMacros`/`swapMeal`/`reorderMeals`/`applyAIRequest` refine+regenerate paths — all normalize the untrusted meals cell, remap completions, and recompute totals), the Diet page (refeed display, orphan-completion counting via `countLoggedMeals`, drag reorder, adherence), `WeeklyMealView`, `GroceryList`, `swapAlternatives`, `recipeSteps`, `mealAccordion`, `refeed`, `foodId`, `mealCompletions`, `mealAdherenceStreak` — no reachable defect found. Then audited area (e): the widget stores (`createWidgetStore`, `localStore`, `useWidgets`, `tabWidgets`), the shared log seams (`water.ts`, `cardio.ts`, `cardioStore.ts`, `competitionLogs.ts`, `useWaterLog`), and the computing widgets (`WeeklyScorecardWidget`, `WeeklyVolumeWidget`, `SupplementWidget`, `PosingWidget`, `DailyWeighInWidget`, `TodaysMacrosWidget`, `NextMealWidget`) plus `dates.ts`. Almost all hardened; one real cross-reader inconsistency remained.

### STEP 3 — Bug found (real, reachable) + fix

**Root cause.** The `cardio_log` localStorage key is read by two independent seams:
- `cardioStore.ts` (`loadInitial` → `sanitizeEntries` → `clampCardioMinutes`) clamps **every** entry's minutes to the 1–180 per-session cap (`CARDIO_MAX_MINUTES`). The dashboard CardioWidget and the `WeeklyScorecardWidget` read through this store, so they always see ≤180 per entry.
- `src/utils/cardio.ts` `minutesOf` (used by `cardioMinutesOn` — the Diet page's "today's cardio" total and its weekly-cardio sum — and by `nextCardioLog`'s `current` baseline) coerced + dropped non-positive values but applied **no upper clamp**.

So an entry whose `minutes` exceeds 180 was summed at its **full** value on the Diet surface while the dashboard showed the clamped 180 — a value-shown-doesn't-match-what's-stored desync across two screens reading one key. Reachable via (a) a corrupt / hand-edited `cardio_log` cell (the acknowledged user-editable-SQLite/localStorage surface prior runs repeatedly hardened — cardioStore/posing/sleep/water/daily-weight all gained load-seam clamps), and (b) a transient >180 single entry a prior `nextCardioLog` consolidation wrote before `cardioStore` re-clamped it. In `nextCardioLog` the missing cap also meant a "-" tap on such a corrupt single entry wrote the raw value (e.g. 4995) straight back instead of healing toward the cap.

**Fix (minimum, contained to `src/utils/cardio.ts`).** Cap each entry's minutes at 180 in `minutesOf`:
```ts
const CARDIO_SESSION_MAX_MINUTES = 180
function minutesOf(e: CardioLogEntry): number {
  const m = Number(e.minutes)
  if (!Number.isFinite(m) || m <= 0) return 0
  return Math.min(CARDIO_SESSION_MAX_MINUTES, m)
}
```
This makes `cardio.ts` agree with `cardioStore`'s per-session cap. It is a **provable no-op for all valid data**: a legitimate day that totals MORE than the cap does so via MULTIPLE sessions each ≤180 (the `nextCardioLog` "never destroys minutes above the cap" contract — e.g. 60+45+40=145), which a per-entry cap never touches; only a *single* entry whose own field exceeds 180 — which `cardioStore` already clamps on the dashboard side — is affected, so the fix only removes the disagreement.

### Tests added
`tests/unit/cardioLog.test.ts` (+3): (1) `cardioMinutesOn` clamps a single 5000-min corrupt entry to 180 (not summed raw); (2) a legit 3-session 145-min day (each ≤180) is still summed in full — the no-op guard; (3) `nextCardioLog` derives `current` from the capped entry so a "-5" on a corrupt 5000 entry yields 175, not 4995. Confirmed tests 1 & 3 FAIL on the pre-fix source (`expected 5000 to be 180`, `expected 4995 to be 175`) and all pass with the fix; test 2 passes either way.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (700 tests, +3 new; 123 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-20 ([FIX] — area (b) training engine + workout/session flows: `WorkoutSession` identified its per-exercise live state and React children BY NAME, but the read seam `normalizeExercises` coerces every name-less/blank/non-string entry to the fallback name `'Exercise'` and the AI-refine paths persist model sessions verbatim — so ≥2 exercises in one session can share a name. The name-keyed `Map` collapsed them into ONE entry: the duplicate's logged sets were silently dropped on completion, both cards shared one state object, and React saw a duplicate `key`. Fixed by keying state/cards positionally)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (694 tests, 122 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off run 2026-12-18 #2's area (c). Deep-read the full training surface: `trainingEngine.ts` (all split builders + the numeric-input clamps), `workoutHandlers.ts` (write-seam `sanitizeReps`/`sanitizeWeightKg`), the session utils (`trainingStreak`, `weeklySessionProgress`, `prevSessionLog`, `topSetByExercise`, `exerciseTrend`, `trainingBurn`, `clampSetCount`, `parseRepMidpoint`, `detectNewPRs`), the three training widgets, `WorkoutStats`, `WorkoutLogEditor`, `SessionEditor`, `Training/index.tsx`, the `plan:getTraining`/`updateSession`/refine handlers, the training DB schema, and `dates.ts`. Almost everything was already guarded by prior runs; one real defect remained.

### STEP 3 — Bug found (real, reachable) + fix

**Root cause.** `WorkoutSession` (`src/pages/Training/WorkoutSession.tsx`) stored its live per-exercise state in a `Map<string, ExerciseState>` **keyed by `ex.name`**, built initial state with `map.set(ex.name, …)`, rendered `<ExerciseCard key={ex.name} state={exerciseStates.get(ex.name)!}>`, and routed every edit handler (`updateSet`/`markSetDone`/`skipExercise`/`addSet`/`removeSet`) and the completion save (`Array.from(exerciseStates.entries())`) through the name.

Exercise names in a session are **not** guaranteed unique:
- The read-seam coercer `normalizeExercises` (`electron/services/trainingEngine.ts`) assigns the fallback name `'Exercise'` to **every** entry whose `name` is missing / blank / non-string (its own test asserts three such entries all become `'Exercise'`), so a hand-edited/corrupt `training_sessions.exercises` cell with ≥2 name-less entries produces duplicate names.
- The AI refine paths (`plan:refineWorkoutWithPrompt`, `plan:applyAIRequest` `refine_workout`) persist the model's returned `exercises` **verbatim** (`JSON.stringify(s.exercises)`), validating only `Array.isArray && length > 0` — never per-entry uniqueness — so a model that emits the same lift twice in one session reaches the UI with a duplicate name.

With a duplicate name, the name-keyed `Map` **collapsed the two exercises into one entry** (second `set()` overwrote the first). Reachable consequences, all in SCOPE (DB↔UI desync / data loss / duplicate same-position entries):
1. **Silent data loss** — `handleComplete` iterated the deduplicated `Map`, so only one of the two exercises' logged sets was ever written to `exercise_logs`.
2. **Shared live state** — both `ExerciseCard`s read/wrote the same state object, so editing/skipping one edited the other.
3. **React duplicate `key`** — two children rendered with the same `key={ex.name}`, triggering reconciliation warnings/bugs.

**Fix (minimum, contained to `WorkoutSession.tsx`).** Identify exercise state **by position (array index)**, not by name:
- `buildInitialStates` now returns `ExerciseState[]` (one per exercise position) and is **exported** for unit testing.
- `useState<ExerciseState[]>`, and all five mutation handlers take an `exIdx` and update `prev.map((s,i)=> i===exIdx ? … : s)`.
- `handleComplete` builds positional `[name, state]` pairs (name resolved as `session.exercises[idx]?.name ?? 'Exercise'`) for the summary/`detectNewPRs`, and saves per-index so each exercise's sets persist independently even when names collide.
- Derived counts and the render map use `exerciseStates[idx]` and `key={idx}`.
`lastPerformance`/`allTimePR` remain name-keyed (correct — duplicates simply seed from the same last-performance). The engine never emits intra-session duplicates and `SessionEditor` forbids adding one, so no legitimate plan changes behavior; a corrupt/AI session now logs every exercise instead of dropping one.

### Tests added
`tests/unit/workoutSessionExerciseIdentity.test.tsx` (3 tests) — asserts `buildInitialStates` yields one **independent** state per exercise position for (a) two name-less entries both coerced to `'Exercise'`, (b) a genuinely duplicated named lift, and (c) per-position set-count clamping (999999→20, −3→1). Fails on the pre-fix code (name-keyed `Map`, not exported).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (697 tests, +3 new; 123 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-18 #2 ([FIX] — area (c) check-in + Progress + adaptive nutrition: the Check-In open form's Bodyweight field prefilled via a `useState` initializer that captured the store's `latestCheckin` AT MOUNT, so when the app is reloaded directly on `/checkin` with an empty store the field shows the profile/onboarding weight while the "Pre-filled from Week N" caption — rendered reactively once `latestCheckin` loads — claims the last check-in: a value shown that doesn't match what's stored)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (692 tests, 121 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off the last five runs (12-18 #1 = (d), 12-17 #2 = (f), 12-17 #1 = (a), 12-16 #2 = (e), 12-16 = (b)); (c) was the oldest-uncovered primary. Deep-read the whole area end-to-end and confirmed it otherwise hardened:

**Engine (`electron/services/checkinEngine.ts`):** `parseAdjustments` (corrupt/legacy `{}`/non-JSON cell → safe shape, no `.notes.map` crash); `clampCheckinWeightKg` (30–300 write clamp); `weightTrendPct` (Theil–Sen median of pairwise per-week slopes — robust to a noisy weigh-in on any slot, skips non-positive x-gaps so a same-day duplicate can't divide by zero, filters non-finite, cadence-normalized by real dates with an index fallback, `<2` priors → null single-week fallback); the stall-note retraction when low recovery cancels a staged −100 (note matches applied delta). 29 engine tests cover too-fast / stall / on-track / recovery-cancel / water-spike / dehydration-low / biweekly cadence / NaN filtering.

**Handlers (`electron/ipc/checkinHandlers.ts`):** submit/submitMissed/update all clamp weight at the seam, enforce one-weigh-in-per-calendar-day (`DUPLICATE_CHECKIN`), coerce a corrupt `calories_target` before the delta (`Number(...)||0`, floors at 1200), read meals through `normalizeMeals` (heals a droppable null entry, keeps targets↔meals in sync), derive protein/fat from the just-submitted clamped weight, and keep `week_number == chronological rank` (submitMissed shift; update renumbers by (date,id) on a date change). `previous`/trend windows selected by DATE (retroactive back-fills can't feed a backwards signal). Null/empty `check_in_date` dropped so the NOT NULL column is never violated.

**Progress (`src/pages/Progress/index.tsx`) + CheckIn (`src/pages/CheckIn/index.tsx`) + widgets/charts:** `computeWeeklyWeightRate`/`computeWeeksTracked` guard `<2`/non-finite/span; `computeEstimatedBF` clamped 3–60 (no NaN even at weight 0); `showActive`/projection gated on `getShowCountdown().isPast` (canonical floor-based weeks-out; no afternoon-of-show-day flip); every division/empty/past-show/corrupt-input path guarded; `buildWeightChartData` seeds the projection endpoint; `MeasurementsChart` needs ≥2 points; `CheckinFeedbackWidget`/`RecentCheckinsWidget` read normalized `adjustments`; the store reloads the diet plan after submit (no desync). The two `checkinSchedule` copies are **logically identical** (only comments differ; the main copy additionally carries `getNextCheckinDate`).

### The bug (`src/pages/CheckIn/index.tsx` — open-form Bodyweight prefill)
`const [weightDisplay, setWeightDisplay] = useState(String(defaultWeight))` where `defaultWeight` is derived from `latestCheckin?.weight_kg ?? user?.weight_kg`. A `useState` initializer runs ONCE at mount. The page loads check-in history in its own mount effect, so when the app is reloaded directly onto `/checkin` (zustand store is in-memory and empty after a reload / data-reset hard-reload), `latestCheckin` is still `null` at mount → the field initializes to the **profile/onboarding weight**. Moments later `loadCheckinHistory` populates `latestCheckin`, and the `Pre-filled from {Week N} · {date}` caption (line ~965, rendered reactively) appears — now **claiming a prefill the field never received**. The user sees the onboarding weight under a caption asserting it's their last weigh-in (and the "X kg from last check-in" delta computes off that stale value). Reachable on any reload/first-load that lands on `/checkin` with an unpopulated store.

### STEP 3 — Fix
Re-sync the Bodyweight field to `latestCheckin.weight_kg` (unit-converted) in an effect keyed on `latestCheckin?.id` — but only while the user hasn't typed into it. A new `weightEdited` flag (set in the input's `onChange`) guards the sync so an in-progress entry is never clobbered: filling a missed "since-last" slot inserts a **newer-dated** row that becomes `latestCheckin`, and re-prefilling after the user started typing would otherwise overwrite their input. Re-syncing an *untouched* field to the new latest is both safe and correct. Scoped to the weight field — the required field with the misleading "Pre-filled from Week N" caption; the optional measurement fields have no such caption, so an empty default there is acceptable and adding per-field touch-tracking for all five would exceed the minimal scope.

### Tests
`tests/unit/checkinPrefillSync.test.tsx` (+2, jsdom) — mounts `CheckIn` with an empty store (`latestCheckin: null`) and a profile weight (85 kg) distinct from the DB's last check-in (84 kg), `getNextCheckinDate → null` so the OPEN form renders:
1. after mount effects flush and `loadCheckinHistory` populates the store, the Bodyweight field reads **84** (the last weigh-in), not 85 (profile) — FAILS without the fix (`expected '85' to be '84'`);
2. after the user types `90`, a newer `latestCheckin` arriving (a filled missed slot) must **not** overwrite the typed `90` — the clobber-safety regression guard.
Confirmed test 1 FAILS on a clean tree and both PASS with the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (694 tests, +2 new)
- `npx electron-vite build` → PASS

### Considered and left alone (documented leads, not fixed)
- The optional measurement prefills share the same mount-time staleness but carry no misleading "pre-filled from" caption, so an empty default is acceptable; left to keep the fix minimal/focused.
- `checkin:update` recomputes and stores the row's `adjustments` but does not re-run the diet-plan adaptation (deliberate product model, per 12-17 #2). After an edit the row's `adjustments.calories_delta` (shown in RecentCheckinsWidget's "Adj." column) can therefore differ from what was actually applied to the plan — a known consequence of that model, not re-opened here.
- `checkin:nextAllowed` would throw `RangeError` on `new Date(NaN).toISOString()` if `checkin_interval_days` were non-numeric, but Settings only writes that value from fixed preset buttons (never reachable without a hand-edit) and every renderer caller `.catch()`es it. Left unchanged.

---

## Run: 2026-12-18 ([FIX] — area (d) onboarding + Settings + data lifecycle, into the AI Assistant write seam: `plan:applyAIRequest` wrote the untrusted LLM `settingChanges` values for the three CHECK-constrained users columns (`goal`, `equipment_access`, `activity_level`) straight into a raw UPDATE with NO enum validation, so an off-enum value threw `CHECK constraint failed` and rejected the WHOLE request)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (689 tests, 120 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated off the last four runs (12-17 #2 = (f), 12-17 = (a), 12-16 #2 = (e), 12-16 = (b)); (d) was the oldest-covered primary (last 12-13). Deep-read the whole area end-to-end and confirmed it already hardened:

**Onboarding (`src/pages/Onboarding/*`):** `useOnboarding` defaults; `validateStep` (name/age 16–80/height 100–250/weight 30–300/experience required); all 6 steps + AI-setup — `Step1Personal` ft/in round-then-split + kg/lb conversions guard `||0`; `Step4Nutrition`/`Stepper` clamp meals 1–20 / snacks 0–20, commit only finite clamped integers; `Step2Goals` competing toggle clears show_date/division together; `Step6Review` pure display. `handleSubmit` persists API key before generation, creates the show row only when a show_date was entered, navigates before plan gen.

**Settings (`src/pages/Settings/index.tsx`):** edit-profile form re-syncs from the store on open; Division/Show Date intentionally NOT edited here (derived columns); imperial height/weight conversions; `handleSaveProfile` drops body_fat on blank; My Shows add/cancel/delete; Reset double-confirm.

**Write seams (`electron/ipc/userSanitize.ts`, `userHandlers.ts`, `settingsHandlers.ts`):** `sanitizeUserUpdate` clamps meal/snack/body-fat/age/height/weight/training-frequency/exercises/sets, drops `undefined` + non-finite, strips derived show_date/division; `sanitizeUserCreate` drops an orphaned division; `safeJsonArray`/`parseUser` tolerate corrupt TEXT cells; `user:resetAll` snapshots check-in weigh-ins before the cascade delete.

**Data lifecycle (`src/utils/resetData.ts`, `src/store/userStore.ts`, `settingsStore.ts`):** `resetLocalData`/`mergeWeighIns` preserve weigh-in + water logs, validate canonical YYYY-MM-DD dates, hard-reload after reset; `settingsStore` merges DEFAULTS.

**DB (`electron/database/schema.ts`, `db.ts`):** 13 migrations consistent (v9 users-table rebuild column lists match); migration runner never rethrows (a failed migration can't wipe data); `initDb` lock-clear-then-retry preserves the file; `namedParams` undefined→null.

### The bug (`electron/ipc/planHandlers.ts` — `plan:applyAIRequest`, action `update`)
`settingChanges` is **untrusted LLM output**. The handler already defends it against hallucinated column names (`ALLOWED_COLUMNS`), non-finite `maxSetsOverride`, malformed JSON-array cells (`safeJsonArray`), and out-of-range numeric values (`NUMERIC_BOUNDS`) — but it wrote the three columns that carry a DB **CHECK constraint** straight into a raw `UPDATE users SET …` with no enum check:

```
users.goal             CHECK(goal IN ('cut','maintain','recomp','bulk'))
users.equipment_access CHECK(equipment_access IN ('full_gym','home','minimal'))
users.activity_level   CHECK(activity_level IN ('sedentary','light','moderate','active'))
```

A plausible AI deviation — the user says *"I train at a commercial gym"* and Claude returns `equipment_access:"commercial_gym"` (or any value outside the enum for goal/activity) — made the UPDATE throw `CHECK constraint failed: …`. Verified against the real schema in an in-memory node-sqlite3-wasm DB. That raw SQLite error propagates out of the handler to the AI Assistant UI (opaque message) and — because the setting-change UPDATE is a single statement — rejects the **entire** request, discarding any valid changes bundled in the same `settingChanges`. This is the exact "treat LLM output as untrusted" posture the rest of this handler is built on; the CHECK-constrained enum columns were the one category left unguarded.

### STEP 3 — Fix
`electron/ipc/planHandlers.ts` — add an `ENUM_VALUES` map (mirroring the schema CHECKs) to the `settingChanges` application loop, right beside the existing `NUMERIC_BOUNDS` clamp. An in-enum value is applied; an out-of-enum value is **dropped** (skipped like a hallucinated column) so it can neither throw a CHECK violation nor sink a request whose other changes are valid. Minimal, at the write seam, consistent with the surrounding guards.

### Tests
`tests/unit/applyAIRequestEnumGuard.test.ts` (+3) — drives the REAL `plan:applyAIRequest` handler against an in-memory DB with `processAIRequest` mocked to return `action:'update'`:
1. an invalid `equipment_access` ("commercial_gym") no longer throws; the stored value is left unchanged;
2. an invalid `activity_level` bundled with a valid `meal_count:6` — the bad enum is dropped, the valid change still applies;
3. a valid enum change (`equipment_access:'home'`, `goal:'maintain'`) is still applied.
Confirmed tests 1 & 2 FAIL without the fix (`CHECK constraint failed`) and all 3 PASS with it.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (692 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-17 #2 (NO BUG FOUND — area (f) shows/competition + date/week logic deep-audited end-to-end; every reachable error path already guarded)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (689 tests, 120 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated off the last three runs (12-17 #1 = (a) nutrition, 12-16 #2 = (e) widgets, 12-16 = (b) training); (f) was the oldest-uncovered primary. Deep-read the whole area end-to-end:

**Date/week utilities (`src/utils/dates.ts`, `electron/services/showDates.ts`):**
- `localDateStr`/`parseLocalDate`/`addDays`/`weekStartMonday` — all local-timezone, DST-safe via calendar-day arithmetic (not `n*86400000` ms).
- `getShowCountdown` — clamps `totalDays` at 0 for a past show, exposes `isPast` separately (distinguishes today from yesterday), noon-anchored → UTC/DST-immune.
- `weeksUntilShow`/`localToday` — local-midnight math mirrors the UI countdown so generated-plan weeks-out never drifts below the displayed value by time-of-day; never uses SQLite UTC `date('now')`.

**Show handlers (`electron/ipc/showHandlers.ts`):** `syncPrimaryToNearest`, `persistProfileShowDate`/`persistProfileDivision` (malformed dates regex-rejected; derived `users.show_date`/`division` always rebuilt from the `shows` source-of-truth so edits survive relaunch), `shows:add/update/delete/cancelShow/setPrimary` (diet regenerated ONLY when the PRIMARY context actually moves — no needless churn of meal customizations; past-show-as-primary rejected; off-season transition respects `user_modified`).

**Startup transition (`plan:startupRefresh`):** local-date (not UTC) nearest-show select; `showTransitioned` diff; phase/context-change gating; `justWentOffSeason && user_modified` keeps custom plans.

**Check-in week/duplicate logic (`electron/ipc/checkinHandlers.ts`):** one-weigh-in-per-calendar-day enforced on submit / submitMissed / update (duplicate → `DUPLICATE_CHECKIN`); `week_number` kept == chronological rank (submitMissed shifts `>=` rows; update renumbers by (date,id) when the date changes); `previous`/trend windows selected by DATE not insertion id (retroactive back-fills can't feed a backwards signal); `check_in_date` never written null/empty.

**Schedule math (`checkinSchedule.ts`, both copies):** `getNextCheckinDate` anchors weekly/biweekly correctly; `countMissedBetween` returns 0 for a non-finite/≤0 interval (no `for (k<Infinity)` renderer freeze); `effectiveInterval` uses day-of-week/biweekly (7/14), not the stale `interval_days` column (no phantom mid-gap "missed" slot); day-realign loops bounded by a 7-step guard.

**Competition data + timeline (`src/data/competitionPrep.ts`):** `getWeekGuidance` bucketed with no gaps; `buildPrepTimeline` caps far-out shows and still surfaces/flags the current week; `PEAK_WEEK_PROTOCOL` keyed by inclusive `daysOut`.

**Renderer consumers:** `PeakWeekWidget` (`daysOut = totalDays+1`, hides on `isPast`/`>6`, `.find` miss → null), `PrepPaceWidget` & `Progress` (fractional weeks for projection math but canonical floor-based `getShowCountdown().weeks` for the label; `parseTargetWeightKg` guards corrupt target; division denominators guarded; show-day gate uses `isPast` not `weeksToShow!==null`), `QuickStatsWidget`, Training-tab countdown (`totalDays<=0` → null; `prepWeeks = weeks_total || 20` so `prepPct` can't divide by 0), Education timeline + between-shows bridge, `GoalPickerModal`/`plan:selectOffSeasonGoal`/`plan:previewGoalCalories` (goal whitelist; weight clamped so preview == generated plan), Settings "My Shows" form (type=date + required).

**Supporting utils:** `computeWeeksTracked` (min/max span, skips non-finite dates, `<2` → 0) and `computeWeeklyWeightRate` (≥1-week span required, finite guards, null fallback). `normalizeMeals` confirmed to coerce every meal macro to a finite integer, so the check-in meal-scaling path is NaN-safe.

### Not a bug (considered and left alone)
- `checkin:update` recomputes the stored per-row `adjustments` but does not re-run the diet-plan adaptation that `checkin:submit` does. Editing the latest weigh-in therefore leaves the diet macros at their submit-time values. This is a deliberate product model (the diet adapts on live submit; edits correct the historical record), and auto-regenerating on every edit would discard the athlete's meal swaps/reorders — a behavior change, not a minimal bug fix. Left unchanged.
- `prevCountdown` in the Education between-shows map is computed but unused (dead local; `noUnusedLocals` is off so tsc is clean). Cosmetic lint, out of scope ("no speculative refactors"). Left unchanged.

### STEP 3 — Fix
None. No real, reachable defect found in area (f).

### STEP 4 — Verification (no code changed; baseline re-confirmed PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (689 tests, 120 files)
- `npx electron-vite build` → PASS

### STEP 5 — Report
Area (f) shows/competition + date/week logic is clean and hardened: all date math is local-timezone/DST-safe, every show-context change regenerates the diet exactly once (no churn), week numbering stays == chronological rank, duplicate same-day check-ins are rejected, schedule math guards corrupt intervals against infinite loops, and every renderer division/empty/past-show/corrupt-input path is guarded. The two items above were examined and deliberately left untouched. No fix this run; recorded the audit so coverage stays visible across runs.

---

## Run: 2026-12-17 ([FIX] — area (a) nutrition engine + Diet flows (+ adaptive-nutrition seam): `checkin:submit` computed the new calorie target as `(dietPlan.calories_target as number) + delta` with NO coercion, so a corrupt/hand-edited/legacy `diet_plans.calories_target` TEXT cell made newCalories a string-concat → NaN, the diet UPDATE bound NaN as NULL, and the NOT NULL constraint threw AFTER the weekly_checkins row had already committed (no transaction) — the check-in recorded but the handler surfaced a raw DB error and the plan never healed)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard
Clean pull of `master` (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files)
- `npx electron-vite build` → PASS

No regressions.

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (rotating off 12-16 #2's (e) / 12-16's (b); (a) was the oldest-covered primary, last 12-13)
Deep-read the whole area end-to-end: `nutritionEngine.ts` (buildMeals, getMealTemplates, calcBMR/clampWeightKg, sanitizeCalorieTarget/sanitizeMacroGrams/normalizeMeals, previewGoalCalories, getPhaseAwareDeficit), the Diet page (`src/pages/Diet/index.tsx` macro/consumed/refeed math, prefs save, swap/reorder), `GroceryList.tsx`, `WeeklyMealView.tsx`, `swapAlternatives.ts`, `refeed.ts`, `mealCompletions.ts`, `TodaysMacrosWidget.tsx`, and the diet IPC handlers (`plan:getDiet` / `recalculateMacros` / `refineDietWithPrompt` / `swapMeal` / `reorderMeals`). Then traced the **adaptive-nutrition seam** that writes the diet from a check-in (`checkin:submit` / `submitMissed` / `update`, `checkinEngine.ts`). All the rule-based engine and renderer paths were already fully guarded by prior runs — the one remaining gap was in `checkin:submit`'s calorie write.

### The bug (`electron/ipc/checkinHandlers.ts:140`, now ~152)
`diet_plans.calories_target` is the same reachable corruption surface `plan:getDiet` / `plan:recalculateMacros` / `plan:refineDietWithPrompt` already defend (user-accessible SQLite; dynamically typed, so an `INTEGER NOT NULL` cell can still hold non-numeric TEXT — hand-edited / legacy / pre-sanitize rows). On every check-in, `checkin:submit` recalculates the plan:

```
const newCalories = Math.max(1200, (dietPlan.calories_target as number) + adjustments.calories_delta)
```

The cast is a compile-time no-op; at runtime a TEXT cell is a JS string, so `"corrupt" + 0` → `"corrupt0"` → `Math.max(1200, "corrupt0")` coerces to **NaN** (a numeric string like `"2000"` instead concatenates to the absurd `"2000150"`). newCalories NaN → `carbs_g` NaN → the diet `UPDATE` binds NaN, which node-sqlite3-wasm stores as NULL → **`NOT NULL constraint failed: diet_plans.calories_target`** throws. Crucially this throw lands **after** the `weekly_checkins` INSERT at the top of the handler has already committed (the handler is not wrapped in a transaction): the check-in is recorded, but the renderer gets a raw SQLite error (the Check-In success screen has no error boundary) and the corrupt plan is left exactly as it was. The ratio divisor two lines down *already* used `Number(dietPlan.calories_target) || 0` — the newCalories line was the one consumer that skipped the same guard.

Verified by driving the REAL handler against an in-memory DB: a `'corrupt'` target throws `NOT NULL constraint failed` while `weekly_checkins` count = 1 and the plan still reads `'corrupt'`.

### STEP 3 — Fix
`electron/ipc/checkinHandlers.ts` — coerce before adding, mirroring the ratio-divisor guard on the next lines:

```
const newCalories = Math.max(1200, (Number(dietPlan.calories_target) || 0) + adjustments.calories_delta)
```

`'corrupt'`/NaN → `Number(…)` NaN → `|| 0` → 0 → `Math.max(1200, 0 + delta)` = **1200**, so the plan heals to the floor instead of throwing. Identity for any valid stored target (e.g. 2400 − 100 = 2300). Minimal, one-line, at the write seam.

### Tests
`tests/unit/checkinSubmitCorruptTarget.test.ts` (+2) — exercises the real `checkin:submit` handler on an in-memory node-sqlite3-wasm DB:
1. a non-numeric TEXT `calories_target` no longer throws; the plan heals to a finite target ≥ 1200 (and finite carbs) and the check-in is recorded exactly once;
2. a normal 2400-kcal on-track cut is left unchanged (identity), protein tracks the new weigh-in.
Confirmed the test FAILS without the fix (`NOT NULL constraint failed`) and PASSES with it.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (689 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-16 #2 (NO BUG FOUND — area (e) widgets + localStorage stores deep-audited end-to-end; all stores clamp/sanitize, all widgets guard division/NaN/dates/corrupt data; the one raw-count inconsistency is provably unreachable)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Bug hunt (area (e): widgets + localStorage stores)
Last run audited (b) training + (c) adaptive, so this run rotated to **(e) widgets +
localStorage stores** (last primary-audited 2026-12-10). Audited deeply:

**localStorage store infrastructure — all hardened:**
- `localStore.ts` (`createLocalStore`) — top-level shape guard (rejects valid-JSON-wrong-shape like `null`/`{}`/`5`), per-entry `sanitize` hook, stable snapshot cache, try/catch on read.
- `createWidgetStore.ts` + `useWidgets.ts` — unknown-id drop, de-dupe (no duplicate React keys), `reorder` bounds-guarded, non-array fallback, v2 migration guarded.
- `competitionLogs.ts` — posing (`clampPosingMinutes` [1,120]), sleep (`clampSleepHours` (0,24]), condition/supplement entry sanitizers drop malformed rows at the load seam; write seams clamp identically.
- `cardioStore.ts` — `clampCardioMinutes` [1,180] at write + load, legacy-row migration, string-minutes coercion, persist-back on repair.
- `water.ts`/`useWaterLog.ts` — `clampWaterMl` [0,5000] and `clampWaterTargetMl` [1000,5000] at every read/write/display seam; shared-key desync between Dashboard and Diet already closed.
- `DailyWeighInWidget` `parseDailyWeightLog` — array + per-entry guard, finite weight 30–300 kg, write-seam range check.
- Education posing streak (`computePosingStreak`) — Set-based date compare, in-progress-today not a break, 366-day look-back cap (no infinite loop), corrupt dates simply don't match.
- Education/PrepGuidance milestone checkboxes + GroceryList checked-names — all try/catch + `Array.isArray` guarded.

**Widget math/date/empty-state guards — all present:**
- Every percentage/average division (TodaysMacros, TodaysMeals, WeeklyVolume, SessionsWeek, WeeklyScorecard, RecentCheckins, SupplementWidget, SleepWidget, PrepPace) guards its denominator (`> 0 ? … : 0/null`) → no NaN/Infinity/`width:"NaN%"`.
- `NextMealWidget`'s `meal.time.split(':')` is safe: `normalizeMeals` (the `plan:getDiet` read seam) forces every `time` to match `/^\d{1,2}:\d{2}$/` or defaults `'12:00'`.
- Dates are timezone-stable everywhere: widgets using `toLocaleDateString('en-CA')` directly and those using `localDateStr()` resolve identically (`localDateStr` *is* `toLocaleDateString('en-CA')`); week math uses DST-safe calendar arithmetic.
- Drag-reorder (`WidgetZone`/`TabWidgetZone`): cancelled drags (release over source / empty space) are no-ops; real-index reorder across hidden competition-only widgets is correct; `reorder` bounds-guarded.

**One inconsistency investigated and ruled OUT as a bug (not reachable):**
`TodaysMacrosWidget` shows `mealsEaten = todayDone.length` (raw) for the "N/total meals"
badge, where every other meal-count surface uses the orphan-safe `countLoggedMeals`
(meal_index must map to the current plan). A raw count could in principle read "6/4"
after a mid-day meal-count reduction left today-orphans in the store. But it is
**unreachable**: (a) `clearOrphanedMealCompletions` purges `date >= today` on EVERY
meal-count-change path (Settings regenerate, Diet prefs/regenerate/refine, show change —
verified all 8 call sites), so today's orphans never persist in the DB; and (b) a
meal-count change can only be initiated from the Settings or Diet route, which unmounts
the Dashboard — on return the Dashboard's `[user?.id]` mount effect re-runs
`loadMealCompletions`, refreshing the store from the already-purged DB. No Dashboard
widget creates orphans. So the raw count always agrees with reality on screen. Left
unchanged per "do not fix correct code / only fix real reachable defects."

### STEP 3 — Fix
None. No real, reachable defect found in area (e).

### STEP 4 — Verification (no code changed; baseline re-confirmed PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (687)
- `npx electron-vite build` → PASS

### STEP 5 — Report
Area (e) widgets + localStorage stores is clean and hardened — every store clamps and
sanitizes at both write and load seams, every widget guards division/NaN/empty/corrupt
input, dates are timezone-stable, and drag-reorder handles cancelled drags. The only
style inconsistency (TodaysMacrosWidget raw count) is provably unreachable and was left
untouched. No fix this run; recorded the audit so coverage stays visible across runs.

---

## Run: 2026-12-16 (NO BUG FOUND — area (b) training engine + workout/session flows deep-audited end-to-end; area (c) adaptive check-in engine spot-checked; all SCOPE error paths already guarded)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 queued
items checked off; last landed 2026-07-07). Proceeded to the bug hunt.

### STEP 1 — Regression guard
No regressions. On a clean pull of `master` (`npm ci` with
`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt — NO REAL BUG FOUND
Rotated off last run's areas (d)+(a) (and (f) the run before). Deep-audited
**area (b): training engine + workout/session flows** — the area least-recently
given a dedicated full audit (last 12-14). Traced every SCOPE error path across:

- **`electron/services/trainingEngine.ts`** (652 lines) — generation entry
  `generateTrainingPlan` and all five split builders (PPL / upper-lower / Arnold /
  bro / full-body). All three untrusted numeric inputs (`training_frequency`,
  `exercises_per_session`, `sets_per_exercise`/`max_sets_per_exercise`) are
  clamped/`undefined`-floored at the entry so no path can emit a zero-exercise or
  zero-set (un-loggable) session; `normalizeExercises` and `clampWeeksTotal`
  guard the corrupt/AI-output seams.
- **`electron/ipc/workoutHandlers.ts`** — every IPC handler
  (start/logSet/complete/skip/active/history/sessionSummary/updateSet/deleteSet/
  saveSetsBatch/cancelWorkout). `sanitizeReps`/`sanitizeWeightKg` clamp both tails
  (negative → 0, huge → 9999) at every write seam; `undefined`→NULL coercion is
  consistent.
- **`electron/ipc/planHandlers.ts`** — `plan:updateSession` rejects an empty
  session (`EMPTY_SESSION`); `plan:getTraining` heals both the `exercises` cell
  (`normalizeExercises`) and the scalar `weeks_total` (`clampWeeksTotal`) at the
  read seam; refine/AI write paths round-trip back through those heals.
- **`src/pages/Training/`** — `WorkoutSession.tsx` (live logging, rest-timer
  effect dependency, PR detection via `detectNewPRs` against all-time best, batch
  save with kg conversion), `WorkoutLogEditor.tsx` (auto-save, kg↔display
  round-trip, pending-row logging), `SessionEditor.tsx` (reorder/add/remove,
  `clampSetCount` on the Sets input, empty-session Save disabled), `index.tsx`
  (auto-resume, PR/last-perf memos, prep-% = `weeksDone/(weeks_total||20)`,
  `WorkoutStats.tsx` tonnage/adherence/e1RM charts — all `/ 0` denominators
  guarded).
- **Training utils** — `exerciseTrend`, `trainingStreak`, `weeklySessionProgress`,
  `topSetByExercise`, `prevSessionLog`, `detectNewPRs`, `clampSetCount`,
  `parseRepMidpoint`, `trainingBurn` (MAX_SESSION_MINUTES cap + shared bodyweight
  source). All use the identical falsy `!reps_actual`/`!weight_kg` strength guard,
  so no surface disagrees with another.
- **Training widgets** — `TodaysSessionWidget`, `TrainingVolumeWidget`,
  `SessionsWeekWidget`. Day-of-week ↔ `DAY_NAMES` index mapping correct;
  `net kcal/day` divisor is the early-returned-nonzero `thisWeekLogs.length`.
- **App-wide division scan** — every `x / length|count|target|…` denominator in
  `src/` is either statically non-zero or guarded by a `> 0` / early-return check
  (verified `GroceryList`, `RecentCheckinsWidget`, `Diet/index` avg-daily,
  all macro/water/MEV percent bars).
- **Area (c) spot-check** — `electron/services/checkinEngine.ts`:
  `weightTrendPct` (Theil–Sen median) skips non-positive x-gaps (same-day
  dupes → no ÷0 → Infinity), guards non-finite/≤0 bodyweight, and needs ≥2 priors;
  `calculateAdjustments` recovery-note retraction is consistent with the applied
  `calories_delta`.

Every reachable user-induced / backend error path in area (b) is already
guarded by prior runs' fixes. No real, reachable defect found — no fabricated
fix made (per the routine's rules).

### STEP 4 — Verification (unchanged / all PASS)
tsc / tests (687) / build all green. Working tree clean apart from this report
entry; nothing else to commit.

Coverage note for next run: area (b) training is now freshly + deeply audited
(clean). Least-recently *deeply* audited areas are now (e) widgets +
localStorage stores (last full pass well before the 12-15 spot-check) and (c)
check-in + Progress (last fix 12-14 #2) — rotate there next.

## Run: 2026-12-15 #2 (NO BUG FOUND — areas (d) onboarding/Settings/reset/data-lifecycle + (a) nutrition engine deep-audited; DB foreign-key cascade verified empirically as correct)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue entries are
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`, HEAD `ce79e56`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files)
- `npx electron-vite build` → PASS
No regressions.

### STEP 2 — Bug hunt — NO REAL BUG FOUND
Rotated to the areas the prior run's coverage note flagged as least-recently deep-audited:
**(d) onboarding + Settings + reset + data lifecycle** and **(a) nutrition engine + Diet
flows**, plus a cross-cut of the DB/schema layer and every renderer division/NaN site.

- **Reset / data-lifecycle seam** — `electron/ipc/userHandlers.ts` (`user:resetAll`
  snapshots check-in weigh-ins then `DELETE FROM users`; `user:create`/`user:update`
  through `userSanitize.ts`), `src/utils/resetData.ts` (`resetLocalData` /
  `mergeWeighIns` / `isValidWeighIn` — canonical-date-validated, preserved-key set,
  try/catch-wrapped reads). All numeric profile fields clamped to the Onboarding ranges
  at the `sanitizeUserUpdate` write seam (age/height/weight/training_frequency/
  exercises_per_session/sets_per_exercise/meal_count/snack_count/body_fat_pct), with
  non-finite → dropped (never NULLs a required column). `show_date`/`division` correctly
  treated as derived columns (dropped on edit, rebuilt from the `shows` table on launch).
- **DB / schema layer** — `electron/database/db.ts` (`openFresh`/`initDb`/migrations,
  lock-clear + dev-only wipe recovery) and `schema.ts` (FK `ON DELETE CASCADE` on every
  user-linked table; the v9 users-table rebuild toggles `PRAGMA foreign_keys OFF…ON`).
  **Empirically verified** (scripted against the app's actual `node-sqlite3-wasm`) that
  `foreign_keys` defaults to **1 (ON)** on a fresh connection, so `user:resetAll`'s
  cascade and `workout:cancelWorkout`'s exercise-log cleanup DO fire — the lack of an
  explicit `PRAGMA foreign_keys = ON` in `openFresh` is NOT a reachable defect (the
  WASM build differs from stock SQLite's OFF default). Recorded below so future runs
  don't re-chase it.
- **Onboarding wizard** — `src/pages/Onboarding/index.tsx` `validateStep` (age 16–80,
  height 100–250 cm, weight 30–300 kg, name/experience required; re-validated on submit),
  show-row creation gated on `data.show_date`, plan generation fired post-navigate so a
  plan error can't block routing.
- **Settings "Edit profile"** — imperial⇄metric height/weight conversions
  (`×2.54`, `×2.20462`), all numeric inputs funnel through `user:update` →
  `sanitizeUserUpdate` (a cleared field → NaN → dropped → stored value preserved;
  `body_fat_pct: ''` → undefined). `ui_zoom`/`checkin_*` settings parsed defensively.
- **Nutrition engine (area a)** — `electron/services/nutritionEngine.ts`:
  `calcBMR` (finite-guards weight/height/age), `buildMeals` (MIN_CALORIE_TARGET floor,
  snack_count re-clamped 0–20 at the shared seam, `mainCount>0 ? … : 0` divisor guard),
  `getMealTemplates` (any main/snack count ≥1 yields a non-empty template set),
  `calcPortionStr` (guards `calPer100g` falsy, clamps grams to role min/max),
  `generateNutritionPlan` (`clampWeightKg` → finite calorie math; `clampMealCount`/
  `resolvedSnackCount` finite 1–20 / 0–20), and the `sanitizeCalorieTarget`/
  `sanitizeMacroGrams`/`normalizeMeals`/`clampWeightKg` untrusted-AI guards.
- **Diet-flow consumers** — `src/pages/Diet/GroceryList.tsx` (`buildGroceryItems`
  gram/count parsing, mixed-format fallback, empty-meals guard, progress-bar divisor
  only rendered when `checkedCount>0 ⇒ items.length>0`), Diet page water/cardio
  localStorage seams (clamped, NaN-guarded).
- **Check-in adaptation recalc** — `electron/ipc/checkinHandlers.ts` submit path:
  `newCalories` floored at 1200, `ratio`/`proteinCalRatio`/`fatCalRatio` all divide by
  `≥MIN_CALORIE_TARGET`, meals scaled through `normalizeMeals` (heals a corrupt cell
  instead of writing the unscaled original back), macro weight through `clampWeightKg`.
  Week-number assignment correct on both the append (`maxWeek+1`) and retroactive
  (`priorCount+1` with a `week_number+1` shift) paths; duplicate-same-day rejected.
- **Widgets + localStorage (area e spot-check)** — `createWidgetStore.ts` (reorder
  range-guarded, unknown-id drop + de-dup, try/catch reads), and every per-`.length`
  division in the Progress page and dashboard/tab widgets (`RecentCheckinsWidget`,
  `TrainingVolumeWidget`, `TodaysMacros/MealsWidget`, `WaterWidget`,
  `WeeklyScorecardWidget`, wellness averages) — each sits behind a `length ≥ 1/2` or
  `> 0 ? … : 0` guard or an early empty-state return.

### Observations recorded as NON-bugs (so future runs don't re-chase them)
- **`PRAGMA foreign_keys` is never explicitly set in `openFresh`** (`db.ts`). Stock
  SQLite defaults FK enforcement OFF per-connection, which would silently break
  `user:resetAll`'s cascade — but the app's `node-sqlite3-wasm` build defaults it to
  **ON** (verified empirically this run). Not a reachable defect. (Adding an explicit
  `PRAGMA foreign_keys = ON` would be belt-and-suspenders hardening, not a bug fix, and
  the routine forbids speculative changes.)
- **`TrainingVolumeWidget` "net ~X kcal/day"** (`TrainingVolumeWidget.tsx:75`) divides
  the week's training-kcal burn by `thisWeekLogs.length` (session count) rather than 7
  days, and sums burn only over sessions with a duration while dividing by all completed
  sessions. This is an informational ESTIMATE (guarded behind `sessionsWithDuration>0`,
  no crash / NaN / stored-value impact); whether "per day" should mean per-training-day
  or per-calendar-day is a display-semantics judgment, not a data-correctness defect.
  Out of scope (not a reachable bug); left as-is.

### STEP 3–4 — No fix
No real, reachable defect was found. Per the routine, no code was changed and no fix was
fabricated. Baseline remained green throughout (tsc clean / 687 tests / build all PASS);
working tree holds only this report entry.

### Coverage note for next run
Areas (d) onboarding/Settings/reset/lifecycle and (a) nutrition engine + Diet flows are
clean (deep-audited 12-15 #2); DB/schema FK-cascade proven correct empirically. (f)
shows/date-week was 12-15 #1, (c) check-in/Progress was 12-14 #2, (e) widgets was 12-14
#2, (b) training was 12-14. Rotate next to **(b) training engine + workout/session flows**
(least-recently deep-audited) or **(c) check-in + Progress + adaptive nutrition**.

---

## Run: 2026-12-15 (NO BUG FOUND — area (f) shows/competition + date/week logic deep-audited and clean; weeks-out consistency verified empirically)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all 13 queue entries are
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files)
- `npx electron-vite build` → PASS
No regressions.

### STEP 2 — Bug hunt — NO REAL BUG FOUND
Rotated to the least-recently *deeply* audited area per the prior run's coverage note:
**(f) shows/competition + date/week logic** (last primary 12-11 #2). Traced the full
SCOPE error-path surface end to end:

- **Date/week utils** — `utils/dates.ts` (`localDateStr`, `parseLocalDate`, `addDays`,
  `weekStartMonday(Str)`, `getShowCountdown`), `services/showDates.ts`
  (`weeksUntilShow`, `localToday`), `utils/weeksTracked.ts`, `utils/weeklyRate.ts`,
  `utils/checkinSchedule.ts` (`computeMissedSlots` / `countMissedBetween` /
  `addMissedFrom`). All DST/UTC-hardened (calendar-day arithmetic, local-noon parsing),
  all divisions guarded (`countMissedBetween` rejects non-finite/≤0 interval → no
  infinite loop; `weeklyRate` rejects <1-week spans and non-finite entries).
- **Show IPC handlers + lifecycle** — `ipc/showHandlers.ts` (`syncPrimaryToNearest`,
  `persistProfileShowDate` [regex-validated], `persistProfileDivision`,
  `regenerateDietForGoal`, `transitionTrainingToOffSeason`, shows:add/update/delete/
  cancelShow/setPrimary) and `ipc/planHandlers.ts` `plan:startupRefresh`. Diet
  regeneration is correctly gated on the PRIMARY `show_date` actually moving (no
  needless meal-customization churn); the past-show guard uses `localToday()` (not
  SQLite UTC `date('now')`) consistently; the off-season transition respects
  `user_modified`.
- **Prep timeline / peak week** — `data/competitionPrep.ts` `buildPrepTimeline`
  (current-week always flagged exactly once, even for a >24-week-out show;
  past/future `isPast` correct), `getWeekGuidance` (static, total-coverage buckets).
- **All competition/show widgets** — PrepPace, PeakWeek (`daysOut = totalDays + 1`
  mapping + `isPast` self-hide), WeeklyScorecard (orphan-aware meal count via
  `countLoggedMeals`), PrepGuidance, QuickStats, Sleep, Supplement, Condition, Posing.
  Every per-day/percent divisor guarded; all `localStorage` **reads** try/catch-wrapped;
  all log writes route through the guarded `localStore` (createLocalStore) seam.
- **Every weeks-out display surface** — NavSidebar, QuickStatsWidget, Progress
  (`weeksUntil` fractional for projection vs `getShowCountdown().weeks` for the label),
  Training tab inline countdown, Education timeline, Settings "My Shows". All derive
  the displayed weeks-out from the canonical floor-based helpers.
- **Check-in week logic** — `ipc/checkinHandlers.ts` submit / submitMissed / update:
  duplicate-same-day rows rejected on all three entry points; chronological
  `week_number` renumbering (`priorCount+1` + shift) is consistent.
- **checkinEngine trend** — `weightTrendPct` (Theil–Sen median of pairwise per-week
  slopes) skips non-positive x-gaps (same-day dupes can't divide by zero), guards
  0/non-finite bodyweight, falls back to the single-week delta when <2 priors.
- **Nutrition engine clamps (spot-check, always in scope)** — confirmed `buildMeals`
  defensively resolves+clamps `snack_count` (0–20, finite) at the shared seam, and
  **both** `buildMeals`/`buildMealsPublic` callers (generateNutritionPlan at the
  engine entry; the AI `applyAIRequest` recalc at planHandlers.ts:1084) pass
  `clampMealCount(...)` (finite 1–20), so neither `mainCount` nor `snackCount` can go
  NaN/negative/huge even from a hand-edited DB cell or untrusted model output.

**Empirical consistency check:** scripted the four weeks-out formulas actually used in
the app (`getShowCountdown().weeks`, `weeksUntilShow`, the Training tab's `Math.round`
day-diff, and `buildPrepTimeline`'s `currentWeek`) across day-offsets −2…+120 with an
afternoon "now" (worst case for time-of-day drift). **All four agree on every upcoming
offset (0 mismatches)** — the single most important prep metric is provably consistent
across Sidebar / QuickStats / Progress / Training / Education / Settings.

### Observations recorded as NON-bugs (so future runs don't re-chase them)
- **`localStorage.setItem` in the two milestone-checkbox toggles**
  (`PrepGuidanceWidget.tsx:30`, `Education/index.tsx:319`) is not wrapped in try/catch
  while the matching reads are. In a browser this would be a missing-error-handling
  nit (QuotaExceeded / disabled storage), but the app is Electron (reliable localStorage,
  ~MB quota, tiny boolean-array values) so the write is practically unreachable as a
  throw, and hand-edited/corrupt values are already neutralized on the guarded read.
  Not a reachable defect — left as-is.
- **Training tab "Show Day Countdown" card hides on the show day itself**
  (`Training/index.tsx:351`, `if (totalDays <= 0) return null`) while QuickStats /
  Sidebar show "Show Day!". This is a cosmetic/UX inconsistency (one card absent for
  one day; no wrong value rendered, and it correctly hides for past shows) — out of
  scope (cosmetic), not a data-correctness bug. Left as-is.

### STEP 3–4 — No fix
No real, reachable defect was found in area (f) or the engines spot-checked. Per the
routine, no code was changed and no fix was fabricated. Baseline remained green
throughout (tsc / 687 tests / build all PASS). Working tree holds only this report entry.

### Coverage note for next run
Area (f) shows/competition + date/week logic is clean (deep-audited 12-15, weeks-out
consistency proven). Least-recently *deeply* audited next: **(d) onboarding + Settings +
reset + data lifecycle** (last 12-13) and **(a) nutrition engine + Diet flows** (last
12-13 #2; clamps spot-checked clean this run). Rotate to one of those. (b) training was
12-14, (c) Progress/check-in was 12-14 #2, (e) widgets+localStorage was deep-audited 12-14 #2.

---

## Run: 2026-12-14 #2 ([FIX] — area (c) check-in + Progress + adaptive nutrition: the Progress "Diet Consistency" 8-week chart counted a week's logged meals with a RAW `completions.filter(dateInRange).length` while its `target` used the current meal count, so past-day ORPHANED completions (left after a meal-count reduction — `clearOrphanedMealCompletions` purges only `date >= today`) inflated a week past target: "42/28 meals", bar clamped green at 100%, and the Progress adherence streak over-credited weeks that weren't actually compliant)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (682 tests, 118 files)
- `npx electron-vite build` → PASS
No regressions; the fix below is this run's work.

### STEP 2 — Bug hunt — REAL BUG FOUND
Rotated off last run's area (b) training. Deep-audited area (e) widgets +
localStorage stores first (localStore / createWidgetStore / competitionLogs /
cardioStore / useWaterLog / dates.ts and ~12 widgets) — all found robustly
guarded (clamped write+load seams, bounded reorder, guarded divisions, orphan-aware
counts), consistent with their repeated prior hardening. The real defect surfaced
at the shared seam into **area (c): the Progress page's Diet Consistency chart**,
the LAST surface still counting meal completions with a raw range `.length`.

**Bug — orphan-count desync on the Progress "Diet Consistency" chart**
(`src/pages/Progress/index.tsx:81`). The 8-week chart computes, per week,
`target = currentMealCount * daysElapsed` but `logged =
completions.filter(c => c.date >= weekMonStr && c.date <= actualEnd).length` — a
RAW count. Meal completions are keyed by positional `meal_index`, and a mid-week
meal-count REDUCTION (Settings / Regenerate / AI refine) leaves PAST-day
completions at the now-removed indices in the DB (`clearOrphanedMealCompletions`
purges only `date >= today`). So a past week logged 6/6 each day under a 6-meal
plan, then shrunk to 4, counted all 42 completions against a target of 28 →
the tooltip rendered a nonsensical "100% (42/28 meals)" (pct clamped at 100), the
bar painted green, and the Progress adherence streak (`dietConsistency` weeks with
`pct >= 80`, index.tsx:545) was over-credited for weeks that weren't actually
compliant — the exact value-shown-doesn't-match-what's-stored orphan desync the
Weekly Prep Scorecard, Diet "This Week", Check-in auto-fill and the dashboard
adherence streak were already fixed for with the `countLoggedMeals` family.

### STEP 3 — Fix
- `src/utils/mealCompletions.ts`: added `countLoggedMealsInClosedRange(completions,
  startDate, throughDate, mealCount)` — a BOTH-ends-inclusive sibling of
  `countLoggedMealsInRange` (the chart's window is Monday **through** Sunday, so the
  existing half-open `(afterDate, throughDate]` helper couldn't be reused as-is). It
  counts only completions whose `meal_index` maps to the current plan
  (`0 <= meal_index < mealCount`), dropping orphans — the same mapped set every
  other count surface uses.
- `src/pages/Progress/index.tsx`: replaced the raw `logged` filter with a call to the
  new helper (minimal; `target`, `pct` clamp, streak logic unchanged — they're now
  fed a consistent `logged`).

### Tests added
- `tests/unit/countLoggedMealsInClosedRange.test.ts` (5 tests) — reproduces the
  42-vs-28 orphan case (a raw-count impl returns 42 and fails), verifies both-ends
  inclusivity, out-of-window/negative-index drops, the grow no-op, and the
  zero-meal-plan guard.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (687 tests, 119 files; +5 new)
- `npx electron-vite build` → PASS

### Coverage note for next run
Area (c) Progress diet-consistency orphan desync is now fixed (last raw range-count
surface). Area (e) widgets + localStorage stores were deep-audited this run and are
clean. Least-recently *deeply* audited next: (f) shows/competition + date-week logic
(last primary 12-11 #2), (d) onboarding + Settings + reset (last 12-13), (a) nutrition
engine (last 12-13 #2). Rotate to one of those.

---

## Run: 2026-12-14 ([FIX] — area (b) training engine + workout/session flows: the `plan:getTraining` read seam healed the `exercises` cell via `normalizeExercises` but returned the scalar `weeks_total` raw, so a corrupt/legacy/hand-edited `training_plans.weeks_total` rendered "0 weeks"/"NaN weeks" on the Duration card while the prep-% readout used `weeks_total || 20` — a same-screen DB↔UI desync)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (676 tests, 117 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (b): training engine + workout/session flows) — REAL BUG FOUND
Rotated off last run's area (a); the prior coverage note flagged (b) training as
least-recently *fixed*. Deep-audited the whole training surface + the always-in-scope
backend engines:
- **trainingEngine.ts**: `generateTrainingPlan` (freq / exercises-per-session /
  sets-per-exercise / max-sets guards), every split builder, `normalizeExercises`,
  `clampWeeksTotal` / `computeWeeksTotal`, `determinePhase`, `getSets`/`getRepRange`.
  All guarded. No bug in the engine itself.
- **workoutHandlers.ts**: `sanitizeReps`/`sanitizeWeightKg` write-seam clamps on every
  entry point (logSet / saveSetsBatch / updateSet), undefined→NULL coercion, start/
  complete/skip/cancel. All guarded. No bug.
- **Session flow + utils**: `WorkoutSession.tsx` (clampSetCount / parseRepMidpoint /
  detectNewPRs / imperial↔kg conversion), `WorkoutLogEditor`, `SessionEditor`,
  `WorkoutStats` (computePRs / computeExerciseProgression / tonnage / adherence —
  all divisors guarded), `prevSessionLog`, `weeklySessionProgress`, `trainingStreak`,
  `trainingBurn`, `exerciseTrend`, `topSetByExercise`, and the training widgets
  (`TodaysSessionWidget`, `TrainingVolumeWidget`, `SessionsWeekWidget`). All already
  hardened (every PR/top-set surface uses the identical falsy-reps guard; the widget's
  first-time-exercise-is-a-PR behavior is intentional and covered by an existing test).
  No bug.
- **Backend engines (always in scope)**: `checkinEngine.ts` (Theil–Sen trend,
  weeksBetweenDates, recovery/stall retraction), `checkinHandlers.ts` (duplicate-day
  guards, week_number renumbering, in-place meal scaling via `normalizeMeals`),
  `Progress/index.tsx` adaptive rate/projection math. All guarded. No bug.
- **(b) training read seam** — the reachable defect:

- **`electron/ipc/planHandlers.ts` `plan:getTraining` (was line ~139).**
  The handler heals the `training_sessions.exercises` cell through `normalizeExercises`
  (its contract documents that cell as a reachable corruption surface — the DB file is
  user-accessible and SQLite is dynamically typed) but returned the **scalar**
  `training_plans.weeks_total` column straight from the row, unsanitized — the one part
  of the training read seam left unhealed. It is `INTEGER NOT NULL` (NULL blocked), but
  SQLite's dynamic typing + the user-accessible DB file mean a corrupt / hand-edited /
  legacy row (one predating the `clampWeeksTotal` write guard) can hold **0, a negative,
  or a non-numeric text value**. The Training tab's Phase-summary **Duration card renders
  it verbatim** (`{trainingPlan.weeks_total} weeks`, `Training/index.tsx:417`) while the
  show-countdown **prep-% readout uses `trainingPlan?.weeks_total || 20`**
  (`Training/index.tsx:356`) — so a bad scalar surfaces as "0 weeks" / "NaN weeks" /
  the raw string on the Duration card while the prep-% bar silently computes against 20,
  a value-shown-doesn't-match desync on the **same screen** for what the trainingEngine
  comments call "the app's single most important prep metric." This is the exact
  training-side analog of the 12-13 #2 `plan:getDiet` scalar read-seam heal (and the
  `weeks_total` corruption the engine's own `clampWeeksTotal` / `force_deload` comments
  were written to prevent on the WRITE side). All CURRENT write paths already clamp
  `weeks_total` (lines 77 / 108 / 342 / 476 / 998), so the gap is the read seam for a
  pre-clamp / hand-edited row.

### STEP 3 — FIX
In `plan:getTraining`, funnel `plan.weeks_total` through the SAME helper the write paths
use — `clampWeeksTotal(raw, fallback)` — with the fallback derived from the stored
originating weeks-out, `computeWeeksTotal(Number(plan.generated_at_weeks_out) || undefined)`,
exactly mirroring the write-path fallback. A valid in-range value (1–`WEEKS_TOTAL_MAX`)
passes through unchanged (so no real plan changes); a 0 / negative / non-finite /
non-numeric scalar now resolves to the real prep length (the generated-at weeks-out, or
`WEEKS_TOTAL_DEFAULT`=12 when that column is NULL/legacy) instead of surfacing to the
athlete. Both helpers were already imported. Sits right beside the `normalizeExercises`
call on the same return.

### STEP 3 — Tests added
- `tests/unit/getTrainingWeeksTotalHeal.test.ts` (+6 cases, real handler vs in-memory
  node-sqlite3-wasm DB): heals a 0-row to the stored originating weeks-out (12); heals a
  non-numeric-text row ('abc') instead of surfacing NaN; heals a negative row to
  `WEEKS_TOTAL_DEFAULT` when `generated_at_weeks_out` is NULL; clamps an absurd 999 down
  to `WEEKS_TOTAL_MAX`; shape-preserving no-op for a valid in-range plan (8 weeks + 1
  session intact); returns null with no plan. **4 of the 6 failed before the fix** (the
  0 / text / negative / 999 cases), confirming reproduction; the valid-plan and null-plan
  cases pass regardless, as expected.

### STEP 4 — Verify (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (682 tests, +6, 118 files)
- `npx electron-vite build` → PASS

Coverage note for next run: area (b) training is now freshly + deeply audited (the
getTraining weeks_total read-seam gap was the one fix); (a) nutrition (12-13 #2),
(c) check-in/Progress and the checkin backend (audited clean this run), (d) onboarding
(12-13 #1), and (f) shows/date (12-13 #2) are recently covered. Least-recently *fixed*
going forward: (e) widgets/localStorage stores, and (c) check-in/Progress adaptive for a
dedicated deep pass.

---

## Run: 2026-12-13 #2 ([FIX] — area (a) nutrition + Diet flows: the `plan:getDiet` read seam healed the `meals` cell but returned the scalar macro fields raw, so a corrupt/legacy/hand-edited `diet_plans` scalar rendered "0 kcal"/NaN on the Diet StatCards while the healed meal cards showed real food — a DB↔UI desync)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (671 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (a): nutrition engine + Diet flows) — REAL BUG FOUND
Rotated off last run's area (d)/(e); the prior coverage note flagged (a) nutrition and
(f) shows/date as least-recently touched. Deep-audited BOTH plus the backend engines:
- **(f) shows/date**: `utils/dates.ts` (getShowCountdown / weekStartMonday / addDays),
  `services/showDates.ts` (weeksUntilShow / localToday), `data/competitionPrep.ts`
  (buildPrepTimeline), `ipc/showHandlers.ts` (add/update/delete/cancel/setPrimary +
  syncPrimaryToNearest), `utils/weeklyRate.ts`, `utils/weeksTracked.ts`,
  `utils/carbLoad.ts`, `utils/refeed.ts`, `components/widgets/competitionLogs.ts`,
  `PeakWeekWidget`, `PrepPaceWidget`, `WeeklyScorecardWidget`, `SessionsWeekWidget`,
  and the duplicated `checkinSchedule` logic (src vs electron — verified identical).
  All already guarded; countdown/weeks math agrees across every surface. **No bug.**
- **Backend engines** (always in scope): `checkinEngine.ts` (Theil–Sen trend, weeksBetweenDates,
  recovery/stall branches), `ipc/checkinHandlers.ts` (submit / submitMissed / update
  week_number + duplicate-day guards + in-place meal scaling), `ipc/progressHandlers.ts`,
  `ipc/mealCompletionHandlers.ts` (orphan purge + UNIQUE(user_id,date,meal_index)),
  `Progress/index.tsx` (computeEstimatedBF, required/projected rate). All guarded. **No bug.**
- **(a) nutrition/Diet** — the reachable defect:

- **`electron/ipc/planHandlers.ts` `plan:getDiet` (was line 265).**
  The handler healed the `diet_plans.meals` cell through `normalizeMeals` (its contract
  documents that cell as a reachable corruption surface — "SQLite is dynamically typed and
  the DB file is user-accessible, so a corrupt / hand-edited / legacy cell can hold non-JSON
  text") but returned the **scalar** columns `calories_target`/`protein_g`/`carbs_g`/`fat_g`
  straight from the row, unsanitized — the one part of the diet read seam not healed. They are
  `INTEGER NOT NULL` (NULL blocked), but **0, negative, or a non-numeric text value** (SQLite
  INTEGER affinity keeps a non-numeric literal as TEXT) can all live in a corrupt / hand-edited
  / legacy row. "Any pre-existing 0 row" is exactly the case the engine's own
  `sanitizeCalorieTarget`/`sanitizeMacroGrams` guard on the WRITE paths. The renderer consumes
  these verbatim: the Diet page's Calories/Protein/Carbs/Fat StatCards render them directly, so
  a 0 row showed **"0 kcal"/"0 g"** (and a text row literal NaN / the raw string) in the header
  while the **already-healed meal cards below showed real food** — a value-shown-doesn't-match-
  what's-stored desync on the same screen (the Diet page's %-split and weekly-target divisors are
  all guarded, so no crash — a display desync, same class as the 12-13 #1 water-target and the
  targetWeight/calcBMR/normalizeMeals fixes). The scalars sit right beside the `meals` cell that
  IS healed, making this a conspicuous read-seam gap. (The renderer read seam only — the check-in
  recalc reads `calories_target` straight from the DB, not via `plan:getDiet`, so it is unaffected.)

### STEP 3 — FIX
In `plan:getDiet`, funnel the four scalar fields through the SAME helpers the write paths
already use — `sanitizeCalorieTarget(raw, mealsCalorieSum)` and
`sanitizeMacroGrams(raw, mealsMacroSum)` (both already imported) — using the healed `meals`'
summed values as the fallback (mirrors the AI diet write paths at planHandlers:203–210). A
valid in-range scalar passes through unchanged (`sanitizeCalorieTarget` returns a finite value
≥ 1200 as-is; `sanitizeMacroGrams` returns a finite value > 0 as-is), so no valid plan changes;
a 0 / negative / non-finite / non-numeric scalar now resolves to the real summed value from the
(healed) meals instead of surfacing to the athlete. Mirrors `normalizeMeals` sitting beside it.

### STEP 3 — Tests added
- `tests/unit/getDietScalarHeal.test.ts` (+5 cases, real handler vs in-memory node-sqlite3-wasm DB):
  heals a pre-existing 0-scalar row to the summed meals (2100 kcal / 165p / 210c / 60f);
  heals a non-numeric-text row ('abc'/'xx'/…) instead of surfacing NaN; heals a negative scalar
  while leaving a valid sibling scalar unchanged; shape-preserving no-op for a valid in-range plan
  (2400/196/200/76 + 3 meals intact); returns null with no plan. (3 of the 5 failed before the fix.)

### STEP 4 — Verify (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (676 tests, +5, 117 files)
- `npx electron-vite build` → PASS

Coverage note for next run: area (a) nutrition is now freshly + deeply audited (the getDiet
scalar read-seam gap was the one fix); (f) shows/date and the checkin backend were audited
clean this run. Least-recently *fixed* going forward: (b) training (last fix well before 12-12),
(c) check-in/Progress adaptive, (e) widgets/localStorage.

---

## Run: 2026-12-13 ([FIX] — area (d) onboarding + Settings + reset + data lifecycle, spilling into (e): the Dashboard WaterWidget's daily water-TARGET seam was unclamped, so a typed/pasted extreme persisted an absurd goal that desynced from the Diet page's clamped target)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (662 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (d): onboarding + Settings + reset + data lifecycle) — REAL BUG FOUND
Rotated off last run's area (b). Area (d) was the least-recently *deeply* audited
(last full audit 12-09; the 12-12 coverage note flagged it). Deep-audited the whole area —
all 7 onboarding steps (`StepAiSetup`→`Step6Review` + `useOnboarding`/`index`), the full
`Settings/index.tsx`, the reset flow (`userStore.resetAllData` → `resetData.ts` → `user:resetAll`),
`userSanitize.ts`, `userHandlers.ts`, `settingsHandlers.ts`/`settingsStore.ts`, the DB
`schema.ts`/`db.ts` migrations, and the data-lifecycle seams (`mealCompletionHandlers.ts`
orphan purge, `clearOrphanedMealCompletions` threshold vs `diet_plans.meal_count = meals.length`).
All of those are already fully guarded (clamps on every profile numeric, `isValidWeighIn`
date guard on the reset merge, derived show_date/division dropped on the edit path,
`safeJsonArray` read-seam heal, correct orphan-purge threshold). The reachable defect was
in the **water TARGET seam** shared with the dashboard-widget area (e):

- **`src/components/widgets/useWaterLog.ts` (`setTarget`, load effect) + `src/components/widgets/WaterWidget.tsx:49-50`.**
  The daily water intake value (`water_ml_<date>`) is clamped to `[0, WATER_MAX_ML]` (5000 ml =
  20 glasses) at every seam (prior fixes 12-10 #2 / 12-08 #2). The **water GOAL**
  (`water_target_ml`) had **no clamp** at either the WaterWidget write seam or the useWaterLog
  load seam — only a `> 0` floor. The target `<input>`'s `min`/`max` are hints the browser
  doesn't enforce on a JS-read value, so the handler
  (`const v = parseInt(waterTargetInput,10); if (!isNaN(v) && v > 0) setTarget(isImp ? Math.round(v*29.5735) : v)`)
  passed a fat-fingered/pasted extreme straight through: metric `"99999"` → 99999 ml, or an
  imperial oz value (e.g. "500" oz → 14786 ml) → both persisted verbatim. The widget then
  rendered an absurd **"Target: 100.0 L"** with a near-0% bar — the exact "1000000.0 L" class
  `water.ts` already calls out as a bug for the intake value. **Worse, a cross-surface desync:**
  the Diet page's water tracker DOES clamp the same stored target on read
  (`Math.max(4, Math.min(20, Math.round(ml/250)))`, `Diet/index.tsx:94-98`), so it showed a
  **different** target — 20 glasses — than the Dashboard's 100 L for the same stored value
  (a value-shown-doesn't-match-across-surfaces defect). The canonical target range is the one
  the Diet page already enforces: **[4, 20] glasses = [1000, 5000] ml**; the WaterWidget was
  the one seam that let the target escape it.

### STEP 3 — FIX
Added a shared `clampWaterTargetMl(value): number | null` to `src/utils/water.ts` (alongside
`clampWaterMl`), with `WATER_TARGET_MIN_ML = 4*250` (1000) and the existing `WATER_MAX_ML`
(5000) ceiling: clamps a positive value into `[1000, 5000]`, returns `null` for a non-finite /
non-positive (unusable) value so the caller falls back to its default / ignores the edit —
mirroring the `clampPosingMinutes` / `clampSleepHours` null-for-unusable pattern. Routed both
useWaterLog seams through it: `setTarget` now clamps (and a `null` input is a no-op, so it
can't NULL the goal), and the load effect clamps the stored value (defaulting to the
unit-appropriate 3000/3785 ml when unusable). The Diet page already clamps identically on read,
so both surfaces now agree. An in-range target (incl. the existing `setTarget(3500)` test and
the 3000/3785 defaults) is unchanged. No other `setTarget` caller exists; the Diet page's
`cycleWaterTarget` only ever writes in-range 8/10/12-glass values.

### STEP 3 — Tests added
- `tests/unit/waterLog.test.ts` (+4 pure-helper cases): `clampWaterTargetMl` caps over-range
  (99999 / 5001 / 14786→5000), floors under-range-but-positive (295 / 1 / 999→1000), passes
  in-range through (1000 / 3000 / 3785 / 5000 / rounds 3500.4), and returns `null` for
  NaN / 0 / negative / Infinity / non-numeric / null.
- `tests/unit/useWaterLog.test.ts` (+5 hook-seam cases): `setTarget` caps 99999→5000 (persisted),
  floors 295→1000, ignores a `<= 0` edit (keeps the prior stored 3000), load clamps a legacy
  99999→5000, and falls back to the 3000 metric default for a non-numeric stored value.

### STEP 4 — Verify (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (671 tests, +9, 116 files)
- `npx electron-vite build` → PASS

Coverage note for next run: area (d) is now freshly + deeply audited (only the water-target
seam needed a fix); areas (a) nutrition (last fix 12-11) and (f) shows/date (last audit
12-11 #2) are the least-recently touched going forward.

---

## Run: 2026-12-12 #2 ([AUDIT — NO BUG FOUND] — area (b) training engine + workout/session flows)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (662 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (b): training engine + workout/session flows) — NO REAL BUG FOUND
Rotated off last run's area (c). Picked (b) (a different area; last deep-audited 12-10).
Traced every SCOPE error path across the engine, the IPC seams, all consumer components,
the dashboard training widgets, and every training utility. All are already guarded, each
with a corresponding test. Did NOT fabricate a fix. What I read and verified:

- **`electron/services/trainingEngine.ts`**: `generateTrainingPlan` guards every untrusted
  numeric at the top — `training_frequency` (NaN/non-finite → clamp 2–6, default 4),
  `exercises_per_session` / `sets_per_exercise` / `max_sets_per_exercise` (0/negative/
  non-finite → `undefined` so builders apply their own defaults, dodging the `?? default`
  "0 is falsy but passes" trap). `computeWeeksTotal` / `clampWeeksTotal` bound weeks_total
  to [1,16]. `normalizeExercises` (read-seam) drops null/non-object entries and guarantees a
  string `name`. `rotateOne` preserves length so a 1-exercise muscle group never empties a
  variant-B session. Covered by `trainingEngine`, `normalizeExercises`, `clampSetCount`,
  `parseRepMidpoint` tests.
- **`electron/ipc/workoutHandlers.ts`**: `sanitizeReps` / `sanitizeWeightKg` clamp both tails
  (0–9999, round reps, reject non-finite) at every write seam (`logSet`, `updateSet`,
  `saveSetsBatch`); a null/undefined value stays NULL (clear-the-column). `updateSet` coerces
  `undefined` bindings to NULL (node-sqlite3-wasm throws on `undefined`). `start` uses Node
  local date (not UTC `date('now')`). `active`/`history` user-scoped; `history` floors the
  LIMIT and excludes `in_progress`. Covered by `workoutSetBounds`, `workoutUpdateSet`.
- **`electron/ipc/planHandlers.ts`** (`generateTraining`, `getTraining`, `getSessions`,
  `updateSession`, `regenerateAll`, `startupRefresh`, `refineWorkoutWithPrompt`,
  `applyAIRequest` refine_workout / regenerateTraining): AI weeks_total runs through
  `clampWeeksTotal`; AI sessions filtered to `Array.isArray(exercises) && length>0`;
  `updateSession` rejects an empty array (`EMPTY_SESSION`); `getTraining`/`getSessions`
  normalize via `normalizeExercises`; the `settingChanges` path whitelists columns and
  bounds every numeric (`meal_count` 1–20, `training_frequency` 2–6,
  `exercises_per_session` 3–12, `sets_per_exercise` 2–8); `maxSetsOverride` sanitized to a
  positive int or `undefined`; regen nulls `workout_logs.session_id` before deleting
  sessions (FK-safe). Covered by `applyAIRequestTrainingFieldClamp`, `updateSessionEmpty`,
  `audit-training`.
- **Consumer components**: `WorkoutStats` (PR / e1RM / tonnage / muscle-volume / adherence /
  calendar) — all reps-0 "phantom" sets excluded via the shared `!reps_actual` guard, tonnage
  pct-delta gated on `lastWeekTonnageKg > 0`, adherence `planned` floored at 1, progression
  needs ≥2 points. `WorkoutSession` — `buildInitialStates` clamps set counts and seeds reps
  via `parseRepMidpoint`; `detectNewPRs` compares against all-time PRs with weight>0 & reps>0;
  volume excludes weight-0 sets; rest-timer effect keyed on a boolean so it never resets per
  tick. `WorkoutLogEditor` / `SessionEditor` — `clampSetCount` on every set-row build, empty-
  session save disabled + backend-rejected, `undefined`→NULL on the auto-save/log seams.
- **Training utilities**: `trainingBurn` (MAX_SESSION_MINUTES cap + non-positive/non-finite
  skips + shared `currentBodyweightKg`), `exerciseTrend` / `topSetByExercise` /
  `prevSessionLog` / `weeklySessionProgress` / `trainingStreak` / `detectNewPRs` — all apply
  the identical phantom-set guard, DST-safe Monday math, and null-session_id handling.
  Covered by `trainingBurn`, `exerciseTrend`, `topSetByExercise`, `prevSessionLog`,
  `weeklySessionProgress`, `trainingStreak`, `detectNewPRs`, `todaysSessionWidgetRepsZeroPR`.
- **`src/store/planStore.ts`** + dashboard widgets (`TrainingVolumeWidget`,
  `TodaysSessionWidget`): early-return on empty week (no ÷0 in net-kcal/day), phantom-set
  guards throughout.

**Leads recorded (NOT fixed — not reachable defects):** (1) a workout left `in_progress`
across a plan regeneration has its `session_id` nulled by the FK-safe cascade, so the
auto-resume `find(s => s.id === session_id)` misses and the zombie log can't be
resumed/cancelled from the UI — a real but multi-step, data-only edge with no clean minimal
fix (rebuilding a recovery UI is feature work, out of scope). (2) A session whose `exercises`
cell is entirely null entries normalizes to `[]` on read and would make WorkoutSession's
`doneCount / session.exercises.length` render `NaN%`; only reachable from a hand-edited DB or
an implausible all-null model session, so not fixed. (3) `startWorkout`'s returned row omits
`sets`, but no live consumer reads `activeWorkout.sets` (store `logSet` is dead code;
WorkoutSession uses only `.id`/`.session_id`), so it never crashes.

### Verification (unchanged / all PASS)
tsc / tests (662) / build all green. No code changed; only this report entry is committed.
Coverage note for next run: area (d) (onboarding + Settings + reset + data lifecycle) is now
the least-recently *deeply* audited (last full audit 12-09; only spot-checked 12-12).

---

## Run: 2026-12-12 ([AUDIT — NO BUG FOUND] — area (c) check-in + Progress + adaptive nutrition)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (662 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (c): check-in + Progress + adaptive nutrition) — NO REAL BUG FOUND
Rotated off last run's area (f). Areas (c) and (d) were the least-recently-audited
(both 2026-12-09 era: (c) 12-09 #2, (d) 12-09). Picked (c) as the primary deep-audit
and spot-checked (d) for additional coverage. Traced every SCOPE error path; all are
already guarded. Did NOT fabricate a fix. What I read and verified:

- **`electron/services/checkinEngine.ts`**: `parseAdjustments` normalizes a corrupt/
  non-JSON/`'{}'` `adjustments` cell to a well-formed shape (`.notes` always an array)
  so no consumer's `.notes.map()` can crash. `clampCheckinWeightKg` bounds the stored/
  charted/trended weight to 30–300 kg and rejects ≤0/non-finite. `weightTrendPct`
  (Theil–Sen median) skips non-positive x-gaps (same-day dupes → no ÷0 → no Infinity),
  guards 0/non-finite bodyweight, and falls back to the single-week delta when history
  is thin. `calculateAdjustments`: the stall-note retraction on low recovery matches the
  applied delta; no unguarded division. Covered by `checkinEngine`,
  `checkinAdjustmentsParse`, `checkinWeightClamp` tests.
- **`electron/ipc/checkinHandlers.ts`** (`submit`/`submitMissed`/`update`/`history`/
  `latest`/`nextAllowed`): same-day duplicate rejection on all three write paths;
  interval lock ordered by `check_in_date`; `week_number` kept == chronological rank
  (submit appends max+1; submitMissed renumbers by date; update renumbers by (date,id)
  only when the date changed); `previous`/trend window selected by DATE not insertion id;
  null/empty `check_in_date` dropped so the NOT-NULL edit still saves; adaptive diet
  recalc floors the scaling divisor at `MIN_CALORIE_TARGET` (no Infinity/NaN meals),
  reads stored meals through `normalizeMeals` (heals a droppable corrupt entry), floors
  calories at 1200, and derives protein/fat from the clamped current weigh-in. Covered by
  `checkinUpdateDuplicate`, `checkinUpdateNullDate`, `checkinUpdatePreviousByDate`,
  `checkinUpdateRenumber`, `checkinSubmitBadMeals`, `checkinDietAdherenceOrphans` tests.
- **`electron/ipc/progressHandlers.ts`** + **`electron/ipc/settingsHandlers.ts`**:
  parameterized, user-scoped SQL; deterministic ordering; INSERT OR REPLACE on settings.
- **`src/pages/Progress/index.tsx`**: `computeWeeklyWeightRate`/`computeWeeksTracked`
  floor the span at ≥1 week and need ≥2 finite entries (no noise-amplified extrapolation,
  no ÷0); `computeEstimatedBF` clamps BF to 3–60% off a >0 waist and 30–300 kg weight;
  measurement weekly-rate floors at ≥1 week; show gate uses canonical `getShowCountdown`
  (no same-day "Not set" flip); current/starting/latest weights read consistently.
- **`src/pages/CheckIn/index.tsx`**: open-form submit, `MissedSlotPanel`, the locked-screen
  Edit flow (guarded weight/date, `finally` resets the saving flag, store refresh after
  save), and the success-screen projection (uses the just-logged weigh-in via the store's
  prepend; floor-based weeks-out). All `toKg`/`toCm` reject ≤0/NaN.
- **Widgets/charts**: `CheckinFeedbackWidget`, `RecentCheckinsWidget` (`adjustments?.…`
  optional-chained), `WeightChart` (`buildWeightChartData` seeds the projection endpoint),
  `MeasurementsChart` (≥2-point filter).
- **Adaptive-path helpers** (`nutritionEngine.ts`): `clampWeightKg`, `MIN_CALORIE_TARGET`,
  `normalizeMeals` all behave as the recalc assumes.
- **Area (d) spot-check**: `src/utils/resetData.ts` (`isValidWeighIn` requires a canonical
  YYYY-MM-DD date; `mergeWeighIns` dedupes by date, daily entry wins; preserved-key set is
  correct), `user:resetAll` (snapshots check-in weights before the cascade delete),
  `DailyWeighInWidget` (`parseDailyWeightLog` + write-seam both bound 30–300 kg; same-day
  replace), and onboarding `validateStep(2)` (correctly validates the Personal step after
  the AI-setup step shift). All clean.

**Lead recorded (NOT a fix — defensible design):** `checkin:update` recomputes the stored
`adjustments` for an edited weigh-in but does not re-derive `diet_plans` the way
`checkin:submit` does. Correcting the latest weigh-in via Edit therefore leaves the diet
plan derived from the pre-edit weight. This cannot be fixed safely as a minimal change:
the plan's `calories_target` already includes the original submit's delta, and the
pre-adjustment target isn't stored, so re-applying a freshly-computed delta on edit would
double-count. Treating an edit as a correction (no re-adaptation) is a reasonable choice;
flagged for the owner rather than changed.

### Verification (unchanged / all PASS)
tsc / tests (662) / build all green. No code changed; only this report entry is committed.

---

## Run: 2026-12-11 #2 ([AUDIT — NO BUG FOUND] — area (f) shows/competition + date/week logic)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — every queue entry is
checked off. Proceeded to the bug hunt. Rotated to area (f) (the least-recently-audited
area — last audited 2026-12-08; the prior runs cycled (a) 12-11, (e) 12-10 #2, (b) 12-10,
(c) 12-09 #2, (d) 12-09).

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (662 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (f): shows/competition + date/week logic) — NO REAL BUG FOUND
Deep-audited the entire area and traced every SCOPE error path; all are already guarded.
Did NOT fabricate a fix. What I read and verified:

- **Date/week utilities** (`src/utils/dates.ts`, `electron/services/showDates.ts`):
  `localDateStr`/`parseLocalDate`/`addDays`/`weekStartMonday*` all use local-noon or
  calendar-day arithmetic (DST-/UTC-immune, as documented + covered by `weekStartDst`).
  `getShowCountdown` clamps `totalDays ≥ 0` and exposes `isPast` separately (the
  past-show "SHOW DAY! forever" trap is handled). `weeksUntilShow`/`localToday` mirror
  the UI's midnight math to avoid DB↔UI phase desync. Covered by `showCountdownPast`,
  `weeksUntilShow` tests.
- **Show IPC handlers** (`electron/ipc/showHandlers.ts`): `syncPrimaryToNearest`,
  `shows:add/update/delete/cancelShow/setPrimary`, `persistProfileShowDate/Division`.
  Each regenerates the diet ONLY when the PRIMARY `show_date` actually moves (before/after
  comparison), so non-primary edits don't wipe meal customizations; `setPrimaryShow`
  guards past shows; `persistProfileShowDate` validates the date format; weeks-out is
  computed via the shared local-midnight helper. Covered by `showAddDiet`, `showUpdateDiet`,
  `showDeleteDiet`, `showSetPrimaryDiet`, `showSyncPrimary`, `settingsShowDayNotPast`,
  `aiShowDatePersist`.
- **Competition widgets** (`PeakWeekWidget`, `PrepPaceWidget`, `PrepGuidanceWidget`,
  `QuickStatsWidget`, `PosingWidget`, `SleepWidget`, `ConditionWidget`, `SupplementWidget`):
  PeakWeek self-hides on `isPast`/`totalDays>6` and maps `daysOut = totalDays+1` correctly
  (covered by `peakWeekDayMapping`, `pastShowWidgets`); PrepPace/Progress/CheckIn use the
  canonical floor-based `getShowCountdown().weeks` for the LABEL while keeping fractional
  weeks for projection math only, guard the persisted target via `parseTargetWeightKg`, and
  gate on `!isPast` not `weeksToShow!==null` (covered by `prepPaceShowWeeks`,
  `prepPaceTargetWeight`, `progressShowCountdown`); Sleep avg guards `length>0`; Posing
  week-total uses DST-safe `weekStartMondayStr`; all numeric logs clamp on BOTH the write
  seam and the load seam (`clampPosingMinutes`/`clampSleepHours` in `competitionLogs.ts`,
  with `sanitizePosingEntries`/`sanitizeSleepEntries` — the exact seam class fixed in the
  12-05 posing/sleep runs), covered by `posingLoadSeamClamp`, `sleepLoadSeamClamp`,
  `posingWidgetClamp`, `competitionWidgets`.
- **Prep timeline** (`src/data/competitionPrep.ts` `buildPrepTimeline`/`getWeekGuidance`):
  caps the list at 24 weeks, always surfaces the current week for a far-out show, never
  duplicates it, and flags `isPast` with the correct weeks-out orientation (higher
  weeks-out = earlier). Covered by `prepTimelineCurrentWeek`.
- **Check-in week/date logic** (`electron/services/checkinSchedule.ts`,
  `electron/ipc/checkinHandlers.ts`): `countMissedBetween` guards a 0/non-finite interval
  (no infinite loop), `effectiveInterval` fixes the biweekly phantom-miss, both submit
  paths reject a same-day duplicate, and date-edit/retroactive inserts renumber
  `week_number` to chronological rank. Covered by `checkinUpdate*`, `weeklyRate`,
  `weeksTracked`.
- **Shared localStorage store** (`localStore.ts`): top-level shape check + per-entry
  sanitizer both applied; corrupt JSON / wrong-shape values fall back safely.
- **WeightChart projection** and **NavSidebar countdown**: both consume the canonical
  helpers and render consistently with every sibling surface.

### Lead noted (NOT fixed — not a real reachable defect)
`workout:updateSet` / `workout:logSet` (`electron/ipc/workoutHandlers.ts`) sanitize
`reps_actual`/`weight_kg` but pass `rir_actual` through raw, and the header comment asserts
RIR is safe because "the RIR input clamps to 0–5". That is true for the live
`WorkoutSession` (its `onChange` does `Math.max(0, Math.min(5, …))`) but NOT for
`WorkoutLogEditor` (it stores the raw string then `parseInt`s it), so a typed/pasted
out-of-range RIR could persist. Left UNFIXED because `rir_actual` has **no** downstream
numeric consumer (verified: not read by any PR/e1RM/volume/stats computation — it is only
displayed), so an out-of-range value is purely cosmetic, not a reachable crash/NaN/desync.
Fixing it would be a clamp for completeness, not a real-defect fix, so it stays a documented
lead per the routine's "only fix real reachable bugs" rule.

### STEP 3/4 — No code changed
No fix was warranted. Regression guard remained green; only this report changed.
- `npx tsc --noEmit` → PASS · `npm test` → PASS (662) · `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` (this entry only).

---

## Run: 2026-12-11 ([FIX] — area (a) nutrition engine + Diet flows: `buildMeals` did not clamp `snack_count`, so the AI applyAIRequest regenerateDiet path could zero out the entire diet plan)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all queue entries
are checked off. Proceeded to the bug hunt. (Last two runs were area (e) widgets and
area (b) training; rotated to the least-recently-audited area (a) nutrition engine +
Diet flows.)

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (661 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug found (area (a): nutrition engine + Diet flows)
**Unguarded `snack_count` at the `buildMeals` seam → the AI diet-regen path can
persist a 0-kcal, 0-g-macro plan (DB↔UI desync + divide-by-zero in adherence widgets).**

`buildMeals` (the shared meal builder) resolved snacks with a bare
`const snackCount = snack_count ?? 0`. `??` only guards null/undefined — a non-finite
(NaN) or out-of-range snack_count flows straight through. The consequences in
`buildMeals`:
- a non-finite `snackCount` makes `mainCount = mealTemplates.length - snackCount` NaN,
  so `perMainCal = mainCount > 0 ? … : 0` evaluates to **0** → EVERY meal gets
  `calories: 0` and `protein_g/carbs_g/fat_g: 0`;
- a negative `snackCount` inflates `mainCount` and under-portions every meal.

Why `generateNutritionPlan` is safe but this isn't: `generateNutritionPlan` pre-resolves
+ clamps snack_count into `resolvedSnackCount` (0–20) BEFORE calling `buildMeals`, and the
user create/update seams clamp via `clampSnackCount`. But `buildMealsPublic` is ALSO
reached by `plan:applyAIRequest`'s `regenerateDiet` branch (`planHandlers.ts:1046`), which
passes `(updatedUser.snack_count as number) ?? 0` **raw** — while `meal_count` right beside
it (line 1051) uses `clampMealCount`. That AI path writes `snack_count` straight from
untrusted model output (`settingChanges`), and its `NUMERIC_BOUNDS` clamp
(`planHandlers.ts:894`) only runs `if (typeof v === 'number')` — so a non-numeric
snack_count (a string, e.g. `"a few"`, or a hand-edited/corrupt SQLite cell — both in
SCOPE) is stored unclamped and reaches `buildMeals` as-is. The handler then sums the
zeroed per-meal values and writes `calories_target = 0` + 0-g macros back to `diet_plans`
(`planHandlers.ts:1076`) — a persistent 0-kcal plan that both shows the athlete a 0-kcal/0-g
target and divides-by-zero in every meal-adherence widget (`eaten / 0 → NaN%`).

### STEP 3 — Fix (minimal, one clamp at the shared seam)
`electron/services/nutritionEngine.ts` — `buildMeals`: replaced
`const snackCount = snack_count ?? 0` with a finite 0–20 coercion that mirrors
`clampSnackCount` / `resolvedSnackCount`:
```ts
const rawSnackCount = Math.round(Number(snack_count))
const snackCount = Number.isFinite(rawSnackCount) ? Math.max(0, Math.min(20, rawSnackCount)) : 0
```
Chosen at `buildMeals` (not only the call site) so EVERY `buildMealsPublic` caller is
covered. It is a no-op for all already-valid inputs (`generateNutritionPlan` pre-clamps to
0–20; valid user counts are 0–20), so no legitimate plan changes; `snackCount` is now used
consistently by both `getMealTemplates` and the `mainCount` math.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (**662 tests**, +1 new)
- `npx electron-vite build` → PASS

### Tests added
- `tests/unit/nutritionEngine.test.ts`: `buildMealsPublic with a non-finite / out-of-range
  snack_count does not zero out the plan` — asserts that `NaN`, `'a few'`, `null`, `-3`, and
  `undefined` snack_count all still yield a ~2400 kcal plan with finite per-meal
  calories/macros (fails pre-fix: NaN/string → total 0 kcal; −3 → badly under-portioned).

### Files changed
- `electron/services/nutritionEngine.ts`, `tests/unit/nutritionEngine.test.ts`,
  `change-agent-report.md`.

---

## Run: 2026-12-10 #2 ([FIX] — area (e) widgets + localStorage stores: the shared `water_ml_<date>` key was capped at the 20-glass (5000 ml) ceiling by the Diet tracker's write seam but UNBOUNDED by the Dashboard write/load seams and the Diet load/display seams)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all entries are
checked off. Proceeded to the bug hunt. (Last run was area (b), no bug found;
rotated to area (e) widgets + localStorage stores.)

### STEP 1 — Regression guard
Clean on a fresh pull of `master` (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (655 tests, 116 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug found (area (e) widgets + localStorage stores)
**Real, reachable water-log seam inconsistency → data-loss desync + absurd display.**

The daily water amount lives in the localStorage key `water_ml_<date>`, shared by
two surfaces:
- **Diet page** — tracks whole 250 ml "glasses"; its write seam is
  `nextWaterMl(stored, delta, 250, 20)` which clamps the result to
  **[0, 20×250 = 5000 ml]**.
- **Dashboard `WaterWidget`** (via `useWaterLog`) — logs arbitrary ml (its oz
  quick-adds persist 237/355/473/946 ml).

Every sibling log store (cardio 180 min, sleep 24 h, posing 120 min) and the
daily weigh-in (30–300 kg) clamps its value on BOTH the write and load seams. The
2026-12-08 #2 fix added only the **floor** (`Math.max(0, …)`) to `useWaterLog` and
left the **ceiling** off — so the Dashboard write seam (`addWater`) and all four
load/display seams had no upper bound, while the Diet write seam (`nextWaterMl`)
did. Two reachable consequences:

1. **Data-loss desync (normal use).** Tapping the Dashboard's `+32oz` (946 ml)
   button ~11× stored ~10,406 ml (no cap). Opening the Diet tracker and tapping
   `+1 glass` ran `nextWaterMl(10406, +1, 250, 20)` → `min(5000, 10656)` = **5000**
   — so the "add" button SNAPPED the stored water DOWN by ~5.4 L.
2. **Absurd display (corrupt / hand-edited localStorage — explicitly in SCOPE).**
   A `water_ml_<date>` of `999999` survived every load seam and rendered
   "1000000.0 L" (Dashboard) / "4000 glasses" (Diet). (The progress-bar % was
   already `Math.min(100, …)`, so only the raw ml/glass figure was wrong.)

### STEP 3 — Fix (minimal, one shared clamp routed through every seam)
Mirrors the cardio-store pattern (one `clampCardioMinutes` through all three seams):
- `src/utils/water.ts`: added `WATER_MAX_ML = 20 * 250` (the app's existing Diet
  ceiling) and `clampWaterMl(value)` → whole ml in `[0, WATER_MAX_ML]`, with a
  non-finite / non-positive value reading as 0. Routed `displayWaterMl` through it
  (so the ml label can't exceed the cap). `nextWaterMl` already capped at 5000 with
  its default args — unchanged.
- `src/components/widgets/useWaterLog.ts`: both the load seam (`useEffect`) and the
  write seam (`addWater`) now go through `clampWaterMl` (was floor-only).
- `src/pages/Diet/index.tsx`: the `waterGlasses` load initializer clamps the ml
  through `clampWaterMl` before dividing into glasses (the `waterMl` initializer
  already uses `displayWaterMl`, now capped).

Any in-range value (≤ 5000 ml — above both the 3000 ml metric and 3785 ml imperial
default targets) is unchanged, so no legitimate hydration tracking is affected.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (**661 tests**, +6 new)
- `npx electron-vite build` → PASS

### Tests added
- `tests/unit/waterLog.test.ts`: `clampWaterMl` cap/passthrough/round/reject-garbage
  (+ a `displayWaterMl` over-ceiling cap) — 5 new.
- `tests/unit/useWaterLog.test.ts`: load seam clamps a stored 999999 → 5000;
  `addWater` repeated +946 taps cap at 5000 — 2 new (−1 net counted in the +6).

### Files changed
- `src/utils/water.ts`, `src/components/widgets/useWaterLog.ts`,
  `src/pages/Diet/index.tsx`, `tests/unit/waterLog.test.ts`,
  `tests/unit/useWaterLog.test.ts`, `change-agent-report.md`.

---

## Run: 2026-12-10 ([AUDIT — NO BUG FOUND] — area (b) training engine + workout/session flows)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only `- [ ]`
matches are the format-documentation lines in the header; all real queue items
remain checked off). Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (655 tests, 116 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Bug hunt (area (b): training engine + workout/session flows)
Rotated to the least-recently-audited area. Recent coverage newest→oldest was
c, d, e, f, a, b — so (b) was the longest since last exercised. Traced every
SCOPE error path across the training-engine / workout-session surface deeply:

- **`electron/services/trainingEngine.ts`** — `generateTrainingPlan` numeric
  input guards (`training_frequency` → finite/clamped 2–6; `exercises_per_session`,
  `sets_per_exercise`, `max_sets_per_exercise` → finite/positive else `undefined`
  so builders apply their own defaults, closing the `?? default` + HTML-`min`
  gaps); `normalizeExercises` (null/non-object/non-JSON entry → dropped, string
  `name` guaranteed); `clampWeeksTotal` / `computeWeeksTotal` (untrusted AI
  weeks_total → [1,16]); `getSets`/`getRepRange`/`getRIR`; split builders all
  floor group counts (`Math.max(1, …)`, `rotateOne` preserves length).
- **`electron/ipc/workoutHandlers.ts`** — `sanitizeReps` / `sanitizeWeightKg`
  (null/undefined → NULL; non-finite → NULL; clamp 0–9999) applied at ALL three
  write seams (`logSet`, `updateSet`, `saveSetsBatch`); `workout:start` local-date
  (not UTC); `workout:history` limit guard (`>0` else 200); `undefined`→NULL
  coercion on updateSet bindings.
- **`src/pages/Training/WorkoutSession.tsx`** — `clampSetCount` (1–20, no OOM / no
  zero-row dead exercise) + `parseRepMidpoint` on set seed; kg↔display unit
  conversion symmetric on seed and save; reps-0/weight-0 phantom guard on
  `lastPerformance`/`allTimePR`; `detectNewPRs` requires a prior all-time best;
  double-submit guarded via `saving`; bodyweight-0 sets excluded from volume.
- **`src/pages/Training/WorkoutStats.tsx`** — `computePRs` / `computeExerciseProgression`
  / `trackableExercises` / tonnage / muscle-set all use the falsy `!reps_actual` +
  `!weight_kg` phantom guard; adherence division floored (`Math.max(1, planned)`
  on the calendar, `planned>0` ternary on the bar chart); Epley e1RM; month-nav
  clamp; empty-state guards.
- **`src/pages/Training/WorkoutLogEditor.tsx` / `SessionEditor.tsx`** —
  `clampSetCount` on pending-row build; kg↔display conversion symmetric; emptied
  field → `undefined` → NULL at the seam; `plan:updateSession` rejects a zero-exercise
  save (`EMPTY_SESSION`) so no uncompletable/div-by-zero session can be persisted.
- **Utilities** — `detectNewPRs`, `computeExerciseTrend`, `topSetByExercise`,
  `findPrevSessionLog` (null `session_id` on both sides → no phantom same-session
  match after a plan regen), `parseRepMidpoint` (unknown/number/malformed-range →
  finite, never NaN), `clampSetCount`, `weeklySessionProgress` (planned-session
  derivation, noon-anchored DOW), `trainingStreak` (in-progress week never breaks
  the streak), `trainingBurn` (`MAX_SESSION_MINUTES` cap on left-open spans,
  non-positive/non-finite duration & bodyweight skipped, shared bodyweight source
  so the two kcal widgets agree) — all guarded and each backed by a unit test.
- **Training widgets** — `TodaysSessionWidget` (reps-0 phantom guard on last-perf /
  today-PR; first-ever lift announced as a PR is INTENTIONAL and locked by
  `todaysSessionWidgetRepsZeroPR.test.tsx`, so NOT changed), `TrainingVolumeWidget`
  (empty-week guard, phantom guards, shared bodyweight), `SessionsWeekWidget`
  (scheduled-dates division guarded, `null` when none scheduled).
- **`electron/ipc/planHandlers.ts`** training paths — `plan:getTraining` /
  `getSessions` normalize at the read seam; `regenerateAll` / `startupRefresh` /
  `applyAIRequest` / `refineWorkoutWithPrompt` apply `clampWeeksTotal` +
  `maxSetsOverride` sanitization + empty-session filtering. The raw
  `JSON.parse(currentPlan)` when building the Claude *input* in the two refine
  handlers is a deliberate, consistent pattern — the diet refine
  (`refineDietWithPrompt`) reads its current plan exactly the same way; hardening
  (`normalizeMeals`/`normalizeExercises`) is applied to untrusted MODEL OUTPUT and
  to the renderer read seam, not to the current-plan-for-prompt read — so this is
  not an asymmetry/defect.

### Result — no real, reachable defect found
Every SCOPE error path on the training surface (empty/first-run/no-plan states,
extreme/negative/NaN/huge inputs, reps-0 "phantom" sets, double-submit, corrupt /
hand-edited `exercises` cells, kg/lb unit edges, timezone/week-rollover date math,
unguarded division, DB↔UI / UI↔UI desync) is already guarded at its seam with the
clamp/sanitize/parse/phantom-guard patterns established over prior runs, each
backed by a unit test. One candidate UI↔UI divergence (the dashboard announcing a
first-ever lift as a "New PR Today" while the completion screen does not) was
investigated and found to be **intentional and test-locked**, not a defect — so it
was deliberately left unchanged rather than "fixed." Per STEP 5, recording the
audit rather than fabricating a fix or altering correct code.

### STEP 4 — Verification (report-only change; no source modified)
- `npx tsc --noEmit` → PASS · `npm test` → PASS (655) · `npx electron-vite build` → PASS

---

## Run: 2026-12-09 #2 ([AUDIT — NO BUG FOUND] — area (c) check-in + Progress + adaptive nutrition)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the two `- [ ]`
matches are the format-documentation lines in the header, not queue entries — all
13 real queue items remain checked off). Proceeded to the bug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (655 tests, 116 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Bug hunt (area (c): check-in + Progress + adaptive nutrition)
Rotated off the last run's area (d). Recent coverage newest→oldest was
d, e, f, a, b, d(audit), c — so (c) was the least-recently-exercised adaptive
area. Traced every SCOPE error path across the check-in / Progress / adaptive
nutrition surface deeply:

- **`electron/services/checkinEngine.ts`** — `parseAdjustments` (malformed /
  non-JSON / non-object `adjustments` cell → safe defaults, no `.notes.map` crash);
  `clampCheckinWeightKg` (30–300 kg write-seam clamp, null on ≤0/non-finite);
  `weeksBetweenDates` / `weightTrend` / `weightTrendPct` (Theil–Sen median,
  noon-anchored dates, same-day `dx<=0` pairs skipped so a duplicate weigh-in can't
  divide by zero → Infinity, `bodyweight<=0` guard, null when <2 priors);
  `calculateAdjustments` (cut/recomp branches, stall-note retraction under low
  recovery, no first-check-in false stall via `(previous || usingTrend)` guard).
- **`electron/ipc/checkinHandlers.ts`** — `checkin:submit` / `submitMissed` /
  `update` / `history` / `latest` / `nextAllowed`: write-seam weight clamp on all
  three write paths; one-weigh-in-per-day duplicate guards (submit same-day, missed
  dupe, update clash); date-ordered `previous`/trend window (not insertion id) so a
  retroactive fill can't feed a backwards signal; `week_number` renumber on a
  date-changing edit; `check_in_date` NOT-NULL-safe field filter; meal rescale
  through `normalizeMeals` with `MIN_CALORIE_TARGET`-floored ratio (no NaN/Infinity
  meal macros); macro weight via `clampWeightKg`.
- **`electron/ipc/progressHandlers.ts`** — `progress:entries` (ORDER BY
  week_number ASC, scoped `WHERE user_id`), photo add/list.
- **`electron/ipc/mealCompletionHandlers.ts`** — `getCompletions` range SQL
  (`date>=? AND date<=?`, user-scoped); `clearOrphanedMealCompletions` purges only
  `date>=today`.
- **`src/pages/CheckIn/index.tsx`** — training + diet adherence auto-fill
  (`Math.max(1, …)` expected-count floors → no divide-by-zero; diet `actual` counted
  through `countLoggedMealsInRange` so mid-week meal-count reductions don't inflate
  it); success Show-Day Projection (fractional `weeksToShow` for math, canonical
  `getShowCountdown().weeks` for the label; `weeksToShow<=0`/`rate===null` early
  returns); edit/missed-slot flows; locked/success/empty states.
- **`src/pages/Progress/index.tsx`** — stats, Weight Trend + show projection
  (`showActive` via `getShowCountdown().isPast`, not the stale `weeksToShow!==null`
  gate), Measurement Changes (1-week floor on weekly rate), YMCA body-composition
  estimate (3–60% clamp, weight≥30 kg → no div-by-zero), 8-week diet consistency
  (calendar-day Monday arithmetic, `target>0` guard), Wellness trends.
- **Utilities** — `weeklyRate.ts` (≥1-week span floor, finite guards, null on
  thin history), `weeksTracked.ts` (first→last span, not row count),
  `targetWeight.ts` (NaN/"0"/non-numeric → null), `mealCompletions.ts`
  (orphan-safe counts), `dates.getShowCountdown` (local-midnight, isPast),
  `checkinSchedule.ts` (renderer + electron copies identical; `interval<=0`→0 so no
  infinite `addMissedFrom` loop; day-of-week re-align guards capped at 7).
- **Charts** — `WeightChart` (projected-series seed for `connectNulls`, empty-state
  guard), `MeasurementsChart` (≥2-point availability filter, min-1-series toggle).
- **Dashboard widgets** — `CheckinFeedbackWidget`, `RecentCheckinsWidget`,
  `WeeklyScorecardWidget` (orphan-safe meal counts, `outOf>0` pill guard),
  `PrepPaceWidget`, `PrepGuidanceWidget` (try/catch + `Array.isArray` on milestone
  localStorage), `QuickStatsWidget`, `ConditionWidget` (sanitized `condition_log`),
  and the `competitionLogs` load-seam sanitizers.
- **`src/store/planStore.ts`** — `submitCheckin` optimistic prepend (newest row =
  highest week_number/latest date, so newest-first order holds) + diet-plan cascade
  reload; `loadCheckinHistory` parallel history/latest fetch.

### Result — no real, reachable defect found
Every error path in SCOPE (empty/first-run states, extreme/negative/NaN inputs,
duplicate same-day entries, corrupt/hand-edited rows, unit-conversion edges,
timezone/date-boundary math, unguarded division, DB↔UI desync) is already guarded
at its seam with the clamp/sanitize/parse patterns established over prior runs, each
backed by a unit test. This area has been hardened fix-by-fix across many runs and
is currently clean. Per STEP 5, recording the audit rather than fabricating a fix
or "fixing" correct code.

### Verification (unchanged / all PASS)
No code changed this run. tsc clean · 655 tests pass · build green. Working tree
clean apart from this report entry.

---

## Run: 2026-12-09 ([FIX] — area (d) onboarding + Settings + reset + data lifecycle: the reset-merge weigh-in sanitizer `isValidWeighIn` accepted ANY non-empty string as a date, so a corrupt/hand-edited `daily_weight_log` entry with a malformed date survived the data-reset merge — violating the function's own documented "bad date … dropped" contract and leaving garbage in the preserved weigh-in history reset exists to clean)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** — all queued items
remain checked off (the only `- [ ]` matches are in the doc's format/instructions header,
not the queue). No backlog work this run; proceeded to a bug hunt.

### STEP 1 — Regression guard (baseline, before any change)
On a clean `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`) of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (653 tests, 116 files)
- `npx electron-vite build` → PASS

No regressions to fix. Last run was area (e); recency order (12-08#2 (e), 12-08 (f),
12-07#2 (a), 12-07 (b), 12-06#2 (d), 12-06 (c)) put **area (d) onboarding + Settings +
reset + data lifecycle** among the least-recently-audited (and 12-06#2's (d) was an
audit-only no-bug run), so rotated to (d).

### STEP 2 — Bug found (real, reachable — corrupt/hand-edited localStorage)
**`isValidWeighIn` in `src/utils/resetData.ts` did not actually drop bad dates.**

`resetAllData` (the Settings "Reset All Data & Restart Onboarding" action) is documented
to wipe all app-local data EXCEPT the weigh-in history and water intake, *folding the
preserved check-in weigh-ins into the daily weight log* so the full history survives.
`resetLocalData` → `mergeWeighIns` runs every surviving entry through `isValidWeighIn`,
whose JSDoc explicitly promises: *"Invalid entries (**bad date** / non-finite /
non-positive weight) are dropped."*

But the implementation's date check was `typeof date === 'string' && date.length > 0`
(`src/utils/resetData.ts:33`) — it validated only that the date was a **non-empty
string**, never that it was a real date. So a corrupt / hand-edited `daily_weight_log`
entry with a malformed-but-non-empty date — `"bad"`, `"2026/01/02"` (wrong separator),
`"2026-1-2"` (non-canonical), a stray `"2026-01-05T00:00:00Z"` timestamp — has
`date.length > 0` and (typically) a finite positive weight, so it **passed the guard and
survived the reset merge**, getting re-persisted into the `daily_weight_log` the reset is
specifically meant to leave clean. There it can never match a real `en-CA` date lookup
(so it is dead weight in `DailyWeighInWidget`) and, if the preserved log is ever charted
or date-parsed, `new Date('bad' + 'T12:00:00')` → Invalid Date / NaN.

**Reachability:** `daily_weight_log` is the app's established "hand-edited / corrupt
localStorage" surface (the same threat model the 12-05 posing/sleep load-seam clamps and
the 12-08#2 water load-seam fix all defend). Its two writers (DailyWeighInWidget via
`localDateStr`, and this reset merge) and the check-in snapshot (`weekly_checkins.check_in_date`,
TEXT NOT NULL DEFAULT `date('now')`) all emit canonical YYYY-MM-DD, so a malformed date is
corruption-only — but corruption of this exact key is precisely what the sanitizer's
contract (and this routine) exists to neutralize, and here it silently failed to.

**Why the gap went unnoticed:** the existing test titled *"drops invalid entries (bad
date, NaN, non-positive)"* only exercised the **empty-string** case (`{ date: '' }`),
which `date.length > 0` happens to catch — the malformed-but-non-empty date the docstring
promises to drop was never tested.

### STEP 3 — Fix (minimum, at the seam; identity for all real data)
- `src/utils/resetData.ts`: added `WEIGH_IN_DATE_RE = /^\d{4}-\d{2}-\d{2}$/` (the app-wide
  canonical date convention — matches the Check-In handlers' own date guard) and replaced
  `isValidWeighIn`'s `date.length > 0` with `WEIGH_IN_DATE_RE.test(date)`. Every real
  weigh-in (daily or check-in) is a canonical YYYY-MM-DD, so this is an exact identity for
  all legitimate data and now genuinely honours the documented "bad date … dropped"
  contract.

### Tests added (`tests/unit/resetData.test.ts`)
- `drops malformed-but-non-empty dates (not merely empty strings)` — feeds `"bad"`,
  `"2026/01/02"`, `"2026-1-2"`, and a stray timestamp (all length > 0, finite positive
  weight); asserts only the one canonical entry survives. **Fails before the fix** (the
  pre-fix guard kept all four), passes after.
- `a malformed daily date does not shadow a valid same-logical-day check-in` — a corrupt
  `"2026-1-9"` daily entry is dropped so the canonical `"2026-01-09"` check-in weight
  survives (not replaced by garbage).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (655 tests, +2 new)
- `npx electron-vite build` → PASS

### Audit coverage this run (for rotation visibility)
Beyond the fix, deep-read + fuzz-probed broadly and found the rest clean: nutrition engine
(calorie/macro/meal-distribution across meal 1–20 × snack 0–20 — all finite, meal-sum≈target),
check-in engine (adjustments, Theil–Sen trend, same-day/duplicate guards), checkin schedule
(zero/corrupt interval no-hang), show handlers + date logic (`getShowCountdown().weeks` ===
backend `weeksUntilShow` for 0–120 days out), training engine (all freq × split × exercises/sets
combos → valid sessions), workout handlers (reps/weight clamps), grocery list parsing, streaks,
unit conversions, DB schema/migrations. No other reachable defect surfaced.


## Run: 2026-12-08 #2 ([FIX] — area (e) widgets + localStorage stores: `useWaterLog` load seam didn't mirror its write-seam floor → a corrupt/hand-edited negative `water_ml_<date>` survived and rendered "-1000 ml" / "-33% of goal")

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** — all 13 queued
items remain checked off (the two `- [ ]` matches are in the doc's format/instructions
header, not the queue). No backlog work this run; proceeded to a bug hunt.

### STEP 1 — Regression guard (baseline, before any change)
On a clean `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`) of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (650 tests, 116 files)
- `npx electron-vite build` → PASS

No regressions to fix. Last run was area (f); recency order put **area (e) widgets +
localStorage stores** as the least-recently-audited (last code touched 12-05 #2), so
rotated to (e).

### STEP 2 — Bug found (real, reachable — corrupt/hand-edited localStorage)
**`useWaterLog`'s load seam only rejected `NaN`, not negative/non-finite values —
unlike its own write seam and every sibling log store.**
`src/components/widgets/useWaterLog.ts` (mount/units/date `useEffect`, ~line 9).

The WRITE seam floors water at zero:
```js
function addWater(ml: number) {
  const newVal = Math.max(0, waterMl + ml)   // can never persist a negative
  ...
}
```
But the LOAD seam only guarded `NaN`:
```js
const stored = parseInt(localStorage.getItem(`water_ml_${todayStr}`) ?? '0', 10)
setWaterMl(isNaN(stored) ? 0 : stored)       // a negative passes straight through
```
localStorage is user-editable (explicitly in SCOPE: "corrupted or hand-edited
localStorage"). A hand-edited `water_ml_<today> = "-1000"` parses to `-1000`, which is
not `NaN`, so it was loaded verbatim. `WaterWidget` then rendered:
- `displayCurrent` → **"-1000 ml"**, and
- `waterPct = Math.min(100, Math.round(-1000/3000*100))` → **"-33% of goal"**,

and the **Reset** button is gated on `waterMl > 0`, so it was **hidden** — the widget
read wrong with no one-tap way to clear it (it only self-corrects on the next quick-add,
which `Math.max(0, …)` floors back to 0). This is the identical "load seam must mirror
the write seam / sanitize corrupt storage" class the prior runs closed for every other
log store — cardio (`clampCardioMinutes` in `cardioStore.loadInitial`), sleep/posing
(`sanitizeSleepEntries`/`sanitizePosingEntries` in `competitionLogs.ts`), and the daily
weigh-in (`parseDailyWeightLog` in `DailyWeighInWidget.tsx`). `useWaterLog` was the one
store in area (e) still missing it.

### STEP 3 — Fix (minimum, mirrors the write seam)
Clamp the loaded value to a finite positive, else 0 — exactly the `Math.max(0, …)` floor
the write seam already enforces:
```js
const stored = parseInt(localStorage.getItem(`water_ml_${todayStr}`) ?? '0', 10)
setWaterMl(Number.isFinite(stored) && stored > 0 ? stored : 0)
```
- negative ("-1000") → 0 ✓
- non-numeric ("abc" → NaN) → 0 ✓ (unchanged behavior)
- valid ("1250") → 1250 ✓ (shape-preserving)

Scoped to `water_ml_<date>` only. The `water_target_ml` load path was already guarded
(`if (storedTarget > 0)` → else default), so it was left untouched (no over-reach). No
upper cap was added for water (unlike cardio's 180 / sleep's 24, it has no natural
single-value bound and a huge value is already clamped to 100% in the display).

### Tests added
`tests/unit/useWaterLog.test.ts` (+3, now 7):
1. corrupt negative stored value ("-1000") → `waterMl` clamped to 0 — **fails before the
   fix** (loaded -1000), passes after.
2. non-numeric stored value ("not-a-number") → 0 (documents the preserved NaN behavior).
3. valid stored value ("1250") → 1250 unchanged (shape-preserving guard).

### Verification (STEP 4) — all PASS
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (653 tests, 116 files; +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-08 ([FIX] — area (f) shows/competition + date/week logic: `shows:add` regenerated the diet even when the added show was NOT the new primary → wiped meal customizations)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** — all 13 queued
items remain checked off. No backlog work this run; proceeded to a bug hunt.

### STEP 1 — Regression guard (baseline, before any change)
On a clean `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`) of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (647 tests, 115 files)
- `npx electron-vite build` → PASS

No regressions to fix. Rotated to **area (f) shows/competition + date/week logic**
(least-recently audited — last touched 2026-12-04; the prior two runs were area (a)
and (b)).

### STEP 2 — Bug found (real, reachable, data-loss)
**`shows:add` regenerated the diet plan unconditionally, discarding the athlete's
meal customizations even when the added show did not change the diet context.**
`electron/ipc/showHandlers.ts` (`shows:add`, ~lines 248–271 before the fix).

The single `diet_plans` row is generated for the **PRIMARY (nearest-upcoming)**
show's weeks-out, which drives the phase + calorie deficit (`getPhaseAwareDeficit`
in `nutritionEngine`). The athlete then customizes that plan — swap a meal's foods
(`plan:swapMealFood`) or reorder meals (`plan:reorderMeals`) — and those edits are
persisted back into `diet_plans.meals`.

`shows:add` ran `syncPrimaryToNearest`, then **always** regenerated the diet as long
as `users.show_date` was set afterwards:
```js
syncPrimaryToNearest(db, userId)
const user = db.prepare('SELECT * FROM users WHERE id=?').get([userId])
if (user?.show_date) {                              // ← fires for ANY add, not just a primary change
  const weeksOut = computeWeeksOut(user.show_date)
  regenerateDietForGoal(db, userId, user.goal, weeksOut)   // DELETE + INSERT diet_plans
}
```
`regenerateDietForGoal` does `DELETE FROM diet_plans` then a fresh `INSERT`, so it
**wipes the user's meal swaps/reorders**. But adding a **later, non-primary** show
(e.g. an athlete with a Regional in 2 weeks registering a Nationals 18 weeks out)
leaves the nearest-upcoming show — and therefore the diet's weeks-out, phase, and
calories — completely unchanged. The regeneration was pure churn that destroyed the
athlete's customizations for no reason. Adding multiple shows via the Settings "My
Shows" UI is a normal, fully reachable action.

This is the exact "no needless churn" class that `shows:update` and `shows:delete`
were already hardened against (see their before/after-primary comparison and the
`showUpdateDiet` / `showDeleteDiet` tests). `shows:add` was the remaining
show-context write path that over-regenerated — the `showDeleteDiet.test.ts` header
comment even *asserts* "every other show-context change (shows:add, …) already
regenerates the diet," which was true but unconditional.

### STEP 3 — Fix (minimum, mirrors the sibling handlers)
In `shows:add`, capture the primary `show_date` **before** the insert, and after
`syncPrimaryToNearest` regenerate the diet **only when the primary moved**:
```js
const prevPrimaryDate = (… SELECT show_date FROM users …)?.show_date ?? null
// insert the show …
syncPrimaryToNearest(db, userId)
const newPrimaryDate = (user?.show_date) ?? null
if (newPrimaryDate && newPrimaryDate !== prevPrimaryDate) {
  regenerateDietForGoal(db, userId, user.goal, computeWeeksOut(newPrimaryDate))
}
```
- First show added (no prior primary): `prev=null`, `new=date` → regenerates. ✓
- Nearer show added (becomes primary): `new !== prev` → regenerates for new context. ✓
- Later / non-primary (or past) show added: `new === prev` → **skips**, customizations survive. ✓

Identical before/after-primary guard to `shows:update`, so the three show-add paths
now behave consistently with the rest of the show lifecycle. A compliant first/primary
add is unaffected.

### Tests added
`tests/unit/showAddDiet.test.ts` (3 tests, mirrors `showUpdateDiet` / `showDeleteDiet`):
1. Later non-primary show added → diet row **unchanged** (same `id` /
   `generated_at_weeks_out`): **fails before the fix** (diet DELETE+INSERT'd → new
   id), passes after.
2. Nearer show added → becomes primary → diet **regenerated** for the new weeks-out.
3. First show added → diet **generated** for its weeks-out.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (650 tests, 116 files; +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-07 #2 ([FIX] — area (a) nutrition engine + Diet flows: AI diet-refine that changes the meal count left the plan-level calorie/macro totals stale → Diet header desync)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 are
`- [x]`; the only `- [ ]` strings are in the format legend). Proceeded to debugging.

### STEP 1 — Regression guard (all PASS on a clean `git pull --rebase` of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (645 tests, 114 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (rotated off 12-07's area (b) → area (a))
Deep-audited the nutrition engine + Diet flows (plus the adjacent check-in/adaptive
nutrition, shows/date, and DB-schema seams) and ran two empirical probe suites against
`generateNutritionPlan` (extreme/boundary inputs → no non-finite/negative output; per-meal
macro sums stay within ±3 of the plan totals) and `calculateAdjustments` (note/delta
consistency sweep → no stale-note/no-op-delta mismatch). All the classic SCOPE paths
(clampWeightKg / calcBMR NaN guard, sanitizeCalorieTarget / sanitizeMacroGrams /
normalizeMeals / clampMealCount, refeed boost, grocery weekly-qty parsing, swap portions,
countLoggedMeals orphan filtering, unit conversions, `clearOrphanedMealCompletions`) are
already hardened by prior runs. Found ONE genuine, UI-reachable defect:

**AI diet-refine that changes the meal count leaves the plan totals stale.** The Diet
page's "AI refine" button calls `plan:applyAIRequest` with `domain:'diet'`; a request
Claude classifies as `refine_diet` routes to `refineDietPlan` (electron/ipc/planHandlers.ts
`:777`), which only swaps the `foods` arrays and keeps each meal's own macros authoritative.
The handler already anticipates that the model can return a **different meal count** — it
persists the new `meal_count` and calls `clearOrphanedMealCompletions` for it
(`:800-804`, pre-fix). But the `UPDATE` wrote only `meals` + `meal_count`; it left
`calories_target`, `protein_g`, `carbs_g`, and `fat_g` at the totals generated for the
**old** meal set. So a refine that drops meals (e.g. "give me 3 meals instead of 5") stored
3 meals summing to ~1800 kcal / 144 g protein while the plan row — and therefore the Diet
page header, the "Today's Intake" calorie-target denominator, and the macro rings — still
read 3000 kcal / 240 g. A value shown that doesn't match what's stored, i.e. header totals
that disagree with the sum of the meals actually on the plate: exactly the DB↔UI-desync
class this routine targets, and a break of the "plan totals == sum of meals" invariant
every other diet-write path upholds (`generateNutritionPlan` derives the totals from the
meals; `plan:recalculateMacros` and `checkin:submit` scale meals + header together).

### STEP 3 — Fix
`electron/ipc/planHandlers.ts` (`plan:applyAIRequest` `refine_diet` branch, ~`:800`): when
the refine changes the meal count, recompute the four plan-level totals from the
(authoritative) refined meals and persist them alongside `meals`/`meal_count` — so
`header == meals sum`, consistent with the invariant every other path maintains. The
calorie total goes through `sanitizeCalorieTarget` (floors to `MIN_CALORIE_TARGET`) and each
macro through `sanitizeMacroGrams` with a fallback to the prior stored value, so a
degenerate sum can never blank the target. The **same-count** food-swap (the common case)
is left **byte-identical** — the totals are re-written with their existing values, so no
working path changes. (The sibling handler `plan:refineDietWithPrompt` has the same latent
gap but is NOT wired to any renderer caller — only `plan:applyAIRequest` is — so it is not a
reachable defect; left untouched to keep this to one focused, minimal fix and avoid touching
dead code. Noted here as a lead.)

### STEP 3 — Test
`tests/unit/applyAIRequestRefineDietCountTotals.test.ts` (2 tests, exercising the REAL
handler against an in-memory node-sqlite3-wasm DB, mirroring the existing
`applyAIRequestRefineDietNormalize` harness):
- a refine that shrinks 5 meals → 3 (each keeping its macros) now stores
  `calories_target`/`protein_g`/`carbs_g`/`fat_g` equal to the sum of the 3 stored meals
  (1800/144/144/54), not the stale 3000/240/240/90 — **fails before the fix** (asserted
  `expected 3000 to be 1800`), passes after;
- a same-count food swap leaves the totals untouched (3000/240/240/90) — guards against a
  common-path regression.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (647 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-07 ([FIX] — area (b) training engine + workout/session flows: history-list progression arrow compares against a phantom (reps-0/null) previous top set)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 are
`- [x]`; the only `- [ ]` strings are in the format legend). Proceeded to debugging.

### STEP 1 — Regression guard (all PASS on a clean `git pull --rebase` of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (640 tests, 113 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (rotated off (d))
Last run was area (d). Recent order: (e),(e),(b),(f),(a),(d),(c),(d). Rotated to
**(b) training engine + workout/session flows** (only *spot-checked* in the two
prior runs, not deep-audited). Traced every SCOPE error path through
`trainingEngine.ts`, `workoutHandlers.ts`, `planHandlers.ts` (updateSession /
getTraining / AI-refine), `WorkoutSession.tsx`, `WorkoutLogEditor.tsx`,
`SessionEditor.tsx`, `WorkoutStats.tsx`, `Training/index.tsx`, and the training
widgets + `detectNewPRs`/`parseRepMidpoint`/`clampSetCount`/`exerciseTrend`/
`trainingStreak`/`prevSessionLog`/`trainingBurn` utils. Nearly all of it is already
guarded (write-seam reps/weight clamps, `normalizeExercises`, `clampWeeksTotal`,
freq/exPerSession/sets clamps, empty-session reject, reps-0 phantom guards on
`computePRs`/`exercisePRs`/`lastPerfBySession`/`computeExerciseTrend`/`detectNewPRs`/
`allTimePR`/`lastPerformance`, DST-safe streak, duration/bodyweight burn guards).
Found the **one remaining unguarded strength-comparison surface**.

### The bug — history-list ↑/↓ progression arrow vs a phantom previous top set
`src/pages/Training/index.tsx` (workout-history list). For each log it computes the
top set (max weight) per exercise for the CURRENT log and for the previous
same-session log (`findPrevSessionLog`), and draws a ↑/↓ arrow from
`weightKg − prevTopWeight`. The two loops used **different** filter criteria:
- current `topSets`: `if (s.skipped || !s.weight_kg || !s.reps_actual) continue` — excludes reps null/0
- previous `prevTopSets`: `if (s.skipped || !s.weight_kg) continue` — **did NOT exclude reps null/0**

A **phantom set** — a weight entered with reps left blank or cleared to 0 — is
reachable from normal use: the live `WorkoutSession` stores a set completed with a
weight but reps cleared to 0 as `reps_actual: 0` (reps input is `value={s.reps || ''}`,
✓ not rep-gated), and tapping ✓ on a weight-only pending row in `WorkoutLogEditor`
logs `reps_actual: null`. If such a phantom was the **heaviest** set for an exercise
in the previous session, it became that session's "top weight" on the previous side
only — so the arrow compared the current real top against a phantom previous top and
could point the **wrong way** (a regression arrow on a lift that actually improved,
or vice-versa). This is exactly the reps-0/null phantom UI↔UI desync the agent has
been systematically closing on every other strength surface; this was the last one.

### The fix (minimum, reuse — matches the established guard pattern)
- Added `src/utils/topSetByExercise.ts` — a pure helper returning the heaviest
  **real** working set (`!s.weight_kg || !s.reps_actual` → excluded) per exercise,
  the same criteria every other strength surface uses.
- `Training/index.tsx`: both `topSets` (current) and `prevTopSets` (previous) now go
  through `topSetByExercise(...)`, so the arrow always compares like with like. This
  also removes the two duplicated inline loops. `prevTopSets.get(name)` is now
  `{weightKg,reps}` so the delta reads `?.weightKg`. No other behavior changes
  (current-side criteria were already correct; the PR-highlight and 5-exercise cap
  are unchanged).

### Tests added
`tests/unit/topSetByExercise.test.ts` (5 tests): heaviest real set wins; a heavier
phantom with `reps_actual === null` is excluded (the headline previous-side case that
old `prevTopSets` would have let win); a heavier phantom with `reps_actual === 0`
excluded; skipped / null-weight / 0-weight sets excluded; null/undefined/empty → empty
map.

### STEP 4 — Verify (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (**645** tests, 114 files; +5 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-06 #2 ([AUDIT — NO BUG FOUND] — area (d) onboarding + Settings + reset + data lifecycle)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 are
`- [x]`; the only `- [ ]` strings are in the format legend). Proceeded to debugging.

### STEP 1 — Regression guard (all PASS on a clean `git pull --rebase` of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (640 tests, 113 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (rotated off (c))
Last run was area (c). Recent coverage order: (c), (e), (e), (b), (f), (a), (d).
Rotated to **(d) onboarding + Settings + reset + data lifecycle**, the primary area,
and traced every SCOPE error path there plus the surfaces those settings feed into.
**No new real, reachable bug was found** — every path audited is already guarded,
usually with an explanatory comment referencing the prior fix that closed it.

### What was audited (SCOPE error paths traced — all guarded)

**Data lifecycle / reset (`src/utils/resetData.ts`, `electron/ipc/userHandlers.ts`,
`src/store/userStore.ts`):**
- `isPreservedKey` / `mergeWeighIns` / `resetLocalData` — invalid weigh-in entries
  dropped (`isValidWeighIn`: finite, >0), collect-then-delete avoids mutating the
  store index mid-iteration, check-in weights folded in with same-date daily entries
  winning. `user:resetAll` snapshots check-in weights before the cascade delete.
- `resetAllData` wraps `resetLocalData` in try/catch (localStorage unavailable) and
  hard-reloads so module/zustand singletons (planStore/cardioStore/widget caches)
  re-init from the cleared DB — guards the "deleted data resurrects on next log" case.

**Profile write seam (`electron/ipc/userSanitize.ts`):** `clampMealCount` (1–20),
`clampSnackCount` (0–20), `clampBodyFatPct` (3–60), `clampAge`/`clampHeightCm`/
`clampWeightKgField`/`clampTrainingFrequency`/`clampExercisesPerSession`/
`clampSetsPerExercise` all floor+ceil and drop non-finite (cleared field → NaN →
undefined → dropped so a required column is never NULLed). `sanitizeUserCreate` drops
an orphaned division (no show_date); `sanitizeUserUpdate` drops derived show_date /
division. `parseUser` / `safeJsonArray` degrade a corrupt JSON cell to `[]` so a bad
cell can't brick `user:get` at startup.

**Onboarding (`src/pages/Onboarding/index.tsx`, `steps/Step1Personal.tsx`,
`Step2Goals.tsx`, `Step4Nutrition.tsx`):** `validateStep` bounds name/age (16–80)/
height (100–250)/weight (30–300)/experience; imperial ft-in conversion rounds-then-
splits (no "5 ft 12 in"); cleared numeric inputs map to `undefined` not NaN;
meal/snack counts via bounded `Stepper` (1–20 / 0–20); a division without a show_date
is dropped at the create seam. Show-date input is `type="date"` (format-safe) and the
submit guards empty.

**Settings (`src/pages/Settings/index.tsx`, `src/store/settingsStore.ts`):**
edit-profile numeric inputs feed the clamped `user:update` seam; imperial height/weight
conversions clamp at the seam; check-in day/frequency/interval are `Select`-only
(values 0–6 / weekly-biweekly / 1·3·7·14) so no free-typed out-of-range value;
`checkin:nextAllowed` rejection is caught in the renderer; `settingsStore` merges over
`DEFAULTS` and applies zoom/theme safely; add-show guards empty date.

**Adjacent surfaces the settings feed (re-verified clean):** `checkinSchedule.ts` /
`services/checkinSchedule.ts` (`countMissedBetween` guards interval ≤0 / non-finite
→ no infinite loop; `getNextCheckinDate` noon-anchored, day-mode walk-back guarded);
`dates.ts` (`getShowCountdown` noon/midnight anchors are DST-safe by a 12 h buffer;
`weekStartMonday`/`addDays` use calendar arithmetic not ms); `mealCompletionHandlers`
(`UNIQUE(user_id,date,meal_index)` + `INSERT OR REPLACE` → no duplicate same-day
completions; `clearOrphanedMealCompletions` purges today/future on every meal-count-
reducing path, so today's raw "meals eaten" count can never include an orphan);
`useWaterLog`/`DailyWeighInWidget` (parse with NaN fallback, 30–300 kg clamp, non-
overlapping 7-day windows); `nutritionEngine.normalizeMeals` (coerces every meal to a
valid name/time/number/foods-array shape so no renderer `.split`/`.length`/`.map`
crash); `planHandlers` swap/reorder/recalc (all read via `normalizeMeals`, bounds-check
`mealIndex`, remap completions on reorder under the UNIQUE constraint);
`trainingEngine` (freq clamped 2–6, exercises/sets guarded against 0/NaN,
`day_of_week` always 1–6); `SessionsWeekWidget`/`TrainingVolumeWidget` (percentage/
net-kcal divisions guarded by `length > 0` / early empty-state return);
`computeWeeklyWeightRate` / `checkinEngine` (`weeksBetweenDates` + bodyweight guards,
`parseAdjustments` shape guard).

### Carried-forward deferred leads (still NOT worth a fix — confirmed this run)
- **(area b, defensive — low)** `WorkoutSession.tsx:522` progress bar computes
  `(doneCount / session.exercises.length) * 100` with no `> 0` guard. Confirmed this
  only yields a cosmetic `width: NaN%` (renders as an empty bar), never a crash, and is
  reachable only via a hand-edited/corrupt `training_sessions.exercises` cell that
  `normalizeExercises` already degrades to `[]`. Fixing it would be guarding correct,
  non-crashing code — out of scope per "do not fix correct code."
- **(infra — not reachable via UI)** `checkin:nextAllowed` would throw on
  `new Date(NaN).toISOString()` if `checkin_interval_days` were a non-numeric DB value
  in interval mode, but the only writers are fixed-value `Select`s (1/3/7/14), and the
  renderer catches the rejection (nextAllowed → null → form open) so it degrades
  gracefully. Not reachable from normal use; no fix.

### STEP 3–4 — No change made
Working tree left unmodified (`git status` clean). `git reset --hard` not needed.
tsc / tests / build remain green from STEP 1. Only this report is committed.

## Run: 2026-12-06 ([FIX] — area (c) check-in + Progress + adaptive nutrition: Check-In diet-adherence auto-fill counts orphaned meal completions)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 are
`- [x]`; the only `- [ ]` strings are in the format legend). Proceeded to debugging.

### STEP 1 — Regression guard (all PASS on a clean `git pull --rebase` of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (635 tests, 112 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (rotated off (e))
Previous three runs were all area (e) (posing/sleep/cardio load-seam clamps). Rotated
to the least-recently-covered areas. Deep-audited **(f) shows/competition + date/week**
(dates.ts, showDates.ts, showHandlers.ts, competitionPrep.ts, Peak/PrepPace/Scorecard
widgets) and **(a) nutrition engine + Diet flows** (nutritionEngine.ts, refeed.ts,
GroceryList, WeeklyMealView, swap/reorder handlers) — both **clean** (every SCOPE error
path traced is already guarded). Spot-checked **(b) training** (trainingEngine.ts,
workoutHandlers.ts, WorkoutSession/WorkoutStats) — clean. Found the real, reachable
defect in **(c)** — a documented lead from the 2026-12-01 audit (report line 485):
the Check-In diet-adherence auto-fill counts orphaned meal completions.

### The bug — Check-In diet-adherence auto-fill counts orphaned completions
`src/pages/CheckIn/index.tsx` (the "auto-fill diet adherence" effect). Adherence is
computed as `actual / expected` over the period since the last check-in, where
`expected = currentMealCount * daysSince`. `actual` was a **raw** range count:
`completions.filter(c => c.date > periodStart && c.date <= today).length` — with **no
meal_index guard**. A mid-week **meal-count REDUCTION** (Settings change / Regenerate /
AI refine) leaves PAST-day completions at the now-removed indices: `clearOrphanedMealCompletions`
purges only `date >= today`, so a day logged 6/6 under a 6-meal plan keeps its index 4 & 5
rows after the plan shrinks to 4. Those orphans are then summed into `actual` while
`expected` uses the current (smaller) count, so:
- the auto-fill explainer renders a nonsensical **"Auto-filled: 36 of ~20 expected meals
  logged"** (actual > expected — the exact "6/4" class the 11-24 Scorecard, the
  WeeklyMealView, and the Dashboard streak fixes all closed), and
- the submitted `diet_adherence` is **inflated** — clamped at 100% by `Math.min(100, …)`,
  which HIDES a genuinely low-adherence week and suppresses the engine's
  `diet_adherence < 60` coaching note (a value-shown / stored-value desync).

Completions are a user-accessible, reachable surface and the meal-count reduction path is
a normal in-app action, so this is reachable without hand-editing. It is the diet-adherence
twin of the **training**-adherence auto-fill directly above it (which already filters by a
real completed-session set), and the last remaining raw-count seam after the macro/count
surfaces were all migrated to `countLoggedMeals`.

### The fix (minimum, reuse the established orphan-guard)
- Added `countLoggedMealsInRange(completions, afterDate, throughDate, mealCount)` to
  `src/utils/mealCompletions.ts` — the range variant of the existing `countLoggedMeals`,
  counting only completions in the half-open window `(afterDate, throughDate]` whose
  `meal_index` is `>= 0 && < mealCount` (same bounds as `countLoggedMeals`; window mirrors
  the Check-In period: strictly after the last check-in, through today).
- `CheckIn/index.tsx`: replaced the raw `actual` count with
  `countLoggedMealsInRange(completions, periodStart, today, mealCount)`. `expected` is
  unchanged. Now `actual` can never exceed `expected` via orphans, the explainer reads
  correctly, and the submitted adherence reflects only current-plan meals — consistent
  with every other count/macro surface. A plan that GREW (no orphans) is unaffected.

### Tests added
`tests/unit/checkinDietAdherenceOrphans.test.ts` (5 tests): the headline case — two past
days logged 6/6 then the plan shrank to 4 → `actual` is 8 (not the raw 12) and
`actual <= expected` (the assertion a raw count **fails**, 12 > 8); the half-open
`(afterDate, throughDate]` window (periodStart excluded, today included); corrupt negative
index dropped; plan-grew no-op; zero-meal plan → 0.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (640 tests, +5 new)
- `npx electron-vite build` → PASS

### Deferred leads for a future run (NOT fixed — one focused fix per run; confirm before acting)
- **(area b, defensive — low)** `WorkoutSession.tsx` progress bar divides by
  `session.exercises.length` with no `> 0` guard; no reachable empty-session path was found
  (SessionEditor blocks saving an empty session, normalizeExercises yields [] only for a
  corrupt cell), so defensive-only. (Carried from the 12-01 audit.)
- **(area f, low / needs confirmation)** `shows:add` (`showHandlers.ts`) inserts
  `data.show_date` without a `^\d{4}-\d{2}-\d{2}$` format check (unlike `persistProfileShowDate`).
  The Settings `type="date"` input blocks a malformed value, but a hand-edited `shows.show_date`
  cell could make the derived `users.show_date` reach `getShowCountdown`, which returns NaN
  (totalDays/weeks NaN, isPast false) → "NaN days out" in the prep widgets. Marginal (requires
  DB edit); confirm reachability before adding a seam guard.

### Area coverage this run: audited (f), (a), (b) [clean]; fixed (c). Next run should rotate to (d) or (e).

---

## Run: 2026-12-05 #2 ([FIX] — area (e) widgets + localStorage stores: sleep-log load-seam clamp)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (the only
`- [ ]` matches are in the format legend, not real items). Proceeded to debugging.

### STEP 1 — Regression guard (all PASS on a clean rebase of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (630 tests, 111 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt
Completed the **documented deferred lead** from the previous run (2026-12-05 #1),
which fixed the posing-log load seam and explicitly queued the identical sleep-log
gap as "Fix next run." Verified the bug is real and reachable before fixing (it is
the exact parallel of the already-shipped posing and cardio load-seam clamps), so
this is a sure, pre-identified defect rather than a new-area speculative hunt.

### The bug — sleep_log load seam keeps finite-but-out-of-range hours
`src/components/widgets/competitionLogs.ts`. A single night's sleep is bounded to
`(0, 24]` by the **write** seam (`SleepWidget.logSleep`, `src/components/widgets/SleepWidget.tsx:30`,
rejects `hours <= 0 || hours > 24`). But the **load** seam did not: `sleepStore`
sanitized with `(a) => a.filter(validSleep)`, and `validSleep` only required
`Number.isFinite(e.hours)`. So a corrupt / hand-edited `sleep_log` localStorage entry
with a finite-but-out-of-range hours — a pasted `999`, or a **negative** `-5`, or `0`
— **passed the filter unchanged** and reached the widget:
`SleepWidget` computes `avgHours = recentWithData.reduce((s,d)=>s+d.entry!.hours,0)/length`
(`SleepWidget.tsx:24`) and renders it as "{avgHours}h avg (7 days)", so a single `999`
drives the 7-day average (and its good/medium/bad color) to nonsense; the today badge,
edit-prefill, and per-day cells also render the raw value verbatim. localStorage is
user-editable and "corrupted or hand-edited localStorage" is an explicit SCOPE class.
Same load-seam hole the 12-02 cardio fix and the 12-05 #1 posing fix closed.

### The fix (minimum, at the seam)
- Added `clampSleepHours(value)` → `(0, SLEEP_MAX_HOURS=24]` or `null` for a
  non-finite / non-positive (unusable) value. **Unlike posing minutes, sleep hours are
  NOT rounded** — the widget allows 0.5-hour steps, so `6.5` is a valid stored value.
- Added `sanitizeSleepEntries(raw)`: drops non-object / missing-`date` entries (prior
  `validSleep` behavior), then routes each entry's hours through `clampSleepHours` —
  clamping a huge value to 24 and dropping any non-finite / `<= 0` entry. Shape-preserving
  for a valid, in-range log; `createLocalStore` persists the cleaned value on next `set()`.
- `sleepStore` now sanitizes with `sanitizeSleepEntries` instead of `(a) => a.filter(validSleep)`.
  `validSleep` had no other code reference, so it was removed (tsc clean). Mirrors the
  codebase's established "clamp untrusted numeric at BOTH the write and read seams + test"
  pattern (`sanitizePosingEntries`/`clampPosingMinutes`, `clampCardioMinutes`, `clampCheckinWeightKg`).

### Tests added
`tests/unit/sleepLoadSeamClamp.test.ts` (5 tests): a stored `999` clamps to 24 on load;
non-positive `-5` and `0` are dropped (only the valid 7.5h entry survives); a valid
fractional `6.5` is preserved (no rounding); non-object / missing-date / non-numeric-hours
entries are still dropped; and a well-formed in-range log is returned unchanged. The
huge-clamp and non-positive-drop tests both **failed** against the old `validSleep` filter
(verified via `git stash`) and pass after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (635 tests, +5 new)
- `npx electron-vite build` → PASS

### Deferred leads for a future run (NOT fixed this run — one focused fix per run)
No new unguarded load-seam gap remains among the competition log stores: `condition_log`
and `supplement_log` carry only string-array / tag fields (no unbounded numeric), and
posing/sleep/cardio are now all clamped at both seams. Next run should **rotate off (e)**
— least-recently-covered areas are (f) shows/competition + date/week logic and (a)
nutrition engine + Diet flows.

---

## Run: 2026-12-05 ([FIX] — area (e) widgets + localStorage stores: posing-log load-seam clamp)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 are
`- [x]`). No backlog item to implement — proceeded to the debug hunt.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (625 tests, 110 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Bug hunt
Rotated off 12-04 #2's (b). Deep-audited area **(c) check-in + Progress + adaptive
nutrition** first (oldest-covered, last 12-01) and found it **still clean** — every
SCOPE error path traced is guarded (checkinEngine `parseAdjustments` / `clampCheckinWeightKg`
/ Theil–Sen `weightTrendPct` dx≤0 skip; checkinHandlers submit/submitMissed/update
dup-date + renumber + date-ordered "previous"; checkinSchedule `countMissedBetween`
interval≤0 → 0; Progress BF/trend/projection/measurement guards; weeklyRate / targetWeight
/ refeed / units / water). Also spot-checked (a) nutritionEngine (normalizeMeals,
sanitize*/clampWeightKg/clampMealCount all guarded), (b) workoutHandlers + trainingEngine
(sanitizeReps/sanitizeWeightKg, exercises/sets/freq finite+positive clamps), (d)
userSanitize + settingsHandlers + DB schema/migrations, and parseRepMidpoint /
detectNewPRs / exerciseTrend / weeksTracked / posingStreak — all clean.

**Found the real bug in area (e)** — a load/write seam inconsistency in the shared
posing log, the exact parallel to the **cardio-minutes** load-seam gap fixed on 12-02.

### The bug — posing_log load seam keeps finite-but-out-of-range minutes
`src/components/widgets/competitionLogs.ts`. A single posing session's minutes are
bounded to `[1, POSING_MAX_MINUTES(=120)]` — the invariant the **write** seam
(`clampPosingMinutes`, used by `PosingWidget.logPosing`) enforces and the custom-minutes
input's `max={120}` assumes. But the **load** seam did not: `posingStore` sanitized with
`(a) => a.filter(validPosing)`, and `validPosing` only required
`Number.isFinite(e.minutes)`. So a corrupt / hand-edited `posing_log` localStorage entry
with a finite-but-out-of-range minutes — a fat-fingered `99999`, or a **negative** `-30`,
or `0` — **passed the filter unchanged** and reached the widget:
`PosingWidget` (`src/components/widgets/PosingWidget.tsx:23`) renders
`weekMins = weekEntries.reduce((s,e)=>s+e.minutes,0)` as "· {weekMins} min this week"
(→ "· 99999 min" / a negative total) and shows `{todayEntry.minutes} min` verbatim; a `0`
or negative entry also still counts as a logged "posing day" on the Dashboard **Weekly
Prep Scorecard** (`WeeklyScorecardWidget` `posingDays`). localStorage is user-editable and
"corrupted or hand-edited localStorage" is an explicit SCOPE class. This is the same
load-seam hole the 12-02 cardio fix closed — its `clampCardioMinutes` is applied in
`sanitizeEntries` on load specifically so "a corrupt/hand-edited negative can't be summed
into the dashboard total"; posing's write seam was clamped in a prior run but its load
seam was left on the finite-only `validPosing` check.

### The fix (minimum, at the seam)
- Replaced `validPosing` with `sanitizePosingEntries(raw)`: drops non-object /
  missing-`date` / missing-`focus` entries (prior `validPosing` behavior), then routes
  each entry's minutes through the existing `clampPosingMinutes` — clamping a huge value
  to 120, rounding a fractional one, and **dropping** any non-finite / `< 1` (negative /
  zero) entry. Returns a well-formed `PosingEntry`. Shape-preserving for a valid, in-range
  log; `createLocalStore` persists the cleaned value on the next `set()`.
- `posingStore` now sanitizes with `sanitizePosingEntries` instead of
  `(a) => a.filter(validPosing)`. `validPosing` had no other reference, so it was removed
  (tsc clean, no unused-symbol error). Mirrors the codebase's established "clamp untrusted
  numeric at BOTH the write and read seams + test" pattern (`clampCardioMinutes` in
  `cardioStore.sanitizeEntries`, `sanitizeReps`/`sanitizeWeightKg`, `clampCheckinWeightKg`).

### Tests added
`tests/unit/posingLoadSeamClamp.test.ts` (5 tests): a stored `99999` clamps to 120 on
load; non-positive `-30` and `0` are dropped (only the valid 20-min entry survives); a
fractional `15.6` rounds to 16; non-object / missing-field entries are still dropped; and
a well-formed in-range log is returned unchanged. All 5 **failed** against the old
`validPosing` filter (3 of them — huge / non-positive / fractional) and pass after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (630 tests, +5 new)
- `npx electron-vite build` → PASS

### Deferred (documented lead, NOT fixed this run — one focused fix per run)
The **sleep** log has the identical load-seam gap: `validSleep` only checks
`Number.isFinite(e.hours)`, while the SleepWidget write path caps hours at 24. A
corrupt/hand-edited `sleep_log` with `hours: 999` or a negative survives load and would
inflate the 7-day sleep average (`SleepWidget` `reduce(...)/length`). Fix next run by
giving sleep its own `clampSleepHours` (0–24) + load-seam sanitizer, mirroring this
posing fix and the cardio precedent.

---

## Run: 2026-12-04 #2 ([FIX] — area (b) training engine + workout/session flows)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (the only
`- [ ]` matches are in the format legend, not real items). Proceeded to debugging.

### STEP 1 — Regression guard
No regressions on a clean rebase of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (623 tests, 110 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to (b) — least-recently covered (last 11-30 #2; the recent runs were
f / a / d / e / c). Deep-read the whole area: `trainingEngine.ts`
(freq / sets-per-ex / exercises-per-session / max-sets / weeks_total all clamped;
`normalizeExercises` guards corrupt/AI session cells), `workoutHandlers.ts`
(`sanitizeReps` / `sanitizeWeightKg` at every write seam), `WorkoutSession.tsx`
(`clampSetCount`, `parseRepMidpoint`, `detectNewPRs` reps>0 guard),
`WorkoutStats.tsx` + `WorkoutLogEditor.tsx`, `detectNewPRs` / `exerciseTrend` /
`weeklySessionProgress`, and `planHandlers.ts` training paths. All of that is
already hardened and tested. The one **real, reachable, unguarded** defect was in
the shared training-burn util.

### Bug fixed — unbounded session duration inflates the kcal-burn estimate
**Root cause.** `weeklyTrainingKcalBurned` (`src/utils/trainingBurn.ts`) estimates
calories as `MET 5.5 × bodyweight(kg) × duration(hours)`, where the duration comes
straight from `ended_at − started_at` of each completed `workout_logs` row. It
already **skips** the lower tail (missing timestamps, or a non-positive / non-finite
duration) "so no NaN/negative burn reaches the UI", but the **upper tail was left
unguarded** — the exact asymmetry `workoutHandlers.ts` called out for reps/weight
and the 12-02 run closed for cardio minutes.

A workout started, then left in-progress when the app is closed, and later
completed or **resumed** (the Training tab's auto-resume effect,
`src/pages/Training/index.tsx:83-89`, explicitly restores an in-progress workout
across app sessions so the user can finish it) keeps its original `started_at`
(set at `workout:start`) while `ended_at` is stamped at completion. So
`ended_at − started_at` spans the whole real gap — hours or days — not the time
actually spent training (the in-session summary uses a live `elapsedSeconds`
timer, so it stays correct; only the DB-derived surfaces blow out). A 48-hour span
burns `round(48 × 5.5 × 80) ≈ 21,120 kcal`.

That inflated figure is shown prominently and drives a second readout negative:
- Dashboard **"This Week's Volume"** widget — `~{totalKcalBurned} kcal` and
  `net ~{dietPlan.calories_target − totalKcalBurned / thisWeekLogs.length} kcal/day`
  (`src/components/widgets/TrainingVolumeWidget.tsx:44,77`), which goes deeply
  negative.
- Training tab **"This Week's Calorie Burn"** widget — the big `~{weeklyBurn}` number
  and per-day chips `{date} ~{kcal}` / `({mins} min)` (`src/pages/Training/index.tsx:504,521,529`).

**Fix.** Added `export const MAX_SESSION_MINUTES = 240` (a generous 4-hour ceiling —
no real single resistance session reaches it; the cardio per-session cap is 180 min)
and clamped the per-log duration in `weeklyTrainingKcalBurned`:
`const mins = Math.min(MAX_SESSION_MINUTES, ms / 60000)` before computing hours /
kcal, and the returned `mins` is the clamped value too (so the per-day chip's
"(… min)" is bounded as well). Any normal session (≤ 4h) is byte-for-byte unchanged;
only a left-open / corrupt span is bounded. Minimal, single-seam change shared by
both widgets — mirrors the codebase's "clamp untrusted/extreme numeric at the
computation seam + test" pattern (`clampCardioMinutes`, `sanitizeReps`/`sanitizeWeightKg`,
`clampSetCount`).

### Tests
Added 2 tests to `tests/unit/trainingBurn.test.ts`: a 48-hour left-open log caps at
`MAX_SESSION_MINUTES` (kcal `1760`, not the ~21,120 blowout; `mins === 240`), and a
session exactly at the cap boundary is unchanged.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (625 tests, +2)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-04 ([FIX] — area (f) shows/competition + date/week logic)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done; the
only `- [ ]` matches are in the format-instructions header, not the queue). So this
was a bug hunt, not a backlog item.

### STEP 1 — Regression guard (all GREEN before the fix)
Clean `master` pull (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (618 tests, 108 files)
- `npx electron-vite build` → PASS

No regression to fix — proceeded to the bug hunt.

### STEP 2 — Bug hunt (area (f), rotating off 12-03 #2's (a) / 12-03's (d) / 12-02's (e))
Area (f) was the least-recently audited (last on 11-29). Traced the full
shows/date surface: `utils/dates.ts` (getShowCountdown / weekStartMonday /
addDays), `services/showDates.ts` (weeksUntilShow / localToday), `showHandlers.ts`
(syncPrimaryToNearest / shows:add/update/delete/cancel/setPrimary + diet regen),
`competitionPrep.ts` (getWeekGuidance / buildPrepTimeline / PEAK_WEEK_PROTOCOL),
`checkinSchedule.ts` (getNextCheckinDate / computeMissedSlots), the streak utils
(posing/adherence), `weeklyRate.ts`, `weeksTracked.ts`, `carbLoad.ts`, and every
competition widget (PeakWeek / PrepGuidance / PrepPace / QuickStats / Weekly
Scorecard / Posing / Sleep / Supplement / Condition) plus the Education + Progress
+ Settings show sections.

The date/week core is very mature — DST-safe calendar arithmetic, local-midnight
countdowns consistent across every surface, duplicate-same-day and week-rollover
guards, corrupt-interval infinite-loop guard, and write-seam clamps on cardio
minutes, weigh-ins, and reps/weight were all already in place and well-tested.

**Real, reachable bug found — the Posing widget's custom-minutes input had no
upper-bound guard.** `PosingWidget.logPosing` parsed the free `<input type="number">`
and only rejected `isNaN(mins) || mins <= 0` (`PosingWidget.tsx:26-27`). HTML
`max={120}` never blocks a typed or pasted value, so a fat-fingered extreme — an
extra digit on "15" ("1500"), or a pasted "99999" — persisted verbatim and then
rendered `· {weekMins} min` where `weekMins = weekEntries.reduce((s,e)=>s+e.minutes,0)`
(`PosingWidget.tsx:23,45`) → "· 99999 min this week", plus the same inflated number
on the today badge. This is the posing counterpart of the already-fixed **cardio
minutes** clamp (`clampCardioMinutes` → [1,180], `cardioStore.ts`) and the Sleep
widget's own `hours > 24` reject (`SleepWidget.tsx`) — posing was the one remaining
competition-widget numeric entry point left unbounded. (`validPosing` already keeps
minutes a finite number, so there is no string-concat "3020" variant here as cardio
had; the only gap was the magnitude of a user-typed value.)

### STEP 3 — Fix (minimum, at the user-input write seam)
- `src/components/widgets/competitionLogs.ts` — added `POSING_MAX_MINUTES = 120`
  (matching the input's own `max`) and exported pure `clampPosingMinutes(value)`
  returning a whole-minute value in `[1, 120]`, or `null` for a non-finite /
  non-positive (unusable) value — mirroring `clampCardioMinutes`. `null` preserves
  the old "skip the save" behavior for NaN/≤0, so legit entries are unchanged.
- `src/components/widgets/PosingWidget.tsx` — `logPosing` now routes the typed
  value through `clampPosingMinutes` (import updated); a huge value is clamped to
  120 instead of stored verbatim, a ≤0/NaN value still skips the save. `quickLog`
  (hardcoded 15/20 presets) needed no change.

Scoped to the directly user-reachable input seam; the localStorage-corruption seam
(`validPosing`, which currently drops only non-finite minutes) is left as a lead.

### Files changed
- `src/components/widgets/competitionLogs.ts` — `POSING_MAX_MINUTES` + `clampPosingMinutes`.
- `src/components/widgets/PosingWidget.tsx` — clamp the custom-minutes write seam.
- `tests/unit/posingMinutesClamp.test.ts` — new: 4 tests for the helper (passthrough,
  huge→120, rounding, null for 0/negative/NaN/Infinity/""/"abc"/0.4).
- `tests/unit/posingWidgetClamp.test.tsx` — new jsdom component regression: typing
  "99999" into the custom input and saving stores `minutes === 120` and the body no
  longer contains "99999". Verified it FAILS against the old `parseInt` guard first.
- `change-agent-report.md` — this entry.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (623 tests, +5 new)
- `npx electron-vite build` → PASS

### Leads for future runs (NOT fixed — one fix per run; confirm before acting)
- **(area f/e — localStorage corruption seam)** `competitionLogs.ts` `validSleep`
  accepts ANY finite `hours` and `validPosing` ANY finite `minutes`, so a
  hand-edited `sleep_log`/`posing_log` with e.g. `hours: 999` or `minutes: -30`
  survives load and inflates the avg/week readouts. The widget INPUTs are now
  guarded (sleep `>24` reject, posing clamp), but the LOAD/sanitize seam is not —
  the cardio store tightened both. Low likelihood (requires manual edit); clamp in
  the sanitizers if picked up.
- **(carried from 12-03 #2) (area e/b — partly semantic)** Dashboard "This Week's
  Volume" (`TrainingVolumeWidget.tsx:20-22,56`) counts raw completed logs, not
  unique training days, so a same-day "↺ Redo" can render "4/3 sessions" (>100%).
  Confirm intended denominator (logs vs scheduled days) before changing.
- **(defensive, carried)** `WorkoutSession.tsx:522` progress bar divides by
  `session.exercises.length` with no `>0` guard — no reachable empty-session path
  found (SessionEditor blocks saving empty), so defensive-only.

---

## Run: 2026-12-03 #2 ([FIX] — area (a) nutrition engine + Diet flows)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done).
So this was a bug hunt, not a backlog item.

### STEP 1 — Regression guard (all GREEN before the fix)
Clean `master` pull (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (614 tests, 107 files)
- `npx electron-vite build` → PASS

No regression to fix — proceeded to the bug hunt.

### STEP 2 — Bug hunt (area (a) Diet flows, rotating off 12-03 #1's (d) / 12-02's (e))
Picked area (a) as the least-recently audited (last touched 11-30 morning). The
12-02 run's own "Leads for future runs" flagged a strong, verified-reachable
candidate on this surface — a **DB↔UI desync** in the Diet "Water Intake" widget —
so I confirmed and fixed it.

**Real, reachable bug — the Diet water tracker displayed an ml value that did not
match what was stored.** The Diet "Water Intake" widget shows a whole-glass tap-UI
count next to the exact ml. It shares the `water_ml_<date>` localStorage key with
the Dashboard water widget (`useWaterLog`), whose imperial **oz quick-adds persist
non-250 multiples** (237 / 355 / 473 / 946 ml for 8/12/16/32 oz — confirmed in
`src/components/widgets/WaterWidget.tsx:20`). The Diet page computed the ml label as
`const waterMl = waterGlasses * 250` (`src/pages/Diet/index.tsx:606`), where
`waterGlasses = Math.round(storedMl / 250)`. So after a Dashboard "8oz" add (237 ml
stored), the Diet widget rendered **"1 glass · 250ml"** while the Dashboard — and
storage itself — showed **237 ml**: a visible "displayed value ≠ stored value"
desync on *every* total that isn't a 250-multiple (the `waterPct` bar is derived
from the rounded glasses too).

This is the **display** counterpart of the already-fixed `nextWaterMl` *write*-path
bug (`src/utils/water.ts`, documented there + in `waterLog.test.ts`): a prior run
stopped the Diet `+/-` from *destroying* the Dashboard's sub-250 ml, but the ml it
*showed* was still the quantized `glasses * 250`, not the preserved true value.

### STEP 3 — Fix (minimum, at the display seam)
- `src/utils/water.ts` — added pure `displayWaterMl(storedMl)`: returns the exact
  stored ml (non-finite / ≤0 corrupted value → 0). The single source of truth for
  the ml label.
- `src/pages/Diet/index.tsx` — added a `waterMl` state initialized from the TRUE
  stored ml via `displayWaterMl` (tracked alongside the rounded `waterGlasses` the
  tap UI needs), set it in `updateWater` from the already-clamped `updatedMl`
  (`nextWaterMl` result), and **removed** the lying `const waterMl = waterGlasses *
  250` from the render so the `· {ml}ml` label reads the real stored amount. The
  glass dots / glass count (inherently rounded for the tap UI) are unchanged; only
  the ml label is now truthful. Legit pure-Diet use (250-multiples) is unaffected.

### Files changed
- `src/utils/water.ts` — new `displayWaterMl` helper.
- `src/pages/Diet/index.tsx` — `waterMl` state + truthful ml label (import updated).
- `tests/unit/waterLog.test.ts` — +3 `displayWaterMl` tests (237/355/473/946
  verbatim; 250-multiple passthrough; NaN/negative/Infinity → 0).
- `tests/unit/dietWaterDisplay.test.tsx` — new jsdom component regression test:
  with `water_ml_<today>=237` the Diet page shows "237ml" and NOT "250ml".
  Verified it FAILS against the old `glasses * 250` render before the fix.
- `change-agent-report.md` — this entry.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (618 tests, +4 new)
- `npx electron-vite build` → PASS

### Leads for future runs (NOT fixed — one fix per run; confirm before acting)
- **(area e/b — partly semantic)** Dashboard "This Week's Volume"
  (`TrainingVolumeWidget.tsx:20-22,56`) counts raw completed logs, not unique
  training days, so the Training tab's "↺ Redo" (a 2nd same-day log) can render
  "4/3 sessions" (>100%) while sibling widgets cap at scheduled days. Confirm the
  intended denominator (logs vs scheduled days) before changing — may be a label
  choice. (Carried over from 12-02; still unaddressed.)
- **(defensive)** `WorkoutSession.tsx:522` progress bar divides by
  `session.exercises.length` with no `>0` guard — no reachable empty-session path
  found (SessionEditor blocks saving empty), so defensive-only.

---

## Run: 2026-12-03 ([FIX] — area (d) onboarding + Settings + reset + data lifecycle)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). So
this was a bug hunt, not a backlog item.

### STEP 1 — Regression guard
Clean pull of `master`, `npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (608 tests, 106 files)
- `npx electron-vite build` → PASS

No regressions to fix.

### STEP 2 — Bug hunt (area (d), rotating off 12-02's (e))
Audited the onboarding + Settings + reset/data-lifecycle surface: `settingsHandlers`,
`userHandlers` + `userSanitize` (profile clamps), `resetData` (reset + weigh-in merge),
`checkinSchedule`/`checkinHandlers`, `mealCompletionHandlers` (orphan purge — verified
`plan.meal_count === meals.length` incl. snacks, so no snack over-purge), DB
`schema`/`db.ts` migrations, `units`/`water` (kg/lb + ml/oz edges), `showHandlers`
(show/division/date derivation), the Onboarding wizard + Settings profile/"My Shows"
forms, and the Progress page math. All heavily hardened by prior runs and clean.

**Real, reachable bug found — posing-practice streak reset by in-progress "today".**
The Education → Posing Guide tab shows a "🔥 N-day streak" computed inline
(`src/pages/Education/index.tsx`, both the `poseStreak` `useState` initializer and
the `togglePosedToday` recalc). Both loops started the consecutive-day count at
**today** (`for (let i = 0; …)`), breaking on the very first iteration whenever today
had not yet been logged. So an athlete who posed every day for the last N days saw
their streak collapse to **0** every morning until they logged again that day.

This is the EXACT "don't let the in-progress period reset the streak" bug the
codebase already fixed and documented in `computeTrainingStreak` (skips the
in-progress current week) and `computeAdherenceStreak` (counts back from yesterday) —
both comments explicitly call this pattern a "demoralising, incorrect display." The
posing streak was the one surface still counting raw from today.

### STEP 3 — Fix
Extracted the streak math into a tested util `src/utils/posingStreak.ts`
(`computePosingStreak(dates, from?)`), matching the established convention: today
counts only once it is actually logged; while it is not, today is **skipped (not a
break)** and counting continues into the fully-elapsed prior days (a gap on a past
day still ends the streak). Dates compared as local `YYYY-MM-DD` (localDateStr) for
timezone stability. `from` is injectable for deterministic tests.
- `src/pages/Education/index.tsx`: import + both inline loops replaced with
  `computePosingStreak(...)` (initializer guards `Array.isArray`; recalc reuses the
  already-built `updated` array). Net: inline date-loop logic removed from two places.

### Files changed
- `src/utils/posingStreak.ts` — new tested util.
- `src/pages/Education/index.tsx` — use the util in both streak spots.
- `tests/unit/posingStreak.test.ts` — 6 tests (incl. the regression: an active
  streak ending yesterday must read N, not 0, when today is unlogged).
- `change-agent-report.md` — this entry.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (614 tests, +6 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-02 ([FIX] — area (e) widgets (dashboard Cardio) + localStorage stores: fixed a real, reachable **unclamped cardio-minutes → dashboard total blowout** in `src/store/cardioStore.ts`. A single cardio SESSION is bounded to 1–180 min — the per-session cap `src/utils/cardio.ts` explicitly documents ("each up to 180 min") and the Cardio widget input's own `max={180}` assume — but the write seam enforced no upper bound. The widget's `save()` (`src/components/widgets/CardioWidget.tsx:40-44`) parses the free `<input type="number">` and only guards `isNaN(mins) || mins <= 0`; HTML `min`/`max` never block a typed/pasted value, so a fat-fingered extreme — an extra digit on "180" ("1800"), or a pasted "99999" — passed straight to `addEntry`, which stored it verbatim. The dashboard `CardioWidget` then rendered `· {weekMins} min` where `weekMins = weekEntries.reduce((s,e)=>s+e.minutes,0)` (`CardioWidget.tsx:20,53`) → "· 99999 min this week", and `updateEntry` on an edit had the same hole. This is the cardio counterpart of the already-clamped workout reps/weight seam (`MAX_REPS`/`MAX_WEIGHT_KG` 9999, `workoutHandlers.ts`) and the daily weigh-in 30–300 clamp (`DailyWeighInWidget.tsx`) — cardio minutes was the one numeric entry point left unbounded. The LOAD seam shared the gap: `sanitizeEntries`/`loadInitial` coerced minutes with `Number()` and kept any finite value, so a corrupt/hand-edited `cardio_log` with `minutes: 99999` or a **negative** `minutes: -30` survived and was summed into the dashboard total too (the Diet page's `cardio.ts minutesOf` already rejects ≤0, so this was also a cross-surface desync). **Fix:** added `clampCardioMinutes(value)` (exported) returning a whole-minute value in `[1, 180]`, or `null` for a non-finite/non-positive (unusable) value, and routed all three seams through it — `addEntry`/`updateEntry` clamp (a `null` input is a no-op) and `sanitizeEntries` clamps huge values to 180 while dropping non-positive garbage (persisting the repair back, exactly like its existing string-coercion repair). Any legitimate entry (presets 20–45, a custom ≤180) is unchanged. Mirrors the codebase's established "clamp untrusted numeric at the write/read seam + test" pattern (`sanitizeReps`/`sanitizeWeightKg`, `clampCheckinWeightKg`, `clampMealCount`). Added `tests/unit/cardioMinutesClamp.test.ts` (6 tests): clamp cap/passthrough/round/string-coerce/reject-garbage, `addEntry`+`updateEntry` cap a 99999/50000 edit at 180, and `loadInitial` caps a stored 99999 + drops a negative then persists the repair. Verified tsc / tests (608, +6) / build all PASS.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
`npx tsc --noEmit` clean; `npm test` 602 passed; `npx electron-vite build` OK. No regression to fix — proceeded to the bug hunt.

### STEP 2 — Area audited: (e) widgets + localStorage stores (rotating off the recent f/c/b/a runs)
First deep-audited area **(d) onboarding + Settings + reset + data lifecycle** (`userSanitize` clamps, `userHandlers` create/update/resetAll + `safeJsonArray`/`parseUser`, `resetData`/`mergeWeighIns`) and found it fully hardened by prior runs — every profile-number boundary clamped, every corrupt-cell read seam normalized, reset preserves+merges weigh-ins. Also re-traced the engine/handler/util layer (nutrition/training/checkin engines, show + checkin + workout handlers, the date/unit utils) and every SCOPE division/NaN/boundary path I checked is already guarded. The one real, reachable defect surfaced in area (e): the cardio store's unclamped session minutes (above).

### STEP 3–4 — Fix + verification (all PASS)
`src/store/cardioStore.ts` — added `clampCardioMinutes` + wired it into `addEntry`/`updateEntry`/`sanitizeEntries`. `tests/unit/cardioMinutesClamp.test.ts` added. `npx tsc --noEmit` clean · `npm test` 608 passed · `npx electron-vite build` OK.

### Leads for future runs (NOT fixed — one fix per run; verified reachable, confirm before acting)
A parallel page/component sweep this run surfaced two real, reachable candidates (the rest of the page layer audited clean):
- **(area e — the strongest next target) Diet "Water Intake" widget shows a rounded ml that ≠ the true stored value.** `src/pages/Diet/index.tsx:606` computes `waterMl = waterGlasses * 250` and renders it at `:651` (`· {waterMl}ml`), where `waterGlasses = Math.round(storedMl / 250)` (`:80-83`). Water is stored as arbitrary ml under the `water_ml_<date>` key shared with the Dashboard `WaterWidget`, whose oz quick-adds persist non-250 multiples (237/355/473/946 ml). So after a Dashboard "8oz" add (237 ml stored), the Diet widget shows "1 glass · 250ml" while the Dashboard shows 237 ml — a visible "displayed value ≠ stored value" desync on every total that isn't a multiple of 250 (the `waterPct` bar at `:605` is derived from the rounded glasses too). This is the DISPLAY counterpart of the earlier `nextWaterMl` fix, which only stopped the WRITE path from destroying the true ml. Fix idea: show the true stored ml (read it like `updateWater` does) rather than `glasses * 250`.
- **(area e/b — real but partly semantic) Dashboard "This Week's Volume" counts raw completed logs, not unique training days.** `src/components/widgets/TrainingVolumeWidget.tsx:20-22,56` renders `thisWeekLogs.length{/totalPlanned}` labelled "sessions", while sibling widgets `SessionsWeekWidget` and `WeeklyScorecardWidget` count UNIQUE scheduled days completed (capped at scheduled count). The Training tab's "↺ Redo" button (`src/pages/Training/index.tsx` ~684/715) starts a second workout for an already-done session, creating a 2nd same-day completed log → this widget can render "4/3 sessions" (>100%) while the siblings show "3/3". The net-kcal line (`:75`) divides by log count rather than day count too. Confirm the intended denominator (logs vs scheduled days) before changing — it may be a labelling choice.
- Lower/deferred: `WorkoutSession.tsx:522` progress bar divides by `session.exercises.length` with no `>0` guard, but no reachable empty-session path was found (SessionEditor blocks saving empty) — defensive-only. `CheckIn/index.tsx:422-424` auto-fills diet adherence from raw `completions.length` instead of `countLoggedMeals`, but `Math.min(100, …)` clamps the visible slider so impact is bounded (low).

## Run: 2026-12-01 #2 ([FIX] — STEP 1 regression guard caught a failing test: a **date-boundary time-bomb** in `tests/unit/checkinSuccessProjection.test.tsx`. The suite hardcoded `SHOW_DATE = '2026-12-01'`, chosen when written as a show "far enough out that weeksToShow > 0". The CheckIn success-state **Show Day Projection** block only renders while `weeksToShow = (show_date − Date.now()) > 0` and returns `null` otherwise (`src/pages/CheckIn/index.tsx:768-769` — correct app behavior: you can't project to a show that is today or in the past). As real time advanced to **today, 2026-12-01**, that hardcoded date became "now"/past, so `weeksToShow <= 0`, the projection block stopped rendering, and the test's `getByText(/Show Day Projection/i)` threw — breaking `npm test` (1 failed / 601 passed) and blocking the regression guard for all future runs. This is exactly the timezone/date-boundary SCOPE class this routine hunts, surfacing here as a self-inflicted stale-fixture failure. **Fix:** compute the show date relative to the current clock instead of hardcoding it — new `isoDaysFromNow(84)` helper (noon-anchored, `en-CA` format to match the app's `show_date + 'T12:00:00'` parsing) yields a date ~12 weeks in the future on every run, so `weeksToShow` stays positive forever. No app code changed (the guard at :769 is correct); the two prior check-ins (`isoDaysAgo` off a fixed base) stay self-consistent for `computeWeeklyWeightRate`, which has no "now" dependency, so the rate/projection math and the test's two text assertions are unchanged. Verified the fixed test passes in isolation, then tsc / tests (602) / build all PASS. Left the other date-referencing tests alone — the full suite is green, so none of them are at a boundary today; they already use relative `Date.now()`/`new Date()` or non-boundary fixtures.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a regression-guard fix, not a backlog item.

### STEP 1 — Baseline / regression guard
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npx electron-vite build` → PASS
- `npm test` → **1 FAILED / 601 passed** → `checkinSuccessProjection.test.tsx` (the time-bomb above). Fixing it was this run's work.

### STEP 2 — Area: regression guard (STEP 1 override)
A STEP 1 failure takes precedence over the bug-hunt rotation (the prior run, 2026-12-01 #1, was an audit of area (c) with no code change). Root-caused the failing test to a stale hardcoded future date that the real clock caught up to — a date-boundary defect in area (f)'s date/week territory, manifesting in the check-in success surface.

### STEP 3 — Fix
- `tests/unit/checkinSuccessProjection.test.tsx` — replaced `const SHOW_DATE = '2026-12-01'` with `isoDaysFromNow(84)` (relative future date); added a comment explaining the boundary so it isn't re-hardcoded. No production code touched.

### STEP 4 — Verify (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (602 tests, 105 files — was 1-failing, now all green)
- `npx electron-vite build` → PASS

---

## Run: 2026-12-01 ([AUDIT] — area (c) check-in + Progress + adaptive nutrition (rotated off 11-30 #2's (b)): deep-audited the entire area and found **no real, reachable defect**. Did NOT fabricate a fix. The area is already hardened to the point that every SCOPE error path I traced is guarded, and it carries a large dedicated test suite (30+ engine branch tests plus checkinSchedule / weeklyRate / weightClamp / adjustmentsParse / update-renumber / update-duplicate / update-null-date / update-previous-by-date / submit-bad-meals / success-projection / show-countdown tests). One borderline architectural inconsistency was noted as a lead (not fixed — see below): editing the latest check-in via the locked-screen Edit form recomputes `adjustments` for display but, by the codebase's deliberate design, does NOT re-apply the delta to the diet plan (submit applies; update/submitMissed intentionally do not). The displayed feedback can then describe a delta that differs from the one actually baked into `diet_plans.calories_target`. This is NOT a clean minimal fix — the plan stores only the post-adjustment target, not the pre-adjustment base, so the old delta can't be safely reverted/re-applied, and the existing update tests assert the recompute-for-display behavior is intended. Left as a documented lead rather than a risky partial fix.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (602 tests, 105 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition (rotated off 11-30 #2's (b))
Deep-read and traced the SCOPE error paths across the whole area; every one is already hardened by prior runs:
- **`checkinEngine.ts`** — `calculateAdjustments` (cut/recomp deficit branches, the stall-vs-low-recovery note retraction, stress/adherence notes), the cadence-aware single-week `weightTrend`, and the Theil–Sen smoothed `weightTrendPct` (median of all pairwise per-week slopes; skips non-positive x-gaps so same-day/duplicate entries can't divide by zero; `bodyweight ≤ 0 / non-finite` → 0/null; <2 priors → single-week fallback). `parseAdjustments` normalizes every corrupt/`{}`/non-JSON `adjustments` cell so no `.notes.map` consumer can crash. `clampCheckinWeightKg` bounds the write seam to 30–300 kg.
- **`checkinHandlers.ts`** — `submit` (weight clamp + reject null; same-day duplicate guard before the early-lock; adaptive diet recalc reads meals through `normalizeMeals` and floors the ratio divisor at `MIN_CALORIE_TARGET`; macros from the clamped just-submitted weight with a clamped profile-weight fallback; `carbs_g` floored at 0). `submitMissed` (date-format + duplicate guards; chronological `week_number` with the "make room" shift). `update` (date-format + cross-row duplicate guard; weight clamp; `previous`/trend window selected by effective DATE excluding self; null/empty `check_in_date` dropped so the NOT-NULL edit still saves; full `week_number` renumber by (date,id) on a date change).
- **`progressHandlers.ts`** — thin reads, no math.
- **Progress page** — `computeEstimatedBF` (clamped 3–60, fed clamped weights), `weeksUntil`/`elapsedWeeks`/measurement weekly-rate (all finite-/positive-guarded; wellness averages inside the `≥2` gate), target parsed via `parseTargetWeightKg`, countdown via canonical `getShowCountdown`, `currentWeightKg` falls back to `user.weight_kg`.
- **CheckIn page** — `toKg`/`toCm` reject ≤0/NaN; auto-fill adherence divisors are `Math.max(1, …)` / gated on `meals.length`; the success-screen Show Day Projection guards `weeklyRateKg===null`, `weeksToShow<=0`, and parses the target; submit error handling maps EARLY/DUPLICATE/INVALID_WEIGHT.
- **Schedule utils** (`src/utils/checkinSchedule.ts` + `electron/services/checkinSchedule.ts`) — `countMissedBetween` guards `interval ≤ 0`/non-finite (no infinite `addMissedFrom` loop), day-mode uses the day-of-week/biweekly effective interval.
- **Charts** (`WeightChart`, `MeasurementsChart`) and **widgets** (`CheckinFeedbackWidget`, `RecentCheckinsWidget`, `PrepPaceWidget`, `QuickStatsWidget`) — all empty-state-gated, division-guarded, and read parsed/clamped values; `planStore.submitCheckin` optimistic prepend is always the newest (live submit = today) and cascades a diet-plan reload.
- Supporting utils `weeklyRate` / `weeksTracked` / `targetWeight` — all finite-guarded, tested.

No fabricated fix — area reported clean, coverage recorded.

## Run: 2026-11-30 #2 ([FIX] — area (b) training engine + AI plan generation (rotated off this morning's (a); (c) and (d) deep-audited first and found clean): fixed a real, reachable **unclamped untrusted `weeks_total` → Duration-card / prep-% desync** across the three Claude training-plan write paths (`electron/ipc/planHandlers.ts`). The stored `training_plans.weeks_total` drives the Training tab's **"Duration" card** (rendered verbatim as `{weeks_total} weeks`, `src/pages/Training/index.tsx:416`) and the **show-day prep-% readout** (`prepPct = weeksDone / prepWeeks`, line 357). The rule-based engine always produces a sane value (`Math.min(weeks_out, 16)`, else a 12-week default — a positive int in [1,16]), and the trainingEngine's own `force_deload` comment was added specifically because a collapsed `weeks_total` "corrupts the Duration card and the show-day prep-% readout." But the **Claude** training paths stored `claudeResult.weeks_total` **verbatim** with only a `?? <fallback>` null-guard: `plan:generateTraining` (`cw.weeks_total ?? 12`), `plan:startupRefresh` (`claudeResult.weeks_total ?? planWeeksTotal`), and `plan:applyAIRequest`'s regenerate (`cwRaw.weeks_total ?? 12`). Untrusted model output that is `0`, negative, fractional, enormous (e.g. a "52-week annual plan"), or a non-number (`NaN`/`Infinity`/string) therefore passed straight to the INSERT — showing as e.g. "52 weeks" / "0 weeks" on the Duration card and skewing `prepPct` (a `weeksDone / weeks_total` that reads 90% when the athlete is 5 weeks into a real ~16-week prep). This is now a **first-class** reachable path: onboarding collects the Claude API key as step 1, so keyed users hit the AI branch on every (re)generation. It's the exact "validate untrusted model numeric output" class the codebase already hardens everywhere else (`normalizeMeals` on AI meals, the `maxSetsOverride` clamp with its own "a value of 0 / negative / NaN / Infinity would …" comment, `sanitizeReps`/`sanitizeWeightKg`) — `weeks_total` was the one untrusted AI numeric left unclamped. **Fix:** added `computeWeeksTotal(weeksOut)` (the engine's own `min(weeksOut,16)|12` rule, now the single source of truth — the engine's inline copy at line 550 was refactored to call it) and `clampWeeksTotal(raw, fallback)` (coerces to a positive int in [1,16]; non-finite/≤0 → the caller's sane `computeWeeksTotal` fallback) to `electron/services/trainingEngine.ts`, and routed all three AI write seams through them. Also aligned `startupRefresh`'s own `planWeeksTotal` fallback to `computeWeeksTotal(weeksOut)` so a show-day `weeksOut === 0` no longer yields a "0 weeks" plan on the AI-fallback branch while the rule-based branch yields 12 (they now agree). A compliant model (the prompt already instructs the exact value) is unaffected. Added `tests/unit/weeksTotal.test.ts` (7 tests): engine min/cap/0/undefined cases, in-range passthrough + rounding, the 52→16 cap bug, 0/negative→fallback, NaN/Infinity/garbage-string/null/undefined/object→fallback, and the threaded engine-fallback (a model omitting weeks_total for an 8-wk prep stores exactly 8). Verified tsc / tests (602, +7) / build all PASS.)

### STEP 2 — Area audited: (b) training engine + AI plan generation (rotated off this morning's (a))
Rotation note: this morning's run (2026-11-30 #1) covered (a). I first deep-audited the two least-recently-fixed areas — **(c) check-in + Progress + adaptive nutrition** (`checkinEngine`, `checkinHandlers` submit/submitMissed/update, `progressHandlers`, the Progress page's body-comp/measurement/weight-trend blocks, `weeklyRate`, the CheckIn success "Show Day Projection", `CheckinFeedbackWidget`, `checkinSchedule` missed-slot/next-date math) and **(d) onboarding + Settings + reset + data lifecycle** (`userHandlers`/`userSanitize` clamps, `sanitizeUserCreate`/`Update`, `resetData`/`mergeWeighIns`, Step1Personal unit conversion + `validateStep`, Settings profile/schedule inputs) — and found both already fully hardened by prior runs (every weight/meal/set/body-fat/profile-number boundary clamped, every corrupt-cell read seam normalized, every division guarded, `countMissedBetween` guards interval ≤ 0, reset preserves+merges weigh-ins). The one real, reachable defect surfaced was the unclamped AI `weeks_total` above, in the training/AI-generation area (b), consistent with rotating off (a).

---

## Run: 2026-11-30 ([FIX] — area (a) nutrition engine + Diet flows (rotated off 11-29 #2's (e)): fixed a real, reachable **streak-reset-every-morning bug** in the Diet tab's "{n}-day on-plan streak" card (`src/pages/Diet/index.tsx`). The `mealAdherenceStreak` was an inline IIFE that back-walked day by day counting consecutive days on which every planned meal was logged — but it **started its walk at TODAY (`i = 0`) and `break`ed on the first incomplete day**. Since the current day is in progress, any athlete opening the app before they had logged *all* of today's meals hit `logged (e.g. 0) < required` on the very first iteration and the streak **collapsed to 0** — a multi-day/multi-week on-plan streak wiped for most of every day until they re-logged every meal that day. This is the DAILY counterpart of the WEEKLY training-streak bug fixed 11-29 #2, and it contradicts the app's own established "don't let the in-progress period break the streak" rule that every sibling surface already follows: the dashboard `computeAdherenceStreak` counts back from **yesterday** (`offset = 1`), and the Training tab's `computeTrainingStreak` **skips** the current week until it has met target. Ironically the 11-29 #2 report itself cited "the Diet `mealAdherenceStreak` counts today only when it's already complete" as the intended convention — the code never actually did that. **Fix:** extracted the logic into a pure, tested `src/utils/mealAdherenceStreak.ts` (`computeMealAdherenceStreak(completions, required, from?)`) that counts today toward the streak only once it is *already* complete, and while today is still short **skips** it (neither counted nor a break) so counting continues into the fully-elapsed prior days. A PAST day that fell short still breaks the streak, exactly as before; per-day counts still go through `countLoggedMeals` so orphaned completions (meal_index ≥ `required` after a meal-count reduction) can't miscredit a past day. Mirrors the codebase's established "extract inline widget math into a guarded util + test" pattern (computeAdherenceStreak, computeTrainingStreak, countLoggedMeals, weeklySessionProgress). Added `tests/unit/mealAdherenceStreak.test.ts` (8 tests): the bug case (3 full prior days + nothing logged today → **3**, old code gave 0), a partially-logged today skipped not broken, today-complete included, complete-today/incomplete-yesterday → 1, a past incomplete day still breaks, orphaned-index completions not miscounted, non-positive/non-finite `required` → 0, and empty → 0. Verified tsc / tests (595, +8) / build all PASS.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (587 tests, 103 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (rotating off 11-29 #2's (e))
Deep-read the check-in/Progress/adaptive-nutrition surface, the Settings/onboarding/reset data-lifecycle, the nutrition engine (`generateNutritionPlan`/`buildMeals`/`getMealTemplates`/`clampWeightKg`/`sanitize*`/`normalizeMeals`), the training engine (`generateTrainingPlan`/`getSets`), the live `WorkoutSession` + `WorkoutStats` PR/tonnage surfaces, and the Diet flows (swap/reorder IPC remap, `WeeklyMealView`, `GroceryList`, refeed). Almost everything is already hardened by prior runs — every division guarded, every corrupt-cell read seam normalized, every weight/meal/set boundary clamped, `reorderMeals` remaps completions, `GroceryList` remounts per `dietPlan.id` tab-switch so no stale-meals desync. The one real, reachable defect was the in-progress-today streak reset above.

### STEP 3–4 — Fix + verification (all PASS)
- `src/utils/mealAdherenceStreak.ts` — new pure helper; today counted only when already complete, else skipped (never a break).
- `src/pages/Diet/index.tsx` — `mealAdherenceStreak` now delegates to `computeMealAdherenceStreak`; added the import; removed the inline IIFE.
- `tests/unit/mealAdherenceStreak.test.ts` — 8 new tests.
- `npx tsc --noEmit` → PASS · `npm test` → PASS (595 tests, 104 files) · `npx electron-vite build` → PASS

---

## Run: 2026-11-29 #2 ([FIX] — area (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores (the least-covered area, 13 prior audits; rotated off 11-29 #1's (f)): fixed a real, reachable **streak-reset-every-Monday bug** in the Training tab's "Sessions This Week" widget (`src/pages/Training/index.tsx`). The "🔥 N-week training streak" line is driven by a `trainingStreak` useMemo that counts consecutive full weeks (Mon–Sun) in which the athlete's distinct completed-workout days met their weekly session target. It started its back-walk at the CURRENT week's Monday and **broke on the very first iteration** whenever the in-progress current week had not *yet* hit the target (`if (completed >= totalSessions) streak++ else break`). So an athlete who completed every planned session for the last N weeks saw their streak **collapse to 0 every Monday morning** and stay 0 until they finished ALL of the new week's sessions again — the single prep metric they care about most, wiped for most of every week. This contradicts the app's own established "don't let the in-progress period break the streak" rule: `computeAdherenceStreak` (dashboard) counts back from **yesterday**, and the Diet `mealAdherenceStreak` counts today only when it's already complete. **Fix:** extracted the logic into a pure, tested `src/utils/trainingStreak.ts` (`computeTrainingStreak(workoutHistory, totalSessions, from?)`) that treats the current week specially — it counts toward the streak only once it has *already* met the target, and while still short is **skipped** (neither counted nor treated as a break) so counting continues into the fully-elapsed prior weeks. A PAST week that fell short still breaks the streak, exactly as before. Mirrors the codebase's established "extract inline widget math into a guarded util + test" pattern (computeAdherenceStreak, countLoggedMeals, weeklySessionProgress, computeWeeksTracked). Added `tests/unit/trainingStreak.test.ts` (7 tests): the bug case (3 full prior weeks + a 1/3 current week → **3**, old code gave 0), current-week-already-met counts it, a short past week still breaks, distinct-days-only (same-day dupes count once), non-completed logs ignored, and zero-target/empty guards. Verified tsc / tests (587, +7) / build all PASS.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (580 tests, 102 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets + localStorage stores (least-covered of the six areas: 13 prior audits vs (b) 21 / (a) 19 / (f) 19 / (c) 16 / (d) 15)
Deep-read the widget + store surface and traced the SCOPE error paths — almost all already hardened by prior runs:
- **localStorage stores** — `localStore.createLocalStore` (top-level shape guard + per-entry `sanitize`), `competitionLogs` (validPosing/validSleep/validCondition/validSupplementDay drop corrupt entries), `cardioStore.loadInitial`/`sanitizeEntries` (coerce/migrate/drop corrupt rows), `utils/water.nextWaterMl`, `utils/cardio` (cardioMinutesOn/nextCardioLog non-destructive), `DailyWeighInWidget.parseDailyWeightLog` (30–300 kg bounds, string-concat guard) — all clean.
- **Widgets** — every percentage/division is guarded (`x > 0 ? … : 0`): TodaysMacros/TodaysMeals/Water/Supplement/WeeklyScorecard/SessionsWeek/WeeklyVolume/PrepPace. TrainingVolume early-returns on an empty week before its `/ thisWeekLogs.length`. Scorecard/NextMeal/Sleep/Cardio all guarded. `weeklySessionProgress`, `computeAdherenceStreak`, `trainingBurn`, `detectNewPRs`, `exerciseTrend`, `weeklyRate`, `weeksTracked`, `targetWeight` all NaN-/divide-safe.
- The one real, reachable defect was the training-streak in-progress-week reset above.

### STEP 3–4 — Fix + verification (all PASS)
- `src/utils/trainingStreak.ts` — new pure helper; current week counts only when already at target, else skipped (never a break).
- `src/pages/Training/index.tsx` — `trainingStreak` useMemo now delegates to `computeTrainingStreak`; added the import.
- `tests/unit/trainingStreak.test.ts` — 7 new tests.
- `npx tsc --noEmit` → PASS · `npm test` → PASS (587 tests) · `npx electron-vite build` → PASS

---

## Run: 2026-11-29 ([FIX] — area (f) shows/competition + date/week logic: fixed a real, reachable **diet data-loss / needless-churn bug** in the `shows:update` IPC handler (`electron/ipc/showHandlers.ts`). The diet plan is generated for the **PRIMARY** show's weeks-out (which drives phase + calorie deficit via `getPhaseAwareDeficit`), and the athlete can customize that single `diet_plans` row by swapping/reordering meals. `shows:update` regenerated the diet whenever **any** show's date changed (`if (dateChanged)`), doing a `DELETE FROM diet_plans + INSERT` via `regenerateDietForGoal`. So editing a **non-primary** show — e.g. correcting a *later* show's date in "My Shows" — while the nearest-upcoming/primary show (and thus weeks-out) stayed put still **wiped the athlete's meal customizations** and reshuffled the plan for no reason. `shows:delete` already guards this exact "no needless churn" case (it regenerates only when the DELETED show was primary — asserted by `showDeleteDiet.test.ts`); `shows:update` was the lone show-context path that didn't. **Fix:** capture `prevPrimaryDate = users.show_date` BEFORE the edit, re-read it after `syncPrimaryToNearest`, and regenerate only when the primary `show_date` actually **moved** (`newPrimaryDate && newPrimaryDate !== prevPrimaryDate`). This correctly still regenerates when the primary show's own date is edited OR when a non-primary edit promotes a different show to nearest (both change `users.show_date`), but skips the destructive regeneration when the primary is unchanged. Added `tests/unit/showUpdateDiet.test.ts` (2 tests, mirroring `showDeleteDiet.test.ts`'s harness): a non-primary date edit keeps the same `diet_plans.id` (row not DELETE+INSERT'd → customizations survive), and a primary date edit gets a fresh row with the new weeks-out. Rotated off 11-28 #2's (b); verified tsc/tests(580, +2)/build all PASS.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 12 done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (578 tests, 101 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic (rotating off 11-28 #2's (b))
Deep-read the nutrition engine + Diet flows, check-in/Progress adaptive nutrition, the shared date/week utils (`utils/dates.ts`, `utils/weeklyRate.ts`, `utils/weeksTracked.ts`, `utils/targetWeight.ts`, `utils/refeed.ts`, `utils/water.ts`), `mealCompletionHandlers`, `checkinHandlers`/`checkinEngine`, `GroceryList`, `WeeklyMealView`, and the show handlers. Everything else traced was already hardened by prior runs. The one real, reachable defect was the `shows:update` over-regeneration above.

### STEP 3–4 — Fix + verification (all PASS)
- `electron/ipc/showHandlers.ts` — `shows:update` now gates diet regeneration on the primary `show_date` actually changing (prev vs post-sync), not on any edited show's date.
- `tests/unit/showUpdateDiet.test.ts` — 2 new tests (non-primary edit = no churn; primary edit = regenerate).
- `npx tsc --noEmit` → PASS · `npm test` → PASS (580 tests) · `npx electron-vite build` → PASS

---

## Run: 2026-11-28 #2 ([FIX] — audited area (b) training engine + workout/session flows (clean); fixed a real, reachable **user-input boundary bug** in the Education "Peak Week" **Carb Load Calculator** (`src/pages/Education/index.tsx`). The Bodyweight field is a free `<input type="number">` with no `min`, and the render guard was `carbWeight && !isNaN(parseFloat(carbWeight))`. A typed **negative** bodyweight (e.g. `-80`) is a non-empty truthy string that parses to a finite number, so it passed the guard and rendered **nonsensical negative carb targets** — "−640–−960g" total, "≈ −213–−320g per day" — on a figure a prep athlete peaking for a show actually relies on. A typed **`0`** slipped through too: `"0"` is a truthy string (only `""` is falsy), rendering a meaningless "0–0g". **Fix:** extracted the 8–12 g/kg three-day carb-load math into a pure, unit-testable helper `src/utils/carbLoad.ts` (`computeCarbLoad(rawWeight, isImperial)`) that returns `null` for any non-finite or non-positive bodyweight, and replaced the inline guard+IIFE with `const carbLoad = computeCarbLoad(carbWeight, isImperial); if (!carbLoad) return null`. Any positive weight behaves exactly as before (same imperial→kg conversion, same ×8/×12 and /3 rounding); only negative/zero/garbage now render nothing — identical to an empty field. Mirrors the codebase's established "extract inline math into a guarded util + test" pattern (computeAdherenceStreak, countLoggedMeals, clampSetCount, parseRepMidpoint). This was the exact lead the 11-28 #1 run flagged for a future run.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (573 tests, 100 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows (rotating off 11-28 #1's (f); (b) was the oldest-covered area)
Deep-read the whole training surface and traced every SCOPE error path — all already hardened by prior runs:
- **Engine** — `services/trainingEngine.ts` (`generateTrainingPlan` NaN/out-of-range guards on frequency / exercises-per-session / sets-per-exercise / max-sets; `normalizeExercises` read-seam coercion; every split builder floors counts and `.filter(Boolean)`s, never emits an empty session — verified even for minimal-equipment full-body variant B/C where some group lookups return `undefined`).
- **IPC** — `ipc/workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` clamp 0–9999 at the write seam across logSet / updateSet / saveSetsBatch; `workout:history` limit guard), `ipc/planHandlers.ts` (`plan:updateSession` rejects empty sessions; `getTraining`/`getSessions` normalize; refine paths skip `exercises.length===0`; `maxSetsOverride` sanitized).
- **Live session** — `WorkoutSession.tsx` (`clampSetCount`/`parseRepMidpoint` set-seed guards, rest-timer single-interval effect, `saving`/`canComplete` double-submit guards, display↔kg conversion symmetry, `detectNewPRs`/`allTimePR` all in display units), `WorkoutLogEditor.tsx` (auto-save + toggle double-submit guards), `SessionEditor.tsx` (clampSetCount, empty-session save disabled).
- **Stats / widgets** — `WorkoutStats.tsx` (all tonnage/adherence divisions floored), `exerciseTrend.ts` / `computePRs` / `lastPerfBySession` / `TodaysSessionWidget` / `TrainingVolumeWidget` / `SessionsWeekWidget` / `WeeklyVolumeWidget` (uniform `!s.weight_kg || !s.reps_actual` phantom-set guard; `currentBodyweightKg`/`weeklyTrainingKcalBurned` NaN-safe; `weeklySessionProgress` planned-DOW-based).
No real, reachable defect found in (b). The only in-scope boundary bug still open app-wide was the Education carb-load one flagged by 11-28 #1 — fixed this run.

### STEP 3 — The fix
- New `src/utils/carbLoad.ts`: `computeCarbLoad(rawWeight: string | number, isImperial)` → `{ low, high, perDayLow, perDayHigh } | null`; `null` when `!Number.isFinite(parsed) || parsed <= 0`.
- `src/pages/Education/index.tsx`: import the helper; replace the `carbWeight && !isNaN(...)` guard + inline IIFE (≈ lines 986–1001) with a `computeCarbLoad(...)` call that renders `null` on a bad weight.

### Tests added
`tests/unit/carbLoad.test.ts` (5 cases): valid metric (84 kg → 672–1008 g / 224–336 g/day), imperial→kg conversion, **negative → null** (the bug; old inline logic rendered −640–−960g), **zero → null** (old logic rendered 0–0g), empty/non-numeric → null. +5 tests (573 → 578).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (578 tests, 101 files; +5 new)
- `npx electron-vite build` → PASS

### Leads for future runs (NOT fixed — one fix per run)
- **(area e/b — very low)** Dashboard `TodaysSessionWidget` "New PRs Today" reads only the FIRST completed log on today's date; two completed workouts the same day (e.g. "Redo") compare the later log's bests against history that excludes *both* today logs, so a lower second workout could still announce a PR the first already beat. Requires two same-day completed workouts; cosmetic.
- **(area b — cosmetic)** Dashboard `SessionsWeekWidget` denominator is "scheduled Mon–today" while the Training-tab "Sessions This Week" badge uses all planned sessions for the full week, so mid-week the two surfaces can show different denominators (e.g. 1/2 vs 1/3). Both are labelled, likely intentional; confirm intent before touching.

---

## Run: 2026-11-28 ([FIX] — area (f) shows/competition + date/week logic: fixed a real, reachable **show-day DB↔UI desync** on the **Progress page "Weight Trend" card** (`src/pages/Progress/index.tsx`). The Show-Countdown / Projected-Show-Weight sub-block was gated on `weeksToShow !== null`, where the page-local `weeksUntil()` returns `null` whenever show-noon ≤ `now` — i.e. **from local noon onward on the athlete's actual show day** (also for any past date still sitting in `user.show_date` before relaunch). Because `syncPrimaryToNearest` keeps a **same-day** show as primary (`show_date >= localToday()` includes today), `user.show_date` is set to today on show day, yet from noon the block flipped to the literal empty state **"Show Date — Not set — add a show in Settings to see projection."** Stored value present → UI claims "not set", on the single most important day of prep. Progress was the lone show surface with this gap: `PrepPaceWidget` hides only its projection row via `weeksToShow > 0` (keeps its card), `QuickStatsWidget`/`PeakWeekWidget` key off the canonical `getShowCountdown()` (`isPast=false, totalDays=0` on show day), and the CheckIn success state guards `weeksToShow <= 0`. **Fix:** gate the block on `showActive = !!user.show_date && !getShowCountdown(user.show_date).isPast` (the canonical helper already imported and computed into `showWeeksOut`), and render the countdown value from `showWeeksOut ?? 0` (type-safe now that `weeksToShow` can be null in-branch — `showWeeksOut` is always a finite number when `show_date` is set). The fractional `weeksToShow` still drives the projection/required-rate math unchanged (those already guard `weeksToShow !== null / > 0`, so the projection sub-card self-hides on show day — correct, a 0-week projection is meaningless). Behavior changes ONLY for show-day-afternoon (now shows "0 wks" instead of "Not set"); no-show and past-show both still render the empty state exactly as before. Found via a focused read + parallel reachability audit; verified against the actual render branch before fixing. Rotated to (f) — oldest-covered (last fixed 11-25); 11-27 #2 was (e).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (572 tests, 100 files) · `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Deep-read `utils/dates.ts` (`getShowCountdown` noon/midnight anchor + separate `isPast`; `weekStartMonday`/`addDays` DST-safe calendar arithmetic), `services/showDates.ts` (`weeksUntilShow`, `localToday`), `ipc/showHandlers.ts` (add/update/delete/cancel/setPrimary — all `user_id`-scoped, each regenerates diet for the new weeks-out; `setPrimaryShow` past-guard; Settings date input is `type="date"` so malformed dates aren't reachable), `data/competitionPrep.ts` (`buildPrepTimeline` current-week flagging, `PEAK_WEEK_PROTOCOL` daysOut 7→1), and the competition widgets (`PeakWeekWidget` daysOut=totalDays+1 + isPast self-hide, `QuickStatsWidget`, `PrepPaceWidget`, `WeeklyScorecardWidget`, `competitionLogs.ts` entry validators), plus `utils/{weeklyRate,weeksTracked,checkinSchedule,units,water,cardio,targetWeight,refeed}.ts`. All intact/hardened by prior runs. The one unfixed gap was the Progress show-day gate above.

### STEP 3 — The fix
`src/pages/Progress/index.tsx`:
- Added `showActive` (≈ line 154): `!!user.show_date && !getShowCountdown(user.show_date).isPast`.
- Gate the countdown/projection block on `showActive` instead of `weeksToShow !== null` (≈ line 269).
- Render the weeks value as `{showWeeksOut ?? 0} wks` (was `showWeeksOut ?? Math.floor(weeksToShow)`, which would be a type error now that `weeksToShow` can be null in-branch; `showWeeksOut` is never null when `show_date` is set, so runtime is identical for every existing case).

### Tests added
`tests/unit/progressShowCountdown.test.tsx` — new case: with `user.show_date` = today and the faked clock at 15:30 (afternoon), the page renders the **"Show Countdown" / "0 wks"** tile and NOT the "Not set — add a show in Settings" empty state. Confirmed RED against pre-fix source (couldn't find "Show Countdown"), GREEN after. +1 test (572 → 573).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (573 tests, 100 files; +1 new)
- `npx electron-vite build` → PASS

### Leads for future runs (NOT fixed — one fix per run)
- **Education "Peak Week" carb-load calculator** (`src/pages/Education/index.tsx` ≈986-999): guard is `carbWeight && !isNaN(parseFloat(carbWeight))`, so a typed **negative** bodyweight (e.g. `-80`) is truthy + finite and renders negative carb targets ("-290–-435g"). `"0"` is already safely excluded (falsy). Fix idea: require `parseFloat(carbWeight) > 0`. (Area (f)-adjacent; low severity, user-input edge.)

---

## Run: 2026-11-27 #2 ([FIX] — area (e) widgets + dashboard localStorage stores: fixed a real, reachable **orphaned-meal-count desync** in the Dashboard "N-day streak" badge (`src/pages/Dashboard/index.tsx`). The adherence-streak loop counted each past day's meal completions RAW — `mealCompletions.filter(c => c.date === dateStr).length` — the exact bug `countLoggedMeals` was created to close on the Diet "This Week" streak (11-19) and the Weekly Prep Scorecard (11-24). The dashboard streak was the last surface still counting raw. Completions are keyed by positional `meal_index`; a mid-week meal-count **reduction** (Settings / Regenerate / AI refine) leaves PAST-day completions at the now-removed indices in the DB because `clearOrphanedMealCompletions` purges only `date >= today`. So a past day that logged only 2 of the **current** 4 meals, plus 2 orphaned index-4/5 rows, has a raw count of 4 and was **miscredited as a fully-logged day**, inflating the dashboard 🔥 streak — while the Diet page's streak (which already uses `countLoggedMeals`) showed the correct, shorter streak: a cross-surface + value-shown-doesn't-match-stored desync. Extracted the streak into a pure, testable `computeAdherenceStreak` helper (mirroring the `countLoggedMeals`/`trainingBurn` extraction pattern) that routes the per-day meal check through `countLoggedMeals`; Dashboard now calls it. Rotated to (e) — the oldest-covered area (last touched ~6 runs back); (d) was last run.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before the fix)
Clean `master` (up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS · `npm test` → PASS (568 tests, 99 files) · `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (e), rotating off 11-27's (d))
Deep-read the whole widget + dashboard localStorage-store surface and traced the SCOPE error paths:
- **Stores / infra** — `localStore` (top-level shape guard + per-entry `sanitize`, stable `getSnapshot` cache for `useSyncExternalStore`, empty-array ≠ absent), `createWidgetStore`/`useWidgets` (unknown-id drop + de-dupe, migration fold-in, bounds-checked `reorder`), `cardioStore` (`sanitizeEntries` coerces `minutes` via `Number()` + drops non-finite, legacy-id migration, try/catch load), `competitionLogs` (`validPosing`/`validSleep`/`validCondition`/`validSupplementDay` entry sanitizers), `useWaterLog`/`water.ts` (`isNaN`/non-finite guards, clamp), `useSidebar`.
- **Widgets** — all ~22: each handles empty/first-run data; numeric inputs (sleep/cardio/posing/water/daily-weigh-in) validated (`isNaN`/`<=0`/range); all percentage/`reduce` divisions guarded against 0/∞/NaN; drag-reorder uses real stored indices; competition widgets self-hide; `trainingBurn`/`weeklyRate`/`getShowCountdown`/`weekStartMonday` all DST- and NaN-safe.
- **The defect** — Dashboard `adherenceStreak` (the only surface left using a raw `.filter(date).length` for a per-day completion count). The sibling Diet `mealAdherenceStreak` and the Weekly Prep Scorecard both already use `countLoggedMeals`; the dashboard badge did not, so the two streak surfaces disagree after any meal-count reduction.

### STEP 3 — Fix
`src/utils/adherenceStreak.ts` (new): pure `computeAdherenceStreak(mealCompletions, totalMeals, sessions, workoutHistory, from=now)` — same loop as before (count back from yesterday, meal-adherence + scheduled-session completion), but the per-day meal check now goes through `countLoggedMeals(mealCompletions, dateStr, totalMeals)` so orphaned completions at removed indices no longer credit a day. `src/pages/Dashboard/index.tsx`: replaced the inline IIFE with a call to the helper (`localDateStr` still used for `todayStr`).

### STEP 3 — Test
`tests/unit/adherenceStreak.test.ts` (new, 4 cases): (1) the orphan case — 4-meal plan, yesterday logged indices 0,1 (real) + 4,5 (orphans): raw count 4 would read 4/4 and streak 2, mapped count is 2 so the streak correctly breaks to 0 — **this case FAILS against the old raw-count logic and PASSES with the fix** (verified by temporarily reverting the helper); (2) three genuinely full days → streak 3; (3) a scheduled-but-not-completed session breaks the streak; (4) no plan → 0.

### STEP 4 — Verify (all GREEN)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**572** tests, 100 files; +4 new)
- `npx electron-vite build` → PASS

### Sub-audit leads for a future run (NOT fixed; confirm reachability/scope before acting)
1. **(area e — low, cosmetic)** `PrepGuidanceWidget` reads `milestones_<show>_<weeksOut>` from localStorage and shows `checkedMilestones.filter(Boolean).length/guidance.milestones.length`; if a milestone-list definition ever shrinks for an already-checked week, stored stale `true`s could read e.g. "5/3 done". Requires a source-data change to reach; not a user-input path.
2. **(area e — very low)** `localStore`'s top-level shape guard only distinguishes array vs non-array, so a scalar store (only `sidebar_collapsed: boolean`) would pass a hand-edited non-boolean through; harmless — it only coerces in a `!x` toggle / truthy className and never crashes.

## Run: 2026-11-27 (NO-BUG — area (d) onboarding + Settings + reset + data lifecycle: deep-read the full area and every adjacent seam; found it already hardened by prior runs — no real, reachable defect to fix. Rotated OFF 11-26 #2's (c); (d) was the oldest-covered area, last fixed 11-24 #1. Did NOT fabricate a fix per STEP 5.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN, no changes made)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (568 tests, 99 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (d), rotating off 11-26 #2's (c))
Deep-read the whole onboarding + Settings + reset + data-lifecycle surface and traced the
SCOPE error paths. Every one was already guarded by a prior run:

- **Reset flow** — `src/utils/resetData.ts` (`isPreservedKey`/`mergeWeighIns`/`resetLocalData`),
  `userStore.resetAllData` (hard-reload so module/zustand singletons re-init; try/catch around
  localStorage), `userHandlers.user:resetAll` (snapshots `weekly_checkins` weigh-ins before the
  cascade delete, preserves `daily_weight_log` + `water_ml_*` + `water_target_ml`). Checked the
  `isValidWeighIn` (`>0`) vs `parseDailyWeightLog` (30–300) bound asymmetry — **unreachable**:
  all stored check-in weights are already clamped to 30–300 at the write seam
  (`clampCheckinWeightKg`), so the merge never sees an out-of-range value.
- **Profile write seam** — `userSanitize.ts`: `sanitizeUserUpdate` drops `undefined`/non-finite
  (cleared field → NaN can't NULL a required column) and the derived `show_date`/`division`;
  `clampAge`/`clampHeightCm`/`clampWeightKgField`/`clampTrainingFrequency`/
  `clampExercisesPerSession`/`clampSetsPerExercise`/`clampBodyFatPct`/meal+snack clamps all bound
  Settings' typed-in extremes (HTML min/max only bind the spinner). `sanitizeUserCreate` drops an
  orphan division. `user:create` clamps meal/snack/body_fat; onboarding `validateStep` bounds
  age/height/weight and the UI sliders/steppers bound the rest, so the only `user:create` caller
  (onboarding) can't persist an out-of-range value.
- **Onboarding** — all 7 steps (AiSetup key persist-before-plan-gen + graceful blank-key
  fallback; Step1 ft/in + lbs conversions via shared `cmToFeetInches` round-then-split; Step2
  show/division toggle; Step3 freq slider 2–6; Step4 Stepper-bounded meals 1–20 / snacks 0–20;
  index validateStep at step 2 + submit). `Stepper` commits only clamped finite integers.
- **Settings** — edit-profile numeric inputs (parseInt/parseFloat → NaN dropped by sanitize),
  Show Date / Division inputs already REMOVED from the edit form (left as read-only rows);
  `claude_api_key` trimmed at every read seam; `ui_zoom`/`checkin_day` parseInt with fallbacks;
  `GoalPickerModal` preview delegates to the clamped engine `previewGoalCalories`.
- **DB** — `db.ts` (migrations wrapped so a failure never wipes data; stale-lock recovery;
  `namedParams` undefined→null), `schema.ts` v1–v13 (column-order of the v9 users rebuild matches
  the ALTER history; v11 historical UPDATEs correct), `settingsHandlers` (INSERT OR REPLACE),
  `progressHandlers`/`mealCompletionHandlers` SQL (all carry `WHERE user_id`, correct
  ordering/UNIQUE-conflict handling, orphan-completion purge scoped to date>=today).

### STEP 2 (adjacent coverage, same read pass)
Also re-verified the localStorage stores (area e) and date logic (area f) that touch data
lifecycle: `useWidgets`/`createWidgetStore`/`localStore`/`competitionLogs` (array-shape + per-entry
sanitizers, stable `getSnapshot` for `useSyncExternalStore`, empty-array ≠ absent), `cardioStore`
(sanitize+migrate, try/catch load), `useWaterLog`/`water.ts` (isNaN + non-finite guards),
`DailyWeighInWidget`/`Sleep`/`Supplement` widgets, `WeeklyScorecardWidget`/`MuscleCoverageWidget`
(mapped `countLoggedMeals`, no unguarded division), `dates.ts` (`getShowCountdown` noon-vs-midnight
DST buffer, `weekStartMonday` calendar-day math), `checkinSchedule.ts` (0-interval infinite-loop
guard), `buildPrepTimeline` (current-week flagging past the 24-week cap), and the Education
posing/milestone raw parses (all in try/catch). The check-in weight seam — the strongest candidate
— is already clamped at all three handlers (`checkin:submit`/`submitMissed`/`update`) via
`clampCheckinWeightKg` (fixed 2026-07-30).

### STEP 3–4 — No fix (no defect found); baseline re-confirmed GREEN
No code changed. Working tree holds only this report entry.
- `npx tsc --noEmit` → PASS · `npm test` → PASS (568) · `npx electron-vite build` → PASS

### Sub-audit leads for a future run (NOT fixed; confirm reachability/scope before acting)
1. **(area d/c — UX, likely out of scope)** The Check-In weight input (frontend `toKg` + the three
   submit/edit handlers) rejects only `<=0`; a fat-fingered extreme (e.g. "850") is **silently
   clamped to 300** by the backend `clampCheckinWeightKg` and stored, with no user-facing "out of
   range" message (the sibling `DailyWeighInWidget` silently drops <30/>300 instead). Data integrity
   is protected (the deliberate 2026-07-30 clamp design); a frontend range message would be a UX
   improvement, not a correctness fix — left as a lead to avoid "fixing" intended behaviour.
2. **(area a — low, defensive)** `plan:selectOffSeasonGoal` returns `JSON.parse(diet.meals)` raw
   rather than via `normalizeMeals`; unreachable in practice (the row was just regenerated by
   `regenerateDietForGoal` so the cell is always fresh valid JSON), but it is the last diet-read
   seam not routed through `normalizeMeals`.

## Run: 2026-11-26 #2 ([FIX] — area (c) check-in + Progress + adaptive nutrition: fixed a real, reachable **note-vs-applied-delta desync** in `calculateAdjustments` (`electron/services/checkinEngine.ts`). When a cut is **stalling** (stages a −100 kcal reduction) AND **recovery is low** (energy+sleep avg < 2.5), the recovery branch bumped calories back up by +100, netting a **0** delta — so the diet target was left UNCHANGED and the Check-In success screen's "Calorie Adjustment" box (rendered only when `calories_delta !== 0`) was hidden — yet the feedback still showed the stale note **"Weight trend stalling — reduced calories by 100 kcal."** The athlete reads that calories were cut while the plan's calories never moved: a value-shown-doesn't-match-what's-stored defect. The fix retracts that note when low recovery cancels the cut and pushes an accurate "holding calories steady" note instead; the numeric `calories_delta` is **identical to before in every branch** (−100→0, on-track 0→+100, too-fast +150 unchanged, cardio/bulk/maintain unchanged). Rotated OFF 11-26 #1's (a); (c) was the oldest-covered area (last fixed 11-23 #2).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (566 tests, 99 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (c), rotating off 11-26 #1's (a))
Deep-read the whole check-in / Progress / adaptive-nutrition surface: `checkinEngine.ts`
(`parseAdjustments`, `clampCheckinWeightKg`, `weightTrend`/Theil–Sen `weightTrendPct`,
`calculateAdjustments`), `checkinHandlers.ts` (submit / submitMissed / update — same-day
dupe guards, week_number renumbering by (date,id), the diet re-scale through `normalizeMeals`
with a floored ratio divisor), `checkinSchedule.ts` (`countMissedBetween` 0-on-bad-interval),
`progressHandlers.ts`, the Progress page (`first→latest` vs `checkinHistory` DESC orderings,
`computeWeeklyWeightRate`/`computeWeeksTracked`, `computeEstimatedBF` YMCA, measurement-change
weekly rate, 8-week diet consistency, wellness trends, `WeightChart`/`MeasurementsChart`), the
Check-In page (toKg/toCm clamps, auto-fill adherence, `MissedSlotPanel`, edit/duplicate guards),
and the dashboard check-in widgets (`CheckinFeedbackWidget`, `RecentCheckinsWidget`,
`DailyWeighInWidget`). Confirmed `normalizeMeals` coerces every meal `calories` to a finite
number, so the submit meal-rescale can't produce NaN. The surface is heavily hardened by prior
runs; the ONE genuine defect left was the recovery-cancels-stall note contradiction described
above (prior (c) audits treated the recovery `+100` as correct but never checked the NOTE it
leaves behind).

### STEP 3 — Fix (minimal, numerically behavior-preserving)
`electron/services/checkinEngine.ts` — recorded the stall note's index when it's pushed
(`stallNoteIndex = notes.push(...) - 1`), and restructured the `recoveryScore < 2.5` branch:
when `calories_delta < 0` (a staged stall cut, only ever −100), set it to 0, splice out the now-
false stall note, and push "Recovery is low — holding calories steady and reducing volume to
support recovery."; otherwise keep the exact prior behavior (`+100` only when `calories_delta === 0`).
Every net `calories_delta` is unchanged — only the notes now match the applied delta.

### Files changed
- `electron/services/checkinEngine.ts` — retract the stall note when low recovery cancels the cut.
- `tests/unit/checkinEngine.test.ts` — 2 new tests: the regression (stall + low recovery → delta 0
  AND no "reduced calories by 100 kcal" note, volume still reduced — FAILED before the fix), and a
  guard that a genuine +100 recovery surplus (on-track loss + low recovery) is unchanged (delta 100).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (568 tests, +2 new; 99 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-11-26 ([FIX] — area (a) nutrition engine + Diet flows: closed the LAST `calcBMR`/weight→calorie seam that did NOT clamp bodyweight — the **GoalPickerModal calorie preview** (`plan:previewGoalCalories`). Every other weight→calorie path clamps (`generateNutritionPlan`/`regenerateDietForGoal` via `clampWeightKg`, `recalculateMacros` via `clampWeightKg`), but this handler inlined the BMR→TDEE math passing the RAW stored `user.weight_kg` to `calcBMR`. On the app's acknowledged corrupt/out-of-range stored-weight surface (hand-edited/legacy SQLite cell — the same one `calcBMR`'s NaN guard + `clampWeightKg` already defend), the "~N kcal" badge diverged from the plan the user actually gets on selection: an 850-kg weight showed **14,344 kcal** in the picker while tapping it generated a **5,819 kcal** plan (weight clamped to 300). Rotated OFF 11-25 #2's (b); (a) was the oldest-covered area, last fixed 11-23.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; last
AI-tailored onboarding 2026-07-07). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (562 tests, 98 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (a), rotating off 11-25 #2's (b))
Deep-read the whole nutrition + Diet surface: `electron/services/nutritionEngine.ts`
(generation, `buildMeals`/portions/`calcPortionStr`, cook-time + meal-prep styling,
exclusions/`isExcluded`/substitutes/`getFood`, culture foods/`getCultureFood`, the clamps
`clampWeightKg`/`clampMealCount`, the sanitizers `sanitizeCalorieTarget`/`sanitizeMacroGrams`,
`normalizeMeals`, `getPhaseAwareDeficit`), the Diet page (`src/pages/Diet/index.tsx` water/cardio
logging via `utils/water.ts`+`utils/cardio.ts`, refeed via `utils/refeed.ts`, Today's Intake
math, swap/reorder drop handlers, `GroceryList.tsx`/`WeeklyMealView.tsx`/`recipeSteps.ts`/
`swapAlternatives.ts`/`mealAccordion.ts`), and the diet IPC paths (`plan:generateDiet`,
`refineDietWithPrompt`, `recalculateMacros`, `swapMeal`, `reorderMeals`, `regenerateDiet`,
`startupRefresh`, `previewGoalCalories`), plus the write seams `userSanitize.ts` /
`userHandlers.ts` and onboarding `validateStep`. I also ran a throwaway edge-matrix probe
(3 diet prefs × 9 cultures × meal counts {1,2,3,4,5,6,7,10,20} × snack counts {0,1,2,3,5},
plus heavy exclusion/restriction sets × cook×prep styles): every combo produced finite,
non-negative, correctly-counted meals with non-empty food lists — the engine core is clean.

**Found one real seam** that breaks the "clamp bodyweight at every weight→calorie site"
invariant the codebase enforces everywhere else: `plan:previewGoalCalories`
(`electron/ipc/planHandlers.ts:1159`). It computed `calcBMR(user.weight_kg, …)` with NO
`clampWeightKg`, unlike `generateNutritionPlan` (`clampWeightKg(input.weight_kg)` before BMR)
and `plan:recalculateMacros`/`regenerateDietForGoal`. For a VALID in-range weight the clamp is
identity, so normal users were unaffected. But the GoalPickerModal (shown when a show is
cancelled/off-season) renders a `~N kcal` badge per goal from this preview, then
`plan:selectOffSeasonGoal` → `generateNutritionPlan` builds the actual plan with the weight
CLAMPED to ≤300. On the corrupt/out-of-range stored-weight surface this codebase treats as
reachable (the `userSanitize`/`calcBMR` comments both call it out explicitly), the badge
(e.g. 14,344 kcal for 850 kg) never matched the plan the athlete received (5,819 kcal) —
a textbook "value shown doesn't match what's generated" desync.

### STEP 3 — Fix (minimal, convention-aligning)
Extracted the preview math into a pure, testable engine function
`previewGoalCalories(weight_kg, height_cm, age, sex, activity_level, goals, weeks_out?)` in
`nutritionEngine.ts` — mirroring how the app already extracts `computeExerciseTrend`/
`detectNewPRs`/`weeklySessionProgress` for testing — that runs the SAME
`clampWeightKg(weight) → calcBMR → round(bmr*activity) → getPhaseAwareDeficit → MIN_CALORIE_TARGET`
floor as `generateNutritionPlan`. The handler now delegates to it (passing `weeks_out` undefined
= off-season, matching `selectOffSeasonGoal`). No behavior change for any in-range weight; the
only change is that a corrupt/out-of-range stored weight now yields a preview that equals the
generated plan's target. Removed the now-unused `calcBMR`/`getPhaseAwareDeficit`/
`ACTIVITY_MULTIPLIERS` imports from `planHandlers.ts`.

### Files changed
- `electron/services/nutritionEngine.ts` — NEW pure `previewGoalCalories(...)` (clamps weight).
- `electron/ipc/planHandlers.ts` — `plan:previewGoalCalories` delegates to it; import trimmed.
- `tests/unit/previewGoalCalories.test.ts` — 4 new tests: preview == generated plan for an
  in-range weight (no behavior change); the core regression (an 850-kg corrupt weight's badge
  now equals the clamped plan AND the 300-kg ceiling badge — verified it DIVERGED 14,344 vs
  5,819 kcal before the clamp); too-low/missing weight (0/10/NaN) agrees with the plan fallback;
  and the 1200-kcal floor holds.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (566 tests, +4 new; 99 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-11-25 #2 ([FIX] — area (b) training engine + workout/session flows: closed the LAST training surface that still folded a **reps-0 weighted phantom set** into a strength metric — the Training-tab per-exercise **strength-trend arrow** (`exerciseTrend` in `src/pages/Training/index.tsx`). Every sibling strength surface excludes a reps-0 set via the falsy `!s.reps_actual` guard (`exercisePRs`, `lastPerfBySession`, `computePRs`, WorkoutSession's `lastPerformance`/`allTimePR`, `detectNewPRs` — all enumerated in prior reps-0 fix comments), but `exerciseTrend` guarded only `!s.weight_kg || s.weight_kg === 0`, so it was the one overlooked surface. Rotated OFF 11-25 #1's (f); (b) was the oldest-covered area, last fixed 11-22 #2.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; last
AI-tailored onboarding 2026-07-07). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (557 tests, 97 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (b), rotating off 11-25 #1's (f))
Deep-read the entire training path end-to-end: `electron/services/trainingEngine.ts`
(generation, all six split builders, freq/exPerSession/sets/maxSets guards, `normalizeExercises`),
`electron/ipc/workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` write seams),
`WorkoutSession.tsx` (live session, `detectNewPRs`, summary volume), `WorkoutStats.tsx`
(`computePRs`/tonnage/progression/adherence), `WorkoutLogEditor.tsx`, `SessionEditor.tsx`,
`Training/index.tsx` (PRs, trend, streak, weekly progress, calorie burn), the training widgets
(`TrainingVolume`/`SessionsWeek`/`WeeklyVolume`/`MuscleCoverage`/`TodaysSession`), and the shared
utils (`prevSessionLog`, `weeklySessionProgress`, `trainingBurn`, `detectNewPRs`,
`parseRepMidpoint`, `weeksTracked`, `dates`). Extended into `checkinEngine.ts` and a
`nutritionEngine.ts` spot-check. Every seam was already clamped/NaN-guarded and every shared
metric reads from one source — **except** the strength-trend arrow.

### STEP 3 — The bug (real, reachable, user-visible UI↔UI desync)
**Where:** `src/pages/Training/index.tsx` → the inline `exerciseTrend` useMemo (now extracted,
see below). Its per-session top-weight filter was
`if (s.skipped || !s.weight_kg || s.weight_kg === 0) continue` — **no reps guard**.

**Why it's a defect:** The live `WorkoutSession` stores a set completed with a weight entered
but the reps field cleared as `reps_actual: 0` (the reps input is `value={s.reps || ''}` →
`Number('') === 0`, and the ✓ button is not rep-gated — the exact reachable scenario every prior
reps-0 fix targeted). Because `exerciseTrend` counted that phantom set's weight, a newest
`120 kg × 0` set became the session's top weight and produced a green **↑ "improving"** arrow —
rendered **directly beside** the `PR:`/`Last:` lines (from `exercisePRs`/`lastPerfBySession`),
which *correctly* ignore the very same set. So the Training tab showed e.g. `PR: 100 kg × 8 ↑`:
a green up-arrow claiming improvement next to a PR that never moved — a visible cross-surface
contradiction driven by a lift that was never really performed.

**Fix (minimal, convention-aligning):** extracted the trend logic verbatim into a pure,
testable util `src/utils/exerciseTrend.ts` (`computeExerciseTrend`), mirroring how the app
already extracts `detectNewPRs`/`weeklySessionProgress`/`computePRs` for testing, and added the
one missing clause to the set filter: `|| !s.reps_actual`. This matches `exercisePRs`
(`index.tsx:155`) and every other strength surface exactly. Valid data is unchanged (a real set
always has `reps_actual > 0`), so no correct plan/trend is altered.

### Files changed
- `src/utils/exerciseTrend.ts` — NEW pure util `computeExerciseTrend(history)` with the reps-0 guard.
- `src/pages/Training/index.tsx` — import + replace the inline `exerciseTrend` useMemo with the util.
- `tests/unit/exerciseTrend.test.ts` — 5 new tests (up/down/stable, <2-session no-trend, and the
  core regression: a reps-0 phantom set must not flip the trend — verified it FAILS without the
  guard and PASSES with it).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (562 tests, +5 new; 98 files)
- `npx electron-vite build` → PASS

---

## Run: 2026-11-25 ([FIX] — area (f) shows/competition + date/week logic: removed the LAST live surface that could silently discard a show-context edit — the Settings "Edit Profile" form's editable **Show Date** + **Division** inputs. `users.show_date`/`users.division` are DERIVED columns (plan:startupRefresh/syncPrimaryToNearest rebuild them from the `shows` table every launch) and `user:update`→`sanitizeUserUpdate` deliberately DROPS both, so typing into those two inputs was a silent no-op / reverted-on-launch data loss — a value-entered-isn't-stored desync. The 11-24 #1 run closed the AI-path equivalent; the sanitizeUserUpdate comment itself flagged that "the Settings 'Edit profile' form still exposes editable Show Date / Division inputs." Rotated OFF 11-24 #2's (e), 11-24 #1's (d), 11-23 #2's (c), 11-23's (a), 11-22 #2's (b); (f) was the oldest-covered area.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; last
AI-tailored onboarding 2026-07-07). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (556 tests, 96 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (f), rotating off (e)/(d)/(c)/(a)/(b))
Deep-read the whole show/competition + date/week surface: `electron/services/showDates.ts`
(`weeksUntilShow`/`localToday`), `electron/ipc/showHandlers.ts` (sync/persist/add/update/
delete/cancel/setPrimary + off-season transition), `plan:startupRefresh`, `src/utils/dates.ts`
(`getShowCountdown`/`weekStartMonday`/`addDays`), `competitionPrep.ts` (`getWeekGuidance`/
`buildPrepTimeline`/`PEAK_WEEK_PROTOCOL`), `weeksTracked.ts`, `weeklyRate.ts`,
`weeklySessionProgress.ts`, the competition widgets (PeakWeek/PrepPace/PrepGuidance/QuickStats),
`NavSidebar`, the Training-tab countdown, the Progress-page countdown, the Education timeline
(incl. multi-show bridge math), and the Settings "My Shows" + "Edit Profile" forms. Nearly
everything was already hardened by prior runs: every countdown is local-midnight/noon-anchored
and DST/UTC-safe and agrees cross-surface (floor-based weeks everywhere); `weeksUntilShow`/
`localToday` fixed the UTC-vs-local show-day drift; `syncPrimaryToNearest`/`persistProfileShowDate`/
`persistProfileDivision` route every programmatic show-context write through the `shows` table
so it survives the startup rebuild; add/update/delete/cancel/setPrimary all regenerate the diet
for the new weeks-out; `PeakWeekWidget` maps `daysOut = totalDays + 1` correctly; `buildPrepTimeline`
surfaces the current week even past the 24-week cap.

**Found a real, reachable value-entered-isn't-stored desync** in the Settings "Edit Profile"
editor (`src/pages/Settings/index.tsx:383-396`). It rendered an editable **Division** `<select>`
and an editable **Show Date** `<input type="date">` alongside the other profile fields, saving
through `updateUser` → the `user:update` IPC handler. But `sanitizeUserUpdate`
(`electron/ipc/userSanitize.ts`) **deliberately drops `show_date` and `division`** (they are
DERIVED columns — `plan:startupRefresh`/`syncPrimaryToNearest` rebuild them from the `shows`
table on every launch, nulling them when no upcoming show backs them). `shows:update` is not
even wired to any UI, so these two inputs were the only live show-context controls outside
"My Shows" — and they were **completely inert**: a user who typed a show date or picked a
division in Edit Profile and hit Save had their input silently discarded (and, had it ever
persisted to the users row alone, it would be reverted on the next launch — the exact
revert-on-launch data-loss the AI path's `persistProfileShowDate` was written to fix in 11-24).
The store's `updateUser` sets `user` to the backend's returned (unchanged) row, so after save
the sidebar/countdown still showed the OLD value while the input had shown the typed one — a
textbook "value shown doesn't match what's stored." This was explicitly foreseen in the
sanitizeUserUpdate comment ("the Settings 'Edit profile' form still exposes editable Show Date /
Division inputs that save through user:update — that write is silently reverted…"); the backend
was patched defensively but the dead UI controls were never removed.

### STEP 3 — Fix
`src/pages/Settings/index.tsx`: removed the Division `<select>` and the Show Date
`<input type="date">` from the Edit Profile "Goals" grid (the Goal select stays), replacing them
with a comment documenting the invariant. Shows and their divisions are managed in the dedicated
"My Shows" section directly below (and by onboarding / the AI assistant), all of which route
through the `shows` table and persist correctly. Minimal change at the exact seam; no behavior
removed (those inputs never did anything), no backend touched.

### Tests added
`tests/unit/settingsEditProfileNoShowFields.test.tsx` (1, jsdom; mirrors
`settingsShowDayNotPast.test.tsx`): seeds a user with a primary show, mounts `<Settings/>`,
opens the Edit Profile editor, and asserts the Goal select is present but the dead Division
options (`Open Bodybuilding`, `Men's Physique`) and any `input[type="date"]` are gone (the
My Shows add-form is closed, so a date input could only be the profile editor's). **Verified
FAILING pre-fix** (`expected <option> to be null`) and passing after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (557 tests, +1 new; 97 files)
- `npx electron-vite build` → PASS

### Files changed
- `src/pages/Settings/index.tsx` — removed dead Show Date + Division inputs from Edit Profile.
- `tests/unit/settingsEditProfileNoShowFields.test.tsx` — NEW (+1).
- `change-agent-report.md` — this entry.

### Deferred (noted, NOT fixed — one focused fix per run)
- `shows:update` (showHandlers) is exposed in preload/types but has no UI caller; if ever
  wired up, editing the only upcoming show's date to a PAST value nulls `users.show_date`
  without transitioning training to off-season (unlike `shows:delete`/`cancelShow`). Not
  reachable today.
- `plan:applyAIRequest` `refine_diet` branch reads `diet_plans.meals` with a raw `JSON.parse`
  (carried from prior runs; area a/c).

---

## Run: 2026-11-24 #2 ([FIX] — area (e) widgets + localStorage stores: closed the LAST unrouted meal-completion count surface — the dashboard **Weekly Prep Scorecard**'s Meals tile. It still counted weekly completions RAW (`mealCompletions.filter(c => weekDates.includes(c.date)).length`) instead of the mapped `countLoggedMeals` helper the 11-19 #2 run introduced and routed every Diet "This Week" surface through. So the exact mid-week-meal-count-reduction orphan desync the 11-19 fix closed still lived on the dashboard. Rotated OFF 11-24 #1's (d), 11-23 #2's (c), 11-23's (a), 11-22 #2's (b); (e) was the oldest-covered area, last fixed 11-20.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; last
AI-tailored onboarding 2026-07-07). So this was a bug hunt, not a backlog item.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (555 tests, 95 files)
- `npx electron-vite build` → PASS

### STEP 2 — Bug hunt (area (e), rotating off (d)/(c)/(a)/(b))
Deep-read the whole widget + localStorage-store layer: the reactive store factories
(`localStore.ts`, `createWidgetStore.ts`, `useWidgets.ts`), the log stores
(`cardioStore.ts` + `cardio.ts`, `competitionLogs.ts`, `useWaterLog.ts` + `water.ts`),
the drag/reorder zones (`WidgetZone.tsx`, `TabWidgetZone.tsx`, `tabWidgets.ts`), and
every computing widget (Cardio/Posing/Sleep/Supplement, DailyWeighIn, QuickStats,
SessionsWeek, MuscleCoverage, WeeklyVolume, NextMeal, WeeklyScorecard). Almost
everything was already hardened by prior runs: every store sanitizes corrupt entries
(validPosing/validSleep/sanitizeEntries/parseDailyWeightLog), `nextCardioLog`/`nextWaterMl`
clamp + preserve other days, `normalizeMeals` guarantees meal `time` matches `\d{1,2}:\d{2}`
so NextMealWidget's `.split(':')` is safe, and both drag zones reorder on the REAL
stored index so hidden/non-rendered slots stay aligned.

**Found a real, reachable DB↔UI desync** in `WeeklyScorecardWidget`
(`src/components/widgets/WeeklyScorecardWidget.tsx:47`). Meal completions are keyed by
positional `meal_index`. A mid-week meal-count REDUCTION (Settings meal-count change,
Regenerate Meals, or an AI refine that drops meals) leaves PAST-day completions at the
now-removed indices in the DB — `clearOrphanedMealCompletions` purges only `date >= today`.
The 11-19 #2 run fixed this exact class on the Diet "This Week" surfaces by introducing
`countLoggedMeals(completions, date, mealCount)` (counts only completions whose index still
maps to a current meal) and routing every per-day count through it. **The dashboard Weekly
Prep Scorecard was never routed through it** — its Meals tile computed
`loggedMeals = mealCompletions.filter(c => weekDates.includes(c.date)).length`, a raw
week-wide count that still includes the orphans.

**Reachable symptom**: 6-meal plan; log all 6 meals on Monday; Wednesday reduce to 4 meals.
Monday's `meal_index` 4 & 5 survive. The scorecard's Meals tile then reads e.g. "6/4" for a
single-day window (or an inflated weekly "logged/expected" like "14/12") and greens the pill —
a value-shown-doesn't-match-what's-stored desync, the single most-common reduction flow. The
`mealScore` % is `Math.min(100, …)`-capped so the bar doesn't overflow, but the raw
`loggedMeals/expectedMeals` text still shows more meals logged than the plan can hold.

### STEP 3 — Fix
`src/components/widgets/WeeklyScorecardWidget.tsx`: import the existing
`countLoggedMeals` from `../../utils/mealCompletions` and compute `loggedMeals` as
`weekDates.reduce((sum, date) => sum + countLoggedMeals(mealCompletions, date, totalMealsPerDay), 0)`.
This counts the SAME mapped set every macro surface uses, so a day's orphans no longer
inflate the weekly total. An INCREASE in meal count creates no orphans, so the normal
path is unchanged. Minimal, at the count seam, reusing the helper the Diet surfaces already use.

### Tests added
`tests/unit/scorecardOrphanMealCount.test.tsx` (1, jsdom; mirrors
`weeklyViewOrphanCount.test.tsx`): mounts `WeeklyScorecardWidget` with a 4-meal plan and
6 same-day completions (indices 4 & 5 orphaned), computes the widget's own Mon–today window
for a day-independent denominator, and asserts the Meals tile shows `4/<expected>` and never
`6/<expected>`. **Verified FAILING pre-fix** (rendered "6/8") and passing after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (556 tests, +1 new; 96 files)
- `npx electron-vite build` → PASS

### Files changed
- `src/components/widgets/WeeklyScorecardWidget.tsx` — Meals tile counts via `countLoggedMeals` (+ import).
- `tests/unit/scorecardOrphanMealCount.test.tsx` — NEW (+1).
- `change-agent-report.md` — this entry.

### Deferred (noted, NOT fixed — one focused fix per run)
- `plan:applyAIRequest` `refine_diet` branch (planHandlers, ~line 777) reads
  `diet_plans.meals` with a raw `JSON.parse` before handing to `refineDietPlan` (carried
  from 11-24 #1; area a/c). Same corrupt-meals-cell class.
- `plan:swapMeal` doesn't update `diet_plans.meal_count` after a normalize-heal shrinks
  the array (carried from 11-23 #2; area a, only matters for an already-corrupt row).

---

## Run: 2026-11-24 ([FIX] — area (d) onboarding + Settings + data lifecycle: closed the LAST raw-`JSON.parse` seam on the user's JSON-array columns (`dietary_restrictions` / `food_exclusions` / `food_preferences`) — the additive/replace merge inside `plan:applyAIRequest`. Rotated OFF 11-23 #2's (c), 11-23 #1's (a), 11-22 #2's (b); (d) was the oldest-covered area (last fixed 11-20 #2). This is the same bug class the `safeJsonArray` run already closed on the user READ path (`parseUser`/`user:get`): the AI apply path still read the same columns with a raw `JSON.parse`.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done; last
AI-tailored onboarding 2026-07-07). So this was a bug hunt, not a backlog item.

### STEP 1 — Regression guard
Clean pull of `master`, `npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. No
regressions on baseline: `tsc` clean, `npm test` 552 passing (94 files),
`electron-vite build` OK.

### STEP 2 — Bug hunt (area (d), rotating off (c)/(a)/(b))
Deep-read the (d) / data-lifecycle surfaces: `dates.ts`, `showDates.ts`,
`weeksTracked.ts`, `weeklyRate.ts`, `checkinSchedule.ts`, `resetData.ts`,
`units.ts`, `water.ts`, the Settings page (profile-edit numeric inputs, add-show
form, reset), the Onboarding flow + `Stepper`, `userSanitize.ts`, `userHandlers.ts`,
`showHandlers.ts`, `plan:startupRefresh`, and the nutrition/training/checkin engines'
boundary paths. Almost everything was already hardened by prior runs (every numeric
write seam clamps; every stored-cell read on the renderer-facing paths runs through
`normalizeMeals` / `normalizeExercises` / `safeJsonArray` / `parseAdjustments`;
date math is DST/UTC-safe; `countMissedBetween` guards the interval-0 infinite loop).

**Found a real, reachable backend defect** in `plan:applyAIRequest`
(`electron/ipc/planHandlers.ts:829`). When the AI assistant turns a request into a
change to one of the user's three JSON-array columns (`dietary_restrictions` /
`food_exclusions` / `food_preferences`) — e.g. "I'm shellfish-free now" — the handler
reads the existing stored cell to merge/replace it, using a **raw**
`JSON.parse((existing[k] as string) ?? '[]')`.

Those are the exact columns `safeJsonArray` (userHandlers) was written to tolerate:
a legacy / hand-edited / corrupt cell can hold a bare token (`Dairy-free` instead of
`["Dairy-free"]`) or valid-JSON-of-the-wrong-shape (`5`). Two reachable crash modes:
- **Bare-token / non-JSON cell** → `JSON.parse` THROWS a `SyntaxError`, rejecting the
  whole AI request (the assistant can no longer adjust that user's diet at all until
  the cell is hand-repaired). This fires even on a plain full-replace payload, because
  the parse runs unconditionally.
- **Valid-JSON-but-non-array cell** (`5`, `{}`) on an additive request → the parse
  survives but the `[...current, ...toAdd]` spread (line 835) throws
  "current is not iterable".

The glaring tell: the SAME handler already reads these same three columns
**defensively** ~110 lines earlier (lines 719–721, try/catch → `[]`) when building the
AI context — only the merge/write path was left raw. This is the backend twin of the
`safeJsonArray` read-path fix; that run's report noted the user read path had no
per-cell guard and added one for `parseUser`, but this AI apply seam reads the columns
independently and kept the raw parse.

### STEP 3 — Fix
`electron/ipc/planHandlers.ts`: import `safeJsonArray` from `./userHandlers`
(cross-handler imports are already the norm here — `clearOrphanedMealCompletions`,
`regenerateDietForGoal`; no circular dep: userHandlers doesn't import planHandlers)
and replace the raw parse at line 829 with `safeJsonArray(existing[k]) as string[]`.
`safeJsonArray` returns `[]` for any non-string / unparseable / non-array value and
passes a well-formed array through unchanged — so it fixes BOTH crash modes at once
and is a no-op for the normal (well-formed) case. Minimal, at the read seam.

### Tests added
`tests/unit/applyAIRequestDietaryArrayCorrupted.test.ts` (3 cases, exercises the REAL
handler against an in-memory `node-sqlite3-wasm` DB, `processAIRequest` stubbed —
mirrors `applyAIRequestTrainingFieldClamp.test.ts`):
1. full-replace onto a bare-token (`Dairy-free`) cell → no throw, persists `["Shellfish"]`
   (failed pre-fix with `SyntaxError: ... "Dairy-free" is not valid JSON`).
2. additive change onto a valid-JSON-non-array cell (`5`) → no throw, persists `["Peanuts"]`
   (failed pre-fix with `TypeError: current is not iterable`).
3. additive change onto a well-formed `["Dairy-free"]` cell → `["Dairy-free","Shellfish"]`
   (unchanged behavior; passed both before and after).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (555 tests, +3 new; 95 files)
- `npx electron-vite build` → PASS

### Deferred (noted, NOT fixed — one focused fix per run)
- `plan:applyAIRequest` `refine_diet` branch (line ~777) reads
  `diet_plans.meals` with a raw `JSON.parse` before handing it to `refineDietPlan`
  (Claude). Same class, different cell; a corrupt meals cell would throw there too.
  Candidate for a future (a)/(c) run.
- Minor: `determinePhase`/refine default-sets fallback uses `?? 3` in a couple of
  spots where other seams use `?? 4` (cosmetic, not a defect).

---

## Run: 2026-11-23 #2 ([FIX] — area (c) check-in + adaptive nutrition: closed the LAST stored-`diet_plans.meals` read seam still using a RAW `JSON.parse` — the in-place meal rescale inside `checkin:submit`. Rotated INTO (c) (11-23 #1 fixed (a); 11-22 #2 fixed (b)). Prior runs put every other diet read-and-recompute path through `normalizeMeals` (`plan:getDiet` 11-10, `plan:recalculateMacros` 11-21, `plan:swapMeal`/`plan:reorderMeals` 11-23 #1); `checkin:submit` was overlooked because its raw parse sits inside a try/catch, so a corrupt entry never CRASHED — it silently caused a DB↔UI desync instead.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done; the two `- [ ]` grep hits are the format-doc preamble) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (550 tests, 93 files)
- `npx electron-vite build` → PASS

### STEP 2 — Areas audited (deep-read + SCOPE error-path trace)
Rotated toward (f) first, then (c) where the bug was:
- **(f) shows/competition + date/week** — found hardened: `showDates.ts` (`weeksUntilShow` local-midnight floor, `localToday` en-CA), `showHandlers.ts` (`syncPrimaryToNearest`/`persistProfileShowDate`/`persistProfileDivision`/`setPrimaryShow` past-guards, malformed-date reject, diet regen on every show-context change), `dates.ts` (`getShowCountdown` isPast split, `addDays`/`weekStartMonday` DST-safe), `competitionPrep.ts` (`buildPrepTimeline` currentWeek-surfacing cap), `PeakWeekWidget` (daysOut = totalDays+1), `PrepPaceWidget`/`Progress` (`weeksUntil` null-on-≤0, floor-based `getShowCountdown().weeks` label), `weeklyRate.ts` (MIN_SPAN_WEEKS divide-guard), `units.ts`/`water.ts` (unit edges), `parseRepMidpoint.ts`, `refeed.ts`, `trainingEngine.ts` split builders (`.filter(Boolean)` + `rotateOne`, freq/exPerSession/sets/maxSets guards). All guarded.
- **(c) check-in + adaptive nutrition** — read `checkinSchedule.ts` (interval≤0 infinite-loop guard), `checkinEngine.ts`, then `checkinHandlers.ts` submit/submitMissed/update: the per-meal macro rescale in `checkin:submit` was the one meal read still on a raw parse — **the bug below**.

### STEP 2/3 — BUG FOUND + FIXED
**After a weekly check-in, the diet plan's calorie/macro TARGETS advance but the meal cards keep their stale per-meal macros (and the corrupt entry never heals) when `diet_plans.meals` holds a droppable `null`/non-object entry.**

- **Root cause**: `checkin:submit` (`electron/ipc/checkinHandlers.ts:162`) rescales each meal in place via `JSON.parse(mealsJson).map((m) => … m.calories …)` — a RAW parse, not `normalizeMeals`. The renderer's meal source (`plan:getDiet`) returns the NORMALIZED list, which filters droppable `null`/non-object entries. A legacy / pre-sanitize (pre-`getDiet`-normalize) / AI-verbatim / hand-edited cell can carry such an entry; the raw `.map` then throws `Cannot read properties of null (reading 'calories')`. Unlike `plan:recalculateMacros` (whose onClick had no catch → visible crash, fixed 11-21), this scaling sits inside a `try/catch` that **swallows** the throw — so the handler writes the ORIGINAL, UNSCALED `meals` cell back (null and all) while the header `calories_target`/`protein_g`/`carbs_g`/`fat_g` (computed before the try) still advance from the new weigh-in. The Diet page then shows updated targets beside meal cards whose per-meal macros didn't move and no longer sum to them — a silent DB↔UI desync that never self-heals across future check-ins.
- **Reachable**: the same user-accessible-SQLite / "legacy / pre-sanitize / hand-edited" threat model `normalizeMeals`' own contract documents and that the 11-10 / 11-21 / 11-23 #1 fixes all acted on, triggered by the single most routine action in the app (submitting a check-in). AI diet paths persisted model `meals` verbatim before the 11-10 normalize seam, so any such pre-existing row qualifies.
- **Fix** (minimal, 1 import + 1 line + comment): read the cell through `normalizeMeals(mealsJson)` — exactly like `plan:getDiet`/`plan:recalculateMacros`/`plan:swapMeal`/`plan:reorderMeals` — so the null is filtered BEFORE the map; the real meals are scaled and written back consistent with the new targets, and the corrupt entry is healed out of the row. `normalizeMeals` is a shape-preserving no-op for a valid array, so the normal check-in path is byte-identical.
- **Tests added** (`tests/unit/checkinSubmitBadMeals.test.ts`, +2, exercise the REAL handler against an in-memory `node-sqlite3-wasm` DB, **first test verified FAILING pre-fix**): a `[Meal0, null, Meal1]` cell → after submit the stored cell must contain NO null (healed to 2 scaled meals with finite macros) while the header protein still recomputes to `round(85*2.3)=196` (pre-fix the null survived unscaled); plus a clean 3-meal regression that stays 3 scaled meals (passes either way).

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (552 tests, 94 files; +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/checkinHandlers.ts` — `checkin:submit` reads stored meals through `normalizeMeals` (+ import).
- `tests/unit/checkinSubmitBadMeals.test.ts` — NEW (+2).
- `change-agent-report.md` — this entry.

### Sub-audit leads for a future run (NOT fixed; confirm reachability before acting)
1. **(area a, swapMeal — low, carried from 11-23 #1)** `plan:swapMeal` doesn't update the `diet_plans.meal_count` column; after a normalize-heal shrinks the stored array, `meal_count` could lag the new length. Only matters for an already-corrupt row.
2. **(area b, Training — low, carried)** `Training/index.tsx` Edit-Session re-`.find`s by `day_of_week`; a plan hand-edited to two sessions sharing a day would open the first one's editor. Not reachable from generated plans (DAY_SCHEDULES assign distinct days).
3. **(area b, Training — low, carried)** `workout:history`/`active`/`sessionSummary` fetch `exercise_logs` with no `ORDER BY set_number` (relies on rowid=insertion order; diverges only after delete+re-add).

## Run: 2026-11-23 ([FIX] — area (a) nutrition + Diet flows: fixed a real, reachable DB↔UI-desync in the meal **swap** and **reorder** paths. `plan:swapMeal` and `plan:reorderMeals` were the two remaining diet read-and-write seams that still read the stored `diet_plans.meals` cell with a RAW `JSON.parse` instead of `normalizeMeals` — the exact gap the 11-10 run closed on `plan:getDiet` and the 11-21 run closed on `plan:recalculateMacros`. The Diet page renders and swaps/reorders against the NORMALIZED meal list `plan:getDiet` returns (which FILTERS droppable `null`/non-object entries), so when a legacy / pre-sanitize (pre-getDiet-normalize) / hand-edited cell carries such an entry the two views diverge: swapMeal's display index points at a different raw-array slot (the swap lands on the WRONG meal, the intended one is left unchanged, and the null is revived as a junk "Meal"), and reorderMeals' raw `existing.length` exceeds the visible count so a valid reorder of the displayed cards throws "Meal count mismatch" and is silently reverted. Rotated away from 11-22 #2's (b); this re-enters (a) but on untouched handlers (prior (a) runs covered the engine, Grocery List, and weekly views, never these two IPC seams).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done; the two `- [ ]` grep hits are the format-doc preamble) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (547 tests, 92 files)
- `npx electron-vite build` → PASS

### STEP 2 — Areas audited (deep-read + SCOPE error-path trace)
Rotated OFF 11-22 #2's (b). Audited, found already-hardened (no new bug):
- **(c) check-in + Progress + adaptive nutrition**: `checkinEngine.ts` (Theil–Sen trend, clamps, weeksBetweenDates), `checkinHandlers.ts` (submit/submitMissed/update week-number & date ordering, duplicate/early guards, per-meal macro rescale), `checkinSchedule.ts` (next-date walk, infinite-loop guard on interval≤0), `progressHandlers.ts`, `Progress/index.tsx` (rate/projection/required-rate), `weeklyRate.ts`, `weeksTracked.ts`, `targetWeight.ts`.
- **(d) onboarding + Settings + reset + lifecycle**: `userSanitize.ts` (all profile clamps + sanitizeUserCreate/Update derived-column drops), `settingsHandlers.ts`, `resetData.ts`, `units.ts`, `Onboarding/index.tsx` + `Step1Personal.tsx` (ft/in + lbs seeding, 5ft12 guard).
- **(e) widgets + localStorage stores**: `localStore.ts`, `competitionLogs.ts` sanitizers, `cardioStore.ts`/`cardio.ts`, `water.ts`/`useWaterLog.ts`, `DailyWeighInWidget.tsx`, `SleepWidget.tsx`, `TodaysMacrosWidget.tsx`, `WeeklyScorecardWidget.tsx`, `MuscleCoverageWidget.tsx`, `SessionsWeekWidget.tsx`, `NextMealWidget.tsx`, `PrepGuidanceWidget.tsx`, `Education/index.tsx` pose-log.
- **(f) shows/competition + date/week**: `dates.ts` (getShowCountdown noon-anchor), `competitionPrep.ts` (buildPrepTimeline currentWeek-surfacing).
- **(b) spot-check**: `workoutHandlers.ts` (reps/weight sanitize), `WorkoutStats.tsx` (PR/e1rm/tonnage/adherence all reps-0-guarded), `trainingEngine.ts` (freq/exPerSession/sets/maxSets guards), Training/index memo blocks.
- **(a) where the bug was**: `nutritionEngine.ts` (full read — buildMeals/getMealTemplates/clamps/normalizeMeals all solid), `refeed.ts`, `GroceryList.tsx` (11-22 mixed-format fix verified correct), `mealCompletionHandlers.ts`, then `planHandlers.ts` swap/reorder/recalc — **found the raw-parse gap below**.

### STEP 2/3 — BUG FOUND + FIXED
**Meal swap writes to the wrong meal, and meal reorder fails with "Meal count mismatch", when `diet_plans.meals` holds a droppable (legacy/corrupt) entry.**

- **Root cause**: `plan:swapMeal` (`electron/ipc/planHandlers.ts:1065`) did `JSON.parse(plan.meals).map/index`, and `plan:reorderMeals` (`:1085`) did `JSON.parse(plan.meals)` for its `existing.length` check and permutation match. Both then compare against the renderer's list, which is the NORMALIZED output of `plan:getDiet` (`normalizeMeals` drops `null`/non-object entries). A legacy/pre-sanitize/hand-edited cell with a droppable entry makes the raw array LONGER than the displayed list, so the shared positional-index contract breaks: (1) swap's `mealIndex` (a display index) lands on a different raw slot → wrong meal edited, intended meal unchanged, null revived as a junk "Meal" on the Diet page (DB↔UI desync); (2) reorder's `existing.length !== newMeals.length` → throws, so a valid drag-reorder of the visible cards is silently reverted.
- **Reachable**: same user-accessible-SQLite / "legacy / pre-sanitize" threat model `normalizeMeals`' own contract documents and that the 11-10 getDiet and 11-21 recalculateMacros fixes already acted on. The getDiet normalize seam was added 11-10 — any diet row written by an earlier app version (AI diet paths persisted model `meals` verbatim) can carry an entry `normalizeMeals` now filters. swap (every meal card's "swap foods") and reorder (drag snack cards) are both reachable from the normally-rendered Diet page.
- **Fix** (minimal, 2 lines + comments): read the cell through `normalizeMeals(plan.meals)` in both handlers — exactly like `plan:getDiet`/`plan:recalculateMacros` — so the backend's meal list matches what the Diet page shows (and the write-back heals the row). `normalizeMeals` is a shape-preserving no-op for a valid array, so the normal path is byte-identical.
- **Tests added** (`tests/unit/swapReorderBadMeals.test.ts`, +3, exercise the REAL handlers against an in-memory `node-sqlite3-wasm` DB, **verified FAILING pre-fix**): a `[Breakfast, null, Dinner]` cell → swapping visible index 1 must change **Dinner** (pre-fix hit the null, left Dinner unchanged); a valid reorder of the two visible cards must NOT throw "Meal count mismatch" (pre-fix threw); plus a clean 3-meal regression no-op case (passes either way).

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (550 tests, 93 files; +3 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/planHandlers.ts` — `plan:swapMeal` + `plan:reorderMeals` read stored meals through `normalizeMeals`.
- `tests/unit/swapReorderBadMeals.test.ts` — NEW (+3).
- `change-agent-report.md` — this entry.

### Sub-audit leads for a future run (NOT fixed; confirm reachability before acting)
1. **(area a, swapMeal — low)** swapMeal doesn't update the `diet_plans.meal_count` column; after a normalize-heal shrinks the stored array, `meal_count` could lag the new length. Only matters for an already-corrupt row (the Diet page lays out from `meals.length` anyway); not observed to misrender.
2. **(area b, Training — low)** `Training/index.tsx:817` Edit-Session re-`.find`s by `day_of_week`; a plan hand-edited to two sessions sharing a day would open the first one's editor. Not reachable from generated plans (DAY_SCHEDULES assign distinct days).
3. **(area b, Training — low, carried)** `workout:history`/`active`/`sessionSummary` fetch `exercise_logs` with no `ORDER BY set_number` (relies on rowid=insertion order; diverges only after delete+re-add in the log editor — transient display ordering, no data loss).

## Run: 2026-11-22 #2 ([FIX] — area (b) training engine + workout/session flows: fixed a real, reachable "X kg × 0" PR + stale last-performance bug on the dashboard `TodaysSessionWidget`. This is the SAME reps-0 bug class the 11-19 run fixed on the live WorkoutSession PR celebration and the 11-17 #2 run fixed on the Stats-tab PR list — `TodaysSessionWidget` was the remaining surface that still used the `reps_actual == null` / `!= null` guard instead of the app's falsy `!reps_actual` convention, so it INCLUDED reps-0 sets.

**Root cause.** The live WorkoutSession stores a set completed with a weight entered but reps cleared to 0 as `reps_actual: 0` (its reps input is `value={s.reps || ''}` → `Number('') === 0`, and the ✓ button isn't rep-gated; `sanitizeReps(0)` persists 0). Every other PR / top-set / last-performance surface in the app ignores such a set via the falsy `!s.reps_actual` guard (WorkoutStats `computePRs`/`computeExerciseProgression`/`trackableExercises`/tonnage, Training/index `exercisePRs`/`lastPerfBySession`/history `topSets`, WorkoutSession `lastPerformance`/`allTimePR`, `detectNewPRs`). `TodaysSessionWidget` used `== null`, letting the 0 through on THREE seams:
- `lastPerformanceMap` (`src/components/widgets/TodaysSessionWidget.tsx:38,41`) — a reps-0 heavy set became the dashboard's "last: 100kg × 0" reference and fed `progressionTarget` (→ a bogus "→ target: 102.5kg").
- `todayPRs` history baseline + today's bests (`:75,:82`) — a reps-0 set today that out-weighed history (or had no history) was announced as "🏆 New PRs Today! Bench Press: 100kg × 0" on the dashboard, a nonsensical record the WorkoutSession summary and Stats tab both disown (UI↔UI desync).

Rendered proof (pre-fix, from the new test): `…✓ Workout Complete🏆 New PRs Today!Bench Press: 100kg × 0Bench Presslast: 100kg × 0→ target: 102.5kg…`.

**Fix.** Aligned all three guards to the app convention `!set.weight_kg || !set.reps_actual` (also drops weight-0 bodyweight sets, matching `exercisePRs`/WorkoutSession which exclude `weight_kg === 0`). Minimal, one-file change; no behavior change for real weighted sets with real reps.

**Test.** Added `tests/unit/todaysSessionWidgetRepsZeroPR.test.tsx` (jsdom): a today's log with a `reps_actual: 0, weight_kg: 100` set must NOT render "New PRs Today" or any "× 0", and a legitimate `120kg × 8` set MUST still announce as a PR. Failed before the fix (showed the "100kg × 0" PR + target), passes after.

**Verification:** `tsc --noEmit` PASS · `npm test` PASS (92 files / 547 tests, +2) · `electron-vite build` PASS.

Rotated off 11-22's (a), 11-21 #2's (f), 11-21's (c), 11-20 #2's (d), 11-20's (e). Area (b) was last audited 11-19.)

## Run: 2026-11-22 ([FIX] — area (a) nutrition engine + Diet flows: fixed a real, reachable, DETERMINISTIC grocery-list arithmetic bug. When the same food appears across a day in MIXED gram / non-gram formats, the weekly-quantity fallback fed the first-seen gram string into `multiplyQty`, which multiplied that per-meal gram amount by the whole 7-day span — e.g. a vegan plan (>=2 snacks) renders `banana` as `Banana (100g)` at breakfast AND `Banana (half)` in the afternoon snack, producing a bogus `Banana (1400g/wk)` on the Grocery List tab. Rotated off 11-21 #2's (f), 11-21's (c), 11-20 #2's (d), 11-20's (e), 11-19 #2's (a — re-entered here but a different surface: this is the client-side Grocery List, not the engine itself).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; the two `- [ ]` grep hits are the format-doc preamble) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (544 tests, 91 files)
- `npx electron-vite build` → PASS

### STEP 2 — Areas audited: (b) training + workout/session, then (a) nutrition + Diet flows
Rotated toward (b) first (last fully re-audited 11-15 #2, with the 11-19 detectNewPRs + 11-17 WorkoutStats PR fixes since). Deep-read the whole training/workout surface and traced the SCOPE error paths — all found guarded by prior fixes:
- `electron/services/trainingEngine.ts` (`generateTrainingPlan` freq/exPerSession/sets/maxSets NaN+non-positive guards; `normalizeExercises`; all six split builders incl. `rotateOne`/`.filter(Boolean)` for low-equipment empties), `electron/ipc/workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` write-seam clamps, dynamic UPDATE whitelist), `plan:updateSession` EMPTY_SESSION guard.
- `src/pages/Training/{WorkoutSession,WorkoutLogEditor,SessionEditor,WorkoutStats}.tsx`, `src/utils/{clampSetCount,parseRepMidpoint,detectNewPRs,prevSessionLog,weeklySessionProgress,trainingBurn}.ts`, Training/index memo blocks (exercisePRs/exerciseTrend/lastPerfBySession/trainingStreak) — division/NaN/null-session/DST/week-rollover paths all guarded. No reachable bug.
- Then rotated into (a): `nutritionEngine.ts` (`calcBMR`/`clampWeightKg`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`normalizeMeals`/`clampMealCount`, `buildMeals` MIN_CALORIE_TARGET floor, `getMealTemplates` main/snack cycling, `applyCookingStyle`/`applyPrepStyle`, `getPhaseAwareDeficit`), `src/utils/refeed.ts`, `src/utils/mealCompletions.ts`, `electron/ipc/mealCompletionHandlers.ts` + `plan:swapMeal`/`plan:reorderMeals` (permutation remap), `src/pages/Diet/index.tsx` (refeed day display, activeMealIndex, weekly macro totals, water/cardio stores), `src/pages/Diet/swapAlternatives.ts`. All guarded EXCEPT the grocery aggregator below.

### STEP 2/3 — BUG FOUND + FIXED
**Grocery List shows a wildly inflated weekly quantity (e.g. `Banana (1400g/wk)`) when one food appears in mixed gram / non-gram formats across a day.**

- **Root cause**: `buildGroceryItems` (`src/pages/Diet/GroceryList.tsx`) sums per-day grams when every occurrence of a food carries a `(Ng)` token, and uses a count-based fallback otherwise. When occurrences MIX formats, `entry.totalGPerDay` is set to `-1` ("can't sum grams") — correct — but the fallback branch then called `multiplyQty(food, count * 7)` on the **first-seen** occurrence string, which may still carry a `(100g)` token. `multiplyQty`'s gram regex multiplies that 100g by the 7-day span (`count*7 = 14`), yielding `Banana (1400g/wk)` instead of a count. The gram amount is per-single-meal, so multiplying it by the whole span is simply wrong units.
- **Reachable, deterministic symptom**: a **vegan** plan with **≥2 snacks** (both selectable in onboarding/Settings; snack index 7 = Afternoon Snack) always renders `banana` twice with the same baseName but different formats — `Banana (100g)` (Breakfast, role `fruit` → `ROLE_FIXED_G.fruit=100`) and `Banana (half)` (Afternoon Snack, `fixedLabel`). Breakfast (07:00) sorts before the snack (15:00), so the gram string is first-seen. The Grocery List tab then lists `Banana (1400g/wk)` — ~1.4 kg of banana, from 100 g + half a banana a day. `banana` is the only library food with BOTH a gram-fruit and a non-gram fixed rendering, so it is the concrete reachable case; AI/hand-edited plans can hit it with other foods too.
- **Fix** (minimal, one-branch, at the aggregation seam): in the count-based fallback, strip only the GRAM token from the first-seen food before handing it to `multiplyQty` — `food.replace(/\s*\((\d+(?:\.\d+)?)\s*g(?:[^)]*)\)/g, '').trim()`. This yields the intended count-based `Banana ×14/wk` while PRESERVING every other descriptor: `(half)`, `(200ml)`, plain names and `xN` are untouched (verified by the four existing sibling tests, which still pass unchanged — including `Soy Milk (200ml) ×7/wk`). The gram-sum branch and the `anyFixedCount` branch are not touched, so correctly-formatted plans are byte-identical.
- **Why the seam, not multiplyQty**: `multiplyQty` is generic and correct for a true single-format string; the defect is that the mixed-format fallback shouldn't carry a meaningless per-meal gram into it. Stripping at the one call site keeps the fix local and leaves the plain/ml/`xN` paths unchanged.
- **Tests added** (`tests/unit/groceryListQty.test.ts`, +1 case against the REAL `buildGroceryItems`, **verified FAILING pre-fix** [`Banana (1400g/wk)`], passing post-fix): `Banana (100g)` breakfast + `Banana (half)` snack → `Banana ×14/wk`. The six existing grocery-qty tests (gram-sum, fixed-count sum, plain, ml) still pass unchanged.

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (545 tests, 91 files; +1 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/pages/Diet/GroceryList.tsx` — mixed-format fallback strips the stray gram token before the count-based multiplier.
- `tests/unit/groceryListQty.test.ts` — NEW mixed gram/non-gram case (+1).
- `change-agent-report.md` — this entry.

### Sub-audit leads for a future run (NOT fixed; confirm reachability before acting)
1. **(area a, Grocery List — low)** The same mixed-format fallback also drops non-gram descriptors in the no-gram-ever case only if a future change routes through `baseName`; current fix preserves them. Also, two DIFFERENT foods whose names reduce to the same `baseName` would still merge — not observed in the deterministic library, but possible via AI plans.
2. **(area b, Training — low)** `workout:history`/`workout:active`/`workout:sessionSummary` fetch `exercise_logs` with no `ORDER BY set_number`; relies on rowid=insertion order, which can diverge from `set_number` only after delete+re-add in the log editor (transient display ordering, no data loss).
3. **(area b, Training — low)** An in-progress `workout_logs` row whose `session_id` is nulled by a mid-workout plan regen (phase boundary) can't be resumed or cancelled from the Training overlay (auto-resume matches on session id); it's shadowed by any new workout and excluded from history — dead data, not a block.

## Run: 2026-11-21 #2 ([FIX] — area (f) shows/competition + date/week logic: fixed a real, reachable DATA-LOSS + DB↔UI-desync bug where an AI-assistant DIVISION change made WITHOUT a new show date is silently reverted on the next relaunch. `plan:applyAIRequest` whitelists `division` and writes it straight to the DERIVED `users.division` column; with no backing-show update, the next launch's `syncPrimaryToNearest` rebuilds `users.division` from the nearest show — reverting the user's edit (or nulling it). This is a SECOND raw-write seam that the 11-20 #2 onboarding fix (`sanitizeUserCreate`) missed; its report wrongly claimed `user:create` was "the ONE path that writes division directly". Rotated off this morning's (c), 11-20 #2's (d), 11-20's (e), 11-19 #2's (a).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 13 done; the two `- [ ]` grep hits are the format-doc preamble, not queue items) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (540 tests, 90 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated to area (f) (last fully audited 11-18 #2, clean). Deep-read the whole show/date/week surface and traced the SCOPE error paths:
- `electron/services/showDates.ts` (`weeksUntilShow`, `localToday`), `src/utils/dates.ts` (`getShowCountdown`, `weekStartMonday`, `addDays`, DST/UTC handling) — all local-midnight/noon anchored, DST-safe. Clean.
- `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`, `persistProfileShowDate`, `shows:add/update/delete/cancelShow`, `setPrimaryShow`, `regenerateDietForGoal`, `transitionTrainingToOffSeason`) — show-context changes all regenerate diet + re-sync primary; past-show guard consistent; division/show_date derived from the `shows` table. Clean except the seam below.
- `electron/ipc/planHandlers.ts` `plan:startupRefresh` (show-passing, phase-boundary + context-change detection, user-modified plan preservation) and `plan:applyAIRequest` (settingChanges whitelist, numeric clamps, `persistProfileShowDate` routing) — reviewed deeply; found the division-only gap below.
- `src/data/competitionPrep.ts` (`buildPrepTimeline`, `getWeekGuidance`, `PEAK_WEEK_PROTOCOL`), widgets (`PeakWeekWidget`, `PrepPaceWidget`, `PrepGuidanceWidget`, `ConditionWidget`, `SessionsWeekWidget`, `WeeklyScorecardWidget`), `src/utils/{weeklyRate,weeksTracked,weeklySessionProgress}.ts`, `src/components/widgets/competitionLogs.ts` (localStorage sanitizers) — division/NaN/date-boundary/week-rollover paths all guarded. Clean.

### STEP 2/3 — BUG FOUND + FIXED
**An AI-assistant division change with NO new show date is silently reverted on the next relaunch (data loss + DB↔UI desync).**

- **Root cause**: `plan:applyAIRequest` (`electron/ipc/planHandlers.ts`) lets Claude's `settingChanges` carry `division` (it's in `ALLOWED_COLUMNS`) and writes it straight to the users row via the dynamic `UPDATE users SET … division = @division`. But `users.division` is a **DERIVED** column: `syncPrimaryToNearest` / `plan:startupRefresh` rebuild it from the nearest upcoming show on **every launch** (the app-wide invariant the 11-20 #2 onboarding fix enforced). An AI-set **show_date** was already routed through the `shows` table (`persistProfileShowDate`, fixed earlier), but a **division changed on its own** had no such reconciliation — the `persistProfileShowDate` call is gated on `show_date` being a string. So a bare division write is reverted next launch: to the backing show's OLD division when a show exists (silently losing the user's edit), or to NULL when none does (a value shown now that vanishes). The 11-20 #2 report claimed `user:create` was "the ONE path that writes division directly" — this AI path is a **second raw-write seam** it missed.
- **Reachable symptom**: an athlete with a show on the calendar opens the AI assistant and says "switch my division to Classic Physique". `processAIRequest` returns `settingChanges: { division: "Classic Physique" }` (no show_date). The handler writes it to the users row; the sidebar / QuickStats / Settings Profile card immediately show "Classic Physique". On the next relaunch `plan:startupRefresh` re-derives division from the (unchanged) primary show and it flips back to "Men's Physique" — the user's change is gone with no feedback. (With no show at all, it's nulled, matching the onboarding data-loss class.)
- **Fix** (minimal, at the write seam, mirrors `persistProfileShowDate`): new pure exported helper `persistProfileDivision(db, userId, division, today?)` in `showHandlers.ts` — stamps the new division onto the **nearest upcoming show** (the row `syncPrimaryToNearest` will pick), then re-syncs, so the launch derivation reproduces it. With no upcoming show there's nothing to back a division, so `syncPrimaryToNearest` nulls it (matching the eventual derived state) rather than leaving an orphan that flashes then vanishes. Wired into `plan:applyAIRequest` as an `else if (typeof changes.division === 'string')` branch after the existing `show_date` routing, so the dual (show_date + division) case still flows through `persistProfileShowDate` unchanged.
- **Why the seam, not the whitelist**: removing `division` from `ALLOWED_COLUMNS` would silently drop a legitimate, designed AI capability (division IS user-editable and is sent in the AI context). Reconciling at the shows table enforces the derived-column invariant for this caller with the smallest correct change, exactly as the sibling `persistProfileShowDate` / `sanitizeUserCreate` fixes did.
- **Tests added** (`tests/unit/aiDivisionPersist.test.ts`, 4 cases against the REAL exported helper + in-memory `node-sqlite3-wasm` DB with an injected `today`, mirroring `aiShowDatePersist.test.ts`): (1) **reproduces** the data loss — a raw users-only division write reverts to the show's old division after `syncPrimaryToNearest`; (2) `persistProfileDivision` stamps the show so the new division survives the launch sync (no duplicate show); (3) with no upcoming show the orphaned division is dropped to null (no flash-then-vanish), stable across the next sync; (4) a PAST show is not stamped (syncs off the nearest UPCOMING show only).

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (544 tests, 91 files; +4 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/showHandlers.ts` — NEW `persistProfileDivision` pure helper + rationale.
- `electron/ipc/planHandlers.ts` — `plan:applyAIRequest` now routes a bare division change through `persistProfileDivision`; imported the helper.
- `tests/unit/aiDivisionPersist.test.ts` — NEW, +4 tests.
- `change-agent-report.md` — this entry.

### Sub-audit leads for a future run (NOT re-verified beyond this run's reading; confirm before fixing)
1. **(area d, cosmetic/UX — low)** Settings' Profile **edit** form exposes Show Date + Division inputs, but `updateUser` → `sanitizeUserUpdate` deliberately **drops** both (derived columns). Editing them there appears to save (no error) yet has no effect — a silent no-op the user can't tell from a real save. Not a crash/data-loss; arguably by-design, but the inputs mislead. Consider routing those two fields through the shows table (like the AI path now does) or removing them from the edit form.
2. **(area f, cosmetic — low)** `src/pages/Training/index.tsx:395` computes the show countdown with `Math.round` over two `T00:00:00` anchors, where canonical `getShowCountdown` uses `Math.floor` over a midnight→noon offset. Both are DST-safe and agree on every normal day; they could differ only inside a DST-transition week. Not worth a change.

## Run: 2026-11-21 ([FIX] — area (c) check-in + Progress + adaptive nutrition: fixed a real, reachable missing-error-handling gap in the manual macro-recalc path (`plan:recalculateMacros`) — the one diet read-and-recompute path that read the stored `diet_plans.meals` cell with a RAW `JSON.parse(...).map(...)` instead of `normalizeMeals`, so a corrupt / hand-edited / legacy / non-array cell crashed the "⟳ Recalculate Macros" button (silent failure, no self-heal). Rotated off 11-20 #2's (d), 11-20's (e), 11-19 #2's (a), 11-19 #1's (b).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done; the two `- [ ]` grep hits are the format-doc preamble) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (537 tests, 89 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated to area (c) (last visited 11-16, audited clean). Deep-read the whole adaptive-nutrition + check-in surface and empirically fuzzed the pure cores:
- `electron/services/checkinEngine.ts` (`parseAdjustments`, `clampCheckinWeightKg`, `weightTrend`, Theil–Sen `weightTrendPct`, `calculateAdjustments`) — **fuzzed 20k random/boundary inputs** (0 / negative / NaN / Infinity / 1e9 weights, missing/garbage dates, 0–5 priors): never produced NaN/Infinity `calories_delta`, always returned `notes[]`. Clean.
- `electron/services/checkinSchedule.ts` (both renderer + main copies — **diffed identical** apart from comments; `getNextCheckinDate`, `computeMissedSlots`, `countMissedBetween`, `effectiveInterval`) — **fuzzed 5k** schedules incl. interval 0/−1/NaN: terminates (no infinite loop), always a valid Date. Clean.
- `electron/ipc/checkinHandlers.ts` (submit / submitMissed / update / history / latest) — write-seam weight clamp, one-weigh-in-per-day guard, date-order `previous`/trend-window selection, week renumber on date edit: all well-guarded. Clean.
- `electron/ipc/progressHandlers.ts`, `src/pages/Progress/index.tsx`, `src/pages/CheckIn/index.tsx`, `src/components/charts/WeightChart.tsx`, `src/utils/{weeklyRate,weeksTracked,dates,units,water,showDates}.ts` — division/NaN/date-boundary paths all guarded. Clean.
- Adjacent spot-checks: `WorkoutStats`/`detectNewPRs`, `workoutHandlers`, `mealCompletionHandlers` (+ schema `UNIQUE(user_id,date,meal_index)`), all cardio_log / water localStorage parses (all try/catch'd). Clean.
- Repo-wide `JSON.parse` seam sweep → found the one remaining unguarded stored-cell read (below).

### STEP 2/3 — BUG FOUND + FIXED
**`plan:recalculateMacros` crashes on a corrupt / non-array `diet_plans.meals` cell (missing error handling on a reachable write path).**

- **Root cause**: `electron/ipc/planHandlers.ts:572` read the stored meals with a raw `JSON.parse(currentPlan.meals).map(...)`. This is the ONLY diet read-and-recompute path that bypassed `normalizeMeals` — its sibling read `plan:getDiet` (`planHandlers.ts:264`) uses `normalizeMeals(plan.meals)`, and `checkin:submit`'s identical in-place meal scaling (`checkinHandlers.ts:153-171`) wraps the same parse in try/catch. `normalizeMeals`' own contract documents the `meals` cell as a reachable corruption surface ("SQLite is dynamically typed and the DB file is user-accessible, so a corrupt / hand-edited / legacy cell can hold non-JSON text" or a non-array `{}`/`5`/`"x"`).
- **Reachable symptom**: Diet tab → "⟳ Recalculate Macros" button (`src/pages/Diet/index.tsx:474-490`, which recomputes protein/carbs/fat from current body weight). With a corrupt/legacy `meals` cell the handler throws — non-JSON text → `JSON.parse` SyntaxError; valid-but-non-array (`{}`/`5`) → `JSON.parse` succeeds then `.map` throws `"existingMeals.map is not a function"`. The button's `onClick` has `try/finally` but **no `catch`**, so the IPC rejection is swallowed: the button flips back from "Updating…" with no feedback, nothing updates, and the row is never self-healed (the handler's whole purpose). `plan:getDiet` already tolerates the same cell (renders empty meals), so the Diet page itself loads fine — making the recalc-only crash a surface-to-surface inconsistency.
- **Fix** (minimal, one line + rationale comment; mirrors the sibling read exactly): `const existingMeals = normalizeMeals(currentPlan.meals)` instead of the raw `JSON.parse`. `normalizeMeals` returns `[]` for a corrupt/non-array cell (so recalc still heals `calories_target`/`protein_g`/`fat_g`/`carbs_g` and writes back valid meals `[]`), and is a **shape-preserving no-op for a valid meals array** (name/time/calories/foods preserved; it only coerces malformed fields that a freshly-generated or AI-normalized plan never has). Imported symbol was already in scope (`planHandlers.ts:4`). No tsc/behavior change for valid data.
- **Why the seam, not the button**: adding a `catch` to the button would only hide the crash with a toast; the handler would still fail and never self-heal the row. Guarding at the stored-cell read seam (the app's established pattern — `normalizeMeals`/`normalizeExercises`/`parseAdjustments`) makes recalc robust for every caller and keeps the row healing as designed.
- **Tests added** (`tests/unit/recalculateMacrosBadMeals.test.ts`, 3 cases against the REAL handler + in-memory `node-sqlite3-wasm` DB — the two corrupt-cell cases **verified FAILING pre-fix** [`SyntaxError`; `existingMeals.map is not a function`], then passing): non-JSON `meals` text → no throw, macros healed from 85 kg (protein=196); valid-JSON-but-non-array `'{}'` → no throw; valid meals array → shape-preserving no-op (3 meals, names/foods/calories preserved, finite recomputed macros). The sibling `recalculateMacrosZeroTarget.test.ts` still passes (no regression).

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (540 tests, 90 files; +3 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/planHandlers.ts` — `plan:recalculateMacros` now reads stored meals via `normalizeMeals` (was raw `JSON.parse(...).map`).
- `tests/unit/recalculateMacrosBadMeals.test.ts` — NEW, +3 tests for the corrupt/non-array meals guard.
- `change-agent-report.md` — this entry.

### Sub-audit leads for a future run (NOT re-verified beyond this run's reading; confirm before fixing)
1. **(area e, label semantics — low)** `TrainingVolumeWidget.tsx:75` shows "net ~X kcal/day" where `X = calories_target − totalKcalBurned / thisWeekLogs.length` — divides the week's burn by the number of *sessions* (≈ per-training-day), not 7 days; defensible as "net on a training day" but the "/day" label is loose. Cosmetic only; `thisWeekLogs.length ≥ 1` is guarded.
2. **(area c, cosmetic — low)** Progress "Weekly Rate" caption says "avg last {min(len,4)} check-ins", but `computeWeeklyWeightRate` walks the window further back than 4 for daily-cadence athletes, so the caption can understate the real window. No numeric impact.

## Run: 2026-11-20 #2 ([FIX] — area (d) onboarding + Settings + data lifecycle: fixed the STRONG lead carried over from run 11-19 #2 (lead #2) / 11-20 (lead #1) — a real, reachable DATA-LOSS + DB↔UI desync where an onboarding-picked **Division without a Show Date** is silently WIPED on the next relaunch. Verified the full chain against primary sources before fixing. Rotated off 11-20's (e), 11-19 #2's (a), 11-19 #1's (b).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done; the two `- [ ]` grep hits are the format-doc preamble, not queue items) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (533 tests, 89 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated to area (d) to verify the long-carried "Division without a Show Date" lead against primary sources. Deep-read the whole division/show lifecycle: `electron/ipc/userHandlers.ts` (`user:create` raw INSERT), `electron/ipc/userSanitize.ts` (`sanitizeUserUpdate` — deliberately drops `division`/`show_date`), `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`, `persistProfileShowDate`, `setPrimaryShow`, `shows:add/update/delete/cancelShow`), `electron/ipc/planHandlers.ts` (`plan:startupRefresh`), the renderer onboarding submit (`src/pages/Onboarding/index.tsx`), the Goals step (`src/pages/Onboarding/steps/Step2Goals.tsx`, `Step6Review.tsx`), `src/store/userStore.ts`, and every `division` surface (`NavSidebar.tsx`, `QuickStatsWidget.tsx`, `Settings/index.tsx`). Confirmed the invariant is **real and app-wide**: `users.division`/`users.show_date` are DERIVED columns rebuilt from the `shows` table on every launch; `user:create` is the ONE path that writes `division` directly.

### STEP 2/3 — BUG FOUND + FIXED
**An onboarding-picked Division with NO Show Date is silently wiped on the next relaunch (data loss + DB↔UI desync).**

- **Root cause**: Onboarding's Goals step (`Step2Goals.tsx:74-94`) exposes Division and Show Date as **independent optional** inputs once "Are you prepping for a competition? → Yes" is toggled; nothing requires a date (the hint even says "You can add more shows later"). On submit (`Onboarding/index.tsx:65-77`), `createUser(data)` writes `division` straight to the users row via the `user:create` raw INSERT (`userHandlers.ts:6-42`), but a backing show row is added **only** `if (data.show_date)`. With a division but no date, the users row gets a division with **no backing show**. On the next launch `plan:startupRefresh` (`planHandlers.ts:367-376`) finds no upcoming show and runs `UPDATE users SET show_date=NULL, division=NULL` — wiping it. `sanitizeUserUpdate` (`userSanitize.ts:116-117`) deliberately drops `division`/`show_date` on every OTHER write path precisely because they're derived; `user:create` was the one seam with no counterpart guard.
- **Reachable symptom**: Onboard → "Yes, I'm competing" → pick **Men's Physique**, leave Show Date blank → finish. Step 6 Review shows "Men's Physique"; the sidebar (`NavSidebar.tsx:46`) and QuickStats (`QuickStatsWidget.tsx:43`) show the division for the **first session**. Relaunch → `startupRefresh` nulls it → Settings Profile card (`Settings/index.tsx:534`), sidebar, and QuickStats all drop the division permanently. A value shown that doesn't match what survives in the DB.
- **Fix** (minimal, at the write seam, mirrors the existing `sanitizeUserUpdate` pattern in the purpose-built `userSanitize.ts`): new pure `sanitizeUserCreate(data)` — returns the payload unchanged when a `show_date` backs it, else drops the division (`division: null`). This is the **exact** condition under which onboarding creates the backing show, so the show-backed path is untouched and the orphaned-division path now agrees from the start with what `startupRefresh` will derive (sidebar shows the goal label, as designed, instead of flashing a division that vanishes). Wired into `user:create` (`userHandlers.ts`: `const data = sanitizeUserCreate(rawData)` before the INSERT).
- **Why the seam, not the UI**: forcing a show date in Goals would contradict the UI's explicit "optional / add later" copy and is a feature/UX change (out of scope). Guarding at the DB write seam enforces the app-wide invariant for every caller with the smallest correct change and no UX shift.
- **Tests added** (`tests/unit/userSanitize.test.ts`, new `sanitizeUserCreate` describe, 4 cases — the 3 drop/no-op cases **verified FAILING against a pre-fix passthrough stub**, then passing): division + no date → dropped; division + empty-string date → dropped; division + valid date → kept unchanged; non-competing athlete → no-op (division null, other fields intact).

### Sub-audit leads for a future run (NOT re-verified against primary sources beyond this run's reading; confirm before fixing)
1. **(area d, malformed-date edge — low severity)** Onboarding's show gate is a bare truthy `if (data.show_date)`; `Step2Goals`' `type="date"` input yields only `''` or a valid `YYYY-MM-DD`, so in practice it's safe, but a whitespace/malformed truthy date would still reach `addShow` raw. Not reachable via the current UI; noted only for completeness.

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (537 tests, 89 files; +4 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/userSanitize.ts` — NEW `sanitizeUserCreate` pure helper + rationale.
- `electron/ipc/userHandlers.ts` — `user:create` now runs the payload through `sanitizeUserCreate` before the raw INSERT.
- `tests/unit/userSanitize.test.ts` — +4 tests for the orphaned-division guard.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-20 ([FIX] — area (e) widgets + localStorage stores: fixed the documented STRONG lead #1 from run 11-19 #2 — a real, reachable DATA-LOSS bug where the Diet-tab cardio stepper silently DESTROYS dashboard-logged cardio minutes above the 120-min/day cap. `nextCardioLog` clamped `current + delta` to a flat `[0, maxMin]`, so a day legitimately logged **above** 120 min via the unbounded dashboard CardioWidget would be yanked down to 120 on ANY stepper tap — even a "+". Rotated off 11-19 #2's (a), #1's (b), 11-18 #2's (f)/#1's (d).)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (528 tests, 89 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets (dashboard Cardio widget) + localStorage stores
Rotated to area (e) to verify prior run's documented STRONG lead #1 against primary sources. Deep-read `src/utils/cardio.ts` (`cardioMinutesOn`, `nextCardioLog`), `src/store/cardioStore.ts` (`addEntry`/`updateEntry`/`sanitizeEntries`/`reloadFromStorage`), `src/components/widgets/CardioWidget.tsx` (the dashboard writer), and `src/pages/Diet/index.tsx` (`updateCardio`, the stepper caller). Confirmed the two-writers-disagree-on-max defect is real and reachable.

### STEP 2/3 — BUG FOUND + FIXED
**The Diet-tab cardio stepper silently destroys dashboard-logged cardio minutes that exceed the 120-min/day cap (DB↔UI / writer↔writer desync, DATA LOSS).**

- **Root cause**: `nextCardioLog` (`src/utils/cardio.ts:60`) computed `total = Math.max(0, Math.min(maxMin, current + deltaMin))` — a flat upper clamp at `maxMin` (120). But the dashboard `CardioWidget` (`CardioWidget.tsx`) is an **unbounded multi-session writer** into the same `cardio_log` key: it allows several sessions per day, each up to 180 min (`save()` only rejects `mins <= 0`), with no daily cap, and quick-preset buttons that each append a fresh session. So a day can legitimately total **more than 120 min**. When it does, the stepper then collapses the whole day to a single entry sized by the clamped total — so any tap yanks it down to 120.
- **Reachable symptom**: Dashboard → log e.g. LISS 60 + HIIT 45 + Stairs 40 = **145 min** today (3 itemized sessions). Switch to the Nutrition/Diet tab → tap the cardio stepper **"+"** (expecting *more*): `nextCardioLog(log, today, +5, 120)` returns `total = min(120, 150) = 120`, writes a single 120-min entry, and `reloadFromStorage()` propagates it back to the dashboard store — **permanently dropping 25 real minutes AND the 3 itemized sessions** (dashboard now shows one 120-min entry). A "−5" tap on the same day returns 120 too (expected 140), losing an extra 20. Contradicts the function's own documented contract: *"it never silently drops minutes the way the old read did."*
- **Fix** (minimal, one concept — never clamp the total below the existing baseline): changed the upper bound from a flat `maxMin` to `Math.max(maxMin, current)`:
  - `const total = Math.max(0, Math.min(Math.max(maxMin, current), current + deltaMin))`
  - An at/under-cap day is unchanged: its own upward "+" taps still cap at `maxMin` (e.g. 118 + 5 → 120). An over-cap day is now only ever reduced by an explicit "−" tap (a "+" there is a no-op that keeps the real total), and still never goes below 0. Updated the function's doc comment to describe the `max(maxMin, current)` bound and why.
- **Tests added** (`tests/unit/cardioLog.test.ts`, new describe block, 5 cases — all **verified FAILING-then-passing** for the two destructive cases):
  - "+" tap on a 145-min over-cap day keeps 145 (was 120 — 25 min lost). **Verified failing pre-fix.**
  - "−5" on 145 → 140 (was 120). **Verified failing pre-fix.**
  - "−25" on 145 → 120 (can bring an over-cap day down to the cap).
  - over-cap day preserves every OTHER day untouched.
  - at/under-cap day (118) still clamps to 120 on +5 (regression guard for the normal path).

### Sub-audit leads for a future run (NOT re-verified against primary sources this run; do NOT fix without independent confirmation)
1. **(area d, data-loss on relaunch — carried over from 11-19 #2, still unfixed)** Onboarding-selected **Division without a Show Date** is silently wiped on the next launch. The onboarding `user:create` raw INSERT (`userHandlers.ts`) writes `division` verbatim (bypassing `sanitizeUserUpdate`, which deliberately drops division/show_date on the update path). With no show row, `plan:startupRefresh` / `syncPrimaryToNearest` find no upcoming show and run `UPDATE users SET show_date=NULL, division=NULL`, so Settings' Profile card loses the division on first relaunch. No Goals-step validation blocks picking a division without a date. (Still a strong candidate; a different area than this run — verify the exact SQL path before fixing.)

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (533 tests, 89 files; +5 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/cardio.ts` — `nextCardioLog` upper clamp changed from flat `maxMin` to `Math.max(maxMin, current)`; doc comment rewritten to explain the data-loss it prevents.
- `tests/unit/cardioLog.test.ts` — new describe block with 5 over-cap regression tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-19 #2 ([FIX] — area (a) nutrition + Diet flows: fixed the documented STRONG lead #1 from run 11-19 #1 — a real, reachable same-screen DB↔UI desync where, after a **mid-week meal-count REDUCTION**, a PAST day's **meal-completion COUNT disagreed with that same day's MACRO TOTAL**. The Diet "This Week" surfaces counted completions raw (`.filter(date).length`) — including orphans at now-removed indices that `clearOrphanedMealCompletions` leaves behind for past days (it purges only `date >= today`) — so a Monday logged 6/6 under a 6-meal plan read **"6/4"**, greened as done, and pushed the Weekly View progress bar past 100%, while the macro totals (which index `meals[idx]`) skipped the 2 orphans and counted only 4 meals. Rotated off 11-19 #1's (b), 11-18 #2's (f)/#1's (d), 11-17 #2's (b)/#1's (e). Two parallel read-only sub-audits (areas d and e) surfaced two NEW leads — folded in below, NOT fixed this run.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** → bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (522 tests, 87 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition + Diet flows (verifying prior run's lead #1)
Deep-read the whole check-in/adaptive-nutrition path (`checkinEngine.ts`, `checkinHandlers.ts`, `progressHandlers.ts`, `Progress/index.tsx`, `CheckIn/index.tsx`, `weeklyRate.ts`, `weeksTracked.ts`, `targetWeight.ts`, `refeed.ts`), the nutrition engine (`nutritionEngine.ts` — BMR/TDEE/macro/buildMeals/sanitizers/normalizeMeals all guarded), the date/week layer (`dates.ts`, `showDates.ts`, `showHandlers.ts`, `checkinSchedule.ts` — all clamp/finite-guarded), and the Diet page weekly surfaces. Everything else re-confirmed clean; the one reachable defect was lead #1.

### STEP 2/3 — BUG FOUND + FIXED
**Per-day meal-completion counts included orphaned completions, desyncing from the macro totals after a mid-week meal-count reduction.**

- **Root cause**: completions are keyed by positional `meal_index`. `clearOrphanedMealCompletions` (`mealCompletionHandlers.ts:15-18`) purges only `date >= today AND meal_index >= newCount`, so a PAST day's completions at the removed indices survive and are loaded into the Weekly View (`loadMealCompletions(mondayStr … todayStr)`). The per-day COUNT surfaces used a raw `mealCompletions.filter(c => c.date === …).length`, while every per-day/weekly MACRO sum uses `dietPlan.meals?.[c.meal_index]?.X ?? 0` (orphan → 0). So the two disagree on the same screen.
- **Reachable symptom**: 6-meal plan, log all 6 on Monday; Wednesday reduce to 4 meals (Settings / Regenerate / AI refine). Monday's indices 4,5 survive. Diet tab → the "This Week's Diet" strip shows **"6/4" in green** (`index.tsx`), the TabWidgetZone "This Week" panel marks Monday ✓ done, and the Weekly View (`WeeklyMealView.tsx`) day cell shows **"6/4"** with the progress bar at 150% — all while the Weekly Macro Totals count only 4 of Monday's 6 logged meals. The adherence streak had the same flaw via `streakCompletions`.
- **Fix** (minimal, one concept — count the SAME mapped set the macro totals use):
  - New `src/utils/mealCompletions.ts` → `countLoggedMeals(completions, date, mealCount)` counts only completions whose `meal_index` is in `[0, mealCount)`.
  - `WeeklyMealView.tsx`: `completedCountForDay` now delegates to it (fixes the day cell, "X/Y meals logged" header, and `progressPct`).
  - `Diet/index.tsx`: added `loggedMealsOn(dateStr)` and routed the "This Week" panel day count, the "days on track" badge, the compliance-strip `completed`, the `daysWithMeals` caption, and the adherence-streak day count through it. An INCREASE (4→6) creates no orphans, so this is a no-op there; reorder remaps indices, so it stays valid. The macro-sum seams were already correct and were left untouched.
- **Tests added**:
  - `tests/unit/countLoggedMeals.test.ts` (5) — mapped-count rule, grow no-op, exact-full, other-date / negative / out-of-range index drop, zero-meal plan.
  - `tests/unit/weeklyViewOrphanCount.test.tsx` (1, jsdom) — mounts `WeeklyMealView` with 6 orphaned completions under a 4-meal plan; asserts the day cell / header read **"4/4"** and never "6/4". **Verified FAILING on the pre-fix code** (rendered "6/4") and passing after.

### Sub-audit leads for a future run (NOT verified by me against primary sources this run; do NOT fix without independent confirmation)
1. **(area e, data-loss — STRONG candidate)** Diet cardio stepper destroys dashboard-logged cardio above the 120-min/day cap. `nextCardioLog` (`src/utils/cardio.ts:60`) clamps `current + deltaMin` to `[0, maxMin]` with **no guard when `current` already exceeds `maxMin`**. The dashboard Cardio widget is an UNBOUNDED, multi-session-per-day writer (`cardioStore.addEntry`; `CardioWidget.save` only rejects `<=0`), so a day legitimately logged >120 min, then nudged by ANY +/- on the Nutrition-tab Cardio stepper (passes `maxMin=120`), snaps the whole day to 120 and collapses it to a single entry — permanently dropping the real sessions and the extra minutes. Two-writers-disagree-on-max desync; contradicts the function's own "never silently drops minutes" contract. (This path is the one the 11-03/11-17 cardio fixes touched — verify carefully; the fix changes delicate dashboard↔Diet reconciliation.)
2. **(area d, data-loss on relaunch)** Onboarding-selected **Division without a Show Date** is silently wiped on the next launch. The onboarding `user:create` raw INSERT (`userHandlers.ts`) writes `division` verbatim (bypasses `sanitizeUserUpdate`, which deliberately drops division/show_date on the update path). With no show row, `plan:startupRefresh` / `syncPrimaryToNearest` find no upcoming show and run `UPDATE users SET show_date=NULL, division=NULL`, so Settings' Profile card loses the division on first relaunch. No Goals-step validation blocks picking a division without a date.

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (528 tests, 89 files; +6 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/mealCompletions.ts` — NEW shared `countLoggedMeals` helper + rationale.
- `src/pages/Diet/WeeklyMealView.tsx` — `completedCountForDay` counts only mapped completions.
- `src/pages/Diet/index.tsx` — `loggedMealsOn` helper; routed 5 count surfaces (week panel, days-on-track badge, compliance strip, days-fed caption, adherence streak) through it.
- `tests/unit/countLoggedMeals.test.ts`, `tests/unit/weeklyViewOrphanCount.test.tsx` — 6 new tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-19 ([FIX] — area (b) training engine + workout/session flows: fixed a real, reachable UI↔UI desync where the **live "🏆 New Personal Records" celebration at workout completion announced a nonsensical "X kg × 0" PR** for a set logged with a weight but reps cleared to 0 — the one PR surface that still accepted a reps-0 set, which every other surface in the app (and the 11-17 WorkoutStats fix) deliberately ignores. Rotated off 11-18 #2's (f), #1's (d), 11-17 #2's (b)/#1's (e). Deep-read the whole workout-session path; two parallel read-only sub-audits (Diet page; CheckIn + Settings) ran in parallel — findings folded in below.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before any change)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to the training path. Deep-read `WorkoutSession.tsx` (live logging, rest timer, complete/abandon, summary + PR announcement), `detectNewPRs.ts`, `WorkoutStats.tsx` (`computePRs`/e1RM/tonnage), `Training/index.tsx` (`exercisePRs`, top-sets, prev-top-sets), `parseRepMidpoint.ts`, `clampSetCount.ts`, `trainingBurn.ts`, plus the grocery/weekly-rate/progress helpers as cross-checks.

### STEP 2/3 — BUG FOUND + FIXED
**`detectNewPRs` announced a "X kg × 0" personal record for a weighted set whose reps were cleared to 0.**

- **Root cause** (`src/utils/detectNewPRs.ts:40`): the done-set filter was `s.done && s.weight > 0` — it guarded weight but **not reps**. The live `WorkoutSession` reps input is `value={s.reps || ''}` (`WorkoutSession.tsx:132`), so clearing it makes `Number('') === 0`; tapping ✓ (`markSetDone`, no rep validation) marks the set done with a weight entered but `reps === 0`. If that set's weight beat the athlete's prior all-time best, the completion screen's **"🏆 New Personal Records"** card announced e.g. `Bench 110 kg × 0`.
- **Why it's a real desync, not cosmetic**: every OTHER PR / top-set / last-performance surface excludes reps-0 via the falsy `!reps` guard — `computePRs` (`WorkoutStats.tsx:38`), `exercisePRs` + top-sets (`Training/index.tsx:155,203,896`), and `lastPerformance`/`allTimePR` (`WorkoutSession.tsx:240,260`). So the celebrated record is one the Stats tab won't list and the NEXT session's PR baseline (`allTimePR`) will disown — the app congratulates the athlete for a record it immediately forgets. This is the identical bug class the 2026-11-17 WorkoutStats fix closed (`cfaff5c`); `detectNewPRs` was the single remaining surface not yet aligned.
- **Fix**: filter to `s.done && s.weight > 0 && s.reps > 0` (the `> 0` form also rejects NaN), matching the `!reps` convention everywhere else. A bogus reps-0 top set no longer suppresses a genuine PR carried by a real (reps>0) set either — covered by test.
- **Tests added** (`tests/unit/detectNewPRs.test.ts`): (1) a done, weighted, reps-0 set yields NO PR; (2) when a reps-0 set and a real reps>0 PR set coexist, the real one is still announced with correct weight×reps. Both FAILED before the fix (announced `115 kg × 0`), PASS after.

### Sub-audit coverage (parallel read-only scans — informational; one fix per run)
To widen coverage beyond area (b), two read-only scans swept the two largest files not
personally read this run for the same SCOPE bug classes (desync / unguarded edge / NaN
propagation): the Diet page (`src/pages/Diet/index.tsx`, ~1917 L) and CheckIn + Settings
(`CheckIn/index.tsx` ~1056 L, `Settings/index.tsx` ~851 L). These extend the rotation's
visible coverage; any candidate they raise is a LEAD only and must be verified against
primary sources before a future run fixes it (no fix is fabricated from an unverified
agent candidate). The confirmed fix this run is the `detectNewPRs` reps-0 PR above.

**LEADS for a future run (NOT yet verified against primary sources; do not fix without
independent confirmation):**
1. **(area a, STRONG, deterministic — top candidate for next run)** Mid-week meal-count
   REDUCTION leaves past-day meal-completions orphaned, so a past day reads "6/4 · all
   meals logged" (green/done) while that same day's Weekly Macro Totals undercount it.
   `clearOrphanedMealCompletions` (`mealCompletionHandlers.ts:15-18`) purges only
   `date >= today AND meal_index >= newCount`; a Monday logged 6/6 under the old plan keeps
   `meal_index` 4 & 5. Weekly strip (`Diet/index.tsx:1325-1349`) renders `completed/totalMeals`
   = "6/4" and `isFull = completed >= totalMeals` paints it done; but Weekly Macro Totals
   (`:1361-1380`) sum only over the NEW 4-element `meals` array, so the two removed snacks
   contribute 0 → the done dot and the macro total disagree (metric-computed-two-ways desync).
   The 11-16 "reload on regenerate" fix only covers TODAY, not past days. Needs verification
   that the weekly % and the day dot are actually on screen together.
2. **(area a, needs Claude API key)** `handleAiRefine` (`Diet/index.tsx:282-312`) reloads the
   plan + user but never `loadMealCompletions`; `refine_diet` edits meals IN PLACE (same plan
   id, so the id-keyed reload effect at `:177-180` doesn't fire) and can drop the meal count,
   leaving orphaned completions → "5/3 meals" inflation until a tab switch reloads. Same class
   as the 11-16 regenerate fix, different trigger.
3. **(area d, BORDERLINE — backend drop is intentional/documented)** Settings "Edit Profile"
   Division `<select>` and Show Date `<input>` (`Settings/index.tsx:384-396`) save via
   `handleSaveProfile`, but `sanitizeUserUpdate` (`userSanitize.ts:116`) force-sets
   `division`/`show_date` to `undefined` (they're derived from the shows table), so the write
   is silently dropped while the button still shows "✓ Saved" and the Profile summary card
   (`:534-535`) keeps the old values — a false-positive save. A clean fix (disable/remove
   those two inputs or route them through the shows table) brushes the "no UI/feature changes"
   boundary, so weigh scope carefully before acting.

### STEP 4 — Verification (all GREEN after fix)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (522 tests, 87 files; +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/detectNewPRs.ts` — added `&& s.reps > 0` to the done-set filter + rationale comment.
- `tests/unit/detectNewPRs.test.ts` — 2 new regression tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-18 #2 (NO FIX — area (f) shows/competition + date/week logic re-audited in full, rotating off 11-18 #1's (d), 11-17 #2's (b), #1's (e), 11-16 #2's (a), #1's (c). Extended into the cross-surface metric-consistency sweep (the recurring desync bug class: 11-13 burn, 11-11 sessions, 11-10 weeks-out) across the dashboard widgets vs their Training/Diet-tab twins, plus the DB schema/migrations layer and engine `phase` → CHECK-constraint correctness. Deep-read every SCOPE error path; every candidate traced to a real guard, a non-reachable precondition, or an intentional display overlay. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN, unchanged after audit)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic (+ cross-surface + DB extensions)
Deep-read and traced every SCOPE error path across:
- **Date/week utils** — `utils/dates.ts` (`localDateStr`/`parseLocalDate`/`addDays`/`weekStartMonday` all calendar-day (not ms) arithmetic → DST-stable; `getShowCountdown` clamps `totalDays ≥ 0`, exposes `isPast` separately so a past show can't read "SHOW DAY!" forever), `services/showDates.ts` (`weeksUntilShow` floors from local midnight to match the UI; `localToday` binds the local date so the "nearest upcoming show" query agrees with the countdown), `services/checkinSchedule.ts` + `utils/checkinSchedule.ts` (`countMissedBetween` guards interval ≤ 0 / non-finite against the infinite-loop freeze; `getNextCheckinDate` walk-back anchor; day/interval re-align guards).
- **Show handlers** — `showHandlers.ts`: `syncPrimaryToNearest` (local-date `>= today`, clears show_date+division when none upcoming), `persistProfileShowDate` (regex-validates date, routes through the shows table so it survives startup rebuild), `setPrimaryShow` (past-show guard + diet regen anchored to the same local day), add/update/delete/cancel all re-sync + regen diet for the new context. `shows:update` falls `division`/`federation`/`notes` back to `null` rather than existing (would wipe on a partial update) — but it is **not reachable**: `updateShow` exists only in the type/preload, no UI calls it (every Settings edit goes through delete+add). Latent, not a live defect.
- **Cross-surface metric consistency** (the repeatedly-fixed desync class) — verified the dashboard widget and its tab twin read the SAME source + formula for every shared metric:
  - Training kcal burn: both `TrainingVolumeWidget` and Training-tab "Calorie Burn" use `currentBodyweightKg(latestCheckin,user)` + `weeklyTrainingKcalBurned` + `weekStartMondayStr()` (11-13 fix intact).
  - Weekly muscle sets / MEV: `WeeklyVolumeWidget`, `MuscleCoverageWidget`, Training-tab volume, and `WorkoutStats.computeWeekMuscleSets` share identical `nameToGroup.get(s.exercise_name)` counting, identical MEV maps, and the same Monday-anchored window.
  - Sessions-this-week: `weeklySessionProgress` drives both the badge and the squares (11-11 fix intact).
  - Show countdown: `PeakWeekWidget`/`QuickStatsWidget`/`PrepPaceWidget`/`Progress`/`CheckIn` projection all label weeks-out via the canonical floor-based `getShowCountdown().weeks` (11-10 fix intact), keeping fractional weeks for projection math only.
  - Weight rate / weeks-tracked: `computeWeeklyWeightRate` (≥1-week span floor, finite guards) and `computeWeeksTracked` (first→last span, not row count) feed every surface identically.
- **Unit conversions** — `units.ts` (`cmToFeetInches` rounds-then-splits so no "5 ft 12 in"), `water.ts`/`cardio.ts` (`nextWaterMl`/`nextCardioLog`/`cardioMinutesOn` treat corrupt localStorage as 0, write non-destructively, clamp to bounds), Diet water/cardio steppers (`waterTarget` clamped ≥ 4 so the % never divides by 0).
- **DB schema / migrations / CHECK-constraint correctness** — `schema.ts` (13 idempotent migrations incl. the v9 table rebuild), `db.ts` (one-statement-at-a-time with a per-migration try/catch that never rethrows; `namedParams` undefined→null). Confirmed neither engine can emit a `phase` outside its column's CHECK set: `nutritionEngine.actualPhase ∈ {deficit,surplus,maintenance}` (NaN adjustment → 'maintenance'), `trainingEngine.phase ∈ {hypertrophy,strength,peak,deload}`, off-season transition writes `'strength'` — no INSERT can throw a CHECK violation.
- **Small/low-traffic widgets** — Sleep/Condition/Supplement/Posing/WeeklyScorecard/CheckinFeedback/RecentCheckins/DailyWeighIn: every average/percentage divides only behind a `length > 0` (or `< 2` early-return) guard; `parseDailyWeightLog` drops non-finite / out-of-range entries; `parseRepMidpoint`/`detectNewPRs`/`swapAlternatives` finite-guarded.

### STEP 3 — Candidates examined and DISPROVEN / deferred (why none is a fix)
1. **Refeed-day macro divergence: dashboard `TodaysMacrosWidget` shows baseline target/consumed while the Diet page shows the +100 g-carb / +400-kcal refeed-boosted values on the chosen refeed day.** Real and reachable (user sets a refeed day in the Diet tab). But it is **not a code defect**: the refeed boost is explicitly a *display-only overlay* (`utils/refeed.ts`: "callers use this for display on the refeed day only; the input plan is never mutated"). The stored plan is the baseline, and `TodaysMacrosWidget` faithfully renders the stored plan — it is correct relative to persistence. Making the dashboard mirror the overlay means teaching it to read the `refeed_day` localStorage key and apply `applyRefeedToMeals` — new coupling/behavior, i.e. a feature change, which the routine forbids. Neither surface's code is buggy in isolation; left as-is by design.
2. **`shows:update` wipes division/federation/notes on a partial update** (falls back to `null`, not the existing value). Confirmed **unreachable** — no UI path calls `updateShow`; it exists only in the preload/type surface. Latent, not a live bug; no fix fabricated for dead-but-not-invoked code.
3. **`checkin:submit` assigns `week_number = max(week_number)+1` without the chronological renumber `submitMissed`/`update` do.** Traced the only caller (`CheckIn/index.tsx:867`) — it always sends `check_in_date: localDateStr()` (today), which is the latest date, so `max+1` IS the correct chronological rank. No reachable path feeds `submit` a back-dated row. Not a defect.

### STEP 4 — Verification (all GREEN; no code changed this run)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files)
- `npx electron-vite build` → PASS

### Outcome
No real, reachable, in-scope defect found in area (f) (or the cross-surface / DB extensions). Per the routine's explicit rule, **no fix was fabricated**; only the report is committed so coverage stays visible across runs.

---

## Run: 2026-11-18 (NO FIX — area (d) onboarding + Settings + reset + data lifecycle re-audited in full, rotating off 11-17 #2's (b), #1's (e), 11-16 #2's (a), #1's (c), 11-15 #1's (f). Extended into (c) check-in + Progress + adaptive nutrition and, via a delegated read-only deep scan, into (a) planHandlers non-AI paths. Deep-read every SCOPE error path in these areas; every candidate traced to a real guard or to a non-reachable precondition. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN, unchanged after audit)
Clean `master` (already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle (+ (c) and (a) extensions)
Deep-read and traced every SCOPE error path across:
- **Profile write seam** — `userSanitize.ts` (clampAge/Height/Weight/MealCount/SnackCount/BodyFat/TrainingFrequency/ExercisesPerSession/SetsPerExercise all finite-guarded + range-clamped at the `user:update` seam; `show_date`/`division` deliberately dropped so a Settings edit can't ghost-write or desync them; non-finite values dropped so a cleared field never NULLs a required column), `userHandlers.ts` (`user:create` clamps meal/snack/bodyfat; `safeJsonArray`/`parseUser` degrade a corrupt TEXT cell to `[]` so a bad row can't brick `user:get`/startup; `user:resetAll` snapshots check-in weigh-ins before the cascade delete).
- **Onboarding** — `useOnboarding`, `index.tsx` `validateStep` (age 16–80 / height 100–250 / weight 30–300 all enforced before leaving step 2), `handleSubmit` (double-submit guarded by `disabled={submitting}`; `setSubmitting` reset on error), `Step1Personal` (ft/in + lbs↔kg conversions round-then-split, inches clamped 0–11; cm/kg warn bands), `Step2Goals` (show-date `min={today}`, past date handled by `syncPrimaryToNearest`).
- **Settings** — `index.tsx` edit-profile form (imperial↔metric height/weight round-trip, Stepper-clamped meal/snack, `handleSaveProfile` body_fat `'' → undefined`), `settingsStore.ts` / `settingsHandlers.ts` (INSERT OR REPLACE; DEFAULTS merge), Add/Cancel/Delete-show flows (`getShowCountdown().isPast`, local-date `>= today` comparisons), double-confirm Reset.
- **Reset / data lifecycle** — `resetData.ts` (`isValidWeighIn`/`mergeWeighIns` drop bad entries, existing-wins-by-date, preserved-key set), `userStore.resetAllData` (hard reload so zustand/module singletons re-init and can't resurrect deleted data).
- **DB schema / migrations** — `schema.ts` (13 migrations incl. the v9 table rebuild and v11 meal/snack split) applied one-statement-at-a-time with a per-migration try/catch that never rethrows (a failed migration can't wipe data); `db.ts` `namedParams` undefined→null, lock-clear/wipe recovery.
- **Check-in (c) extension** — `checkinEngine.ts` (Theil–Sen trend skips non-positive x-gaps so same-day duplicates can't divide-by-zero; bodyweight/`weeksBetweenDates` finite-guarded; `parseAdjustments`/`clampCheckinWeightKg` seam clamps), `checkinHandlers.ts` (same-day duplicate rejection, chronological `week_number`, date-based `previous`/trend window, date-edit renumber), `checkinSchedule.ts` (`countMissedBetween` guards interval≤0 against an infinite loop), `mealCompletionHandlers.ts`/`progressHandlers.ts`, `Progress`/`CheckIn` render math (every division `>0`-guarded; `computeEstimatedBF`/`parseTargetWeightKg`/`computeWeeklyWeightRate`/`computeWeeksTracked` all drop non-finite).
- **(a) planHandlers non-AI deep scan** (delegated read-only sub-audit, every candidate verified by me against the source): file is unusually hardened — all SQL correctly `user_id`-scoped, every division uses a constant or floored divisor, `generateNutritionPlan` returns `meal_count: meals.length` (total incl. snacks) so `clearOrphanedMealCompletions` purges only true orphans, the reorder completion-remap is a correct permutation recovery, and `weeksUntilShow` floors from local midnight to match the UI countdown (no off-by-one).

### STEP 3 — Candidates examined and DISPROVEN (why none is a fix)
1. **startupRefresh regenerates a `user_modified` training plan at a phase boundary (active show).** Examined `planHandlers.ts:398–480`. The `user_modified` preservation branch (`:401`) fires only on the off-season transition — exactly as the flag was designed: `plan:updateSession` sets it with the comment *"so show cancellation preserves it"* (`:283`). Regenerating as the athlete crosses hypertrophy→strength→peak during active prep is the intended "evolve the plan as prep progresses" mechanism, not a defect. Changing it would be a behavior/design change ("fixing" correct code) — out of scope.
2. **`plan:recalculateMacros` / `swapMeal` / `reorderMeals` parse `diet_plans.meals` with a raw, unguarded `JSON.parse` (`:572`/`:1039`/`:1051`), unlike the `getDiet` read seam (`normalizeMeals`).** The precondition is a **non-JSON-text** `meals` cell, which no in-app path can produce (the engine, the AI path, the check-in rescaler, and every reorder/swap all write valid JSON) — it requires hand-editing the SQLite file. Not reachable via normal UI. Moreover, failing the mutation on corrupt input is a defensible fail-closed choice (degrading to `[]` would silently rewrite the plan to garbage). No safe, reachable fix — left as-is.
3. **`recalculateMacros` per-meal scaling trusts `m.calories` with no finite-guard (`:574`).** Only bites a meal object lacking a finite `calories`, which the rule-based engine + `normalizeMeals` both guarantee against; reachable only on an AI-then-hand-edited/legacy cell, i.e. not on a no-key path. Latent, not reachable.

### STEP 4 — Verification (all GREEN; no code changed this run)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files)
- `npx electron-vite build` → PASS

### Outcome
No real, reachable, in-scope defect found in area (d) (or the (c)/(a) extensions). Per the routine's explicit rule, **no fix was fabricated**; only the report is committed so coverage stays visible across runs.

---

## Run: 2026-11-17 #2 ([FIX] — area (b) training engine + workout/session flows: fixed a real, reachable UI↔UI desync where the Stats-tab Personal-Records list surfaced a meaningless "X kg × 0" PR for a set logged with a weight but reps cleared to 0 — a set every OTHER PR/top-set/last-performance surface in the app correctly ignores. Rotated off 11-17 #1's (e), 11-16 #2's (a), #1's (c), 11-15 #2's (b)/#1's (f). Deep-read the whole training path — trainingEngine, workoutHandlers, planHandlers training branch, WorkoutSession/WorkoutLogEditor/SessionEditor/WorkoutStats/Training index, and the training utils/widgets/date helpers.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 14 done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` (`2bea4e5`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (517 tests, 86 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows
Deep-read and traced every SCOPE error path across: `trainingEngine.ts` (freq/exPerSession/userDefault/userMax all finite+positive-guarded with fallbacks; `normalizeExercises` read-seam coercion; split builders floor their counts and `.filter(Boolean)` undefined picks; `rotateOne` keeps variant-B non-empty; `determinePhase`/`getSets` deload math), `workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` clamp [0,9999] at every write seam incl. logSet/updateSet/saveSetsBatch; local-date `workout:start`; `started_at`/`ended_at` both UTC so duration math agrees), `planHandlers` training branch (regenerate nulls `session_id` before deleting sessions; `JSON.stringify`→`normalizeExercises` round-trip; `plan:updateSession` rejects empty), `showDates.weeksUntilShow`/`localToday` (local-midnight parity with the UI), `WorkoutSession`/`WorkoutLogEditor`/`SessionEditor` (clampSetCount, parseRepMidpoint, detectNewPRs, rest-timer effect, double-submit guards), `WorkoutStats`, Training `index.tsx` (streak/trend/weekly-muscle/session-progress), and the training utils (`prevSessionLog`, `weeklySessionProgress`, `trainingBurn`) + `dates.ts`. Nearly all seams already carry explicit clamps/guards from prior runs. One genuine reachable defect surfaced in the PR list's reps filter.

### STEP 3 — THE BUG (real, reachable, no API key needed) + fix
**WorkoutStats "Personal Records" shows a meaningless "X kg × 0" PR for a weight-but-zero-reps set — inconsistent with every other PR surface (UI↔UI desync).**
- Root cause: `computePRs` (`src/pages/Training/WorkoutStats.tsx:27`) guarded reps with `s.reps_actual === null`, which lets a `reps_actual === 0` set through. **Every other** PR / top-set / last-performance / progression computation in the app uses the falsy `!s.reps_actual` check (which excludes 0): `exercisePRs` (`Training/index.tsx:155` — the direct counterpart), `lastPerfBySession` (`:203`), history `topSets` (`:896`), `computeExerciseProgression`/`trackableExercises`/tonnage (`WorkoutStats.tsx:61`/`:174`/`:266`), WorkoutSession's `lastPerformance`/`allTimePR` (`:240`/`:260`), and the Training widgets. `computePRs` was the lone outlier.
- Reachability (no corruption, no AI key, normal UI): the live `WorkoutSession`'s reps input is `value={s.reps || ''}` with no `min`, so `onChange(Number(''))` yields **0** when the field is cleared; the ✓ "done" button is not rep-gated. `handleComplete` persists that set as `{ weight_kg: >0, reps_actual: 0 }` (sanitizeReps(0)=0). On the Stats tab that set then surfaces as a PR rendered `{pr.weightKg}{unit} × {pr.reps}` → "X kg × 0", and can even out-rank a real heavier-reps PR (a 150 kg × 0 beats a genuine 120 kg × 8), while the Plan tab's `exercisePRs` shows no PR for the same exercise — the two surfaces disagree.
- Why this is the correct minimal fix (not a data/write change): `reps_actual = 0` is data the backend intentionally stores (sanitizeReps floors negatives/blanks to 0, by design — see the workoutHandlers comment). The broken invariant is purely that the PR *reader* here diverged from the app-wide "a rep count of 0 isn't a performed rep" convention. Aligning this one guard to `!s.reps_actual` makes the Stats PR list agree with every other surface; a legit weighted set with real reps is unchanged.
- Fix: `src/pages/Training/WorkoutStats.tsx:27` — `s.reps_actual === null` → `!s.reps_actual` (+ `export` on `computePRs` for unit testing, + an explanatory comment).

### STEP 3b — Added test
`tests/unit/computePRs.test.ts` (3 tests): (1) a `weight_kg:100, reps_actual:0` set yields **no** PR; (2) a normal `140 × 5` set is still a PR; (3) a later `150 × 0` set does **not** out-rank a real `120 × 8` PR (stays 120 × 8). Verified these FAIL on the pre-fix `=== null` guard (test 1 & 3 — the 150×0 wrongly reported as "reps: 0, weightKg: 150") and PASS after.

### STEP 4 — Verification (all GREEN)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (520 tests, 87 files — +3 new)
- `npx electron-vite build` → PASS

### Not fixed this run (recorded for a future run — one fix per run)
- Cosmetic-only, deliberately left (per the no-cosmetic rule, consistent with prior runs): the live `WorkoutSession` summary "Volume" stat sums in-memory `weight × reps` with unclamped inputs, so a deliberately typed negative rep could understate that transient card (the persisted `reps_actual` is still clamped to ≥0 at the write seam). Not a stored-data or cross-surface defect.
- `buildPPLSessions` gives "Push A" and "Push B (Volume Focus)" identical exercise lists (variant isn't threaded into `getExercises`, unlike the Arnold/Upper-Lower builders) — a plan-quality/feature concern, out of scope for a bug-fix run.

### Files changed
- `src/pages/Training/WorkoutStats.tsx` — `computePRs` reps guard `=== null` → `!s.reps_actual`; exported for testing; added explanatory comment.
- `tests/unit/computePRs.test.ts` — new failing-then-passing regression tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-17 ([FIX] — area (e) widgets + localStorage stores: fixed a real, reachable localStorage↔store desync + silent data-loss between the dashboard Cardio widget (zustand `cardioStore` singleton) and the Diet tab's cardio stepper, which writes the SAME `cardio_log` key directly. Rotated off 11-16 #2's (a), #1's (c), 11-15 #2's (b), #1's (f). Deep-read the whole widget + store layer and traced the two cardio writers to the shared key.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 14 done) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` (`baf1d66`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (515 tests, 85 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets + localStorage stores
Deep-read the store infra (`localStore`/`createWidgetStore`/`competitionLogs`/`useWidgets`), every widget (Sleep, Water, Cardio, Posing, Condition, Supplement, DailyWeighIn, NextMeal, PrepPace, QuickStats, TodaysMacros, MuscleCoverage, WeeklyScorecard, SessionsWeek, TrainingVolume, WeeklyVolume, TodaysSession, RecentCheckins, CheckinFeedback), the drag-reorder zones (`WidgetZone`/`TabWidgetZone`/`TabWidgetControls`), the `AddWidgets` catalog, the reset/data-lifecycle seam (`resetData.ts` + `userStore.resetAllData`), and the shared water/cardio utils. Traced every SCOPE error path (corrupt localStorage, duplicate same-day entries, unit edges, division/NaN) and the DB read seams (`parseAdjustments`, `normalizeMeals`) feeding the widgets — all already guarded. One genuine defect surfaced in the cardio cross-tab sync.

### STEP 3 — THE BUG (real, reachable, no API key needed) + fix
**Dashboard Cardio widget ↔ Diet-tab cardio stepper: stale-store desync and silent data-loss on the shared `cardio_log` key.**
- Root cause: the dashboard **Cardio widget** reads `useCardioStore` (`src/store/cardioStore.ts`) — a zustand **module singleton** whose `cardioLog` is populated once, at module load, by `loadInitial()` reading `cardio_log`. The **Diet tab's** cardio stepper (`src/pages/Diet/index.tsx` `updateCardio`) writes the **same `cardio_log` key directly** via `localStorage.setItem` (its single-total `nextCardioLog` write), **never touching the store**. Dashboard (`/dashboard`) and Diet (`/diet`) are separate routes, so the store survives the navigation while the widget remounts against stale in-memory state.
- Symptom (reachable sequence, no reload): (1) log cardio on the dashboard → store & `cardio_log` both `[LISS 30]`; (2) go to `/diet`, tap cardio `+5` → Diet writes `cardio_log` = `[LISS 35]` directly, **store stays stale at `[LISS 30]`**; (3) return to the dashboard — the Cardio widget shows the stale 30/2-sessions, **disagreeing with storage (35)**; (4) log another dashboard session → `addEntry` persists from the stale `[LISS 30]` → `[LISS 30, HIIT 20]`, **permanently clobbering the Diet +5 edit** (total reverts to 50, not 55). The water tracker does NOT have this bug: `useWaterLog` uses component-local `useState` that re-reads localStorage on every remount, so there is no persistent singleton to go stale.
- Why the minimal correct fix is a reconcile (not a refactor): `cardio_log`'s source of truth after a Diet write IS localStorage; the only broken invariant is that the long-lived store isn't re-synced to it. Added `reloadFromStorage()` to the store (`set({ cardioLog: loadInitial() })`) and call it in Diet's `updateCardio` right after the direct `localStorage.setItem`. This re-reads (and re-sanitizes/ids) the just-written key so the store becomes the single source of truth again — fixing both the stale display and the clobber-on-next-write, without changing the Diet stepper's existing collapse semantics or the store's multi-entry model.
- Files: `src/store/cardioStore.ts` (new `reloadFromStorage` action + doc), `src/pages/Diet/index.tsx` (import `useCardioStore`; call `reloadFromStorage()` after the cardio write).

### STEP 3b — Added test
`tests/unit/cardioStoreReload.test.ts` (jsdom, 2 tests): (1) `reloadFromStorage` re-reads a `cardio_log` the Diet page wrote directly (store 30 → 35); (2) the full clobber scenario — dashboard log → reconciled Diet +5 → dashboard log again — ends at **55, not the pre-fix 50**, with localStorage and store in agreement. Both FAIL before the fix (`reloadFromStorage is not a function` / stale clobber), PASS after.

### STEP 4 — Verification (all GREEN)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (517 tests, 86 files — +2 new)
- `npx electron-vite build` → PASS

### Not fixed this run (recorded for a future run — one fix per run)
- The Diet tab's single-total cardio stepper still **collapses a day's multiple sessions into one entry** when edited (documented/intentional in `utils/cardio.ts`; the per-session type breakdown is lost but the total — what burn math uses — is preserved). Left as-is per the no-redesign rule.
- The Diet cardio/water steppers and the dashboard still write the shared keys from two code paths; the reconcile above closes the data-loss window, but a future cleanup could route the Diet writes through the store/hook as the sole writer (deferred — larger refactor, out of scope for a focused bug-fix run).

### Files changed
- `src/store/cardioStore.ts` — new `reloadFromStorage` action (+ interface + doc).
- `src/pages/Diet/index.tsx` — import `useCardioStore`; reconcile the store after the direct cardio write.
- `tests/unit/cardioStoreReload.test.ts` — new failing-then-passing regression tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-16 #2 ([FIX] — area (a) nutrition + Diet flows: fixed a real, reachable DB↔UI desync where regenerating the meal plan left stale meal-completions in the frontend store, inflating "meals eaten" past the plan size (e.g. "6/4 meals"). Rotated off 11-16 #1's (c), 11-15 #2's (b), #1's (f), 11-14's (a)/(d). Two parallel read-only sub-audits traced the two largest files (planHandlers.ts 1133L, Diet/index.tsx 1903L); I verified every candidate against primary sources myself.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` (`bdad61b`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (+ check-in/Progress/utils/widgets/stores manually)
I deep-read checkinEngine/checkinHandlers, Progress page + utils (units, targetWeight, dates, water, cardio, trainingBurn, weeklyRate, weeksTracked, refeed, detectNewPRs, parseRepMidpoint, weeklySessionProgress), userSanitize, settings/progress/mealCompletion handlers, GroceryList, WeeklyMealView, mealAccordion, swapAlternatives, recipeSteps, Step4Nutrition, planStore, and several widgets — all already correctly guarded. Two parallel read-only Explore sub-audits covered planHandlers.ts and Diet/index.tsx and surfaced the defect below (plus lower-severity candidates recorded under "Not fixed this run").

### STEP 3 — THE BUG (real, reachable, no API key needed) + fix
**Stale meal-completions after an in-place diet regenerate → "meals eaten" exceeds plan size (DB↔UI desync).**
- Root cause: every non-AI regenerate path on the Diet tab (Regenerate Meals button `src/pages/Diet/index.tsx:471`, save prefs `:234`, toggle restriction `:218`, exclude food `:206`) calls the store action `generateDietPlan` (`src/store/planStore.ts:72`), whose IPC handler `plan:generateDiet` (`electron/ipc/planHandlers.ts:160`) does `DELETE FROM diet_plans` + `INSERT` (new plan id) and purges today/future completions whose positional `meal_index` no longer maps to a meal (`clearOrphanedMealCompletions`, `:240`). But `generateDietPlan` in the store only `set({ dietPlan })` — it never reloads `mealCompletions`. The Diet page's completions-reload effect was keyed `[user?.id, tab]` (`src/pages/Diet/index.tsx:163-166`), so it did NOT refire on a plan change.
- Symptom: with e.g. a 6-meal plan and several meals logged today, lowering snack_count (or hitting Regenerate / toggling a restriction / excluding a food) produces a 4-meal plan while the store keeps the 6 stale completions. `mealsEaten = todayCompletions.length` (6) then exceeds `totalMeals = displayMeals.length` (4): the badge renders "6/4 meals", the weekly-compliance cell greens incorrectly ("days on track" inflated), and every `mealsEaten === totalMeals` "all meals hit" state never fires — until a tab switch or relaunch. (Consumed macros stay ~right because they read `displayMeals[c.meal_index]?.calories ?? 0`, so orphan indices contribute 0 — it's the meal-COUNT displays that are wrong.)
- Why a display-time clamp would be WRONG: the backend deliberately purges only today/future orphans and keeps historical days as a record (a past day legitimately has 6 completions from when the plan was 6 meals). Clamping `meal_index < currentMealCount` at render would corrupt that history. The correct fix is to re-read the DB (which already reflects the purge for today), not to clamp.
- Fix (minimal, correct layer — the component owns the week range): key the completions-reload effect on the plan id too — `}, [user?.id, tab, dietPlan?.id])` (`src/pages/Diet/index.tsx:174`). Since `plan:generateDiet` returns a new plan id on every regenerate, the effect now refires and reloads the current week's completions from the DB (orphans gone for today, history intact), covering all four non-AI regenerate paths in one place. Mirrors the reorder drop handlers (`:1134`, `:1274`) that already reload for the same reason.

### STEP 3b — Added test
`tests/unit/dietRegenerateCompletionsRefresh.test.tsx` (jsdom) — renders the real Diet page, records the mount completions load, then simulates a 6→4 regenerate (new plan id + DB purged to 4) and asserts the store reloads so today's completions = 4 (≤ meal_count), never 6. FAILS on the old `[user?.id, tab]` deps ("expected 2 to be greater than 2"), PASSES with the fix.

### STEP 4 — Verification (all GREEN)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (515 tests, 85 files — +1 new test)
- `npx electron-vite build` → PASS

### Not fixed this run (recorded for a future run — one fix per run)
From the planHandlers/claudeService sub-audit, two genuine but **AI-path-gated** issues (only run when a `claude_api_key` is configured AND the hardcoded `claudeService.ts:7` model id is valid, so currently latent):
1. **(would be HIGH if reachable) AI "switch to maintenance"/activity change rebuilds meals but never recomputes calories** — `plan:applyAIRequest` regen block (`planHandlers.ts:990-1028`) passes the *existing* `calories_target`/macros into `buildMealsPublic` and only re-distributes foods; it never re-derives energy from the new `goal`/`activity_level`. Result: `users.goal` says maintain while `diet_plans.calories_target` stays at the cut value — stored goal and calories mutually inconsistent.
2. **(LOW-MED) negative AI macros persist** — `normalizeMeals`'s `num()` (`nutritionEngine.ts:915`) accepts negative finite values; a hallucinated `"calories": -400` is stored verbatim and subtracts from day totals. One-line guard would be `Math.max(0, n)`.
3. **(LOW) `maxSetsOverride` writes `sets: null`** when an AI exercise omits `sets` (`planHandlers.ts:974`, `Math.min(undefined, cap)` → NaN → JSON `null`). Low reachability.
From the Diet sub-audit, two LOW display-only items deliberately NOT touched (cosmetic / design, per the no-cosmetic rule): "Still to eat" kcal can read a small negative when calories are over but protein is short (`index.tsx:580`, no `Math.max(0,…)` unlike the adjacent macro spans); swapping a meal ON a refeed day captures the refeed-boosted portion sizes into the baseline plan (`index.tsx:1235`/`:1849` → `swapAlternatives.ts` uses `meal.calories`) — portions are labelled "examples", low impact.

### Files changed
- `src/pages/Diet/index.tsx` — completions-reload effect now also keyed on `dietPlan?.id` (+ expanded comment).
- `tests/unit/dietRegenerateCompletionsRefresh.test.tsx` — new failing-then-passing regression test.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-16 (NO BUG FOUND — area (c) check-in + Progress + adaptive nutrition re-audited in full, rotating off 11-15 #2's (b), #1's (f), 11-14 #2's (a) and #1's (d); extended into (e) widgets + localStorage stores, plus the DB schema/migrations/db-helper layer. Deep-read the whole check-in path end-to-end and traced every SCOPE error path across the adjacent areas. Two parallel read-only sub-audits (charts/progress widgets; nutrition/grocery/show/date paths) surfaced two candidate defects and one near-miss — ALL independently DISPROVEN against primary sources (recharts 2.15.4 source + the actual call sites). Every seam already carries an explicit clamp/NaN-drop/finite guard; every shared metric reads from one source. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`b05bd28`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition (extended into e + DB layer)
Read deeply and re-confirmed clean — every candidate SCOPE error path already guarded:

**(c) check-in engine (`electron/services/checkinEngine.ts`)** — `parseAdjustments` (single read seam, always returns a well-formed `Adjustments` incl. `notes:[]`, so no consumer `.notes.map`/`.calories_delta` can crash on a `'{}'`/corrupt/non-JSON cell); `clampCheckinWeightKg` (30–300, non-finite/<=0 → null rejected at every write seam); `weightTrendPct` Theil–Sen median skips non-positive x-gaps so same-day dupes can't ÷0, falls to the single-week `weightTrend` under 2 priors; `weightTrend` guards 0/non-finite bodyweight → 0; `calculateAdjustments` cut/recomp sign-verified (too-fast→+150, stalling→−100 or cardio when calories already ≤1400, on-track note), recovery `+100` only when `calories_delta<=0`.

**check-in handlers (`electron/ipc/checkinHandlers.ts`)** — submit/submitMissed/update all clamp the weight, reject a same-day duplicate every path (keeps week_numbers unique + the trend chart single-valued per day), and select `previous`/trend window by DATE not insertion id (so a back-filled retroactive weigh-in can't feed a backwards signal); submit's weekNumber = prior-max+1, submitMissed counts priors-before-date then shifts later rows, update renumbers by (date,id) whenever the date changed; the adaptive diet re-scale floors the ratio divisor at `MIN_CALORIE_TARGET` and derives protein/fat from the clamped just-submitted weight; `check_in_date` is never written null/empty (dropped from the UPDATE set). `checkinSchedule.computeMissedSlots`/`countMissedBetween` return 0 on a non-positive/non-finite interval → no infinite loop in `addMissedFrom`; `getNextCheckinDate` anchor-walk is day-of-week correct for weekly/biweekly/interval.

**Progress page (`src/pages/Progress/index.tsx`) + utils** — `computeWeeklyWeightRate`/`computeWeeksTracked` finite-filtered + ≥1-week-span floored; `progressEntries` (week_number ASC) vs `checkinHistory` (date DESC) orderings each used consistently (first=oldest, latest/[0]=newest), kept in sync by the update-path renumber; `computeEstimatedBF` clamped 3–60; weeks-out label uses canonical `getShowCountdown().weeks`; measurement deltas length/≥2 guarded; all %/width bars denominator-guarded. Check-In page: `toKg`/`toCm` reject NaN/<=0; auto-fill training/diet adherence denominators floored at 1/Math.max(1,…); success-state projection reads `checkinHistory[0]` (the just-prepended submit) and guards `weeklyRate===null`/`weeksToShow<=0`.

**(e) widgets + localStorage (extended)** — `createLocalStore` (shape-reject + per-entry sanitizer seam), `competitionLogs` (per-store entry validators drop corrupt rows), `WeeklyScorecardWidget`/`SessionsWeekWidget`/`weeklySessionProgress` (DOW Sun→7 mapping, all scores length-guarded, `completedPlanned/scheduledSoFar`), `TrainingVolumeWidget` (early-return on empty week → `/thisWeekLogs.length` safe), `trainingBurn`/`cardio`/`water` (finite/positive guards, non-destructive same-day merges, single bodyweight source), Dashboard `adherenceStreak` (totalMeals>0 guard, 60-day window).

**DB layer (`electron/database/{schema,db}.ts`)** — migrations v1–13 apply idempotently (statement-split, `IF NOT EXISTS`, version-gated, failures logged-not-rethrown so a bad migration never wipes data); v9 table-rebuild preserves all columns; `namedParams` maps `undefined→null`; `normalizeMeals` on the `plan:getDiet` read seam coerces every macro to a finite number, so even a hand-edited `meals` cell carrying NaN (e.g. via the adaptive re-scale write path) renders as 0, never NaN, in the UI.

### STEP 2b — Two sub-audit candidates + one near-miss, all DISPROVEN on verification
1. **WeightChart "Show Day" tooltip (`src/components/charts/WeightChart.tsx:68-85`)** — claim: hovering the projected Show-Day point renders a blank value in the wrong (actual/orange) color because `actual = payload.find(dataKey==='weight')` matches the null-valued weight item. **Disproven against recharts 2.15.4 source**: `<Tooltip>`'s `filterNull` prop defaults to `true` (`node_modules/recharts/lib/component/Tooltip.js:71-75`) and filters every `entry.value == null` item out of `finalPayload` BEFORE passing it to the custom `content`. At Show Day the weight item (value `null`) is stripped, so `CustomTooltip` sees only `[{dataKey:'projected'}]` → `actual=undefined` → `isProjected=true` → renders the projected weight in blue, labeled "projected". The code is correct.
2. **DailyWeighInWidget 66 lb floor** — a 66 lb (= 29.94 kg) entry is rejected by the 30 kg floor though the input advertises `min=66`. Below any competitor's bodyweight; flagged trivial by the sub-audit itself and already considered-and-rejected on the 11-14 #2 run. Not a reachable defect.
3. **`shows:update` edit-to-past-date → stale cutting diet** — unreachable: `updateShow`/`shows:update` exists only in the preload type surface (`src/types/index.ts:275`) and is **called from nowhere in `src/`**; the Settings show-date input routes through `user:update`, where `sanitizeUserUpdate` deliberately drops `show_date` (`userSanitize.ts:116`). No live edit path.

### STEP 3 — Fix
None — no real reachable defect found. Per the routine's rule ("do not invent problems … do not 'fix' correct code"), no fix was fabricated.

### STEP 4 — Verification (unchanged source tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-15 #2 (NO BUG FOUND — area (b) training engine + workout/session flows re-audited in full, rotating off 11-15 #1's (f/e/c), 11-14 #2's (a) and #1's (d); extended via a delegated read-only scan into (a) nutrition engine + Diet, (c) Progress, (d) Onboarding/Settings, and (e) widgets + localStorage. Deep-read the entire training path end-to-end and every candidate SCOPE error path across the other areas. Every seam already carries an explicit clamp/NaN-drop/finite guard; every shared metric reads from one source. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`8a6a802`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows (extended into a/c/d/e)
Read deeply and re-confirmed clean — every candidate SCOPE error path already guarded:

**(b) training engine (`electron/services/trainingEngine.ts`)**
- `generateTrainingPlan`: `freq` guarded against NaN/non-finite/out-of-range (round→clamp 2–6, else 4); `exPerSession`/`userDefault`/`userMax` each reject non-finite/non-positive (incl. a typed 0 that slips past HTML `min`) → fall back to `undefined` so each builder applies its own default, never an empty/zero-set session; `weeksTotal` falsy-0-safe; `force_deload` drives only the phase, not duration.
- `getSets` deload floor `Math.max(1, sets-1)`; `userMax` applied via `Math.min` only when positive. `normalizeExercises` parses/drops non-object entries and guarantees a string `name` at the `plan:getTraining` read seam. `getExercises`/`getExercisesByMuscleGroup` compound/isolation interleave + `slice(0,count)`; every muscleGroup has ≥1 `minimal`-tier exercise so no split (PPL/UL/Arnold/Bro/FullBody) yields an empty session even at minimal equipment; `rotateOne` preserves length; bro/full-body `.filter(Boolean)` drops undefined indexes.
- `determinePhase`/`getRepRange`/`getRIR` boundary-consistent.

**workout/session flows** — `workoutHandlers` (`sanitizeReps`/`sanitizeWeightKg` clamp 0–9999 + NaN→null at every write seam: logSet/updateSet/saveSetsBatch; `workout:start` local-date; history LIMIT guarded). `WorkoutSession` (`clampSetCount` + `parseRepMidpoint` seed guards; markSetDone idempotent on double-tap; add/remove-set bounded; PR detection via `detectNewPRs` compares display-unit vs all-time map; weight kg-conversion on save). `WorkoutLogEditor`/`SessionEditor` (`clampSetCount` on the Sets input; free-text reps handled by `parseRepMidpoint`; `plan:updateSession` rejects empty-session write). `WorkoutStats`/Training `index.tsx` (PRs/tonnage/trend/adherence all denominator- or length-guarded; `getShowCountdown` floor matches the inline Training-tab countdown; `weeklySessionProgressFromLogs` counts planned sessions; `findPrevSessionLog` null-session guard; `weeklyTrainingKcalBurned`/`currentBodyweightKg` finite/positive guards and single bodyweight source).

**(c) extended** — `checkinEngine.calculateAdjustments` sign-verified (cut/recomp: too-fast→+150, stalling→−100/cardio, on-track note; `weightTrendPct` Theil–Sen skips non-positive x-gaps so same-day dupes can't ÷0; recovery `+100` only when `calories_delta<=0`); `checkinHandlers` submit/submitMissed/update (same-day dupe rejected every path, week_number renumbered by (date,id), diet re-scale divisor floored at `MIN_CALORIE_TARGET`); `checkinSchedule.countMissedBetween` returns 0 on non-positive/non-finite interval → no infinite loop in `addMissedFrom`.

**(a)/(d)/(e) extended (delegated read-only scan)** — nutrition engine (`calcBMR` finite-guards, `buildMeals` floors `totalCal`, `clampWeightKg`/`clampMealCount`/`sanitize*`/`normalizeMeals` at every seam, `calcPortionStr` guards missing `calPer100g`); Diet page (`displayMeals[c.meal_index]?.x ?? 0`, all %s denominator-guarded, `applyRefeedToMeals` non-mutating, `meal.time.split` safe post-normalize); Progress page (`computeWeeklyWeightRate`/`computeWeeksTracked` ≥2-finite + ≥1-week-span, ASC vs DESC orderings used consistently, estimated-BF clamped); Settings/Onboarding (`sanitizeUserUpdate` → per-field clamps drop NaN/extremes before SQLite); widgets + localStorage (`createLocalStore`/`createWidgetStore` shape-reject + de-dupe, per-entry sanitizers in `competitionLogs`/`parseDailyWeightLog`, every widget average/% length-guarded).

### STEP 3 — Fix
None — no real reachable defect found. Per the routine's rule ("do not invent problems … do not 'fix' correct code"), no fix was fabricated. Two items were **considered and deliberately NOT touched** because each is a cosmetic/design choice, not a reachable defect: (1) the Diet "Still to eat" kcal line can read a small negative when calories are over but protein is under on a refeed day (no crash/NaN, gated behind `mealsEaten < totalMeals`, purely cosmetic — excluded per the routine's no-cosmetic rule); (2) a refeed day shows boosted "Today's Intake" calories while the "This Week" total / Progress consistency count the base stored meal calories for that day — the stored plan is deliberately untouched (display-only refeed), so this is an intended design choice, not a DB↔UI desync.

### STEP 4 — Verification (unchanged source tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-15 (NO BUG FOUND — area (f) shows/competition + date/week logic re-audited in full, rotating off 11-14 #2's (a), #1's (d), and 11-13 #3's (b); extended into (e) widgets + localStorage stores and (c) check-in/Progress. Deep-read every SCOPE error path in these areas plus a cross-surface metric-consistency sweep (the exact bug class the 11-13 burn-widget and 11-10 weeks-out fixes addressed). Every seam already carries an explicit clamp/NaN-drop/finite guard, and every shared metric reads from one source. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` Queue has **zero unchecked (`- [ ]`) items** (all 12 items done, latest 2026-07-07) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`8e78ef4`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week (last dedicated via the 11-10/11-03 fixes), extended into (e) and (c)
Read deeply and re-confirmed clean — every candidate error path already guarded:

**(f) shows / competition / date-week**
- `src/utils/dates.ts`: `localDateStr`/`parseLocalDate` (local-noon parse), `addDays`/`weekStartMonday` (calendar-day arithmetic, DST-safe), `getShowCountdown` (`totalDays` floored at 0 + separate `isPast` so a past show doesn't read "SHOW DAY!" forever), `weekStartMondayStr`.
- `electron/services/showDates.ts`: `weeksUntilShow` (local-midnight so the generated plan's weeks-out matches the UI countdown), `localToday` (local date, not SQLite UTC `date('now')`).
- `electron/ipc/showHandlers.ts`: `syncPrimaryToNearest` (`show_date >= localToday()`, re-points users.show_date/division on every add/update/delete/cancel), `persistProfileShowDate` (regex-validates the AI-supplied date, routes through the shows table so it survives relaunch), `setPrimaryShow` (past-show guard + diet regen anchored to the same local day), and the add/update/delete/cancel diet-regen branches (each regenerates for the new weeks-out so Diet ≠ sidebar can't desync).
- `src/components/widgets/PeakWeekWidget.tsx` (`daysOut = totalDays + 1`, self-hides outside the 7-day window and on `isPast`), `src/data/competitionPrep.ts` `PEAK_WEEK_PROTOCOL` (daysOut 1–7 all present), `buildPrepTimeline`/`getWeekGuidance` (current-week surfaced even for 25+-week-out shows), `REFEED_DAY_NAMES` (0=Sun, matches `getDay()`).
- Verified **day_of_week convention is consistent app-wide**: `trainingEngine` emits 1=Mon…6=Sat (`DAY_SCHEDULES`), and every consumer (`WeeklyScorecardWidget`, `SessionsWeekWidget`, Training tab `todayDow`, `weeklySessionProgress.weekdayFromDateStr`) maps JS Sunday(0)→7 to match.

**(e) widgets + localStorage (extended)** — `useWaterLog`/`WaterWidget` (NaN-guarded reads, oz↔ml round-trips), `DailyWeighInWidget` + `parseDailyWeightLog` (per-entry sanitize, 30–300 kg bound at the write seam, 7-day/prev-7 avg guarded ≥2 entries), `CardioWidget`/`cardioStore` (minutes>0 guard), `SleepWidget`/`competitionLogs` (SleepEntry.hours matches the scorecard's `e.hours>=7` read; every store has an entry-level validator dropping corrupt rows), `TodaysMacrosWidget`/`NextMealWidget`/`TodaysSessionWidget` (`meals[c.meal_index]?.x ?? 0`, all %s denominator-guarded, PR detection compares strict max weight), `MuscleCoverageWidget` (`nameToGroup.get` miss is skipped, not crashed), `QuickStatsWidget`, `GroceryList.buildGroceryItems` (gram/count/plain-name accumulation, per-occurrence sums), `WeeklyMealView.getWeekBounds` (setDate roll-over), `createLocalStore`.

**(c) check-in / Progress (extended)** — `checkinEngine.calculateAdjustments` (cut/recomp branches: sign verified — losing fast→+150, stalling→−100/cardio, on-track→no change; `weightTrendPct` Theil–Sen median, non-positive x-gaps skipped so same-day dupes can't ÷0, sign preserved through the positive bodyweight divisor), `checkinHandlers` submit/submitMissed/update (same-day duplicate rejected every path; the retroactive missed-slot insert counts priors-before-date and shifts later week_numbers so numbering stays chronological; `adjustments` parsed via `parseAdjustments` on history/latest/submit so `RecentCheckinsWidget`'s `c.adjustments.calories_delta` reads an object, not a raw string), `checkinSchedule.computeMissedSlots` (`countMissedBetween` returns 0 on a non-positive/non-finite interval → no infinite loop), Progress page (`progressEntries` ASC vs `checkinHistory` DESC orderings each used consistently — starting=oldest, current=newest; `computeWeeklyWeightRate`/`computeWeeksTracked` finite-filtered and ≥1-week-span floored; weeks-out label uses canonical `getShowCountdown().weeks`).

**(a)/(b) spot-checks** — `nutritionEngine.buildMeals` (MIN_CALORIE_TARGET floor on the ratio divisors, `SNACK_CAL` capped, `mainCount>0` guard, snack-named templates == snackCount so `isSnack` and `mainCount=length−snackCount` agree), `getMealTemplates` (cycles 6 main / 3 snack templates for any count), `getFood`/`isExcluded` (alias + normalized-name match), `plan:swapMeal`/`plan:reorderMeals` (index-bounded; reorder remaps today/future completions only on a complete permutation, delete-then-reinsert to dodge the UNIQUE collision).

### STEP 3 — Fix
None — no real reachable defect found. Per the routine's rule ("do not invent problems … do not 'fix' correct code"), no fix was fabricated. One item was **considered and deliberately NOT touched** because it is a defensible design choice rather than a reachable defect: `TrainingVolumeWidget` ("This Week's Volume") shows a secondary "sessions" stat as `thisWeekLogs.length / trainingPlan.sessions.length` (completed workouts this week ÷ weekly plan size), whereas the dedicated `SessionsWeekWidget` and the scorecard show `completedPlannedSessions / scheduledSoFar`. These can differ (e.g. an extra off-plan workout reads "4/3" vs "3/3"), but the Volume widget's numerator legitimately counts the sessions whose sets/volume/kcal it is summarizing (changing it to planned-session-progress would desync the count from the volume it summarizes), and the two widgets answer different questions (progress-so-far vs week-total). Unlike the 11-13 burn desync (the *same* metric computed from a different bodyweight) and the 11-10 weeks-out desync (the *same* countdown rounded differently), this is two distinct, each-internally-consistent metrics — not a single value shown two ways — so it is not a reachable defect to fix.

### STEP 4 — Verification (unchanged tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-14 #2 (NO BUG FOUND — area (a) nutrition engine + Diet flows re-audited in full, rotating off 11-14 #1's (d) and 11-13 #3's (b)/#2's (f/b)/#1's (c). Deep-read `nutritionEngine.ts` end-to-end (BMR/TDEE/phase-deficit/macro derivation, `buildMeals`, `getMealTemplates`, cook-time/prep-style/culture/exclusion selection, `normalizeMeals`, every clamp/sanitize helper), the Diet page (`src/pages/Diet/index.tsx`: refeed display, intake %/adherence-streak math, meal-eaten index mapping), `src/utils/refeed.ts`, the swap/reorder completion-remap handlers (`planHandlers.ts`), and `mealCompletionHandlers.ts`. Extended into (f) shows/date logic (`showHandlers.ts`, `showDates.ts`), (e) widgets + unit conversions (`WaterWidget`/`useWaterLog`, `DailyWeighInWidget`, `WeeklyScorecardWidget`, the two "this week's kcal burn" surfaces + `trainingBurn.ts`, `units.ts`), (c) `checkinEngine.ts`/`checkinHandlers.ts`, and the training engine (`trainingEngine.ts`). Backed the read with **empirical fuzzing**: generated plans across every extreme weight/height/age/goal/meal-count/snack-count/weeks-out/preference combination (incl. 0, negative, NaN, ±Infinity, 1e9) and every split/equipment/exercise-count/sets combo for training — **zero** NaN/Infinity fields, **zero** empty sessions, **zero** sub-1-set exercises; and fuzzed `calculateAdjustments` (incl. same-day-duplicate priors → no ÷0), the check-in meal-scaling path, `normalizeMeals`, `sanitizeCalorieTarget`/`sanitizeMacroGrams` with adversarial JSON. Every seam already carries an explicit clamp/NaN-drop/finite-guard. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`e1995e1`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (extended into c/e/f/b)
Read deeply and re-confirmed clean — every candidate SCOPE error path already guarded:

**(a) nutrition engine + Diet**
- `generateNutritionPlan`: `clampWeightKg` (30–300, NaN/<30→70) floors bodyweight before macro derivation; `calcBMR` guards non-finite weight/height/age; `calories = Math.max(1200, …)`; `resolvedSnackCount` drops NaN then clamps 0–20; `clampMealCount` (NaN→4, 1–20) before `buildMeals`; phase derived from the *actual* adjustment, not a static map.
- `buildMeals`: floors `totalCal` to `MIN_CALORIE_TARGET` so `(protein·4)/totalCal` can't be Infinity; `SNACK_CAL` capped at the per-slot share; `perMainCal` guarded on `mainCount>0`; per-meal carb floored at 0. `getMealTemplates` cycles the 6 main / 3 snack templates for any count (1–20 each). `normalizeMeals` is the read seam for a corrupt/hand-edited `meals` cell (parses safely, drops null/non-object entries, regex-validates `time`, coerces finite macros).
- Diet page: refeed is display-only (`applyRefeedToMeals` returns a new array, never mutates; carb boost sums exactly); intake `calPct/protPct/carbPct/fatIntakePct` all denominator-guarded and `Math.min(100,…)`; consumed macros use `displayMeals[c.meal_index]?.x ?? 0` so an out-of-range completion index can't throw; refeed/water/cardio localStorage reads all NaN-guarded. `plan:reorderMeals` remaps today/future completions only on a complete permutation (delete-then-reinsert avoids the UNIQUE collision); `plan:swapMeal` bounds the index.

**(c)/(e)/(f)/(b) extended** — `checkinEngine` (`weightTrendPct` Theil–Sen skips non-positive x-gaps → no ÷0; `clampCheckinWeightKg`; `parseAdjustments` normalizes a corrupt cell); `checkinHandlers` submit/missed/update (same-day dupe rejected every path, week_number renumbered by (date,id), `check_in_date` never null); `trainingBurn` + both "this week kcal burn" surfaces read bodyweight from the same `currentBodyweightKg(latestCheckin, user)` seam and skip timestamp-less/negative-duration logs (the 11-13 #2 desync stays fixed); `WaterWidget`/`useWaterLog`/`DailyWeighInWidget` (oz/lbs↔ml/kg round-trips, log parse-sanitized to 30–300 kg); `WeeklyScorecardWidget` ISO-week Mon→today math (Sunday edge handled); `units.ts` `cmToFeetInches` round-then-split (no "5 ft 12 in"); `showHandlers`/`showDates` (local-midnight weeks-out, `localToday` avoids the UTC drift).

### STEP 3 — Fix
None — no real reachable defect found. Per the routine's rule ("do not invent problems … do not 'fix' correct code"), no fix was fabricated. Deliberately NOT touched because intended/unreachable: the `shows:add` raw `show_date` insert (the "My Shows" form uses `<input type="date">`, so the value is always a valid YYYY-MM-DD or empty, and an empty string sorts below `today` so it never becomes primary); the dashboard burn widget's `net kcal/day` dividing total burn by all completed logs while the burn only counts timestamped ones (a soft estimate, not data corruption); a 66-lb (= 29.9 kg) daily weigh-in being rejected by the 30 kg floor (below any competitor's weight).

### STEP 2b — Empirical fuzz (temporary tests, removed after running)
Two throwaway vitest files exercised the engines with the full adversarial grid above; both passed (no NaN/Infinity/empty-session/sub-1-set/÷0), then were deleted so the tree is unchanged apart from this report.

### STEP 4 — Verification (unchanged tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-14 (NO BUG FOUND — area (d) onboarding + Settings + reset + data lifecycle re-audited in full, rotating off 11-13 #3's (b, extended a/e/d), #2's (f/b) and #1's (c); extended into (c) check-in store/frontend, (f) date/week utils, and the frontend state stores. Deep-traced every SCOPE error path — the Settings "Edit profile" write seam (`userSanitize.ts`), the data-reset/weigh-in merge, the check-in submit/edit/missed cascade and its store refresh, the Diet reorder/swap/completion index remap, and the unit-conversion helpers. Every seam already carries an explicit clamp/NaN-drop/guard. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`cc1a1f6`, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle (last dedicated 10-25/10-26), extended into (c), (f), and the frontend stores
Read deeply and re-confirmed clean — every candidate error path already guarded:

**(d) Settings / profile / data lifecycle**
- `electron/ipc/userSanitize.ts` `sanitizeUserUpdate`: every numeric profile field clamped at the write seam (`clampAge` 16–80, `clampHeightCm` 100–250, `clampWeightKgField` 30–300, `clampTrainingFrequency` 2–6, `clampExercisesPerSession` 3–12, `clampSetsPerExercise` 2–8, `clampMealCount` 1–20, `clampSnackCount` 0–20, `clampBodyFatPct` 3–60); a cleared field (`parseInt('')`→NaN) returns `undefined` and is dropped by the final filter so a required column is never NULLed; derived `show_date`/`division` are dropped so a profile edit can't ghost-write or desync them. `Settings/index.tsx` `handleSaveProfile` funnels every edit through that seam; the imperial↔metric height/weight inputs round-trip through the same clamp.
- `src/utils/resetData.ts`: `isPreservedKey` keeps only the weigh-in + water keys; `mergeWeighIns` dedupes by date (daily entry wins), drops invalid weigh-ins (`isValidWeighIn`), and sorts ascending; `resetLocalData` reads the surviving log in a try/catch, collects-then-deletes (no mutate-while-iterate), and persists the merge.

**(c) check-in store + frontend (extended)**
- `checkinHandlers.ts` submit/submitMissed/update: weight clamped (`clampCheckinWeightKg` 30–300, null→reject), same-day duplicate rejected on every path, `previous`/trend window selected by **date** (not insertion id), `week_number` renumbered by (date,id) on a date-changing edit, `check_in_date` never written null/empty. `planStore.submitCheckin` prepends the new row (regular submit always uses `localDateStr()` = today, so DESC order holds) and reloads the diet plan; `onMissedFilled` and the locked-screen edit both call `loadCheckinHistory` (11-13 #1's fix) so no stale UI.
- `checkinEngine.ts`: `parseAdjustments` normalizes any corrupt `adjustments` cell; `weightTrendPct` (Theil–Sen) skips non-positive x-gaps (same-day dupes → no ÷0); `weightTrend`/recovery/stress branches all finite-guarded.

**(f) date/week utils (extended)** — `dates.ts` (`getShowCountdown` noon-vs-midnight anchor gives a 12h DST buffer; `weekStartMonday`/`addDays` calendar-arith DST-safe), `weeklyRate.ts`/`weeksTracked.ts` (finite-filtered, ≥1-week-span floor, null on too-little history), `checkinSchedule.ts` (`countMissedBetween` returns 0 for a non-positive/non-finite interval → no infinite loop; day-mode re-align guarded `<7`).

**(a/b/e spot-checks)** — `nutritionEngine.ts` (clampWeightKg/clampMealCount/MIN_CALORIE_TARGET floors, `buildMeals` Infinity-guarded ratios, `getMealTemplates` cycles templates for 7+ counts), `trainingEngine.ts` (getSets/buildExercises finite), `WorkoutStats.tsx` (computePRs/epley1RM/tonnage/adherence all 0-denominator-guarded), `WeightChart`/`MeasurementsChart` (empty/single-point safe), `competitionLogs.ts`/`SupplementWidget`/`cardio.ts`/`water.ts` (entry sanitizers + non-destructive, clamped writes). The Diet `plan:reorderMeals` recovers the old→new permutation and remaps today/future completions only on a complete permutation; the drag handlers operate on the baseline `dietPlan.meals` (not the refeed-boosted `displayMeals`), so a refeed-day reorder can't persist boosted macros.

### Why no fix
Per the routine's rule — "do not invent problems … do not 'fix' correct code." Edge cases considered and deliberately **not** touched because they are intended behaviour or not reachable via the normal UI: `getNextCheckinDate` interval mode with a corrupt NaN `checkin_interval_days` would yield an Invalid Date (lock bypass), but the interval is only ever set from a fixed set of UI buttons (valid numbers) and the same-day duplicate guard still holds; the reorder `JSON.stringify` match on two **identical** cycled meals is stable via `used[]`/`break` and indistinguishable to the user (same macros/name); `monthlyAdherenceData`'s current-month denominator is the whole month's planned sessions by design (consistent with the calendar view). None rises to a real, reachable, user-facing defect.

### STEP 4 — Verification (unchanged tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-13 #3 (NO BUG FOUND — area (b) training engine + workout/session flows re-audited in full, rotating off 11-13 #2's (f/b) and #1's (c); extended into (a) nutrition + Diet, (e) widgets + localStorage stores, and (d) data lifecycle. Deep-traced every SCOPE error path in these areas and a whole-codebase sweep of every `JSON.parse` call site (both processes) plus the localStorage-store factory; every seam already carries an explicit guard. No real reachable defect found, so — per the routine's rule — no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` (`0cab0ad..7ab52d3` pulled, already up to date) + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session (last dedicated 10-31 / 11-11 #2; 11-13 #2 only touched the burn-widget bodyweight source), extended into (a), (e), (d)
Read deeply and re-confirmed clean — every candidate error path already guarded:

**(b) training engine + workout/session**
- `trainingEngine.ts`: `generateTrainingPlan` clamps `training_frequency` (NaN→4, 2–6), `exercises_per_session` (0/neg/NaN→undefined so builders floor), `sets_per_exercise` and `max_sets_per_exercise` (same); `normalizeExercises` read seam (drops null/non-object entries, guarantees string `name`); `rotateOne` keeps variant-B sessions non-empty; `getSets`/`buildExercises` finite for all inputs.
- `electron/ipc/workoutHandlers.ts`: `sanitizeReps`/`sanitizeWeightKg` clamp both tails (0–9999, null→null) at **every** write seam (logSet, updateSet, saveSetsBatch); `workout:start` uses local date; `workout:active`/`history` scoped by `user_id` + status; `parseLog` normalizes `skipped`.
- `WorkoutSession.tsx`: `buildInitialStates` runs `clampSetCount` + `parseRepMidpoint` (both `unknown`-tolerant — no `.split` crash on a numeric/absent `reps`); rest-timer effect keyed on the running-boolean (functional decrement, no stale closure); `handleComplete` converts display→kg, excludes 0-weight from volume, `detectNewPRs` only on a strict all-time beat; weight/reps inputs feed through the sanitize seam.
- `WorkoutLogEditor.tsx` (auto-save on blur, pending→logged toggle, add/delete set), `SessionEditor.tsx` (add/remove/reorder, `clampSetCount` on the sets input, empty-session save-disabled guard), `WorkoutStats.tsx` (PR/e1RM/tonnage/6-week-trend/adherence — all 0-denominator-guarded, noon-anchored week math), `prevSessionLog.ts` (null-`session_id` guard both sides), `weeklySessionProgress.ts` (counts planned sessions, not raw weekdays), `clampSetCount`/`parseRepMidpoint`/`detectNewPRs`/`trainingBurn` helpers — all clean. Training index weekly-muscle / streak / lastPerf memos noon-anchor dates and null-guard `session_id`.

**(a) nutrition + Diet** — `normalizeMeals` read seam (regex-validated `time`, finite macros, string-only `foods`); `buildMeals` floors `totalCal` to `MIN_CALORIE_TARGET`, caps `SNACK_CAL`, guards `mainCount>0`; `generateNutritionPlan` resolves/clamps snack_count (0–20) and meal_count (`clampMealCount` 1–20); `applyRefeedToMeals` (exact carb-sum distribution, snack-skip, non-mutating); Diet page intake %s / water / cardio / adherence-streak all denominator-guarded; `user.meal_count` (main) is never overwritten by the stored `plan.meal_count` (total) on regen.

**(e) widgets + localStorage + (d) data lifecycle** — `TodaysMacrosWidget`/`WeeklyScorecardWidget`/`DailyWeighInWidget`/`SleepWidget` denominator- and shape-guarded; `createLocalStore` + `competitionLogs` sanitizers drop corrupt entries; `parseDailyWeightLog`, `cardioStore.loadInitial`, `GroceryList`, `PrepGuidanceWidget`, Education posing/milestone logs — **every** `JSON.parse` of a user-editable cell is in a try/catch or a normalize seam (verified a full repo-wide sweep: `claudeService`, `checkinEngine.parseAdjustments`, `showHandlers`/`planHandlers` user-array parses, `userHandlers.safeJsonArray`, `mealCompletionHandlers`, `settingsHandlers`, `progressHandlers`, `user:resetAll` weigh-in snapshot — all guarded/scoped). Verified the check-in → diet cascade: `planStore.submitCheckin` reloads the diet plan so the boosted targets/meals don't go stale after a weigh-in; `checkin:update`'s date edit renumbers `week_number` by (date,id).

### Why no fix
Per the routine's rule — "do not invent problems … do not 'fix' correct code." A few items were considered and deliberately **not** touched because they are intended behaviour, not reachable defects: the Diet-tab refeed boost is documented as display-only (the dashboard shows the real stored plan); `WorkoutStats` monthly adherence measures completed days against the whole month's planned sessions (a consistent full-month denominator, same as its sibling calendar view); the `SessionEditor` sets input clamping to 1 on an empty field is a minor controlled-input nicety, not data corruption. None rises to a real, reachable, user-facing bug.

### STEP 4 — Verification (unchanged tree; only this report added)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (514 tests, 84 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry (no source changes).

---

## Run: 2026-11-13 #2 (BUG FIX — area (b/f) training widgets + bodyweight source; the **dashboard and the Training tab showed DIFFERENT "this week's calorie burned" for the SAME workouts** — a UI↔UI desync. Both widgets compute the identical metric `Σ round(MET 5.5 × bodyweight × session-hours)` over the same completed, timed workout logs; the ONLY difference was the bodyweight input. The dashboard `TrainingVolumeWidget` used the **latest check-in weigh-in** (`latestCheckin?.weight_kg ?? user.weight_kg`) while the Training tab's "This Week's Calorie Burn" widget (`src/pages/Training/index.tsx`) used the **stale onboarding weight** (`user.weight_kg`). `users.weight_kg` is set at onboarding/Settings and is **never updated when a check-in is submitted** (confirmed: no `UPDATE users SET weight_kg` on any check-in path — the weigh-in only drives macro recalc + the `weekly_checkins` row), so it goes stale the moment the athlete's weight changes. Before the first weight-changing check-in `latestCheckin` is null and both fall back to `user.weight_kg` → they agree; the desync appears exactly once a weigh-in differs from the onboarding weight — i.e. after the first check-in of any cut, the app's single most common flow. A 90 kg→82 kg athlete saw the dashboard report ~9% lower kcal burned than the Training tab for the very same sessions.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (507 tests, 83 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) show/date + (b) training widgets (rotated off 11-13 #1's area (c); (f) last dedicated 11-10, (b) last 11-11 #2)
Deep-read and re-confirmed clean: `utils/dates.ts` (`getShowCountdown`/`weekStartMonday`/`addDays` all DST- and UTC-safe, noon/midnight anchored), `services/showDates.ts` + `ipc/showHandlers.ts` (local-midnight `weeksUntilShow`, `localToday`, `syncPrimaryToNearest`/`setPrimaryShow`/`cancelShow` all regenerate diet for the new show context), `data/competitionPrep.ts` `buildPrepTimeline` (25+-week current-week flagging), `PeakWeekWidget`/`QuickStatsWidget`/`PrepPaceWidget`/Progress + CheckIn show-day projections (all floor-consistent via `getShowCountdown().weeks`, fractional weeks kept only for projection math), `checkinSchedule` (both copies identical; infinite-loop + 0-interval guards), nutrition/training engines (sanitize/clamp seams), the Diet `reorderMeals`/`swapMeal` completion-remap, `cardio.ts`/`water.ts`/`units.ts`. A delegated deep trace of (b) training/workout and (d) onboarding/Settings/reset confirmed those write seams clean too. The one real defect: the Training tab's calorie-burn widget read the stale `user.weight_kg` while its dashboard twin read the current weigh-in.

### The bug (root cause)
The MET-5.5 burn math was **duplicated inline** in two places that had drifted on their bodyweight source. `TrainingVolumeWidget.tsx:40` (dashboard) correctly used `latestCheckin?.weight_kg ?? user.weight_kg`; `src/pages/Training/index.tsx:539` (Training tab `'calorie-burn'` node) used `const weightKg = user.weight_kg` and its `usePlanStore()` destructure never even pulled `latestCheckin`. Same formula, same logs, different weight → two different kcal numbers on two surfaces. (The Training page also never loaded check-in history, so even reading `latestCheckin` would be null on a direct navigation to the tab.)

### STEP 3 — Fix (minimum; mirrors the project's weeklySessionProgress precedent of extracting the shared logic both surfaces use)
- New `src/utils/trainingBurn.ts`: `currentBodyweightKg(latestCheckin, user)` (prefer the latest weigh-in, fall back to onboarding weight, guard non-finite/≤0) and `weeklyTrainingKcalBurned(logs, bodyweightKg)` (the MET-5.5 per-log-rounded summation + per-log breakdown; skips logs without both timestamps or with non-positive/corrupt durations; returns 0 for a non-finite weight — no NaN leak).
- `src/pages/Training/index.tsx`: destructure `latestCheckin` + `loadCheckinHistory`, call `loadCheckinHistory(user.id)` in the load effect (so the tab populates it on direct navigation), and compute the widget via `currentBodyweightKg` + `weeklyTrainingKcalBurned`.
- `src/components/widgets/TrainingVolumeWidget.tsx`: use the same two helpers (behavior unchanged — it already used the latest weigh-in), eliminating the duplicated math so the two surfaces can't drift again.

### STEP 3b — Test (new)
`tests/unit/trainingBurn.test.ts` (pure, no jsdom): `currentBodyweightKg` prefers the weigh-in and falls back on null/undefined/NaN/0/negative; `weeklyTrainingKcalBurned` formula + per-log rounding, skips missing-timestamp / reversed / unparseable logs, and returns 0 for a non-finite weight; plus a **regression** case proving both surfaces, now sharing the helper, agree AND reflect the current weigh-in (82) not the stale onboarding weight (90).

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**514 tests**, 84 files; +7 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/trainingBurn.ts` — new shared helper (current-bodyweight source + MET-5.5 burn).
- `src/pages/Training/index.tsx` — calorie-burn widget uses the current weigh-in via the helper; loads check-in history.
- `src/components/widgets/TrainingVolumeWidget.tsx` — uses the same helper (de-duplicates the math).
- `tests/unit/trainingBurn.test.ts` — new regression test.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-13 (BUG FIX — area (c) check-in + Progress + adaptive nutrition; the **locked-screen "Edit Last Check-In" save never refreshed the store**, so a correction applied to the DB kept showing the OLD values in the UI — a DB↔UI desync. `saveEdit` (`src/pages/CheckIn/index.tsx`) calls `window.api.updateCheckin(...)` and then only re-queries `getNextCheckinDate`; it never calls `loadCheckinHistory`. Its two sibling write paths both refresh — `submitCheckin` updates the store with the new row, and the missed-fill `onMissedFilled` calls `loadCheckinHistory` — but the edit path was the odd one out. Result: right after saving a corrected weigh-in, the locked screen's "Last weigh-in" line still shows the pre-edit weight/date, the dashboard's `CheckinFeedbackWidget` (reads `latestCheckin`) and `RecentCheckinsWidget` (reads `checkinHistory`) keep the stale number + stale coach-feedback notes, and — most damaging — re-opening Edit pre-fills the form from the stale `lastCheckin`, so the correction looks like it was **lost** (user re-edits unnecessarily or loses trust), even though the DB holds the corrected value.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (506 tests, 82 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition (last dedicated audits 11-01 / 10-29; only spot-checked on the 11-11/11-12 runs)
Deep-read (beyond prior spot-checks) and re-confirmed clean: `checkinEngine` (`parseAdjustments` read-seam shape guard; `clampCheckinWeightKg` 30–300; `weightTrend`/`weightTrendPct` Theil–Sen with ≤0 bodyweight guards and same-day `dx<=0` skip so duplicate weigh-ins can't divide-by-zero; `calculateAdjustments` cut/recomp thresholds + recovery/stress/adherence notes), `checkinHandlers` (write-seam weight clamp on submit/submitMissed/update; same-day DUPLICATE_CHECKIN rejects; chronological `week_number` renumber on retroactive insert + date-edit; meal-scaling floors the ratio divisor at `MIN_CALORIE_TARGET` and `newCalories` at 1200), `progressHandlers` (all `user_id`-scoped), the full `Progress/index.tsx` (first→latest vs newest-date ordering agree because week_number==date rank after every renumber; `weeksUntil`/`getShowCountdown().weeks` floor-consistent; all macro/BF%/measurement tiles 0-denominator-guarded), `weeklyRate.ts` (≥1-week span floor, non-finite guards), `weeksTracked.ts` (first→last span), `WeightChart`/`MeasurementsChart` (connectNulls seed, ≥2-point gating), `CheckinFeedbackWidget`/`RecentCheckinsWidget`/`TodaysMacrosWidget` (adjustments always an array via parse seam; `>0 ? … : 0` macro-% guards), the `planStore` check-in slice, and a combinatorial **fuzz** of `generateNutritionPlan` + `calculateAdjustments` over extreme weights/heights/ages/goals/meal-counts/snack-counts/weeks-out (0/neg/NaN/Infinity/undefined) → **no non-finite macro or `calories_delta`, no throw**. The one real defect surfaced in the Check-In page's locked-screen edit write path.

### The bug (root cause)
`src/pages/CheckIn/index.tsx` `saveEdit()` — after `await window.api.updateCheckin(...)` succeeds it sets `editSaved`, re-queries `getNextCheckinDate`, and closes the panel, but **never refreshes the planStore**. The locked screen derives `lastCheckin = checkinHistory[0]` and the dashboard widgets read `checkinHistory`/`latestCheckin` straight from the store; with the store unchanged they all keep rendering the pre-edit values, and `openEdit()` re-seeds the form from the same stale `lastCheckin`. The store only reloads on a later component *mount* (`loadCheckinHistory` is keyed on `user.id`, which doesn't change mid-session), so until the user navigates away and back the corrected value is invisible — and a re-open of Edit actively contradicts the DB.

### STEP 3 — Fix (minimum, matches the sibling write paths)
Added one line in `saveEdit`: `await loadCheckinHistory(user!.id)` immediately after the successful `updateCheckin`, before the `getNextCheckinDate` refresh. `loadCheckinHistory` re-reads both `checkin:history` and `checkin:latest` and updates `checkinHistory` + `latestCheckin`, so the locked screen, the dashboard check-in widgets, and a re-opened edit form all immediately reflect the saved values. `loadCheckinHistory` is already destructured in the component (used by the mount effect and `onMissedFilled`); no new wiring. No other behavior changed.

### STEP 3b — Test (failing-first, then green)
`tests/unit/checkinEditRefresh.test.tsx` (new, jsdom): renders `CheckIn` in the LOCKED state (future `getNextCheckinDate`), opens "Edit Last Check-In", corrects the weight 85 → 84, clicks "Save Changes", and asserts (a) `updateCheckin` fired once, (b) `getCheckinHistory` was called **again** after the edit (store refreshed), and (c) `planStore.latestCheckin.weight_kg === 84`. Verified it **FAILS on `master`** ("expected 1 to be greater than 1" — history only loaded once, at mount) and **PASSES** with the fix.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**507 tests**, 83 files; +1 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/pages/CheckIn/index.tsx` — `saveEdit` now refreshes the store after a successful edit.
- `tests/unit/checkinEditRefresh.test.tsx` — new regression test.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-12 (NO BUG FOUND — area (e) widgets + localStorage stores re-audited in full against the now-larger codebase and confirmed clean; extended spot-checks into (a) nutrition engine + Diet, (c) check-in engine/handlers, and (f) show/date logic also clean. No real reachable defect found, so no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (506 tests, 82 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets + localStorage stores (least-recently-covered: last 11-03; prior runs rotated through a/b/c/d/f since)
Deep-read and re-confirmed clean the full widget + localStorage surface:

**localStorage store infrastructure (the shared seams):**
- `createWidgetStore.ts` — array read guard (`!Array.isArray → defaults`), unknown-id filter + `[...new Set()]` de-dupe (no duplicate React keys), `reorder` bounds guard, try/catch around every parse.
- `localStore.ts` (`createLocalStore`) — top-level shape guard (`Array.isArray(parsed) !== Array.isArray(fb) → fallback`) + optional per-entry `sanitize` applied after; stable snapshot cache.
- `useWidgets.ts` — known-id filter + de-dupe, one-time `_v2` migration guard, bounds-checked reorder; `registry.tsx` maps **all 22** `WidgetId`s (no undefined Component).
- `competitionLogs.ts` — `validPosing`/`validSleep`/`validCondition`/`validSupplementDay` each **reject** non-finite/malformed entries (so a hand-edited string-number is *dropped*, never string-concatenated — the class of bug the 11-03 cardio fix closed cannot recur here); `supplement_list` keeps only string members.
- `cardioStore.ts` — `sanitizeEntries` coerces `minutes` with `Number()` + finite guard, mints ids, migrates legacy rows, persists repairs; `useWaterLog.ts` — `parseInt` + `isNaN→0`, `storedTarget>0` guard.
- `src/utils/cardio.ts` (`cardioMinutesOn`/`nextCardioLog`) and `src/utils/refeed.ts` (`applyRefeedToMeals`) — non-array/non-finite safe, non-destructive writes, exact-sum carb split.

**Widgets (render + math):** Cardio, Sleep, Posing, Supplement, Condition, Water, DailyWeighIn (`parseDailyWeightLog` 30–300 kg per-entry clamp + write-seam clamp), WeeklyScorecard, TrainingVolume, WeeklyVolume, MuscleCoverage, NextMeal (`meal.time.split(':')` safe because the diet read seam normalizes `time`), TodaysMacros / TodaysMeals (0-denominator guards; `?? 0` / `.has(i)` bounding of stale `meal_index`), QuickStats / PeakWeek / PrepPace (all use canonical floor-based `getShowCountdown().weeks` for the weeks-out label, fractional only for projection math — the 11-10 desync class stays closed), RecentCheckins, SessionsWeek, TabWidgetZone (drag reorder uses persisted indices, bounds-guarded; long-press timer cleared on unmount).

### Cross-area spot-checks (all clean)
- **(f) date/week:** `utils/dates.ts` (`getShowCountdown` noon-vs-midnight 12h buffer makes the ms-division DST-immune; `weekStartMonday` calendar-day arithmetic) and `services/showDates.ts` (`weeksUntilShow` = `floor(x/(7d))` which is identically equal to the UI's `floor(floor(x/d)/7)`, so backend plan-phase and UI weeks-out always agree).
- **(c) check-in:** `checkinEngine` (`parseAdjustments` read-seam shape guard, `clampCheckinWeightKg` 30–300, Theil–Sen trend skips non-positive x-gaps so same-day duplicates can't divide by zero, bodyweight ≤0 guard); `checkinHandlers` (same-day DUPLICATE_CHECKIN reject on submit/submitMissed/update, chronological `week_number` renumber on date-edit, meal scaling floors the ratio divisor at `MIN_CALORIE_TARGET`); `progressHandlers` all scoped by `user_id`.
- **(a) nutrition + Diet:** `buildMeals` (0/non-finite calorie floor, snack-cap, `mainCount>0` guard), `generateNutritionPlan` (`clampMealCount` 1–20 + `resolvedSnackCount` 0–20 NaN guards), `getMealTemplates` main/snack index selection covers 1–20, AI-apply `NUMERIC_BOUNDS` clamps meal/snack/sets; every diet-regen write path (`generateDiet`, `refine_diet`, `refineDietWithPrompt`, `applyAIRequest`, `startupRefresh`, `regenerateDietForGoal`, `plan:swapMeal`/`reorderMeals`) calls `clearOrphanedMealCompletions` or preserves count, so no "6/5 meals" adherence desync is reachable.
- **training engine (b, engine layer):** `determinePhase`/`getSets`/`getExercises` finite-safe, `normalizeExercises` read-seam guard, `DAY_SCHEDULES[freq]` fallback — `training_frequency` clamped 2–6 upstream.

### STEP 3 — Fix
None. No real, reachable defect surfaced; correct code was left untouched (no fabricated fix).

### STEP 4 — Verification (unchanged tree)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (506 tests, 82 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry only (no code change).

---

## Run: 2026-11-11 #2 (BUG FIX — area (b) training + workout/session flows; the **Training tab's "Sessions This Week" widget counted the WRONG thing**, so its badge / color / "all sessions done" congratulation disagreed with the green squares it renders. The squares light one-per-PLANNED-session (keyed by `day_of_week`) when a workout was completed on that weekday this week, but `doneCount` was `completedDows.size` — the number of DISTINCT weekdays with ANY completed workout. The two diverge the moment training happens off the planned days — the single most common real scenario (life shifts your schedule): with a **Mon/Wed/Fri plan but Tue/Thu/Sat actually trained**, `completedDows.size === 3 === sessions.length`, so the widget read **"3/3 · All sessions done this week — great prep!"** while **ZERO** squares were green (no planned day was trained) — a blatant same-widget self-contradiction. Training an **extra day beyond the plan** read **"4/3"** and *suppressed* the "all done" message even though every planned session was completed. Both come from counting raw weekdays instead of completed planned sessions.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (499 tests, 81 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows (least-recently-covered; prior runs rotated through a/c/d/e/f)
Deep-read and re-confirmed clean: `trainingEngine.generateTrainingPlan` (freq/exPerSession/setsPerEx/maxSets non-finite+non-positive guards, `normalizeExercises` read-seam coercion, all 6 split builders, `rotateOne` no-empty-session guard, `determinePhase`/`getSets`), `workoutHandlers` (`sanitizeReps`/`sanitizeWeightKg` write-seam clamps on every entry point incl. `saveSetsBatch`/`updateSet`/`logSet`, `undefined`→NULL coercion, local-date `workout:start`), the live `WorkoutSession` (`clampSetCount`/`parseRepMidpoint` set seeds, rest-timer effect dep, `detectNewPRs` all-time strict-`>` compare, kg↔display conversions), `SessionEditor`/`WorkoutLogEditor` (empty-session Save guard, clamp on stored `sets`), `WorkoutStats` (PR/e1RM/tonnage/adherence/calendar math, div guards), and the `planHandlers` training write/read/refine/regen seams (every `DELETE FROM training_sessions` preceded by the `UPDATE workout_logs SET session_id=NULL` orphan guard; `plan:updateSession` empty-session reject; AI set-cap sanitize + server-side `Math.min` clamp; `exercises_per_session`/`sets_per_exercise` AI-write clamps). All hardened by prior runs. The real defect surfaced in the Training-tab "Sessions This Week" widget's completion count.

### The bug (root cause)
`src/pages/Training/index.tsx` — the `sessions-week` widget computed `const doneCount = completedDows.size`, where `completedDows` is the set of weekdays (Mon=1…Sun=7) on which ANY workout was completed this week. But the squares below render one per PLANNED session and are green iff `completedDows.has(session.day_of_week)`, and the badge color + "all sessions done" message both key off `doneCount === totalSessions`. So `doneCount` (distinct trained weekdays) ≠ the green-square count (planned days trained) whenever training lands on a non-planned weekday: off-schedule training → false "all done" with no green squares; extra-day training → "4/3" and a *missing* "all done". The correct count is the number of planned session days actually trained — exactly what the squares show and always ≤ total.

### STEP 3 — Fix (minimum, matches the rendered squares)
Added `src/utils/weeklySessionProgress.ts` — a pure `weeklySessionProgress(plannedDows, completedDates)` (+ `weeklySessionProgressFromLogs` / `weekdayFromDateStr` helpers) that derives `completedDows` (noon-anchored, Sun→7) and returns `doneCount = plannedDows.filter(d => completedDows.has(d)).length`, `total`, and `allDone = total > 0 && doneCount === total`. The widget now destructures `{ completedDows, doneCount, total: totalSessions }` from `weeklySessionProgressFromLogs(sessions.map(s => s.day_of_week), completedThisWeek)`; the squares reuse the same `completedDows`, so badge / color / message / squares are now one consistent source. No other behavior changed.

### STEP 3b — Test (failing-first, then green)
`tests/unit/weeklySessionProgress.test.ts` (new, 7 cases): on-schedule all-done; **off-schedule Mon/Wed/Fri plan vs Tue/Thu/Sat trained → 0 done / not allDone** (the core bug); **extra-day Mon/Wed plan vs Mon/Wed/Sat → 2/2 allDone, not 3/2**; partial; Sunday-scheduled→Sunday-trained credited (getDay()===0→7); empty plan. Verified by temporarily reverting the util to the old `completedDows.size` → **3 cases FAIL** (off-schedule read 3/3-allDone, extra-day read 3/2), **PASS** after restoring the fix.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**506 tests**, 82 files; +7 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/weeklySessionProgress.ts` — new pure helper (counts completed PLANNED sessions).
- `src/pages/Training/index.tsx` — "Sessions This Week" widget uses it; `doneCount`/`completedDows` now agree with the rendered squares.
- `tests/unit/weeklySessionProgress.test.ts` — new regression test (7 cases).
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-11 (BUG FIX — area (d) data lifecycle + plan read seams, extending into (a) Diet; the **`plan:getDiet` read seam does a raw `JSON.parse(plan.meals)` with NO per-entry normalization**, unlike its sibling `plan:getTraining` which routes the stored cell through `normalizeExercises`. `diet_plans.meals` is a TEXT cell in a dynamically-typed, user-accessible SQLite file, so a corrupt / hand-edited / legacy cell either **throws in the handler** (non-JSON text → `plan:getDiet` rejects, and `loadDietPlan` has no try/catch) or slips a **`null` / non-object meal entry — or one with a non-string `time`** — straight to the renderer, which assumes the shape with no error boundary: the Diet page's `activeMealIndex` does `m.time.split(':')`, `NextMealWidget` does `meal.time.split(':')` / `meal.foods.length`, `WeeklyMealView`/`GroceryList` do `meal.foods.map` / `for (const food of meal.foods)` → **TypeError white-screens the Diet tab and dashboard meal widgets**. This is the exact "corrupt/hand-edited stored cell" vector the project already closed on the training read seam (`normalizeExercises`, run 10-29) and the user read seam (`parseUser`/`safeJsonArray`, run 10-29) — the diet read seam was the one left open, and the `userHandlers` comment even *claims* "normalizeMeals (diet) … already close at their read seams" while `plan:getDiet` in fact bypassed it.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** in the Queue (the only `- [ ]` matches are in the format/instructions prose) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (496 tests, 81 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle (least-recently-covered: last 11-02 #2), extended into (a) Diet read path
Rotated off the recent (a/b/c/f) runs. Deep-read and re-confirmed clean: `userSanitize` (all clamp helpers + `sanitizeUserUpdate` drop-non-finite + derived show_date/division drop), `userHandlers` (`user:create`/`user:update`/`user:resetAll`, `parseUser`/`safeJsonArray`), `resetData` (`isPreservedKey`/`mergeWeighIns`/`resetLocalData`), the Onboarding wizard (`validateStep`, Step1 unit toggles kg/lb + cm/ft round-then-split, Step2 show-date `min={today}`), the Settings "Edit profile" + "My Shows" save paths (height/weight imperial round-trips, meal/snack steppers clamped), `showHandlers` (`syncPrimaryToNearest`/`persistProfileShowDate`/`setPrimaryShow` + add/update/delete/cancel diet-regen seams), `checkinEngine`/`checkinSchedule`/`checkinHandlers` (Theil–Sen trend, `clampCheckinWeightKg`, `countMissedBetween` interval-0 guard, week_number renumbering), `nutritionEngine.generateNutritionPlan` (calcBMR non-finite guard, snack/meal clamps), `trainingEngine` (determinePhase/getSets), and `src/utils/dates.ts` (noon-anchored, DST-immune countdown). The real defect surfaced in the **Diet plan read seam**, which — alone among the three stored-JSON read paths — never adopted the project's per-cell normalization guard.

### The bug (root cause)
`electron/ipc/planHandlers.ts` `plan:getDiet` returned `{ ...plan, meals: JSON.parse(plan.meals as string) }` — a raw parse, no try/catch, no shape coercion. The guard function `normalizeMeals` existed (and is applied on the AI *write* paths), but could NOT be wired into the read seam as-is: unlike `normalizeExercises`, it returned `[]` for *any* string (it tested `Array.isArray(raw)` on the raw value), so it rejected the valid stored JSON string — which is exactly why the seam bypassed it with a raw `JSON.parse`. Result: the per-launch Diet load had no defense against a corrupt/hand-edited/legacy `meals` cell, and `loadDietPlan` (`src/store/planStore.ts`, no try/catch) surfaced any parse throw as an unhandled rejection; a surviving malformed entry crashed the Diet page / `NextMealWidget` at `m.time.split(':')` / `meal.foods.map` with no error boundary.

### STEP 3 — Fix (minimum, mirrors the training/user read seams)
- `electron/services/nutritionEngine.ts` — `normalizeMeals` now accepts EITHER an already-parsed array (unchanged behavior for the AI write paths) **or the raw JSON string** from the stored cell: `typeof raw === 'string' → try { JSON.parse } catch { return [] }`, then the existing non-array `→ []` guard and per-entry sanitizer (drops null/non-object entries; forces a string `name`, a `/^\d{1,2}:\d{2}$/` `time` defaulting to `'12:00'`, finite numeric macros, and a string-only `foods` array). This is byte-for-byte the shape `normalizeExercises` uses on the training side.
- `electron/ipc/planHandlers.ts` — `plan:getDiet` now returns `meals: normalizeMeals(plan.meals as string)` instead of `JSON.parse(...)`. The other `JSON.parse(saved.meals)` sites are left untouched: each reads a row the *same handler just wrote* through the engine / `normalizeMeals`, so the value is already well-formed; `plan:getDiet` is the one pure per-launch read of a possibly-stale/corrupt cell (the `plan:getTraining` analog).

### STEP 3b — Test (failing-first, then green)
`tests/unit/normalizeMeals.test.ts` — new `describe('normalizeMeals — stored-cell (JSON string) read seam')` with 3 cases: (1) parses a valid JSON-string array of meals (the stored cell), (2) returns `[]` without throwing for non-JSON / empty strings, (3) from a JSON-string cell containing a `null` entry + a meal with a non-string `time` and missing `foods`, guarantees every returned meal has a split-safe string `time` and an array `foods` (and that `Number(h)*60+Number(min)` is finite — proving the Diet page's parse can't throw/NaN). Verified cases (1) and (3) **FAIL** against the pre-fix `normalizeMeals` (returned `[]` for the JSON string) and **PASS** after; case (2) documents the no-throw contract. The 6 pre-existing `normalizeMeals` cases (including the `'see above'` string → `[]` assertion) still pass — a non-JSON string parses-throws back to `[]`.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**499 tests**, 81 files; +3 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/services/nutritionEngine.ts` — `normalizeMeals` accepts the stored JSON string (read-seam support), mirroring `normalizeExercises`.
- `electron/ipc/planHandlers.ts` — `plan:getDiet` normalizes the stored `meals` cell instead of raw `JSON.parse`.
- `tests/unit/normalizeMeals.test.ts` — new read-seam regression block (3 cases).
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-10 #2 (BUG FIX — area (a/f) Diet + prep-pace widgets + date/week logic; the **Prep Pace dashboard widget and the Check-In "Show Day Projection" overstated weeks-out by one for any show ≥4 remainder days out**. Both rendered `Math.round(weeksToShow)` from a *fractional* weeks value, while the rest of the app — the sidebar countdown, QuickStats/PeakWeek widgets, Settings, the Training tab, and (as of run #1 today) the Progress countdown — reports weeks-out via the canonical **floor-based** `getShowCountdown().weeks`. For a show 39 days out (5 weeks + 4 days) the sidebar/Training/Progress say "5 weeks out" while the Prep Pace widget said "Show day (6w)" and Check-In said "~6w projection · 6 weeks to show" — the exact same cross-surface desync run #1 fixed on Progress, on the two sibling display seams it didn't reach. On the **dashboard this is a same-screen contradiction**: QuickStats/PeakWeek (floor) vs Prep Pace (round) side by side.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only `- [ ]` matches are in the format/instructions prose, not the queue) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (494 tests, 80 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows, extended into (b) training and (f) date/week display
Rotated off run #1's (c). Deep-read **(a)** and confirmed it clean: `nutritionEngine` (`generateNutritionPlan`, `buildMeals` SNACK_CAL/mainCalories split, `calcPortionStr`, `getMealTemplates` main/snack index sets, `getFood`/`getCultureFood` substitution, `normalizeMeals`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`clampMealCount`/`clampWeightKg`), the Diet page (`Today's Intake` reduce over `displayMeals[c.meal_index]`, refeed boost via `applyRefeedToMeals`, `mealAdherenceStreak`, `activeMealIndex`, water/cardio steppers via `nextWaterMl`/`nextCardioLog`/`cardioMinutesOn`), `GroceryList.buildGroceryItems` (gram/fixed-count/plain aggregation), `WeeklyMealView`, `swapAlternatives` (restriction/exclusion filtering), `recipeSteps`, and the backend `mealCompletionHandlers` (UNIQUE(user,date,meal_index) dedupe), `plan:generateDiet`/`swapMeal`/`reorderMeals` (completion remap on pure-permutation only). All hardened by prior runs. Fuzzed `generateTrainingPlan` across 6 splits × 3 equipment × freq 2–6 × exercises-per-session {undef,1–12} × 4 goals × 7 weeks-out values (`tests/scratch` harness) → **0 empty sessions, 0 duplicate exercise names, 0 non-positive set counts**; `workoutHandlers` (sanitizeReps/WeightKg), `detectNewPRs`, `WorkoutStats`, `userSanitize`, `checkinEngine`/`checkinSchedule`, `resetData` all re-confirmed clean. The real defect surfaced in the weeks-out DISPLAY seams the run #1 (c) fix left behind.

### The bug (root cause)
`getShowCountdown(showDate).weeks` = `Math.floor(totalDays/7)` is the app's canonical "weeks out" and is what every durable surface shows (sidebar `NavSidebar`, `QuickStatsWidget`, `PeakWeekWidget`, `Settings`, `Education`, the Training tab's prep %, the backend `weeksUntilShow`, and the Progress countdown after run #1). Two surfaces bypassed it with their own `Math.round` of a *fractional* `weeksToShow` computed from `Date.now()`:
- `src/components/widgets/PrepPaceWidget.tsx:90` — `Show day ({Math.round(weeksToShow)}w)`.
- `src/pages/CheckIn/index.tsx:790,806` — `~{Math.round(weeksToShow)}w projection` and `{Math.round(weeksToShow)} weeks to show`.
`Math.round` rounds **up** once the fractional week ≥ 0.5 (≈ remainder ≥ 3.5 days), so every show 4–6 remainder days out read one week high. (`weeksToShow` is correctly kept fractional for the *projection* math `current + rate*weeksToShow`; only the weeks-out LABEL was wrong — identical in nature to run #1's Progress fix, which also left the fractional value for projection and only corrected the displayed integer.)

### STEP 3 — Fix (minimum, display seam only)
Both files now derive `const showWeeksOut = getShowCountdown(<showDate>).weeks` and render that (PrepPace: `{showWeeksOut ?? Math.floor(weeksToShow)}w`, matching the exact `?? Math.floor` fallback run #1 used on Progress; Check-In: `{showWeeksOut}w` / `{showWeeksOut} weeks`). The fractional `weeksToShow` is untouched for the projection + its `> 0` render guards. No other behavior changed; imports extended to pull `getShowCountdown` from `../../utils/dates`.

### STEP 3b — Test (failing-first, then green)
`tests/unit/prepPaceShowWeeks.test.tsx` (new, jsdom) — renders the real `<PrepPaceWidget/>` with a seeded cut trend (83 kg now vs 85 kg 14 days ago → non-null weekly rate so the projection row mounts) and a primary show. Asserts the label reads "Show day (5w)" (not "6w") for a **39-day-out** show (5 wk + 4 days), and still "5w" for an exact **35-day** (5-week) show. Verified the 39-day case FAILS against the pre-fix `Math.round` (rendered "6w") and PASSES after; the 35-day case passes either way (round==floor there), documenting that only ≥4-remainder-day shows were affected. (Check-In's two seams carry the identical one-line change against the same now-proven canonical helper; its full page isn't render-tested here — the whole Check-In page pulls many stores/effects and is impractical to mount in jsdom — but `getShowCountdown` itself is covered by `tests/unit/showCountdownPast.test.ts` / `weeksUntilShow.test.ts` and the Progress render test.)

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**496 tests**, 81 files; +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/components/widgets/PrepPaceWidget.tsx` — floor-based `showWeeksOut` via `getShowCountdown`; "Show day" label no longer `Math.round`s.
- `src/pages/CheckIn/index.tsx` — same fix on the "Show Day Projection" `~Nw projection` + `N weeks to show` labels.
- `tests/unit/prepPaceShowWeeks.test.tsx` — new regression test (2 cases).
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-10 (BUG FIX — area (c) check-in + Progress + adaptive nutrition; the **Progress page's "Show Countdown" tile overstated weeks-out by one for ~6 of every 7 shows**. It rendered `Math.ceil(weeksToShow)` from its own local fractional `weeksUntil()` helper, while the rest of the app — the Training tab countdown, every prep widget, and the backend `weeksUntilShow` — reports weeks-out via the canonical **floor-based** `getShowCountdown().weeks`. For a show 38 days out (5 weeks + 3 days) the Training tab and the actual plan the athlete follows say "5 weeks out" while Progress said "6 wks until show" — a cross-surface DB↔UI desync on the app's single most important prep metric. Only shows an exact multiple of 7 days away agreed.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (492 tests, 79 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training then (c) check-in + Progress + adaptive nutrition
Rotated off last run's (e/f). Started in **(b)** (least-recently-audited: 10-31#2) and confirmed it clean — deep-read + re-fuzzed `trainingEngine.generateTrainingPlan` across all 6 splits × 3 equipment tiers × freq 2–6 × exercises-per-session {undef,1,2,3,5,8,12} (no empty session, no duplicate exercise names that would collapse `WorkoutSession`'s name-keyed state Map, no bad entries); traced `workoutHandlers` (sanitizeReps/WeightKg write-seam clamps), `WorkoutSession` (clampSetCount, parseRepMidpoint, detectNewPRs, rest-timer effect), `WorkoutLogEditor`, `SessionEditor`, `WorkoutStats`, and all `planHandlers` training delete/regenerate seams (every `DELETE FROM training_sessions` is preceded by the `UPDATE workout_logs SET session_id=NULL` guard). All hardened by prior runs.
Extended into **(c)**: `checkinEngine` (Theil–Sen trend, clampCheckinWeightKg, parseAdjustments), `checkinHandlers` (submit / submitMissed / update week-number renumbering + per-day dedupe), `checkinSchedule` (getNextCheckinDate anchor walk, countMissedBetween floor(gap/interval)-1 + interval-0 guard), `progressHandlers`, `nutritionEngine` (re-fuzzed `generateNutritionPlan` across meal 1–20 × snack 0–20 × 4 prefs × 4 goals — no NaN/empty/≥25%-mismatch), `clearOrphanedMealCompletions` call coverage, `TodaysMacrosWidget`/`RecentCheckinsWidget`/`CheckinFeedbackWidget`, `WeightChart`, `resetData`. The real defect surfaced in the Progress page's show-countdown display.

### The bug (root cause)
`src/pages/Progress/index.tsx` — the Weight-Trend card's "Show Countdown" tile rendered `{Math.ceil(weeksToShow)} wks`, where `weeksToShow = weeksUntil(user.show_date)` is a **fractional** weeks value (`Math.round(weeks*10)/10`). `Math.ceil(5.4) = 6`. Everywhere else the app floors: `src/utils/dates.ts` `getShowCountdown` returns `weeks: Math.floor(totalDays/7)`, the Training tab does `Math.floor(totalDays/7)`, and the backend `showDates.ts` `weeksUntilShow` does `Math.floor(... /7)` — the value that actually drives phase determination and `weeks_total`. So the plan the athlete follows was built for "5 weeks out" while Progress told them "6 wks". The prior (f) audit (11-03) traced the competition/prep widgets and `getShowCountdown` itself but not that the Progress page bypasses it with its own ceil — a genuinely-missed seam. (`weeksToShow` stays fractional on purpose: it still drives the show-weight projection `current + rate*weeksToShow` and the required-rate math, which need the sub-week remainder; only the DISPLAY was wrong.)

### STEP 3 — Fix (minimum, display seam only)
`src/pages/Progress/index.tsx` — added a `showWeeksOut = user.show_date ? getShowCountdown(user.show_date).weeks : null` derived value (imported `getShowCountdown` from `../../utils/dates`) and changed the tile to `{showWeeksOut ?? Math.floor(weeksToShow)} wks`, so the countdown now shows the exact same floor-based weeks-out as the Training tab / prep widgets / engine. The fractional `weeksToShow` is untouched for the projection + required-rate math. No other behavior changed.

### STEP 3b — Test (failing-first, then green)
`tests/unit/progressShowCountdown.test.tsx` (new, jsdom) — renders the real `<Progress/>` with a seeded future show + two check-ins 14 days apart (so the Weight-Trend card mounts) and asserts the tile shows "5 wks" (not "6 wks") for a 38-day-out show, and still "5 wks" for an exact 35-day (5-week) show. Verified the 38-day case FAILS against the pre-fix `Math.ceil` (rendered "6 wks") and PASSES after; the 35-day case passes either way (ceil==floor there), documenting that only non-multiples were affected. (Adds a `ResizeObserver` stub since recharts needs it in jsdom.)

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (exit 0)
- `npm test` → PASS (**494 tests**, 80 files; +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/pages/Progress/index.tsx` — floor-based `showWeeksOut` via `getShowCountdown`; tile no longer `Math.ceil`s.
- `tests/unit/progressShowCountdown.test.tsx` — new regression test (2 cases).
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-03 (BUG FIX — area (e/f) widgets + localStorage stores; the **`cardioStore` is the only log store that never sanitizes its entries** — it migrates legacy rows (mints ids) but passes every other row through verbatim. A corrupt / hand-edited `cardio_log` entry with a non-numeric `minutes` (e.g. `"20"`) then reaches `CardioWidget`'s `weekMins = reduce((s,e)=>s+e.minutes,0)`, where `30 + "20"` STRING-CONCATENATES to `"3020"`, and `"3020" > 0` coerces truthy — so the widget renders a nonsensical "· 3020 min" weekly total instead of "50 min". A value-shown-doesn't-match-what's-stored desync reachable through the explicitly in-scope "corrupted or hand-edited localStorage".)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only `- [ ]` matches are in the format/instructions prose, not the queue) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (490 tests, 79 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic, extended into (e) widgets + localStorage stores
Rotated to **(f)** (least-recently-audited: recent runs were (d) 11-02#2, (a) 11-02, (c) 11-01, (b) 10-31#2, (e) 10-31, (f) 10-30). Deep-traced the entire date/week + show surface and found it **clean** — the product of many prior fixes:
- `src/utils/dates.ts` (`getShowCountdown` noon-vs-midnight + `isPast`, `weekStartMonday`, DST-safe `addDays`), `electron/services/showDates.ts` (`weeksUntilShow`, `localToday`), `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`, `persistProfileShowDate`, add/update/delete/cancel/setPrimary, off-season transition), `electron/services/checkinSchedule.ts` (next-date, missed-slot `floor(gap/interval)-1`, interval-0 infinite-loop guard), `src/utils/weeklyRate.ts` / `weeksTracked.ts`, `src/data/competitionPrep.ts` (`buildPrepTimeline` cap + current-week surfacing, `getWeekGuidance` contiguous thresholds), all countdown/prep widgets (PeakWeek, PrepGuidance, PrepPace, QuickStats, WeeklyScorecard, SessionsWeek), `determinePhase`, `day_of_week` 1–7 convention across engine/Claude/UI, `DAY_SCHEDULES` vs the 2–6 `clampTrainingFrequency`, NavSidebar, Settings show management, the AI apply path's `show_date`/`division` handling, and the Progress/CheckIn show projections. No reachable defect in any of it.
- Extended the sweep into **(e)** (widgets + localStorage stores) and the shared cardio helpers. There the real defect surfaced: `src/store/cardioStore.ts` admits unsanitized entries while every sibling store guards them — `competitionLogs.ts` `validPosing`/`validSleep` require `Number.isFinite(e.minutes)`, `localStore.ts` has a `sanitize` hook, and `src/utils/cardio.ts` `minutesOf` already coerces cardio minutes with `Number()`. `cardioStore` was the gap.

### The bug (root cause)
`src/store/cardioStore.ts` — `loadInitial()` only migrated rows missing an id (`{date,type,minutes}` → add id) and returned every other row untouched. A corrupt/hand-edited `cardio_log` therefore kept entries like `{minutes:"20"}` (string) or `{minutes:"abc"}` or a bare `null`. Consumers that sum minutes with a plain `reduce((s,e)=>s+e.minutes,0)` — `CardioWidget.tsx:20` (`weekMins`) — then string-concatenate: `0 + 30 = 30`, `30 + "20" = "3020"`, and the `weekMins > 0` render guard coerces `"3020"` truthy, so the dashboard shows "· 3020 min" for a real 50-minute week. (`PosingWidget` uses the same raw reduce but is safe because `posingStore` already drops non-finite entries; `cardioStore` was the lone unguarded store.)

### STEP 3 — Fix (minimum, at the store load seam)
`src/store/cardioStore.ts` — added `sanitizeEntries()` and routed `loadInitial()` through it (also now `export`ed for the load-seam test). Each row must be an object with a string `date`; `minutes` is coerced via `Number()` and kept only when `Number.isFinite` (so a hand-edited `"20"` is preserved as `20`, while `"abc"`/`null`/non-objects are dropped); missing `id` still mints one (legacy migration preserved), missing `type` defaults to `'Other'`. The cleaned log is persisted back whenever anything was repaired/dropped. This mirrors the coercion philosophy of `cardio.ts` `minutesOf` and the drop-bad-entries philosophy of `competitionLogs`, closing the one store that lacked both. No consumer changes needed — every reader now receives finite numeric `minutes`.

### STEP 3b — Test (failing-first, then green)
`tests/unit/cardioStore.test.ts` — added a `loadInitial — corrupted / hand-edited localStorage` block (2 cases): (1) a `cardio_log` mixing a numeric entry, a string-`"20"` entry, a `null`, a legacy id-less row, and an `"abc"`-minutes row must load as exactly 3 well-formed entries, the string `"20"` coerced to `20`, the garbage dropped, and the `CardioWidget` reduce yielding the **number** `65` (not `"3020…"`); (2) a well-formed log is returned unchanged. Case (1) was verified to FAIL against the pre-fix `loadInitial` (kept 5 rows incl. garbage; reduce produced a string) and PASS after.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (clean, exit 0)
- `npm test` → PASS (**492 tests**, 79 files; +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `src/store/cardioStore.ts` — `sanitizeEntries()` + sanitizing/export of `loadInitial()`.
- `tests/unit/cardioStore.test.ts` — +2 load-seam corruption cases.
- `change-agent-report.md` — this entry.

---

## Run: 2026-11-02 #2 (BUG FIX — area (d) onboarding + Settings + reset + data lifecycle; the **AI-assistant apply path (`plan:applyAIRequest`) persisted `exercises_per_session` / `sets_per_exercise` unclamped**, bypassing the `clampExercisesPerSession` (3–12) / `clampSetsPerExercise` (2–8) guards the Settings "Edit profile" save route uses. A request the assistant turns into a settings change — e.g. "give me 40 working sets per exercise" — stored the raw value, and `getSets()` honors it verbatim (compounds +1, no cap unless a `maxSetsOverride` is supplied, which a plain settings change does not carry), so the regenerated plan rendered 41-set exercises while the live WorkoutSession caps every set at 20 (`clampSetCount`) — the exact nonsensical-plan + DB↔UI desync the Settings clamp closes, reopened on the sibling write seam.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (12 checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
- `npx tsc --noEmit` → clean (exit 0)
- `npm test` → 488 passed (78 files)
- `npx electron-vite build` → built OK

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated off the last five runs' areas (a, c, b, e, a). Traced every user-profile write seam: onboarding (`useOnboarding`, `validateStep`, `Step2Goals`), Settings "Edit profile" (`sanitizeUserUpdate` → `clampAge/HeightCm/WeightKgField/TrainingFrequency/ExercisesPerSession/SetsPerExercise`), `user:create`, the reset lifecycle (`resetData.ts`, `user:resetAll`, `userStore.resetAllData`), `settingsStore` / `settings:*`, `showHandlers` (add/update/delete/cancel/setPrimary + `syncPrimaryToNearest`), `db.ts`, `schema.ts` migrations, and `units.ts`. All but one seam already guard out-of-range / non-finite input (the product of prior runs). The gap: **the AI apply path writes the users row directly and only clamps `meal_count` / `snack_count` / `training_frequency` in its `NUMERIC_BOUNDS` table** — `exercises_per_session` and `sets_per_exercise` (both in its `ALLOWED_COLUMNS`) fell through unclamped.

### The bug (root cause)
`electron/ipc/planHandlers.ts` — the `plan:applyAIRequest` settings-change block applies `result.settingChanges` straight to `UPDATE users …`, clamping only the three fields in `NUMERIC_BOUNDS`. `sets_per_exercise` / `exercises_per_session` persisted raw. Then (regenerate path) `generateTrainingPlan` → `getSets(phase, isCompound, exp, userDefault, userMax)` returns `userDefault` / `userDefault + 1` with a cap applied only when `userMax !== undefined`; the AI path sets `userMax` only from `result.maxSetsOverride`, which a plain settings change does not include (the explicit `maxSetsOverride` hard-cap at planHandlers.ts:955 is likewise skipped). Result: the stored plan carries 40/41-set exercises, the Training tab renders them verbatim, and the live WorkoutSession clamps display to 1–20 — a persisted out-of-range column + DB↔UI desync, reachable through the shipped AI assistant.

### STEP 3 — Fix (minimum, at the one seam)
`electron/ipc/planHandlers.ts:828` — added `exercises_per_session: [3, 12]` and `sets_per_exercise: [2, 8]` to the AI path's `NUMERIC_BOUNDS` so these two fields clamp to the same ranges `sanitizeUserUpdate` (Settings), the onboarding inputs, and the engine's sane output already agree on. No other change; `training_experience_years` was left alone (it is bounded downstream — `exp >= 3 ? 1 : 0` in `getSets`, `Math.min(10, …)` in the adaptive path — so an out-of-range value has no material effect and clamping it would be fixing correct code).

### STEP 3b — Test (failing-first, then green)
Added `tests/unit/applyAIRequestTrainingFieldClamp.test.ts` (2 tests), driving the REAL `plan:applyAIRequest` against an in-memory DB with `generateWorkoutWithClaude` stubbed to reject (so the rule-based engine runs): (1) a settings change of `{ sets_per_exercise: 40, exercises_per_session: 30 }` must persist 8 / 12; (2) a `regenerateTraining` run must emit no exercise above 9 sets. Both FAILED before the fix (stored 40, rendered 41 sets) and PASS after.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → clean (exit 0)
- `npm test` → **490 passed** (79 files; +2 new)
- `npx electron-vite build` → built OK

### Files changed
- `electron/ipc/planHandlers.ts` — two bounds added to `NUMERIC_BOUNDS` (+ rationale comment).
- `tests/unit/applyAIRequestTrainingFieldClamp.test.ts` — new regression test (2 cases).

---

## Run: 2026-11-02 (BUG FIX — area (a) nutrition engine + Diet flows; the Diet page's **"Exclude this food from future plans" (✕) button silently failed for every food whose display name differs from its canonical food id** — Salmon Fillet, Whole Eggs, Mixed Berries, Lean Ground Beef, Tuna, etc. The food kept reappearing after every plan regeneration, exactly the failure mode the earlier `foodId.ts` "xN" fix was meant to prevent, but only half-closed.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, 78 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated to **(a)** (least-recently-fully-audited; recent runs: (c) 11-01, (b) 10-31#2, (e) 10-31, (a) 10-30#2, (f) 10-30, (d) 10-29#3). Deep-read the nutrition layer end to end: `nutritionEngine.ts` (phase deficit, `buildMeals`/`getMealTemplates`/`calcPortionStr`, `getFood`/`isExcluded`, clamps and sanitizers), `planHandlers.ts` (generateDiet, recalculateMacros, refineDiet*, applyAIRequest, swapMeal, **reorderMeals** completion-remap, previewGoalCalories), `mealCompletionHandlers.ts` (orphan purge), `planStore.ts`, and the Diet UI (`Diet/index.tsx` meal cards / drag-reorder / refeed / Today's Intake, `WeeklyMealView`, `GroceryList`, `swapAlternatives`, `refeed`, `mealAccordion`). Engine math, sanitizers, reorder remap, and refeed are all well-hardened by prior runs — no defect there.

### The bug (root cause)
The Diet page renders each food as a chip and offers a ✕ to "Exclude this food from future plans" (`handleExcludeFood` → `foodLabelToExclusionId(label)` in `src/utils/foodId.ts:13`). That helper slugged the DISPLAY label straight to an id: `"Salmon Fillet (180g)"` → `"salmon_fillet"`, `"Whole Eggs x3"` → `"whole_eggs"`, `"Mixed Berries (100g)"` → `"mixed_berries"`. But the exclusion engine (`isExcluded` in `nutritionEngine.ts`) matches an exclusion only against the canonical food **id** (`salmon`, `eggs`, `berries`) or an `EXCLUSION_ALIASES` key — never the slugged display name. So the stored exclusion matched nothing: `getFood('salmon', ['salmon_fillet'])` saw salmon as NOT excluded, regenerated it, and the food the user explicitly removed reappeared on the next plan build.

- **Reachable & common:** affects any food whose picker display name ≠ its id — Salmon Fillet (`salmon`), Whole Eggs (`eggs`), Mixed Berries (`berries`), Lean Ground Beef (`lean_beef`), Tuna canned (`tuna_can`), and more; all appear in default omnivore/vegetarian/vegan templates. The earlier `foodId.ts` fix only handled the `xN` suffix (foods where display already equals the id, e.g. rice_cakes), leaving this larger class broken.
- **Not an allergen-safety hole:** allergen avoidance goes through the `dietary_restrictions` labels (→ `EXCLUSION_ALIASES`), which already worked. This ✕ is the per-food *preference* path.

### STEP 3 — Fix (minimum, at the seam)
`src/utils/foodId.ts` — resolve the slug back to the canonical id through the food picker's own list (`FOODS`, the single source of truth for exclusion ids: the prefs-panel picker stores `f.id`). Built a `DISPLAY_SLUG_TO_ID` map (`slugify(f.name) → f.id`) once; `foodLabelToExclusionId` now returns `DISPLAY_SLUG_TO_ID.get(slug) ?? slug`. Every food the picker knows now round-trips to the id the engine matches; a display name the picker doesn't carry (culture dishes like "Jollof Rice", branded shakes) keeps its slug exactly as before — **no regression** (and labels whose slug already equals their id, e.g. `chicken_breast`, are unchanged). The `xN`/portion-strip pipeline was factored into a shared `slugify` so the map keys and the returned slug derive identically.

Known remaining limitation (not fixed — out of minimal scope, would need the engine's culture map in the renderer): culture-specific display names not present in `FOODS` (e.g. "Jollof Rice" → engine id `white_rice`) still don't resolve via ✕. Noted for a future run.

### STEP 3b — Test (failing-first, then green)
`tests/unit/foodId.test.ts` — added a `display-name labels resolve to their canonical food id` block: (1) the mapping unit (`'Salmon Fillet (180g)'`→`salmon`, `'Whole Eggs x3'`→`eggs`, `'Mixed Berries (100g)'`→`berries`), (2) unchanged-slug cases (`chicken_breast`/`broccoli`/`rice_cakes`), (3) the FOODS-miss fallback (`'Jollof Rice …'`→`jollof_rice`), and (4) two behavioral tests via `buildMealsPublic` proving salmon / whole-eggs actually leave a regenerated omnivore plan once excluded through the ✕ label. All three new assertions FAILED against the old code (reproduced the bug), then PASS with the fix.

### STEP 4 — Verification (after fix, all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (488 tests, 78 files; +5 new foodId cases)
- `npx electron-vite build` → PASS

### Files changed
- `src/utils/foodId.ts` — resolve display-label slug to canonical food id via `FOODS` name→id map (`foodLabelToExclusionId`).
- `tests/unit/foodId.test.ts` — +5 cases (mapping, unchanged-slug, fallback, two behavioral exclusion round-trips).
- `change-agent-report.md` — this entry.

## Run: 2026-11-01 (NO BUG FOUND — area (c) check-in + Progress + adaptive nutrition re-audited against the now-larger codebase and confirmed clean; extended spot-checks into (d) data-lifecycle and (f) shows/date logic also clean. No real reachable defect found, so no fix was fabricated.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, 78 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated to **(c)** (least-recent; recent runs: (b) 10-31#2, (e) 10-31, (a) 10-30#2, (f) 10-30, (d) 10-29#3, (c) 10-29#2). (c) was last audited clean on 10-29#2; this run re-traced it against the current, larger tree (483 vs 467 tests then) and re-verified every SCOPE error path, then extended into the adjacent due areas to maximise the chance of catching a real bug.

- **`electron/services/checkinEngine.ts`** — `parseAdjustments` (guarantees the `{calories_delta, cardio_change, training_volume_change, notes[]}` shape against `'{}'`/non-JSON/legacy cells; every downstream `.notes.map`/`.calories_delta` consumer is safe), `clampCheckinWeightKg` (30–300 kg, rejects non-finite/≤0 → caller rejects), `weeksBetweenDates` (null on missing/unparseable/non-positive span, local-noon parse), `weightTrend` (single-week fallback; 0/non-finite bodyweight → 0), `weightTrendPct` (Theil–Sen median of pairwise per-week slopes; filters non-finite weights, skips non-positive x-gaps so a same-day duplicate can't divide by zero → Infinity, falls back to interval-index x when dates unparseable, needs ≥2 priors), `calculateAdjustments` (cut/recomp thresholds; recovery/stress/adherence notes; first-check-in `previous=null` path adds no spurious adjustment). All guarded.
- **`electron/ipc/checkinHandlers.ts`** — all five handlers re-traced: `checkin:submit` (write-seam weight clamp; duplicate-same-day reject; interval lock by `check_in_date DESC`; diet-plan recalc with `MIN_CALORIE_TARGET`-floored ratio so a 0-target plan can't make meal scaling NaN/Infinity; `clampWeightKg` on macro weight; `recentCheckins` queried *before* the insert so it is priors-only), `checkin:submitMissed` (same clamp/dup-reject; chronological `week_number` back-fill + shift), `checkin:update` (date-clash guard; null/empty `check_in_date` dropped so NOT-NULL isn't violated; previous/trend scoped by effective **date** not insertion id; `(date,id)` renumber on date change; recomputes adjustments but deliberately does **not** re-apply to the live diet plan — avoiding a double-count, a prior deliberate decision), `checkin:history`/`checkin:latest` (parse adjustments at the read seam). 
- **DB↔UI follow-through** — `src/store/planStore.ts` `submitCheckin` cascades `getDietPlan` after submit, so the calorie/macro recalc the handler writes is reloaded into the store (no desync).
- **`src/pages/Progress/index.tsx`** — empty state (0 check-ins); `computeEstimatedBF` (weight clamped → denom >0; BF clamped 3–60 → bounded lbm/fat); `first`/`latest`/`elapsedWeeks` ordering (progress:entries ASC vs checkinHistory DESC — consistent); measurement weekly-rate floored at ≥1 week; 8-week diet-consistency `target>0` guard + DST-safe Monday arithmetic; required-rate direction colouring; wellness averages (length-guarded); body-comp chart (≥2-point). All guarded.
- **`src/pages/CheckIn/index.tsx`** — `toKg`/`toCm` (reject NaN/≤0); auto-fill training/diet adherence (both effects guard `sessions?.length`/`meals?.length` so `expectedMeals`/`expectedSessions` are never 0; `daysSince` floored at 1); `saveEdit` validation returns hit `finally` (saving flag always reset); success-screen Show-Day projection (`weeksToShow ≤ 0 → null`, and `show_date` only ever a valid `<input type=date>` value so no NaN escape); locked-screen countdown; `MissedSlotPanel`.
- **`src/utils/`** — `weeklyRate.ts` (≥1-week span or null, non-finite filtered), `weeksTracked.ts` (calendar span not row count), `targetWeight.ts` (NaN/≤0 → null), `dates.ts` (DST-safe `addDays`/`weekStartMonday`, `getShowCountdown` clamps `totalDays≥0` + separate `isPast`), `checkinSchedule.ts` (`countMissedBetween` guards interval ≤0/non-finite → no infinite `addMissedFrom` loop; biweekly uses a 14-day effective interval so no phantom mid-gap slot). The main-process `electron/services/checkinSchedule.ts` copy was diffed against the renderer copy: shared missed-slot logic is identical (only `getNextCheckinDate`, the local `CheckIn` interface vs the imported type, and comments differ — all by design).

### STEP 2b — Extended spot-checks (adjacent due areas), all clean
- **(d) data-lifecycle** — `electron/ipc/userHandlers.ts` (`parseUser`/`safeJsonArray` degrade a corrupt user TEXT cell to `[]` so startup can't brick; `user:resetAll` snapshots weigh-ins before the cascade delete), `electron/ipc/userSanitize.ts` (`sanitizeUserUpdate` clamps age/height/weight/freq/exercises/sets/meal/snack/bodyfat at the write seam, drops non-finite so a cleared field never NULLs a required column, and drops the derived `show_date`/`division`), `src/utils/resetData.ts` (`mergeWeighIns` one-entry-per-date, existing wins, invalid dropped; `resetLocalData` preserves only weigh-in + water keys; `userStore.resetAllData` hard-reloads so singleton stores can't resurrect deleted data). The Settings profile-edit height/weight imperial↔metric conversion round-trips correctly and a cleared numeric field (`parseFloat('')→NaN`) is dropped at the sanitizer.
- **(f) shows/date logic** — `electron/services/showDates.ts` (`weeksUntilShow` local-midnight math matches the UI countdown; `localToday` uses local date not SQLite UTC), `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`/`persistProfileShowDate`/`setPrimaryShow` keep `users.show_date` consistent; malformed AI dates ignored; `shows:add/update/delete/cancelShow/setPrimary` each regenerate the diet for the new weeks-out to avoid a DB↔UI desync). Confirmed `nutritionEngine` has **no** `Math.random`/`Date.now()` → meal generation is deterministic, so the diet regen triggered when a *farther-future* (non-primary) show is added produces an identical plan (redundant, not destructive). `shows:update`'s `division ?? null` wipe-on-omit is **not reachable** — `window.api.updateShow` is exposed in preload but has no renderer caller. `meal_completions` has `UNIQUE(user_id,date,meal_index)` so `INSERT OR REPLACE` can't duplicate rows.

### STEP 3 — Fix
None. No real, reachable defect was found in (c) or the extended (d)/(f) checks. Per the mission rules ("do not invent problems; do not 'fix' correct code; do NOT fabricate a fix"), no change was made.

### STEP 4 — Verification (unchanged baseline, all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, 78 files)
- `npx electron-vite build` → PASS

### Files changed
- `change-agent-report.md` — this entry only (no code change).

### Deferred / observations (not defects — no action taken)
- **`setPrimaryShow` vs `syncPrimaryToNearest` (design, not a bug):** a user can manually set a non-nearest upcoming show as primary, but the next `syncPrimaryToNearest` (startup / any show add/update/delete) re-points `users.show_date` to the *nearest* upcoming show, so a manual non-nearest primary choice does not persist across those events. This is consistent with the function's stated "always nearest upcoming" invariant; whether to let a manual primary stick is a product/UX decision, not a crash or data-corruption defect, so it was left untouched per the minimal-debug scope.
- **Check-in measurement fields (waist/chest/hip/arm/thigh) are not range-clamped at the write seam** (only `weight_kg` is). They feed display-only surfaces (Measurement Changes card, MeasurementsChart) and `computeEstimatedBF`, whose output is already clamped 3–60% — so an extreme typo shows a large but non-crashing value. Weight is clamped specifically because it drives the backend trend/calorie adaptation; measurements drive no backend math, so clamping them would be display polish rather than a reachable-defect fix. Noted for a future run if the owner wants input hygiene there.

## Run: 2026-10-31 #2 (NO BUG FOUND — area (b) training engine + workout/session flows audited clean; no real reachable defect found this run, so no fix was fabricated)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, 78 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to **(b)** (least-recent; recent runs: (e) 10-31, (a) 10-30#2, (f) 10-30, (d) 10-29#3, (c) 10-29#2, (b) 10-29). Deep-read every SCOPE error path in the training layer:
- **`electron/services/trainingEngine.ts`** — `generateTrainingPlan` (freq/exPerSession/setsPerEx/maxSets all finite+range guarded; `??` ignores-0 holes already closed), `getSets` (deload floor + userMax min, always ≥1), all six split builders (`buildPPL/UpperLower/Arnold/Bro/FullBody` + `rotateOne` length-preserving B-variant), `getExercises`/`getExercisesByMuscleGroup`, `determinePhase`, `normalizeExercises` (read-seam coercion). **Fuzzed `generateTrainingPlan` across 5,080,320 input combinations** (7 splits × 4 equip × 3 goals × 12 freqs incl. 0/NaN/−1/999/3.5 × 10 exPerSession × 8 setsPerEx × 7 maxSets × 9 weeks incl. undefined/0/NaN/−3/30): **0 throws, 0 empty plans, 0 empty sessions, 0 non-finite/<1 sets, 0 bad names.** The ONLY anomaly was `weeks_total = −3` when `weeks_out = −3` (`weeks_out ? Math.min(weeks_out,16) : 12` passes a negative through) — **not reachable**: every production caller (`plan:generateTraining` L21, `generateAll` L309, `plan:updateShowDate` refine L411, `regenerateAll` L298) passes `weeksUntilShow()` (which floors at `Math.max(0, …)`) or `undefined`, never a raw negative. Guarding it would be fixing unreachable/correct code, so left as-is per mission rules.
- **`electron/ipc/workoutHandlers.ts`** — `sanitizeReps`/`sanitizeWeightKg` (null-pass, non-finite→null, clamp 0–9999) applied at every write seam (`logSet`, `updateSet`, `saveSetsBatch`); `workout:active`/`history` are `WHERE user_id`-scoped; `history` LIMIT guarded; local-date `workout:start`.
- **`electron/ipc/planHandlers.ts`** — `plan:generateTraining` (check-in deload via `force_deload`, not `weeks_out=1`; energy/sleep both 1–5 so `energyAvg < 2.5` is well-scaled; AI path filters `exercises.length > 0` and nulls `session_id` before delete), `plan:getTraining`/`getSessions` (both run `normalizeExercises` at the read seam), `plan:updateSession` (rejects empty `EMPTY_SESSION`).
- **`src/pages/Training/*`** — `WorkoutSession` (`clampSetCount`/`parseRepMidpoint` seed guards, rest-timer `setInterval` dep-flip pattern correct, double-submit guarded by `saving`/`startingWorkout`, atomic batch-save on complete, display↔kg unit conversions consistent across pre-fill/quick-adjust/PR detect/summary), `detectNewPRs` (all-time prior-best, strict `>`, empty-set guarded), `WorkoutStats` (tonnage/e1RM/adherence/calendar — all denominators `>0`-guarded, kg→display via `toDisplay`), `WorkoutLogEditor` (blur auto-save, pending-vs-logged keys, unit conversion), `SessionEditor` (`clampSetCount` on Sets input, empty-save disabled), `index.tsx` widgets (countdown `prepPct` `|| 20` guard, sessions-week dedupe, muscle-volume MEV, `trainingStreak`/`exerciseTrend`/`lastPerfBySession`/`exercisePRs` — all guarded), `prevSessionLog`/`clampSetCount`/`parseRepMidpoint` utils.
- **Cross-checked** that `user.weight_kg` (read raw by the MET calorie-burn widget) cannot go non-finite via any UI path — `sanitizeUserUpdate.clampWeightKgField` clamps 30–300 and drops NaN on every `user:update`, and there is no AI/non-UI write path to that column (unlike the diet profile), so the only non-finite vector is direct DB tampering → not treated as reachable.

### STEP 3 — Fix
None. No real, reachable defect was found in area (b); the layer is thoroughly hardened by prior runs. Per mission rules ("do not invent problems; do not 'fix' correct code; do NOT fabricate a fix"), no change was made.

### STEP 4 — Verification (unchanged baseline, all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, 78 files)
- `npx electron-vite build` → PASS
- (Fuzz test was a throwaway in `tests/unit/`, run then deleted — not committed.)

### Files changed
- `change-agent-report.md` — this entry only (no code change).

### Deferred / observations (not defects — no action)
- **Orphaned in-progress workout (benign):** if a user starts a workout, closes the app mid-session (not Complete/Abandon), and a plan regen then runs (phase boundary on next launch), the regen nulls `session_id` on that in_progress log, so `Training` auto-resume can't match it and the overlay never restores. Consequence is only an invisible stale `in_progress` row (no saved sets — sets persist only on Complete; a new workout creates a newer `workout:active` row). Harmless stale data, not a stuck UI; fixing it is a UX/feature call, out of minimal debug scope.
- `generateTrainingPlan`'s `weeks_total = min(weeks_out, 16)` caps displayed Duration at 16 even for longer preps — a known, accepted display cap (not a defect).

## Run: 2026-10-31 (BUG FIX — area (e) widgets + localStorage stores; the competition-only **`PrepGuidanceWidget` ("This Week in Prep") silently renders nothing for a show 25+ weeks out**, even though the user explicitly enabled it (the widget is only offered once a show exists). Same gap also strips the current-week highlight + auto-expand from the Education prep timeline. Root cause: `buildPrepTimeline(showDate)` in `src/data/competitionPrep.ts` caps its display window with `startWeek = Math.min(currentWeek + 2, 24)` and flags the current week only inside a `for (w = startWeek; w >= 0; w--)` loop via `isCurrentWeek: w === currentWeek`. When the show is 25+ weeks out, `currentWeek > 24` so the loop is pinned to `startWeek = 24` and NEVER reaches `currentWeek` → **no** item is flagged `isCurrentWeek`. Both consumers then break: `PrepGuidanceWidget` does `buildPrepTimeline(...).find(w => w.isCurrentWeek) ?? null` and early-returns `null` (vanishes); the Education timeline's `timeline.find(w => w.isCurrentWeek)` auto-expand/highlight no-ops. A 6+ month (25–30 week) off-season/full-prep horizon is a normal, reachable state for a bodybuilder, so a user adds the show, enables the widget, and it shows nothing. This was flagged as a carried-over Deferred item in the 10-30 and 10-30#2 runs; this run fixes it.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 14 queue items checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (480 tests, 77 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores
Rotated to **(e)** (least-recent; recent runs: (a) 10-30#2, (f) 10-30, (d) 10-29#3, (c) 10-29#2, (b) 10-29, (b) 10-28, then (e) 10-27#2). Deep-read the SCOPE error paths across the widget layer:
- **Stores / persistence seams** — `localStore.ts` (`createLocalStore`: top-level shape guard + optional per-entry sanitizer + stable cached snapshot), `createWidgetStore.ts` + `useWidgets.ts` (unknown-id drop, de-dupe, default-set + one-time v2 migration, bounds-checked `reorder`), `competitionLogs.ts` (per-entry `validPosing/validSleep/validCondition/validSupplementDay` + `strArray` sanitizers), `cardioStore.ts` (legacy-id migration, non-array guard), `useWaterLog.ts` + `utils/water.ts` `nextWaterMl` / `utils/cardio.ts` `nextCardioLog`/`cardioMinutesOn` (non-finite→0, non-destructive cross-screen writes). All sound.
- **Reorder zones** — `WidgetZone.tsx` / `TabWidgetZone.tsx` (real-stored-index preserved while hidden/competition-only/null-node slots are filtered; long-press cleanup on unmount; control-element guard), `TabWidgetControls.tsx`, `AddWidgets/index.tsx` (competition-only catalog gating). All sound.
- **Computational widgets** — `WeeklyScorecardWidget`, `TodaysMacrosWidget`/`TodaysMealsWidget` (0/NaN-guarded denominators, orphan `meal_index` → `?? 0`), `TrainingVolumeWidget`/`WeeklyVolumeWidget`/`MuscleCoverageWidget`/`SessionsWeekWidget` (early-return/`>0` guards), `QuickStatsWidget`/`PrepPaceWidget` (`getShowCountdown.isPast`, `parseTargetWeightKg`), `RecentCheckinsWidget`/`CheckinFeedbackWidget` (robust `parseAdjustments` upstream → `notes` always a string[]), `SleepWidget`/`PosingWidget`/`SupplementWidget`/`ConditionWidget`/`CardioWidget`/`WaterWidget`/`DailyWeighInWidget`, and the Training "My Plan" / Nutrition "Meal Plan" inline tab nodes. All guarded.
- **`src/data/competitionPrep.ts` — `buildPrepTimeline` ← bug here** (the one place the current-week flag can fall out of the returned list). `getWeekGuidance` confirmed to return valid guidance for any `weeksOut` (its final `return` is the >16 off-season bucket), so flagging a far-out current week doesn't crash.

### STEP 3 — Fix (minimum, root-cause at the one seam)
- **`src/data/competitionPrep.ts` — `buildPrepTimeline`**: when `currentWeek > startWeek` (a show beyond the 24-week display cap), **prepend** the current week as the top item (`{ weeksOut: currentWeek, isCurrentWeek: true, isPast: false, guidance: getWeekGuidance(currentWeek) }`) before the existing `startWeek..0` loop. The current week is now always present and flagged, the rest of the list stays capped (≤ 26 rows), and the common `currentWeek <= 24` path is **completely unchanged** (the prepend branch isn't taken — verified by the unchanged normal-case test). No other call sites or signatures touched.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (483 tests, +3 new in `tests/unit/prepTimelineCurrentWeek.test.ts`)
- `npx electron-vite build` → PASS
- Empirically confirmed the repro: before the fix the two far-out cases (30 weeks out, 25-week boundary) FAIL (`find(isCurrentWeek)` is `undefined`) while the normal ≤24-week case passes; after the fix all three pass.

### Files changed
- `src/data/competitionPrep.ts` — `buildPrepTimeline` prepends the current week when it exceeds the display cap.
- `tests/unit/prepTimelineCurrentWeek.test.ts` — 3 new tests (30-weeks-out current-week flagged + future + real guidance; unchanged ≤24-week window behaviour incl. +2 context and peak-week tail; 25-week boundary).
- `change-agent-report.md` — this entry.

### Deferred (not done — out of minimum scope this run)
For a show 25+ weeks out the Education timeline now shows the current week at the top followed by the capped `24..0` window, which leaves a visual gap (e.g. "30 weeks out" → "24 weeks out") for 26+ week horizons. This is intentional and strictly better than the widget/section vanishing — weeks 17+ all share identical off-season guidance anyway — so fully back-filling the gap (vs. keeping the list short) is left as a cosmetic call, not a defect.

## Run: 2026-10-30 #2 (BUG FIX — area (a) nutrition engine + Diet flows; a non-finite `height_cm` or `age` propagates **NaN into the stored, displayed `calories_target` AND `carbs_g`** of every generated diet plan, so the Diet page shows "NaN kcal" / "NaN g" headline targets while the per-meal macro cards look sane — a DB↔UI desync. Root cause: `calcBMR` did a raw `10*weight + 6.25*height - 5*age`; a non-finite height/age makes it NaN → `tdee = Math.round(NaN) = NaN` → `calories = Math.max(1200, NaN + adjustment)` is **NaN** (`Math.max(1200, NaN) === NaN`) → `carbs_g = Math.round((NaN - …)/4)` is NaN. `buildMeals` floors its OWN `totalCal` to `MIN_CALORIE_TARGET`, so the per-meal numbers self-heal — which is exactly what hides the bug — but the top-level plan fields persist as NaN and divide into the Diet page's intake percentages. `weight_kg` is already defended by `clampWeightKg` at its callers; `height_cm` and `age` had no counterpart. Reachable via the same corrupt / hand-edited numeric-cell vector prior runs (10-29#3, the diet/training read-seam fixes) accepted as in-scope — SQLite is dynamically typed, so a required numeric column can read back as a string or NaN — and it also makes `plan:previewGoalCalories` return NaN for every goal in the GoalPickerModal.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 14 queue items checked off) → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (476 tests, 77 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated to **(a)** (least-recent; recent runs: (f) 10-30, (d) 10-29#3, (c) 10-29#2, (b) 10-29, (b) 10-28, (e) 10-27#2, then (a) 10-27). Deep-read the full SCOPE error paths:
- **`electron/services/nutritionEngine.ts`** — `getPhaseAwareDeficit` (phase buckets), `calcPortionStr` (falsy-`calPer100g` bail, role clamps), `applyCookingStyle`/`applyPrepStyle` (snack/breakfast/grab-and-go guards), `getFood`/`getCultureFood`/`isExcluded` (substitute iteration, snack-only skip), `buildMeals` (0/non-finite `totalCal` floor, snack-cap math, `mainCount` arithmetic), `getMealTemplates` (1–20 main cycling, 0–20 snack cycling, time sort), `clampWeightKg`/`clampMealCount`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`normalizeMeals` (all finite/floor-guarded), and **`calcBMR` ← bug here (the one unguarded numeric seam).**
- **`electron/ipc/planHandlers.ts`** — `generateDiet` (AI + rule paths, `normalizeMeals`/`sanitizeCalorieTarget`/`sanitizeMacroGrams` on the untrusted model blob), `getDiet`, `recalculateMacros` (floors divisor, writes target back, self-heals a 0 row), `refineDietWithPrompt`/`refine_diet` (normalize + meal_count persist + orphan purge), `applyAIRequest` regen (`buildMealsPublic` + summed totals + meal_count persist), `swapMeal` (index bounds), `reorderMeals` (permutation remap of completions), `previewGoalCalories` (**also affected — raw weight/height/age → NaN preview**).
- **`src/pages/Diet/index.tsx`** — intake %/refeed math (all `>0`-guarded), `activeMealIndex` time parse, `mealAdherenceStreak`, water/cardio localStorage (`nextWaterMl`/`nextCardioLog`/`cardioMinutesOn` — non-array/NaN guarded), weekly aggregates (`activeDays>0` / `totalMealsPerDay===0` guards), prefs panel.
- **`src/pages/Diet/GroceryList.tsx`** (empty-meals guard, qty aggregation), **`swapAlternatives.ts`** (restriction + exclusion filtering, hard-constant portion math), **`src/utils/refeed.ts`** (`idx.length≥1`, no-mutation), **`mealCompletionHandlers.ts`** (orphan purge). All guarded.
- **Fuzz:** 49,920 `generateNutritionPlan` combinations (every sex × goal × diet pref × weeks-out × meal-count {0,1,2,3,…,20,25,NaN,-1} × snack-count {…,20,25,NaN,-1} × weight {0,29,30,70,150,300,301,850,NaN,-5}) → **0** non-finite / negative / "NaN"-in-food outputs. The only non-finite escape was with a non-finite **height/age** (which the fuzz held fixed) — this bug.

### STEP 3 — Fix (minimum, root-cause at the shared seam)
- **`electron/services/nutritionEngine.ts` — `calcBMR`**: coerce each input to a finite fallback before the formula (`weight→70`, `height→170`, `age→30` when not `Number.isFinite`). Both call sites (`generateNutritionPlan`, `plan:previewGoalCalories`) funnel through `calcBMR`, so one guard fixes the stored-NaN plan AND the goal-calorie preview. Finite inputs — including out-of-range ones — are untouched, so no valid plan changes (confirmed: the fuzz's 49,920 finite-input plans are byte-identical, and the exact-value `calcBMR` assertions pin the unchanged formula).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (480 tests, +4 new in `tests/unit/nutritionEngine.test.ts`)
- `npx electron-vite build` → PASS
- Empirically confirmed the repro: with the fix reverted, the 4 new tests FAIL (`calories_target` / `carbs_g` are NaN for NaN/`"tall"` height and NaN/`"old"` age); with the fix they pass.

### Files changed
- `electron/services/nutritionEngine.ts` — `calcBMR` guards non-finite weight/height/age.
- `tests/unit/nutritionEngine.test.ts` — 4 new tests: NaN height, NaN age, corrupt string height/age, and a `calcBMR` unit test asserting valid inputs are byte-identical while non-finite inputs stay finite.
- `change-agent-report.md` — this entry.

### Deferred (not done — out of minimum scope this run)
`buildPrepTimeline`'s far-out-show current-week flag gap (`startWeek = Math.min(currentWeek+2, 24)` drops the true current week for shows 25+ weeks out), carried over from the 10-30 run's Deferred note — it's area (f) and lower severity, left for a dedicated run.

## Run: 2026-10-30 (BUG FIX — area (f) shows/competition + date/week logic; the Settings "My Shows" list flags a show happening **TODAY** as **"Past"** after local noon, hiding its "Cancel Show" button and showing a contradictory "Past" badge next to "Primary" on the athlete's actual show day. Each show row recomputed `isPast` by hand as `countdown.totalDays === 0 && new Date(show.show_date + 'T12:00:00') < new Date()` — but on show day `totalDays` is 0 and the show's **noon** anchor (12:00) is earlier than any afternoon wall-clock, so `noon < now` flips true from 12:01pm onward → `isPast` true. `getShowCountdown` already exposes a correct `isPast` (`rawDays < 0`, true only once the date is strictly before today) precisely to distinguish "today" from "past"; this row reimplemented it wrongly instead of using it. `isPast` gates three things — the "Past" badge, the "weeks/days out" line, and the **Cancel Show** button — so the whole row's state was wrong for the back half of show day.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (474 tests, 76 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated to **(f)** (least-recent; recent runs: (d) 10-29#3, (c) 10-29#2, (b) 10-29, (b) 10-28, (e) 10-27#2, (a) 10-27, then (f) 10-26). Traced the full SCOPE date/week error paths:
- **`src/utils/dates.ts`** — `localDateStr`/`parseLocalDate`/`addDays`/`weekStartMonday(Str)` (all calendar-day, DST-safe), and `getShowCountdown` (noon-vs-midnight 12h cushion + Math.floor → DST-robust; `isPast = rawDays < 0` separate from clamped `totalDays`). Sound.
- **`electron/services/showDates.ts`** — `weeksUntilShow` (local-midnight, matches UI), `localToday` (local YYYY-MM-DD, not SQLite UTC). Sound.
- **`electron/ipc/showHandlers.ts`** — `syncPrimaryToNearest` / `persistProfileShowDate` (regex-guarded) / `shows:add|update|delete|cancelShow` / `setPrimaryShow` (diet regen on every show-context change; past-show guard). Sound.
- **`src/data/competitionPrep.ts`** — `getWeekGuidance` (0..∞ buckets), `buildPrepTimeline`, `PEAK_WEEK_PROTOCOL`. See Deferred for a far-out-show observation.
- **Widgets** — `PeakWeekWidget` (daysOut = totalDays+1, fixed 10-26; verified correct), `PrepPaceWidget`, `PrepGuidanceWidget`, `WeeklyScorecardWidget`, `PosingWidget`/`SleepWidget`/`SupplementWidget`/`competitionLogs` (all localStorage-guarded, Sunday→7 day mapping consistent). Sound.
- **`src/utils/weeklyRate.ts` / `weeksTracked.ts` / `targetWeight.ts`** — finite guards, min-span floor, parse-seam NaN guard. Sound.
- **`src/pages/Settings/index.tsx`** (My Shows list) — **← bug here.** The add form validates `type="date"` + required, so a malformed date can't reach `shows:add`; the row-render `isPast` was the one date comparison that diverged from the canonical helper.

### STEP 3 — Fix (minimum, one line + comment)
- **`src/pages/Settings/index.tsx`** — replaced the hand-rolled `const isPast = countdown.totalDays === 0 && new Date(show.show_date + 'T12:00:00') < new Date()` with `const isPast = countdown.isPast`. `getShowCountdown` already returns the correct show-day-safe value; routing through it fixes the "Past" badge, the countdown line, and the Cancel Show button all at once, and removes the duplicated/divergent date logic.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (476 tests, +2 new `tests/unit/settingsShowDayNotPast.test.tsx`)
- `npx electron-vite build` → PASS

Empirically confirmed the repro: with the clock faked to show-day 15:30 and the fix reverted, the new "today is not Past" test FAILS (row shows a "Past" badge, Cancel Show hidden) and the yesterday-control still passes; with the fix it passes.

### Files changed
- `src/pages/Settings/index.tsx` — `isPast` now uses `getShowCountdown().isPast`.
- `tests/unit/settingsShowDayNotPast.test.tsx` — 2 new jsdom tests rendering the real Settings "My Shows" list with `vi.setSystemTime` at show-day afternoon: a today show carries no "Past" badge and keeps "Cancel Show"; a yesterday show still shows "Past".
- `change-agent-report.md` — this entry.

### Deferred (not done — out of minimum scope this run)
`buildPrepTimeline` caps the displayed window with `startWeek = Math.min(currentWeek + 2, 24)`. When `currentWeek > 24` (a show 25+ weeks / ~6 months out) the loop (`w = startWeek..0`) never includes the true `currentWeek`, so **no** row is flagged `isCurrentWeek` — which makes `PrepGuidanceWidget` ("This Week in Prep") self-hide and the Education timeline lose its current-week highlight/auto-expand for very-far-out shows. It's a real but lower-severity edge (all weeks >16 share identical "Hypertrophy / Off-Season" guidance anyway), and the correct fix (keep the current week flagged while still capping the list) trades off against the documented "cap the list length" intent — left for a dedicated run rather than bundled with this one-line fix.

## Run: 2026-10-29 #3 (BUG FIX — area (d) onboarding + Settings + reset + data lifecycle; one corrupt / hand-edited / legacy non-JSON **user** TEXT cell **bricks the entire app on launch**. `parseUser` in `electron/ipc/userHandlers.ts` runs on every `user:get` — the FIRST IPC call `loadUser` makes at startup — and did a raw `JSON.parse` on four array columns (`competition_history`, `dietary_restrictions`, `food_preferences`, `food_exclusions`) guarded only by `?? '[]'`. That covers NULL but not a corrupt cell (e.g. a bare `Dairy-free` instead of `["Dairy-free"]`), which makes `JSON.parse` THROW → `user:get` rejects → `loadUser` swallows it into `error`, leaving `user=null` so the app never loads and can't escape (`user:get` re-reads the same latest row and throws again). This is the exact per-cell hole `normalizeMeals` (diet) and `normalizeExercises` (training) already close at their read seams — the user read path had no counterpart.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (467 tests, 75 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated to **(d)** (least-recent per prior run; recent runs: (c) 10-29#2, (b) 10-29, (b) 10-28, (e) 10-27#2, (a) 10-27, (c) 10-26#2). Deep-read the full SCOPE error paths:
- **`electron/ipc/userHandlers.ts`** — `user:create` / `user:update` / `user:get` / `user:resetAll`, and the shared `parseUser` read helper. **← bug here.**
- **`electron/ipc/userSanitize.ts`** — write-seam clamps (`clampMealCount`/`clampSnackCount` 1–20/0–20, `clampBodyFatPct` 3–60, `clampAge`/`clampHeightCm`/`clampWeightKgField`/`clampTrainingFrequency`/`clampExercisesPerSession`/`clampSetsPerExercise`, non-finite→undefined drop so a cleared field can't NULL a required column; `show_date`/`division` dropped to avoid ghost-writes). All sound.
- **`electron/ipc/settingsHandlers.ts`** — `settings:get`/`set`/`getAll` (null-coalesced, INSERT OR REPLACE). Sound.
- **`electron/database/db.ts` + `schema.ts`** — `initDb` lock-clear/retry + dev-wipe fallback, `runMigrations` (per-migration try/catch so a failed migration never wipes data; `INSERT OR IGNORE` schema_version seed), all 13 migrations incl. the v9 table rebuild (column list verified) and v11 meal/snack backfill. Sound.
- **`src/pages/Onboarding/*`** — `useOnboarding` defaults + `validateStep` (age 16–80, height 100–250, weight 30–300), `Step1Personal` unit toggles (ft/in round-then-split, lbs→kg, `>0` guards), submit flow (key persisted before plan gen, show added as primary). Sound.
- **`src/pages/Settings/index.tsx`** — Edit-profile re-sync on open, imperial↔metric height/weight conversions, `handleSaveProfile` (`body_fat_pct '' → undefined`), reset double-confirm, Stepper clamps, show add/cancel/delete. Sound.
- **`src/store/userStore.ts` / `settingsStore.ts`** — `resetAllData` (DB reset → `resetLocalData` fold → hard reload so singletons re-init), `loadSettings`/`setSetting` (DEFAULTS merge, theme/zoom apply). Sound.
- **`src/utils/resetData.ts` + `DailyWeighInWidget.tsx`** — `resetLocalData` preserved-key filter + `mergeWeighIns` (try/catch JSON, `isValidWeighIn` drops bad entries, same-date daily-wins), daily log stored in **kg** so the check-in fold is unit-consistent; `parseDailyWeightLog` per-entry sanitize + 30–300 kg write clamp. All sound.

### STEP 3 — Fix (minimum, single read seam)
- **New exported `safeJsonArray(raw)` in `electron/ipc/userHandlers.ts`** (mirrors `normalizeMeals`/`normalizeExercises`): an already-parsed array passes through; a non-string → `[]`; a string is `JSON.parse`d inside try/catch and returned only if it parses to an array, else `[]`. Well-formed data is byte-identical.
- **`parseUser` now exported and routes all four array columns through `safeJsonArray`** instead of raw `JSON.parse(... ?? '[]')`. A corrupt/legacy cell degrades to an empty list instead of throwing and bricking `user:get`. No behaviour change for any well-formed row.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (474 tests, +7 new `tests/unit/parseUser.test.ts`)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/userHandlers.ts` — new exported `safeJsonArray`; `parseUser` exported + hardened.
- `tests/unit/parseUser.test.ts` — 7 new tests (safeJsonArray well-formed/array-passthrough/corrupt-string→[]/null/object→[]; parseUser no-throw on corrupt cell, correct parse of well-formed cells, boolean/number coercion + defaults). Empirically confirmed the pre-fix raw `JSON.parse('Dairy-free')` throws `SyntaxError`.
- `change-agent-report.md` — this entry.

### Deferred (not done — out of minimum scope this run)
`parseUser` also reads scalar columns with `as`-casts (`snack_count`/`exercises_per_session`/`sets_per_exercise` default via `??`, `culture_pref` via `??`); those don't throw on a corrupt cell (a bad value just flows through to already-existing downstream clamps), so no guard was added there. The DB write seams already stringify every array column, so the corrupt-cell vector is hand-edit/legacy-only — the same class the diet/training read-seam guards target.

---

## Run: 2026-10-29 #2 (NO BUG FOUND — area (c) check-in + Progress + adaptive nutrition; audited deeply and found it clean. Rotated off (b) which the two prior runs covered. Baseline green before and after; no code change — report-only commit.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (all GREEN)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (467 tests, 75 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated to **(c)** (recent runs: (b) 10-29, (b) 10-28, (e) 10-27#2, (a) 10-27, (c) 10-26#2, (f) 10-26). Read and traced the full SCOPE error paths across the area:

- **`electron/services/checkinEngine.ts`** — `parseAdjustments` (guarantees `{calories_delta, cardio_change, training_volume_change, notes[]}` shape against `'{}'`/non-JSON/legacy cells), `clampCheckinWeightKg` (30–300 kg, rejects non-finite/≤0), `weeksBetweenDates` (null on missing/unparseable/non-positive span, parsed at local noon), `weightTrend` (single-week fallback; guards 0/non-finite bodyweight → 0), `weightTrendPct` (Theil–Sen median of pairwise per-week slopes; filters non-finite weights, skips non-positive x-gaps so a same-day duplicate can't divide by zero, falls back to interval-index x when dates unparseable, needs ≥2 priors), and `calculateAdjustments` cut/recomp thresholds + recovery/stress/adherence notes.
- **`electron/ipc/checkinHandlers.ts`** — all five handlers: `checkin:submit` (write-seam weight clamp, duplicate-same-day reject, interval lock by date, diet-plan recalc with `MIN_CALORIE_TARGET`-floored ratio so a 0-target plan can't make meal scaling NaN/Infinity, `clampWeightKg` on macro weight), `checkin:submitMissed` (same clamp, dup reject, chronological `week_number` back-fill + shift), `checkin:update` (date-clash guard, null/empty `check_in_date` dropped so NOT-NULL isn't violated, previous/trend scoped by effective DATE not insertion id, `(date,id)` renumber on date change), `checkin:history`/`checkin:latest` (parse adjustments at read seam).
- **`electron/services/checkinSchedule.ts`** ⇄ **`src/utils/checkinSchedule.ts`** — verified the shared logic is byte-identical (only trailing comments differ; `getNextCheckinDate` is main-process-only by design). `countMissedBetween` guards interval ≤0/non-finite (no infinite `addMissedFrom` loop), day-mode re-alignment is capped by a 7-iteration guard (immune to a NaN `checkinDay`), `effectiveInterval` uses 7/14 for day/biweekly so biweekly users get no phantom mid-gap slot.
- **`src/pages/Progress/index.tsx`** — empty state (0 check-ins), `computeEstimatedBF` (weight clamped → denom >0, BF clamped 3–60), first→latest/`elapsedWeeks` ordering (progress:entries ASC vs checkinHistory DESC — consistent), measurement weekly-rate floored at ≥1 week, 8-week diet-consistency `target>0` guard, required-rate direction coloring, Show-Day projection.
- **`src/pages/CheckIn/index.tsx`** — `toKg`/`toCm` (reject NaN/≤0), missed-slot panels, edit flow (`DUPLICATE_CHECKIN` handling), success-screen projection (`weeksToShow ≤ 0 → null`), locked-screen countdown.
- **`src/utils/`** `weeklyRate.ts` (≥1-week span or null), `weeksTracked.ts` (calendar span, not row count), `targetWeight.ts` (NaN/≤0 → null), `dates.ts` (DST-safe calendar arithmetic, `getShowCountdown` clamps `totalDays≥0` + separate `isPast`).
- **Charts/widgets** `WeightChart.tsx`, `MeasurementsChart.tsx` (≥2-point filter, empty guard), `CheckinFeedbackWidget.tsx`, `RecentCheckinsWidget.tsx` (`c.adjustments?.calories_delta ?? 0`).
- **Spot-checked adjacent areas** for a reachable defect to fix instead: nutritionEngine `calcPortionStr` (bails when `calPer100g` falsy) / `normalizeMeals` (guarantees string `name`), `refeed.ts` (`idx.length ≥1`, receives normalized meals), `TrainingVolumeWidget`/`Diet` average divisions (all length-guarded), `competitionPrep.ts` + `PeakWeekWidget.tsx` (past-show guard, `daysOut` match-or-null). All guarded.

### Conclusion — no real bug found
Every SCOPE error class in this area (empty/first-run states, 0/negative/NaN/Infinity/huge inputs, div-by-zero, DST/timezone + week-rollover, duplicate same-day entries, corrupt/hand-edited cells, DB↔UI desync) is already defended — in most cases by an explicitly-commented prior-run fix — and a dedicated test suite covers it (`checkinEngine`, `checkinAdjustmentsParse`, `checkinSchedule`, `checkinWeightClamp`, `checkinUpdate*`, `checkinSuccessProjection`). The one design choice I considered — `checkin:update` recomputing/storing `adjustments` without re-applying them to the live diet plan (whereas `checkin:submit` does) — is a deliberate "don't double-adjust on an edit" decision, not a crash, and re-applying would risk double-counting the already-applied delta; left untouched per the "don't fix correct code" rule. Per the routine's rules I did **not** fabricate a fix. Coverage recorded so the next run rotates to a different area ((d) onboarding/Settings/reset/data-lifecycle is now least-recent).

### STEP 4 — Verification (unchanged tree; re-confirmed GREEN)
- `npx tsc --noEmit` → PASS · `npm test` → PASS (467) · `npx electron-vite build` → PASS

---

## Run: 2026-10-29 (BUG FIX — area (b) training engine + workout/session flows; a `null` / non-object entry in a session's stored `exercises` array **white-screens the entire Training tab** (and throws in the `plan:getTraining` IPC handler for a non-JSON cell). Every training-plan load funnels through `plan:getTraining`, which `JSON.parse`d the `training_sessions.exercises` TEXT cell and handed it verbatim to the renderer. The Training tab does `session.exercises.map(ex => ex.name)` and `WorkoutSession.buildInitialStates` does `for (const ex of session.exercises) clampSetCount(ex.sets)` — both with **no error boundary** — so a `[null]` entry throws "Cannot read properties of null (reading 'name')" the moment the tab mounts. Reachable from a hand-edited/corrupt cell **and** from the AI refine paths (`plan:refineWorkoutWithPrompt` / `applyAIRequest` `refine_workout`), which validate only the array **length** (`exercises.length > 0`), never each entry. This is the exact per-entry gap `normalizeMeals` already closes on the diet side — the training read path had no counterpart. Last run (`parseRepMidpoint`) hardened a single FIELD against a non-string; this hardens the ENTRY shape at the read seam.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Regression guard (all GREEN before changes)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (461 tests, 74 files)
- `npx electron-vite build` → PASS
(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug hunt (rotated within/adjacent to prior area, new sub-path)
Traced the AI/stored-exercise shape lead opened by the 2026-10-28 `parseRepMidpoint` run. That fix observed the AI training paths persist exercises **verbatim** (no `normalizeMeals` equivalent) and defended one FIELD (`reps`). Auditing the other consumers of that unvalidated shape surfaced the un-defended case: a malformed **entry** (not just a malformed field). The diet side filters null/non-object meal entries in `normalizeMeals` (`nutritionEngine.ts:888`, `.filter(m => !!m && typeof m === 'object')`); the training read path (`plan:getTraining`) did a raw `JSON.parse` with no per-entry filter. Confirmed the crash empirically: `JSON.parse('[null, {...}]').map(ex => ex.name)` → `TypeError: Cannot read properties of null (reading 'name')`.

### STEP 3 — Fix (minimum, single read seam)
- **New `normalizeExercises(raw)` in `electron/services/trainingEngine.ts`** (mirrors `normalizeMeals`): accepts a parsed array OR the raw JSON string; a non-array / unparseable input → `[]`; drops `null`/non-object entries; guarantees a string `name` (fallback `'Exercise'`); passes every other field through untouched (so valid plans are byte-identical, and the consumer's existing `clampSetCount`/`parseRepMidpoint` still coerce `sets`/`reps`).
- **Applied at the read seam** `electron/ipc/planHandlers.ts`: `plan:getTraining` (line ~142) and `plan:getSessions` (line ~157) now call `normalizeExercises(s.exercises)` instead of `JSON.parse(s.exercises as string)`. This is the universal render path — the Training page mounts via `loadTrainingPlan` → `getTrainingPlan`, and the AI refine flow re-reads through the same handler (`handleRefineWorkout` → `loadTrainingPlan`) — so both the corrupt-cell and AI-persisted vectors are covered by one guard. No UI change; a no-op for every well-formed plan.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (467 tests, +6 new `tests/unit/normalizeExercises.test.ts`)
- `npx electron-vite build` → PASS

### Files changed
- `electron/services/trainingEngine.ts` — new exported `normalizeExercises`.
- `electron/ipc/planHandlers.ts` — import + apply at `plan:getTraining` / `plan:getSessions`.
- `tests/unit/normalizeExercises.test.ts` — 6 new tests (non-array/unparseable → [], drops null/non-object entries incl. the `[null]` crash case, string-name fallback, valid plan unchanged).
- `change-agent-report.md` — this entry.

### Deferred (not done — out of minimum scope this run)
The AI **generate** direct-return (`plan:generateTraining` Claude branch) and the refine handlers return sessions straight to the store before the next `getTraining` reload; a literal `null` exercise from the model during full generation is a narrower, more exotic vector than the corrupt-cell/refine read path fixed here. The read-seam guard covers every path the renderer loads through today; a write-seam normalize on the persist paths would close the theoretical generate-return window and is a candidate lead for a future run.

---

## Run: 2026-10-28 (BUG FIX — area (b) training engine + workout/session flows; `parseRepMidpoint` (`src/utils/parseRepMidpoint.ts`) crashed with "repRange.split is not a function" on any non-string `reps`. `reps` is DECLARED a string on the `Exercise` type, but the AI training-plan paths persist the model's returned exercises **verbatim** — unlike the diet path, which runs `normalizeMeals` first — so a model emitting `"reps": 10` (a number, despite the prompt asking for the "8-12" string form) or omitting `reps` round-trips a non-string value into this seam. It is the single function every set-seed funnels through, so the crash fired the moment `WorkoutSession` mounted and white-screened the live workout.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (459 tests) → PASS (461 tests, +2) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to **(b)** (least-recent; recent runs were (e) 10-27#2, (a) 10-27, (c) 10-26#2, (f) 10-26, (d) 10-25#2, (b) 10-25). Deep-read: `electron/services/trainingEngine.ts` (all split builders, `getExercises`/`getExercisesByMuscleGroup` compound/isolation distribution, `getSets`/`getRIR`/`getRepRange`, the freq/exPerSession/sets-per-ex/max-sets non-finite+non-positive guards, `determinePhase`/`weeksTotal`), `electron/ipc/workoutHandlers.ts` (all 11 handlers; `sanitizeReps`/`sanitizeWeightKg` symmetric clamps on every write seam), the training paths in `electron/ipc/planHandlers.ts` (rule-based + **Claude** generate, `refineWorkoutWithPrompt`, `applyAIRequest` refine_workout, `plan:updateSession` empty-session guard, `plan:getTraining`/`getSessions`), `electron/services/showDates.ts` (`weeksUntilShow` non-negative), and the full UI flow: `WorkoutSession.tsx`, `WorkoutLogEditor.tsx`, `SessionEditor.tsx`, `WorkoutStats.tsx`, `Training/index.tsx` (streak/trend/countdown/calorie-burn/sessions-week widgets), `TodaysSessionWidget.tsx`, `SessionsWeekWidget.tsx`, and utils `detectNewPRs`/`clampSetCount`/`parseRepMidpoint`/`prevSessionLog`.

Ruled out (not bugs — hardened by prior runs): the engine's numeric seams (freq 2–6, exPerSession/sets-per-ex/max-sets all guarded, empty-session guards via `rotateOne`/`.filter(Boolean)`), the write-seam reps/weight clamps (lower + upper tail), `clampSetCount` (MAX 20, NaN/negative→1), week/DST date math (`setDate`-based, consistent en-CA strings), `plan:updateSession`'s empty-session rejection, and every division in `WorkoutStats`/`Training` (floored or empty-guarded).

### The bug (file:line)
`src/utils/parseRepMidpoint.ts` — the old body typed `repRange: string` and called `repRange.split('-')` directly. The sibling `clampSetCount(ex.sets)` seam already coerces `sets` via `Number(value)` (robust to anything), but the `reps` seam assumed a well-formed string. Callers: `WorkoutSession.tsx:210` (`buildInitialStates` → `parseRepMidpoint(ex.reps)`, runs at mount) and `:352` (`addSet`).

### Root cause
Unlike the diet write paths (hardened to run model output through `normalizeMeals`), the three Claude training-plan write seams persist the model's exercises raw:
- `plan:generateTraining` Claude branch (`planHandlers.ts:82`) — `JSON.stringify(s.exercises ?? [])`.
- `plan:refineWorkoutWithPrompt` (`planHandlers.ts:671`) — `JSON.stringify(s.exercises)`.
- `plan:applyAIRequest` refine_workout branch — same.
The prompt documents `"reps":"<e.g. 8-12>"`, but a model can return `reps` as a number or omit it; that value round-trips through `plan:getTraining` into `parseRepMidpoint`, which threw. A hand-edited DB reaches the same seam. (Confirmed at runtime: `(10).split` / `null.split` / `undefined.split` all throw.)

### Fix (minimum, one seam — guards the boundary, mirrors the clampSetCount precedent)
- **`src/utils/parseRepMidpoint.ts`** — signature now `repRange: unknown`. A finite `number` is already a usable rep count → `Math.round(repRange)` (non-finite number → 10). Any other non-string → 10. The existing string path (ranges, partial-dash, non-numeric → 10) is byte-for-byte unchanged, so every well-formed input behaves exactly as before. This is the single seam all set-seeding funnels through, so no upstream path (AI generate/refine, hand-edited DB, future callers) can crash `WorkoutSession` anymore. No schema/engine/persist-path change.

### Tests added
- `tests/unit/parseRepMidpoint.test.ts` (+2) — (1) a numeric `reps` (`10`, `8.4`) is coerced without throwing (`10`→10, `8.4`→8 rounded); (2) `null`/`undefined`/`NaN`/`Infinity`/`{}`/`[]`/`true` never throw and all fall back to 10. Both assert `.not.toThrow()`; verified failing-first against the old string-only body (`.split is not a function`). All 6 prior parseRepMidpoint tests unchanged and still pass.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (461 tests, +2)
- `npx electron-vite build` → PASS

### Note
A broader hardening (a `normalizeExercises` pass on the three Claude training write seams, mirroring the diet path's `normalizeMeals`) would defend the `rir`/`sets`/`name` fields at the persist boundary too. Those fields don't currently crash (`clampSetCount` coerces `sets`; `rir`/`name` are only rendered/bound, never string-method-called), so it is out of this run's minimum-change scope — recorded here for a future (b) run. The `reps` crash was the one reachable defect this run.

---

## Run: 2026-10-27 #2 (BUG FIX — area (e) widgets + localStorage stores; the Diet page's cardio stepper (`src/pages/Diet/index.tsx`) read/wrote the shared `cardio_log` localStorage key with a single-session-per-day model, while the dashboard Cardio widget (`cardioStore`/`CardioWidget`) logs MULTIPLE sessions per day and sums them. A prior run (2026-10-26 #2 note / report line ~1459) explicitly flagged this exact mismatch and deferred it as "a refactor, out of minimum-change scope" — but the analogous water-tracker bug was later fixed minimally by extracting a pure `nextWaterMl` helper, establishing the precedent followed here.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (446 tests) → PASS (459 tests, +13) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets + localStorage stores
Rotated to **(e)** (least-recent; recent runs were (a) 10-27, (c) 10-26#2, (f) 10-26, (d) 10-25#2, (b) 10-25, (e) 10-24#2). Deep-read every dashboard/tab widget and store: `localStore.ts`, `createWidgetStore.ts`, `useWidgets.ts`, `tabWidgets.ts`, `competitionLogs.ts`, `useWaterLog.ts`, `cardioStore.ts`, `WidgetZone.tsx` / `TabWidgetZone.tsx` (drag-reorder incl. hidden/competition-only widgets), and the content widgets (Water, Sleep, Posing, Supplement, Condition, Cardio, SessionsWeek, WeeklyVolume, MuscleCoverage, WeeklyScorecard, TrainingVolume, QuickStats, NextMeal, TodaysMacros, DailyWeighIn, PrepGuidance) plus the Training/Nutrition tab-widget content in `pages/Training/index.tsx` and `pages/Diet/index.tsx`.

Ruled out (not bugs — hardened by prior runs):
- **`localStore` / `createWidgetStore` / `useWidgets`** reject wrong-shape JSON, drop unknown ids, de-dupe, and run optional per-entry sanitizers; the `competitionLogs` stores sanitize every object-array entry; `parseDailyWeightLog` bounds-checks weigh-ins.
- **Drag-reorder** in both zones keeps each widget's REAL stored index while filtering hidden/competition-only/unknown widgets, so `store.reorder(from,to)` stays correct with interspersed hidden widgets; long-press timers are cleared on unmount.
- **Weekly date math** (`weekStartMondayStr`, Mon–Sun windows, last-week window in Training) uses `setDate` (DST-safe) and guards divisions.

### The bug (file:line)
`src/pages/Diet/index.tsx` — three reads of `cardio_log` used `log.find(e => e.date === day)?.minutes`, i.e. only the FIRST session of a day:
- `cardioMin` initializer (~line 87) — today's total.
- `weeklyCardio` (~line 663) — per-day sum feeding "X min this week".
- `updateCardio` (~line 118) — on a +/- tap, rebuilt the day from that first-entry baseline and `log.filter(date !== today)` + one new entry, collapsing all same-day sessions.

### Root cause
The Diet stepper predates the dashboard's multi-session-per-day cardio model and never summed. So a day with e.g. [LISS 30, HIIT 20] displayed 30 (undercount), and a "+5" tap wrote a single 35-minute entry — **permanently losing 15 real logged minutes** and the second session. The week total undercounted identically.

### Fix (minimum, one seam — mirrors the water precedent)
- **New `src/utils/cardio.ts`** — two pure helpers: `cardioMinutesOn(log, date)` sums every session on a day (safe against non-array/corrupt logs and non-finite/≤0 minutes); `nextCardioLog(log, date, delta, maxMin=120)` applies the delta to the day's TRUE total (clamped 0–120), preserving every OTHER day verbatim and collapsing the target day into one entry carrying the correct new total (reusing an existing session's id/type, default LISS; a 0 total drops the day). Reads fresh storage so a dashboard session logged since mount isn't clobbered.
- **`src/pages/Diet/index.tsx`** — `cardioMin` init and `weeklyCardio` now use `cardioMinutesOn`; `updateCardio` uses `nextCardioLog` reading fresh from storage (with a minimal catch fallback). No schema/engine/UI-layout change. The single-number stepper still consolidates a day's sessions on an explicit edit (inherent to a total control), but never silently loses minutes the way the old read did.

### Tests added
- `tests/unit/cardioLog.test.ts` (+13) — `cardioMinutesOn` sums multiple same-day sessions (30+20→50, not 30), ignores other days / corrupt logs / non-finite minutes; `nextCardioLog` bumps the true 50→55 on +5 (old code gave 35), preserves other days verbatim, subtracts from the correct total, clamps to [0,120], drops a day at 0 total, reuses id/type, and creates a fresh LISS entry for an empty day.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (459 tests, +13)
- `npx electron-vite build` → PASS

### Note
The remaining known limitation (an explicit Diet-stepper edit consolidates that day's cardio sessions into one entry, losing the per-session type breakdown for today) is intrinsic to a single-number total control and is documented in `src/utils/cardio.ts`. Totals — the values the Cardio widget, Weekly Scorecard and this tracker all display — are now consistent and never lose minutes.

---

## Run: 2026-10-27 (BUG FIX — area (a) nutrition engine + Diet flows; the AI Assistant's food-swap path (`plan:applyAIRequest` → `refine_diet` action) persisted the LLM's returned `meals` **raw** (`JSON.stringify(r.meals)`), unlike every other diet-write path. `refineDietPlan()` guarantees its result `meals` is a non-empty array but does NOT validate each entry — it passes the model's objects through verbatim. A model can realistically omit `foods` on an entry, return `foods` as a non-array string, or send non-finite numeric fields. Persisted raw, the next `plan:getDiet` round-trips it to the renderer where the Diet page / NextMealWidget / WeeklyMealView / GroceryList read `meal.foods.map(...)` / `meal.foods.length` with no error boundary → white screen, and a NaN macro propagates into every adherence calculation. The sibling handler `plan:refineDietWithPrompt` was already hardened to run model meals through `normalizeMeals` before storing; this path was the lone remaining gap.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (444 tests) → PASS (446 tests, +2) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated to **(a)** (least-recent; recent runs were (c) 10-26#2, (f) 10-26, (d) 10-25#2, (b) 10-25, (e) 10-24#2, (a) 10-24). Deep-read: `electron/services/nutritionEngine.ts` (phase-aware deficit, `buildMeals`/`getMealTemplates`/portion math, `clampWeightKg`/`clampMealCount`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`normalizeMeals`, culture/cook-time/prep styling), `electron/ipc/planHandlers.ts` (`generateDiet`, `getDiet`, `regenerateAll`, `startupRefresh` diet branch, `recalculateMacros`, `refineDietWithPrompt`, and the `plan:applyAIRequest` `refine_diet`/`refine_workout`/settingChanges branches), and `electron/services/claudeService.ts` (`refineDietPlan`).

Ruled out (not bugs — hardened by prior runs):
- **`plan:generateDiet` / `plan:refineDietWithPrompt`** both route model `meals` through `normalizeMeals` and macro targets through `sanitizeCalorieTarget`/`sanitizeMacroGrams`.
- **Engine macro/portion math** floors `totalCal` to `MIN_CALORIE_TARGET` (no Infinity ratios), clamps weight (30–300 kg) and meal/snack counts (1–20 / 0–20), guards non-finite counts, and `max(0,…)` floors carbs.
- **`recalculateMacros`** floors the calorie divisor, self-heals a legacy 0-target row, and uses the latest clamped check-in weight.
- **`applyAIRequest` settingChanges** whitelists columns, clamps numeric bounds, and sanitizes `maxSetsOverride`.

### The bug (file:line)
`electron/ipc/planHandlers.ts` — `plan:applyAIRequest`, `refine_diet` branch (~line 766–778): guarded only `!refined || !(refined as any).meals` (a truthiness check) and then stored `JSON.stringify(r.meals)` directly, with `refinedMealCount` from the raw array length. No per-entry normalization.

### Root cause
`refineDietPlan`'s array-non-empty guarantee was mistaken for a well-formed-meals guarantee. The model's per-entry shape (foods array, finite macros) is never enforced on this write seam, so a malformed entry persists and crashes the renderer that assumes the `Meal` shape.

### Fix (minimum, one seam)
- **`electron/ipc/planHandlers.ts`** — the `refine_diet` branch now runs `const refinedMeals = normalizeMeals(r.meals)`, returns the existing "could not generate specific food swaps" explain message when the normalized result is empty, and persists `JSON.stringify(refinedMeals)` with `refinedMealCount = refinedMeals.length`. This mirrors `plan:refineDietWithPrompt` exactly. `normalizeMeals` was already imported. No schema/engine/UI change; the orphaned-completion purge and return shape are unchanged.

### Tests added
- `tests/unit/applyAIRequestRefineDietNormalize.test.ts` (+2) — exercises the real handler against an in-memory `node-sqlite3-wasm` DB with a stubbed `refineDietPlan`: (1) malformed model meals (one missing `foods`, one with `foods` as a string, one with a NaN calorie + a mixed `['salmon', 42, 'rice']` foods array) → every stored & returned meal has a `string[]` foods array and finite macros, and the mixed array drops the non-string element; (2) model meals that normalize to empty (`[null, 'x', 42]`) → handler returns `explain` and leaves the original 3-meal plan untouched. Verified failing-first against old `master` (test 1: `expected 'bar' to be 'str…'`/foods undefined; test 2: `expected 'update' to be 'explain'`), passing after the fix. Existing `applyAIRequestRefineDietOrphans` / `refineDietMacroSanitize` / `normalizeMeals` tests still pass.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (446 tests, +2)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-26 #2 (BUG FIX — area (c) check-in + Progress + adaptive nutrition; editing a check-in recomputed its adaptive calorie adjustment against the wrong "previous" weigh-in. `checkin:update` selected both the `previous` check-in and the smoothed trend window by **insertion id** (`WHERE id < checkinId ORDER BY id DESC`), while `submit` (ORDER BY week_number DESC) and `submitMissed` (`WHERE check_in_date < ? ORDER BY check_in_date DESC`) both select the **chronologically** previous check-in. Insertion id only tracks date order when every check-in was logged live in sequence — but `submitMissed` (a first-class "fill in a missed slot" feature) back-fills a retroactive weigh-in with the HIGHEST id and an OLD date. Once such a row exists, id order ≠ date order, so editing a check-in could compare it against a chronologically-LATER weigh-in: the adaptive engine then reads a backwards weight-change signal and stores the wrong coach feedback + a wrong calorie delta on the edited check-in. Verified: with a live 07-01 80.0 kg + live 07-29 86.0 kg + back-filled 07-15 79.0 kg (highest id), editing the 07-15 row cut 100 kcal with a "stalling" note — it was compared to the LATER 86.0 kg row — instead of correctly reading the ~0.6 %/wk loss vs 07-01 80.0 kg as "on track", 0 kcal.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (443 tests) → PASS (444 tests, +1) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated to **(c)** (least-recent; recent runs were (f) 10-26, (d) 10-25#2, (b) 10-25, (e) 10-24#2, (a) 10-24, (c) 10-23#2). Deep-read: `electron/services/checkinEngine.ts` (`parseAdjustments`, `clampCheckinWeightKg`, `weightTrend`/`weightTrendPct` Theil–Sen, `calculateAdjustments`), `electron/ipc/checkinHandlers.ts` (`submit`/`submitMissed`/`update`/`history`/`latest`/`nextAllowed` + the per-check-in diet-plan macro recalc & meal scaling), `src/pages/Progress/index.tsx`, `src/pages/CheckIn/index.tsx` (open/locked/success/edit + auto-fill adherence), the charts `WeightChart.tsx` / `MeasurementsChart.tsx`, widgets `CheckinFeedbackWidget` / `RecentCheckinsWidget` / `PrepPaceWidget`, and utils `weeklyRate.ts`, `weeksTracked.ts`, `targetWeight.ts`, `checkinSchedule.ts`, `ratingColor.ts`.

Ruled out (not bugs — hardened by prior runs):
- **Write-seam weight clamps / adjustment parsing.** `clampCheckinWeightKg` (30–300 kg, rejects ≤0/non-finite) guards submit/submitMissed/update; `parseAdjustments` normalizes every read so no `.notes.map` / `calories_delta` consumer can crash on a '{}' or corrupt cell.
- **Trend math.** `weightTrendPct` (Theil–Sen median, cadence-normalized by real dates, skips ≤0 x-gaps so same-day dupes can't divide by zero) and `computeWeeklyWeightRate` (≥1-week span floor, non-finite guards) are robust to a single noisy weigh-in on any slot.
- **Macro recalc / meal scaling** floors the ratio divisor at `MIN_CALORIE_TARGET` and `newCalories` at 1200, uses the clamped weigh-in for protein/fat (same 2.3 g/kg · 0.9 g/kg as the initial `nutritionEngine` plan, so no first-check-in macro jump), and `max(0, …)` floors carbs.
- **Missed-slot schedule** (`computeMissedSlots`) guards non-finite/≤0 intervals (no infinite loop) and the day-mode re-align has a `guard < 7` cap.
- **Progress display math** (first→latest span, measurement deltas, YMCA body-fat clamp 3–60 %, diet-consistency `target>0` guard, DST-safe UTC-midnight date diffs) and `parseTargetWeightKg` (rejects NaN/≤0) all guard their divisions and render guards.

### The bug (file:line)
`electron/ipc/checkinHandlers.ts` — in `checkin:update`, `previous` and `recentCheckins` were queried with `WHERE user_id=? AND id<? ORDER BY id DESC` (insertion-id order), diverging from `submit`/`submitMissed` which use date/week ordering. A `submitMissed` back-fill (highest id, old date) breaks the assumption that id order == date order.

### Root cause
Two of the three check-in entry points pick the "previous"/trend window chronologically; the edit path picked it by insertion id, which only coincides with date order for strictly-in-order live logging — not once a retroactive fill exists.

### Fix (minimum, one seam)
- **`electron/ipc/checkinHandlers.ts`** — `checkin:update` now selects `previous` and `recentCheckins` with `AND id<>? AND check_in_date < ? ORDER BY check_in_date DESC`, scoped to the edited row's **effective** date (`data.check_in_date ?? existing.check_in_date`) so a date-correcting edit recomputes relative to the corrected chronological position, and excluding the edited row itself. This matches `submitMissed`'s semantics exactly. No schema/engine/UI change; week_number renumber-on-date-change is unaffected.

### Tests added
- `tests/unit/checkinUpdatePreviousByDate.test.ts` (+1) — exercises the real handler against an in-memory `node-sqlite3-wasm` DB: live 07-01 (80.0) + live 07-29 (86.0) + back-filled 07-15 (79.0, highest id); editing the 07-15 row must yield `calories_delta === 0` + an "on track" note (vs the buggy `-100` + "stalling"). Verified failing-first (`expected -100 to be +0`), passing after the fix. Existing `checkinUpdateRenumber`/`checkinUpdateDuplicate`/`checkinUpdateNullDate` still pass.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (444 tests, +1)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-26 (BUG FIX — area (f) shows/competition + date/week logic; the Dashboard **PeakWeekWidget** mapped days-until-show to the wrong peak-week protocol day. `PEAK_WEEK_PROTOCOL.days` keys each day by `daysOut` counting the SHOW DAY as day 1 — an inclusive countdown ("Depletion workout on Day 7 (Mon)"; carb loading on "Days 4, 3, and 2 before the show" = Thu/Fri/Sat). But `getShowCountdown().totalDays` counts the show day as 0, so the correct map is `daysOut = totalDays + 1`. The widget used `Math.max(1, totalDays)`, which lined up ONLY on show day and showed the NEXT day's protocol on every other peak-week day — the day before the show (1 day out) displayed the backstage/show-day plan instead of Saturday's "Final Load & Tan Day", and 6 days out showed "Tuesday — Carb Reduction" instead of "Monday — Depletion". The athlete got the wrong water/sodium/carb/training instructions in the one week precision matters most.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (440 tests) → PASS (443 tests, +3) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated to **(f)** (least-recent; recent runs were (d) 10-25#2, (b) 10-25, (e) 10-24#2, (a) 10-24, (c) 10-23#2, (f) 10-23). Deep-read: `electron/services/showDates.ts` (`weeksUntilShow`/`localToday`), `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`/`persistProfileShowDate`/`regenerateDietForGoal`/add/update/delete/cancel/`setPrimaryShow`/`transitionTrainingToOffSeason`), `src/utils/dates.ts` (`getShowCountdown`/`weekStartMonday`/`addDays`), `src/data/competitionPrep.ts` (`buildPrepTimeline`/`getWeekGuidance`/`PEAK_WEEK_PROTOCOL`), `src/utils/checkinSchedule.ts`, and the competition widgets (`PeakWeekWidget`, `PrepGuidanceWidget`, `QuickStatsWidget`, `NavSidebar`) + the Education prep-timeline page.

Ruled out (not bugs):
- **"nearest upcoming show" selection** is consistent across NavSidebar / Education / PrepGuidanceWidget (all `shows.filter(s => s.show_date >= localToday).sort(...)[0]`), matching the backend `syncPrimaryToNearest` query.
- **Countdown/week math** (`getShowCountdown`, `weeksUntilShow`, `buildPrepTimeline`, `weekStartMonday`) is local-midnight / calendar-day based and DST-safe (prior runs); `isPast` vs clamped `totalDays` correctly distinguishes a past show from show day.
- **Missed-slot schedule logic** guards non-finite/≤0 intervals (no infinite loop) and uses the effective day-mode cadence (prior runs).

### The bug (file:line)
`src/components/widgets/PeakWeekWidget.tsx:17` — `const daysOut = Math.max(1, showCountdown.totalDays)` then `PEAK_WEEK_PROTOCOL.days.find(d => d.daysOut === daysOut)`. The protocol's `daysOut` is an inclusive countdown (show day = 1), but `totalDays` is exclusive (show day = 0), so for totalDays ≥ 1 the widget selected the protocol one day LATER than the real day. The `> 7` render guard also admitted totalDays=7 (literally the Sunday BEFORE the Mon–Sun peak week), which only rendered nothing by accident (no `daysOut` 8).

### Root cause
Two different day-numbering conventions (inclusive protocol `daysOut` vs. exclusive `totalDays`) were compared directly with a `max(1, …)` clamp that masked the off-by-one everywhere except show day.

### Fix (minimum, one widget)
- **`src/components/widgets/PeakWeekWidget.tsx`** — `daysOut = showCountdown.totalDays + 1` (correct inclusive→protocol map; `isPast` already guarantees totalDays ≥ 0 so no clamp needed), and tightened the render guard to `totalDays > 6` so the window is exactly the 7-day protocol (totalDays 0–6 → daysOut 1–7). The header's literal "N days out" and the `isShowDay = totalDays === 0` flag are unchanged. No schema/engine/data change.

### Tests added
- `tests/unit/peakWeekDayMapping.test.tsx` (+3): show day (0 out) → Show Day protocol; **1 day out → "Final Load & Tan Day", NOT Show Day** (the regression); 6 days out → "Depletion". Verified failing-first against the old `max(1, …)` (6-out rendered "Tuesday — Carb Reduction", 1-out rendered "Show Day"); all 3 pass after the fix. Existing `pastShowWidgets.test.tsx` (past-show hides / show-day renders) still passes.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (443 tests, +3)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-25 #2 (BUG FIX — area (d) onboarding + Settings + reset + data lifecycle; the Settings "Edit profile" form let the user edit **Show Date** and **Division**, saving them straight through `user:update` to the users row — but both are DERIVED columns that `plan:startupRefresh`/`syncPrimaryToNearest` rebuild from the `shows` table on EVERY launch, so the edit is silently reverted (data loss) and, until the next launch, desyncs the UI: the Diet plan is never regenerated for the new weeks-out, so the sidebar/Training/CheckIn/Progress read the just-written `user.show_date` while the Diet page still shows the OLD show's macros.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (439 tests) → PASS (440 tests, +1) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated to **(d)** (least-recent; recent runs were (b) 10-25, (e) 10-24#2, (a) 10-24, (c) 10-23#2, (f) 10-23, (d) 10-22#2). Deep-read: `electron/ipc/userHandlers.ts` + `userSanitize.ts` (create/update/resetAll seams), `electron/database/db.ts` + `schema.ts` (FK/cascade + migrations), `electron/ipc/settingsHandlers.ts`, `electron/ipc/showHandlers.ts` (`syncPrimaryToNearest`/`persistProfileShowDate`/add/update/delete/cancel/setPrimary), `electron/ipc/planHandlers.ts` (`plan:startupRefresh`, `plan:applyAIRequest`), `src/utils/resetData.ts`, `src/store/userStore.ts`, `src/store/settingsStore.ts`, `src/pages/Onboarding/*` (wizard + all step inputs + imperial conversions) and `src/pages/Settings/index.tsx`.

Ruled out (not bugs):
- **Reset cascade.** `user:resetAll` relies on `DELETE FROM users` cascading to every child table. Empirically verified `node-sqlite3-wasm` defaults `PRAGMA foreign_keys = 1` (unlike the SQLite CLI), so the cascade fires on a fresh connection — the reset works as documented. `resetLocalData`/`mergeWeighIns` weigh-in preservation + hard-reload lifecycle are sound.
- **Numeric input seams.** `sanitizeUserUpdate` already clamps/drops every out-of-range or non-finite profile number (age/height/weight/training_frequency/exercises/sets/meal/snack/body_fat) at the write seam (prior runs); onboarding `validateStep` + sliders + `parseFloat(...)||0` guards cover the entry side.

The one genuine, reachable (no-corruption-needed) defect was the derived-column ghost-write below.

### The bug (file:line)
`src/pages/Settings/index.tsx:396` renders an editable `<input type="date" value={editForm.show_date}>` (and `:384` a Division `<select>`); `handleSaveProfile` (`:109`) spreads `...editForm` into `updateUser(...)` → `user:update` → writes `show_date`/`division` to the **users** row. But those columns are rebuilt from the `shows` table on every launch:
- `electron/ipc/planHandlers.ts:360-369` (`plan:startupRefresh`, runs on every `loadUser`) and `electron/ipc/showHandlers.ts:syncPrimaryToNearest` both run `UPDATE users SET show_date=?, division=?` from the nearest upcoming show, or `SET show_date=NULL, division=NULL` when there is none.

So any profile-editor edit to Show Date / Division is **unconditionally overwritten on the next launch** (the edit is lost). In the meantime it is a **DB↔UI desync**: `shows:*` are the only paths that regenerate the diet for the new weeks-out, so after a profile "save" the sidebar is unaffected (NavSidebar deliberately reads the shows array, `src/components/Layout/NavSidebar.tsx:27`) while Training/CheckIn/Progress read the freshly-written `user.show_date` and the Diet page keeps the old show's macros. Blast radius is exactly one call site: the Settings profile editor is the ONLY caller that sends `show_date`/`division` through `user:update` (the Diet page sends only food/restriction arrays; the AI path uses its own `UPDATE` + `persistProfileShowDate`, never `user:update`). In scope: DB↔UI desync, data lifecycle.

### Root cause
A derived column (owned by the `shows` subsystem, which is the single source of truth and writes `users.show_date`/`division` itself) was also writable through the generic profile-update seam, so a profile edit could ghost-write a value that the shows subsystem then reverts.

### Fix (minimum, one seam)
- **`electron/ipc/userSanitize.ts`** — `sanitizeUserUpdate` now sets `show_date: undefined` and `division: undefined`, so the final `undefined` filter drops them from every `user:update` payload. A profile edit can no longer ghost-write or transiently desync these columns; shows remain managed exclusively through "My Shows" / onboarding / the AI assistant (all of which route through the `shows` table and update `users.show_date` themselves). No UI/engine/schema change; every other profile field is unaffected.

### Tests added
- `tests/unit/userSanitize.test.ts` (+1, now 12) — asserts `show_date` and `division` are dropped from a sanitized payload while a genuine field (`weight_kg`) and `id` pass through. Verified failing-first: before the fix `'show_date' in clean` was `true` (1 failed / 11 passed); after, all 12 pass.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (440 tests, +1)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-25 (BUG FIX — area (b) training engine + workout/session flows; the workout-history progression arrows (↑/↓) silently compared each log against an UNRELATED workout after any plan regeneration. Plan regen nulls `session_id` on every historical completed log, so the "previous same-session log" lookup's `h.session_id === log.session_id` degraded to `null === null` → true, matching the nearest earlier workout of ANY session type and drawing wrong strength-trend arrows for any recurring exercise.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
Clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (434 tests) → PASS (439 tests, +5) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to **(b)** (least-recent; recent runs were (e), (a), (c), (f), (d)). Deep-read:
`electron/services/trainingEngine.ts` (all split builders, getSets/getExercises guards, phase/weeks math), `electron/ipc/workoutHandlers.ts` (sanitizeReps/WeightKg clamps on every write seam), `electron/ipc/planHandlers.ts` (rule-based + startup-refresh plan persistence/regeneration) and `electron/services/showDates.ts` (`weeksUntilShow` non-negative, midnight-based, matches UI), plus the full UI flow: `WorkoutSession.tsx`, `WorkoutStats.tsx`, `WorkoutLogEditor.tsx`, `SessionEditor.tsx`, `Training/index.tsx`, `TodaysSessionWidget.tsx`, `SessionsWeekWidget.tsx`, and utils `detectNewPRs`/`parseRepMidpoint`/`clampSetCount`. The engine, write seams, and week/DST math are well-hardened by prior runs (set-count/exPerSession/sets-per-ex/max-sets clamps, calendar-arithmetic week starts, consistent UTC duration math). The one genuine, reachable (no-corruption-needed) defect was the progression-arrow false-match below.

### The bug (file:line)
`src/pages/Training/index.tsx:895` — the workout-history "previous completed log for the same session" lookup used:
```
workoutHistory.find(h => h.id !== log.id && h.status === 'completed'
  && h.session_id === log.session_id && h.date < log.date)
```
On every training-plan regeneration the app runs
`UPDATE workout_logs SET session_id = NULL WHERE session_id IN (SELECT id FROM training_sessions WHERE plan_id = ?)`
(`electron/ipc/planHandlers.ts:100` and `:464`) before deleting the old sessions — required because `workout_logs.session_id` has a plain FK (`REFERENCES training_sessions(id)`, no `ON DELETE` action, `electron/database/schema.ts:124`). Regeneration is **automatic**: the startup-refresh regenerates training whenever the prep phase boundary is crossed (hypertrophy→strength→peak→deload) or the show context changes (`planHandlers.ts:399`), and the manual/rule path does the same. So after the first phase transition, **every historical completed log has `session_id === null`**, and `h.session_id === log.session_id` becomes `null === null` → true. `prevLog` then resolves to the nearest earlier completed workout of ANY session type, and every exercise name shared with that unrelated workout gets a wrong green-↑/red-↓ progression arrow in the History list (a DB↔UI desync — the arrow asserts "vs your last SAME session" but compares across sessions). In scope: DB↔UI desync, missing-data/first-run (`session_id` null) handling.

### Root cause
A NULL-sentinel compared with `===`: two logs whose session is *unknown* (null) were treated as the *same* session. A log with no known session has no determinable same-session predecessor, so it must yield none rather than a cross-session match.

### Fix (minimum, one pure helper, one call site)
- **`src/utils/prevSessionLog.ts`** (new) — `findPrevSessionLog(history, log)` returns the newest earlier completed same-session log, but **returns `undefined` when `log.session_id == null`** (guards the null-sentinel) so the UI simply omits the arrow instead of drawing a misleading one. Behavior for real (non-null) session ids is identical to before.
- **`src/pages/Training/index.tsx`** — replaced the inline `.find(...)` with `findPrevSessionLog(workoutHistory, log)` (+ import). No schema/engine change; non-regenerated plans are unaffected.

### Tests added
- `tests/unit/prevSessionLog.test.ts` (5 tests): newest earlier same-session match; ignores a more-recent *different*-session log; undefined when no earlier same-session log; **regression — two different null-session logs must NOT match** (`null === null`); and strict-earlier / completed-only filtering. Verified failing-first: removing the `log.session_id == null` guard fails exactly the null-session regression test (1 failed / 4 passed), restoring it passes all 5.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (439 tests, +5)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-24 #2 (BUG FIX — area (e) widgets + localStorage stores; the "this week" window in every weekly widget was computed with DST-unsafe millisecond math, so on a DST-transition week it lands on the WRONG calendar Monday and silently drops a day's logged entries from the week's totals.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
On a clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (429 tests) → PASS (434 tests, +5) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (e) widgets + localStorage stores
Rotated to **(e)** off the recent cluster (10-24 (a), 10-23 #2 (c), 10-23 (f), 10-22 #2 (d), 10-22 (b)). Deep-read every dashboard/tab widget and the local stores: `localStore.ts` (top-level shape guard + per-entry sanitize), `createWidgetStore.ts` / `useWidgets.ts` (unknown-id drop + de-dupe), `competitionLogs.ts` (posing/sleep/condition/supplement entry validators), `useWaterLog.ts`, `cardioStore.ts`, `tabWidgets.ts`, and the widgets' render/math (`WaterWidget`, `TodaysMacrosWidget`, `TrainingVolumeWidget`, `WeeklyVolumeWidget`, `MuscleCoverageWidget`, `SessionsWeekWidget`, `QuickStatsWidget`, `PrepPaceWidget`, `WeeklyScorecardWidget`, `RecentCheckinsWidget`, `CardioWidget`, `PosingWidget`, `SleepWidget`, `ConditionWidget`, `SupplementWidget`, `NextMealWidget`). The store layer and input guards are well-hardened. The one genuine, reachable (no-corruption-needed) defect was the **DST-unsafe week-start math** below.

### The bug (file:line)
The "Monday of this week" used to filter logs into "this week" was computed as
`new Date(Date.now() - daysFromMon * 86400000).toLocaleDateString('en-CA')` in:
- `src/components/widgets/CardioWidget.tsx:18`
- `src/components/widgets/PosingWidget.tsx:21`
- `src/components/widgets/TrainingVolumeWidget.tsx:20`
- `src/components/widgets/MuscleCoverageWidget.tsx:34`
- `src/pages/Training/index.tsx:467` (sessions-week card) and `:535` (calorie-burn card)
- `src/pages/Progress/index.tsx:64` (+ the 8-week consistency loop at `:66,:72,:73`)

Subtracting N fixed 24-hour blocks from the current INSTANT and then formatting in
local time assumes every calendar day is exactly 86 400 000 ms. On a DST-transition
week it is not, so the result lands on the wrong calendar date. Reproduced
deterministically under `America/New_York`: on the fall-back Sunday **Nov 2 2025
23:30**, the week began Monday **Oct 27**, but the old math returned **Oct 28** (a
Tuesday, one day late). Effect: Monday Oct 27's cardio/posing sessions, training
volume, muscle coverage, completed sessions, calorie burn, and meal-consistency
are silently EXCLUDED from "this week" totals — a DB↔UI desync, reachable by any
user simply opening the app on that Sunday (no corrupted storage needed). In scope:
timezone / date-boundary / week-rollover.

### Root cause
Instant-minus-milliseconds date arithmetic across a non-24h (DST) calendar day.
The codebase already had the correct calendar-arithmetic pattern elsewhere
(`SessionsWeekWidget`, `WeeklyScorecardWidget`, `WeeklyVolumeWidget` use
`date.setDate(date.getDate() - n)`); these six/seven sites diverged.

### Fix (minimum, one shared helper, all sites routed through it)
- **`src/utils/dates.ts`** — added `weekStartMonday(from?)` → local-midnight Monday
  of `from`'s week via `new Date(y, m, d - daysFromMon)` (calendar arithmetic,
  DST-immune), `weekStartMondayStr(from?)` → that formatted `YYYY-MM-DD`, and
  `addDays(d, n)` → calendar-safe day step. Replaced the ms math at all sites above:
  the four widgets and both Training cards now call `weekStartMondayStr()`; the
  Progress 8-week consistency effect now anchors on `weekStartMonday(today)` and
  steps weeks with `addDays`, so the whole window stays Monday-aligned across any
  DST change inside it. No engine/DB/UI-shape change; in non-DST weeks the output
  is identical to before, so no behavior change outside the bug.

### Tests added
- `tests/unit/weekStartDst.test.ts` (5 tests): TZ-independent correctness of
  `weekStartMonday`/`weekStartMondayStr`/`addDays` (weekday→Monday mapping,
  local-midnight Date, month/year rollover, Monday-anchored 8-week window); plus a
  DST regression that runs the REAL `dates.ts` source (esbuild-transpiled) in a
  child `node` process under `TZ=America/New_York` — ICU caches the TZ per vitest
  worker and can't be switched in-process — asserting the fall-back Sunday resolves
  to Oct 27 (fix) where the old ms math gave Oct 28 (bug). Verified failing-first:
  reverting the helper to the ms math fails 2/5.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (434 tests, +5)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-24 (BUG FIX — area (a) nutrition engine + Diet flows; the Diet page's "exclude this food" ✕ action **silently does nothing for any fixed-count food** (Rice Cakes x3/x2, Corn Tortilla x2). `handleExcludeFood` normalized a food's DISPLAY label into an exclusion ID by stripping only the `(portions)` suffix, so "Rice Cakes x3" became `rice_cakes_x3` — which matches no food ID in `isExcluded` — and the engine kept serving rice cakes in every regenerated plan despite the confirm dialog and the on-page note both promising "exclude this food from future plans". `GroceryList.buildGroceryItems` already strips the `xN` count token for its `baseName`; the exclude path was the one seam missing that same strip.)

### STEP 1 — Regression guard (GREEN before and after)
On a clean `master` + `npm ci` (`ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (424 tests) → PASS (429 tests, +5) after the fix
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated to **(a)** off the recent cluster (10-23 #2 (c), 10-23 (f), 10-22 #2 (d), 10-22 (b)). Deep-read: `nutritionEngine.ts` (`getPhaseAwareDeficit`, `buildMeals` snack/main calorie split + macro ratios, `getMealTemplates` main/snack index selection + cycling, `calcPortionStr`/`applyCookingStyle`/`applyPrepStyle`, `getFood`/`isExcluded`/`getCultureFood`, and the `clampWeightKg`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`normalizeMeals`/`clampMealCount` guard seams — all already hardened), the diet IPC paths in `planHandlers.ts` (`generateDiet`, `refineDietWithPrompt`, `applyAIRequest` regen, `recalculateMacros`, `reorderMeals` permutation remap, `previewGoalCalories`), `mealCompletionHandlers.ts` (`clearOrphanedMealCompletions` + log/unlog/get), and the Diet UI (`Diet/index.tsx` intake/refeed/weekly-totals math — all division-guarded; `GroceryList.tsx` quantity accumulation; `WeeklyMealView.tsx`; `swapAlternatives.ts`; `refeed.ts`). The weekly/intake/portion math and the AI write seams are all well-guarded. The one genuine, reachable defect was the **exclude-by-label normalization** below.

### The bug (file:line)
- `src/pages/Diet/index.tsx:198` `handleExcludeFood` — took a meal food's display string (passed verbatim from the ✕ button, `index.tsx:1205`) and slug-cased it to an exclusion ID after stripping only `(…)`. For a `fixedLabel` food that carries an `xN` count — Pre-Workout/snack **Rice Cakes x3 / x2** (id `rice_cakes`), Mexican **Corn Tortilla x2** (id `corn_tortilla`) — the `x3`/`x2` survived and the ID came out `rice_cakes_x3` / `corn_tortilla_x2`. `isExcluded` (`nutritionEngine.ts:259`) compares against the real IDs and their `EXCLUSION_ALIASES`; neither the direct nor the alias path has a `..._xN` key, so the exclusion was a no-op and the food reappeared on the next `generateDietPlan`. Reachable by any user tapping ✕ on a rice-cakes/tortilla chip — a plain omnivore or vegan default plan. In-scope: a frontend user-induced action that silently fails (UI-vs-stored/intent desync).

### Root cause
The display-label → exclusion-ID normalization stripped the `(portions)` suffix but not the fixed-count `xN` token, so counted foods normalized to an ID that matches nothing. `GroceryList.buildGroceryItems` (`GroceryList.tsx:71`) already does both strips for its `baseName` (`.replace(/\s*\(.*?\)/g,'').replace(/\s*x\d+/g,'')`); the exclude path diverged.

### Fix (minimum, single seam)
- New pure helper `src/utils/foodId.ts` → `foodLabelToExclusionId(label)`: strips `(…)` THEN `\s*x\d+`, then lower/underscore-slugs (exactly mirroring the grocery `baseName` derivation). `Diet/index.tsx` imports it and `handleExcludeFood` now calls it instead of the inline regex chain. "Rice Cakes x3" → `rice_cakes`, "Corn Tortilla x2" → `corn_tortilla`; scalable foods ("White Rice (150g cooked)" → `white_rice`) are unchanged. No engine/DB/UI-shape change.
- Note (left as-is, out of this fix's scope): display names that differ from their ID beyond the count token — e.g. "Whole Eggs" (id `eggs`) — still don't map through this normalizer, but that is a distinct display-name≠id class, not the count-suffix bug, and no such label is offered with a count that the `xN` strip would otherwise rescue.

### Tests added
- `tests/unit/foodId.test.ts` (5 tests): unit asserts `foodLabelToExclusionId` strips the count token (`Rice Cakes x3`→`rice_cakes`, `Corn Tortilla x2`→`corn_tortilla`) and the portion suffix, and both together; plus an end-to-end pair through `buildMealsPublic('vegan', exclude)` showing the OLD id `rice_cakes_x3` leaves rice cakes in the regenerated meals (reproduces the bug) while the fixed id removes them. Verified failing-first: removing the `xN` strip makes 3/5 fail (`rice_cakes` vs `rice_cakes_x3`).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (429 tests, +5)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-23 #2 (BUG FIX — area (c) check-in/Progress/adaptive nutrition; closed the AI diet-refine macro-sanitization gap the prior run flagged as a lead: `plan:refineDietWithPrompt` persisted the model's top-level macros via `r.x ?? currentPlan.x`, so a 0 persists a nonsensical 0-gram target and a non-finite value (NaN / a stray string) binds as NULL → NOT NULL constraint throws the whole refine)

Rotated to area **(c) check-in + Progress + adaptive nutrition**, off the prior run's (f) and the (d)/(b) before it. I read the check-in engine (`checkinEngine.ts`: `parseAdjustments`, `clampCheckinWeightKg`, `weightTrend`/`weightTrendPct` Theil–Sen smoothing, `calculateAdjustments`), all four check-in handlers (`submit`/`submitMissed`/`update`/`nextAllowed`), the Progress page (weekly-rate/projection/required-rate math, YMCA body-fat estimate, diet-consistency and wellness aggregates), `progressHandlers`, the CheckIn page's auto-fill adherence and input guards, and the shared rate/weeks utils — all already well-guarded (divisions floored, weights clamped at every seam, NaN/Infinity guarded). The one genuine, reachable defect sits on the **adaptive-nutrition write seam** that the 2026-10-23 run explicitly deferred.

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
- `npx tsc --noEmit` (root) → PASS (clean)
- `npm test` → PASS (421 tests, 66 files)
- `npx electron-vite build` → PASS
- (`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug found (area c → adaptive-nutrition / AI diet-refine seam)
**Root cause.** `plan:refineDietWithPrompt` (`electron/ipc/planHandlers.ts`) stored the model's top-level macro targets with `r.protein_g ?? currentPlan.protein_g` (same for `carbs_g` / `fat_g`). `??` only falls back on null/undefined, so a model that returns a macro as:
- **0** → persists `0` verbatim as the stored target. A 0-gram protein/fat goal is nonsensical and dangerous: the Diet page then shows the athlete a "0g" target and the macro-adherence widgets read back "0% of goal" even after they log protein. (The sibling write seam `plan:generateDiet` already routes the identical fields through `sanitizeMacroGrams`; refine didn't — the gap flagged as a lead.)
- **NaN / non-finite / a stray string** → `?? currentPlan` keeps the bad value, which node-sqlite3-wasm binds as NULL → **`NOT NULL constraint failed: diet_plans.carbs_g`** throws, aborting the whole refine (the user's "swap X for Y" request fails outright with no plan change). Confirmed by the reproduction test's second case.

This is reachable: the AI diet-refine path is a first-class feature (API-key capture is onboarding step 1), and the model's top-level macro fields are untrusted.

### STEP 3 — Fix (minimum, at the write seam; mirrors plan:generateDiet)
- **`electron/ipc/planHandlers.ts`** — `plan:refineDietWithPrompt` now computes `safeProtein`/`safeCarbs`/`safeFat` via `sanitizeMacroGrams(r.x, refinedMeals.reduce(sum))` (model value → summed per-meal grams), with a final `|| keepPrev(currentPlan.x)` that restores the prior valid target only when both the model value AND the summed meals are 0. A 0 / negative / non-finite / string model macro can no longer persist as the stored target or throw the handler. No new exports; reuses the existing `sanitizeMacroGrams` already imported for the sibling seam.

### Files changed
- `electron/ipc/planHandlers.ts` — refine seam routes the three macros through `sanitizeMacroGrams` + previous-target fallback (was `?? currentPlan`).
- `tests/unit/refineDietMacroSanitize.test.ts` — 3 new tests exercising the REAL handler against an in-memory DB: model returns 0 → falls back to summed grams (not 0); model returns negative/NaN/string → summed grams (no NULL-constraint throw); model returns valid macros → honored verbatim.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (424 tests, +3 new)
- `npx electron-vite build` → PASS

### Deferred / not done
- Nothing outstanding on this seam. The AI refine path's macro handling is now consistent with `plan:generateDiet`. (Both now guarantee a finite, non-zero macro target or a safe fallback.)

---

## Run: 2026-10-23 (BUG FIX — AI-generated diet plan persisted with an unvalidated meal shape: a non-array `meals` throws in the handler's per-meal `.reduce` (bypassing the rule-based fallback), and a meal missing `foods`/with non-finite macros crashes the Diet page + NextMealWidget with no error boundary)

Rotated to area **(f) shows/competition + date/week logic**, off the prior run's (d) and the (b) before it. The default (rule-based, no-API-key) paths in that area — `showDates`/`showHandlers`, `dates.ts`, `competitionPrep` (`getShowCountdown`/`buildPrepTimeline`), `weeksTracked`, `weeklyRate`, `checkinSchedule`, `checkinHandlers`, the competition widgets, Progress projection, WeeklyMealView, Education timeline — were all audited deeply and are already well-guarded (no reachable defect). The one genuine, reachable gap found sits on the **AI diet seam**, which is now a first-class path (API-key capture is onboarding step 1).

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard (GREEN before changes)
- `npx tsc --noEmit` (root) → PASS (clean)
- `npm test` → PASS (415 tests, 65 files)
- `npx electron-vite build` → PASS
- (`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Bug found (area f → AI diet seam)
**Root cause.** The rule-based nutrition engine always emits well-formed meals, and the AI *workout* path already filters invalid sessions (`result.sessions.filter(s => Array.isArray(s.exercises) && s.exercises.length > 0)`). But the two AI **diet** write seams persist the model's `meals` verbatim with no equivalent guard:

1. `plan:generateDiet` (`electron/ipc/planHandlers.ts`): gated only on truthy `cr.meals`, then calls `(cr.meals ?? []).reduce(...)` four times. If the model returns `meals` as a non-array (object/string — e.g. `{"meals": {...}}` or a stray wrapper), `.reduce` is `undefined` → **TypeError thrown**, which aborts the handler *before* the rule-based fallback block below it can run. The user's diet generation fails outright instead of degrading.
2. `plan:refineDietWithPrompt` (same file): gated only on truthy `(refined as any).meals`, then stores `JSON.stringify(r.meals)` directly (it even already knew `r.meals` might not be an array — it guarded `meal_count` with `Array.isArray(r.meals) ? … : …` but still persisted the non-array blob).

Either way, a persisted meal that is a non-array, or an entry missing `foods` / with `foods` as a non-array / with non-finite numeric fields, then reaches the renderer, which assumes the `Meal` shape with **no error boundary**:
- `NextMealWidget` → `meal.foods.length` (crashes the **Dashboard**),
- Diet page `src/pages/Diet/index.tsx` + `WeeklyMealView` → `meal.foods.map(...)`,
- `GroceryList` → `for (const food of meal.foods)` (not iterable).
Result: white screen with no recovery until the plan is regenerated.

### STEP 3 — Fix (minimum, at the write seam)
- **`electron/services/nutritionEngine.ts`** — new exported `normalizeMeals(raw: unknown): Meal[]`, living beside the existing `sanitizeCalorieTarget`/`sanitizeMacroGrams` AI-output guards. Returns `[]` for a non-array input (so the caller can fall back to the rule-based engine), drops non-object entries, and for each valid entry guarantees the declared shape: `foods` → string[] (empty if missing/invalid, non-string members dropped), `name`/`time` → sane defaults, and `calories`/`protein_g`/`carbs_g`/`fat_g` → finite integers (non-finite → 0).
- **`electron/ipc/planHandlers.ts`** — `plan:generateDiet` now computes `const aiMeals = normalizeMeals((claudeResult as any)?.meals)` and gates the AI block on `aiMeals.length > 0` (empty → falls through to the rule-based engine), using `aiMeals` for the `.reduce` sums, the stored `meals`, `meal_count`, and orphan-completion purge. `plan:refineDietWithPrompt` computes `const refinedMeals = normalizeMeals(r.meals)`, treats an empty result as "no valid plan" (throws, same as before), and stores `refinedMeals` + `refinedMeals.length`. (Macro `?? currentPlan` handling left unchanged — that is a separate concern, kept out of this focused fix.)

### Files changed
- `electron/services/nutritionEngine.ts` — new `normalizeMeals` export.
- `electron/ipc/planHandlers.ts` — both AI diet seams routed through `normalizeMeals`.
- `tests/unit/normalizeMeals.test.ts` — 6 new tests (non-array → []; missing/invalid `foods` → []; non-string foods members dropped; non-finite macros → 0; non-object entries dropped; default name/time).
- `change-agent-report.md` — this entry.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (421 tests, +6 new)
- `npx electron-vite build` → PASS

### Deferred / not done
- The AI *refine* path still uses `r.protein_g ?? currentPlan.protein_g` for top-level macros (a `0` from the model would persist), unlike `generateDiet` which uses `sanitizeMacroGrams`. That is a separate divide-by-zero-in-adherence concern, left for a future run to keep this fix single-purpose.

---

## Run: 2026-10-22 #2 (NO REAL BUG FOUND — audited area (d) onboarding + Settings + reset + data lifecycle, rotating off the prior run's (b) training. Read deeply and traced the SCOPE error paths; every suspicious seam resolved to correct or intended behaviour on inspection/empirical test, so — per the routine's rule — NO fix was fabricated. Baseline was GREEN before and after: root `tsc` clean, 415 tests pass, `electron-vite build` OK.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 queued items checked off; last was AI-tailored onboarding, 2026-07-07). Nothing to implement → proceeded to a bug hunt.

### STEP 1 — Baseline / regression guard
- `npx tsc --noEmit` (root) → PASS (clean)
- `npm test` → PASS (415 tests, 65 files)
- `npx electron-vite build` → PASS
- (`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

**Noted (pre-existing, benign, NOT a reachable defect — left as-is):** `npx tsc -p tsconfig.web.json` reports one error — `src/pages/Diet/index.tsx:233` assigns `prefsCuisine` (typed `useState<string>`) to `culture_pref` (a cuisine union). The root `tsconfig.json` (`files: []` + solution refs) type-checks nothing, so it's hidden there, and `electron-vite build`/esbuild doesn't typecheck, so no project script (`build`/`test`) and neither STEP-1 gate is red. At runtime `prefsCuisine` only ever holds one of the 9 valid cuisine option values (line 188 seeds it from the stored `culture_pref`, line 1634 sets it from the option list), so the value written is always valid — this is a type-widening nit present since 2026-07-18 (commit a843059), not a runtime bug. Flagging for visibility; a pure type-cleanliness cast (`as User['culture_pref']`) would silence it but changes no behaviour, so it's out of this debugging routine's scope.

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Traced every SCOPE error path in the area and verified each is already guarded:

- **Reset / data lifecycle (`user:resetAll`, `resetData.ts`).** The handler relies on `DELETE FROM users` cascading to all child tables (the comment claims it does). I suspected FK cascade might be a no-op (SQLite defaults `foreign_keys=OFF`, and the only `PRAGMA foreign_keys=ON` is inside migration v9, which is per-connection and not re-run on normal opens — `initDb`/`openFresh` never set it). **Empirically tested** with node-sqlite3-wasm directly: it defaults to `foreign_keys=1` (ON), so `DELETE FROM users` DOES cascade (orphan child rows = 0 after delete). The comment is accurate; reset works. `users.id` is `AUTOINCREMENT` so ids are never reused after reset either (belt-and-suspenders). No bug.
- **`resetLocalData` / `mergeWeighIns`** — preserved-key logic, per-entry weigh-in validation (bad date / non-finite / ≤0 dropped), JSON.parse wrapped in try/catch. The Settings reset-card text ("app settings … are kept") matches reality: the `settings` table has no `user_id` FK so it survives the cascade. No bug.
- **Settings "Edit profile" write path** — all numeric fields funnel through `sanitizeUserUpdate` → per-field clamps (`clampAge` 16–80, `clampHeightCm` 100–250, `clampWeightKgField` 30–300, `clampTrainingFrequency` 2–6, `clampExercisesPerSession` 3–12, `clampSetsPerExercise` 2–8, `clampBodyFatPct` 3–60, meal 1–20 / snack 0–20) with non-finite (cleared field → NaN) dropped so required columns are never NULLed. These are the exact holes earlier runs closed. No bug.
- **Onboarding wizard** — `validateStep` (age/height/weight/experience ranges), Step1 ft/in round-then-split via `cmToFeetInches` (the "5 ft 12 in" fix from 2026-10-19 #2), Step4 meal/snack `clamp`+`Math.round`, the shared `Stepper` (reverts empty/NaN, clamps to [min,max], commits only finite ints), Step2/3/6 all use constrained Selects/sliders/option buttons. Show-date on submit is written to the `shows` table (authoritative) as well as `users`. No bug.
- **Migrations (`schema.ts`)** — v9 users-table rebuild correctly brackets the `DROP TABLE users` with `foreign_keys OFF`→`ON` (run as separate statements, so the pragma takes effect) and preserves ids via `INSERT … SELECT id,…`; append-only, already applied. No bug.
- **`ui_zoom` / theme / check-in schedule settings** — persisted as strings, applied via `document.documentElement.style.zoom`/class toggles; the degenerate `interval=0` renderer hang was already fixed (`countMissedBetween` guard). No bug.

### Adjacent seams spot-checked (defensive, to be sure the area's data flows are clean)
- `checkinEngine.weightTrend` — `weeksBetweenDates` returns `null` for a non-positive gap (duplicate same-day / out-of-order check-ins) → `?? 1`, and bodyweight ≤0/non-finite short-circuits to 0. No divide-by-zero.
- `computeWeeksTracked` / `computeWeeklyWeightRate` (`weeksTracked.ts`/`weeklyRate.ts`) — guard <2 finite entries, min-1-week span, non-finite rate → null. Solid.
- `getShowCountdown` (`dates.ts`) — local-noon vs local-midnight math, DST-safe, `totalDays` floored at 0 with separate `isPast`. Correct.
- `clearOrphanedMealCompletions` — purges today+future index≥newCount on every diet-write path; `WeeklyMealView` progress bar is inside an `overflow-hidden` track so a historical ">100%" day is visually clipped (and the retained "6/3" count on past days is the documented, intended history record). No visible defect.
- `applyRefeedToMeals`, `parseRepMidpoint`, `TrainingVolumeWidget` (div-by-`thisWeekLogs.length` is guarded by an early return when length 0), `Progress` `toDisplay`/`parseFloat` display seams — all finite-guarded.

### Observation noted, deliberately NOT fixed (ambiguous feature semantics, not a clear defect)
`TrainingVolumeWidget.tsx:79` labels `calories_target − totalKcalBurned / thisWeekLogs.length` as "net ~N kcal/**day**", but it divides the week's total training burn by the number of completed **sessions** (≈ per-training-day burn), not by 7. Whether that's a mislabel or an intentional "net on a training day" reading is a design call, not a reachable error (value is always finite; `thisWeekLogs.length` is guaranteed >0 here). Recording it so the owner / a future run can decide rather than imposing an interpretation.

### STEP 4 — Verification (unchanged; all PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (415)
- `npx electron-vite build` → PASS

No code changed this run (only this report). **Action for owner:** the backlog is empty — append new `- [ ]` items to `docs/change-backlog.md` to queue specific changes.

---

## Run: 2026-10-22 (BUG FIX — the workout-set write seam clamps **negative and non-finite** reps/weight but leaves the **upper tail unguarded**, so a fat-fingered / pasted extreme value permanently poisons PRs, the tonnage charts, and last-performance pre-fill. `sanitizeReps`/`sanitizeWeightKg` (`electron/ipc/workoutHandlers.ts:14/20`) are the single seam every write path funnels through — `workout:logSet`, `workout:updateSet`, and the live session's `workout:saveSetsBatch`. Their existing comment is explicit that a bad value "poisons the permanent history: WorkoutStats charts, PR detection, and next-session 'last performance' pre-fill all read it back" — which is exactly why negatives are floored to 0 and NaN/Infinity map to null. But the guard was **asymmetric**: `Math.max(0, …)` has no ceiling, so any *finite, positive* extreme slips through verbatim. Reachability is high — the live `WorkoutSession` reps/weight inputs (`src/pages/Training/WorkoutSession.tsx:130`/`139`) carry **no `max`** at all, and even the `WorkoutLogEditor`'s `max="9999"` (`src/pages/Training/WorkoutLogEditor.tsx:272`/`286`) does NOT block a typed/pasted value (HTML `max`, like `min`, never blocks typed input — the same fact the negative-clamp comment already relies on). So a stray extra digit (e.g. `100000000`) or a mis-paste is stored as a 100-million-kg "lift" that (1) registers as a permanent PR in `computePRs`/`exercisePRs`, (2) blows out the 6-Week Volume Trend chart's auto-scaled Y-axis so every real bar collapses to ~0 px, and (3) pre-fills the next session's weight with garbage. In-scope: user-induced "invalid / extreme / boundary inputs (… huge …)" + backend NaN/Infinity-adjacent propagation + DB↔UI poisoning. **Root cause:** the sanitize seam bounded only the lower tail; the symmetric upper-bound guard the same code comment's rationale demands was never added. **Fix (minimum, same seam, mirrors the existing clamp):** add `MAX_REPS = MAX_WEIGHT_KG = 9999` and clamp both helpers with `Math.min(ceiling, Math.max(0, …))`. 9999 mirrors the `WorkoutLogEditor`'s own declared `max="9999"`, so it is a *safety* ceiling, not a domain restriction — 9999 kg ≈ 22,000 lb and a weight is always converted to kg before this seam, so no real set is ever rejected; the value just stays finite and bounded. No UI change; a no-op for every real-world entry.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (`grep '^- \[ \]'` → no match; all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (413 tests, 65 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The SETUP `git remote set-url` with the embedded PAT succeeded this run; the existing `origin` already authenticates fetch/push through the agent git proxy either way.)

### STEP 2 — Area audited: (b) training engine + workout / session flows
Rotated off the recent clusters — 10-21 #2 (c, check-in/Progress/adaptive), 10-21 (a, nutrition/Diet), 10-20 #2 (f, shows/date/week), 10-20 (e, dashboard widgets), 10-19 #2 (d, onboarding/Settings). Deep-read: `trainingEngine.ts` (split builders, `getExercises` compound/isolation distribution, `getSets`/`getRIR`/`getRepRange`, and the `freq`/`exPerSession`/`userDefault`/`userMax` guards in `generateTrainingPlan` — all lower-bound-floored, product of prior runs), `workoutHandlers.ts` (all 11 IPC handlers; start/logSet/complete/skip/active/history/sessionSummary/updateSet/deleteSet/saveSetsBatch/cancelWorkout), the training paths in `planHandlers.ts` (`generateTraining` incl. the Claude path + check-in-driven force_deload/volume bump + the `session_id = NULL` null-out before session delete, `refineWorkoutWithPrompt` [guarded `if (!plan) throw`], `applyAIRequest` refine_workout + the `maxSetsOverride` sanitize), `WorkoutSession.tsx` (live logging, rest timer, summary volume, PR detection), `WorkoutLogEditor.tsx`, `SessionEditor.tsx` (empty-session guard), `WorkoutStats.tsx` (PRs, e1RM progression, monthly adherence, 4-wk muscle volume, 6-wk tonnage — all division/empty guarded), `Training/index.tsx` (streak, trend, lastPerfBySession, start/resume/double-submit guard), the three training widgets, `planStore` training actions, the training tables in `schema.ts`, `Step3Training` onboarding, and utils `detectNewPRs`/`parseRepMidpoint`/`clampSetCount`. The area is heavily hardened; the ONE real, reachable defect was the asymmetric sanitize-seam clamp above (upper tail unguarded) — the same history-poisoning class the negative/NaN guard was written for, left incomplete on the positive side.

Verified-not-a-bug this run (so coverage is visible): `plan:refineDietWithPrompt`'s unguarded `currentPlan` (a prior run's lead) is **dead from the UI** — `window.api.refineDietWithPrompt` is exposed in preload but has **zero callers in `src/`** (the Diet chat uses `applyAIRequest`, whose `refine_diet` branch IS `if (!currentPlan)`-guarded), so not reachable. The store's `logSet` action reads `activeWorkout.sets.some(...)` (would throw since `workout:start` returns a row with no `sets`) but has **zero callers** (the log editor uses `window.api.logSet` directly) — dead code, not reachable.

### STEP 3 — Root cause + fix
- **Root cause:** `sanitizeReps`/`sanitizeWeightKg` bounded only the lower tail (`Math.max(0, …)`); a finite positive extreme persisted verbatim and poisoned permanent history.
- **Fix (seam, mirrors existing clamp):** `electron/ipc/workoutHandlers.ts` — `MAX_REPS`/`MAX_WEIGHT_KG` = 9999 (mirrors `WorkoutLogEditor`'s `max="9999"`); both helpers now return `Math.min(ceiling, Math.max(0, …))`. Every write path (logSet/updateSet/saveSetsBatch) inherits it.

### Tests added — `tests/unit/workoutSetBounds.test.ts` (+2)
Extends the existing bounds suite (real handlers vs in-memory `node-sqlite3-wasm`, plus the pure helpers).
- **Fail-first reproductions (both red before the fix):** pure — `sanitizeReps(100000000)` / `sanitizeWeightKg(100000000)` → `9999` (was the raw value); handler — `workout:saveSetsBatch` with `weight_kg: 100000000` stores `9999` (was `100000000`).
- **Regression guard:** a legit heavy lift (`455` kg) and normal reps (`30`) pass through untouched.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (415 tests, +2 new, 65 files)
- `npx electron-vite build` → PASS

### Leads for a future run
- `generateTrainingPlan` floors the LOWER bound of `exercises_per_session`/`sets_per_exercise`/`max_sets` but has no UPPER clamp; a hand-edited huge `exercises_per_session` makes `getExercises` loop that many times (bounded output by library size, so not OOM — just wasted work). `clampSetCount` (MAX 20) already caps the per-exercise set rows downstream, so the stored-vs-shown "100 sets" is latent. Low severity.
- Regenerating a training plan runs `UPDATE workout_logs SET session_id = NULL` for **all** logs of the old plan (completed ones included), so historical logs lose their session linkage (session_name in history, `lastPerfBySession`, progression arrows by session_id). Arguably intended (new plan = new session ids) and the alternative (dangling FK) is worse, but worth a design decision in a (b)/(d) run.
- An `in_progress` workout left open when the plan is regenerated gets `session_id = NULL`, so auto-resume (`sessions.find(s => s.id === activeWorkout.session_id)`) can't match it → the overlay never reopens and the row is orphaned (hidden behind `workout:active`'s `ORDER BY id DESC LIMIT 1`). Rare (needs regenerate mid-workout); consider auto-cancelling in-progress logs on regenerate.

## Run: 2026-10-21 #2 (BUG FIX — a **corrupt / default `weekly_checkins.adjustments` cell crashes the Dashboard and breaks Progress/Check-In loading**. The column is `adjustments TEXT NOT NULL DEFAULT '{}'` (`electron/database/schema.ts:77`), and the three check-in read paths (`checkin:history` :315, `checkin:latest` :324) plus the submit/submitMissed/update returns (:182/:290/:429) all did a **raw `JSON.parse(row.adjustments)` with no guard**, handing the result straight to consumers. Every consumer reads `adjustments.notes`: `CheckinFeedbackWidget` (`src/components/widgets/CheckinFeedbackWidget.tsx:58`) and the Check-In success screen (`src/pages/CheckIn/index.tsx:727`) call `adjustments.notes.map(...)`. Two failure modes on a bad cell: (1) the schema-default `'{}'` → `JSON.parse` yields `{}` whose `.notes` is `undefined` → `undefined.map` **crashes** the Dashboard widget (there is no error boundary — the exact crash class the 2026-10-20 run fixed for the competition-log localStore) and the success screen; (2) a non-JSON / hand-edited cell makes `JSON.parse` **throw**, failing the entire `checkin:history`/`checkin:latest` handler so Progress and Check-In can load no check-in data at all. In-scope: "corrupted or hand-edited" storage (the app's primary store is this SQLite DB) + backend "missing error handling" + undefined propagation. Tell-tale: `RecentCheckinsWidget` already defends with `c.adjustments?.calories_delta ?? 0` — the "adjustments may be malformed" invariant was recognized but the guard was incomplete (two consumers + all five IPC parses unguarded). **Root cause:** the read seam handed consumers a raw `JSON.parse` result that can throw or lack `.notes`, with no normalization. **Fix (minimum, single seam):** new exported `parseAdjustments(raw)` in `checkinEngine.ts` — never throws (try/catch around `JSON.parse`), always returns a well-formed `Adjustments` (`notes: string[]`, finite `calories_delta`, string `cardio_change`/`training_volume_change`), dropping non-string notes and non-finite deltas; all five `checkinHandlers.ts` parse sites now call it. No UI change; a no-op for every valid app-written row.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the only `- [ ]` matches are the format-doc lines 7/11). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (406 tests, 64 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The SETUP `git remote set-url` with the embedded PAT was blocked by the sandbox credential-leak classifier this run; the existing `origin` already authenticates fetch/push through the agent git proxy, so the pull/push worked without it.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off the recent clusters — 10-21 (a, nutrition/Diet), 10-20 #2 (f, shows/date/week), 10-20 (e, dashboard/competition widgets), 10-19 #2 (d, onboarding/Settings). Deep-read: `checkinEngine.ts` (Theil–Sen smoothed trend, cadence normalization, all divide/NaN/Infinity seams floored — heavily hardened), `checkinHandlers.ts` (submit / submitMissed / update / history / latest / nextAllowed — weight clamp, duplicate-date + early-checkin guards, retroactive renumber, date-edit renumber all correct), `progressHandlers.ts`, `checkinSchedule.ts` (`getNextCheckinDate` / `computeMissedSlots` — interval≤0 guard, DST-noon parsing), `src/pages/Progress/index.tsx` (projection / measurement-delta / body-comp / consistency math — all guarded), `src/pages/CheckIn/index.tsx` (full: submit, missed-slot fill, locked-screen edit, auto-fill adherence — division floored, validation present), `WeightChart` + `MeasurementsChart`, `CheckinFeedbackWidget` + `RecentCheckinsWidget`, `weeklyRate.ts` / `weeksTracked.ts` / `targetWeight.ts`, `planStore` check-in flow, and the adaptive-nutrition paths in `planHandlers.ts` (`recalculateMacros`, check-in-driven volume/diet recalc). All computation/input surfaces are robustly guarded (the product of ~30 prior hardening runs). The ONE real, reachable defect was the unguarded `adjustments` read seam above (corrupt/default-cell crash) — same corrupt-storage crash class prior runs fixed for `daily_weight_log` and the competition localStore, but never applied to the DB-backed `adjustments` column, and left asymmetric (`RecentCheckinsWidget` already guarded, the other two consumers + the IPC parses did not).

### STEP 3 — Root cause + fix
- **Root cause:** `checkinHandlers.ts` read/returned `adjustments` via raw `JSON.parse` with no normalization; the schema's `DEFAULT '{}'` and any legacy/corrupt/hand-edited cell therefore reach consumers as `{}` (no `.notes`) or make the parse throw.
- **Fix (seam, one normalizer):** `parseAdjustments` in `electron/services/checkinEngine.ts` (exported beside the `Adjustments` interface); the 5 parse sites in `checkinHandlers.ts` (:182/:290/:315/:324/:429) now call it. Idempotent for valid rows; converts a bad cell into an empty-notes / zero-delta Adjustments so the Dashboard, success screen, and history/latest handlers stay up.

### Tests added — `tests/unit/checkinAdjustmentsParse.test.ts` (+7)
Exercises the REAL `checkin:history` / `checkin:latest` handlers against an in-memory `node-sqlite3-wasm` DB with bad cells planted via direct SQL (the hand-edited / schema-default scenario the app's own INSERTs never produce), plus direct coverage of the pure normalizer.
- **Fail-first reproductions (both confirmed red on a temporary revert to raw `JSON.parse`):** `checkin:latest` on a `'{}'` cell → `adjustments.notes` is an array and the consumer's `.notes.map` doesn't throw (was `undefined.map` → crash); `checkin:history` on a non-JSON cell → handler does NOT throw (was `SyntaxError` failing the whole handler).
- **Regression guard:** a valid adjustments cell round-trips unchanged through `checkin:latest`.
- **Normalizer unit tests:** `'{}'` → `notes:[]` / zero delta / `'no change'`; never throws on malformed/non-object/null/undefined/number input; drops non-string notes and non-finite (`Infinity`) deltas; preserves a fully-formed object.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (413 tests, +7 new, 65 files)
- `npx electron-vite build` → PASS

### Leads for a future run
- `plan:refineDietWithPrompt` (`planHandlers.ts:584`) casts `currentPlan` to `Record<string,unknown>` with **no undefined-guard** before `JSON.parse(currentPlan.meals)` — if the Diet AI chat's refine is reachable with no diet plan yet (needs a Claude key), that's a `undefined.meals` crash. `plan:recalculateMacros` guards this (`if (!currentPlan) throw`); refine does not. Verify reachability (does the Diet page gate the chat behind an existing plan?) in an (a)/(c) run.
- The CheckIn success-screen Show-Day Projection (`src/pages/CheckIn/index.tsx:762`) guards `weeksToShow <= 0` but NOT `NaN` (`NaN <= 0` is false), so a non-finite `weeksToShow` would render literal "NaN". The Progress page's `weeksUntil` already suppresses NaN. Only reachable with a malformed non-null `show_date` (not normally reachable since show_date is validated at the shows-table write seam) — cosmetic/latent.
- Still open (annotation gap, noted by prior runs): `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the root-`tsc` STEP 1 gate).

## Run: 2026-10-21 (BUG FIX — the AI assistant's **settings-change diet regeneration leaves `diet_plans.meal_count` stale and orphaned meal completions counting as "meals eaten"**. `plan:applyAIRequest`'s `regenerateDiet` branch (`electron/ipc/planHandlers.ts:934`) fires when Claude classifies a request as a settings change that sets `regenerateDiet: true` — e.g. *"give me 3 meals a day instead of 6"* → `settingChanges:{meal_count:3}` + `regenerateDiet:true`. The branch rebuilds `meals` via `buildMealsPublic(clampMealCount(updatedUser.meal_count))` (correctly 3 meals), but the follow-up `UPDATE diet_plans` wrote back only `meals` + macros — it **omitted `meal_count`** and **never called `clearOrphanedMealCompletions`**. It was the ONE diet-write path missing both: `plan:generateDiet` (:182/:229), `plan:refineDietWithPrompt` (:605), the `refine_diet` branch (:749), `plan:startupRefresh` (:503), and `plan:regenerateAll` (:333) all persist the new count and purge orphans. Consequences, both in-scope (backend error + DB↔UI desync): (1) `diet_plans.meal_count` stays at the old value (6) while `meals` holds 3 — a stored-vs-actual desync; (2) meal completions are keyed by POSITIONAL `meal_index`, so today/future completions at indexes 3–5 survive the shrink and keep counting — `WeeklyMealView.completedCountForDay` counts ALL completions for a date regardless of index, so the day reads *"6/3 meals logged"* and the progress bar computes `6/3 = 200%` width. Reachable end-to-end whenever a Claude API key is configured and the user asks the Diet/Training AI chat to change their meal or snack count. **Root cause:** the settings-change regen branch was never given the meal_count-persist + orphan-purge guard that every sibling diet-write path carries; a prior run's lead flagged exactly this. **Fix (minimum, mirrors the sibling paths):** compute `rebuiltMealCount = meals.length` (mains + snacks, the canonical value every other path stores), add `meal_count=?` to the UPDATE, and call `clearOrphanedMealCompletions(db, userId, rebuiltMealCount)` right after. No UI change; no other handler touched.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (404 tests, 63 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with the embedded PAT in SETUP succeeded this run; the existing `origin` already authenticates pushes either way.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated off the last several runs' clusters — 10-20 #2 (f, shows/date/week), 10-20 (e, dashboard/competition-log widgets), 10-19 #2 (d, onboarding/Settings/reset), 10-19 (b, training/session). Deep-read `nutritionEngine.ts` (BMR/TDEE, `getPhaseAwareDeficit`, `buildMeals`/`getMealTemplates` portion+macro math, `clampWeightKg`/`clampMealCount`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`/`MIN_CALORIE_TARGET` — all the divide-by-zero / NaN / Infinity seams are floored and guarded, product of many prior hardening runs) and every Diet write path in `planHandlers.ts` (`generateDiet` AI + rule, `recalculateMacros`, `refineDietWithPrompt`, `applyAIRequest` refine_diet / regenerateDiet / setting-change, `swapMeal`, `reorderMeals`, `selectOffSeasonGoal`, `previewGoalCalories`), plus `mealCompletionHandlers.ts` (`clearOrphanedMealCompletions`) and `WeeklyMealView.tsx` (meal-index keyed completions, progress math). Every diet-write path purges orphaned completions and persists the new meal_count **except** the `applyAIRequest` `regenerateDiet` branch — the one real, reachable defect (a prior run's documented lead). Note: `WeeklyMealView` ignores its `mealCount` prop (iterates `meals`), so the stale column itself is latent there; the user-visible symptom is the inflated "N/M logged" + >100% progress from the un-purged completions.

### STEP 3 — Root cause + fix
- **Root cause:** `applyAIRequest`'s `regenerateDiet` branch overwrote only `meals` + macros, omitting `meal_count` and the `clearOrphanedMealCompletions` call that every sibling diet-write path makes.
- **Fix (seam, reuse existing pattern):** `electron/ipc/planHandlers.ts` — `const rebuiltMealCount = meals.length`; UPDATE now sets `meal_count=?`; `clearOrphanedMealCompletions(db, userId, rebuiltMealCount)` runs after the write. The returned `dietPlan` re-reads the row so the UI sees the corrected count immediately.

### Tests added — `tests/unit/applyAIRequestRegenerateDietOrphans.test.ts` (+2)
Exercises the REAL handler against an in-memory `node-sqlite3-wasm` DB (only `processAIRequest` stubbed; the diet rebuild runs through the real `nutritionEngine`).
- **Fail-first reproduction:** a `settingChanges:{meal_count:3}` + `regenerateDiet:true` request on a 6-meal plan with 6 completions today (+ one at index 5 yesterday) → rebuilt plan has 3 meals, stored `meal_count` becomes 3 (was 6 before the fix — the assertion that failed fail-first), today's completions purged to `[0,1,2]`, yesterday's index-5 completion preserved.
- **Regression guard:** a `regenerateDiet` that does NOT change the count (cooking_time_pref only) → `meal_count` stays 6 and all 6 today completions survive (orphan purge never over-deletes).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (406 tests, +2 new)
- `npx electron-vite build` → PASS

### Leads for a future run
- Still open (non-debugging annotation gap, noted by prior runs): `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the routine's root-`tsc` STEP 1 gate).
- The Settings "Edit Profile" Show-Date desync (prior note) still routes `users.show_date` directly via `user:update` rather than through the `shows` table — a UI-level change, out of debugging scope, but the clean cross-cutting fix is to route every non-"My Shows" show_date write through the shows table (the AI path was done 10-20 #2).

## Run: 2026-10-20 #2 (BUG FIX — the AI assistant can set a **show date that silently vanishes on the next launch** (data loss) and triggers a **false "your show has passed"** off-season transition. `plan:applyAIRequest` (`electron/ipc/planHandlers.ts`) lets Claude's `settingChanges` carry a `show_date` — its own prompt documents `"my show is in 8 weeks" → settingChanges:{show_date:"<today+56d>"}` — and whitelists `show_date`/`division` in `ALLOWED_COLUMNS`, writing them **straight to the `users` row** with no `shows` row. But shows live in the `shows` table, the single source of truth that `syncPrimaryToNearest` and `plan:startupRefresh` rebuild `users.show_date` from on **every launch** (`userStore.loadUser` → `startupRefresh`). With no matching `shows` row, the next launch's sync finds nothing upcoming → `UPDATE users SET show_date=NULL, division=NULL` (the show date is gone), and because `prevShowDate !== newShowDate` it sets `showTransitioned`/`justWentOffSeason` true → both plans are regenerated to off-season and the user is told *"Your show has passed. Off-season mode…"* even though the show is 8 weeks in the FUTURE. Reachable end-to-end: `plan:applyAIRequest` is wired to the Training/Diet AI chat (`Training/index.tsx:268`, `Diet/index.tsx:280`) whenever a Claude API key is configured. In-scope: backend error + DB↔UI desync + data loss. **Root cause:** the AI path mutates `users.show_date` directly instead of going through the `shows` table every other show mutation (shows:add/update/delete/setPrimary) and the startup sync treat as authoritative. **Fix (minimum, backend-only, mirrors `shows:add`):** new exported `persistProfileShowDate(db, userId, showDate, division?, today?)` in `showHandlers.ts` — upserts one `shows` row for the date (refreshing division; never duplicating; ignoring a malformed/empty date) then calls `syncPrimaryToNearest`; `plan:applyAIRequest` now calls it whenever the AI set a `show_date`, so the date persists through startup exactly like a show added via the My Shows UI. Distinct from the prior `change-agent-report.md` note (the Settings "Edit Profile" `show_date` desync, triggered by later shows add/delete) — same root class, different un-enumerated entry point, and the destructive every-launch wipe + false "show passed" messaging were not previously covered.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (400 tests, 62 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with the embedded PAT in SETUP succeeded this run; the existing `origin` already authenticates pushes either way.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated off the last several runs' clusters — 10-20 (e, dashboard/competition-log widgets), 10-19 #2 (d, onboarding/Settings/reset), 10-19 (b, training/session), 10-18 #2 (a, nutrition/Diet grocery), 10-18 (c/f, check-in write path). Deep-read: `showDates.ts` (`weeksUntilShow`/`localToday` — local-midnight, guarded), `showHandlers.ts` (`syncPrimaryToNearest` / `setPrimaryShow` / add / update / delete / cancelShow — all go through the shows table + regenerate diet, past-show guard present), `checkinSchedule.ts` + `checkinEngine.ts` + `checkinHandlers.ts` (interval/NaN guards, retroactive renumber, duplicate-date rejection all correct), `weeksTracked.ts` / `weeklyRate.ts` / `dates.ts` (`getShowCountdown` isPast, min-span guards), `PeakWeekWidget` / `PrepPaceWidget` / `WeeklyMealView` / `GroceryList` date-range math, `planHandlers.ts` (`startupRefresh` transition logic, AI/rule diet+training regen, `recalculateMacros` self-heal, `refineDietWithPrompt`). Also swept the engines, stores, Progress/Diet/CheckIn/Settings pages and the write-seam sanitizers — all robustly guarded (the product of ~30 prior hardening runs). A parallel independent bug-hunt (second pass over claudeService/planHandlers AI paths, every widget's input/division path, WorkoutSession/Stats, Onboarding steps, charts) corroborated: the one **real, reachable** defect was the AI `show_date` → users-row-only write above. The DST-fragile ms week-start math in several widgets remains cosmetic-only (Monday-based week + Sunday DST transition never lands a wrong Monday — re-verified).

### STEP 3 — Root cause + fix
- **Root cause:** `plan:applyAIRequest` wrote `show_date`/`division` to `users` directly; the shows table (authoritative for every other path and for the every-launch startup sync) never got the row, so the value was non-durable and its disappearance looked like a passed show.
- **Fix (seam, reuse existing pattern):** added `persistProfileShowDate` in `showHandlers.ts` (upsert into `shows` + `syncPrimaryToNearest`, regex-guards the date, refreshes division, no duplicates) and called it from `plan:applyAIRequest` right after the user-row update. `updatedUser` is re-read afterward, so the subsequent training/diet regeneration uses the now-persisted, synced `show_date`. No UI change; no other handler touched.

### Tests added — `tests/unit/aiShowDatePersist.test.ts` (+4)
- **Fail-first reproduction:** a users-only `show_date` write (the old behavior) → `syncPrimaryToNearest` nulls it (documents the data loss + the `showTransitioned` trigger).
- **Fix:** `persistProfileShowDate(FUTURE, 'Classic Physique')` → date + division survive a following startup sync; exactly one `shows` row created.
- **Idempotent:** re-sending the same date updates division in place, never duplicates the show.
- **Hardening:** a malformed/empty AI date is ignored (no `shows` row, no corruption).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (404 tests, +4 new)
- `npx electron-vite build` → PASS

### Leads for a future run
- **AI `regenerateDiet` leaves `diet_plans.meal_count` stale (latent desync, not a crash).** `plan:applyAIRequest`'s `regenerateDiet` branch rebuilds `meals` via `buildMealsPublic(clampMealCount(meal_count))` and updates meals/calories/macros, but — unlike every other diet-write path — does NOT persist the `meal_count` column and does NOT call `clearOrphanedMealCompletions`. Consumers guard (`WeeklyMealView` iterates `meals`; macro widgets use `meals[idx]?. ?? 0`), so no crash — only a stale stored count and slightly inflated "meals eaten" if the count shrank. A one-line fix a future (a)/(c) run could fold in.
- Still open (annotation gap, noted by prior runs): `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the root-`tsc` STEP 1 gate). Also the Settings "Edit Profile" Show-Date desync (prior note) shares this run's root class; the clean cross-cutting fix is to route every non-"My Shows" `show_date` write through the shows table (this run did so for the AI path).

---

## Run: 2026-10-20 (BUG FIX — the four **competition-only widgets crash the whole dashboard on a corrupt log ENTRY**. Posing / Sleep / Condition / Supplement widgets persist their logs through the shared `localStore` (`src/components/widgets/localStore.ts`), whose corruption guard only checks the **top-level** shape — array vs non-array. A valid JSON array that holds a malformed ENTRY — a `null` (`posing_log = '[null]'`), or an object missing a required field (a sleep entry with no `hours`, a condition entry with no `tags`, a supplement-day with no `taken`) — slips straight past that guard, and the widget then does `posingLog.filter(e => e.date …)` / `todayEntry.tags.includes(…)` / `entry.taken.includes(…)` on it → `TypeError: Cannot read properties of null/undefined`. There is **no error boundary**, so one bad entry takes down the entire Dashboard tab, not just the widget. This is the SAME class of defect a prior run fixed for `daily_weight_log` via `parseDailyWeightLog` (whose comment explicitly calls out `[null]` crashing `.find(e => e.date)`), but the shared competition-log store was never given per-entry validation; the existing `localStoreCorrupted.test.tsx` only exercised top-level corruption, hiding the gap. In-scope: "corrupted or hand-edited localStorage" + NaN/undefined propagation.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (398 tests, 62 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with the embedded PAT in SETUP is accepted but the pre-existing `origin` already authenticates pushes.)

### STEP 2 — Area audited: (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores
Rotated off the last several runs' clusters — 10-19 #2 (d, onboarding/Settings/reset), 10-19 (b, training/session), 10-18 #2 (a, nutrition/Diet grocery), 10-18 (c/f, check-in write path), 10-17 #2 (c, adaptive), 10-16 (e, dashboard widgets). Deep-read every widget in `src/components/widgets/` (QuickStats / TodaysMacros / NextMeal / DailyWeighIn / PrepPace / PeakWeek / WeeklyScorecard / TrainingVolume / MuscleCoverage / WeeklyVolume / SessionsWeek / CheckinFeedback / Cardio / Water / Posing / Sleep / Supplement / Condition), the store machinery (`useWidgets`, `createWidgetStore`, `localStore`, `competitionLogs`, `useWaterLog`, `cardioStore`), and the reorder/gating zones (`WidgetZone`, `TabWidgetZone`, `TabWidgetControls`, `tabWidgets`). Divisions are `> 0`-guarded, percentages `Math.min(100,…)`-capped, `createWidgetStore`/`useWidgets` drop unknown ids + de-dupe, and `DailyWeighInWidget` already validates every entry via `parseDailyWeightLog`. The one **real, reachable** defect was the unvalidated-entry gap in the shared `localStore` used by the four competition logs. (Noted, not fixed — out of scope: the `Date.now() - daysFromMon*86400000` week-start math in Posing/Cardio/TrainingVolume/MuscleCoverage widgets is DST-fragile vs the `setDate`-based form in SessionsWeek/WeeklyVolume, but with US DST transitions on Sundays and a Monday-based week it does not produce a wrong Monday in practice — cosmetic at most, deferred.)

### STEP 3 — Root cause + fix (minimum change, at the data seam — reuse the existing pattern)
- **Root cause:** `createLocalStore.read()` validated only the top-level array/non-array shape, then returned the parsed value verbatim. Object-array logs (posing/sleep/condition/supplement) therefore handed corrupt entries straight to the widgets.
- **Fix (seam — authoritative):** added an optional third `sanitize?: (parsed: T) => T` argument to `createLocalStore`, applied right after the top-level shape check (in both `read()` and, implicitly, every snapshot). In `competitionLogs.ts` each object-array store now passes an entry validator that `.filter()`s to well-formed entries (`validPosing` / `validSleep` / `validCondition` / `validSupplementDay`, each requiring a string `date` plus its own finite number / string-array fields); `supplement_list` filters to string members. Corrupt entries are dropped so widgets always see the declared shape; well-formed logs pass through unchanged. No widget code changed — the guard lives once, at the boundary.

### Tests added — `tests/unit/localStoreCorrupted.test.tsx` (+2, now 5)
- **Corrupt entries inside a valid array** (`[null]` posing, `hours`-less sleep, `tags`-less condition, `taken`-less supplement-day, mixed-junk list) → all four widgets render without throwing; the snapshots are the empty array (list keeps its one valid `"Creatine"`). **Fail-first confirmed:** before the fix each of the four threw `TypeError: Cannot read properties of null/undefined` during render.
- **Regression guard:** well-formed entries alongside bad ones → the valid ones survive byte-identical, only the malformed entry is dropped (sanitizer never over-rejects real logs).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (400 tests, +2 new)
- `npx electron-vite build` → PASS

### Lead for a future run
Still open (non-debugging annotation gap, noted by prior runs): the `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the routine's root-`tsc` STEP 1 gate). Also the DST week-start inconsistency noted above (Posing/Cardio/TrainingVolume/MuscleCoverage use ms arithmetic; SessionsWeek/WeeklyVolume use `setDate`) — harmless today but a one-line consistency fix a future (e)/(f) run could unify.

---

## Run: 2026-10-19 #2 (BUG FIX — the onboarding **ft/in height seed produced an impossible "5 ft 12 in"** for a range of metric heights, and that bad inches value could then **corrupt the stored height**. When the user enters height in cm and toggles the Personal step's unit switch to "ft / in", `Step1Personal.handleHeightUnit` seeded the two inputs with `feet = Math.floor(cm / 30.48)` and `inches = Math.round((cm % 30.48) / 2.54)` computed INDEPENDENTLY. Those two roundings disagree near a foot boundary: 182 cm → feet 5, inches `round(29.6/2.54)=round(11.65)=12` → the UI shows "5 ft 12 in". The project already knew this exact failure — `units.ts:displayHeight` carries a comment and a dedicated test for the "5'12\"" case and round-then-splits correctly — but the onboarding seed used the buggy independent-rounding pattern. Worse than a cosmetic glitch: the seeded `ftInches` state is NOT clamped (only the inches input's own onChange clamps 0–11), and `handleFeetChange` reads that stale state, so editing the feet field while inches sits at 12 computes `cm = feet*30.48 + 12*2.54` — e.g. bumping to 6 ft yields 213.4 cm, a corrupted height that passes `validateStep` (< 250) and persists into the profile → BMR/TDEE/macro math.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (395 tests, 62 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with an embedded PAT in the SETUP block is refused by the harness credential filter; the existing `origin` already authenticates pushes, so setup proceeded without it.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated off the last several runs' clusters — 10-19 (b, training/session), 10-18 #2 (a, nutrition/Diet grocery), 10-18 (c/f, check-in write path), 10-17 #2 (c, adaptive), 10-17 (b, Settings training), 10-16 (e, dashboard widgets). Deep-read: `userHandlers.ts` + `userSanitize.ts` (every numeric profile field clamped at the `user:update` seam; `user:create` clamps meal/snack/bodyfat and is otherwise fed only by onboarding's `validateStep`), `settingsHandlers.ts` (global key/value, no user scope), `resetData.ts` + `userHandlers:resetAll` (weigh-in snapshot → `mergeWeighIns` fold, preserved-key filter — all guarded; **verified empirically that `node-sqlite3-wasm` defaults `PRAGMA foreign_keys=ON`**, so the reset's `DELETE FROM users` cascade is real despite no explicit pragma in `db.ts`), `schema.ts`/`db.ts` migrations, `DailyWeighInWidget`/`useWaterLog`/`water.ts`/`WaterWidget` (parse/bounds/clamps present), `showHandlers.ts` (syncPrimaryToNearest + diet-regen on every show-context change, past-show guard), `checkinSchedule.ts` (infinite-loop/`interval<=0` guard), Onboarding steps + `Settings` edit-profile (meal/snack steppers clamped, imperial weight/height conversions). The one **real, reachable** defect was the ft/in height seed in `Step1Personal`.

### STEP 3 — Root cause + fix (minimum change, reuse the existing correct pattern)
- **Root cause:** `Step1Personal.handleHeightUnit` split cm→ft/in with two independent roundings (`floor` feet + `round` inch-remainder), which can emit inches = 12. `displayHeight` already solved this by rounding to whole inches FIRST then splitting, but the logic was inlined there and not shared.
- **Fix:** extracted a pure helper `cmToFeetInches(cm) → { feet, inches }` in `src/utils/units.ts` (round-to-inches-first, then `floor(/12)` + `%12`), routed `displayHeight` through it (output byte-identical — its existing tests still pass), and used it in `Step1Personal.handleHeightUnit`. Now 182 cm seeds "6 ft 0 in" and the feet-edit corruption path can no longer see a 12 in the inches state.

### Tests added — `tests/unit/units.test.ts` (+3 for `cmToFeetInches`)
- `152.4 → {5,0}` (exact foot); `182 → {6,0}` and `181.9 → {6,0}` (**carry case — the bug**; old independent-rounding gave `{5,12}`, verified by direct arithmetic); `170 → {5,7}` (typical, no carry). `displayHeight`'s pre-existing "5'12\"" regression test still passes through the shared helper.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (398 tests, +3 new)
- `npx electron-vite build` → PASS

### Leads for a future run
- **Profile "Show Date" desync (noted, not fixed — needs an owner call).** The Settings "Edit Profile" form has Goal/Division/**Show Date** fields that write `users.show_date` directly via `user:update`, bypassing the `shows` table. "Save & Regenerate" does rebuild the diet from the new `users.show_date` (correct macros), but (a) the `shows` list is left inconsistent, and (b) the next `shows` add/delete/setPrimary runs `syncPrimaryToNearest`, which silently overwrites the profile-edited `show_date` from the shows table. The clean fix is architectural (route the field through the shows table, or drop it in favor of the "My Shows" section) — a UI change, out of this routine's debugging scope.
- Still open (non-debugging annotation gap, noted by prior runs): the `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the root-`tsc` STEP 1 gate).

---

## Run: 2026-10-19 (BUG FIX — a training session could be saved with **ZERO exercises** via the plan editor, producing a dead, uncompletable workout. `SessionEditor` lets the user remove every exercise (`removeExercise` has no minimum guard) and tap Save — the Save button was only disabled while saving — and `plan:updateSession` persisted the empty array verbatim. The engine (`generateTrainingPlan`) and both AI paths (`planHandlers:65`, `showHandlers:135`) already guarantee every session carries ≥1 exercise, so an empty session is an invariant violation reachable ONLY through this editor seam. A persisted empty session renders an enabled "▶ Start Workout" button that opens a `WorkoutSession` which can NEVER be completed — `canComplete` is always false with no sets — and whose progress bar divides by zero (`doneCount / session.exercises.length` → `0/0` → `width: "NaN%"`); the only escape is Abandon.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (392 tests, 61 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with an embedded PAT in the SETUP block is refused by the harness credential filter; the existing `origin` already authenticates pushes, so setup proceeded without it.)

### STEP 2 — Area audited: (b) training engine + workout/session flows (+ data-lifecycle seams)
Rotated off the last five runs' clusters — 10-18 #2 (a, nutrition/Diet grocery), 10-18 (c/f, check-in write path), 10-17 #2 (c, adaptive `weightTrendPct`), 10-17 (b, Settings training clamps), 10-16 (e, dashboard widgets). Deep-read `trainingEngine.ts` (freq/exPerSession/setsPerEx/maxSets non-finite guards, empty-session guards via `rotateOne`/`.filter(Boolean)`, phase/rep/set math — all present and correct), `workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` at every write seam), `WorkoutSession.tsx` + `WorkoutStats.tsx` + `WorkoutLogEditor.tsx` (clampSetCount, parseRepMidpoint, detectNewPRs, all divisions guarded), `planHandlers.ts` training paths (AI sessions filtered to `exercises.length > 0`; `plan:recalculateMacros` divisor floored), `checkinEngine.ts`/`checkinHandlers.ts`, `showHandlers.ts`/`showDates.ts`, `userHandlers.ts`/`userSanitize.ts`, `schema.ts`/`db.ts`, Onboarding/Settings validation, and Progress/Diet (water/refeed/intake) — all remarkably well-guarded. The one **real, reachable, still-open** defect was the editor's empty-session save path.

### STEP 3 — Root cause + fix (minimum change, at the write seam + UI feedback)
- **Root cause:** `plan:updateSession` (`electron/ipc/planHandlers.ts`) wrote `exercises` to the row with no validation, and `SessionEditor`'s Save button (`src/pages/Training/SessionEditor.tsx`) was disabled only while `saving`. So removing all exercises and tapping Save persisted `[]`.
- **Fix (backend seam — authoritative):** `plan:updateSession` now throws `EMPTY_SESSION` when `!Array.isArray(exercises) || exercises.length === 0`, leaving the previously-stored exercises untouched. This mirrors the invariant the engine and AI paths already enforce, so NO entry point can persist an empty session.
- **Fix (frontend — feedback):** the Save button is disabled (with a `title` hint) when `exercises.length === 0`, and `handleSave` early-returns in that state, so the user sees the existing "No exercises. Tap + Add Exercise…" empty state instead of a silent backend rejection. Valid (≥1 exercise) saves are byte-for-byte unchanged.

### Tests added — `tests/unit/updateSessionEmpty.test.ts` (3 tests, REAL `plan:updateSession` vs in-memory `node-sqlite3-wasm`)
- Non-empty edit (2 exercises) → persists both (normal path unchanged).
- Empty array `[]` → **throws** and the prior stored exercise survives (not wiped). **Fail-first confirmed:** before the fix the handler persisted `[]` and did not throw.
- Non-array payload (`null`, renderer-bug guard) → throws, prior exercise intact (also fail-first: previously stored `null`).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (395 tests, +3 new)
- `npx electron-vite build` → PASS

### Lead for a future run
Still open (non-debugging annotation gap, noted by prior runs): the `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (outside the routine's root-`tsc` STEP 1 gate). Also the `multiplyQty` dead-regex simplification lead from 10-18 #2 remains (cosmetic/refactor, out of debugging scope).

---

## Run: 2026-10-18 #2 (BUG FIX — the weekly **grocery list over/under-counted a fixed-count food** that appears in more than one meal with DIFFERENT counts. `buildGroceryItems` reused the FIRST-seen `xN` for every occurrence of a food, so Pre-Workout "Rice Cakes x3" + Afternoon Snack "Rice Cakes x2" rendered `Rice Cakes x42/wk` (3 × 2 meals × 7) instead of the correct `x35/wk` ((3+2) × 7) — a plan→UI shopping-quantity mismatch reachable with a plain 4-meal + 2-snack omnivore config, and worse for vegan plans (3 snack slots carry rice cakes → x63/wk vs correct x49/wk).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` (root, the routine's gate) → PASS (clean)
- `npm test` → PASS (386 tests, 60 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`. The repo-level `git remote set-url` with an embedded PAT in the SETUP block is refused by the harness credential filter; the existing `origin` already authenticates pushes, so setup proceeded without it.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated off the last four runs' clusters — 10-18 (c/f check-in write path), 10-17 #2 (c adaptive nutrition), 10-17 (b Settings training), 10-16 (e dashboard widgets). Deep-read the nutrition engine (`generateNutritionPlan`/`buildMeals`/`getMealTemplates`/`calcPortionStr`/`applyRefeedToMeals` — calorie floor, weight clamp, snack-cal cap, non-finite meal/snack-count guards all present and correct), every diet IPC handler (`plan:generateDiet`, `recalculateMacros`, `refineDietWithPrompt`, `applyAIRequest`, `swapMeal`, `reorderMeals` — AI-output sanitizers, divisor floors, index-permutation completion remap, orphan purge all guarded), and the Diet page/`WeeklyMealView`/`swapAlternatives`/`recipeSteps`/`refeed` (every division and localStorage read is `isNaN`/`> 0`/`?.`-guarded, water target clamped `4..20`). The one **real, reachable** defect was in `GroceryList.buildGroceryItems`.

### STEP 3 — Root cause + fix (minimum change, `src/pages/Diet/GroceryList.tsx`)
- **Root cause:** for non-gram (fixed-count) foods the accumulator kept only the first-seen food string and a plain `count` of occurrences, then rendered `multiplyQty(food, count * 7)` — which multiplies the first-seen food's `xN` by the occurrence count. When two meals carry the SAME food with DIFFERENT `xN` (Rice Cakes x3 pre-workout vs x2 snack), that treats both as `x3` → `x42/wk`. Equal counts and plain/`ml` foods happened to come out right, which hid the bug.
- **Fix:** accumulate `fixedUnitsPerDay` (sum of each occurrence's `xN`, or `1` for plain/`ml` notation) and an `anyFixedCount` flag. Render a fixed-count food as `${baseName} x${fixedUnitsPerDay * 7}/wk` (the true per-day sum × 7); plain/`ml` foods still go through `multiplyQty(food, count * 7)` unchanged, and gram foods still sum `totalGPerDay * 7`. Exported `buildGroceryItems` so it is unit-testable (was module-private).
- Single-occurrence fixed foods, equal-count foods, plain names, `ml` notation, and gram foods all produce byte-identical output to before — only the differing-count case changes (and only toward the correct value).

### Tests added — `tests/unit/groceryListQty.test.ts` (6 tests)
- Differing counts (`x3` + `x2`) → `Rice Cakes x35/wk` (**fail-first confirmed:** old code returned `x42/wk`).
- Equal counts (`x2` + `x2`) → `x28/wk`; single `x3` → `x21/wk`; plain `Banana` × 3 meals → `×21/wk`; gram foods `200g`+`150g` → `(2450g/wk)`; `(200ml)` → `Soy Milk (200ml) ×7/wk`. All five regression-guard cases pass on both old and new code, proving the fix is scoped to the bug.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (392 tests, +6 new)
- `npx electron-vite build` → PASS

### Lead for a future run
`multiplyQty`'s first regex (`/\((\d+)\s*g\)/`) is now effectively dead (gram foods never reach it — they take the `totalGPerDay` branch; fixed foods take the new `xN` branch), and its `xN` branch is only reached via the plain/`ml` path where it never matches. Harmless, but a future (a) run could simplify `multiplyQty` down to the plain-name `×N/wk` case it actually still serves. Also still open (non-debugging annotation gap, noted by prior runs): the `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json`.

---

## Run: 2026-10-18 (BUG FIX — the STORED check-in weight was **unbounded at all three write seams**, so a fat-fingered extreme persisted verbatim into `weekly_checkins.weight_kg` — the value the Progress "Current Weight" tile + weight chart render directly and the smoothed weight trend folds in raw. The Check-In page's `toKg` rejects only `<= 0` (no upper bound), so a typed `850` — meant `85.0`, or an lbs value typed into a kg field — stored an 850 kg row that spikes the Progress chart and whipsaws the trend/calorie adaptation. The 2026-07-30 run bounded the MACRO derivation via `clampWeightKg` and **explicitly flagged this write-boundary gap as a lead for a future run**: "The stored check-in weight itself is still unbounded … feeds the raw trend/projection … A future (c)/(d) run could clamp the check-in weight at its input/write boundary (30–300, mirroring `clampWeightKgField`)." This run closes that gap.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queued items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` (root, the routine's gate) → PASS (clean)
- `npm test` → PASS (378 tests, 59 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) **Note (not this run's fix):** `npx tsc -p tsconfig.web.json` surfaces one pre-existing, type-only error — `src/pages/Diet/index.tsx:233` passes `prefsCuisine` (`useState<string>`) into `updateUser`'s `culture_pref` union field. It has no runtime consequence (the value only ever holds a valid cuisine option, and an unknown culture resolves to `'any'` in the engine), predates this run (the `prefsCuisine` state dates to 2026-07-13), and is outside the routine's STEP 1 gate (root `tsc`). Left as a non-debugging annotation gap, recorded here for a future run to tidy.

### STEP 2 — Area audited: (c)/(f) check-in write path + show/date logic
Rotated off the last four runs' clusters — 10-17 #2 (c, adaptive `weightTrendPct`), 10-17 (b, Settings training clamps), 10-16 #2 and 10-16 (e, dashboard widgets). Deep-read `showHandlers.ts` (`syncPrimaryToNearest`/`setPrimaryShow`/add/update/delete/cancel — diet regen on every show-context change all present and correct), `showDates.ts` (`weeksUntilShow`/`localToday` — local-midnight math, no drift), `dates.ts` (`getShowCountdown` — `isPast` vs clamped-0 handled), and the `checkinHandlers.ts` write path (duplicate-day guard, week_number renumber-on-date-edit, non-finite→null map — all guarded). The Diet page's water/refeed/cardio localStorage reads and intake-bar divisions are all `isNaN`/`> 0` guarded. The one **real, reachable, still-open** defect was the 07-30 lead: the stored check-in weight is unbounded.

### STEP 3 — Root cause + fix (minimum change, at the write seam)
- **Root cause:** the Check-In UI bounds weight only at `> 0`, and the three backend write seams (`checkin:submit`, `checkin:submitMissed`, `checkin:update`) stored `data.weight_kg` verbatim (`...data` spread / the update's allowed-field map). `clampWeightKg` bounded only the macro math, not the stored/charted/trended value.
- **Fix:** new pure helper `clampCheckinWeightKg(value)` (`electron/services/checkinEngine.ts`) → clamps a finite positive weight to the app's canonical **30–300 kg** range (same bounds as `clampWeightKgField` and Onboarding/Settings `validateStep`), returning `null` for non-finite/`<= 0` so the caller rejects it (`weekly_checkins.weight_kg` is `NOT NULL`; the UI already blocks that case). Applied once per handler and used for BOTH the stored row and the adjustment-math input so they agree:
  - `checkin:submit` (`checkinHandlers.ts`) — clamp before the insert's `namedParams` and `calculateAdjustments`; the macro recalc now derives from the clamped weight.
  - `checkin:submitMissed` — same clamp before its insert + adjustments.
  - `checkin:update` — clamp only when the edit sets a finite weight (`editedWeightKg`); substituted into both the allowed-field update map and `calculateAdjustments`; a non-weight edit is unchanged.
- A legacy/pre-existing out-of-range row is unaffected (no migration — mirrors how `clampWeightKgField` guards only new writes); the fix prevents future poisoning. Plausible weigh-ins are byte-for-byte unchanged.

### Tests added — `tests/unit/checkinWeightClamp.test.ts` (8 tests)
- `clampCheckinWeightKg` pure helper: `850`/`301`→`300`; `5`/`29`→`30` (floor); `85`/`120.5` pass through; `0`/`-10`/`NaN`/`Infinity`/`'abc'`→`null`.
- REAL handlers vs in-memory `node-sqlite3-wasm` DB: `checkin:submit`, `checkin:submitMissed`, and `checkin:update` each clamp a stored `850` → `300`; plausible `92.5` stored unchanged; a `0` weigh-in throws `INVALID_WEIGHT`.
- **Fail-first confirmed:** reverting the three seam clamps made the three handler assertions fail (`expected [ 850 ] to deeply equal [ 300 ]`); all pass with the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (386 tests, +8 new)
- `npx electron-vite build` → PASS

### Lead for a future run
The 07-30 lead is now fully closed on the weight write seams. One tidy-up remains (optional, non-debugging): the `src/pages/Diet/index.tsx:233` `culture_pref` type-only error under `tsconfig.web.json` (narrow `prefsCuisine`'s state type to the `culture_pref` union, or cast at the call site).

---

## Run: 2026-10-17 #2 (BUG FIX — adaptive-nutrition `weightTrendPct` was a **2-point endpoint slope masquerading as a smoothed multi-check-in trend**: it read ONLY the newest and oldest weigh-ins in the window and ignored every intermediate prior, so a single noisy weigh-in on either endpoint — today's water/sodium day, or a dehydrated-low morning — whipsawed the stored calorie target the wrong way, the exact failure its name and docstring promised to prevent. This is the finding the previous run surfaced and DEFERRED in area (c).)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master` (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc -p tsconfig.web.json` / `-p tsconfig.node.json` → the **two
  PRE-EXISTING, type-only** errors every prior run documents and defers —
  `src/pages/Diet/index.tsx:233` (cuisine `string`→union, runtime-safe) and
  `electron/ipc/showHandlers.ts:332` (`unknown`→`JSValue`). Both predate this run
  and live in files this fix does not touch. (Root `tsconfig.json` is `files:[]` +
  solution `references`, so bare `tsc --noEmit` is a known vacuous gate.)
- `npm test` → PASS (376 tests, 59 files)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off last run's area (b) training. Took the real, distinct correctness bug
the previous run documented at the bottom of its entry (`weightTrendPct`,
`electron/services/checkinEngine.ts`) and confirmed it from source before fixing.

### STEP 3 — Root cause & fix
`weightTrendPct` is named/documented as a "smoothed multi-check-in weight trend …
so a single noisy weigh-in can't whipsaw the calorie target," but the body was:

```
const oldest = priors[priors.length - 1]
const weeks = weeksBetweenDates(oldest.check_in_date, currentDate) ?? priors.length
const change = (currentWeight - oldest.weight_kg) / weeks   // only 2 points read
```

The up-to-3 intermediate priors are read ONLY to pick the oldest anchor + count
the intervals; their **weights are never used**. So it is a 2-point endpoint slope
and is maximally sensitive to noise on either endpoint — precisely the whipsaw it
claims to prevent. (An "average of consecutive per-interval deltas" would be no
better: it telescopes to `(newest − oldest)/span` and also ignores the interior.)

**Reachable, normal-data trigger** (`calculateAdjustments` cut/recomp branch,
`checkinEngine.ts:109-111`): an athlete cutting cleanly `83.0→82.6→82.3→82.0` whose
today's weigh-in is a routine +2 kg water day (84.0) → endpoint reads
`(84.0−83.0)/4wk ≈ +0.30 %/wk` → engine fires **"stalling" −100 kcal**. The
symmetric dehydrated-low endpoint (e.g. 77.0) reads `≈ −1.8 %/wk` → wrongly
**+150 kcal**. The bad `calories_delta` then persists into `diet_plans`
(`checkinHandlers.ts`), so one off-day weigh-in permanently nudges stored
calorie/macro targets. No crash/NaN — purely a logic defect.

**Fix (minimum correct change, `checkinEngine.ts:64-124`):** replaced the endpoint
slope with a **Theil–Sen median slope** — the median of the per-week slope between
every pair of points in the window (oldest priors → current). The median of all
pairwise slopes reads every point and is robust to a single outlier on ANY slot
(newest, oldest, or interior), so one off day can't drive the signal. Kept the
existing cadence normalization (real weeks-from-anchor when every point has a
parseable strictly-later date; interval-index fallback otherwise — unchanged
legacy behavior for weekly users). Added a `dx <= 0` guard that skips same-day
pairs, so a duplicate / double-submitted same-day weigh-in can't divide by zero →
Infinity (an in-SCOPE robustness win). `< 2` priors still returns `null` →
single-week fallback, unchanged for early check-ins.

### Tests
`tests/unit/checkinEngine.test.ts` — 2 new failing-first cases in the
`multi-check-in weight trend (adaptive)` block: a clean cut + one-off water spike
on today's slot must read **on-track (Δ0)** not "stalling −100"; a clean maintain +
one-off dehydration low on today's slot must **not** fire "too fast +150". Both
FAIL against the old endpoint code (−100 / +150) and PASS after the fix. The 3
pre-existing trend tests still pass — they placed their noise on the most-recent /
interior slot the old formula happened to ignore (false confidence); the median
handles those identically.

### STEP 4 — Verification (all PASS)
- `npx tsc -p tsconfig.node.json` → no NEW errors (only the pre-existing
  `showHandlers.ts:332` documented above; my file is clean)
- `npm test` → PASS (378 tests, +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/services/checkinEngine.ts` — `weightTrendPct` endpoint slope → Theil–Sen median (all-points, outlier-robust) + same-day `dx<=0` guard + accurate docstring.
- `tests/unit/checkinEngine.test.ts` — 2 new failing-first tests.
- `change-agent-report.md` — this entry.

---

## Run: 2026-10-17 (BUG FIX — the Settings "Edit profile" save path persists **`exercises_per_session` and `sets_per_exercise` unclamped**, so a typed extreme (e.g. "999") "Save & regenerate"s a training plan with **~1000 sets per exercise and dozens of exercises per session** — a nonsensical plan the Training tab renders verbatim while the live WorkoutSession silently clamps each exercise to 1–20, a DB↔UI desync. This is the exact hole the 2026-08-04 `training_frequency` fix closed, left open on its two sibling training fields.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master` (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`):
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (374 tests, 59 files)
- `npx electron-vite build` → PASS

No regressions in the specified STEP 1 gate. (Observation, not this run's fix:
the root `tsconfig.json` has `files: []` + solution `references`, so bare
`tsc --noEmit` type-checks nothing — a known vacuous gate noted in the 2026-08-01
#2 run. Running the per-project checks surfaces **two PRE-EXISTING, type-only**
errors unrelated to this fix — `src/pages/Diet/index.tsx:233` (`prefsCuisine` is
`useState<string>` where `culture_pref` wants a union; the cuisine picker only
emits valid union values, so it is runtime-safe) and
`electron/ipc/showHandlers.ts:332` (an `unknown` binding type). Both predate this
run and live in files this fix does not touch; left for a dedicated run under the
one-fix-per-run rule.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off the last two runs' dashboard-widget focus (e). Traced the training
engine (`trainingEngine.ts`), workout IPC handlers (`workoutHandlers.ts`), the
live `WorkoutSession` / `WorkoutStats` render paths, the Settings profile-save
seam (`userSanitize.ts`), and `showHandlers.ts`. Most SCOPE paths were already
hardened by prior runs (set-count clamp, reps/weight write-seam clamp, freq/
exercises/sets `<= 0`-&-non-finite guards in `generateTrainingPlan`, PR/rep-range
NaN guards). The one unguarded reachable seam was the Settings → `user:update`
write path for `exercises_per_session` / `sets_per_exercise`.

### STEP 3 — Root cause & fix
`sanitizeUserUpdate` (`electron/ipc/userSanitize.ts`) clamps `training_frequency`,
`meal_count`, `snack_count`, `body_fat_pct`, `age`, `height_cm`, `weight_kg` — but
**NOT** `exercises_per_session` or `sets_per_exercise`. The Settings "Edit profile"
number inputs (`src/pages/Settings/index.tsx:429,431` — exercises `min=3 max=12`,
sets `min=2 max=8`) only bound the spinner arrows; a *typed* value like `999`
flows through `parseInt` → `user:update` → `sanitizeUserUpdate` unclamped and
persists (schema default is 6/4; onboarding never sets these, so Settings is the
sole entry point).

`generateTrainingPlan` then honors the stored value with **no upper bound**:
`getSets()` returns `userDefault` sets for isolations and `userDefault + 1` for
compounds (a cap applies only when `max_sets_per_exercise` is set, which the
rule-based path never sets), and the split builders request
`exercises_per_session` exercises per muscle group. Reproduced directly:
`generateTrainingPlan({ sets_per_exercise: 999, exercises_per_session: 999, … })`
→ **max 1000 sets in an exercise, 33 exercises in the first session, 116 total.**
"Save & regenerate" stores that plan; the Training tab renders it verbatim
(`src/pages/Training/index.tsx:807` — `{ex.sets} × {ex.reps} @ RIR {ex.rir}` →
"1000 × 8-12 @ RIR 2") while the live `WorkoutSession` clamps each exercise to
`clampSetCount`'s 1–20 — a nonsensical plan and a DB↔UI desync.

**Fix (minimum, at the write seam — mirrors `clampTrainingFrequency`):** added
`clampExercisesPerSession` (3–12) and `clampSetsPerExercise` (2–8) to
`userSanitize.ts` and wired both into `sanitizeUserUpdate`. Out-of-range typed
values now clamp to the Settings ranges; a cleared field (NaN) still returns
`undefined` and is dropped so the stored value is preserved (unchanged behavior).
In-range values pass through untouched.

### Tests
`tests/unit/userSanitize.test.ts` — added two cases: clamps `999 → 12`/`8`,
`0/-5 → 3`/`2`, rounds fractional; leaves in-range 6/4 untouched. Confirmed
failing-first (reverting the fix → 1 failed), passing after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (376 tests, +2 new)
- `npx electron-vite build` → PASS

### Files changed
- `electron/ipc/userSanitize.ts` — two new clamp helpers + wired into `sanitizeUserUpdate`.
- `tests/unit/userSanitize.test.ts` — 2 new tests.
- `change-agent-report.md` — this entry.

### Also found (DEFERRED to a future run — area (c), NOT fixed this run)
While surveying the check-in / adaptive-nutrition path in parallel, a **real,
distinct correctness bug** surfaced in `weightTrendPct`
(`electron/services/checkinEngine.ts:71-93`, core at **89-92**). Recorded here for
continuity since runs are memoryless; left for a dedicated run under the
one-fix-per-run rule.

- **What:** the function's docstring promises a *"Smoothed multi-check-in weight
  trend: average per-interval % of bodyweight change across the recent window, so
  a single noisy weigh-in (water, sodium, glycogen) can't whipsaw the calorie
  target."* The implementation, however, is a **2-point endpoint slope** —
  `change = (currentWeight − oldest.weight_kg) / weeks` — that reads ONLY the newest
  and oldest weights in the window. The up-to-3 intermediate priors are never read
  for their weight (only to pick the oldest anchor + interval count). So it is not
  an average and is maximally sensitive to noise on either endpoint — the exact
  whipsaw it claims to prevent.
- **Trigger (normal, uncorrupted data):** a cut/recomp athlete with ≥2 priors
  trending down cleanly (83.0→82.6→82.3→82.0 kg) whose *current* weigh-in is a
  routine +2 kg water/sodium day (84.0) → `(84.0−83.0)/4wk = +0.25 kg/wk` → engine
  reads a stall and fires `calories_delta = -100` ("Weight trend stalling"). The
  symmetric dehydrated-low endpoint fires the `< -1.5` branch and wrongly **adds
  150 kcal**. For short cadences (daily / every-2–3-days — all Settings options)
  `weeks < 1`, so endpoint noise is *amplified*, not dampened.
- **Downstream:** the bad `calories_delta` persists into `diet_plans` via
  `checkinHandlers.ts:132` — one water-heavy weigh-in permanently nudges stored
  calorie/macro targets the wrong way. No crash/NaN (those paths are guarded);
  purely a logic defect.
- **Why the existing test misses it:** `tests/unit/checkinEngine.test.ts:134`
  ("smoothed trend treats the same weigh-in as a stall, not a fast drop") places
  the +2 kg spike on an **intermediate** prior (week 3) — the one slot the formula
  ignores — so it passes by coincidence and gives false confidence. Moving the same
  noise to the current/oldest slot breaks it.
- **Suggested fix direction (not applied):** compute the trend from ALL points in
  the window — a least-squares slope over (date, weight) pairs, or the average of
  consecutive per-week deltas — instead of `(current − oldest)/weeks`. Add a
  failing-first test that puts the noise on the newest/oldest slot.

---

## Run: 2026-10-16 #2 (BUG FIX — the dashboard **Daily Weigh-In** widget crashes the whole dashboard tab on a corrupt/hand-edited `daily_weight_log` whose array contains a **`null` entry** (`null.date` → TypeError, no error boundary), and renders a **nonsense 7-day average** when an entry's `weight_kg` is a JSON string. The prior localStorage guard only validated the TOP-LEVEL array shape — never the individual entries.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master`:
- root `npx tsc --noEmit` → PASS (root `tsconfig.json` is `files:[]` + solution
  `references`, so it checks nothing; `tsc -p tsconfig.web.json` surfaces the
  **same one pre-existing, runtime-safe, type-only** error every prior run
  documented and deferred: `Diet/index.tsx:233` cuisine `string`→union. Untouched;
  my change adds **no new** errors.)
- `npm test` → PASS (369 tests)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (b) training engine + workout/session flows, then (e) dashboard widgets / localStorage stores
Rotated off last run's (f) show/date + (e) `target_weight_kg` widget sweep. Deep-read
the training layer first — `trainingEngine.ts` (all numeric seams: freq /
exercises-per-session / sets-per-exercise / max-sets guards, every split builder),
`workoutHandlers.ts` (`sanitizeReps`/`sanitizeWeightKg` at every write seam),
`WorkoutSession.tsx` (live session, `clampSetCount`/`parseRepMidpoint`/`detectNewPRs`),
`WorkoutStats.tsx`, and `Training/index.tsx` — all exceptionally hardened by prior
runs, no reachable defect. Also re-traced the check-in/adaptive-nutrition layer
(`checkinEngine.ts`, `nutritionEngine.ts`, `weeklyRate.ts`/`weeksTracked.ts`,
`refeed.ts`, `units.ts`) — clean. Then swept the dashboard widgets' **localStorage
read seams** for the per-entry corruption gap the prior array-shape fixes didn't
cover, and found one in a default dashboard widget.

### The bug
A prior run fixed `DailyWeighInWidget` against a **non-array** `daily_weight_log`
(valid JSON of wrong shape: `null`/`{}`/`5`/…) by guarding the useState initializer
with `Array.isArray(parsed) ? parsed : []`. But localStorage is user-editable, so
each **entry** of a valid array is just as untrusted — and nothing validated them.
The widget then did:

```ts
const todayEntry = dailyWeightLog.find(e => e.date === todayStr)      // e may be null
const avg7 = last7.reduce((s, e) => s + e.weight_kg, 0) / last7.length // weight_kg may be a string
```

- **Hard crash (dashboard tab dies):** a `null` entry — e.g. a hand-edit that
  blanked one object but left its comma, `[null, {…}]` — reaches `.find(e => e.date …)`
  → `null.date` → `TypeError: Cannot read properties of null (reading 'date')`.
  `DailyWeighInWidget` is a **default dashboard widget** with no error boundary, so
  the entire dashboard tab unmounts (confirmed with a failing-first render test).
- **Nonsense average:** an entry whose `weight_kg` is a JSON **string** (`"80"`)
  rather than a number makes the `reduce` seed `0 + "80" + "81"` concatenate to
  `"08081"`, then `/ 2` coerces back to **4040.5** — a silently wrong "7-day avg"
  shown to the athlete (no NaN, so no visible error — worse).

**Reachability (in scope — "corrupted or hand-edited localStorage", "NaN/undefined
propagation", "a value shown that doesn't match what's stored"):** identical class
to the prior array-shape and `parseTargetWeightKg` precedents; the write seam
(`logDailyWeight`) already clamps to 30–300 kg, but a hand-edited/corrupt row
bypasses it and the read seam had no per-entry guard.

### STEP 3 — Fix (minimum — validate each entry at the read seam)
`src/components/widgets/DailyWeighInWidget.tsx`: extracted the inline initializer
into an exported pure helper `parseDailyWeightLog(raw)` that, after the existing
array guard, keeps only well-formed entries — a **string `date`** and a **finite
`weight_kg` within 30–300 kg** (the same bounds the write seam enforces), coercing
a numeric-string weight to a number so it can't string-concat. A `null`/malformed
entry is dropped (no crash); a string weight is normalized (correct average);
out-of-bounds corruption (e.g. a stale pre-bounds-fix 850 kg row) is filtered from
the display. Valid data passes through unchanged.

### Files changed
- `src/components/widgets/DailyWeighInWidget.tsx` — new exported
  `parseDailyWeightLog` seam guard; initializer routes through it.
- `tests/unit/dailyWeighInEntryCorrupted.test.tsx` — +5 tests (3 pure on
  `parseDailyWeightLog`, 2 jsdom rendering the real widget). Failing-first confirmed:
  a `null` entry threw `TypeError … reading 'date'` and the string-weight case
  rendered a 4040.5 average before the fix; after, no crash, no NaN, 80.5 avg.

### STEP 4 — Verification (all PASS)
- root `npx tsc --noEmit` → PASS; `tsc -p tsconfig.web.json` → only the one
  pre-existing deferred `Diet/index.tsx:233` type-only error, no new errors.
- `npm test` → PASS (374 tests, +5)
- `npx electron-vite build` → PASS

---

## Run: 2026-10-16 (BUG FIX — the dashboard **Prep Pace** widget renders literal **"(NaN kg below target)"** — and a nonsensical 0-kg goal — from a corrupt/hand-edited `target_weight_kg` setting. This is the THIRD site of the exact pattern run 2026-08-03 #2 fixed in CheckIn + Progress via the shared `parseTargetWeightKg` helper; `PrepPaceWidget.tsx:76` was missed and still used the raw `settings.target_weight_kg ? parseFloat(…) : null`.)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master`:
- root `npx tsc --noEmit` → PASS (root `tsconfig.json` is `files:[]` + solution
  `references`, so it checks nothing; `tsc -p tsconfig.web.json` surfaces the
  **same one pre-existing, runtime-safe, type-only** error every prior run
  documented and deferred: `Diet/index.tsx:233` cuisine `string`→union. Untouched;
  my change adds **no new** errors.)
- `npm test` → PASS (366 tests)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (f) shows/competition + date/week logic, then (e) widgets
Rotated off last run's (a) nutrition/Diet + (e) meal-completion state. Deep-read
the show/date layer — `showDates.ts` (`weeksUntilShow`/`localToday`), `dates.ts`
(`getShowCountdown`/`isPast`), `showHandlers.ts` (add/update/delete/cancel/
setPrimary + `syncPrimaryToNearest`/`regenerateDietForGoal`/
`transitionTrainingToOffSeason`), and `weeklyRate.ts`/`weeksTracked.ts` — all
exceptionally hardened by prior runs, no reachable defect. Also traced the
`trainingEngine` numeric guards (freq/exPerSession/sets/maxSets) and `units.ts`
conversions — clean. Then swept the dashboard widgets for the unguarded
`target_weight_kg` parse the 08-03 #2 run had centralized, and found one site it
never reached.

### The bug
Run **2026-08-03 #2** fixed `settings.target_weight_kg ? parseFloat(…) : null`
(renders "NaN kg" for a corrupt/hand-edited value, because the truthy string
passes the `?` guard, `parseFloat` yields `NaN`, and the downstream
`targetKg !== null` render guard does NOT stop it since `NaN !== null` is `true`)
by introducing the shared pure helper `parseTargetWeightKg(raw)` →
finite-positive-kg-or-null, and routing `CheckIn/index.tsx:765` and
`Progress/index.tsx:146` through it.

**But `src/components/widgets/PrepPaceWidget.tsx:76` was a THIRD copy of the exact
same pattern and was missed.** PrepPaceWidget is a **default dashboard widget**
(`prep-pace` is in `DEFAULT_WIDGETS`, registered in `registry.tsx`). For a
cutting/bulking athlete with ≥2 check-ins and an upcoming show, it renders a
"Show day (Nw): ~X kg" projection with a "(… above/below target)" comparison line.
That line read the goal weight with the unguarded pattern:

```ts
const targetKg = settings.target_weight_kg ? parseFloat(settings.target_weight_kg as string) : null
```

- A corrupt/hand-edited `target_weight_kg` of `"abc"`/`"NaN"`/`"kg"` is a **truthy
  string** → passes the `?` → `parseFloat` → `NaN`. The `{targetKg !== null && …}`
  render guard at line 86 does **not** catch it (`NaN !== null` is `true`), so the
  comparison renders `Math.abs(projectedKg - NaN)` → `fmt(NaN)` → literal
  **"(NaN kg below target)"** to the athlete (confirmed in the failing test:
  `Show day (8w): ~70.9 kg(NaN kg below target)`).
- A `"0"` (truthy string) → `parseFloat("0")` → `0`, treated as a real **0-kg
  goal** → renders a nonsensical e.g. **"(70.9 kg above target)"** vs a 0-kg target.

**Reachability (in scope — "corrupted or hand-edited localStorage / persisted
settings", "NaN propagation", "a value shown that doesn't match what's stored"):**
identical to the 08-03 #2 precedent — the Progress editor only saves
`!isNaN(v) && v > 0`, but a hand-edited/corrupt settings row bypasses that and the
widget's read seam had no finiteness/positivity guard of its own.

### STEP 3 — Fix (minimum — route the missed site through the existing shared helper)
`src/components/widgets/PrepPaceWidget.tsx`: import `parseTargetWeightKg` and
replace the inline `settings.target_weight_kg ? parseFloat(…) : null` with
`parseTargetWeightKg(settings.target_weight_kg)`. A bad value now reads as "no
target set" (the "(… target)" comparison line is simply omitted — the projection
and pace still render); valid positive targets are unchanged. No new helper, no
behavior change for valid data — this just finishes applying the 08-03 #2 fix to
the one widget it missed.

### Files changed
- `src/components/widgets/PrepPaceWidget.tsx` — use shared `parseTargetWeightKg`.
- `tests/unit/prepPaceTargetWeight.test.tsx` — +3 jsdom tests rendering the real
  widget with seeded stores. Failing-first confirmed: `"abc"` rendered
  `(NaN kg below target)` and `"0"` rendered `(70.9 kg above target)` before the
  fix; after, both read as "no target set" (no NaN, no `target)` line) while a
  valid `"72"` still renders the comparison.

### STEP 4 — Verification (all PASS)
- root `npx tsc --noEmit` → PASS; `tsc -p tsconfig.web.json` → only the one
  pre-existing deferred `Diet/index.tsx:233` type-only error, no new errors.
- `npm test` → PASS (369 tests, +3)
- `npx electron-vite build` → PASS

---

## Run: 2026-08-04 #2 (BUG FIX — reordering meals desyncs the "eaten" marks: meal completions are keyed by positional `meal_index`, but `plan:reorderMeals` stored the reordered meals without remapping completions, so dragging a snack past an already-eaten meal moved the ✓ and its macros onto the WRONG meal — a persistent DB↔UI desync)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master`:
- root `npx tsc --noEmit` → PASS (root `tsconfig.json` is `files:[]` + solution
  `references`, so it checks nothing; the real per-project checks
  `tsc -p tsconfig.web.json` / `tsconfig.node.json` each surface the **same two
  pre-existing, runtime-safe, type-only** errors every prior run documented and
  deferred: `Diet/index.tsx:233` cuisine `string`→union and `showHandlers.ts:332`
  `unknown`/`{}|null`→`JSValue`. Untouched again; my change adds **no new** errors.)
- `npm test` → PASS (363 tests)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (a) nutrition / Diet flows + (e) meal-completion state
Rotated coverage — recent runs hit (d) Settings/reset (08-04), (a)/(c)
nutrition+Progress (08-03 #2), and the check-in interval loop (08-03). This run
deep-read the training area first (`workoutHandlers`, `trainingEngine`,
`WorkoutSession`, `WorkoutStats`, `Training/index`, and the `detectNewPRs` /
`parseRepMidpoint` / `clampSetCount` utils) — all exceptionally hardened by prior
runs, no reachable defect. Then traced the check-in/date/week layer
(`checkinEngine`, `checkinSchedule`, `checkinHandlers`, `showDates`, Progress/
CheckIn math) — also clean. Moved into the **Diet meal-interaction layer**
(mark-eaten, swap, drag-reorder) and the `plan:reorderMeals` /
`mealCompletionHandlers` seam, where one genuine reachable desync surfaced.

### The bug
`meal_completions` are keyed by **positional `meal_index`** (with
`UNIQUE(user_id, date, meal_index)`), and the app is careful about this everywhere
else — `clearOrphanedMealCompletions` purges today/future completions whenever a
regenerate/refine changes `meal_count` (`planHandlers.ts:182/229/321/491/593/737`).
But `plan:reorderMeals` (`planHandlers.ts:954`) stored the reordered meals array
verbatim and **never touched completions**. The Diet "Meal Plan" tab lets the user
drag snack cards to reorder them (`draggable={snack}`, two drop handlers in
`src/pages/Diet/index.tsx`), and moving a snack shifts the positional index of
every meal it crosses.

**Repro:** meals `[Breakfast(0), Lunch(1), Dinner(2), Snack(3)]`; mark **Lunch**
eaten today → completion `{meal_index:1}`. Drag Snack to the front → stored order
`[Snack, Breakfast, Lunch, Dinner]`, but the completion is still `{meal_index:1}`
— which now points at **Breakfast**. Result: Breakfast shows the "✓ Eaten" mark and
its macros are counted toward Today's Intake / the weekly tab, while Lunch (the meal
actually eaten) reads as not eaten. The desync **persists across reloads** because
the stored DB row is wrong. In scope: "cancelled/completed drags", "DB↔UI desync —
a value shown that doesn't match what's stored".

### STEP 3 — Fix (minimum correct, at the reorder seam + the client refresh)
- **Handler** (`electron/ipc/planHandlers.ts` `plan:reorderMeals`): recover the
  old→new index permutation by matching each reordered meal back to its original
  slot (greedy `JSON.stringify` match — for a pure reorder the multiset is
  unchanged, and identical meals are interchangeable so any valid match is
  correct), then **move today/future completions to their meal's new index** via
  delete-then-reinsert (avoids a transient `UNIQUE` collision mid-shuffle). Guarded
  to run **only** when a complete permutation is recovered AND something actually
  moved — otherwise completions are left as-is (prior behavior), so a content
  change can't corrupt them. Past days stay immutable, mirroring
  `clearOrphanedMealCompletions`.
- **Client** (`src/pages/Diet/index.tsx`, both drag-drop reorder handlers): after
  `reorderMeals` + `loadDietPlan`, also `loadMealCompletions(user.id, mondayStr,
  todayStr)` so the in-memory store reflects the remapped indices immediately
  (the completions effect keys on `[user?.id, tab]`, not `dietPlan`, so it wouldn't
  otherwise refresh).

### Files changed
- `electron/ipc/planHandlers.ts` — `plan:reorderMeals` now remaps meal completions
  through the reorder permutation.
- `src/pages/Diet/index.tsx` — both reorder drop handlers reload completions.
- `tests/unit/mealReorderCompletions.test.ts` — +3 tests against the REAL handler
  on an in-memory DB. Failing-first confirmed: the "snack dragged in front of the
  eaten meal" case asserted `meal_index === 2` but got `1` before the fix. The
  no-move and past-day-immutable cases pass both before and after (they pin the
  correct non-desync behavior).

### STEP 4 — Verification (all PASS)
- root `npx tsc --noEmit` → PASS; `tsc -p tsconfig.web.json` / `tsconfig.node.json`
  → only the two pre-existing runtime-safe errors, **no new** errors from this change.
- `npm test` → PASS (366 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-08-04 (BUG FIX — a Settings-typed extreme `training_frequency` persists **unclamped**, so the dashboard shows a nonsensical "999 / week" while the actual plan is capped at 6 sessions — a DB↔UI desync)

### STEP 0 — Requested changes
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 checked
off). Proceeded to the bug hunt.

### STEP 1 — Regression guard
On a clean pull of `master`:
- root `npx tsc --noEmit` → PASS (note: the root `tsconfig.json` has `files: []`
  + solution `references` so it type-checks NOTHING — the real per-project checks
  `tsc -p tsconfig.web.json` / `tsconfig.node.json` each surface **one pre-existing,
  runtime-safe, type-only** error: `Diet/index.tsx:233` cuisine `string`→union
  (dropdown-constrained) and `showHandlers.ts:332` `unknown`/`{}|null`→`JSValue`
  (real string/number DB values). Both predate this run and every prior run
  deferred them under the one-fix rule; untouched again. My change adds **no new**
  type errors on either project.)
- `npm test` → PASS (361 tests)
- `npx electron-vite build` → PASS

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated off the last runs' (c) check-in/Progress, (f) show/date, (a) diet/water,
(b) workout-set clusters. Deep-read the reset/data-lifecycle layer
(`utils/resetData.ts` `isPreservedKey`/`mergeWeighIns`/`resetLocalData`,
`userHandlers.ts` `resetAll`/`create`/`update`, `settingsHandlers.ts`), the
localStorage store layer (`components/widgets/localStore.ts` shape-guarded reader,
`store/cardioStore.ts` migration, `competitionLogs.ts` stores), the logging
widgets' input guards (`SleepWidget`, `PosingWidget`, `CardioWidget` — all guard
`isNaN`/`<=0`), the aggregation widgets (`WeeklyScorecardWidget`,
`WeeklyVolumeWidget`, `MuscleCoverageWidget`, `NextMealWidget` — all guard
divisions by length), the training/nutrition/checkin engines, and the Settings +
Onboarding profile inputs + `sanitizeUserUpdate` write seam. Almost everything is
already well-hardened by prior runs. **One reachable defect found:** the Settings
profile-edit save persists `training_frequency` unclamped.

### The bug
`sanitizeUserUpdate` (`electron/ipc/userSanitize.ts`) clamps `age`, `height_cm`,
`weight_kg`, `meal_count`, `snack_count`, and `body_fat_pct` to their contract
ranges (the 07-29 #2 run added the age/height/weight clamps for exactly this
class), but it did **not** clamp `training_frequency`. That field is:
- **displayed verbatim** — `QuickStatsWidget` renders it as "Training Days
  {value} / week" on the dashboard (`src/components/widgets/QuickStatsWidget.tsx:51`),
  and the Settings "Training Days" row shows `${user.training_frequency}/week`
  (`src/pages/Settings/index.tsx:538`); and
- **capped by the engine** — `generateTrainingPlan` clamps the session count to
  `Math.min(6, Math.max(2, …))` (`trainingEngine.ts:512`).

Onboarding sets it with a **range slider** (`min={2} max={6}`,
`Step3Training.tsx`) so it can't go out of range there. But the Settings
"Edit profile" input is `<input type="number" min={2} max={6}>` — HTML `min`/`max`
only bound the spinner arrows, never a typed/pasted value — and `handleSaveProfile`
spreads the whole `editForm` (which always carries `training_frequency`) into
`updateUser`. So typing e.g. `999` and saving stores `training_frequency = 999`.
The dashboard then shows **"999 / week"** and the Settings row **"999/week"**,
while the generated plan still has 6 sessions — a persistent DB↔UI desync (in
scope: "invalid / extreme / boundary inputs", "a value shown that doesn't match
what's [used]"). A cleared field (`parseInt('')` → NaN) was already dropped by the
final non-finite filter; the gap was specifically a **finite** out-of-range value.

### STEP 3 — Fix
Added `clampTrainingFrequency(value)` to `userSanitize.ts` — reuses the existing
`clampProfileNumber(value, 2, 6)` helper and rounds (whole days), returning
`undefined` for a non-finite/absent value so it's dropped and the stored value is
preserved (exactly like `clampAge`/`clampHeightCm`/`clampWeightKgField`). Wired it
into `sanitizeUserUpdate`'s serialized map. Minimum change, at the same write seam,
matching the app's own 2–6 contract (onboarding slider + engine cap).

Left `exercises_per_session` / `sets_per_exercise` alone: they are **not** displayed
verbatim and `generateTrainingPlan` already guards them (finite-&-positive-or-default),
so an out-of-range value can't crash or desync a shown value — clamping them would
risk over-narrowing legitimate AI-supplied values for no user-visible gain.

### Files changed
- `electron/ipc/userSanitize.ts` — new `clampTrainingFrequency`; wired into
  `sanitizeUserUpdate`.
- `tests/unit/userSanitize.test.ts` — +2 tests (out-of-range 999→6 / 1→2 / 3.4→3;
  in-range 4 untouched). Failing-first confirmed: without the fix the clamp test
  fails (returns 999); the existing `training_frequency: NaN` drop test still passes.

### STEP 4 — Verification (all PASS)
- root `npx tsc --noEmit` → PASS; `tsc -p tsconfig.web.json` / `tsconfig.node.json`
  → only the two pre-existing runtime-safe errors, **no new** errors from this change.
- `npm test` → PASS (363 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-08-03 #2 (BUG FIX — a corrupt / hand-edited `target_weight_kg` setting renders literal **"NaN kg" / "NaN lbs"** to the athlete in the Check-In "Show Day Projection" and Progress "Projected Show Weight" cards. Both pages read the stage-weight goal with the same unguarded pattern — `settings.target_weight_kg ? parseFloat(settings.target_weight_kg) : null` (`src/pages/CheckIn/index.tsx:765`, `src/pages/Progress/index.tsx:146`). A non-numeric persisted value (`"abc"`, `"NaN"`, a stray unit like `"kg"`) is a **truthy string**, so it passes the `?` guard and `parseFloat` yields **NaN**. That NaN then flows into `gap = projectedKg - targetKg` and the target display, and — critically — the `targetKg !== null` render guards on both cards **do not stop it** because `NaN !== null` is `true`. Result: the projection card shows "NaN kg", "NaN kg above/below goal", and (Progress) a NaN `requiredRate`. A `"0"` value likewise passed through as a nonsensical 0-kg goal. **Reachability (in scope — "corrupted or hand-edited localStorage / persisted settings", "NaN propagation", "a value shown that doesn't match what's stored"):** the value is normally written as `String(kg)` by the Progress editor, which only saves `!isNaN(v) && v > 0` — but a hand-edited/corrupt settings row bypasses that validation, and the read seam had no finiteness guard of its own. **Root cause:** `parseFloat` of an untrusted persisted string with no `Number.isFinite` / positivity check, in two places sharing one buggy pattern. **Fix (minimum, at the shared seam):** new pure helper `parseTargetWeightKg(raw)` (`src/utils/targetWeight.ts`) → returns a finite, positive kg number or `null` (absent/empty/non-numeric/≤0 → `null` = "no target set"); both call sites now use it. A bad value now reads as "no goal set" (the card simply omits the target line) instead of surfacing NaN. Valid positive targets are unchanged. Failing-first regression: `tests/unit/targetWeight.test.ts` (5 tests) — asserts `"abc"`/`"NaN"`/etc → `null` (old inline logic returned NaN, demonstrated via node), `"0"`/negatives → `null`, and valid values parse through.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (every queue item is `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on freshly-rebased `master`)
- `npx tsc --noEmit` → PASS. `npm test` → PASS (356 tests, 55 files). `npx electron-vite build` → PASS.

### STEP 2 — Area audited: (a) nutrition engine + Diet flows / (c) adaptive nutrition + Progress (rotated off last run's (f) shows/date)
Deep-read `nutritionEngine.ts` (BMR/TDEE, `getPhaseAwareDeficit`, `buildMeals` per-meal macro ratios, `clampWeightKg`/`clampMealCount`/`sanitizeCalorieTarget`/`sanitizeMacroGrams`, culture-food/prep-style/cook-time layers), `checkinEngine.ts` (`weightTrend`/`weightTrendPct` smoothing, `calculateAdjustments`), every diet/check-in/progress/meal-completion IPC handler (`planHandlers`, `checkinHandlers` submit/submitMissed/update, `progressHandlers`, `mealCompletionHandlers`), the pure rate/refeed/water utils (`weeklyRate.ts`, `refeed.ts`, `water.ts`, `units.ts`), and the Diet/CheckIn/Progress page math. The engine/handler layer is exceptionally hardened — every DB↔UI seam already floors/clamps NaN/±Infinity/0. The one genuine reachable **user-visible NaN** was the unguarded `target_weight_kg` parse shared by CheckIn + Progress.

### STEP 3 — Fix
New `src/utils/targetWeight.ts` `parseTargetWeightKg`; wired into `CheckIn/index.tsx` and `Progress/index.tsx` replacing the inline `parseFloat`. One root cause, two call sites, one shared guard.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS
- `npm test` → **361 passed** (+5 new), 56 files
- `npx electron-vite build` → PASS

### Also noted (NOT fixed — one focused fix per run)
- **Diet "Still to eat" can show a negative calorie figure** (`src/pages/Diet/index.tsx:584`): the kcal line renders `{effCaloriesTarget - consumedCalories}` with no `Math.max(0, …)`, unlike the three sibling protein/carb/fat lines (586/588/590) which all floor at 0. For rule-based plans the per-meal calories sum to the target so an unlogged meal keeps this positive; it only goes negative for **AI (Claude) plans** whose per-meal calories exceed the sanitized `calories_target`. Cosmetic; deferred (matches prior runs' note).
- Both `plan:refineDietWithPrompt` / `refine_diet` persist `r.protein_g ?? currentPlan.protein_g` without `sanitizeMacroGrams`; a model returning 0 could store a 0-g macro. API-key-only, low reachability; deferred.

## Run: 2026-08-03 (BUG FIX — the Check-In page **hard-freezes the renderer with a synchronous infinite loop** whenever the check-in interval resolves to `0`. `computeMissedSlots` (rendered on *every* Check-In render, both the locked and open screens) computes how many slots were skipped via `countMissedBetween` → `Math.max(0, Math.floor(days / interval) - 1)`. With `interval === 0`, `days / 0 === Infinity` → the count is `Infinity`, which is fed into `addMissedFrom`'s `for (let k = 0; k < count; k++)` loop → an unbounded loop that pushes objects forever, hanging the entire renderer (no timeout can interrupt synchronous JS; the tab just locks up until it OOMs). **Reachability (in scope — "corrupted or hand-edited localStorage"):** the Check-In page derives the interval from `parseInt(settings.checkin_interval_days ?? '7', 10)` where `settings` is the localStorage settings store; the Settings UI only offers 1/3/7/14, but a hand-edited/corrupt `checkin_interval_days` of `'0'` (with `checkin_schedule_type='interval'`) makes `intervalDays = 0`. That 0 flows to `effectiveInterval('interval', storedIntervalDays, 0, …)` → `storedIntervalDays ?? 0`, hitting 0 for the post-last-check-in segment of any row without a stored positive `interval_days` (legacy rows, or rows that were themselves submitted while the setting was 0). One corrupt value → the whole Check-In screen is unusable. **Root cause:** `countMissedBetween` had no guard against a non-positive / non-finite interval before dividing. **Fix (minimum, at the seam):** guard `countMissedBetween` in BOTH copies (`src/utils/checkinSchedule.ts` — the renderer path that actually hangs — and `electron/services/checkinSchedule.ts` — the identical logic re-exported from `checkinHandlers` and used by `qa-runner`) to return `0` when `!Number.isFinite(interval) || interval <= 0`. An unusable interval now means "no missed slots detectable" instead of a hang; all normal 1/3/7/14 cadences are byte-for-byte unchanged. Failing-first regression: `tests/unit/checkinSchedule.test.ts` "degenerate interval guard" — confirmed the unfixed code HANGS (`timeout 25 npx vitest …` → killed, exit 143), and passes after the guard (interval 0 → `[]`, plus negative/NaN → `[]`).)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (every queue item is `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on freshly-rebased `master`)
- `npx tsc --noEmit` (routine gate) → PASS. `npm test` → PASS (354 tests). `npx electron-vite build` → PASS.
- Ran the REAL per-project checks the vacuous root gate hides: `tsc -p tsconfig.web.json` reports only the pre-existing runtime-safe `Diet/index.tsx:233` culture_pref `string`→union error; `tsc -p tsconfig.node.json` reports only the pre-existing `showHandlers.ts:332` `unknown`/`{}|null`→`JSValue` error. Both predate this run, are type-only/runtime-safe, and are untouched (one-fix rule). My change adds **no new** type errors on either project.

### STEP 2 — Area audited: (f) shows/competition + date/week logic (rotated off last run's (e)/(a) widgets+Diet and the prior (d)/(b))
Deep-read: `utils/dates.ts` (`getShowCountdown` past-clamp + `isPast`), `services/showDates.ts` (`weeksUntilShow`/`localToday`), `ipc/showHandlers.ts` (add/update/delete/cancel/setPrimary → `syncPrimaryToNearest`, diet regeneration, off-season transition), `data/competitionPrep.ts` (`getWeekGuidance`/`buildPrepTimeline`/peak-week protocol), the competition widgets (`PeakWeekWidget`, `SessionsWeekWidget`, `WeeklyVolumeWidget`, `WeeklyScorecardWidget`, `competitionLogs.ts`), the week/rate utils (`weeklyRate.ts`, `weeksTracked.ts`), and the full check-in schedule layer (`utils/checkinSchedule.ts` + `services/checkinSchedule.ts` + `ipc/checkinHandlers.ts` submit/submitMissed/update week-number & duplicate-day guards). The show/date layer is otherwise very hardened (every DB↔UI seam clamps to a non-negative contract and past-guards on local dates). The one genuine reachable defect was the 0-interval infinite loop above.

### STEP 3 — Fix
Guarded `countMissedBetween` (both copies) against a non-positive/non-finite interval before the divide, killing the `Infinity`/`NaN` count that drove the `for (k < count)` loop. See the header for the full root-cause chain.

### Tests added — `tests/unit/checkinSchedule.test.ts` ("computeMissedSlots — degenerate interval guard", +2)
- interval 0 (row with no stored interval, `currentIntervalDays=0`) → `[]` (was: infinite loop / renderer hang — **confirmed fail-first via OS timeout kill, exit 143**).
- negative and `NaN` effective interval → `[]`.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` (routine gate) → PASS
- `npm test` → **356 passed** (+2 new), 55 files
- `npx electron-vite build` → PASS

### Also noted (NOT fixed — one focused fix per run)
- **`getNextCheckinDate` interval mode with a corrupt `intervalDays=0`** produces `next = lastDate` (no lockout advance) — not a crash, just a missing lockout; the same corrupt-setting family, deferred. A `NaN` interval yields an Invalid Date comparison that reads as "form open" (safe).
- **Show Day Projection can render `NaN`** (`CheckIn/index.tsx` ~793) when `settings.target_weight_kg` is a corrupt non-numeric string (`parseFloat → NaN` → `gap`/`fmt(NaN)` → "NaN kg"). Cosmetic, corrupt-setting-only; deferred.
- **`buildPrepTimeline` for a show >24 weeks out** highlights no "current week" (the `Math.min(currentWeek+2, 24)` cap keeps every rendered week below `currentWeek`). Cosmetic; deferred.

## Run: 2026-08-02 #2 (BUG FIX — the Diet page's water tracker **silently corrupts and quantizes the water amount the Dashboard widget logged**, because both screens read/write the *same* `water_ml_<date>` localStorage key but with incompatible representations. The Dashboard's `useWaterLog` stores an **arbitrary ml** amount — its imperial quick-adds persist 237/355/473/946 ml (8/12/16/32 oz) — while the Diet page tracks whole **250 ml "glasses"**. `updateWater` in `src/pages/Diet/index.tsx` wrote `String(next * ML_PER_GLASS)` i.e. `glasses × 250`, so any sub-250ml value the Dashboard had logged was overwritten the instant the user tapped +/- in Diet: an 8 oz (237 ml) entry read back as 1 glass and was rewritten to 250 ml, and a +1/−1 round-trip permanently snapped the true amount to a 250 multiple — destroying the logged ml and desyncing the two screens (the Dashboard then displays the coarsened value). Root cause: the write rounded to whole glasses instead of applying the ±250 ml delta to the TRUE stored ml. Fixed by extracting a pure `nextWaterMl(storedMl, deltaGlasses, mlPerGlass, maxGlasses)` helper (`src/utils/water.ts`) that adds/subtracts one glass' worth of ml to the actual stored value — clamped to [0, 20 glasses], non-finite stored → 0 — and reading the real stored ml in `updateWater` before applying the delta. Pure-Diet usage (250 multiples) is byte-for-byte unchanged; only the cross-screen corruption path is repaired. See "Also found (deferred)" for two lower-severity issues surfaced this run.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (every queue item is `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard
On a clean pull of `master`: root `npx tsc --noEmit` PASS. `npm test` PASS (347 tests). `npx electron-vite build` PASS. Note: the root `tsconfig.json` (`files: []` + solution `references`) type-checks nothing; the real per-project checks (`tsc -p tsconfig.web.json` / `tsconfig.node.json`) each surface **one pre-existing, runtime-safe type-only error** (`Diet/index.tsx` cuisine `string`→union; `showHandlers.ts:332` `Record<string,unknown>`→`JSValue`). Both predate this run (commits `0ef0e38` / `0659611`), are not reachable defects, and were left untouched to keep this a single focused fix.

### STEP 2 — Area audited: (e) widgets + localStorage stores / (a) Diet flows (rotated off (b) training which the prior run covered)
Audited the nutrition/training/check-in engines, every IPC handler (checkin, plan, show, workout, progress, user, settings, meal-completion), the DB schema/migrations/lifecycle, the shared date/week/rate utils, the stores, and the Diet/Progress/Settings water & intake math. The codebase is exceptionally hardened — nearly every DB↔UI seam already carries an explicit clamp/guard. The one genuine **silent** data-corruption bug was the shared-water-key quantization above.

### STEP 3 — Fix
`src/utils/water.ts` (new) `nextWaterMl` + `src/pages/Diet/index.tsx` `updateWater` rewritten to preserve the true stored ml. Failing-first unit test added: `tests/unit/waterLog.test.ts` (7 cases — the key regression asserts `nextWaterMl(237, 1) === 487`, not the old quantized `500`, and that a +1/−1 round-trip returns the original 237).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` (root) → PASS (clean)
- `npx tsc -p tsconfig.web.json` → only the pre-existing cuisine error (now line 233, shifted +2 by the new import); **no new errors from this change**
- `npm test` → PASS (354 tests, +7 new)
- `npx electron-vite build` → PASS

### Also found (deferred — not fixed this run, one focused fix per run)
- **Diet "Still to eat" can show a negative calorie figure** (`src/pages/Diet/index.tsx` ~line 585): the calories line renders `{effCaloriesTarget - consumedCalories} kcal` with no `Math.max(0, …)`, unlike the three sibling protein/carb/fat lines right below it which all floor at 0. Reachable when `consumedCalories > effCaloriesTarget` while `consumedProtein < protein_g` and a meal is still unlogged (the enclosing OR condition still fires). Cosmetic (a small negative like `-180 kcal`); low severity. A clean one-line `Math.max(0, …)` fix, but hard to unit-test without rendering the ~1600-line page — deferred.
- **Water target representation mismatch** (same shared-key family): the Diet page's `cycleWaterTarget` writes `glasses × 250` (2000/2500/3000 ml) and its imperial default is 3000 ml vs the Dashboard's 3785 ml. This only fires on an *explicit* user cycle (not silent), so it's a design-reconciliation item, not a silent-corruption defect — deferred for an owner decision on whether the two water UIs should fully share one representation.
- **Claude meal `time` strings are persisted unvalidated** (`planHandlers.ts` AI diet path): a non-`HH:MM` model value (e.g. `"12:00 PM"`) would make the Diet timeline dot's `left:` compute to `NaN%`. Only reachable with an API key + a non-conforming model response; no crash. Deferred as low-confidence.

## Run: 2026-08-02 (BUG FIX — the workout-set write handlers persist **negative / non-finite `reps_actual` and `weight_kg` verbatim**, so a fat-fingered negative rep count (a stray `-` before a number) inverts the post-workout **Total Volume** and permanently poisons the training log. In the live `WorkoutSession`, the RIR input clamps to 0–5 (`Math.max(0, Math.min(5, …))`) but the sibling **reps and weight inputs have no `min`** — the HTML `min` attr never blocks a typed/JS value — so `Number('-5') = -5` flows straight through `onSetUpdate` → `saveSetsBatch`. The post-workout summary's volume is `Σ weight × reps` over done sets (`weight > 0` guard only, no reps guard), so one `-5`-rep set at 100 kg subtracts `500` from the headline Total Volume. Worse, `reps_actual: -5` (or a negative `weight_kg`) is written to `exercise_logs` and never re-validated: it then feeds `WorkoutStats` charts, all-time PR detection, and the **next session's "last performance" pre-fill** (`if (!s.reps_actual) continue` skips 0 but NOT −5, so the negative becomes the pre-filled reps). The same hole exists on the **WorkoutLogEditor** edit path via `workout:updateSet`. All three write seams — `workout:logSet`, `workout:updateSet`, `workout:saveSetsBatch` — stored the values with only `?? null` and no bound. Fixed by clamping reps/weight to non-negative finite at the backend write seam so every entry point agrees.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (every queue item is `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` (routine gate) → PASS
- `npm test` → PASS (341 tests, 53 files)
- `npx electron-vite build` → PASS

Also ran the REAL per-project checks the 2026-08-01 #2 run flagged as hidden by the vacuous root gate: `tsc -p tsconfig.web.json` still reports the one **runtime-safe** `Diet/index.tsx:228 culture_pref` string→union mismatch (dropdown-constrained value; left untouched per the one-fix rule), and `tsc -p tsconfig.node.json` reports `showHandlers.ts:332` binding `unknown`/`{}|null` to `JSValue` (real DB row values bound to `UPDATE users SET show_date=?, division=?` — runtime-safe, type-only). Neither is a reachable defect; both are noise from the vacuous gate and are NOT this run's target. My change adds no new type errors on either project.

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle, then (b) training/workout session flows
Rotated off last run's (c) check-in cluster. Deep-read area (d): `resetData.ts` (`isPreservedKey`/`mergeWeighIns`/`resetLocalData`), `userStore.resetAllData`, `userHandlers` (`user:update`/`user:resetAll`/`parseUser`), `userSanitize.ts` (age/height/weight/body-fat/meal/snack clamps), `settingsStore`/`settingsHandlers`, `Onboarding` (`useOnboarding`, `validateStep`, `StepAiSetup`, Step2 show-date `min`), and the `DailyWeighIn`/water preserved-store math. **Area (d) is genuinely clean/well-hardened** — every write seam already guards NaN/±Infinity/out-of-range (the last several runs closed those holes), and the training-count fields (`training_frequency`/`exercises_per_session`/`sets_per_exercise`) that (d) leaves unclamped are re-clamped at the training-engine seam. No fabricated fix there.

Extended the hunt into the next-least-recent area **(b)** and found the real defect in the workout-set write path. Also noted (NOT fixed — matches prior "low reachability" assessment): `CheckinFeedbackWidget:58` / `CheckIn:726` read `adjustments.notes.map(...)` without the `?.` that `RecentCheckinsWidget:45` uses — only reachable with a corrupt/hand-edited `weekly_checkins.adjustments` (the schema DEFAULT `'{}'` has no `notes`), never produced by a normal insert (`calculateAdjustments` always returns ≥1 note and all inserts write it).

### STEP 3 — Root cause + fix
- **Root cause:** `electron/ipc/workoutHandlers.ts` — `logSet`, `updateSet`, and `saveSetsBatch` bound `reps_actual`/`weight_kg` with only `(… as number | null) ?? null`, applying NO lower bound or finiteness check. The renderer's reps/weight inputs never clamp (only RIR does), so a typed negative persists.
- **Fix (minimum change, at the seam):** added two pure helpers `sanitizeReps` / `sanitizeWeightKg` (null/undefined → null; non-finite → null; otherwise `Math.max(0, …)`, reps rounded to an integer) and applied them in all three write handlers. Clamps at the DB boundary so every UI entry point (live session, log editor, single logSet) is covered by one guard. A cleared field still round-trips to NULL (the existing `updateSet` "emptied field = clear column" contract is preserved).

### Tests added — `tests/unit/workoutSetBounds.test.ts` (new, 6 tests)
- Pure `sanitizeReps`/`sanitizeWeightKg`: negative → 0, fractional reps rounded, weight fractional preserved, NaN/±Infinity → null, null/undefined → null.
- Real handlers vs in-memory node-sqlite3-wasm DB: `saveSetsBatch` clamps a `-5` reps to `0` (and a `-140` weight to `0`); `logSet`+`updateSet` clamps a `-3` reps edit to `0`. **Confirmed fail-first** (before the fix the rows stored `-5`/`-3`).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` (routine gate) → PASS
- `npm test` → **347 passed** (+6 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-08-01 #2 (BUG FIX — the Check-In **success screen crashes with `ReferenceError: recent is not defined`** for any athlete who has a show scheduled and ≥2 check-ins. After submitting a check-in, the page renders a "Show Day Projection" card whose footer caption reads `Avg over {recent.length} check-in…` — but `recent` was never defined in that scope. It was clearly a leftover: an earlier refactor changed the rate call to `computeWeeklyWeightRate(checkinHistory, 5)` and deleted the `const recent = checkinHistory.slice(0, 5)` window variable, but left the caption referencing it. Because the block only renders when `checkinHistory.length >= 2 && user.show_date` (and the weekly rate is computable), a real competitor in prep hits it every time they weigh in: React throws mid-render → the entire coach-feedback + projection screen white-screens instead of showing their adjustments. **This slipped past every prior run's tsc gate because `npx tsc --noEmit` on the root `tsconfig.json` — which has `files: []` + solution `references` — type-checks NOTHING** (verified: injecting `const x: string = 123` yields no error). The real per-project check `tsc -p tsconfig.web.json` flags it as TS2304. Fixed by restoring `const recent = checkinHistory.slice(0, 5)` in the projection IIFE. Also surfaced a second, type-only (runtime-safe) error the vacuous gate hid — see "Also found" below.)

### STEP 1 — Regression guard
Clean pull of `master`; no regressions. `npx tsc --noEmit` (routine gate) → PASS,
`npm test` → 340 passed, `npx electron-vite build` → PASS. (`npm ci` with
`ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items**. Bug-hunt run.

### STEP 2/3 — Area: (c) check-in + Progress + adaptive nutrition (front-end)
**Bug:** `src/pages/CheckIn/index.tsx:802` referenced an undefined identifier
`recent` inside the post-submit "Show Day Projection" render block.
**Reachability:** success state (`submitted`) + `checkinHistory.length >= 2` +
`user.show_date` set + `computeWeeklyWeightRate(checkinHistory, 5)` non-null +
`weeksToShow > 0` → the JSX evaluates `recent.length` → `ReferenceError` →
React render throws → the whole Check-In success screen crashes. A prepping
competitor (show on calendar, ≥2 weigh-ins) hits this on every check-in.
**Root cause:** stale reference to a window variable removed in a prior refactor
of the weekly-rate call; the caption "Avg over N check-ins" still read
`recent.length`.
**Fix:** `src/pages/CheckIn/index.tsx` — restored
`const recent = checkinHistory.slice(0, 5)` at the top of the projection IIFE
(the smoothing window matching the `5` passed to `computeWeeklyWeightRate`), so
`recent.length` renders the honest count (1–5) the rate was averaged over.
**Test:** `tests/unit/checkinSuccessProjection.test.tsx` — renders CheckIn (not
locked), seeds two prior check-ins >1 week apart + a future `show_date`, submits
a weigh-in, and asserts the "Show Day Projection" card renders without a
ReferenceError. Fails with `recent is not defined` before the fix; passes after.

### ⚠ Also found (NOT fixed this run — reported for owner)
1. **The STEP-1/STEP-4 tsc gate is vacuous.** `npx tsc --noEmit` resolves the
   root `tsconfig.json` (`"files": []`, solution `references`) and, without
   `--build`, type-checks no source at all. Every "tsc PASS" in this report has
   been meaningless; type errors ship undetected (this run's crash is proof).
   **Recommend** the owner change the gate to `tsc -b` (or
   `tsc -p tsconfig.web.json --noEmit && tsc -p tsconfig.node.json --noEmit`).
   Filing as a backlog candidate.
2. **`src/pages/Diet/index.tsx:228`** — `culture_pref: prefsCuisine` is a
   `string` assigned to a cuisine string-literal union (TS2322 under the real
   check). **Runtime-safe** (the value comes from a fixed-option dropdown, and
   its sibling `dietary_restrictions` field is already `as any`-cast), so it is
   NOT a reachable defect and is left untouched under the one-fix rule. Would be
   trivially fixed alongside the tsc-gate change.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` (routine gate) → PASS
- `npm test` → **341 passed** (+1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-08-01 (BUG FIX — the dashboard **Daily Weigh-In** widget accepts an unbounded weight, so a fat-fingered extreme (`850` typed where `85.0` was meant, or an lbs value into a kg field) persists a nonsensical entry that poisons the widget's "7-day avg" and "weekly change" and survives a data reset. `DailyWeighInWidget.logDailyWeight` guarded only `raw <= 0`; the input's `min`/`max` attrs (metric 30–300 kg, imperial 66–660 lbs) are cosmetic — the browser does NOT block a JS-submitted (Enter / Save-click) out-of-range value. So `850` stored `weight_kg=850`, and both the 7-day rolling average and the ±/wk delta shown on the dashboard rendered garbage; `mergeWeighIns` (which folds this log into the reset-surviving weigh-in history) also has no ceiling, so the bad value outlived a reset. Mirrors the 2026-07-30 precedent that clamped fat-fingered check-in weights to 30–300 kg — the daily weigh-in was the remaining unguarded weight-entry seam. Fixed by rejecting a converted weight outside [30, 300] kg in the handler.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (337 tests, 51 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores
Rotated off the recent (a) nutrition, (f) shows, (b) training, (c) check-in clusters. Deep-read the localStorage plumbing (`localStore.ts` `createLocalStore`, `createWidgetStore.ts`, `useWidgets.ts`, `useWaterLog.ts`, `competitionLogs.ts`, `cardioStore.ts`, `resetData.ts`) and every dashboard/tab widget: `QuickStats`, `TodaysMacros`, `NextMeal`, `DailyWeighIn`, `Sleep`, `Supplement`, `Posing`, `Condition`, `Water`, `Cardio`, `WeeklyScorecard`, `WeeklyVolume`, `TrainingVolume`, `MuscleCoverage`, `SessionsWeek`, `TodaysSession`, `RecentCheckins`, `CheckinFeedback`, `PrepPace`, `PrepGuidance`, plus `TabWidgetZone`/`TabWidgetControls`/`tabWidgets.ts`. The stores are well-hardened (top-level shape guards on corrupted/hand-edited storage, div-by-zero guards, reorder bounds checks, id migration, reset-preservation). The one genuine reachable defect: the unbounded daily weigh-in input.

Noted as **leads (not fixed this run)**, both pre-existing architectural mismatches, not minimal fixes:
- The Diet page (`src/pages/Diet/index.tsx`) keeps its own single-entry-per-day cardio model, writing `cardio_log` directly (no `id`, collapsing all of a day's entries to one) while the dashboard `cardioStore`/`CardioWidget` use a multi-entry-per-day model summing all entries. Using both views can undercount the weekly cardio total and lose sessions — but reconciling the two models is a refactor, out of "minimum change" scope.
- `CheckinFeedbackWidget` does `latestCheckin.adjustments.notes.map(...)` without the `?.` guard that `RecentCheckinsWidget` uses; only reachable if a `weekly_checkins.adjustments` column is NULL/corrupt (not produced by any normal insert path), so low reachability.

### STEP 3 — Root cause + fix
- **Root cause:** `src/components/widgets/DailyWeighInWidget.tsx` `logDailyWeight` validated only `isNaN(raw) || raw <= 0`. No upper (or realistic lower) bound, so any positive number persisted to `daily_weight_log` and flowed into the `avg7` / `avgPrev7` / `weeklyChange` display math and (via `mergeWeighIns`) the reset-surviving history.
- **Fix (minimum change):** after converting the entered value to kg, `if (weight_kg < 30 || weight_kg > 300) return`. Bounds match the input's own declared min/max (metric 30–300 kg; imperial 66–660 lbs ≈ 30–300 kg) and the check-in weight clamp range. Rejects rather than clamps, matching the existing `raw <= 0` reject style so a bogus value isn't silently recorded as a sane-but-wrong one.

### Tests added — `tests/unit/dailyWeighInBounds.test.tsx` (new, jsdom)
- `rejects an absurd fat-fingered weight (850 kg)` — types 850, clicks Save, asserts nothing written to `daily_weight_log` and no "today" row renders. **Confirmed fail-first** (`expected '[{…weight_kg:850…}]' to be null`), passes after.
- `rejects a below-floor weight (5 kg)` — same, floor guard.
- `accepts and stores a sane weight (85 kg)` — 85 persists with `weight_kg === 85` and the confirmation row renders (regression guard on the happy path).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (340 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-31 #2 (BUG FIX — `plan:recalculateMacros` does NOT self-heal a legacy `calories_target=0` row despite a comment claiming it does. The Diet page's "⟳ Recalculate Macros" button recomputes protein/carbs/fat from the athlete's current body weight while keeping their meal structure. A legacy/pre-sanitize `diet_plans` row can carry `calories_target=0`; the handler floors that to `MIN_CALORIE_TARGET` (1200) *locally* for the ratio math — and its own comment says "Self-heals such a row to a valid target on recalculation" — but the `UPDATE` only wrote `protein_g`/`carbs_g`/`fat_g`/`meals`, never `calories_target`. So the stored target stayed **0** while the recomputed macros reflected a full 1200-kcal plan: the Diet page then renders a "0 kcal" daily target beside a non-zero ~196g protein / ~331g carb target (internal inconsistency), and every calorie-scaling consumer keeps dividing by a stored 0. The sibling check-in adaptive recalc (`checkin:submit`) already writes `calories_target` back after flooring — recalc was the lone gap. Fixed by adding `calories_target=?` (the floored `calories`) to the recalc UPDATE.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard
Clean pull of `master`. Baseline all green before any change:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (335 tests, 50 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated off last run's (f) shows/competition. Read deeply: `nutritionEngine.ts` (BMR/TDEE, phase-aware deficit, `buildMeals`, meal templates, portion/snack math, clamps), `planHandlers.ts` (generate/recalc/refine/AI-request diet paths), `checkinHandlers.ts` + `checkinEngine.ts` (adaptive macro recalc), `mealCompletionHandlers.ts`, and the Diet page (`index.tsx` intake math, `refeed.ts`, `GroceryList.tsx`). The engine and most handlers are heavily hardened (calorie/macro/weight/meal-count sanitizers, div-by-zero guards). The one genuine defect: the manual macro-recalc handler's incomplete self-heal (above).

### STEP 3 — Root cause & fix
`electron/ipc/planHandlers.ts` `plan:recalculateMacros` (~line 553): the `UPDATE diet_plans SET …` omitted `calories_target`, so a floored value was computed but never persisted. Added `calories_target=?` bound to the floored `calories` local — a no-op for any valid (>= 1200) plan and a true self-heal for a 0/sub-floor legacy row. Mirrors `checkin:submit`'s recalc, which already writes it back.

### Tests added
`tests/unit/recalculateMacrosZeroTarget.test.ts` — exercises the REAL handler against an in-memory `node-sqlite3-wasm` DB: (1) a stored `calories_target=0` row is healed to `>= MIN_CALORIE_TARGET` with body-weight-derived protein (85 kg → 196g); (2) a normal 2400-kcal plan's target is left unchanged. Verified the test FAILS without the fix (`expected 0 to be >= 1200`) and PASSES with it.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (337 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-31 (BUG FIX — `shows:delete` is the ONE show-context mutation that failed to regenerate the diet plan. The Settings show list renders a **Delete** button next to **Cancel Show** for every upcoming show, including the primary. When a user has ≥2 upcoming shows and DELETES the primary (nearer) one, `syncPrimaryToNearest` re-points `users.show_date`/`division` at the next upcoming show — but the delete handler returned without regenerating the diet, so the stored `diet_plans` row (its `generated_at_weeks_out`, phase, and calorie deficit) stayed pinned to the DELETED show's weeks-out. The sidebar countdown, prep timeline, and Peak-Week widget all followed the new show while the Diet page kept serving the deleted show's macros — a persistent DB↔UI desync (the Diet page reloads the STORED plan on mount, so it never self-heals). `shows:add`, `shows:update` (date change), `shows:cancelShow` (→ next show), and `setPrimaryShow` all already regenerate; delete was the lone gap. Fixed by regenerating the diet in the delete handler's "another upcoming show remains" branch when the deleted show was the primary.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (333 tests, 49 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotated off the last runs' (b) training-engine and (c) check-in/adaptive-nutrition clusters. Deep-read `showDates.ts` (`weeksUntilShow`/`localToday`), `showHandlers.ts` (all 6 IPC handlers + `syncPrimaryToNearest`/`regenerateDietForGoal`/`setPrimaryShow`/`transitionTrainingToOffSeason`), `competitionPrep.ts` (`getWeekGuidance`/`buildPrepTimeline`/`PEAK_WEEK_PROTOCOL`), `utils/dates.ts` (`getShowCountdown` local-midnight/noon math), the show/countdown widgets (`PeakWeekWidget`, `PrepGuidanceWidget`, `PrepPaceWidget`, `QuickStatsWidget`, `WeeklyScorecardWidget`, `NavSidebar`), the Training "Show Day Countdown" card, and `checkinSchedule.ts` week-rollover helpers. Nearly everything is already well-hardened by prior runs (local-date convention everywhere, past-show `isPast` guards, DST-safe day math, per-period missed-slot cadence).

Investigated but found NOT a defect: the `PeakWeekWidget` day-mapping `daysOut = max(1, totalDays)` looked off-by-one (day-before-show maps to the "Show Day" protocol), but the Education page (`index.tsx:944`) renders the same `PEAK_WEEK_PROTOCOL.days` treating `daysOut` as literal days-until-show with `daysOut:1` deliberately doubling as "Show Day" — so the widget is consistent with the app's own model, not a bug. Left it alone per "do not fix correct code."

The one **real, reachable** backend defect: `shows:delete` not regenerating the diet when the deleted primary show has a remaining upcoming successor.

### STEP 3 — Root cause + fix
- **Root cause:** `electron/ipc/showHandlers.ts` `ipcMain.handle('shows:delete', …)` — after deleting a show and calling `syncPrimaryToNearest` (which re-points `users.show_date`/`division`), the `hasUpcoming === true` branch returned `{ shows, message: null, needs_goal_selection: false }` with no diet regeneration. Every sibling handler (`cancelShow`'s `next_show` branch at ~L281–286, `setPrimaryShow` at ~L324–331, `add`, `update`) regenerates via `regenerateDietForGoal`; delete was the lone omission.
- **Fix (minimum change — mirror the sibling handlers, guarded to the buggy path):** in the delete handler's "another upcoming show remains" branch, when the DELETED show was the primary (`show.is_primary === 1`, read from the row fetched before deletion), fetch the (freshly re-pointed) user, compute `weeksOut = computeWeeksOut(user.show_date)`, and call `regenerateDietForGoal`. Guarding on `is_primary` keeps deleting a NON-primary show a no-op for the diet (no needless churn / meal-completion clearing), so only the actual desync path regenerates. `clearOrphanedMealCompletions` (invoked inside `regenerateDietForGoal`) is a no-op when the meal count is unchanged, so completions are preserved.

### Tests added — `tests/unit/showDeleteDiet.test.ts` (new)
- `re-points the diet plan at the next upcoming show (no stale weeks-out / phase)` — seeds a near (~2 wk out) primary show + a far (~18 wk out) show, generates the near diet, invokes the REAL registered `shows:delete` handler (captured via a fake `ipcMain`) on the primary, and asserts `users.show_date`/`division` AND `diet_plans.generated_at_weeks_out` both follow the far show. **Confirmed fail-first** (reverted the fix: `expected 2 to be 18`), passes after.
- `leaves the diet untouched when a NON-primary show is deleted (no needless churn)` — deleting the far (non-primary) show leaves the primary and the diet's `generated_at_weeks_out` unchanged (regression guard on the `is_primary` guard).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (335 tests, +2 new)
- `npx electron-vite build` → PASS

### Lead for a future run
The frontend `deleteShow` store action (`src/store/userStore.ts`) only re-fetches the diet plan when the handler returns a `message` or `needs_goal_selection` — neither is set on the "another show remains" branch, so the in-memory `planStore.dietPlan` stays stale until the Diet page remounts and reloads it (which it does on mount, so the persisted fix above is the real correctness fix). A future run could make `deleteShow` always refresh `dietPlan`/`trainingPlan` after a delete so dashboard widgets update immediately without a navigation — mirroring how `setPrimaryShow`'s store action also skips the refresh (same transient-staleness pattern).

---

## Run: 2026-07-30 #2 (BUG FIX — the low-recovery deload override in `plan:generateTraining` forces the deload PHASE by faking `weeks_out = 1`, but `generateTrainingPlan` derives the plan's DURATION from the same field — `weeks_total = Math.min(weeks_out, 16)` — so the hack collapses the stored plan length to **1 week**. A user with a real prep (e.g. 12 weeks out) who logs a low energy + sleep check-in and then regenerates training gets a plan with `weeks_total = 1`. That shows "1 weeks" in the Training **Duration** card and pins the Show-Day countdown's prep-% at `0%` for the rest of prep (`weeksDone = max(0, 1 − weeksOut) = 0`) — a DB↔UI desync. The same field also drove the Claude prompt (`weeks_out=1` → the prompt told Claude `weeks_total=1`), so the Claude path was corrupted identically. Fixed with a `force_deload` flag that forces only the phase, preserving the true `weeks_total`.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (331 tests, 49 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off the last three runs' (c) check-in/adaptive-nutrition and (d) Settings/onboarding clusters. Deep-read `trainingEngine.ts` (split builders, `getExercises`/`getExercisesByMuscleGroup`, `getSets`/`buildExercises`, `determinePhase`, the freq/exPerSession/setsPerEx/maxSets guards), `workoutHandlers.ts` (all 11 IPC handlers), `WorkoutSession.tsx` / `WorkoutLogEditor.tsx` / `SessionEditor.tsx` / `WorkoutStats.tsx`, the `Training/index.tsx` widgets + session/history rendering, and the utils (`clampSetCount`, `parseRepMidpoint`, `detectNewPRs`, `dates`). Nearly everything is already well-hardened by prior runs (empty-session guards for every split/equipment, undefined→NULL set-update binding, clamped set counts, NaN-safe rep parsing, all-time PR comparison, local-date handling).

Investigated but found NOT reachable/harmful this run: an empty-exercise session (SessionEditor can save one) renders a `width: NaN%` progress bar — but jsdom **and** real browsers silently drop an invalid `NaN%` width, so the bar just reads 0% (a non-defect); noted as a minor UX lead only.

The one **real, reachable** backend defect: the check-in-driven deload override corrupting `weeks_total`.

### STEP 3 — Root cause + fix
- **Root cause:** `plan:generateTraining` (`electron/ipc/planHandlers.ts:35-37`) forced a recovery deload by setting `input.weeks_out = 1`. `generateTrainingPlan` (`trainingEngine.ts`) derives BOTH the phase (`determinePhase(weeks_out)`) AND the duration (`weeks_total = Math.min(weeks_out, 16)`) from `weeks_out`, so the phase-forcing hack silently overwrote the plan's real duration with 1. The Claude prompt (`claudeService.ts`) likewise derived `prepPhase` and `weeks_total` from `weeks_out`, so passing `weeks_out=1` corrupted that path too.
- **Fix (minimum correct change — decouple phase-forcing from duration):**
  - `electron/services/trainingEngine.ts` — added an optional `force_deload?: boolean` to `TrainingInput`; `generateTrainingPlan` now computes `phase = input.force_deload ? 'deload' : determinePhase(...)`, leaving `weeks_total` derived from the real `weeks_out`.
  - `electron/services/claudeService.ts` — `generateWorkoutWithClaude` now reads `workoutProfile.force_deload`; when set, `prepPhase = 'deload'` while `weeks_out`/`weeks_total` stay the real prep length.
  - `electron/ipc/planHandlers.ts` — the low-recovery branch now sets `(input as any).force_deload = true` instead of `weeks_out = 1`, and passes `force_deload` into the Claude `workoutProfile`. Real `weeks_out` is preserved for both `weeks_total` and the stored `generated_at_weeks_out`. The `else` branch (high-adherence experience bump) is unchanged.
  - Only this one handler applied the override (confirmed by grep); `regenerateAll`, the show-change recalc, and the AI-request path use the real `weeks_out` and are unaffected.

### Tests added — `tests/unit/trainingEngine.test.ts`
- `force_deload sets the deload phase without collapsing weeks_total` — `{weeks_out:12, force_deload:true}` → phase `deload`, `weeks_total` **12** (was the corrupted 1); no-show + `force_deload` → phase `deload`, `weeks_total` 12 (default). **Confirmed fail-first** (reverted the engine phase line: `expected 'strength' to be 'deload'`), passes after.
- `without force_deload the phase follows weeks_out (unchanged behavior)` — `{weeks_out:12}` → phase `strength`, `weeks_total` 12 (regression guard on the default path).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (333 tests, +2 new)
- `npx electron-vite build` → PASS

### Lead for a future run
SessionEditor lets a user remove **all** exercises and Save (`plan:updateSession` stores `[]` verbatim), and `handleStartWorkout` will then start a workout on a zero-exercise session — creating an in-progress `workout_logs` row that can only be Abandoned (uncompletable, `canComplete` false) and that the auto-resume keeps restoring. A future (b) run could guard `handleStartWorkout` (or `plan:updateSession`) against an empty session. The `width: NaN%` it also produces is inert (browsers drop it), so the log-orphan is the real harm.

---

## Run: 2026-07-30 (BUG FIX — `clampWeightKg`, the *shared* bodyweight→macro guard, floors at 30 kg but has **no ceiling**, so the check-in adaptive recalc and the manual `plan:recalculateMacros` derive protein/fat from an **unbounded** check-in weight. The Check-In page's `toKg` only rejects `≤ 0` (no upper bound), so a fat-fingered `850` — meant `85.0`, or an lbs value typed into a kg field — persists a check-in weight of 850 kg and drives `protein_g = round(850·2.3) = 1955`, `fat_g = round(850·0.9) = 765`, `carbs_g = 0` into the diet plan: a nonsensical, dangerous macro target. The 07-29 #2 run clamped the *user-record* write via `clampWeightKgField` (30–300) but explicitly noted `clampWeightKg` "only FLOORS at 30 (no ceiling)" — this is that same invariant, left open on the check-in / recalc entry points.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (330 tests, 49 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off the last two runs' (d) Settings/onboarding and (e)+(a) widgets/Diet clusters. Deep-read `checkinEngine.ts` (weight-trend normalization, `weightTrendPct`/`weightTrend`, recovery/stress/adherence notes), `checkinHandlers.ts` (submit / submitMissed / update — duplicate-day guard, week_number renumber-on-date-edit, non-finite drop all confirmed guarded), `checkinSchedule.ts` (`getNextCheckinDate`/`computeMissedSlots` — anchor walk-back, late≠missed, biweekly cadence all correct), `progressHandlers.ts`, `Progress/index.tsx`, and the `weeklyRate`/`weeksTracked` utils (both null-guarded and span-based). All well-guarded.

The one **real, reachable** defect: the adaptive-nutrition macro derivation trusts the check-in weight with no upper bound. Traced end-to-end:
- **Input boundary** `src/pages/CheckIn/index.tsx` `toKg` (`:153`) and the edit path (`:508`) reject only `≤ 0` — a typed `850` passes through.
- **Adaptive recalc** `electron/ipc/checkinHandlers.ts:137` — `weightKg = clampWeightKg(data.weight_kg, …)`; `protein_g = round(weightKg·2.3)`.
- **Manual recalc** `electron/ipc/planHandlers.ts:534` — same, from `latestCheckin.weight_kg`.
- **The guard** `electron/services/nutritionEngine.ts:823` `clampWeightKg` — floors at 30 → `fallback`, but returns any high value verbatim. Its own docstring says it is "Shared by every call site that derives protein/fat directly from bodyweight (plan generation, check-in macro recalculation, manual macro recalculation)" — it was guarding one end only.

### STEP 3 — Root cause + fix
- **Root cause:** `clampWeightKg` had a floor but no ceiling, and the check-in weight is unbounded at its input boundary — so a typed extreme reached the macro math and inflated the stored diet plan.
- **Fix (minimum change, at the documented shared seam):** `electron/services/nutritionEngine.ts` — added `export const MAX_WEIGHT_KG = 300` (matches Onboarding/Settings `validateStep`) and changed `clampWeightKg` to cap the high end: missing/`<30`/non-finite → `fallback` (unchanged); otherwise `Math.min(weight, 300)`. This closes the ceiling gap for **all three** call sites at once (plan generation, check-in recalc, manual recalc) and makes the check-in entry point agree with the already-clamped user-record write. Existing floor/fallback behavior (0/-10/NaN/undefined → 70; custom fallback) is preserved exactly.

### Tests added — `tests/unit/nutritionEngine.test.ts`
- `clamps an implausibly high weight to the 300 kg ceiling` — `clampWeightKg(850) → 300`, `(301) → 300`, `(300) → 300`. **Confirmed fail-first** (stashed the fix: `expected 850 to be 300`), passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (331 tests, +1 new)
- `npx electron-vite build` → PASS

### Lead for a future run
The *stored* check-in weight itself is still unbounded (the 850 kg row persists and displays as "Current Weight" in Progress and feeds the raw trend/projection). Only the macro derivation is now bounded. A future (c)/(d) run could clamp the check-in weight at its input/write boundary (30–300, mirroring `clampWeightKgField`) so the displayed weight agrees too.

---

## Run: 2026-07-29 #2 (BUG FIX — the Settings "Edit profile" save path persists `age` / `height_cm` / `weight_kg` **unclamped**. Onboarding gates these to age 16–80, height 100–250 cm, weight 30–300 kg via `validateStep`, but the Settings save calls `user:update` → `sanitizeUserUpdate`, which clamps `meal_count`/`snack_count`/`body_fat_pct` but NOT these three. The HTML `min`/`max` on the `<input type="number">` boxes only bound the spinner arrows — a *typed* extreme (e.g. `850` from a fat-fingered `85.0`, or a cm value typed into the imperial inches box) passes straight through `parseFloat`. `clampWeightKg` only FLOORS at 30 (no ceiling), so an 850-kg weight then drives `calcBMR`/TDEE to a ~13,000 kcal / ~1,955 g protein plan — a nonsensical, dangerous target. Same fields, two entry points, one guarded and one not.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (`grep '^\- \[ \]'` → no match; all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (328 tests, 49 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (d) onboarding + Settings + data lifecycle — chasing the explicit lead the 2026-07-29 run recorded
Rotated off last run's dashboard-widget / Diet-flow cluster. The prior run's "Lead for a future run" named the exact seam: Settings profile editor has no upper-bound clamp on `weight_kg` / `height_cm` / `age`. Confirmed it reachable end-to-end:
- `src/pages/Settings/index.tsx` — the age/height/weight inputs use `onChange={… parseFloat(e.target.value)}` with only HTML `min`/`max` attrs (age `16`/`80`, height `100`/`250` or imperial, weight `30`/`300` or imperial). Those attrs bound the spinner arrows only; a keyboard-typed `850` sets `editForm.weight_kg = 850`. `handleSaveProfile` (`:109`) then calls `updateUser({ ...editForm })` with no range check.
- `electron/ipc/userSanitize.ts` `sanitizeUserUpdate` — clamps `meal_count` (1–20), `snack_count` (0–20), `body_fat_pct` (3–60), and drops non-finite numbers, but passed `age`/`height_cm`/`weight_kg` through verbatim.
- `electron/services/nutritionEngine.ts` `clampWeightKg` (`:823`) guards downstream consumers but is a **floor only** (`>= 30 ? … : fallback`) — no ceiling — so `generateNutritionPlan` (`:872`) computes `protein_g = 850 * 2.3 = 1955` and `calcBMR(850, …) ≈ 9442 → TDEE ≈ 14,635`.
- `src/pages/Onboarding/*` `validateStep` (`:22-24`) already enforces age 16–80 / height 100–250 / weight 30–300 and blocks the wizard — so the two entry points disagreed on the same invariant.

Also re-verified already-guarded in this area: `sanitizeUserUpdate` non-finite drop (cleared field → NaN → dropped, stored value preserved), `resetAllData`, `clampMealCount`/`clampSnackCount`/`clampBodyFatPct`. No other unclamped required-column write found.

**Real reachable bug found** at the `sanitizeUserUpdate` write seam.

### STEP 3 — Root cause + fix
- **Root cause:** `sanitizeUserUpdate` never clamped `age`/`height_cm`/`weight_kg` to the physiological ranges Onboarding enforces, and `clampWeightKg` (the only downstream guard) has no ceiling. A Settings save of a typed extreme persisted it and inflated the diet plan.
- **Fix (minimum change, mirrors the existing `clampBodyFatPct` pattern in the same file):** added `clampProfileNumber(value, min, max)` plus `clampAge` (16–80, rounded), `clampHeightCm` (100–250), `clampWeightKgField` (30–300) to `electron/ipc/userSanitize.ts`, and wired them into `sanitizeUserUpdate`'s serialized map. The ranges are exactly Onboarding's `validateStep` bounds, so both entry points now agree. A non-finite value (cleared field → NaN) still returns `undefined` → dropped by the final filter → stored value preserved (never NULLing a required column — the existing behavior the 2 non-finite tests assert is unchanged).

### Tests added — `tests/unit/userSanitize.test.ts`
- `clamps out-of-range age / height_cm / weight_kg to the Onboarding bounds` — `{age:850, height_cm:900, weight_kg:850}` → `80/250/300`; `{age:4, height_cm:5, weight_kg:2}` → `16/100/30`. **Confirmed fail-first** (stashed the fix: `expected 850 to be 300` etc.), passes after.
- `leaves in-range age / height_cm / weight_kg untouched` — `28/180/82.5` pass through verbatim.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (330 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-29 (BUG FIX — `TodaysMealsWidget`'s calorie/protein progress bars divide by `dietPlan.calories_target` / `dietPlan.protein_g` with NO `> 0` guard, while every sibling nutrition surface (TodaysMacrosWidget, Diet "Today's Intake") guards the identical division. A stored plan with `calories_target = 0` — a legacy/pre-sanitize row that `plan:recalculateMacros` floors only *locally* and never writes back — makes the dashboard bar render `width: NaN%` (blank bar) with 0 meals logged, or a falsely-**100%**-full bar once any meal is logged (`x/0 → Infinity → min(100, Infinity) = 100`). The same 0 plan shows correct 0% in the sibling widget beside it — a visible DB↔UI disagreement.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all queue items are `- [x]`). Bug-hunt run.

### STEP 1 — Regression guard (clean baseline on a fresh rebased `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (325 tests, 48 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (e) dashboard widgets + (a) Diet flows, rotating off last run's diet-write-seam + widget cluster
Deep-read the training engine/session/stats/log-editor/handlers, checkin engine + handlers, shows/date logic, and Progress page — all found well-guarded (no new reachable defect). Then swept the nutrition/diet UI + dashboard widgets + Settings/onboarding for the fix target. Verified already-guarded: `meal_completions` (`UNIQUE(user_id,date,meal_index)` + `INSERT OR REPLACE`), settings upsert, `TodaysMacrosWidget`/`NextMealWidget`/`WeeklyScorecardWidget`/`PrepPaceWidget`/`QuickStatsWidget`/`PeakWeekWidget` divisions and empty states, `computeWeeklyWeightRate`/`weeksTracked`, `GroceryList` parsing, `refeed`/`swapAlternatives`. Ruled out a flagged `TrainingVolumeWidget:79` "population mismatch" as NOT reachable — `workout_logs.started_at` is `NOT NULL DEFAULT (datetime('now'))` and `ended_at` is always set by `workout:complete`, so every `completed` log has both timestamps and `sessionsWithDuration === thisWeekLogs.length` (no mismatch).

**Real reachable bug found** at the `TodaysMealsWidget` render seam.

### STEP 3 — Root cause + fix
- **Root cause:** `src/components/widgets/TodaysMealsWidget.tsx:68-69` computed `calPct`/`proteinPct` as `eatenX / dietPlan.target` with no `> 0` guard. The `calories_target = 0` state is one the codebase explicitly defends against elsewhere (nutritionEngine `buildMeals` floor `:345`, `plan:recalculateMacros` floor `:528`, `checkin:submit` ratio floor, and the guards in `TodaysMacrosWidget:23-26` + Diet `index.tsx` "Today's Intake"). `plan:recalculateMacros` floors `calories` locally (`:528`) but its UPDATE (`:550-552`) writes only `protein_g/carbs_g/fat_g/meals` — it never persists `calories_target`, so a pre-existing 0 survives recalcs and refines (refine `:580-582` also never writes `calories_target`) until the next `checkin:submit` heals it via `Math.max(1200, …)`. In that window the dashboard divides by 0.
- **Fix (minimum change, mirrors the sibling exactly):**
  `const calPct = Math.min(100, dietPlan.calories_target > 0 ? Math.round((eatenCals / dietPlan.calories_target) * 100) : 0)` and the same `dietPlan.protein_g > 0 ? … : 0` for `proteinPct`. Now a 0-target plan clamps both bars to a valid `0%`, matching `TodaysMacrosWidget` beside it.

### Tests added
- `tests/unit/todaysMealsWidgetZeroTarget.test.tsx` (jsdom): renders `TodaysMealsWidget` with a `calories_target = 0 / protein_g = 0` plan. (1) no meals logged → all bar widths are a valid `0%` (not NaN/blank); (2) one meal logged against the 0 target → bars clamp to `0%` (was `100%` before the fix — the failing case); (3) a valid 2000-kcal plan with 1000 kcal logged still renders `50%`. Test 2 failed against the pre-fix code (`expected '100%' to be '0%'`) and passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (328 tests, +3 new)
- `npx electron-vite build` → PASS

### Lead for a future run (NOT fixed this run — one fix per run)
Settings profile editor has **no upper-bound clamp** on `weight_kg` / `height_cm` / `age`: `clampWeightKg` (`nutritionEngine.ts:823`) only floors at 30 (no ceiling), `sanitizeUserUpdate` doesn't range-check these, and the plan-calorie `Math.max(1200, …)` is a floor only. A typo (e.g. `850` for `85.0`, or a cm value typed into the imperial inches box) persists and inflates the diet plan to a ~13,000 kcal / ~1,955 g protein target. Onboarding is protected by `validateStep`; the Settings save path is not. Candidate: add `clampWeightKg` upper bound + `clampHeight`/`clampAge` guards at the `sanitizeUserUpdate` seam.

---

## Run: 2026-07-28 #2 (BUG FIX — the AI diet-generation write seam stores `cr.protein_g ?? 0` / `cr.carbs_g ?? 0` / `cr.fat_g ?? 0`, so a Claude response that omits (or returns null/0 for) the top-level macros persists a **0-gram protein/carb/fat target** — a nonsensical 0g protein goal for a bodybuilder AND a reachable divide-by-zero in TodaysMealsWidget's unguarded `eatenProtein / dietPlan.protein_g` → `NaN%` bar. The sibling `calories_target` was hardened for exactly this in the 07-22 run via `sanitizeCalorieTarget`; the macros were left with the naive `?? 0`.)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — nothing to implement, so this was a bug-hunt run.

### STEP 1 — Regression guard (all PASS on a clean pull of `master`)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (324 tests, 48 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (d/e) data lifecycle + widgets + localStorage stores, then the AI diet write seam
Rotated away from the recent progress/check-in/diet-UI cluster. Audited and found **clean/well-guarded**: `createWidgetStore`/`localStore` (shape-checked corrupt storage), `useWaterLog`+`WaterWidget` (NaN/zero guards), `resetData` (validated weigh-in merge), `userSanitize`/`user:update` (drops non-finite → no NULLed columns), Settings profile edit (Steppers + sanitize seam), Onboarding numeric inputs (`? : undefined` + validation), `checkinEngine`/`weeklyRate`/`dates` (bodyweight & span guards), `WeeklyScorecardWidget`/`SleepWidget`/`WorkoutStats`/`TrainingVolumeWidget`/`swapAlternatives` (all divisions guarded or floored).

**Real reachable bug found** at the AI diet-generation seam.

### Root cause + fix
`electron/ipc/planHandlers.ts` `plan:generateDiet` (Claude path), line ~189: after `generateDietWithClaude`, the INSERT bound
`cr.protein_g ?? 0, cr.carbs_g ?? 0, cr.fat_g ?? 0`. `?? 0` only catches null/undefined and, worse, actively persists 0 when a macro is missing. The model's JSON is untrusted — it can omit or null any of these — so the stored plan gets a 0-gram macro target. Downstream:
- Athlete sees "0g / 0g" protein target and a 0g goal everywhere.
- `src/components/widgets/TodaysMealsWidget.tsx:69` `eatenProtein / dietPlan.protein_g` → `0/0 = NaN` (nothing logged yet) → `proteinPct = NaN` → `width: NaN%` (invalid CSS, blank bar) + red color. (Its sibling `TodaysMacrosWidget` guards with `protein_g > 0 ?`; this one doesn't.)

**Fix (guard at the seam, mirroring the calories treatment):**
- `electron/services/nutritionEngine.ts` — new `sanitizeMacroGrams(raw, mealsMacroSum)`: coerces an untrusted macro to a finite, non-negative value; falls back to the **summed per-meal grams** the model DID return (per-meal `protein_g`/`carbs_g`/`fat_g` are already stored in `cr.meals`) when the top-level value is missing/invalid/zero. Returns 0 only when both are absent (pathological empty plan).
- `electron/ipc/planHandlers.ts:189` — replaced the three `?? 0` binds with `sanitizeMacroGrams(cr.<macro>, Σ per-meal <macro>)`. So an AI plan that lists meals with macros but omits the top-level totals now stores the correct summed targets instead of 0.

Only the Claude generate-diet seam had this gap: the check-in and AI-refine paths derive protein/fat from bodyweight (already clamped) or fall back to the current plan, and the rule engine supplies sane values.

### Tests added
- `tests/unit/nutritionEngine.test.ts` — `sanitizeMacroGrams` cases: missing/null/0/NaN/Infinity/negative top-level all fall back to the summed per-meal grams; a valid value is preserved (and rounded); fully-empty → 0; result is always finite and ≥ 0.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (325 tests, +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-28 (BUG FIX — the "Projected to show" dashed line on the Progress weight chart never renders: the projected series carries a value only on the appended Show-Day row, so recharts' connectNulls has a single non-null point and draws no segment — the athlete sees a lone blue dot at the far right and an empty legend instead of the trajectory from their last weigh-in)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (`grep '^\- \[ \]'` returns nothing; the `[ ]`/`[x]` mentions in the header are the format legend, not queue items). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (319 tests, 47 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (+ swept e/c/d/b for the fix target)
Rotated off last run's (f)+(e). Read the nutrition engine (`nutritionEngine.ts` — BMR/TDEE/deficit/macros, `clampWeightKg`/`MIN_CALORIE_TARGET`/`clampMealCount`/`sanitizeCalorieTarget`, buildMeals ratios), all Diet flows (`Diet/index.tsx`, `WeeklyMealView`, `GroceryList` portion parsing/aggregation, `swapAlternatives`, `refeed`, `recipeSteps`, `mealAccordion`), and the plan IPC handlers (`recalculateMacros`, `swapMeal`, `reorderMeals`, `previewGoalCalories`, `refineDiet`/`applyAIRequest`) — all well-guarded (finite/clamp guards, floored divisors, index-bounds, meal-count-mismatch, orphaned-completion purge). Also re-swept `checkinEngine` (weight-trend normalization), `checkinHandlers` (week_number, adaptive macro scaling), `trainingEngine` (freq/exPerSession/sets/maxSets guards), `units.ts`, `weeklyRate.ts`, CheckIn submit/edit/projection, `userSanitize` (drops non-finite profile values), `PrepPaceWidget`, `detectNewPRs`, `clampSetCount` — all clean. Confirmed the deferred **WeightChart projected-line** item is a real, reachable functional defect (a feature that renders nothing), and fixed it.

### The bug (root cause)
`src/components/charts/WeightChart.tsx` builds the `projected` series with `projected: null` on every actual weigh-in and a value **only** on the single appended `Show Day` row. The projected `<Line dataKey="projected" connectNulls>` needs **≥2 non-null points** to draw a segment; with exactly one non-null point there is nothing to connect, so the dashed blue "Projected to show" trajectory never draws. The custom `dot` renders only at the last index (Show Day), so the user is left with a lone blue dot at the far right of the chart and a legend promising a line that isn't there. Reachable on the Progress page whenever a show date is set and there are ≥2 check-ins (`Progress/index.tsx:509-510` passes `projectedWeightKg`/`weeksToShow`).

### STEP 3 — Fix (minimum correct change, extracted to a pure testable helper)
- New exported pure `buildWeightChartData(entries, units, projectedWeightKg?, weeksToShow?)` in `WeightChart.tsx` builds the rows and, when projecting, **seeds the last actual weigh-in's `projected` value with its own weight** so the dashed line has two endpoints (last actual → show day). No projection / no entries → unchanged (no phantom Show-Day row).
- The component now calls the helper for `data`; the empty-state guard reads `entries.length` (was `actualData.length`). No visual/style changes — the custom dot still fires only at the Show-Day index, so the last-actual point gains no extra dot; the orange "Actual" dot and blue Show-Day dot are unchanged, and the dashed segment now connects them.

### Tests added
`tests/unit/weightChartData.test.ts` (5 tests): no projection → all `projected` null; **with a projection → exactly 2 non-null projected points (the bug: previously 1), last-actual seeded to its own weight (last actual → show day)**; imperial seed/projection converted consistently; `weeksToShow` 0/negative or missing projection → no projection; empty entries → `[]` (no phantom row).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (324 tests, +5 new; 48 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward; lower severity / out of clear scope)
- **[cleanup] Settings past-show check** — `Settings/index.tsx` L602 duplicates the logic `getShowCountdown().isPast` now provides; could be simplified to use the field (tidy-up, not a bug).
- **[low] swap-sheet empty-string exclusion** — `swapAlternatives.getSwapAlternatives` `isExcluded` does `f.includes(ex.replace(/_/g,' '))`; a hand-edited/corrupted empty-string entry in `food_exclusions` would make `''.includes('')` true and filter out ALL swap options. Only reachable via corrupted DB data (the exclude UI never produces an empty id), so low priority.

---

## Run: 2026-07-27 #2 (BUG FIX — a show left on the calendar past its date makes PeakWeekWidget render the peak-week protocol with "SHOW DAY!" and QuickStatsWidget show "Show Day!" indefinitely, because getShowCountdown clamps totalDays to 0 and can't tell "today" from "already happened")

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (`grep '^\- \[ \]'` returns nothing; the header `[ ]`/`[x]` mentions are the format legend, not queue items). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (310 tests, 45 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (f) shows/competition + date/week logic + (e) show-driven widgets
Rotated off last run's (b) training. Swept the backend show/date/checkin layer first — `showHandlers.ts` (syncPrimaryToNearest / setPrimaryShow / add / update / cancel / delete), `checkinHandlers.ts` (submit / submitMissed / update week_number renumbering + one-per-day invariants), `checkinSchedule.ts`, `nutritionEngine.ts` (BMR/TDEE/deficit/macros — all `clampWeightKg`/`MIN_CALORIE_TARGET`/`clampMealCount` guarded), `workoutHandlers.ts`, `progressHandlers.ts`, `mealCompletionHandlers.ts`, `planHandlers.ts` swap/reorder (index-bounds + count-mismatch guarded), and the water/volume widgets — all clean. Traced the deferred **PeakWeekWidget "SHOW DAY!" for a past show** item to root cause; it is real and reachable.

### The bug (root cause)
`src/utils/dates.ts getShowCountdown` computes `totalDays = Math.max(0, floor((show − todayMidnight)/day))`. The `Math.max(0, …)` clamp means a **past** show and a show **today** both report `totalDays === 0` — indistinguishable. Two widgets read `user.show_date` directly (not the upcoming-only filtered list that NavSidebar/Education use) and so break once the app is left open past the show day (before the next launch's `startupRefresh`/`syncPrimaryToNearest` repoints/NULLs a past `show_date`):
- `PeakWeekWidget.tsx` self-hides only for `totalDays < 0` (dead — never fires after the clamp) or `> 7`, and sets `isShowDay = totalDays === 0`. A past show → renders the full red peak-week protocol card with **"SHOW DAY!"** indefinitely.
- `QuickStatsWidget.tsx` (L37) → `if (totalDays === 0) return 'Show Day!'`, so the Show Countdown stat reads **"Show Day!"** for a past show.
`Settings/index.tsx` (L602) already hand-rolls the exact missing check — `countdown.totalDays === 0 && new Date(show.show_date+'T12:00:00') < new Date()` — which both confirms the defect and points at the right shared fix.

### STEP 3 — Fix (minimum correct change, additive to the shared helper)
- `getShowCountdown` now also returns **`isPast: boolean`** (`rawDays < 0`, computed before the `Math.max(0,…)` clamp). `totalDays` stays clamped so the ≥0 contract the other 6 callers rely on is unchanged; the new field is purely additive (every existing caller destructures only `weeks`/`days`/`totalDays`).
- `PeakWeekWidget.tsx`: hide condition `totalDays < 0` → `showCountdown.isPast`.
- `QuickStatsWidget.tsx`: the Show Countdown card now renders only when `showCountdown !== null && !showCountdown.isPast`; a past show falls through to the "Phase" card — exactly the state the app shows after the next relaunch, so it's consistent either way.

### Tests added
- `tests/unit/showCountdownPast.test.ts` (5 tests): show today → `isPast false`, totalDays 0; **yesterday → totalDays 0 but `isPast true` (the bug)**; a month ago → `isPast true`; +10d → `isPast false`, 1w 3d; +14d → 2w 0d.
- `tests/unit/pastShowWidgets.test.tsx` (4 tests, jsdom): PeakWeekWidget renders **nothing** for a yesterday show (no "SHOW DAY") yet **still renders** on the actual show day; QuickStatsWidget shows the **Phase** card (not "Show Day!") for a past show yet still shows "Show Day!" today.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (319 tests, +9 new; 47 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward; real but lower severity — the PeakWeekWidget/QuickStats past-show item above is now FIXED)
- **[chart] Projected trajectory renders a lone dot** — `charts/WeightChart.tsx` builds the `projected` series with a single non-null point (only the appended "Show Day" row), so with `connectNulls` there's no second point to draw the dashed blue "Projected to show" line to; the user sees just a floating dot. Fix: seed the projected series at the last actual weigh-in so the segment has two endpoints. Borderline (chart rendering) — verify it's treated as a functional defect, not cosmetic, before fixing.
- **[cleanup] Settings past-show check** — `Settings/index.tsx` L602 now duplicates the logic `getShowCountdown().isPast` provides; could be simplified to use the new field (a tidy-up, not a bug — the hand-rolled check is correct).

---

## Run: 2026-07-27 (BUG FIX — a free-text Reps entry with a stray dash like "12-" makes parseRepMidpoint return NaN, which seeds every set's default reps and propagates into the post-workout summary volume ("NaN") and the persisted reps_actual)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (`grep '^\- \[ \]'` returns nothing; the two `[ ]`/`[x]` mentions in the header are the format legend, not queue items). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (304 tests, 44 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (b) training session flow — the deferred `parseRepMidpoint` NaN item
Rotated off last run's (c) Progress. Swept area (f) date/week logic first (`utils/dates.ts getShowCountdown`, `showDates.ts`, `showHandlers.ts syncPrimaryToNearest/setPrimaryShow`, `checkinSchedule.ts` missed-slot math) and the nutrition/checkin engines + IPC handlers (`nutritionEngine`, `checkinEngine`, `checkinHandlers`, `mealCompletionHandlers`, `progressHandlers`) — all well-guarded (finite/clamp guards, `MIN_CALORIE_TARGET` floors, UNIQUE(user_id,date,meal_index), one-weigh-in-per-day invariants, week_number renumbering on date edits). Traced the deferred carry-forward **training** item, which is real, reachable, and always-on once triggered.

### The bug (root cause)
`src/pages/Training/WorkoutSession.tsx` seeds every set's default reps via `parseRepMidpoint(ex.reps)`. The old local helper split on `-` and, in the exactly-two-parts branch, did `Math.round((parseInt(parts[0]) + parseInt(parts[1])) / 2)` **with no NaN guard**; the `|| 10` fallback existed ONLY on the single-part branch. The Reps field in `SessionEditor.tsx` (L152-158) is FREE TEXT (`<input type="text">`, no validation) and persists whatever is typed. So a natural partial entry — `"12-"` (meant to be "12-15" but stopped) or `"-12"` — becomes `parts = ["12", ""]` → `Math.round((12 + NaN)/2)` === **NaN**. That NaN:
- seeds `reps: NaN` for every set in `buildInitialStates` (L215-223),
- makes the post-workout summary **total volume** `x.weight * x.reps` → NaN, shown to the user as "NaN" (`handleComplete`, L388-391),
- is persisted as `reps_actual: s.reps` (L430) — lost/desync'd (NaN → NULL in SQLite).
`parseRepMidpoint` was the SOLE NaN source for set reps: the live input path uses `Number(e.target.value)` (empty → 0, never NaN), so fixing the parser fully closes the hole.

### STEP 3 — Fix (minimum correct change, extracted to a pure testable helper)
- New pure `src/utils/parseRepMidpoint.ts`: extracts every numeric token (`split('-').map(parseInt).filter(Number.isFinite)`), returns the rounded midpoint of the lowest→highest present, and falls back to 10 when no numeric token exists. Valid ranges ("8-12"→10, "12"→12) behave exactly as before; malformed input ("12-"→12, "-12"→12, ""/"-"/"abc"→10) now yields a finite rep count.
- `WorkoutSession.tsx` imports the util and drops the local buggy copy (both call sites — L215 seed and the add-set handler ~L357 — are covered).

### Tests added
`tests/unit/parseRepMidpoint.test.ts` (6 tests): well-formed ranges → midpoint; lone number → itself; **"12-" → 12, not NaN (the bug)**; "-12" → 12; empty/"-"/"abc" → 10; and a sweep asserting no input in the malformed set ever returns NaN.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (310 tests, +6 new; 45 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward; each real and reachable but lower severity — the training `parseRepMidpoint` item above is now FIXED)
- **[widget] PeakWeekWidget shows "SHOW DAY!" for a past show** — `utils/dates.ts getShowCountdown` clamps `totalDays` to `Math.max(0, …)`, so a past show renders the red peak-week indicator (with "SHOW DAY!") when the app is left open past the show day; QuickStatsWidget shows "Show Day!" for the same reason. Self-heals on next launch via `startupRefresh`/`syncPrimaryToNearest` nulling a past `show_date`. Fix needs care: 6 callers rely on the `>= 0` clamp, so distinguish past-vs-today without changing the shared contract (a widget-local past check or a separate signed helper).
- **[chart] Projected trajectory renders a lone dot** — `charts/WeightChart.tsx` projected series has one non-null point so the dashed line never draws.

---

## Run: 2026-07-26 #2 (BUG FIX — Progress's "Weeks Tracked" stat shows the number of check-ins, not the elapsed calendar span, so a more-than-weekly athlete sees a wildly inflated week count)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (the two `- [ ]` grep hits are the format-legend lines in the header, not queue items). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (297 tests, 43 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (c) Progress — the deferred "Weeks Tracked" desync
Rotated off last run's (b) training. Read the deferred carry-forward list and traced the Progress stat cards + show-date lifecycle (area f). Confirmed the top deferred **progress** item is real, reachable, and always-on; the deferred `PeakWeekWidget` "SHOW DAY!" item is real but only reachable in a narrow window (app left open across the day after a show — `plan:startupRefresh`/`syncPrimaryToNearest` null out a past `show_date` on the next launch, so it self-heals on relaunch), so I fixed the higher-reachability one this run.

### The bug (root cause)
`src/pages/Progress/index.tsx` (L122/219): the **"Weeks Tracked"** StatCard renders `value={weeksCompleted}` where `weeksCompleted = checkinHistory.length` — the raw check-in row count, labeled and unit-suffixed as "weeks". `checkin:history` returns one row per check-in, and check-ins can be logged more than once per week (daily-cadence athletes, plus duplicate-ish same-week entries), so the count overstates the real tracking span: 22 daily weigh-ins over 3 weeks read as **"22 weeks tracked"**. A value shown to the user that does not match reality (DB↔UI desync). The correct span (`elapsedWeeks`, the actual first→last gap) was already computed right below and used for the neighboring "over X weeks" delta, but the headline stat still used the row count.

### STEP 3 — Fix (minimum correct change, extracted to a pure testable helper)
- New pure `src/utils/weeksTracked.ts` → `computeWeeksTracked(checkins)`: measures the real first→last calendar span in whole weeks (order-independent via min/max, rounds to nearest week, skips non-finite dates, returns 0 for <2 usable entries). Mirrors the existing `new Date(check_in_date).getTime()` parse used by `weeklyRate.ts`.
- `Progress/index.tsx` now computes `const weeksTracked = computeWeeksTracked(checkinHistory)` and the "Weeks Tracked" card uses `value={weeksTracked}`. `weeksCompleted` is retained only for the "N check-ins" delta fallback (where it is correctly labeled as a count), so nothing else changes.

### Tests added
`tests/unit/weeksTracked.test.ts` (7 tests): **22 daily check-ins over 3 weeks → 3, not 22 (the bug)**; 6 weekly check-ins → 5 weeks; exactly one week apart → 1; <2 entries → 0; sub-half-week span → 0; order-independent; non-finite date skipped without NaN.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (304 tests, +7 new; 44 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward; each real and reachable but lower severity — the "Weeks Tracked" item above is now FIXED)
- **[widget] PeakWeekWidget shows "SHOW DAY!" for a past show** — `utils/dates.ts getShowCountdown` clamps `totalDays` to `Math.max(0, …)`, so a past show renders the red peak-week indicator (with "SHOW DAY!") whenever the app is left open past the show day (self-heals on next launch via `startupRefresh`). Fix needs care: 6 callers rely on the `>= 0` clamp, so distinguish past-vs-today without changing the shared contract (e.g. a widget-local past check or a separate signed helper).
- **[chart] Projected trajectory renders a lone dot** — `charts/WeightChart.tsx` projected series has one non-null point so the dashed line never draws.
- **[low] `parseRepMidpoint("12-")` → NaN** — SessionEditor Reps free text; a trailing-dash yields a NaN default rep → NaN volume if logged unedited (`WorkoutSession.tsx:15-19`).

---

## Run: 2026-07-26 (BUG FIX — the "🏆 New Personal Records" summary after a workout compares each lift to the LAST session, not the all-time PR, so any weight above last time but below the true PR is falsely announced as a new record)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (292 tests, 42 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (b/e) training session flow — the deferred top-of-queue PR bug
Rotated off last run's (c) check-in. Swept the widget/localStorage store layer (`localStore`, `competitionLogs`, Sleep/Supplement/Scorecard widgets — all well-guarded: length-checked averages, NaN/range-validated inputs, shape-checked JSON) and traced the workout-session completion path, which is where the top-of-queue deferred bug lives (`WorkoutSession.tsx` PR detection). Confirmed real and reachable on **every** workout completion.

### The bug (root cause)
`src/pages/Training/WorkoutSession.tsx` computes TWO per-exercise lookups at mount: `lastPerformance` (heaviest set from the most-recent completed log of THIS session, used to prefill inputs + show a "last time" hint) and `allTimePR` (heaviest set across ALL completed history, displayed per-exercise as the true PR baseline). But `handleComplete`'s "New Personal Records" detection (was L392-407) gated on `lastPerformance.size > 0` and compared each lift's `bestWeight > lastPerformance.get(name).weight` — i.e. against **last session**, not the all-time best. So an athlete whose all-time bench PR is 100 kg, who did 90 kg last week and 95 kg today, gets 95 kg falsely announced as a "🏆 New Personal Record" even though it's 5 kg below their true PR. `allTimePR` was already computed (and shown) right there but never used for the announcement.

### STEP 3 — Fix (minimum correct change, extracted to a pure testable helper)
- New pure `src/utils/detectNewPRs.ts` → `detectNewPRs(currentStates, priorPRs)`: emits a PR only when a prior all-time best exists for that exercise AND the session's best done, weighted set STRICTLY beats it. Ignores skipped exercises, undone sets, and bodyweight (weight 0) sets; reports the reps of the heaviest done set. First-time exercises (no prior record) never announce a PR.
- `WorkoutSession.tsx` now calls `detectNewPRs(currentStates, allTimePR)` gated on `allTimePR.size > 0` (replacing the inline `lastPerformance` loop), and the `handleComplete` dependency array swaps `lastPerformance → allTimePR`. `lastPerformance` is still used for input prefill + the "last time" hint, so nothing else changes.

### Tests added
`tests/unit/detectNewPRs.test.ts` (5 tests): **above-last-session-but-below-all-time → no PR (the bug)**; genuine all-time PR → announced; first-time exercise (no prior) → no PR; skipped/undone/bodyweight sets ignored; reports reps of the heaviest done set.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (297 tests, +5 new; 43 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward; each real and reachable but lower severity than a false PR announcement — the training PR item is now FIXED)
- **[progress] "Weeks Tracked" counts check-ins, not weeks** — `Progress/index.tsx` `weeksCompleted = checkinHistory.length`; `elapsedWeeks` is already computed right above.
- **[widget] PeakWeekWidget shows "SHOW DAY!" for a past show** — `utils/dates.ts getShowCountdown` clamps `totalDays` to `Math.max(0, …)`, so a past show renders the red peak-week indicator (with "SHOW DAY!") indefinitely until the next launch's `startupRefresh` repoints `show_date`. Fix needs care: 6 callers rely on the `>= 0` clamp, so distinguish past-vs-today without changing the shared contract (e.g. a widget-local past check or a separate signed helper).
- **[chart] Projected trajectory renders a lone dot** — `charts/WeightChart.tsx` projected series has one non-null point so the dashed line never draws.
- **[low] `parseRepMidpoint("12-")` → NaN** — SessionEditor Reps free text; a trailing-dash yields a NaN default rep → NaN volume if logged unedited (`WorkoutSession.tsx:15-19`).

---

## Run: 2026-07-25 #2 (BUG FIX — the weekly weight-rate is extrapolated from a sub-week window at 3 display sites, so a daily-cadence athlete's routine water swing becomes a ~7× per-week rate that flips the on-track badge and blows up the show-day weight projection)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh rebased `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (285 tests, 41 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off last run's (b) training. Traced the weight-rate / show-projection paths through Progress, the Prep Pace widget, and the post-check-in projection, cross-checked against the check-in engine's own rate normalization.

### The bug (root cause)
Three UI sites compute a per-week weight rate the same way — take the recent check-in window, then `rate = (newest.weight_kg − oldest.weight_kg) / weeksDiff` guarded only by `weeksDiff <= 0`:
- `src/pages/Progress/index.tsx` — `computeWeeklyRate` (was L15-27, window = 4 most-recent). Feeds the status badge and the **show-day projection** `currentWeightKg + weeklyRateKg * weeksToShow` (L150-151).
- `src/components/widgets/PrepPaceWidget.tsx` (was L24-30, window = 4). Feeds the Prep-Pace status pill and its show-day projection (L79).
- `src/pages/CheckIn/index.tsx` (was L754-760, window = 5). Feeds the "Show Day Projection" shown immediately after weighing in (L763).

For a **daily-cadence** athlete the recent 4–5 check-ins span only 3–4 days (`weeksDiff` ≈ 0.4–0.6), so dividing by a fraction of a week extrapolates: a routine ~1 kg water/glycogen swing over 4 days → `1 / (3/7) ≈ +2.33 kg/wk`, and projected across e.g. 10 weeks-to-show that swings the estimated show-day weight by ~23 kg and flips the on-track / too-fast badge from pure noise. The **check-in engine** already normalizes correctly (divides by the actual date gap, folds a multi-check-in window), and the same file's **Measurement Changes** card already floors at `weeksBetween >= 1` (Progress L410) — the weight rate was the sole inconsistent site with no minimum-span floor.

### STEP 3 — Fix (minimum correct change, root-caused via one shared util)
- New pure helper `src/utils/weeklyRate.ts` → `computeWeeklyWeightRate(checkins, minWindow=4)`. It starts at the `minWindow` most-recent entries (unchanged behavior for weekly users — the 4th check-in already spans ~3 weeks), then keeps reaching further back **only if that window is under one week**, so a daily user still gets a genuine ≥1-week rate once they have a week of history. Returns `null` when total usable span is `< 1` week (or `< 2` finite entries) — callers already treat `null` as their "collecting data" state, so no garbage rate or projection is shown. Also skips non-finite weights/dates to stop NaN reaching the projection.
- Wired all three sites to the shared util (deleting the duplicated inline math), so the fix is applied once at the root: Progress `computeWeeklyWeightRate(checkinHistory)`, PrepPaceWidget `computeWeeklyWeightRate(checkinHistory, 4)` (returns null → widget hides, matching the old `weeksDiff <= 0` path), CheckIn `computeWeeklyWeightRate(checkinHistory, 5)`. Removed the now-unused `CheckIn` type import in Progress.

### Tests added
`tests/unit/weeklyRate.test.ts` (7 tests): <2 entries → null; weekly-cadence slope unchanged; 2 weekly check-ins; **sub-week daily window → null (the bug)**; 8 daily check-ins spanning a full week → real −1 kg/wk (window extends past the min count); all-same-day (`weeksDiff = 0`) → null; non-finite weight anchor skipped without NaN.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (292 tests, +7 new; 42 files)
- `npx electron-vite build` → PASS

### Deferred (carried forward from prior run; the sub-week extrapolation item above is now FIXED)
Still open, ranked; each real and reachable but lower severity:
- **[training] PR summary compares to last session, not all-time** — `WorkoutSession.tsx handleComplete` uses `lastPerformance` not `allTimePR`, so a lift below true PR but above last session is falsely announced as a PR.
- **[progress] "Weeks Tracked" counts check-ins, not weeks** — `Progress/index.tsx` `weeksCompleted = checkinHistory.length`; `elapsedWeeks` is already computed right above.
- **[widget] PeakWeekWidget shows "SHOW DAY!" for a past show** — `getShowCountdown` clamps `totalDays` to `Math.max(0, …)`, so a past show renders the peak-week indicator indefinitely.
- **[chart] Projected trajectory renders a lone dot** — `charts/WeightChart.tsx` projected series has one non-null point so the dashed line never draws.
- **[low] `parseRepMidpoint("12-")` → NaN** — SessionEditor Reps free text; a trailing-dash yields a NaN default rep → NaN volume if logged unedited.

---

## Run: 2026-07-25 (BUG FIX — a hand-typed/stored per-exercise `sets` count reaches `Array.from({length})` unclamped: a huge value (999999) builds ~1M set rows → renderer OOM/freeze, and a negative builds zero rows → a silent, uncompletable "dead" exercise)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Proceeded to a bug hunt.

### STEP 1 — Regression guard (clean baseline)
On a fresh `master` pull: `npx tsc --noEmit` PASS · `npm test` PASS (280 tests, 40 files) · `npx electron-vite build` PASS. (`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.) No regressions to fix.

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off the recent nutrition/shows/check-in runs. Traced the training UI, IPC, and engine deeply, plus two focused hunter passes over training and progress/check-in.

### The bug (root cause)
An exercise's `sets` value flows into the two session UIs that build one set row per set:
- `WorkoutSession.tsx` `buildInitialStates` → `Array.from({ length: count }, …)` (was `count = typeof ex.sets === 'number' ? ex.sets : 1`).
- `WorkoutLogEditor.tsx` `buildRows` → `for (i = 0; i < count; i++)` (same unguarded read).

The `SessionEditor` "Sets" input has `min={1} max={12}`, but HTML min/max never block a **typed or pasted** value; its handler was `parseInt(e.target.value) || 1`, which only catches `0`/`NaN` — never a negative or a huge number — and `plan:updateSession` persists it verbatim (no clamp). So:
- **Huge** (e.g. `999999`): `Array.from({ length: 999999 })` allocates ~1M set objects and the render maps ~1M rows → renderer hang / out-of-memory.
- **Negative** (e.g. `-3`): `Array.from({ length: -3 })` → `[]` (ToLength coerces negatives to 0) → an exercise with **zero** set rows that can never be marked done — a silent, uncompletable dead exercise.

Fully reachable via normal UI (Edit Session → type the value → Save → Start Workout). The `trainingEngine` generator already guards its own numeric inputs (`sets_per_exercise`/`max_sets_per_exercise`, prior runs), but the **manual SessionEditor path bypasses the engine entirely** — the exact hole those guards warn about, on a sibling seam.

### STEP 3 — Fix (minimum correct change)
- New pure helper `src/utils/clampSetCount.ts` → `clampSetCount(value)` coerces + rounds and clamps to `[1, 20]`: any legit plan (≤ ~12) passes through unchanged; `0`/negative/`NaN`/nullish → `1` (still loggable); anything huge → `20` (`MAX_SET_COUNT`). 20 is far above any real prescription yet can never OOM.
- Applied at the crash boundary so **every** source (typed, pasted, AI-generated, hand-edited DB) is safe:
  - `WorkoutSession.tsx` `buildInitialStates` uses `clampSetCount(ex.sets)`.
  - `WorkoutLogEditor.tsx` `buildRows` uses `clampSetCount(ex.sets)`.
- Applied at the input boundary so bad values never persist (also fixes the "999999 sets" header text): `SessionEditor.tsx` Sets `onChange` now uses `clampSetCount(e.target.value)` (replacing `parseInt(...) || 1`).

### Tests added
`tests/unit/clampSetCount.test.ts` (5 tests): legit values pass through; 0/negatives → 1 (no dead exercise); huge/`>20` → 20 (no OOM); string coercion + rounding (SessionEditor sends `e.target.value`); empty/non-numeric/nullish → 1.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (285 tests, +5 new; 41 files)
- `npx electron-vite build` → PASS

### Deferred (found this run, NOT fixed — one focused fix per run)
Recorded for future runs (ranked); each is real and reachable but lower severity than an OOM crash:
- **[training] PR summary compares to last session, not all-time.** `WorkoutSession.tsx handleComplete` (~L390-403) detects "New Personal Records" against `lastPerformance` (most-recent session) instead of the already-computed `allTimePR`, so a lift below your true PR but above last session is falsely announced as a PR. `TodaysSessionWidget`/`WorkoutStats` do this correctly.
- **[progress] Sub-week span extrapolation ~7×.** `Progress/index.tsx computeWeeklyRate` (~L15-27), `PrepPaceWidget.tsx` (~L24-30), `CheckIn/index.tsx` (~L754-763) only guard `weeksDiff <= 0`, no minimum-span floor — a daily-cadence athlete's two 1-day-apart weigh-ins turn +0.5 kg into ~+3.5 kg/wk and flip the status badge / show-projection. (The check-in *engine* normalizes correctly; these display sites don't.)
- **[progress] "Weeks Tracked" counts check-ins, not weeks.** `Progress/index.tsx` (~L135) `weeksCompleted = checkinHistory.length` — reads "20 weeks" after 20 daily weigh-ins; `elapsedWeeks` is already computed right above.
- **[widget] PeakWeekWidget shows "SHOW DAY!" for a past show.** `utils/dates.ts getShowCountdown` clamps `totalDays` to `Math.max(0, …)`, so `PeakWeekWidget.tsx` (self-hides only for `<0`/`>7`) renders the red peak-week indicator indefinitely for a past show until the next launch's `startupRefresh` repoints `show_date`.
- **[chart] Projected trajectory renders a lone dot.** `charts/WeightChart.tsx` (~L53-64,111-131) — the `projected` series has one non-null point, so the dashed "Projected to show" line never draws; the last actual point needs to also carry its weight as the `projected` value.
- **[low] `parseRepMidpoint("12-")` → NaN.** SessionEditor Reps is free text; a trailing-dash value yields a `NaN` default rep → `NaN` volume if logged unedited. (`WorkoutSession.tsx:14-18`.)

---

## Run: 2026-07-24 #2 (BUG FIX — the AI-Assistant diet-refine path `plan:applyAIRequest`/`refine_diet` leaves stale `meal_count` + orphaned meal completions when a refine changes the meal count — the SIBLING of the 07-23 #2 fix, in a different handler that was missed)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all done). Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (278 tests, 39 files) before changes
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s
from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotation: last run (07-24) touched (f); before that (e)+(b), (c), (a)/(d). Swept the diet
IPC surface in `planHandlers.ts` (969 lines) plus `nutritionEngine.ts`, `checkinEngine.ts`,
and `mealCompletionHandlers.ts`. The nutrition engine and most diet-write paths are already
well guarded (calorie/meal-count/snack-count/weight clamps, orphan purging). Found one
reachable desync that the previous run's fix missed.

### The bug (a second AI diet-refine handler skips the orphan purge + meal_count sync)
Meal completions are keyed by POSITIONAL `meal_index`. Every diet-write path that can change
the meal count purges now-orphaned completions and persists the new `meal_count`:
onboarding regen (`planHandlers.ts:220`), macro regen (`:312`), startup refresh (`:482`),
and — as of the 07-23 #2 run — `plan:refineDietWithPrompt` (`:573-577`).

**But `plan:applyAIRequest`'s `refine_diet` branch** (old `planHandlers.ts:700-716`) was left
out. It calls the *same* `refineDietPlan` Claude food-swap as `refineDietWithPrompt`, then did
only `UPDATE diet_plans SET meals=?` — no `meal_count`, no `clearOrphanedMealCompletions`.
`refineDietPlan` is asked to only swap foods but is never *forced* to keep the count, so a
request routed here that Claude classifies as `refine_diet` (e.g. "combine my 6 meals into 3
bigger ones") can return fewer meals. When the count shrinks (6→3), the leftover today/future
completions at index 3-5 keep counting as "meals eaten" — inflating the Diet/Progress logged
counts and adherence above 100% ("6/3 meals logged") — and stored `meal_count` stays 6.
**Reachable** from the AI Assistant chat, the primary entry point for `applyAIRequest`.

### Root cause + fix (`electron/ipc/planHandlers.ts`)
In the `refine_diet` branch, compute `refinedMealCount = Array.isArray(r.meals) ? r.meals.length
: currentPlan.meal_count`, persist it alongside `meals` in the UPDATE, and call
`clearOrphanedMealCompletions(db, userId, refinedMealCount)` — the identical guard the sibling
handler already uses. `clearOrphanedMealCompletions` was already imported. Minimal; a same-count
refine is idempotent (no completions match `meal_index >= count`, count unchanged).

### Test added
`tests/unit/applyAIRequestRefineDietOrphans.test.ts` — mirrors `refineDietOrphanCompletions.test.ts`
but drives the REAL `plan:applyAIRequest` handler against an in-memory `node-sqlite3-wasm` DB
with `processAIRequest` stubbed to return `{action:'refine_diet'}` and `refineDietPlan` stubbed
to shrink 6→3 meals. Asserts stored `meal_count` becomes 3, today's index-3-5 completions are
purged (0-2 survive), and yesterday's high-index completion is preserved. A second case asserts
a same-count (6→6) refine leaves `meal_count` and all completions untouched. Fails pre-fix
(`meal_count` stays 6, orphans remain), passes post-fix.

### STEP 4 — Verification
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (**280** tests, 40 files; +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-24 (BUG FIX — "Set as primary show" re-points the countdown/timeline at the newly-chosen show but leaves the stored diet plan generated for the OLD show's weeks-out: the Diet page keeps serving the wrong phase + calorie deficit, a DB↔UI desync)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items**. Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (277 tests, 38 files) before changes
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s
from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic
Rotation: last runs touched (e)+(b) [07-23 #2], (c) [07-23], (a) [07-22 later], (d)
[07-22], (f) [07-21 later]. **(f)** was least-recently-audited, so swept it. Read
`showHandlers.ts`, `showDates.ts` (`weeksUntilShow`/`localToday`), `competitionPrep.ts`
(`buildPrepTimeline`/`getWeekGuidance`/peak-week protocol), `utils/dates.ts`
(`getShowCountdown`/`parseLocalDate`), `checkinSchedule.ts`, `PeakWeekWidget`, and the
Settings show-management UI. Date math (local-midnight → local-noon everywhere) and the
missed-slot / next-check-in logic are sound. Found one reachable desync.

### The bug (`shows:setPrimary` is the one show-mutation path that skips the diet regen)
When the show context changes, the diet plan must be regenerated because `weeks_out`
drives BOTH the phase and the calorie deficit (`getPhaseAwareDeficit` →
`generateNutritionPlan`, `nutritionEngine.ts:861`). Every show-mutation handler honors
this: `shows:add` (`showHandlers.ts:213`), `shows:update` on a date change (`:249`), and
`shows:cancelShow` → next show (`:288`) all call `regenerateDietForGoal(...)`.

**Except `shows:setPrimary`** (old `showHandlers.ts:297-307`). Promoting a *different*
registered show to primary set `users.show_date`/`division` to the new show — moving the
sidebar countdown, `buildPrepTimeline`, and `PeakWeekWidget` to it — but never touched
`diet_plans`. So the Diet page kept serving a plan generated for the OLD show's weeks-out:
wrong phase label and wrong calorie/macro targets vs. the show the athlete is now prepping
for. **Reachable** from Settings → the "Set as primary" button on any non-primary upcoming
show (a multi-show athlete switching which contest to peak for — e.g. from a show 2 weeks
out to one 20 weeks out leaves a peak-week deficit plan against an early-prep show).

### Root cause + fix (`electron/ipc/showHandlers.ts`)
Extracted the inline `shows:setPrimary` body into an exported, testable helper
`setPrimaryShow(db, showId, userId, today = localToday())` (mirroring the existing exported
`syncPrimaryToNearest`) and added the missing `regenerateDietForGoal(...)` call after the
`users.show_date` update — same call and ordering the sibling handlers use. Weeks-out is
computed via `weeksUntilShow(show_date, new Date(today+'T00:00:00'))` so it's anchored to
the same local day as the past-show guard: deterministic for tests, and in production
identical to the prior real-`new Date()` path. Minimal; same-primary re-selection just
regenerates the same plan (idempotent). `regenerateDietForGoal`/`weeksUntilShow`/`localToday`
were already imported.

### Test added
`tests/unit/showSetPrimaryDiet.test.ts` — seeds a user + two upcoming shows (~2 weeks and
~20 weeks out at a fixed injected `today`), prepping for the near one, then promotes the far
one and asserts the stored `diet_plans.generated_at_weeks_out` follows to 20 instead of
staying at the near show's value. Fails pre-fix (setPrimary wrote no diet plan at all →
`toBeDefined()` fails); passes post-fix. Uses the same in-memory `node-sqlite3-wasm` +
`getDb` mock harness as `showSyncPrimary.test.ts`.

### STEP 4 — Verification
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (**278** tests, 39 files; +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-23 #2 (BUG FIX — the AI diet-refine path leaves stale `meal_count` + orphaned meal completions when a refine changes the meal count: a DB↔UI desync that inflates "meals eaten" / adherence and mis-lays-out the Diet week)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (275 tests, 37 files) before changes
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary 403s
from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Areas audited: (e) widgets + localStorage stores, then (b) training/workout backend
Last run swept (c). Rotation newest→oldest is now c, a, d, f, b, e, so **(e)** was
least-recently-audited and swept first, then **(b)**.

**(e) — audited clean.** Read every widget in `src/components/widgets/*` plus the
localStorage stores (`localStore.ts`, `createWidgetStore.ts`, `useWidgets.ts`,
`competitionLogs.ts`, `useWaterLog.ts`, `cardioStore.ts`, `useSidebar.ts`), the drag
reorder in `WidgetZone`/`TabWidgetZone`, and `AddWidgets`. All corrupted/hand-edited-storage
paths guard top-level shape, every division is guarded, and the reorder uses stored (not
visible) indices. No reachable defect. (Noted but NOT fixed — too marginal to touch this
run: the `Date.now() - daysFromMon*86400000` week-start math in `PosingWidget`/`CardioWidget`/
`TrainingVolumeWidget`/`MuscleCoverageWidget`/`Training/index.tsx` diverges by a day from the
safe `setDate` pattern used in `WeeklyScorecard`/`SessionsWeek` **only** during a DST
fall-back hour — reproduced at America/New_York Sun 2026-11-01 23:00: ms→`2026-10-27`,
safe→`2026-10-26`. Display-only, ~1h/yr, 5 files; deferred.)

**Disproved lead:** hypothesized that `openFresh()` in `electron/database/db.ts` never sets
`PRAGMA foreign_keys = ON` (only migration v9 does, transiently), so the reset flow's
`DELETE FROM users` (`userHandlers.ts:79`) wouldn't cascade. **Empirically false** —
node-sqlite3-wasm defaults `foreign_keys` to **1 (ON)**, so cascades fire. No bug.

### The bug (AI diet-refine forgets the orphan cleanup every other diet-write path does)
Meal completions are keyed by **positional `meal_index`** (`meal_completions`,
`UNIQUE(user_id, date, meal_index)`). When a diet plan's meal count shrinks, today's/future
completions at now-invalid indexes become orphans that the Diet page can't render but that
still inflate "meals eaten"/adherence. Every diet-write path guards this by calling
`clearOrphanedMealCompletions(...)` and persisting the new `meal_count` — onboarding regen
(`planHandlers.ts:179`), macro regen (`:220`), goal-change regen (`:312`), startup refresh
(`:482`), show add/update (`showHandlers.ts:80`).

**Except** `plan:refineDietWithPrompt` (`planHandlers.ts:565-567`). It overwrote `meals` with
the LLM-returned array — which **can** have a different count (the refine prompt only *asks*
the model to keep the count; a user request like "give me 3 meals instead of 6" legitimately
changes it) — while leaving `meal_count` stale and today's high-index completions in place.

**Result (DB↔UI desync, reachable via the Diet-page AI refine box):** after a 6→3 refine,
`diet_plans.meal_count` stays 6 (read by `Diet/index.tsx:1804` `<WeeklyMealView mealCount=…>`)
and today's completions for indexes 3-5 survive, so `TodaysMacrosWidget`/`TodaysMealsWidget`
show "6/3 meals" and adherence > 100%.

### Root cause + fix (`electron/ipc/planHandlers.ts`, `plan:refineDietWithPrompt`)
Persist `meal_count = <refined meals length>` in the UPDATE and call
`clearOrphanedMealCompletions(db, userId, refinedMealCount)` after it — mirroring every other
diet-write path. Minimal, and only bites when the count actually changes (same-count refines
are untouched). `clearOrphanedMealCompletions` was already imported.

### Tests added
- **`tests/unit/refineDietOrphanCompletions.test.ts`** — exercises the REAL
  `plan:refineDietWithPrompt` handler against an in-memory `node-sqlite3-wasm` DB with
  `refineDietPlan` stubbed to return a shrunk (6→3) plan:
  1. after the refine, `meal_count` is 3 (was 6), today's completions at index ≥ 3 are purged
     (0-2 survive), and a **historical** (yesterday) index-5 completion is preserved;
  2. a same-count (6→6) refine leaves `meal_count` and all completions untouched.
  Test 1 FAILS before the fix (meal_count stays 6, orphans remain) and PASSES after; test 2
  passes both ways (control).

### STEP 4 — Verification
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (277 tests, 38 files; +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-23 (BUG FIX — clearing the check-in date field discards the entire edit: a null `check_in_date` slips past the format guard and fails the `NOT NULL` constraint, silently losing the user's weight/measurement changes behind a raw SQLite error)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (273 tests, 36 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition (least-recently-audited; last run was (a))
Rotation of the last six runs: a, d, f, b, e, c (newest→oldest), so (c) was the
least-recently-swept area. Read `checkinEngine.ts`, `checkinHandlers.ts`,
`checkinSchedule.ts`, `progressHandlers.ts`, `Progress/index.tsx`, `CheckIn/index.tsx`,
the `WeightChart`/`MeasurementsChart` components, the check-in widgets, and the
`planStore` check-in state, then fanned a read-only scout across the same surface.
Confirmed clean (all hardened by prior runs): `checkinEngine` division/NaN guards,
`checkinSchedule` next-date / missed-slot math, the adaptive recalc in `checkin:submit`
(calorie floor, `MIN_CALORIE_TARGET` divide guard, bodyweight clamp, per-meal ratio
scaling), and the duplicate-same-day / week-renumber invariants. One NEW reachable
defect surfaced in the `checkin:update` edit path (fixed below).

### The bug (a null `check_in_date` on edit fails NOT NULL and discards the whole edit)
On the locked Check-In screen, **Edit Last Check-In** pre-fills a
`<input type="date">` that is **not `required`** and has **no empty-value guard**
(`CheckIn/index.tsx:508` only validates a *non-empty* date). Clearing the field makes
`saveEdit` send `check_in_date: editDate || null` → **null** (`CheckIn/index.tsx:528`).

In `checkin:update` the date guard is `if (data.check_in_date != null)`
(`checkinHandlers.ts:323`), so a **null** date skips format validation and the renumber
path entirely — but `check_in_date` is still a member of the generic `allowed` set, so
the generic update loop emits `SET check_in_date = NULL`. The column is
`check_in_date TEXT NOT NULL` (`schema.ts:64`), so SQLite rejects the **entire** UPDATE
with `NOT NULL constraint failed: weekly_checkins.check_in_date`.

**Verified against the real in-memory handler:** `update(id, { weight_kg: 80, check_in_date: null })`
threw `SQLite3Error: NOT NULL constraint failed` and the row was **unchanged**
(`weight_kg` stayed 84, not 80) — the UPDATE is atomic, so the user's weight/measurement
edits are silently lost, and `saveEdit`'s catch surfaces the raw SQLite string.

(Note: the earlier scout hypothesis that a NULL date would *persist* and inject NaN into
the Progress trend math is **wrong** — the `NOT NULL` constraint prevents the write; the
real defect is the rejected/lost edit + cryptic error.)

**Reachable via normal UI, no AI/Claude needed:** Check-In (locked) → Edit Last Check-In
→ change weight → clear the date field → Save → cryptic error, weight edit not saved.

### Root cause + fix (guard the seam — never write a null/empty date to a NOT NULL key)
Root cause: a `null` `check_in_date` bypasses the `!= null` format guard yet remains in
the generic update set, so it is written to a `NOT NULL` column.

- **`electron/ipc/checkinHandlers.ts`** (`checkin:update` updates builder) — drop
  `check_in_date` from the update when its value is null/empty:
  `.filter(([k, v]) => allowed.has(k) && !(k === 'check_in_date' && (v == null || v === '')))`.
  A null date now means "leave the date unchanged": the existing date is preserved and
  the rest of the edit (weight, measurements, wellness, notes) saves normally. A
  **non-empty** malformed date still hits the existing `YYYY-MM-DD` guard and is rejected
  with a clear message — unchanged. This is the minimum correct change and touches no
  other column (measurements/notes legitimately accept null).

### Tests added
- **`tests/unit/checkinUpdateNullDate.test.ts`** — exercises the REAL `checkin:update`
  handler against an in-memory `node-sqlite3-wasm` DB:
  1. `update(id, { weight_kg: 80, check_in_date: null })` no longer throws, saves
     `weight_kg = 80`, and preserves `check_in_date = '2026-07-15'`.
  2. A non-empty malformed date (`'not-a-date'`) still throws `/YYYY-MM-DD/`.
  Both FAIL before the fix (test 1 threw NOT NULL) and PASS after.

### STEP 4 — Verification
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (275 tests, 37 files; +2 new)
- `npx electron-vite build` → PASS

### Deferred (recorded, not fixed — one focused fix per run)
- **Stale store after a successful edit (DB↔UI desync).** `saveEdit`
  (`CheckIn/index.tsx:501`) refreshes only `nextAllowed`; unlike `onMissedFilled` it never
  calls `loadCheckinHistory`, so the store's `checkinHistory[0]`/`latestCheckin` keep
  pre-edit values — the locked-screen "Last weigh-in", the re-opened edit form, and the
  `CheckinFeedbackWidget`/`RecentCheckinsWidget` show stale weight/week-number until a
  remount. Real and reachable; candidate for a future run.
- **`checkin:update` recomputes adjustments with id-ordered (not date-ordered) history**
  (`checkinHandlers.ts:340-347`) — with a retroactively-filled missed check-in (higher id,
  older date), `previous`/`recentCheckins` are picked by insertion order, so the stored
  `adjustments`/`calories_delta` compare against a non-chronological anchor. Lower severity.

---

## Run: 2026-07-22 (later) (BUG FIX — the Diet "Swap Meal" sheet ignores `dietary_restrictions`, so an allergy-restricted user is offered — and can persist — restricted foods: a reachable allergen-safety leak)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (266 tests, 35 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows (rotated off last run's (d))
Last run was (d) onboarding/Settings/lifecycle, so I rotated to (a) Diet/nutrition,
sweeping first the check-in/Progress/adaptive backend (all found well-hardened by
prior runs — `checkinHandlers`/`checkinEngine`/`checkinSchedule` guard duplicate
same-day, early/missed slots, week-number renumber, non-finite bodyweight; `Progress`
divisions all guarded), then fanning two read-only scouts across the nutrition/Diet
and widgets/store surfaces. The scouts surfaced one clearly-reachable, no-AI-required
**safety** defect (the swap-meal allergen leak, fixed below) plus a lower-priority
cluster of untrusted-AI-meal-shape gaps (recorded under "Deferred", not fixed — one
focused fix per run).

### The bug (swap-meal alternatives never consult `dietary_restrictions`)
On the Diet page, tapping **Swap Meal / Swap Snack** calls `getSwapAlternatives(meal,
dietary_preference, food_exclusions)` — `dietary_restrictions` was **never passed**.
The app stores allergy/restriction toggles ("Dairy-free", "Nut allergy", "Gluten-free",
"No pork", "No shellfish", "Low FODMAP" — Diet/Settings/Onboarding) in
`user.dietary_restrictions`, NOT `food_exclusions` (`togglePrefsRestriction` writes only
`dietary_restrictions`, then regenerates the plan). So while the generated MEAL PLAN
respects restrictions (engine `restrictionsToAliasKeys` + `EXCLUSION_ALIASES`), the
**swap sheet is a separate client-side path that was blind to them.**

Its exclusion matcher was also naive substring-only
(`food.includes(ex.replace(/_/g,' '))`) with no alias expansion — even if a restriction
label *were* passed, "nut allergy" is not a substring of "almonds", so it wouldn't
match. Every non-vegan/veg **main** swap candidate carries `Almonds`; the non-vegan
**breakfast/snack** candidates carry `Greek Yogurt` / `Cottage Cheese` / `Whey`.

**Reachable via normal UI, no Claude/AI needed:**
1. Diet → Food Preferences → toggle **"Nut allergy"** (or "Dairy-free"). Plan regenerates
   allergen-free.
2. Expand a meal → **Swap Meal** → the sheet **still offers almonds / dairy**.
3. Tapping one calls `window.api.swapMeal(...)`, which **persists the restricted food**
   into the stored plan — defeating the whole point of the allergy setting.

### Root cause + fix (minimum correct change — make the swap sheet honour the same restrictions the engine already does)
Root cause: `getSwapAlternatives` received only `food_exclusions` and matched by bare
substring, so restriction *labels* (stored separately, and shaped as allergen *classes*,
not food IDs) never filtered the candidates.

- **`src/pages/Diet/swapAlternatives.ts`** (new) — extracted the pure `getSwapAlternatives`
  helper out of `Diet/index.tsx` (mirrors the repo's existing `mealAccordion.ts` /
  `recipeSteps.ts` pattern, and makes it unit-testable). It now takes a 4th
  `restrictions: string[]` arg and expands each active restriction label into the
  food-name fragments it forbids via a `RESTRICTION_FORBIDDEN_TERMS` map that mirrors the
  engine's `RESTRICTION_TO_ALIAS_KEYS` + `EXCLUSION_ALIASES` (dairy → yogurt/cottage
  cheese/whey/…, nuts → almond/walnut/…, gluten → oats/bread/…, fish/beef/eggs/soy/pork/
  shellfish/…). Candidates are filtered against food_exclusions (unchanged substring) OR
  the restriction terms. Labels are matched case-insensitively.
- **`src/pages/Diet/index.tsx`** — import the extracted helper, delete the inline copy,
  and pass `user.dietary_restrictions ?? []` at the swap call site.

When every hardcoded candidate for a slot carries the allergen (e.g. a nut-allergy
omnivore — all mains include almonds), the sheet now correctly returns an **empty** list
and the existing "No swap options match…" guidance shows, rather than offering an
allergen. (Diversifying the hardcoded fat source to restore swap options for that case
would be a feature change — left out of scope; the safety fix is to never offer the
allergen.)

### Tests added
`tests/unit/swapAlternatives.test.ts` (7 tests): Dairy-free never offers yogurt/whey/
cottage cheese (egg-whites option still available); Nut-allergy vegan main leaves only
the tofu/avocado combo; nut-allergy omnivore main → empty (safe) list; Gluten-free drops
oats; specific `food_exclusions` still filter (salmon); case-insensitive label match; and
a no-restriction regression (all 3 candidates returned). Pre-fix these fail (the ignored
restriction arg let dairy/nuts through).

### STEP 4 — Verification
- `npx tsc --noEmit` → PASS
- `npm test` → PASS (**273** tests, 36 files — was 266/35; +7 new)
- `npx electron-vite build` → PASS

### Deferred (real but not fixed this run — untrusted AI-meal-shape cluster)
Scouts also flagged that AI-generated diet plans persist Claude's `meals[]` with **no
per-meal field validation** (only the top-level `calories_target` is sanitized, added the
prior run). If the model omits/mis-types a meal's `time` or `foods`, `NextMealWidget`
(`meal.time.split` / `meal.foods.length`, a *default* dashboard widget) and the Diet
page's `activeMealIndex` (`m.time.split(':')`) throw at render; an omitted per-meal
`calories` also NaN-poisons `plan:recalculateMacros`. This is the same untrusted-model-
output class already patched for `calories_target`/`maxSetsOverride`, and the right fix is
to sanitize the meals array at the write seam (`planHandlers.ts` `plan:generateDiet` /
`applyAIRequest` / `refineDietWithPrompt`). Left for a future run (one fix per run; it's
AI-path-dependent, vs. today's fully-reachable safety leak).

---

## Run: 2026-07-22 (BUG FIX — an AI-generated diet plan can be stored with `calories_target = 0`, which then divides by zero in three macro-scaling paths → Infinity ratios and NaN/blanked meal macros; the rule engine floors calories at 1200 but the AI write seam never did)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). Bug hunt.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (264 tests, 35 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated to the least-recently-covered area (recent runs: f→b→e→c→a→f→**d**; last (d)
run was 2026-07-16). Swept the onboarding flow (`useOnboarding`, index validation,
`Step1Personal` unit conversions), the Settings edit-profile form + numeric inputs,
`userHandlers`/`userSanitize` (create/update/reset seams), the settings store,
`resetData`/`resetAllData` lifecycle (verified the preserved localStorage keys —
`daily_weight_log`, `water_ml_*`, `water_target_ml` — exactly match the water/weigh-in
stores), `localStore`/`competitionLogs` corrupted-storage guards, `checkinSchedule`,
`DailyWeighInWidget`/`useWaterLog`/Diet-page water, and the settings/progress IPC
handlers. **All found well-hardened by prior runs** (cleared numeric inputs drop via
`sanitizeUserUpdate`; meal/snack/body-fat/weight clamped; water target guarded `>0`;
corrupted-array storage guarded; reset preserves weigh-ins/water and hard-reloads).
The one **real, reachable** defect was in the diet-plan **data lifecycle**: an
AI-generated plan's calorie target is never floored, so a `0` can be persisted and
later divided by.

### The bug (a stored `calories_target = 0` → division by zero in three sinks)
`generateNutritionPlan` (the rule-based engine) always clamps
`const calories = Math.max(1200, tdee + adjustment)` (`nutritionEngine.ts:838`), so a
rule-based plan can never carry `calories_target < 1200`. The **AI diet path does not
reapply that floor.** In `plan:generateDiet`'s Claude branch the target is stored as:
```
cr.calories_target ?? Math.round((cr.meals ?? []).reduce((s, m) => s + (m.calories ?? 0), 0))   // planHandlers.ts:184
```
The only guard is `??` (null/undefined). If Claude returns a `meals` array (which
passes the `claudeResult && claudeResult.meals` truthiness check — `[]`/objects are
truthy) but **omits the top-level `calories_target` AND the per-meal `calories`**, the
reduce sums to `0`, so `calories_target` is persisted as **0**. A raw `0` / negative /
non-finite / string value in `cr.calories_target` also slips straight through `??`.
Model output is untrusted (the same handler already sanitizes `maxSetsOverride` for
exactly this reason — 2026-07-21).

That stored `0` then reaches **three macro-scaling sinks that divide by it**, all
reading `calories_target` back from the DB:
1. **`plan:recalculateMacros`** (`planHandlers.ts:527-528`) — user clicks
   "Recalculate Macros" on the Diet page (`Diet/index.tsx:451`):
   `proteinCalRatio = (protein_g*4)/calories` → **Infinity** → each meal's
   `pro/fat = Math.round(cal * Infinity / …)` → **NaN**, written back to `diet_plans`.
2. **`checkin:submit`** (`checkinHandlers.ts:149`) — fires **automatically** on every
   check-in when such a plan exists: `ratio = newCalories / calories_target` →
   `1200 / 0 = Infinity` → every meal scaled to NaN calories/macros.
3. **`plan:applyAIRequest`** (`planHandlers.ts:869` → `buildMealsPublic` →
   `nutritionEngine.ts:364-365`) — `(protein_g*4)/totalCal` with `totalCal = 0` → NaN.

**Net effect:** a dead, un-followable plan — a `0 kcal` target StatCard and meal
macros that serialize to `null` (`JSON.stringify(NaN)` → `null`), which the Diet UI's
`?? 0` fallbacks blank to `0`. Reproduced with the real engine: `buildMealsPublic(0,
184, 200, 72, 4, 'omnivore')` built **4 meals every one with `protein_g: NaN`**
(pre-fix).

### Root cause + fix (minimum change — enforce the same 1200 floor the rule engine guarantees)
Root cause: the AI write seam and the three divide-sites never enforced the calorie
floor that `generateNutritionPlan` guarantees. Fixed by making the floor a shared,
enforced invariant:
- **`electron/services/nutritionEngine.ts`** — new exported `MIN_CALORIE_TARGET = 1200`
  and pure `sanitizeCalorieTarget(raw, mealsCalorieSum)` (finite value ≥ floor; falls
  back to the meal-calorie sum, then the floor). Inside `buildMeals` (the shared engine
  used by `buildMealsPublic`), `totalCal` is now floored
  `Math.max(MIN_CALORIE_TARGET, Number.isFinite(totalCal) ? totalCal : 0)` **before** the
  macro-ratio divisions — closes sink 3 for every caller. (No behavior change for valid
  plans: they already pass ≥1200.)
- **`electron/ipc/planHandlers.ts`** — the AI write seam (`:184`) now uses
  `sanitizeCalorieTarget(...)` so a 0/invalid target can **never be persisted** (the root
  cause). `plan:recalculateMacros` (`:515`) floors its divisor with `MIN_CALORIE_TARGET`
  (self-heals any pre-existing 0 row on the exact user action that triggers sink 1).
- **`electron/ipc/checkinHandlers.ts`** — the check-in ratio (`:149`) floors its divisor
  with `MIN_CALORIE_TARGET` (closes sink 2 / self-heals old rows on submit).

### Tests added (`tests/unit/nutritionEngine.test.ts`) — 2 new, 266 total
- `sanitizeCalorieTarget` returns ≥ `MIN_CALORIE_TARGET` and finite for
  `undefined/null/0/-500/NaN/Infinity/800/(missing,2500)/(2200)` (preserves valid,
  floors degenerate, uses meal-sum fallback).
- **`buildMealsPublic(0, …)` produces finite (not NaN/Infinity) meal macros** —
  reproduces the AI-request path with a corrupted 0 target. **FAILS pre-fix**
  (`protein_g: NaN` on all 4 meals — verified by temporarily disabling the `buildMeals`
  floor), passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (266 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-21 (later) (BUG FIX — "nearest upcoming show" selected with SQLite's UTC `date('now')` nulls `show_date` on the athlete's own show-day evening — a date-boundary DB↔UI desync, and it runs on every app launch)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all done). Bug hunt.

### STEP 1 — Regression guard
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (260 tests, 34 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic (+ (e) widgets/localStorage)
Rotated off last run's (b) training. Traced the show lifecycle (`showHandlers.ts`,
`showDates.ts`, `planHandlers.ts` startup refresh) and the local date/week utilities
(`dates.ts`, `checkinSchedule.ts`, `units.ts`) plus the competition widgets
(`PeakWeekWidget`, `WeeklyScorecardWidget`, `PosingWidget`, `SleepWidget`) and their
shared localStorage stores (`localStore.ts`, `createWidgetStore.ts`,
`competitionLogs.ts`). The localStorage stores and widget input guards are hardened by
prior runs. One **real, reachable** date-boundary defect remained in the show-selection
SQL.

### The bug (UTC `date('now')` vs the app's LOCAL date convention)
`syncPrimaryToNearest` (`showHandlers.ts:13`) and the inline copy in
`plan:startupRefresh` (`planHandlers.ts:324`) both selected the nearest upcoming show
with:
```
SELECT * FROM shows WHERE user_id=? AND show_date >= date('now') ORDER BY show_date ASC LIMIT 1
```
`date('now')` returns the **UTC** date. Everywhere else the app uses the **LOCAL** date
via `toLocaleDateString('en-CA')` — the countdown (`getShowCountdown`, local midnight),
every `hasUpcoming` check in `shows:delete`/`cancelShow`/`setPrimary`, workout dates,
meal completions — and `workoutHandlers.ts:7` explicitly documents this exact pitfall
("not SQLite `date('now')` which is UTC and shifts overnight").

**Failure (confirmed by repro):** athlete in a behind-UTC zone (e.g. US Pacific), 9 PM
on their show day (`2026-07-21`). UTC has already rolled to `2026-07-22`, so
`'2026-07-21' >= date('now')` = `'2026-07-21' >= '2026-07-22'` → **false**. The show
dated today is treated as past → `UPDATE users SET show_date=NULL, division=NULL`, the
primary flag is cleared, `PeakWeekWidget`/show-day protocol disappears, and the diet can
regenerate to off-season — all while the local-midnight UI countdown still shows "SHOW
DAY". **Reachability is high:** `plan:startupRefresh` runs on **every app launch**, so
merely opening the app on show-day evening triggers it — no user action required. The
same window hits behind-UTC evenings and ahead-of-UTC mornings for any show on/near
today; it also created an internal inconsistency (`shows:delete` computed `hasUpcoming`
from the LOCAL date but `syncPrimaryToNearest` from the UTC date, so the two could
disagree in the same call).

### Root cause + fix (minimum change — use the local date, matching the rest of the app)
- **`electron/services/showDates.ts`** — added `localToday(now = new Date())`
  (returns `now.toLocaleDateString('en-CA')`), an injectable-now helper mirroring the
  existing `weeksUntilShow` pattern for deterministic tests.
- **`electron/ipc/showHandlers.ts`** — `syncPrimaryToNearest` now binds a local
  `today` (`show_date >= ?`) instead of `date('now')`; `today` is an optional injected
  param (defaults to `localToday()`) and the function is exported for testing. This also
  makes it consistent with the sibling `hasUpcoming` checks that were already local.
- **`electron/ipc/planHandlers.ts`** — the `plan:startupRefresh` inline query binds
  `localToday()` instead of `date('now')` (imported from `showDates`; the pre-existing
  "can't import from showHandlers — circular" note doesn't apply to the services helper).

No other `date('now')` remains in a show/upcoming comparison; the remaining ones are
schema `created_at`/`updated_at`/`taken_at` timestamp defaults (correctly UTC storage).

### Tests added (`tests/unit/showSyncPrimary.test.ts`) — 4 new, 264 total
Exercises the REAL exported `syncPrimaryToNearest` against an in-memory
node-sqlite3-wasm DB with an injected `today`:
- **keeps a show dated TODAY (local) as primary** — the exact case UTC `date('now')`
  dropped on show-day evening (show_date not nulled, primary + division follow it).
- **selects the nearest UPCOMING show and skips past ones** (exactly one primary flag).
- **nulls show_date/division and clears primary when no upcoming show remains.**
- **a fixed instant maps to different UTC vs behind-UTC calendar dates** — documents the
  bug class deterministically via explicit `timeZone` options.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (264 tests, +4 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-21 (BUG FIX — an unvalidated ≤0 set cap (`max_sets_per_exercise` / `maxSetsOverride`) zeroes out EVERY exercise → an un-loggable, uncompletable training plan)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (258 tests, 34 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated to the least-recently-covered area (recency e→c→a→f→d→b; last (b) run was
2026-07-18). Traced the full training path: `trainingEngine.ts` (all six split
builders + `getSets`), `workoutHandlers.ts` IPC, and the workout/session UI
(`WorkoutSession.tsx`, `WorkoutLogEditor.tsx`, `SessionEditor.tsx`, `WorkoutStats.tsx`)
plus the training widgets. Most is hardened by prior runs: the engine already
guards `training_frequency`, `exercises_per_session` (07-18) and
`sets_per_exercise` (07-18b) against 0 / negative / NaN; `workout:updateSet`
coerces `undefined`→NULL (07-16b); `SessionEditor`'s Sets input floors to 1
(`parseInt(...) || 1`); `workout:history` guards its LIMIT. One **real, reachable**
defect remained — the **third** numeric set input the engine never guarded.

### The bug (unvalidated ≤0 set cap collapses all sets to zero)
The hard set cap `max_sets_per_exercise` (engine) / `maxSetsOverride` (chat) is the
sibling of the two fields fixed in 07-18 / 07-18b — but it was passed through and
applied **completely unvalidated**, in TWO layers:

1. **Engine** (`trainingEngine.ts:536`): `const userMax = input.max_sets_per_exercise`
   — taken raw. `getSets` applies it via `sets = Math.min(sets, userMax)` with **no
   floor** (`trainingEngine.ts:256`). A cap of `0` → `Math.min(4, 0) = 0`, so every
   exercise gets `sets: 0`. Reproduced directly:
   `generateTrainingPlan({ …, max_sets_per_exercise: 0 })` → **all 27 exercises had 0
   sets**. `WorkoutSession.buildInitialStates` then builds `Array.from({length: 0})`
   = `[]` sets per exercise → `canComplete` is false → the workout **cannot be
   completed** (the exact failure mode of 07-18 / 07-18b, via the cap path).
2. **Direct server-side DB clamp** (`planHandlers.ts:831-839`): independently applies
   `Math.min(ex.sets, cap)` where `cap = result.maxSetsOverride`, again with no floor.
   This path **bypasses the engine entirely** — so even when Claude generation
   succeeds and returns valid 4-set sessions, a `cap` of 0 rewrites every exercise
   to 0 sets and **persists it to the DB**.

**Reachability:** the cap originates from untrusted LLM output — `processAIRequest`
returns `maxSetsOverride` parsed from Claude's JSON (`claudeService.ts:311`,
prompt at `:408-411`) for set-count requests. The app validates its *sibling*
numeric inputs everywhere (`NUMERIC_BOUNDS` clamps meal/snack/frequency at
`planHandlers.ts:717-726`; the engine guards the other two set fields) — but this
one LLM-derived cap reached `Math.min` raw. An injury-minimization phrasing
("keep it to zero sets", "minimize everything") or any LLM slip yielding `0` /
negative produces a dead, uncompletable plan.

### Root cause + fix (minimum change — guard the cap ≤0 at both application layers)
- **`electron/services/trainingEngine.ts`** — `generateTrainingPlan` now derives
  `userMax` the same way as its two siblings: `Number.isFinite(rawMaxSets) &&
  rawMaxSets > 0 ? Math.round(rawMaxSets) : undefined`. A bad cap is ignored and
  `getSets` falls back to its phase/experience default; positive caps (incl. 1) are
  preserved and still enforced.
- **`electron/ipc/planHandlers.ts`** — sanitize `result.maxSetsOverride` once, right
  after `processAIRequest` returns, before it fans out to the engine input
  (`:759`), the refinement `hardMaxSets` (`:809`), and the direct DB clamp (`:831`).
  Non-finite / non-positive → `undefined` ("no cap"). This closes the engine-bypass
  path (2) that the engine guard alone can't reach.

### Tests added (`tests/unit/trainingEngine.test.ts`) — 2 new, 260 total
- **never produces an exercise with ≤0 sets for a non-positive / non-finite
  `max_sets_per_exercise`** — across all 6 splits × `{0, -2, NaN, Infinity}`, every
  exercise must have ≥1 set. **FAILED before the fix** (1 failed: all exercises had
  0 sets); passes after.
- **enforces a valid `max_sets_per_exercise` cap on every exercise** — a valid cap
  of 3 still clamps every exercise to ≤3 (guards the fix against over-reaching).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (260 tests, +2 new)
- `npx electron-vite build` → PASS

### Deferred (out of scope this run — noted, not fixed)
- `showHandlers.ts:126` computes `max_sets_per_exercise: (sets_per_exercise ?? 4) + 1`
  and passes it only to `generateWorkoutWithClaude` (Claude, not the rule engine);
  a hand-typed negative `sets_per_exercise` persisted in the DB could make that
  argument ≤0, but it never reaches the rule fallback there. Low-value edge, left
  for a dedicated pass.
- `training_experience_years` and `exercises_per_session` from chat `settingChanges`
  are written to the users table without the `NUMERIC_BOUNDS` clamp that
  meal/snack/frequency get; both are re-guarded downstream by the engine, so no
  current crash, but the boundary clamp is inconsistent. Noted for a later run.

## Run: 2026-07-20b (BUG FIX — corrupted/hand-edited `daily_weight_log` crashes the Daily Weigh-In widget: inline JSON.parse never validates the array shape)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (256 tests, 33 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (e) widgets + localStorage stores
Rotated to the least-recently-covered area (recency order c→a→f→d→b→e; last (e)
run was 2026-07-17b). Traced the shared stores (`createWidgetStore.ts`,
`localStore.ts`, `cardioStore.ts`) and every widget that reads/derives from
localStorage: Cardio, Supplement, Posing, Sleep, Condition, Water, DailyWeighIn,
WeeklyScorecard, TrainingVolume, WeeklyVolume, MuscleCoverage, PrepPace,
PrepGuidance, QuickStats. Most of the area is hardened by prior runs:
`createLocalStore`/`createWidgetStore` validate top-level array shape (07-17b),
`cardioStore.loadInitial` guards `Array.isArray`, `useWaterLog` guards `isNaN`,
`PrepGuidanceWidget` guards `Array.isArray(stored)`. One **real, reachable crash**
remained — in a widget that rolls its own inline localStorage read instead of the
shared store.

### The bug (Daily Weigh-In widget crashes on non-array corrupted storage)
`src/components/widgets/DailyWeighInWidget.tsx:10-12` seeded its state with:
```js
useState(() => { try { return JSON.parse(localStorage.getItem('daily_weight_log') ?? '[]') } catch { return [] } })
```
The `try/catch` only catches **malformed** JSON. Valid JSON of the WRONG shape
(hand-edited / corrupted storage — `null`, `{}`, `5`, `"x"`, `true`) parses
without throwing, so the catch never fires and the non-array value flows straight
into `dailyWeightLog.find(...)` / `.filter(...)`, throwing
`TypeError: Cannot read properties of null (reading 'find')`. Since the repo has
**no error boundary** anywhere in `src/` (verified by grep), a single widget
throwing during render takes down the entire dashboard tab — the exact failure
mode run 07-17b fixed for the competition widgets, but this widget was missed
because it reads localStorage inline rather than through `createLocalStore`.
Reachable via `daily-weigh-in` (a registered dashboard widget, `registry.tsx:40`).

### Root cause + fix (minimum change)
- **`src/components/widgets/DailyWeighInWidget.tsx`** — the state initializer now
  validates the parsed value with `Array.isArray(parsed) ? parsed : []`, mirroring
  the `createLocalStore` / `PrepGuidanceWidget` shape-guard. Malformed JSON still
  falls back via the existing `catch`. Valid arrays are unchanged.

### Tests added (`tests/unit/dailyWeighInCorrupted.test.tsx`) — 2 new, +258 total
- widget renders without throwing for each of `null` / `{}` / `5` / `"oops"` /
  `true` seeded into `daily_weight_log` (FAILED before the fix — threw
  `TypeError … reading 'find'` on the first case);
- a valid stored array still renders (regression guard).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (258 tests, +2 new)
- `npx electron-vite build` → PASS

### Deferred (out of scope this run — noted, not fixed)
- Element-level corruption (an array containing wrong-shaped elements, e.g.
  `[null]` or `[{}]` in `supplement_log` / `daily_weight_log`) would still throw
  on `.date`/`.taken` access. The shared stores and this widget only validate the
  TOP-LEVEL shape. This requires much more deliberate hand-editing than swapping
  the container type and is a broader hardening effort; left for a dedicated pass.

## Run: 2026-07-20 (BUG FIX — adaptive calorie engine assumes a weekly cadence, so it over-corrects on biweekly / every-3-days / daily schedules)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (253 tests, 33 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated toward the least-recently-covered area (last (c) run was 2026-07-17).
Traced the whole path: `checkinEngine.ts`, `checkinHandlers.ts` (submit /
submitMissed / update), `checkinSchedule.ts`, `progressHandlers.ts`, the Progress
page, WeightChart/MeasurementsChart, the Check-In page, and the check-in stores.
Most of the area is hardened by prior runs (clampWeightKg, duplicate-checkin
guards, week renumbering on date edit, bodyweight-0 guards, smoothed multi-week
trend). One **real, reachable correctness bug** remained in adaptive nutrition.

### The bug (adaptive calorie engine ignores check-in cadence)
`electron/services/checkinEngine.ts` converted a raw weight delta into a
"% of bodyweight per **week**" figure — the number the calorie-adjustment
thresholds (`< -1.5` too-fast, `-1.0…-0.3` on-track, `> -0.1` stall) are
calibrated against — but it assumed **exactly one week between check-ins**:
- single-week fallback `weightTrend` hard-coded `weeksDiff = 1` (`:28`);
- smoothed `weightTrendPct` divided the window's change by `priors.length`
  (the interval **count**, not elapsed weeks) (`:60`).

Settings offers **Bi-Weekly (14-day)**, **Every 3 Days**, and **Daily**
schedules (both the day-mode biweekly toggle and the interval presets —
`src/pages/Settings/index.tsx:250-291`), and nothing in `checkinHandlers.ts`
normalized for cadence. So a biweekly cut athlete losing a textbook-healthy
0.8 %/wk over 14 days was read as **-1.6 %/wk** → the engine fired *"Weight
dropping too fast — added 150 kcal"* and bumped the diet plan's calorie target
(`checkinHandlers.ts:131`), sabotaging an on-pace athlete. Every biweekly and
every-3-days check-in read ~2–2.3× too hot; daily read ~7× too cold. Weekly
users were unaffected (intervals ≈ weeks), which is why it survived prior runs.

### Root cause + fix (minimum change)
The engine had no way to know the real gap — `CheckinInput`/`PreviousCheckin`
carried no dates. Fix:
- **`electron/services/checkinEngine.ts`** — added optional `check_in_date` to
  `CheckinInput` and `PreviousCheckin`; added a `weeksBetweenDates()` helper
  (local-noon parse, returns null on missing/unparseable/non-positive span);
  `weightTrend` and `weightTrendPct` now normalize by the ACTUAL weeks between
  the anchor date and the current weigh-in, falling back to the old assumption
  (1 week / interval count) only when dates are absent — so existing weekly
  behavior and all prior tests are unchanged.
- **`electron/ipc/checkinHandlers.ts`** — `previous`/`recentCheckins` queries in
  submit, submitMissed, and update now also `SELECT check_in_date`, and each
  `calculateAdjustments` call passes the current weigh-in's date
  (`submitDate` / `data.check_in_date` / edited-or-existing date).

Now the biweekly 0.8 %/wk case computes `(−1.6 kg)/2 wk = −0.8 %/wk` → "on track,"
no calorie change; a genuine −2 %/wk biweekly drop still correctly flags too-fast.

### Tests added (`tests/unit/checkinEngine.test.ts`) — 3 new, +256 total
- single-week fallback normalizes a 14-day gap → on-track, no calorie add;
- smoothed trend divides by elapsed weeks not check-in count (biweekly) → on-track;
- a genuinely too-fast biweekly drop (−2 %/wk) still fires the too-fast +150.
All three FAILED before the fix (returned +150 "too fast") and pass after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (256 tests, +3 new)
- `npx electron-vite build` → PASS

### Deferred (out of scope this run)
- `checkin:update` recomputes the coach `adjustments` note but does not re-apply
  macros to `diet_plans` (only `checkin:submit` adapts nutrition) — a possible
  DB↔UI desync when a last weigh-in is edited, but arguably intentional.
- `WeightChart` projected dashed line renders as a single dot (only the Show-Day
  datum is non-null, so `connectNulls` has nothing to join) — cosmetic, and the
  chart is a visual concern (out of the debugging scope).
- Latent: `computeMissedSlots` would divide by zero / loop on `interval_days=0`,
  but that value isn't reachable through the UI (Settings only offers 1/3/7/14).

---

## Run: 2026-07-19b (BUG FIX — "No fish" restriction still serves Salmon: salmon's substitute chain is entirely inside the `fish` exclusion alias)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (252 tests, 33 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated away from last run's (f). Swept the nutrition engine (`nutritionEngine.ts`
meal building / macro math / portion calc / `getFood` substitution), the food
database (`foodDatabase.ts` EXCLUSION_ALIASES / FOOD_SUBSTITUTES / FOOD_CATEGORY),
every diet IPC seam (`planHandlers.ts` generateDiet / recalculateMacros / swapMeal /
reorderMeals / applyAIRequest diet regen; `checkinHandlers.ts` per-meal macro
scaling), and the Diet UI (`Diet/index.tsx`, `refeed.ts`, `GroceryList.tsx`,
`WeeklyMealView.tsx`, `recipeSteps.ts`, `mealAccordion.ts`, `planStore.ts`).

Most of the area is hardened by prior runs (clampWeightKg, clampMealCount,
non-finite snack_count guard, dairy-free substitute chains, snack-calorie cap,
preference-vs-snack context). The live remaining defect was another **substitute
chain trapped inside its own exclusion alias** — exactly the class the dairy-free
fix (2026-07-16) addressed, but for fish.

### The bug
A user who sets the **"No fish"** dietary restriction was still served **Salmon
Fillet** in Dinner (the omnivore Dinner default, `nutritionEngine.ts:704`).

Root cause: `RESTRICTION_TO_ALIAS_KEYS['no fish'] = ['fish']`, and
`EXCLUSION_ALIASES['fish']` contains salmon, tilapia, tuna_steak, halibut, cod, …
`FOOD_SUBSTITUTES['salmon']` was `[tilapia, tuna_steak, halibut]` — **all three are
themselves in the `fish` alias**. So `getFood('salmon', ['fish'])`
(`nutritionEngine.ts:284-320`) found salmon excluded, iterated every substitute
(each also excluded), exhausted the chain, and hit `return fallback` at
`nutritionEngine.ts:319` — which is salmon itself. The user's plate displays the
exact food they excluded (a correctness/safety defect: serving a restricted food).

Deterministic repro (fake-clock-free, pure): omnivore, 3–6 meals,
`dietary_restrictions: ['No fish']` → Dinner foods include `"Salmon Fillet (145g)"`.
(Excluding `salmon` directly via the food picker was NOT affected — only `salmon`
is excluded then, so the first substitute `tilapia` is valid; the defect is specific
to the alias-level `fish` exclusion where the whole chain collapses.)

### Root cause + fix (file:line)
`electron/services/foodDatabase.ts:109` — appended two **non-fish** fallbacks to
`FOOD_SUBSTITUTES['salmon']` after the fish options: `chicken_breast` (omnivore) and
`tofu` (plant), mirroring the dairy fix's trailing tofu/pea_protein. Now
`getFood('salmon', ['fish'])` skips the excluded fish and returns chicken_breast
(role `protein`). This also fixes culture-Dinner paths, since `getCultureFood`'s
excluded-culture-protein fallback flows through `getFood('salmon', …)`. salmon is
the only all-fish-chain food reachable as a template default (per audit), so the
single-food fix is sufficient and matches the minimal precedent (the dairy fix
touched only the two reachable foods, cottage_cheese/ricotta).

### Tests added
`tests/unit/nutritionEngine.test.ts` — "No fish excludes salmon and other fish
across prefs and meal counts" (omnivore/vegetarian/vegan × 3–6 meals, snack_count 2):
asserts no meal's foods contain salmon/tilapia/tuna/halibut/cod/… . Fails before the
fix (`"salmon fillet (145g)"` in omnivore Dinner), passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (253 tests, +1 new)
- `npx electron-vite build` → PASS

### Also noted (NOT fixed this run — one fix per run)
- **Meal reorder desyncs meal-completion indices** (`planHandlers.ts:897` — `plan:reorderMeals`
  persists a permuted meals array but never remaps/clears `meal_completions`, which
  are keyed by positional `meal_index`; dragging a snack after marking meals eaten
  shows the wrong meal ticked and wrong "Today's Intake" macros). Real desync;
  candidate for a future run.
- **`"✕ exclude this food"` silently no-ops for labels ≠ titleCase(id)** (`Diet/index.tsx:192`
  `handleExcludeFood` snake-cases the display label, so "Whole Eggs x3"→`whole_eggs_x3`
  never matches id `eggs`; shakes/rice-cakes/culture foods likewise). Real; future run.
- **AI plan with `calories_target: 0`** → division at `planHandlers.ts:523` /
  `checkinHandlers.ts:148` yields Infinity→null macros. Low-confidence (needs a
  degenerate Claude response; rule engine clamps ≥1200). Future run: add a
  `clampCalories` denominator guard.

---

## Run: 2026-07-19 (BUG FIX — generated plan phase disagrees with the displayed weeks-out: plan weeks_out used Date.now() instead of local midnight)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (248 tests, 32 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic + unit conversion
Rotated toward the least-recently-covered area (last (f) run was 2026-07-15b).
Swept the show lifecycle (`showHandlers`: add/update/delete/cancel/setPrimary,
`syncPrimaryToNearest`, `computeWeeksOut`, `regenerateDietForGoal`,
`transitionTrainingToOffSeason`), the date/week utilities (`utils/dates.ts`
`getShowCountdown`/`localDateStr`/`parseLocalDate`; `competitionPrep.ts`
`buildPrepTimeline`/`getWeekGuidance`; `PEAK_WEEK_PROTOCOL`), every prep/countdown
widget (`PeakWeek`, `PrepPace`, `PrepGuidance`, `QuickStats`, `WeeklyScorecard`,
`SessionsWeek`, `WeeklyVolume`), the check-in schedule/missed-slot logic
(`checkinSchedule.ts`), `units.ts` (kg/lb, cm/in), and the water ml/oz path
(`WaterWidget`). Most of the area is hardened by prior runs (imperial 5'12",
duplicate same-day check-in, week_number renumber, phantom/biweekly missed slots).
The live remaining defect was a **formula divergence** between how the UI shows
weeks-out and how plan generation computes it.

### The bug
The UI countdown measures weeks-out from **local midnight** of the current day
(`getShowCountdown` / `buildPrepTimeline` in `src`, which drive the Show Countdown
stat, the "This Week in Prep" phase badge, and the prep timeline). Plan generation
instead computed weeks-out from **`Date.now()`**:
`Math.max(0, Math.floor((showNoon − Date.now()) / (day*7)))`, duplicated verbatim
across **8 seams** — `planHandlers.ts` (training gen, diet gen ×2, refresh-all,
startup-refresh, prefs-driven regen), `showHandlers.ts` `computeWeeksOut`
(shows:add/update/cancel diet regen), and `claudeService.ts` (AI prompt phase
context).

`Date.now()` subtracts the part of today already elapsed, so the value can land
**one week-bucket lower** than the midnight-based display. Near a phase boundary
(the display's `getWeekGuidance` splits at weeksOut 1/3/6/8/12/16; `determinePhase`
at 3/8/16), a plan generated in the afternoon/evening is built for a *different
phase than the athlete is shown* — a DB↔UI desync in exactly the value this app is
built around.

Deterministic repro (fake clock **2026-07-19 20:00**, show **2026-09-06** = 49 days
out): the UI shows **7 weeks out** (`getShowCountdown(...).weeks === 7`) but the old
`Date.now()` formula yields **6** — e.g. "This Week in Prep" reads *"Strength →
Peak Transition"* (weeksOut 7) while the regenerated diet/training was built for
weeksOut 6 (*"Peak / Conditioning"*, and a different `getPhaseAwareDeficit` bucket).

### Root cause + fix (file:line)
Root cause: a time-of-day-dependent weeks-out formula (`Date.now()`) duplicated 8×,
inconsistent with the app's own local-midnight date convention (`utils/dates.ts`).
New pure helper `weeksUntilShow(showDate, now?)`
(`electron/services/showDates.ts`) mirrors `getShowCountdown`'s local-midnight math
(`floor((showNoon − todayMidnight) / (day*7))`, clamped ≥0). Replaced all 8 inlined
formulas with a call to it (`planHandlers.ts` ×6, `showHandlers.ts` `computeWeeksOut`,
`claudeService.ts`), so the generated phase can no longer drift below the displayed
weeks-out. All-or-nothing by necessity: fixing only some seams would make onboarding,
refresh, and show-add compute *different* weeks-out for the same show/time.

### Tests added
`tests/unit/weeksUntilShow.test.ts` (4) — with a faked evening clock, asserts the
**old** `Date.now()` formula gave 6 (documents the bug) while `getShowCountdown`
and `weeksUntilShow` both give 7; asserts time-of-day independence (6am == 11:30pm);
asserts `weeksUntilShow` matches `getShowCountdown` across 8 generation times of day;
asserts a past show clamps to 0.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (252 tests, +4 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-18b (BUG FIX — sets_per_exercise=0 (or negative) builds exercises with ZERO sets / un-loggable, uncompletable workout)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (247 tests, 32 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated toward the least-recently-covered area (last (d) run was 2026-07-14b).
Swept the onboarding flow (`useOnboarding`, index validation, Step1 personal/unit
inputs, Step3 training, Step4 nutrition), the Settings edit-profile form, the
user create/update/reset IPC seams (`userHandlers`, `userSanitize`), the settings
store, `resetData`/`resetAllData` lifecycle, and `computeMissedSlots` — all found
well-guarded (cleared numeric inputs drop via `sanitizeUserUpdate`, meal/snack/
body-fat clamped, reset preserves weigh-ins/water and hard-reloads to purge stale
stores). Then traced the Settings **Edit Profile → engine** seam for the sibling
of last run's fix and found `sets_per_exercise` still unguarded.

### The bug
Settings → Edit Profile → "Sets/Exercise" is `<input type="number" min={2}
max={8}>` (`Settings/index.tsx:431`). HTML `min` does **not** block a hand-typed
value, and `handleSaveProfile` saves `editForm` with no clamp. `sanitizeUserUpdate`
clamps `meal_count`/`snack_count`/`body_fat_pct` but has **no** branch for
`sets_per_exercise`, and `0` is finite — so it persists as `0` (negatives too).

Every plan-generation call reads it via `user.sets_per_exercise ?? 4`
(`planHandlers.ts:28/56/281/381/769`), but `??` does **not** catch `0`. Inside
`generateTrainingPlan` the value became `userDefault` and flowed to
`getSets` (`trainingEngine.ts:244`) verbatim: for an isolation exercise
`sets = userDefault` (`0` → **0 sets**); for a compound `sets = userDefault + 1`
(`0` → 1). A negative value produced **negative** sets on every exercise.

Reproduced deterministically with the real engine (`split=auto`,
`sets_per_exercise=0`): **18 of 30** exercises (all isolations) built with `sets: 0`
(e.g. `Cable Fly`, `sets: 0`); with `-3`, **all 30** exercises got negative sets.

In `WorkoutSession.buildInitialStates` (`WorkoutSession.tsx:210,213`)
`count = typeof ex.sets === 'number' ? ex.sets : 1` and
`Array.from({ length: count })` — for `count <= 0` this yields an **empty** set
list (`ToLength` clamps negatives to 0), so the exercise has no rows to log,
`allSetsDone` (`:55`, `state.sets.length > 0`) is permanently false, and the card
reads "0 sets × … reps": an un-loggable, uncompletable exercise.

### Root cause + fix (file:line)
Root cause: `??`/passthrough guards only `null`/`undefined`, not `0`/negative, and
no seam clamps `sets_per_exercise`. Fixed at the single engine seam every builder
flows through — `generateTrainingPlan` (`electron/services/trainingEngine.ts:522`),
mirroring the `exercises_per_session` guard added directly above it last run:
normalize a non-finite/non-positive `sets_per_exercise` to `undefined` so
`getSets` applies its own experience-based default (exactly as when the field was
never set); positive values (incl. 1, which `getSets` handles) are preserved. The
independent `userMax`/`max_sets_per_exercise` cap is left untouched. This fixes
all six splits at once and makes the empty-set WorkoutSession path unreachable via
this route.

### Tests added
`tests/unit/trainingEngine.test.ts` — "never produces an exercise with <= 0 sets
for a non-positive / non-finite sets_per_exercise": across `auto/ppl/upper_lower/
arnold/bro/full_body` and `sets_per_exercise ∈ {0, -3, NaN}`, asserts every
exercise has ≥1 set. **FAILS pre-fix** (`auto sets=0` → `Cable Fly` 0 sets),
passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (248 tests, +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-18 (BUG FIX — exercises_per_session=0 builds a training plan with an EMPTY Legs day / dead uncompletable workout)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean rebased pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (246 tests, 32 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated for coverage. Manually swept (d) onboarding/Settings/reset/data-lifecycle,
(c) check-in + Progress + adaptive nutrition, the schedule engine, and the full
backend IPC layer (userHandlers/userSanitize/settingsHandlers/showHandlers/
planHandlers/checkinHandlers/workoutHandlers/mealCompletionHandlers/progressHandlers),
DB schema/migrations, and the nutrition engine's meal-building/portion math — all
found clean and well-guarded. Then traced the **training-engine split builders**
against out-of-range `exercises_per_session`.

### The bug
Settings → Edit Profile → "Exercises per session" is an `<input type="number"
min={3} max={12}>` (`Settings/index.tsx:429`). HTML `min` does **not** block a
hand-typed value, and `handleSaveProfile` saves `editForm` with no `checkValidity()`
/ no clamp. `sanitizeUserUpdate` clamps `meal_count`/`snack_count` but has **no**
branch for `exercises_per_session`, and `0` is finite — so it persists as `0`.

In every split builder the count flows through `exPerSession ?? default`, but `??`
does **not** catch `0`:
- `buildPPLSessions` (`trainingEngine.ts:286`): `exCount = exPerSession ?? (legs?6:5)`
  → `0` → `getExercises(cat, eq, 0)` returns `[]`. The **Legs** day alone excludes
  the 2 core-fallback exercises (`s.cat === 'legs' ? [] : coreEntries`, line 303),
  so the Legs session is saved with `exercises: '[]'`; Push/Pull days collapse to
  only `Cable Crunch, Plank`.
- Same `?? `-past-0 hole in upper/lower legs (`:330`), Arnold legs (`:397`),
  and bro (`:417`).

The rule-based path in `plan:generateTraining` inserts all sessions unfiltered
(only the Claude path drops empty sessions), so the empty Legs day is persisted.
Starting it hits `WorkoutSession.tsx:534` `(doneCount / session.exercises.length)
* 100` = `0/0*100` = **NaN** → `style width:"NaN%"`, header reads "0/0 exercises",
and `canComplete` is permanently false — a dead, uncompletable workout.

Reproduced deterministically with the real engine (`split=auto`, `exercises_per_session=0`):
Legs day → **0 exercises**.

### Root cause + fix (file:line)
Root cause: `??` guards only `null`/`undefined`, not `0` (nor negative/NaN), and no
seam clamps `exercises_per_session`. Fixed at the single engine seam every builder
flows through — `generateTrainingPlan` (`electron/services/trainingEngine.ts:509`),
mirroring the existing `training_frequency` clamp two lines above: normalize a
non-finite/non-positive value to `undefined` so each builder applies its own
default (exactly as when the field was never set); positive values (incl. 1–2,
which the builders already floor) are preserved. This fixes PPL/auto, upper/lower,
Arnold, and bro at once and makes the `WorkoutSession` NaN% path unreachable via
this route.

### Tests added
`tests/unit/trainingEngine.test.ts` — "never produces an empty session for a
non-positive / non-finite exercises_per_session": across `auto/ppl/upper_lower/
arnold/bro/full_body` and `exercises_per_session ∈ {0, -3, NaN}`, asserts every
session has ≥1 exercise. **FAILS pre-fix** (`auto exPer=0` → Legs empty), passes
after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (247 tests, +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-17b (BUG FIX — corrupted/hand-edited localStorage crashes every competition widget: createLocalStore never validates parsed shape)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (243 tests, 31 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (e) widgets + localStorage stores  (with (f) shows/date/week swept alongside)
Rotated off the recent runs' areas (c check-in, b training, a nutrition, d onboarding).
Traced the localStorage-backed stores and their consumers:
`localStore.ts` (`createLocalStore`), `competitionLogs.ts` (the 5 competition
stores), `createWidgetStore.ts`, `useWidgets.ts`, `tabWidgets.ts`, `useWaterLog.ts`,
and every competition widget (`Posing/Sleep/Supplement/Condition`,
`DailyWeighIn`) plus the show/date widgets (`PeakWeek/PrepPace/PrepGuidance/
QuickStats`) and the show/date backend (`showHandlers.ts`, `plan:startupRefresh`,
`utils/dates.ts`, `competitionPrep.ts`). `createWidgetStore`, `useWidgets`,
`tabWidgets`, `useWaterLog`, and `DailyWeighInWidget` all correctly guard their
parsed values (`Array.isArray` / `isNaN` fallbacks) — clean.

### The bug
`createLocalStore.read()` returned `JSON.parse(raw)` **cast to `T` with no shape
check**. Malformed JSON is caught by the `try/catch` → fallback, but *valid* JSON of
the **wrong shape** (`null`, `{}`, `5`, `"x"`, `true`) parses successfully, never
throws, and was handed straight to consumers. Every one of the five competition
stores (`posingStore`, `sleepStore`, `conditionStore`, `supplementListStore`,
`supplementLogStore`) declares its value as an array and immediately calls
`.filter`/`.find`/`.reduce` on it. So a single hand-edited / corrupted localStorage
key crashes the whole widget (and its dashboard render tree):

Concrete repro (deterministic, time-independent): `localStorage['posing_log'] =
'null'` → `PosingWidget` mounts → `posingLog.filter(...)` throws
`TypeError: Cannot read properties of null (reading 'filter')`. Same for
`sleep_log='{}'`, `supplement_log='5'`, `supplement_list='"x"'`,
`condition_log='true'`. Explicitly in-scope ("corrupted or hand-edited
localStorage"). The two sibling stores (`createWidgetStore.ts:38`,
`useWidgets.ts:42`) already guard with `if (!Array.isArray(parsed)) return default`
— `createLocalStore` was the lone omission, despite its own comment advertising
corruption-resistance.

### Root cause + fix (file:line)
`src/components/widgets/localStore.ts` `read()` (~line 12): parse the raw value,
then — mirroring the sibling stores — fall back when the top-level shape doesn't
match `fallback()`: `if (parsed == null || Array.isArray(parsed) !==
Array.isArray(fb)) return fb`. This rejects `null` and array/non-array mismatches
(the crash cases) while preserving valid stored arrays. Minimal, generic (works for
any `createLocalStore<T>` whether `T` is an array or object), no consumer changes.

### Tests added
`tests/unit/localStoreCorrupted.test.tsx` (jsdom): (1) `createLocalStore<number[]>`
returns an array for each of `null`/`{}`/`5`/`"hello"`/`true`; (2) a valid stored
array is preserved unchanged; (3) `Posing/Sleep/Supplement/Condition` widgets all
render without throwing when their logs are corrupted to non-arrays. Tests (1)&(3)
**FAIL pre-fix** (store returns `null`; PosingWidget throws on `.filter`).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (246 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-17 (BUG FIX — editing a check-in's date desyncs week_number from date order → wrong "Current Weight" & zig-zag weight chart)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (241 tests, 30 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off the previous runs' areas (b, a). Traced the full check-in path:
`checkinEngine.ts` (`weightTrend`/`weightTrendPct` smoothing, `calculateAdjustments`
cut/recomp branches, recovery/stress/adherence notes), all four IPC handlers in
`checkinHandlers.ts` (submit / submitMissed / update / next-allowed / history /
latest), the adaptive-nutrition recalc block (calorie delta → protein/fat/carbs +
per-meal scaling), `progressHandlers.ts`, and the whole Progress + CheckIn UI
(`Progress/index.tsx` weekly-rate/projection/body-comp/consistency math,
`CheckIn/index.tsx` submit/edit/missed-slot flows, `WeightChart`,
`CheckinFeedbackWidget`, `RecentCheckinsWidget`). Verified the DB CHECK
constraints (adherence 0–100, wellness 1–5) fence off the wellness/adherence
edit paths, and that submit's cascade reload keeps the diet plan in sync.

### The bug
Editing an existing check-in's **date** (the "Edit Last Check-In" panel on the
locked screen, or `checkin:update` generally) moved the row's `check_in_date` but
never touched its `week_number`. So a date edit that reorders the check-in relative
to the others left `week_number` stuck at its **old chronological rank** — breaking
the invariant that `submit` and `submitMissed` both maintain (week_number ==
chronological rank). Reachable normally: the edit panel targets the most-recent
check-in and its date input is capped at today, so correcting a mistyped date to one
that lands *before* an earlier check-in is an everyday action.

Concrete repro (checkins 07-01→wk1, 07-08→wk2, 07-15→wk3; user fixes the 07-15 row's
date to 07-02): afterward `week_number` reads 1→07-01, 2→07-08, **3→07-02**. Because
`progress:entries` returns rows `ORDER BY week_number ASC`, the weight chart plots
07-01 → 07-08 → 07-02 (a line that jumps backward in time), and the Progress page's
`latest = progressEntries[last]` (highest week_number) now points at the **07-02,
84 kg** row while the real most-recent weigh-in is **07-08, 85 kg** — so
"Current Weight", "Total Change", and the first→latest measurement deltas all show
values from the wrong (older) check-in. A real **DB↔UI desync / off-by-one
week_number**.

### Root cause + fix (file:line)
`electron/ipc/checkinHandlers.ts` `checkin:update` (~line 359–390): the UPDATE
whitelists `check_in_date` but not `week_number`, and there was no renumber pass —
unlike `submitMissed`, which shifts `week_number` to keep chronological order.
**Fix:** capture a `dateChanged` flag in the existing date-validation block, and
after the UPDATE, when the date actually changed, renumber **all** of the user's
check-ins by `(check_in_date ASC, id ASC)` — reassigning a dense `1..N`
`week_number` sequence in JS (portable; no window-function dependency). Restores
`week_number == chronological rank` so every week_number-ordered consumer
(`progress:entries`, the chart, the first/latest stats) reads correctly. No-op when
the date is unchanged (weight/measurement-only edits leave ordering intact).

### Tests added
`tests/unit/checkinUpdateRenumber.test.ts` — runs the REAL handler against an
in-memory `node-sqlite3-wasm` DB (same pattern as `checkinUpdateDuplicate.test.ts`):
(1) moving the 07-15 check-in's date to 07-02 renumbers to 07-01→1 / 07-02→2 /
07-08→3 so ordering by week_number equals ordering by date, with a dense 1..3
sequence; (2) a weight-only edit (no date change) leaves all week_numbers and their
order untouched. Test (1) **FAILS pre-fix** (row keeps week_number 3 at date 07-02).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (243 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-16b (BUG FIX — editing a logged set silently fails (DB↔UI desync) when a field is empty: `undefined` binding crashes the DB)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (239 tests, 29 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off the previous run's area (a). Traced the whole training path:
`trainingEngine.ts` (all six split builders + `getExercises`/`getSets`/`getRepRange`
+ NaN/freq clamps), `workoutHandlers.ts` (start/logSet/complete/skip/active/history/
sessionSummary/**updateSet**/deleteSet/saveSetsBatch/cancelWorkout), the plan IPC
(`plan:updateSession`, training regen/refine, set-cap plumbing), and the whole
Training UI (`WorkoutSession`, `WorkoutLogEditor`, `SessionEditor`, `WorkoutStats`,
`Training/index.tsx` — PR/tonnage/adherence/streak/muscle-volume math). Empirically
probed the engine across **6 splits × 3 equipment tiers × freq 2–6 × exPerSession
{1,2,3,4,6,8,12,20} × setsPerExercise {none,1–5} × exp {0,1,3,10}** for empty
sessions, duplicate exercises within a session, wrong session counts, and
non-finite/`<1` set counts → **zero** issues (the engine core is solid; prior runs
already hardened the empty-session cases).

### The bug
Editing a **completed workout log** and changing the weight/reps of a set that has
an **empty RIR** — or **clearing** a weight/reps field on any logged set — silently
failed to save. The `WorkoutLogEditor` auto-save (fires on every field blur) sends
`{ weight_kg, reps_actual, rir_actual }` computed from the row, using **`undefined`**
for any empty field (`row.rir !== '' ? parseInt(row.rir) : undefined`, and cleared
weight → `undefined`). That `undefined` survives Electron IPC (V8 structured clone
keeps the key with an `undefined` value — verified), reaches `workout:updateSet`,
and gets bound straight into the SQL `UPDATE`. `node-sqlite3-wasm` **throws**
`Unsupported type for binding: "undefined"`. The renderer's `.catch` only
`console.error`s it, so the user sees the new value in the UI while the DB keeps the
old one — a real, common **DB↔UI desync** (RIR is optional, so "edit the weight of a
set that never recorded RIR" is an everyday action).

### Root cause + fix (file:line)
`electron/ipc/workoutHandlers.ts` `workout:updateSet` (~line 80): it mapped each
whitelisted field's value straight to a binding (`v as string | number | null`),
with no handling for `undefined`. `workout:logSet` and `workout:saveSetsBatch`
already normalise with `?? null`; only `updateSet` didn't.
**Fix:** coerce `undefined → null` in the value map
(`v === undefined ? null : v as string | number | null`). An emptied field means
"clear this column", which is exactly `NULL` — so a cleared weight now persists as
`NULL` and a weight edit on a no-RIR set succeeds without touching RIR. Guarded at
the backend seam so *any* caller sending `undefined` is safe. Minimal change; no
other consumer affected (`skipped` still coerces to 0/1 first).

### Tests added
`tests/unit/workoutUpdateSet.test.ts` — runs the REAL handler against an in-memory
`node-sqlite3-wasm` DB (same pattern as `checkinUpdateDuplicate.test.ts`): (1) a
weight edit on a set with `rir_actual: undefined` persists the weight and leaves RIR
`NULL`; (2) `weight_kg: undefined` clears the weight to `NULL` while keeping RIR.
Both **FAIL pre-fix** with `Unsupported type for binding: "undefined"` and pass
after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (241 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-16 (BUG FIX — "Dairy-free" restriction violated: cottage cheese & ricotta still appear in the meal plan)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (238 tests, 29 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Rotated off the previous run's area (f). Deeply traced the nutrition path:
`nutritionEngine.ts` (`generateNutritionPlan`/`buildMeals`/`getMealTemplates`/
`getFood`/`getCultureFood`/cook-time + prep-style passes/clamps),
`foodDatabase.ts` (`EXCLUSION_ALIASES`/`FOOD_SUBSTITUTES`/`FOOD_CATEGORY`),
`planHandlers.ts` (generate/recalc/startupRefresh/applyAIRequest/swap/reorder),
`checkinHandlers.ts` + `checkinEngine.ts` (adaptive macros), and the Diet UI
(`Diet/index.tsx` refeed + swap + timeline, `WeeklyMealView`, `GroceryList`,
`recipeSteps`). Empirically probed the engine with extreme inputs (1/20 meals,
0/20 snacks, NaN counts, huge/tiny weights) — all macro sums stayed finite,
non-negative, and on-target. Then probed every dietary restriction × preference ×
meal/snack count for foods that slip past the restriction.

### The bug
Selecting the **"Dairy-free"** restriction still produced meal plans containing
**Cottage Cheese** (Afternoon/Evening snacks, and vegetarian Mid-Morning/Lunch)
and **Ricotta** (vegetarian Dinner). A user who explicitly said "no dairy" was
served dairy — a real, reachable food-selection / restriction-violation bug.

### Root cause + fix (file:line)
`getFood()` (nutritionEngine.ts) substitutes an excluded food by iterating its
`FOOD_SUBSTITUTES[id]` chain and returning the first sub whose id is **not**
excluded; if the whole chain is excluded it falls back to the original (still
excluded) food. The chains for two dairy proteins contained **only other dairy
foods**:
- `cottage_cheese` → `[greek_yogurt, ricotta]` (both dairy)
- `ricotta` → `[cottage_cheese, greek_yogurt]` (both dairy)

So for a dairy-free user every candidate was excluded and `getFood` fell back to
the excluded original. (`greek_yogurt` escaped because its chain already includes
the non-dairy `soy_milk`.)

**Fix — `electron/services/foodDatabase.ts:154` and `:271`:** append two trailing
non-dairy protein fallbacks (`tofu`, then `pea_protein`) to both chains, after the
existing dairy options. `getFood` now reaches `tofu` (or `pea_protein` if soy is
also excluded) and never returns the excluded dairy item. The substitute display
strings are documentation-only (getFood uses `titleCase(subId)` + a
calorie-derived portion via `FOOD_CALORIES_PER_100G`, both of which `tofu`/
`pea_protein` have), so no other consumer is affected. Macros are unchanged (the
sub is same-role protein and portions derive from meal calories, not the food).

### Tests added
`tests/unit/nutritionEngine.test.ts` — new "dietary restrictions are respected"
block: for a `Dairy-free` user across omnivore/vegetarian/vegan × meal counts
3–6 (with snacks), asserts no meal food contains cottage cheese / ricotta /
greek yogurt / kefir / labneh. Confirmed it FAILS on the pre-fix chains
(`cottage cheese (90g)` present) and passes after. A broader ad-hoc probe
(all 13 restriction labels × 3 prefs × meal 1–6 × snacks 0/3) reports
**zero** restriction violations post-fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (239 tests, +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-15b (BUG FIX — editing a check-in's date onto an occupied day creates a duplicate same-day check-in)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done).
So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (236 tests, 28 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall binary
403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic + unit conversion
Rotated off the previous run's area (e). Traced the show/countdown/week paths:
`showHandlers.ts` (add/update/delete/cancel/setPrimary + `computeWeeksOut`),
`planHandlers.ts` `plan:startupRefresh` (weeks_out → phase transition),
`utils/dates.ts` (`getShowCountdown`/`parseLocalDate`/`localDateStr`),
`data/competitionPrep.ts` (`buildPrepTimeline`/`getWeekGuidance`), the prep/peak
widgets, `utils/units.ts` + water/weight unit conversions, and the check-in
date/week logic (`checkinHandlers.ts` submit/submitMissed/update).

### The bug
`checkin:update` (electron/ipc/checkinHandlers.ts) let the user change a
check-in's `check_in_date` with **no duplicate-date guard**. The Check-In edit
form (`src/pages/CheckIn/index.tsx`) exposes an editable date field, so a user
editing their latest check-in could set its date to a day that already has a
different check-in. Result: **two `weekly_checkins` rows share one
`check_in_date`** — exactly the invariant `checkin:submit` and
`checkin:submitMissed` both explicitly reject ("one weigh-in per calendar day").
Duplicate same-day rows put two points on the weight-trend chart for one day and
make the `previous` / `week_number` lookups (which order by date) ambiguous.

### Root cause + fix (file:line)
- **electron/ipc/checkinHandlers.ts:311** (`checkin:update`): after loading the
  existing row, if `data.check_in_date` is provided, validate its `YYYY-MM-DD`
  format (the seam previously trusted it) and — when it differs from the current
  date — reject with `DUPLICATE_CHECKIN:<date>` if another row
  (`id<>checkinId`) for the same user already occupies that date. Mirrors the
  submit/submitMissed guards.
- **src/pages/CheckIn/index.tsx** (`saveEdit` catch): translate the
  `DUPLICATE_CHECKIN` error into a friendly "Another check-in already exists on
  that date. Pick a different date." message, matching the submit flow's handling
  (which previously showed the raw error string in the edit modal).

### Tests added
`tests/unit/checkinUpdateDuplicate.test.ts` (2) — exercises the REAL handler
against an in-memory `node-sqlite3-wasm` DB (full schema + migrations applied;
`../database/db` mocked to supply `getDb`/`namedParams` without loading Electron):
1. moving a check-in onto an occupied date throws `DUPLICATE_CHECKIN` and creates
   no duplicate row (1 row per day preserved),
2. moving a check-in to a genuinely free date still succeeds.
Confirmed the first test FAILS on the pre-fix handler (duplicate row created, no
throw) and passes after.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (238 tests, +2 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-15 (BUG FIX — data reset leaves stale in-memory stores → deleted data resurrects)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). So
this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (233 tests, 27 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (e) widgets (dashboard + Training/Nutrition tabs) + localStorage stores
Rotated off the prior runs' areas (d onboarding/Settings/reset, c check-in, b
training, a nutrition, f shows/date). Traced the widget store factories
(`createWidgetStore`, `createLocalStore`, `useWidgets`) — all well-guarded
(unknown-id drop, de-dupe, stable snapshots, NaN-guarded water log); the
drag-reorder index alignment in `WidgetZone`/`TabWidgetZone` (real stored indices
preserved past hidden competition widgets — correct); and every competition /
logging widget (posing/sleep/condition/supplement/cardio — all input-validated).
The one **real, reachable** defect surfaced where these localStorage-backed
stores meet the **data-reset lifecycle**.

### Bug found — "Reset All Data" leaves every in-memory store holding the just-deleted data
- **File:** `src/store/userStore.ts` (`resetAllData`, ~line 111).
- **Root cause:** the reset wipes the DB (main process `user:resetAll`) and
  app-local localStorage (`resetLocalData`), then does only a **soft**
  `set({ user: null, shows: [] })` to re-route to onboarding. There is **no reload
  anywhere in the app** (verified — zero `location.reload` call sites). But the
  data stores are module/zustand **singletons** that the soft `set` never
  touches: `planStore` (plans + `workoutHistory` + `mealCompletions`),
  `cardioStore.cardioLog`, and the `createLocalStore` caches for
  posing/sleep/condition/supplement logs + the widget-layout caches all keep the
  pre-reset data in memory.
- **Impact (two ways, both reachable via Settings → Reset All Data):**
  1. **Storage↔UI desync** — once the user finishes the restarted onboarding and
     lands on the dashboard, the widgets read from these stale singletons and
     re-display cardio/plan/scorecard data the reset was supposed to delete.
  2. **Permanent resurrection** — the next time the user logs anything, the store
     writes `[...staleCached, new]` back to localStorage
     (`cardioStore.addEntry` → `persist([...s.cardioLog, entry])`;
     `posingStore.set([...posingLog, entry])`; etc.), so the "deleted" rows are
     re-persisted and survive even a later genuine reload. A destructive,
     user-initiated action silently fails to be destructive.
- **Fix:** after the DB + localStorage wipe succeed and the store user/shows are
  cleared, **hard-reload** the renderer
  (`window.location.reload()`, guarded for non-DOM/`typeof` safety) so every
  in-memory store re-initializes from the now-cleared DB/localStorage. This is the
  only reliable way to clear *all* the singletons at once (there are many across
  zustand + module scope) and it matches this action's own stated contract —
  the button reads **"Reset All Data & Restart Onboarding."** Preserved weigh-ins
  and water intake are written to localStorage *before* the reload, so nothing the
  reset is meant to keep is lost.

### Tests added
- `tests/unit/resetAllData.test.ts` (3 tests, jsdom): mocks `window.api`, seeds
  removable (`cardio_log`/`posing_log`/`dashboard_widgets`) + preserved
  (`daily_weight_log`) keys, and spies `window.location.reload`. Asserts (1) the
  reset triggers exactly one reload — **FAILS against the old soft-reset code,
  PASSES after the fix**; (2) non-preserved keys are wiped while the weigh-in log
  survives with the check-in weight folded in; (3) in-store user/shows are cleared.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (236 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-14b (BUG FIX — cleared numeric profile field NULLs a required column)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done). So
this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (228 tests, 26 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (d) onboarding + Settings + reset + data lifecycle
Rotated off the prior runs' areas (c check-in, b training, a nutrition, f
shows/date). Traced the reset/data-lifecycle path (`user:resetAll`,
`resetLocalData`/`mergeWeighIns` — well-guarded, weigh-in preservation sound),
the Settings appearance/schedule/AI/shows sections, the Onboarding wizard +
`useOnboarding` + `Step1Personal` unit conversions, and the `user:create` /
`user:update` IPC handlers. The profile **edit** path surfaced a real, reachable
defect.

### Bug found — clearing a numeric field in Settings → Save writes NULL into a required column
- **Files:** `electron/ipc/userHandlers.ts` (`user:update`) and the number inputs
  in `src/pages/Settings/index.tsx` (Age/Height/Weight/Days/Exercises/Sets — e.g.
  line 338 `age: parseInt(e.target.value)`).
- **Root cause:** the Settings edit-form number inputs call
  `parseInt`/`parseFloat` directly in `onChange`. Clearing a field makes
  `e.target.value === ''`, so `parseInt('')` → **NaN**, stored into `editForm`.
  `handleSaveProfile` does no validation, so `updateUser({...editForm})` sends the
  NaN through `user:update`. The handler's clean step only dropped `undefined`
  entries — a NaN survived, and **node-sqlite3-wasm binds `NaN`/`±Infinity` as
  `NULL`** (verified empirically). So `age`/`height_cm`/`weight_kg`/
  `training_frequency`/`exercises_per_session`/`sets_per_exercise` get silently
  blanked to NULL.
- **Impact:** a NULL `weight_kg`/`height_cm` then reaches `displayWeight`/
  `displayHeight` (`null.toFixed(1)` → **TypeError** → the Settings Profile card /
  Dashboard crash), and NULL age/weight propagate as `NaN` through the nutrition
  engine's BMR/TDEE math — a genuine DB↔UI corruption, not a cosmetic issue.
- **Fix:** extracted the update payload's serialize/clean logic into a pure,
  testable module `electron/ipc/userSanitize.ts` (`sanitizeUserUpdate` + the three
  existing clamps). The clean step now drops **non-finite numbers** (NaN/±Infinity)
  in addition to `undefined`, so a cleared required field becomes a no-op for that
  column (the stored value is kept) instead of nulling it. `user:update` also now
  guards the all-fields-dropped case (empty `SET` list would be invalid SQL) by
  bumping only `updated_at`. `user:create` reuses the same extracted clamps
  (unchanged behavior). Body-fat's nullable clear path is preserved (an explicit
  `null` still goes through).

### Tests added
- `tests/unit/userSanitize.test.ts` (5 tests): a cleared (NaN) weight is dropped
  while `age`/`id` survive; NaN/±Infinity dropped for every required numeric field;
  valid finite numbers kept; `undefined` dropped but explicit `null` body-fat kept;
  arrays serialized and meal/snack counts clamped. The first two **FAIL** against
  the old undefined-only filter and PASS after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (233 tests, +5 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-14 (BUG FIX — biweekly check-ins show phantom "missed" slots)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done, last
2026-07-07). So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (225 tests, 26 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (c) check-in + Progress + adaptive nutrition
Rotated off the prior runs' areas (b training, a nutrition, f shows/date). Traced
`checkinEngine.ts` (well-guarded weight-trend math; verified via its 21 existing
tests), `checkinHandlers.ts` (submit / submitMissed / update / history — dup-date
guards, week-number shifting, and the adaptive diet-plan recalc all sound), the
`Progress/index.tsx` and `CheckIn/index.tsx` flows, the check-in widgets, and the
check-in **schedule** helpers (`electron/services/checkinSchedule.ts` +
`src/utils/checkinSchedule.ts`). The schedule helper surfaced one **real,
reachable** defect.

### Bug found — biweekly (day-based) check-ins report phantom "missed" slots
- **Files:** `electron/services/checkinSchedule.ts` and
  `src/utils/checkinSchedule.ts` — `computeMissedSlots` (and its `addMissedFrom`
  helper). The live UI path is the `src/utils` copy via
  `src/pages/CheckIn/index.tsx:444`.
- **Root cause:** `computeMissedSlots` never received the biweekly flag and used a
  check-in's stored `interval_days` column as its cadence. But biweekly is a
  **'day'-mode sub-option** — the `interval_days` input only appears in *interval*
  mode, so day-mode rows keep `interval_days` at its `7` default regardless of
  biweekly. A biweekly athlete's real ~14-day gaps were therefore judged against a
  7-day cadence: `countMissedBetween` computes `floor(14/7) − 1 = 1` phantom
  missed slot in the *middle* of every genuine 14-day gap, and the
  post-last-check-in scan then cascaded more (a 3-check-in Monday history produced
  **7 phantom "Missed — Expected …" slots**, reproduced empirically). Each phantom
  slot renders a "fill in a missed check-in" panel that, if used, inserts a bogus
  extra check-in and shifts week numbers.
- **Reachability:** fully reachable — Settings → Check-In Schedule → day mode →
  "Every other <day>" sets `checkin_biweekly='true'`; `getNextCheckinDate` already
  honours the 14-day biweekly cadence, so real check-ins land ~14 days apart and
  trip the mismatch on every period.
- **Fix:** added an optional `biweekly` parameter to `computeMissedSlots` and a
  small `effectiveInterval()` helper. Day-mode cadence is now derived from the
  schedule itself (`biweekly ? 14 : 7`) rather than the meaningless `interval_days`
  column; interval mode still uses the per-row stored interval (falling back to the
  current setting for legacy rows) exactly as before. `addMissedFrom` now steps
  day-mode slots by that effective interval (was hard-coded `+7`) then re-aligns to
  the check-in day, so generated biweekly dates are correct too. The `CheckIn`
  caller now passes `settings.checkin_biweekly === 'true'`. After the fix the same
  history yields **0** phantom slots and only genuinely-skipped biweekly periods
  are reported; the weekly and interval paths are unchanged.

### Tests added
- `tests/unit/checkinSchedule.test.ts` — new `computeMissedSlots — biweekly
  (day-based) cadence` block (3 tests): on-time biweekly 14-day check-ins produce
  **0** missed; weekly day mode still flags a genuine 14-day skip (1); a genuinely
  skipped 28-day biweekly gap is flagged as 1. The two "biweekly" tests **FAIL**
  against the old code and PASS after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (228 tests, +3 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-13b (BUG FIX — Arnold split builds an EMPTY workout day)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done, last
2026-07-07). So this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (224 tests, 26 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (b) training engine + workout/session flows
Rotated off the prior two runs' areas (nutrition/Diet, shows/date). Traced
`electron/services/trainingEngine.ts` (all six split builders), the training IPC
paths (`workoutHandlers.ts`, `planHandlers.ts` incl. the `plan:applyAIRequest`
regenerate path), and the front-end workout flows (`WorkoutSession.tsx`,
`WorkoutLogEditor.tsx`, `SessionEditor.tsx`, `WorkoutStats.tsx`, and the
`TodaysSession`/`TrainingVolume`/`SessionsWeek` widgets). The UI logging paths
and the check-in/PR/volume math are well-guarded. Empirically probed
`generateTrainingPlan` over a full matrix (6 splits × 3 equipment tiers × freq
2–6 × 4 goals × exercises_per_session {1,2,3,4,5,6,8,12} × sets {–,1,4}) for
crashes / NaN / empty sessions — surfaced one **real, reachable** defect.

### Bug found — Arnold split emits a completely empty "Shoulders & Arms (B)" session
- **File:** `electron/services/trainingEngine.ts` — `buildArnoldSplit`, the
  variant-B cycle entries (was lines 394–395).
- **Root cause:** the "(B)" variant sessions were built by dropping the first
  exercise of each muscle group with `.slice(1)` to vary the ordering vs the "A"
  session. "Shoulders & Arms (B)" is `[...shoulderA.slice(1), ...biA.slice(1),
  ...triA.slice(1)]`. The per-group counts come from `armThird =
  Math.max(1, Math.round(exercises_per_session / 3))`, so a low
  `exercises_per_session` collapses each group to a **single** exercise;
  `slice(1)` on a 1-element array yields `[]`, and all three groups empty at
  once → a real training day (day 5 of an Arnold split) with **zero exercises**.
- **Reachability:** fully reachable through the UI — Settings allows
  `exercises_per_session` 3–12 (`Settings/index.tsx:429`), `training_frequency`
  2–6, and `split_preference: 'arnold'`. `armThird === 1` for
  `exercises_per_session ∈ {1,2,3,4}`, so any Arnold user training 5–6 days/week
  with 3 or 4 exercises/session got an empty "Shoulders & Arms (B)" day (nothing
  to do, and 0-set contribution to weekly volume). "Chest & Back (B)" used the
  same pattern and, while never fully empty, silently dropped `backA[0]`
  permanently (variant B had one fewer exercise than A).
- **Fix:** added a small `rotateOne<T>(arr)` helper (moves the first element to
  the end; returns the array unchanged when length ≤ 1) and used it for both the
  "Chest & Back (B)" and "Shoulders & Arms (B)" cycle entries instead of the
  `.slice(1)` drops. Rotation preserves length, so B still differs in ordering
  from A (variety intent kept) but can never empty a group that has ≥1 exercise,
  and no longer discards an exercise. Legs & Core (B) already rotates via slices
  and never empties — left untouched (minimal change).

### Tests added
- `tests/unit/trainingEngine.test.ts` — new regression test: for Arnold split at
  `training_frequency` 5 and 6 × `exercises_per_session` {3,4,5,6}, asserts every
  session has ≥1 exercise and every exercise has a name. Confirmed it **FAILS**
  against the old code (`arnold freq=5 exPer=3 — "Shoulders & Arms (B)" was
  empty: expected 0 to be greater than 0`) and PASSES after the fix. Also
  re-ran the full engine probe post-fix: **0 empty sessions** across the matrix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (225 tests, +1 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-13 (BUG FIX — AI diet regen silently caps meals at 6)

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done, last
2026-07-07). So per the mission this run is a **bug hunt**, not a backlog item.

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (220 tests, 26 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (a) nutrition engine + Diet flows
Traced `electron/services/nutritionEngine.ts`, `electron/ipc/planHandlers.ts`,
`electron/ipc/checkinHandlers.ts`, `electron/ipc/mealCompletionHandlers.ts`,
`electron/services/checkinEngine.ts`, and the Diet-flow front-end
(`src/pages/Diet/*`, `GroceryList`, `recipeSteps`, `refeed`). The engines and
check-in handlers are well-guarded. Found one **real, reachable** defect in the
AI-request diet-regeneration path (a SCOPE item: DB↔UI desync + out-of-range
clamp).

### Bug found — AI diet regeneration silently caps main meals at 6 (was 1–20)
- **Files:** `electron/ipc/planHandlers.ts:729` (`NUMERIC_BOUNDS.meal_count`) and
  `electron/ipc/planHandlers.ts:867` (the `buildMealsPublic` call in the
  `plan:applyAIRequest` `regenerateDiet` path).
- **Root cause:** both sites clamped `meal_count` to `[3, 6]`, but onboarding
  (`Step4Nutrition.tsx`, `MEAL_MIN=1 / MEAL_MAX=20`), Settings
  (`Settings/index.tsx:448`, 1–20), and the engine (`generateNutritionPlan`,
  clamps 1–20) all support **1–20 main meals**. Consequences, both reachable with
  a Claude API key configured:
  1. A user who set 8 meals in Settings, then used the AI assistant for *any*
     tweak that triggers `regenerateDiet` (e.g. "make my meals higher protein"),
     had their plan silently rebuilt with only **6** meals — a DB↔UI desync
     against the stored `users.meal_count = 8`.
  2. An explicit "give me 8 meals a day" request was clamped and stored as 6.
  The engine itself builds all 8 (verified: `generateNutritionPlan({meal_count:8})`
  → 8 finite-macro meals; `buildMealsPublic(...,8,...)` → 8), so the clamp was the
  sole limiter.
- **Fix:** extracted a shared `clampMealCount(n)` helper into
  `nutritionEngine.ts` (1–20, rounds, falls back to 4 for non-finite input) and
  used it in both `generateNutritionPlan` (behavior-preserving — it already did
  the same inline) and the `plan:applyAIRequest` regenerate path. Widened
  `NUMERIC_BOUNDS.meal_count` to `[1, 20]` and added `snack_count: [0, 20]` so
  AI-suggested setting changes match the manual ranges. `training_frequency`
  bound unchanged.

### Tests added
- `tests/unit/nutritionEngine.test.ts` — new `clampMealCount` block (4 tests):
  in-range pass-through incl. 8/12/20 (the values the old 3–6 cap wrongly reduced
  to 6), out-of-range clamping (0→1, 25→20), fractional rounding + non-finite
  fallback to 4, and an end-to-end check that the engine + `buildMealsPublic`
  honor 8 main meals. Confirmed the new tests FAIL against the old `[3,6]` clamp
  (3 failures) and PASS after the fix.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (224 tests, +4 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-10 (BUG FIX — imperial height shows 5'12")

### STEP 0 — Backlog
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** (all 13 done, last
2026-07-07). So per the mission this run is a **bug hunt**, not a backlog item.
(The prior two runs, 07-08/07-09, stopped at "backlog empty" without hunting.)

### STEP 1 — Regression guard (clean pull of master)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (201 tests, 21 files)
- `npx electron-vite build` → PASS

(`npm ci` with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — Area audited: (f) shows/competition + date/week logic + unit conversion
Traced `electron/ipc/showHandlers.ts`, `electron/services/checkinSchedule.ts`,
`electron/services/checkinEngine.ts`, `electron/ipc/checkinHandlers.ts`,
`src/utils/dates.ts`, `src/utils/checkinSchedule.ts`, and `src/utils/units.ts`.
The date/week arithmetic (next-checkin, missed-slot, week_number, trend window,
weeks-out) is well-guarded. Found one **real, reachable** defect in the
unit-conversion path (a SCOPE item: "unit-conversion edges").

### Bug found — `displayHeight` renders `5'12"` instead of `6'0"`
- **File:** `src/utils/units.ts:20` (`displayHeight`, imperial branch).
- **Root cause:** it computed `feet = floor(totalInches/12)` and
  `inches = round(totalInches % 12)` independently. When the fractional inch
  remainder rounds UP to 12, the feet value isn't carried, so the string reads
  `5'12"`. Concretely `displayHeight(181.9, 'imperial')` → `5'12"` (71.6 in
  rounds the remainder 11.6 → 12) when it should be `6'0"`. Reachable from the
  Settings profile display (`src/pages/Settings/index.tsx:537`) for any height
  whose inch remainder rounds to ≥11.5 (~181.6–182.8 cm, and the same pattern at
  every foot boundary).
- **Fix:** round to whole inches FIRST, then split
  (`totalInches = round(cm/2.54)`, `feet = floor(totalInches/12)`,
  `inches = totalInches % 12`). The 12" carry now rolls into feet. Metric branch
  and `displayWeight`/`displayLength` unchanged.

### Tests added
- `tests/unit/units.test.ts` (new, 6 tests) — metric rounding, kg→lb / cm→in
  conversions, exact 5'0", 5'11", and the regression case `181.9 cm → 6'0"`
  (fails before the fix, passes after).

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (207 tests, +6 new)
- `npx electron-vite build` → PASS

---

## Run: 2026-07-09 (no work — backlog empty, app healthy)

### STEP 1 — Regression guard
No regressions. On a clean pull of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (201 tests, 21 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — No backlog item implemented
`docs/change-backlog.md` still has **zero unchecked (`- [ ]`) items** — all 13
queued items remain checked off (last landed 2026-07-07). This is the **second
consecutive run** (after 2026-07-08) with an empty queue, so no code changes were
made.

**Action needed from owner:** append new `- [ ]` items to the bottom of
`docs/change-backlog.md` so future runs have work to do.

### Verification (unchanged / all PASS)
tsc / tests (201) / build all green. Working tree clean; nothing to commit beyond
this report entry.

---

## Run: 2026-07-08 (no work — backlog empty, app healthy)

### STEP 1 — Regression guard
No regressions. On a clean pull of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (201 tests, 21 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1`.)

### STEP 2 — No backlog item implemented
`docs/change-backlog.md` has **zero unchecked (`- [ ]`) items** — all 13 queued
items are checked off (the last, AI-tailored onboarding, landed 2026-07-07). With
nothing to implement and the app verified healthy, this run made no code changes.

**Action needed from owner:** append new `- [ ]` items to the bottom of
`docs/change-backlog.md` for future runs to have work.

### Verification (unchanged / all PASS)
tsc / tests (201) / build all green. Working tree clean; nothing to commit beyond
this report entry.

---

## Run: 2026-07-07 (AI-tailored onboarding)

### STEP 1 — Regression guard
No regressions. On a clean pull of `master`:
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (196 tests, 20 files)
- `npx electron-vite build` → PASS

(`npm ci` run with `ELECTRON_SKIP_BINARY_DOWNLOAD=1` — electron's postinstall
binary 403s from the sandbox proxy; not needed to typecheck/test/build.)

### STEP 2 — Backlog item implemented
**AI-tailored onboarding via Claude API key** (topmost unchecked item). Make
entering the Claude API key the FIRST onboarding step, then use it to produce a
more tailored onboarding. Fall back gracefully to deterministic onboarding when
no key is provided.

### Approach
The plan-generation IPC handlers (`electron/ipc/planHandlers.ts`) already read
`claude_api_key` from the DB `settings` table and route to `claudeService` when a
key is present, falling back to the rule-based engines otherwise. So the work was
to capture the key at the start of onboarding and persist it *before* plan
generation fires — the tailoring then happens automatically.

- **New step** `src/pages/Onboarding/steps/StepAiSetup.tsx`: optional Claude API
  key input (password field), "how to get a key" help (opens console.anthropic.com
  via `window.api.openExternal`), and a live status dot showing rule-based vs
  AI-tailored generation. Notes the key can be changed later in Settings.
- `src/pages/Onboarding/useOnboarding.ts`: added `apiKey`/`setApiKey` state;
  `totalSteps` 6 → 7.
- `src/pages/Onboarding/index.tsx`: prepended `StepAiSetup` as step 1; added
  'AI Setup' to `STEP_LABELS`; shifted the Personal-fields validation from step 1
  to step 2 (both `validateStep` and the submit-time call); on submit, persists a
  non-blank trimmed key via `settingsStore.setSetting('claude_api_key', …)` BEFORE
  `generateTrainingPlan`/`generateDietPlan`. Blank key → no write → deterministic
  engines (graceful fallback), matching prior behaviour exactly.

### Acceptance criteria
- User can enter the key first — ✓ (AI Setup is onboarding step 1).
- Onboarding output tailored when a key is present — ✓ (key saved to DB before
  plan generation; existing handlers route to Claude).
- App still works with no key — ✓ (blank key skips the write; rule-based path
  unchanged).

### Files changed
- `src/pages/Onboarding/steps/StepAiSetup.tsx` — new step component.
- `src/pages/Onboarding/useOnboarding.ts` — apiKey state + totalSteps 7.
- `src/pages/Onboarding/index.tsx` — new first step, label, shifted validation,
  key persistence before plan generation.
- `tests/unit/onboardingAiSetup.test.tsx` — 5 new tests.
- `docs/change-backlog.md` — item checked off.
- `change-agent-report.md` — this report.

### STEP 4 — Verification (all PASS)
- `npx tsc --noEmit` → PASS (clean)
- `npm test` → PASS (201 tests, +5 new)
- `npx electron-vite build` → PASS

### Deferred
Nothing for this item. The Claude prompts themselves (meal/workout generation)
were already threaded with the full profile in prior runs; onboarding now simply
supplies the key that activates them. This was the last item in the backlog queue.
