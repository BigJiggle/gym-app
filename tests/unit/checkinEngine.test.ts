import { describe, it, expect } from 'vitest'
import { calculateAdjustments } from '../../electron/services/checkinEngine'

const GOOD_CHECKIN = {
  weight_kg: 84,
  training_adherence: 95,
  diet_adherence: 90,
  energy_level: 4,
  sleep_quality: 4,
  stress_level: 2
}

describe('checkinEngine', () => {
  it('returns an adjustments object with required fields', () => {
    const adj = calculateAdjustments(GOOD_CHECKIN, null, 2000, 'cut')
    expect(typeof adj.calories_delta).toBe('number')
    expect(typeof adj.cardio_change).toBe('string')
    expect(typeof adj.training_volume_change).toBe('string')
    expect(Array.isArray(adj.notes)).toBe(true)
    expect(adj.notes.length).toBeGreaterThan(0)
  })

  it('increases calories when weight drops too fast', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 82 },
      { weight_kg: 85, week_number: 1 },
      2000,
      'cut'
    )
    expect(adj.calories_delta).toBeGreaterThan(0)
    expect(adj.notes.some((n) => n.includes('too fast'))).toBe(true)
  })

  it('decreases calories when weight stalls', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 84 },
      { weight_kg: 84, week_number: 1 },
      2000,
      'cut'
    )
    expect(adj.calories_delta).toBeLessThan(0)
  })

  it('reduces training volume when recovery is poor', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, energy_level: 2, sleep_quality: 2 },
      null,
      2000,
      'cut'
    )
    expect(adj.training_volume_change).not.toBe('no change')
  })

  it('adds a note about high stress', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, stress_level: 4 },
      null,
      2000,
      'cut'
    )
    expect(adj.notes.some((n) => n.toLowerCase().includes('stress'))).toBe(true)
  })

  it('gives positive feedback for on-track weight loss', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 83.5 },
      { weight_kg: 84, week_number: 1 },
      2000,
      'cut'
    )
    expect(adj.calories_delta).toBe(0)
    expect(adj.notes.some((n) => n.includes('on track'))).toBe(true)
  })

  it('handles no previous checkin gracefully', () => {
    const adj = calculateAdjustments(GOOD_CHECKIN, null, 2000, 'cut')
    expect(() => calculateAdjustments(GOOD_CHECKIN, null, 2000, 'cut')).not.toThrow()
    expect(adj.notes.length).toBeGreaterThan(0)
  })

  it('flags low training adherence', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, training_adherence: 40 },
      null,
      2000,
      'cut'
    )
    expect(adj.notes.some((n) => n.toLowerCase().includes('training adherence'))).toBe(true)
  })

  it('flags low diet adherence', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, diet_adherence: 40 },
      null,
      2000,
      'cut'
    )
    expect(adj.notes.some((n) => n.toLowerCase().includes('diet adherence'))).toBe(true)
  })

  it('does not change calories for maintain goal with weight stable', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 85 },
      { weight_kg: 85, week_number: 1 },
      2500,
      'maintain'
    )
    expect(adj.calories_delta).toBe(0)
  })

  // Regression: a stalling cut stages a -100 kcal reduction, but low recovery
  // (energy+sleep too low) bumps calories back up by 100, netting a 0 delta that
  // leaves the diet target UNCHANGED and hides the success-screen "Calorie
  // Adjustment" box (it only renders when calories_delta !== 0). The feedback
  // notes must not then claim "reduced calories by 100 kcal" — that's a
  // note-vs-applied-delta desync (a value shown that doesn't match what's stored).
  it('does not claim a stall reduction that low recovery cancels (note matches applied delta)', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 84, energy_level: 2, sleep_quality: 2 },
      { weight_kg: 84, week_number: 1 },
      2000,
      'cut'
    )
    // stall (flat weight) wants -100; low recovery (recoveryScore 2 < 2.5) cancels
    // it back to 0 — so nothing is actually applied to the plan.
    expect(adj.calories_delta).toBe(0)
    // ...and the coaching note must reflect that: no false "reduced calories" claim.
    expect(adj.notes.some((n) => n.includes('reduced calories by 100 kcal'))).toBe(false)
    // recovery feedback (volume reduction) is still present.
    expect(adj.training_volume_change).not.toBe('no change')
  })

  // A real +100 recovery surplus (weight on-track / not being cut) is unaffected:
  // the delta still moves and the recovery note stays.
  it('still applies the +100 recovery surplus when no stall reduction was staged', () => {
    const adj = calculateAdjustments(
      { ...GOOD_CHECKIN, weight_kg: 83.5, energy_level: 2, sleep_quality: 2 },
      { weight_kg: 84, week_number: 1 },
      2000,
      'cut'
    )
    // on-track loss → cut branch leaves delta 0, low recovery adds +100.
    expect(adj.calories_delta).toBe(100)
    expect(adj.notes.some((n) => n.toLowerCase().includes('recovery'))).toBe(true)
  })

  describe('multi-check-in weight trend (adaptive)', () => {
    // A single noisy weigh-in (a 2 kg water spike last week) reads as a fast drop
    // week-over-week, but the multi-week trend is flat → the smoothed logic treats
    // it as a stall, not a "dropping too fast" event.
    const NOISY_PRIORS = [
      { weight_kg: 84.0, week_number: 3 }, // last week's water spike (most recent)
      { weight_kg: 82.2, week_number: 2 },
      { weight_kg: 82.1, week_number: 1 }, // oldest anchor
    ]

    it('single-week delta alone would add calories (too-fast) without trend context', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 82 },
        { weight_kg: 84, week_number: 3 },
        2000,
        'cut'
        // no recentCheckins → single-week fallback
      )
      expect(adj.calories_delta).toBe(150)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(true)
      expect(adj.notes.some((n) => n.includes('Weight trend'))).toBe(false)
    })

    it('smoothed trend treats the same weigh-in as a stall, not a fast drop', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 82 },
        { weight_kg: 84, week_number: 3 },
        2000,
        'cut',
        NOISY_PRIORS
      )
      expect(adj.calories_delta).toBe(-100)
      expect(adj.notes.some((n) => n.includes('stalling'))).toBe(true)
      expect(adj.notes.some((n) => n.includes('Weight trend'))).toBe(true)
    })

    it('adds calories when the trend (not just one week) is dropping too fast', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 80 },
        { weight_kg: 82, week_number: 3 },
        2000,
        'cut',
        [
          { weight_kg: 82, week_number: 3 },
          { weight_kg: 84, week_number: 2 },
          { weight_kg: 86, week_number: 1 },
        ]
      )
      // ~-2.5%/wk over the window → too fast
      expect(adj.calories_delta).toBe(150)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(true)
      expect(adj.notes.some((n) => n.includes('Weight trend'))).toBe(true)
    })

    it('leaves calories unchanged when the trend is on-track (0.3–1%/wk)', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 82 },
        { weight_kg: 82.6, week_number: 3 },
        2000,
        'cut',
        [
          { weight_kg: 82.6, week_number: 3 },
          { weight_kg: 83.2, week_number: 2 },
          { weight_kg: 83.8, week_number: 1 },
        ]
      )
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.toLowerCase().includes('on track'))).toBe(true)
    })

    it('falls back to the single-week delta with fewer than two priors', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 85 },
        { weight_kg: 85, week_number: 1 },
        2000,
        'cut',
        [{ weight_kg: 85, week_number: 1 }] // only one prior → no trend
      )
      expect(adj.calories_delta).toBe(-100)
      // single-week wording, not the trend label
      expect(adj.notes.some((n) => n.includes('Weight stalling'))).toBe(true)
    })

    it('ignores non-finite weigh-ins in the trend window', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 82 },
        { weight_kg: 84, week_number: 3 },
        2000,
        'cut',
        [
          { weight_kg: NaN, week_number: 3 },
          { weight_kg: 82.2, week_number: 2 },
          { weight_kg: 82.1, week_number: 1 },
        ]
      )
      // NaN dropped → two valid priors remain, trend still forms and reads a stall
      expect(adj.calories_delta).toBe(-100)
      expect(adj.notes.some((n) => n.includes('Weight trend'))).toBe(true)
    })

    // A single noisy weigh-in on the NEWEST slot (today's water/sodium day) must
    // not whipsaw the target. Athlete is cutting cleanly (83.0→82.6→82.3→82.0 over
    // the window) and today reads +2 kg of water (84.0). An endpoint-only slope
    // reads (84.0−83.0)/4wk ≈ +0.3 %/wk and wrongly fires a "stalling" −100 kcal;
    // a trend that reads ALL points sees the clean ~−0.3 %/wk loss and holds.
    it('does not read a stall when today is a one-off water spike over a clean cut', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 84.0 }, // today: +2 kg water
        { weight_kg: 83.0, week_number: 4 },
        2000,
        'cut',
        [
          { weight_kg: 82.0, week_number: 4 }, // most recent prior
          { weight_kg: 82.3, week_number: 3 },
          { weight_kg: 82.6, week_number: 2 },
          { weight_kg: 83.0, week_number: 1 } // oldest anchor
        ]
      )
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('stalling'))).toBe(false)
      expect(adj.notes.some((n) => n.toLowerCase().includes('on track'))).toBe(true)
    })

    // Symmetric case: a single dehydrated-LOW weigh-in on the newest slot must not
    // trigger the "dropping too fast" +150 kcal branch. Athlete is essentially
    // maintaining (82.5→82.3→82.1→82.0) and today reads a 5 kg dehydration low
    // (77.0). Endpoint slope reads (77.0−82.5)/4wk ≈ −1.8 %/wk → wrongly +150 kcal;
    // an all-points trend ignores the lone outlier.
    it('does not read a fast drop when today is a one-off dehydration low', () => {
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 77.0 }, // today: dehydrated low
        { weight_kg: 82.5, week_number: 4 },
        2000,
        'cut',
        [
          { weight_kg: 82.0, week_number: 4 }, // most recent prior
          { weight_kg: 82.1, week_number: 3 },
          { weight_kg: 82.3, week_number: 2 },
          { weight_kg: 82.5, week_number: 1 } // oldest anchor
        ]
      )
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(false)
    })
  })

  // A biweekly / every-3-days schedule (both first-class Settings options) means
  // consecutive check-ins are NOT one week apart. The %/week thresholds must be
  // normalized by the actual elapsed time between check-in dates, not assume one
  // week per interval — otherwise a textbook-healthy 0.8 %/wk cut reads as a
  // "dropping too fast" 1.6 %/wk event and the engine wrongly adds calories.
  describe('cadence-aware trend (non-weekly schedules)', () => {
    it('single-week fallback normalizes a 14-day gap by elapsed weeks', () => {
      // 100 kg athlete lost 1.6 kg over 14 days = 0.8 kg/wk ≈ 0.8 %/wk (on track).
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 98.4, check_in_date: '2026-01-15' },
        { weight_kg: 100, week_number: 1, check_in_date: '2026-01-01' },
        2000,
        'cut'
      )
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(false)
      expect(adj.notes.some((n) => n.toLowerCase().includes('on track'))).toBe(true)
    })

    it('smoothed trend divides by elapsed weeks, not check-in count (biweekly)', () => {
      // Three check-ins 14 days apart, steady 0.8 %/wk loss.
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 96.8, check_in_date: '2026-01-29' },
        { weight_kg: 98.4, week_number: 2, check_in_date: '2026-01-15' },
        2000,
        'cut',
        [
          { weight_kg: 98.4, week_number: 2, check_in_date: '2026-01-15' },
          { weight_kg: 100, week_number: 1, check_in_date: '2026-01-01' },
        ]
      )
      // oldest 100 kg on 01-01, current 96.8 kg on 01-29 → 28 days = 4 weeks.
      // (96.8-100)/4 = -0.8 kg/wk ≈ -0.8 %/wk → on track, no calorie change.
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(false)
    })

    it('still flags a genuinely too-fast biweekly drop', () => {
      // 100 kg → 96 kg over 14 days = 2 kg/wk ≈ 2 %/wk → genuinely too fast.
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 96, check_in_date: '2026-01-15' },
        { weight_kg: 100, week_number: 1, check_in_date: '2026-01-01' },
        2000,
        'cut'
      )
      expect(adj.calories_delta).toBe(150)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(true)
    })
  })

  // A SUB-WEEK cadence (Daily / Every-3-Days — both first-class Check-In Schedule
  // options) means the first follow-up check-in is only a day or two after the last.
  // The single-interval fallback (used until there are >=2 priors) divides the raw
  // weight delta by that fraction-of-a-week gap, amplifying ordinary overnight
  // water/glycogen noise 2-7x into an extreme %/wk that trips "too fast"/"stalling"
  // and whipsaws the stored calorie target off a single noisy weigh-in. The Progress
  // weekly-rate display already refuses a rate below one week of span
  // (computeWeeklyWeightRate's MIN_SPAN_WEEKS); the engine must defer too, or it
  // adapts off noise while the UI shows "collecting data".
  describe('sub-week cadence noise floor', () => {
    it('does NOT fire "dropping too fast" off a one-day water drop on a daily cadence', () => {
      // 84.0 -> 83.7 overnight (normal water loss). Raw: (-0.3)/(1/7 wk) = -2.1 kg/wk
      // ≈ -2.5 %/wk, which WITHOUT a span floor trips the too-fast +150 branch.
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 83.7, check_in_date: '2026-01-02' },
        { weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' },
        2000,
        'cut',
        [{ weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' }]
      )
      // Deferred: no weight-driven calorie change off a sub-week delta.
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(false)
      expect(adj.notes.some((n) => n.includes('holding calories steady'))).toBe(true)
    })

    it('does NOT fire "stalling" off a flat two-day weigh-in on an every-3-days cadence', () => {
      // 84.0 -> 84.0 two days apart. Raw would read ~0 %/wk and trip the stall -100
      // branch; with the span floor it defers instead.
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 84.0, check_in_date: '2026-01-03' },
        { weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' },
        2000,
        'cut',
        [{ weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' }]
      )
      expect(adj.calories_delta).toBe(0)
      expect(adj.notes.some((n) => n.includes('stalling'))).toBe(false)
      expect(adj.notes.some((n) => n.includes('holding calories steady'))).toBe(true)
    })

    it('still adapts once a full week has elapsed on a daily cadence (span >= 1 wk)', () => {
      // Exactly 7 days apart: real weekly signal, not noise. 84.0 -> 82.0 = -2.38 %/wk
      // → genuinely too fast → +150, as before.
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 82.0, check_in_date: '2026-01-08' },
        { weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' },
        2000,
        'cut',
        [{ weight_kg: 84.0, week_number: 1, check_in_date: '2026-01-01' }]
      )
      expect(adj.calories_delta).toBe(150)
      expect(adj.notes.some((n) => n.includes('too fast'))).toBe(true)
    })

    it('leaves legacy no-date rows on the unchanged 1-week assumption', () => {
      // No check_in_date on either side → the span floor cannot apply, so the single
      // -100 stall still fires exactly as before (regression guard for legacy data).
      const adj = calculateAdjustments(
        { ...GOOD_CHECKIN, weight_kg: 85 },
        { weight_kg: 85, week_number: 1 },
        2000,
        'cut',
        [{ weight_kg: 85, week_number: 1 }]
      )
      expect(adj.calories_delta).toBe(-100)
      expect(adj.notes.some((n) => n.includes('Weight stalling'))).toBe(true)
    })
  })
})
