import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { studyColors } from '../../config/chartTools'
import { THEMES } from '../../config/studyThemes'
import StudyColors from './StudyColors'

/** What stands for a theme: its two sides, and the lines seen most. */
const SHOWN = ['up', 'down', 'cyan', 'violet', 'gold']

/**
 * Every indicator recoloured at once, and the candles on their own. Only the
 * colour-blind theme brings candles of its own.
 *
 * A theme takes the place of colours the reader chose one at a time, or a tap
 * would leave half the chart as it was. So the tap can be taken back.
 */
export default function ThemePicker({ settings, onUpdate, onSetColor }) {
  const [before, setBefore] = useState(null)
  const [candles, setCandles] = useState(false)
  const { up, down } = studyColors('candles', settings)
  const chosen = Object.keys(settings.colors).length > 0

  const pick = (theme) => {
    if (theme === settings.theme && !chosen) return
    setBefore(chosen ? { theme: settings.theme, colors: settings.colors } : null)
    onUpdate({ theme, colors: {} })
  }

  return (
    <>
      <p className="cmp-group">Colour theme</p>
      <div className="study-themes" role="group" aria-label="Colour theme">
        {THEMES.map((t) => (
          <button key={t.id} type="button" aria-pressed={settings.theme === t.id} onClick={() => pick(t.id)}>
            <span aria-hidden="true">
              {SHOWN.map((role) => <i key={role} style={{ background: t[role] }} />)}
            </span>
            {t.name}
          </button>
        ))}
      </div>
      {before && !chosen ? (
        <p className="study-themes-note" role="status">
          This replaced the colours you had picked.{' '}
          <button
            type="button"
            onClick={() => {
              onUpdate(before)
              setBefore(null)
            }}
          >
            Undo
          </button>
        </p>
      ) : (
        chosen && <p className="study-themes-note">Some colours are your own. Pick a theme to replace them.</p>
      )}
      <button type="button" className="study-candles" aria-expanded={candles} onClick={() => setCandles(!candles)}>
        <span>Candle colours</span>
        <i style={{ background: up }} aria-hidden="true" />
        <i style={{ background: down }} aria-hidden="true" />
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      {candles && <StudyColors id="candles" settings={settings} onSetColor={onSetColor} />}
    </>
  )
}
