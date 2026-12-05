import { useUserStore } from '../../store/userStore'
import { createLocalStore } from './localStore'

// Shared, reactive localStorage logs for the competition-only widgets. Posing
// and sleep are also read by the Dashboard "Weekly Prep Scorecard", so they use
// the shared external store to stay in sync when a widget logs an entry.

export interface PosingEntry { date: string; focus: string; minutes: number }
export interface SleepEntry { date: string; hours: number }
export interface ConditionEntry { date: string; tags: string[]; note: string }
export interface SupplementDay { date: string; taken: string[] }

export const DEFAULT_SUPPLEMENTS = ['Creatine', 'Fish Oil', 'Vitamin D', 'Multi-Vitamin']

// Entry sanitizers for the object-array logs. localStorage is user-editable, so a
// valid array can still carry a corrupt entry (a `null`, or an object missing a
// required field) that slips past localStore's top-level array guard and then
// crashes a widget's `.date`/`.tags`/`.taken` access. Each store drops entries
// that aren't well-formed so widgets always see the declared shape. (The string[]
// list just keeps the string members.)
const isObj = (e: unknown): e is Record<string, unknown> => typeof e === 'object' && e !== null
const strArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((t) => typeof t === 'string')

// Upper bound for a single logged posing session, matching the widget input's
// `max={120}`. HTML `max` never blocks a typed/pasted value, so the custom-minutes
// input's only guard was `isNaN(mins) || mins <= 0` (SleepWidget caps hours at 24;
// cardio minutes clamp to [1,180]) — a fat-fingered extreme ("1500" instead of
// "15", or a pasted "99999") persisted verbatim and inflated the badge and the
// "· N min this week" total. Clamp at the write seam so posing matches its siblings.
export const POSING_MAX_MINUTES = 120
// Returns a whole-minute value in [1, POSING_MAX_MINUTES], or null for a non-finite
// / non-positive (unusable) value so the caller skips the save — exactly as the
// old `isNaN || <= 0` guard did for those cases.
export function clampPosingMinutes(value: unknown): number | null {
  const n = Math.round(Number(value))
  if (!Number.isFinite(n) || n < 1) return null
  return Math.min(POSING_MAX_MINUTES, n)
}

// Load-seam sanitizer for posing_log. The WRITE seam (clampPosingMinutes, used by
// PosingWidget.logPosing) bounds every stored session to [1, POSING_MAX_MINUTES], but
// the old load filter (`validPosing`) only checked `Number.isFinite(e.minutes)` — so a
// corrupt / hand-edited posing_log carrying a finite-but-out-of-range minutes (99999,
// -30, 0) survived load and was summed into PosingWidget's "· N min this week" total
// (weekEntries.reduce((s,e)=>s+e.minutes,0)) and rendered verbatim, a load/write seam
// inconsistency. Mirror the cardio store's sanitizeEntries: clamp each entry's minutes
// on load and drop any entry whose minutes is unusable (non-finite / < 1), alongside the
// prior drop of non-object / missing-field entries. Shape-preserving for a valid,
// in-range log. (createLocalStore persists the cleaned value on the next set(), so the
// repair is not lost.)
function sanitizePosingEntries(raw: PosingEntry[]): PosingEntry[] {
  const out: PosingEntry[] = []
  for (const e of raw as unknown[]) {
    if (!isObj(e) || typeof e.date !== 'string' || typeof e.focus !== 'string') continue
    const minutes = clampPosingMinutes(e.minutes)
    if (minutes === null) continue
    out.push({ date: e.date, focus: e.focus, minutes })
  }
  return out
}
// Upper bound for a single night's sleep, matching the SleepWidget write seam
// (`logSleep` rejects `hours <= 0 || hours > 24`). Fractional hours (0.5 steps)
// are valid, so — unlike posing minutes — the value is NOT rounded.
export const SLEEP_MAX_HOURS = 24
// Returns hours in (0, SLEEP_MAX_HOURS], or null for a non-finite / non-positive
// (unusable) value so the caller drops the entry.
export function clampSleepHours(value: unknown): number | null {
  const n = Number(value)
  if (!Number.isFinite(n) || n <= 0) return null
  return Math.min(SLEEP_MAX_HOURS, n)
}

// Load-seam sanitizer for sleep_log. The WRITE seam (SleepWidget.logSleep) only
// stores hours in (0, 24], but the old load filter (`validSleep`) checked just
// `Number.isFinite(e.hours)` — so a corrupt / hand-edited sleep_log carrying a
// finite-but-out-of-range hours (999, -5, 0) survived load and inflated the
// SleepWidget "7 days avg" (recentWithData.reduce(...)/length) and rendered
// verbatim in the today badge and per-day cells, a load/write seam inconsistency.
// Mirror sanitizePosingEntries / the cardio store: clamp each entry's hours on
// load and drop any entry whose hours is unusable (non-finite / <= 0), alongside
// the prior drop of non-object / missing-date entries. Shape-preserving for a
// valid, in-range log. (createLocalStore persists the cleaned value on next set().)
function sanitizeSleepEntries(raw: SleepEntry[]): SleepEntry[] {
  const out: SleepEntry[] = []
  for (const e of raw as unknown[]) {
    if (!isObj(e) || typeof e.date !== 'string') continue
    const hours = clampSleepHours(e.hours)
    if (hours === null) continue
    out.push({ date: e.date, hours })
  }
  return out
}
function validCondition(e: unknown): e is ConditionEntry {
  return isObj(e) && typeof e.date === 'string' && strArray(e.tags) && typeof e.note === 'string'
}
function validSupplementDay(e: unknown): e is SupplementDay {
  return isObj(e) && typeof e.date === 'string' && strArray(e.taken)
}

export const posingStore = createLocalStore<PosingEntry[]>('posing_log', () => [], sanitizePosingEntries)
export const sleepStore = createLocalStore<SleepEntry[]>('sleep_log', () => [], sanitizeSleepEntries)
export const conditionStore = createLocalStore<ConditionEntry[]>('condition_log', () => [], (a) => a.filter(validCondition))
export const supplementListStore = createLocalStore<string[]>('supplement_list', () => [...DEFAULT_SUPPLEMENTS], (a) => a.filter((s): s is string => typeof s === 'string'))
export const supplementLogStore = createLocalStore<SupplementDay[]>('supplement_log', () => [], (a) => a.filter(validSupplementDay))

// A competition/show is "selected" when the user has at least one show (or the
// legacy single show_date on the profile). Competition-only widgets are hidden
// and left out of the Add Widgets catalog until this is true.
export function useHasShow(): boolean {
  const { shows, user } = useUserStore()
  return shows.length > 0 || !!user?.show_date
}
