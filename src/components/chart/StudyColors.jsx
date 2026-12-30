import { useState } from 'react'
import { ChevronDown, RotateCcw } from 'lucide-react'
import { inksOf, studyColors } from '../../config/chartTools'
import { DRAWING_COLORS } from '../../utils/chartDrawings'

/**
 * The colours of one study, a row for each of its parts.
 *
 * Only one row is open at a time: a study such as Ichimoku has five, and five
 * grids of swatches would push its numbers off the screen.
 */
export default function StudyColors({ id, settings, onSetColor }) {
  const [open, setOpen] = useState(null)
  const colors = studyColors(id, settings)
  const own = settings.colors[id]

  return (
    <div className="cmp-params study-colors">
      <p className="study-colors-title">Colours</p>
      {inksOf(id).map(({ key, label }) => {
        const now = colors[key]
        const custom = !DRAWING_COLORS.includes(now)
        return (
          <div key={key}>
            <button
              type="button"
              className="study-color-row"
              aria-expanded={open === key}
              aria-label={`${label} colour`}
              onClick={() => setOpen(open === key ? null : key)}
            >
              <span>{label}</span>
              <i style={{ '--paint': now }} aria-hidden="true" />
              <ChevronDown size={12} aria-hidden="true" />
            </button>
            {open === key && (
              <>
                <div className="cdr-swatches" role="group" aria-label={`${label} colour`}>
                  {DRAWING_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className="cdr-swatch"
                      style={{ '--paint': c }}
                      onClick={() => onSetColor(id, key, c)}
                      aria-label={`Colour ${c}`}
                      aria-pressed={now === c}
                    />
                  ))}
                </div>
                <label className="study-custom">
                  <input type="color" value={now} onChange={(e) => onSetColor(id, key, e.target.value)} />
                  <span>Any colour</span>
                  {custom && <em>{now}</em>}
                </label>
              </>
            )}
          </div>
        )
      })}
      {own && (
        <button type="button" className="cmp-reset" onClick={() => onSetColor(id, null)}>
          <RotateCcw size={11} />
          <span>Theme colours</span>
        </button>
      )}
    </div>
  )
}
