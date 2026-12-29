/**
 * Each indicator as a small picture of itself, in its own colours.
 *
 * Kin to the drawing tools' icons: what the study leaves on the chart, on a
 * 28 by 20 grid, at one weight.
 */
const [UP, DOWN, CYAN, GOLD, VIOLET, LIME, BLUE, ORANGE, ICE, PINK, AMBER] = [
  '#00ff9d', '#f43f5e', '#00e5ff', '#fbbf24', '#a78bfa', '#c6ff3d', '#3ba9ff', '#f97316', '#8fb4ff', '#ff7ac6', '#ffb86b',
]
const Line = ({ d, c, faint = false }) => <path d={d} stroke={c} opacity={faint ? 0.55 : 1} />
const Wash = ({ d, c }) => <path d={d} fill={c} opacity="0.22" stroke="none" />
const Bars = ({ list, c }) => list.map(([x, y, h]) => <rect key={x} x={x} y={y} width="2.6" height={h} rx="0.6" fill={c} stroke="none" />)
const Bounds = () => <path d="M2 5.5h24M2 14.5h24" stroke="currentColor" opacity="0.28" strokeDasharray="1.5 2" />

const DRAWN = {
  bollinger: <><Wash c={ICE} d="M2 6c6-5 9 3 13 2s7-5 11-5v14c-4 0-7-5-11-5s-7 6-13 3z" /><Line c={ICE} d="M2 6c6-5 9 3 13 2s7-5 11-5M2 15c6 3 9-3 13-3s7 5 11 5" /><Line c={AMBER} d="M2 11c6-1 9-.5 13-1s7 0 11 0" faint /></>,
  vwap: <><Wash c={LIME} d="M2 14c5 0 6-7 11-7s7 4 13-1v12H2z" /><Line c={LIME} d="M2 14c5 0 6-7 11-7s7 4 13-1" /></>,
  supertrend: <><Wash c={DOWN} d="M2 3l4 1 5 3v6H2z" /><Line c={DOWN} d="M2 3l4 1 5 3" /><Wash c={UP} d="M14 17l5-2 7-2V5H14z" /><Line c={UP} d="M14 17l5-2 7-2" /><circle cx="14" cy="17" r="1.6" fill={UP} stroke="none" /></>,
  sar: [[3, 5, DOWN], [7, 6, DOWN], [11, 8, DOWN], [15, 16, UP], [19, 14, UP], [23, 11, UP]].map(([x, y, c]) => <circle key={x} cx={x} cy={y} r="1.5" fill={c} stroke="none" />),
  ichimoku: <><Wash c={UP} d="M2 12c5-6 8-7 13-5s7-3 11-4v7c-5 0-6 4-11 4s-8 0-13 2z" /><Line c={UP} d="M2 12c5-6 8-7 13-5s7-3 11-4" /><Line c={DOWN} d="M2 16c5-2 8-2 13-2s6-4 11-4" /></>,
  profile: <>{[[3, 7], [7, 14], [11, 22], [15, 10]].map(([y, w]) => <rect key={y} x="2" y={y} width={w} height="2.6" rx="0.6" fill={w === 22 ? GOLD : VIOLET} opacity={w === 22 ? 1 : 0.65} stroke="none" />)}</>,
  volume: <><Bars c={UP} list={[[3, 12, 5], [13, 8, 9], [23, 5, 12]]} /><Bars c={DOWN} list={[[8, 10, 7], [18, 13, 4]]} /></>,
  rsi: <><Bounds /><Line c={VIOLET} d="M2 12c4 0 5-9 9-9s5 13 9 13 4-5 6-6" /></>,
  macd: <><Bars c={UP} list={[[12, 6, 5], [16, 4, 7]]} /><Bars c={DOWN} list={[[3, 11, 5], [7, 11, 3]]} /><Line c={CYAN} d="M2 15c7 1 9-11 15-11s6 3 9 4" /><Line c={ORANGE} d="M2 13c8 3 11-6 16-7s6 1 8 2" /></>,
  stoch: <><Bounds /><Line c={ORANGE} d="M3 14c5 0 6-9 11-9s6 9 12 8" faint /><Line c={CYAN} d="M2 15c4 0 5-12 9-12s6 13 15 11" /></>,
  mfi: <><Bounds /><Line c={LIME} d="M2 8c4 0 4 8 8 8s5-12 9-12 5 6 7 7" /></>,
  cci: <><Bounds /><Line c={BLUE} d="M2 10c3-7 5-7 8 0s5 7 8 0 5-6 8-2" /></>,
  willr: <><Bounds /><Line c={PINK} d="M2 5c4-3 6 1 8 7s6 5 8-1 5-7 8-6" /></>,
  adx: <><Line c={UP} d="M2 14c8 0 14-3 24-8" faint /><Line c={DOWN} d="M2 7c8 1 14 6 24 8" faint /><Line c={AMBER} d="M2 16c8 0 12-12 24-12" /></>,
  obv: <><Wash c={BLUE} d="M2 14l5-3 4 2 6-7 4 2 5-5v15H2z" /><Line c={BLUE} d="M2 14l5-3 4 2 6-7 4 2 5-5" /></>,
  atr: <><Wash c={AMBER} d="M2 13c5 0 6-9 11-9s7 8 13 8v6H2z" /><Line c={AMBER} d="M2 13c5 0 6-9 11-9s7 8 13 8" /></>,
}

export default function StudyGlyph({ id }) {
  return (
    <svg
      viewBox="0 0 28 20" width="28" height="20" className="study-glyph" fill="none" strokeWidth="1.5"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"
    >
      {DRAWN[id]}
    </svg>
  )
}
