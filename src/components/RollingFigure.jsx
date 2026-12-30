import { useState } from 'react'
import { nextMove, splitFigure } from '../utils/liveFigures'
import '../styles/token-hero.css'

/**
 * A figure whose digits roll into place like a counter.
 *
 * The real text stays in the page, so it can be read aloud, selected and
 * copied; the rolling strip is drawn over it in CSS. Pass `value` as well to
 * have it flash green or red whenever that number moves. `still` keeps the
 * flash and drops the rolling, for a list with many of them.
 */
export default function RollingFigure({ text, value, className = '', still = false }) {
  const [seen, setSeen] = useState(value)
  const [move, setMove] = useState({ tone: '', count: 0 })

  // Compared during render, so the flash starts on the same frame as the roll.
  if (value !== seen) {
    setSeen(value)
    setMove((last) => nextMove(last, seen, value))
  }

  return (
    <span className={`roll ${className}`}>
      {/* Keyed by the move, so each one starts its flash afresh. */}
      {move.count > 0 && <i key={move.count} className={`roll-flash ${move.tone}`} aria-hidden="true" />}
      {still ? text : splitFigure(text).map(({ char, digit }, i) => (
        digit === null
          ? <span key={i}>{char}</span>
          : <span key={i} className="roll-digit" style={{ '--digit': digit, '--place': i }}>{char}</span>
      ))}
    </span>
  )
}
