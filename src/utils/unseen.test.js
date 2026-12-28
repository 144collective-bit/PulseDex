import { describe, expect, it } from 'vitest'
import { advanceSeen, countUnseen, formatUnseen } from './unseen'

const feed = (times, shown = times, key = 'new') => ({ key, times, shown })

describe('unseen arrivals', () => {
  it('counts nothing on the first load', () => {
    const feeds = { new: feed([30, 20, 10]) }
    expect(countUnseen(advanceSeen({}, feeds, 'koth'), feeds)).toEqual({ new: 0 })
  })

  it('counts what arrived while another panel was open', () => {
    const seen = advanceSeen({}, { new: feed([30, 20]) }, 'koth')
    const later = { new: feed([50, 40, 30, 20]) }
    expect(countUnseen(advanceSeen(seen, later, 'koth'), later)).toEqual({ new: 2 })
  })

  it('clears when the panel is opened, and stays clear after leaving it', () => {
    const later = { new: feed([50, 40, 30]) }
    const opened = advanceSeen({ new: 30 }, later, 'new')
    expect(countUnseen(opened, later)).toEqual({ new: 0 })
    expect(countUnseen(advanceSeen(opened, later, 'koth'), later)).toEqual({ new: 0 })
  })

  it('does not mistake an older page for new arrivals', () => {
    const paged = { new: feed([30, 20, 10, 9, 8, 7]) }
    expect(countUnseen({ new: 30 }, paged)).toEqual({ new: 0 })
  })

  it('leaves out arrivals the panel is filtering away', () => {
    expect(countUnseen({ new: 30 }, { new: feed([50, 40, 30], [40, 30]) })).toEqual({ new: 1 })
  })

  it('starts again when the panel reads a different feed', () => {
    const feeds = { new: feed([90, 80], [90, 80], 'new:activity') }
    expect(countUnseen(advanceSeen({ new: 30 }, feeds, 'koth'), feeds)).toEqual({ new: 0 })
  })

  it('returns the same marks when nothing moved, and survives an empty feed', () => {
    const seen = { new: 30 }
    expect(advanceSeen(seen, { new: feed([30, 20]), grad: null, activity: feed([], [], 'a') }, 'new')).toBe(seen)
    expect(countUnseen(seen, { grad: null, activity: feed([], [], 'a') })).toEqual({ grad: 0, activity: 0 })
  })

  it('caps what it prints', () => {
    expect([formatUnseen(7), formatUnseen(99), formatUnseen(100)]).toEqual(['7', '99', '99+'])
  })
})
