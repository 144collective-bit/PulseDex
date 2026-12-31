import { describe, expect, it } from 'vitest'
import { FULL_BELOW, SLIM_ABOVE, nextSlim } from '../hooks/useSlimHeader'

describe('nextSlim', () => {
  it('stays full near the top and slims once scrolled', () => {
    expect(nextSlim(false, 0)).toBe(false)
    expect(nextSlim(false, SLIM_ABOVE)).toBe(false)
    expect(nextSlim(false, SLIM_ABOVE + 1)).toBe(true)
  })

  it('grows back only at the top', () => {
    expect(nextSlim(true, SLIM_ABOVE)).toBe(true)
    expect(nextSlim(true, FULL_BELOW)).toBe(false)
    expect(nextSlim(true, -40)).toBe(false) // iOS overscroll
  })

  it('does not flip while resting between the two thresholds', () => {
    const between = (SLIM_ABOVE + FULL_BELOW) / 2
    expect(nextSlim(true, between)).toBe(true)
    expect(nextSlim(false, between)).toBe(false)
  })
})
