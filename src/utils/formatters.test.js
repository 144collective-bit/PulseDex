import { describe, expect, it } from 'vitest'
import { formatTradeTime } from './formatters'

describe('formatTradeTime', () => {
  const now = new Date(2026, 11, 29, 8, 30, 0)

  it('gives the clock alone for a trade made today', () => {
    const at = new Date(2026, 11, 29, 7, 5, 9)
    expect(formatTradeTime(at, now)).toBe(
      at.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    )
  })

  it('names the day for an older one, even a few hours back over midnight', () => {
    expect(formatTradeTime(new Date(2026, 11, 28, 23, 50, 0), now)).toContain('28')
    expect(formatTradeTime(new Date(2026, 11, 28, 23, 50, 0), now)).toMatch(/Dec/i)
  })
})
