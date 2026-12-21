// Cardio logging shares the `cardio_log` localStorage key across two screens with
// DIFFERENT models: the dashboard Cardio widget (`cardioStore`) stores MULTIPLE
// sessions per day, each with its own id (e.g. a morning LISS + an evening HIIT),
// and sums them; the Diet page shows a single "today's cardio minutes" stepper.
//
// The Diet page used `log.find(e => e.date === day)?.minutes` — only the FIRST
// session — so a day with [LISS 30, HIIT 20] read back as 30 instead of 50,
// undercounting today's and the week's totals. Its stepper write then rebuilt the
// day from that wrong baseline and collapsed every same-day session into one entry,
// so a "+5" tap stored 35 and permanently lost 15 real minutes.
//
// These helpers mirror the water-tracker fix (`nextWaterMl`): read the TRUE stored
// total so the two screens agree, and write non-destructively — other days are left
// exactly as they were. (A single-number stepper can only express a day total, so an
// explicit +/- tap does consolidate that day's sessions into one entry carrying the
// correct new total; it never silently drops minutes the way the old read did.)

export interface CardioLogEntry {
  id?: string
  date?: string
  type?: string
  minutes?: number
}

function entriesOf(log: unknown): CardioLogEntry[] {
  return Array.isArray(log)
    ? (log.filter((e) => !!e && typeof e === 'object') as CardioLogEntry[])
    : []
}

// Upper bound for a single stored cardio entry's minutes — the per-session cap
// cardioStore enforces on BOTH its write seam (addEntry/updateEntry) and its load
// seam (loadInitial → clampCardioMinutes). cardio.ts is the OTHER reader of the
// shared `cardio_log` key (the Diet page's today + weekly cardio totals, and the
// `current` baseline inside nextCardioLog), and it historically applied no upper
// clamp here — so a single entry whose minutes exceed this cap (a corrupt /
// hand-edited cell, or a transient >180 single-entry that a prior nextCardioLog
// consolidation wrote before cardioStore re-clamped it) was summed at FULL value
// on the Diet surface while the dashboard CardioWidget / WeeklyScorecardWidget
// (reading through cardioStore) showed the clamped 180 — a cross-surface desync on
// the same key. Capping each entry here makes the two readers agree. It is a
// no-op for every in-range session (<= 180): a legitimate day that totals MORE
// than the cap does so via MULTIPLE sessions each <= 180 (see nextCardioLog's
// "never destroys minutes above the cap" contract), which this per-entry cap never
// touches. Mirrors cardioStore's CARDIO_MAX_MINUTES.
const CARDIO_SESSION_MAX_MINUTES = 180

function minutesOf(e: CardioLogEntry): number {
  const m = Number(e.minutes)
  if (!Number.isFinite(m) || m <= 0) return 0
  return Math.min(CARDIO_SESSION_MAX_MINUTES, m)
}

// Total cardio minutes logged on `date`, summed across every session that day.
// A non-array / corrupt log, or entries with non-finite / non-positive minutes,
// contribute 0 (no throw).
export function cardioMinutesOn(log: unknown, date: string): number {
  return entriesOf(log)
    .filter((e) => e.date === date)
    .reduce((sum, e) => sum + minutesOf(e), 0)
}

// Apply a ±minute delta to `date`'s TOTAL cardio. Every entry on a DIFFERENT day is
// preserved verbatim; the target day collapses to a single entry carrying the new
// total (reusing an existing session's id/type so the store needn't re-migrate,
// defaulting to a fresh LISS entry). A zero total removes the day's entries. Returns
// the rewritten log and the new total.
//
// Clamp: the lower bound is always 0, but the upper bound is max(maxMin, current) —
// NOT a flat maxMin. The dashboard CardioWidget is an unbounded multi-session writer
// (several sessions/day, each up to 180 min, no daily cap), so a day can legitimately
// total more than this single-number stepper's maxMin. A flat `min(maxMin, …)` would
// yank such a day down to maxMin on ANY tap — even a "+" — silently destroying real
// logged minutes, the exact failure this helper promises it never causes. With the
// max(maxMin, current) bound: an at/under-cap day is still capped at maxMin by its own
// upward taps, while an over-cap day is only ever reduced by an explicit "-" tap (a
// "+" there is a no-op) and never below 0.
export function nextCardioLog(
  log: unknown,
  date: string,
  deltaMin: number,
  maxMin = 120,
): { log: CardioLogEntry[]; total: number } {
  const entries = entriesOf(log)
  const others = entries.filter((e) => e.date !== date)
  const todays = entries.filter((e) => e.date === date)
  const current = todays.reduce((sum, e) => sum + minutesOf(e), 0)
  const total = Math.max(0, Math.min(Math.max(maxMin, current), current + deltaMin))
  if (total <= 0) return { log: others, total: 0 }
  const id = todays.find((e) => typeof e.id === 'string')?.id
  const type = todays.find((e) => typeof e.type === 'string')?.type ?? 'LISS'
  const todayEntry: CardioLogEntry = id
    ? { id, date, type, minutes: total }
    : { date, type, minutes: total }
  return { log: [...others, todayEntry], total }
}
