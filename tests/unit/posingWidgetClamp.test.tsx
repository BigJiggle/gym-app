// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { render, cleanup, fireEvent } from '@testing-library/react'
import PosingWidget from '../../src/components/widgets/PosingWidget'
import { posingStore, POSING_MAX_MINUTES } from '../../src/components/widgets/competitionLogs'

// Regression: the posing custom-minutes input (free `type="number"`, HTML max={120}
// that never blocks a typed/pasted value) only guarded NaN / <= 0, so a huge typed
// value persisted verbatim and rendered "· 99999 min this week". The write seam now
// clamps to POSING_MAX_MINUTES.

beforeEach(() => {
  localStorage.clear()
  posingStore.reset()
})
afterEach(() => cleanup())

describe('PosingWidget — huge custom minutes', () => {
  it('clamps a 99999-minute entry to the max instead of storing it verbatim', () => {
    const { getByText, getByPlaceholderText } = render(<PosingWidget />)

    // Open the custom-duration input.
    fireEvent.click(getByText('+ Custom duration'))
    const input = getByPlaceholderText('Minutes') as HTMLInputElement
    fireEvent.change(input, { target: { value: '99999' } })
    fireEvent.click(getByText('Save'))

    const stored = posingStore.getSnapshot()
    expect(stored).toHaveLength(1)
    expect(stored[0].minutes).toBe(POSING_MAX_MINUTES)
    // And the inflated "99999 min" readout is gone.
    expect(document.body.textContent).not.toContain('99999')
  })
})
