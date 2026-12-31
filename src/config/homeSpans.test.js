import { describe, expect, it } from 'vitest'
import { TOKEN_SPANS, spanWords, withinSpan } from './homeSpans'

const DAY = 86_400
const daily = (days) => Array.from({ length: days + 1 }, (_, i) => ({ time: i * DAY }))
const year = TOKEN_SPANS.at(-1)

describe('how far back a core token goes', () => {
  it('counts back from the newest candle', () => {
    expect(withinSpan(daily(400), year)).toHaveLength(365)
    expect(withinSpan(undefined, year)).toBeUndefined()
  })

  it('says a year only when there is one', () => {
    expect(spanWords(withinSpan(daily(400), year), year)).toBe('year')
    expect(spanWords(daily(183), year)).toBe('183 days')
    expect(spanWords(undefined, year)).toBe('year')
  })
})
