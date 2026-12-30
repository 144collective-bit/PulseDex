/**
 * What colours the candles and the indicators come in.
 *
 * A study's parts are painted by role rather than by colour, and a theme says
 * what each role looks like. Within any one study the parts have to be told
 * apart in every theme, which `studyThemes.test.js` measures.
 *
 * Overbought and oversold are not here. They are the same orange and cyan
 * whatever the theme, because they say something about the reading.
 */

/** Candles stay green and red, except where those two cannot be told apart. */
const CANDLES = { rise: '#00ff9d', fall: '#f43f5e', price: '#00e5ff' }

/** The seven averages lead with their own colours; the rest share what follows. */
const NEON = {
  id: 'neon',
  name: 'Neon',
  ...CANDLES,
  up: '#00ff9d', down: '#f43f5e',
  cyan: '#00e5ff', gold: '#fbbf24', violet: '#a78bfa', lime: '#c6ff3d', ice: '#8fb4ff', pink: '#ff7ac6',
  amber: '#ffb86b', blue: '#3ba9ff', orange: '#f97316', trail: '#a78bfa',
  // Null leaves each average the colour it has always had.
  averages: null,
}

export const THEMES = [
  NEON,
  {
    id: 'ice',
    name: 'Ice',
    ...CANDLES,
    price: '#38bdf8',
    up: '#2ee6c0', down: '#a472ff',
    cyan: '#38bdf8', gold: '#ffffff', violet: '#c3d2ff', lime: '#8ff0ff', ice: '#6fb7ff', pink: '#c4a7ff',
    amber: '#ffffff', blue: '#3b9dff', orange: '#ffffff', trail: '#7d93b8',
    averages: ['#2ee6c0', '#3b9dff', '#ffffff', '#d9b8ff', '#7ddcff', '#a472ff', '#7d93b8'],
  },
  {
    id: 'sunset',
    name: 'Sunset',
    ...CANDLES,
    price: '#ffb92e',
    up: '#ffb92e', down: '#e8409a',
    cyan: '#ff6347', gold: '#fff6d6', violet: '#ffa3cf', lime: '#ffd166', ice: '#ff8f6b', pink: '#ff6f91',
    amber: '#fff6d6', blue: '#b98cff', orange: '#fff6d6', trail: '#9f8a94',
    averages: ['#ffb020', '#ff7a59', '#fff6d6', '#ff74b1', '#b98cff', '#e8409a', '#ffb199'],
  },
  {
    id: 'clear',
    name: 'Colour-blind',
    rise: '#2f9bff', fall: '#ff8a1f', price: '#f4f6fb',
    up: '#2f9bff', down: '#ff8a1f',
    cyan: '#f4f6fb', gold: '#ffe45c', violet: '#e6d0ff', lime: '#ffe45c', ice: '#8cc8ff', pink: '#f29bd0',
    amber: '#ffe45c', blue: '#8cc8ff', orange: '#ffe45c', trail: '#8f98a8',
    averages: ['#2f9bff', '#ffe45c', '#f4f6fb', '#ff8a1f', '#c85599', '#a9d6ff', '#a3ad9a'],
  },
]

const ink = (key, label, role) => ({ key, label, role })
const line = (role) => ink('line', 'Line', role)
const BARS = [ink('up', 'Rising bars', 'up'), ink('down', 'Falling bars', 'down')]
const SIDES = [ink('up', 'Uptrend', 'up'), ink('down', 'Downtrend', 'down')]

/** The parts of each study that take a colour. `up` and `down` are its two sides. */
export const STUDY_INKS = {
  // Not a study, but coloured like one. The trades and liquidity drawn round them follow.
  candles: [ink('up', 'Rising', 'rise'), ink('down', 'Falling', 'fall'), ink('line', 'Line and area charts', 'price')],
  ema: [line(null)],
  sma: [line(null)],
  bollinger: [ink('line', 'Bands', 'ice'), ink('middle', 'Middle', 'amber')],
  vwap: [line('lime')],
  supertrend: SIDES,
  sar: SIDES,
  ichimoku: [
    ink('line', 'Conversion', 'blue'), ink('base', 'Base', 'orange'), ink('lagging', 'Lagging', 'trail'),
    ink('up', 'Rising cloud', 'up'), ink('down', 'Falling cloud', 'down'),
  ],
  profile: [
    ink('line', 'Most traded', 'gold'), ink('value', 'Value area', 'violet'), ink('up', 'Bought', 'up'), ink('down', 'Sold', 'down'),
  ],
  volume: [...BARS, ink('average', 'Average', 'gold')],
  rsi: [line('violet'), ink('average', 'Average', 'gold')],
  macd: [line('cyan'), ink('signal', 'Signal', 'orange'), ...BARS],
  stoch: [ink('line', '%K', 'cyan'), ink('signal', '%D', 'orange'), ink('up', 'Cross up', 'up'), ink('down', 'Cross down', 'down')],
  mfi: [line('lime')],
  cci: [line('blue')],
  willr: [line('pink')],
  adx: [ink('line', 'ADX', 'amber'), ink('up', '+DI', 'up'), ink('down', '−DI', 'down')],
  obv: [line('blue')],
  atr: [line('amber')],
}

export const themeById = (id) => THEMES.find((t) => t.id === id) || NEON
