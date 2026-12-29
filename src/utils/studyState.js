/**
 * What a study's figures amount to, in a word or two.
 *
 * `tone` is how it is coloured. Overbought and oversold are hot and cold rather
 * than red and green: they say how stretched the price is, not which way it is
 * about to go.
 */
const say = (text, tone = 'flat') => ({ text, tone })

/** Above and below which each of these is called stretched. */
export const STRETCHED = { rsi: [70, 30], stoch: [80, 20], mfi: [80, 20], cci: [100, -100], willr: [-20, -80] }

/** From here up, ADX calls it a trend. */
export const TRENDING = 25

const beside = (price, level) => (price >= level ? say('Price above', 'up') : say('Price below', 'down'))

/**
 * `at` is the study's points on one bar, in the order its lines are drawn, and
 * `price` that bar's close. Null when there is nothing to say yet.
 */
export function studyState(kind, at, price) {
  const [a, b, c] = at.map((p) => p?.value)
  if (a === undefined) return null
  if (STRETCHED[kind]) {
    const [high, low] = STRETCHED[kind]
    if (a >= high) return say('Overbought', 'hot')
    return a <= low ? say('Oversold', 'cold') : say('Neutral')
  }
  switch (kind) {
    case 'supertrend':
    case 'sar':
      return at[0].up ? say('Uptrend', 'up') : say('Downtrend', 'down')
    case 'ema':
    case 'sma':
    case 'vwap':
    case 'profile':
      return beside(price, a)
    case 'bollinger':
      if (price > b) return say('Above the bands', 'hot')
      if (price < c) return say('Below the bands', 'cold')
      return price >= a ? say('Upper half', 'up') : say('Lower half', 'down')
    case 'ichimoku': {
      const [top, bottom] = [at[2]?.value, at[3]?.value]
      if (top === undefined || bottom === undefined) return null
      if (price > Math.max(top, bottom)) return say('Above the cloud', 'up')
      return price < Math.min(top, bottom) ? say('Below the cloud', 'down') : say('In the cloud')
    }
    case 'macd':
      // The bars are the line less its signal, so they carry the answer.
      return a >= 0 ? say('Rising momentum', 'up') : say('Falling momentum', 'down')
    case 'adx':
      if (a < TRENDING || b === undefined || c === undefined) return say('No clear trend')
      return b >= c ? say('Strong uptrend', 'up') : say('Strong downtrend', 'down')
    case 'volume':
      return b > 0 ? say(`${(a / b).toFixed(1)}× average`, a >= b * 2 ? 'hot' : 'flat') : null
    case 'obv':
      if (at[0].was === undefined || a === at[0].was) return null
      return a > at[0].was ? say('Buyers leading', 'up') : say('Sellers leading', 'down')
    case 'atr':
      return price > 0 ? say(`${((a / price) * 100).toFixed(1)}% of price`) : null
    default:
      return null
  }
}

/**
 * Where one line passes another, between the bars rather than on one.
 *
 * Both are runs of points carrying the bar they belong to. Touching is not
 * crossing: it counts once the lines come out on the other side, and `on` is
 * the bar where they had.
 */
export function crossings(line, other) {
  const level = new Map(other.map((p) => [p.index, p.value]))
  const out = []
  let last = null
  for (const p of line) {
    const gap = p.value - level.get(p.index)
    if (!gap) continue
    if (last && gap > 0 !== last.gap > 0) {
      const t = last.gap / (last.gap - gap)
      out.push({
        index: last.index + (p.index - last.index) * t,
        value: last.value + (p.value - last.value) * t,
        up: gap > 0,
        on: p.index,
      })
    }
    last = { index: p.index, value: p.value, gap }
  }
  return out
}

/** The bars on which a two-sided study changed its mind. */
export const flips = (points) => points.filter((p, i) => i > 0 && p.up !== points[i - 1].up)
