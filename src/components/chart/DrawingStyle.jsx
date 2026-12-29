import { useEffect, useRef } from 'react'
import { Copy, Trash2, X } from 'lucide-react'
import {
  DRAWING_COLORS, DRAWING_GRADIENTS, FIB_LEVELS, FILLS, LINE_ENDS, LINE_STYLES, LINE_WIDTHS, MAX_NOTE, TOOLS,
  styleOptions,
} from '../../utils/chartDrawings'
import { useDismissable } from '../../hooks/useDismissable'
import FloatingMenu from '../FloatingMenu'

/** What a drawing with colours of its own is shown as, where a pen would be. */
const OWN_COLORS = {
  fib: { color: '#fbbf24', color2: '#00ff9d' },
  fibext: { color: '#fbbf24', color2: '#00ff9d' },
  long: { color: '#00ff9d', color2: '#f43f5e' },
  short: { color: '#f43f5e', color2: '#00ff9d' },
}
const paintOf = ({ color, color2 }) => (color2 ? `linear-gradient(100deg, ${color}, ${color2})` : color)

/** A line drawn in the given style, so the menu shows rather than tells. */
function LineSample({ color, color2, width, lineStyle, ends = 'none', length = 34 }) {
  const dash = LINE_STYLES.find((l) => l.id === lineStyle)?.dash
  const id = `ls${color}${color2 || ''}`.replaceAll('#', '')
  const last = color2 || color
  return (
    <svg viewBox={`0 0 ${length} 10`} width={length} height="10" className="cdr-sample" aria-hidden="true">
      <defs>
        {/* In the drawing's own space: a flat line has no box to take one from. */}
        <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="0" x2={length} y1="0" y2="0">
          <stop stopColor={color} />
          <stop offset="1" stopColor={last} />
        </linearGradient>
      </defs>
      <line
        x1="2" y1="5" x2={length - 2} y2="5"
        stroke={`url(#${id})`} strokeWidth={width} strokeDasharray={dash?.join(' ')} strokeLinecap="round"
      />
      {ends !== 'none' && <path d={`M${length - 7} 1.5L${length - 1} 5l-6 3.5z`} fill={last} />}
      {ends === 'both' && <path d="M7 1.5L1 5l6 3.5z" fill={color} />}
    </svg>
  )
}

function Choices({ label, items, children }) {
  return (
    <>
      <p className="cdr-label">{label}</p>
      <div className="cdr-choices" role="group" aria-label={label} style={{ '--n': items.length }}>
        {items.map(children)}
      </div>
    </>
  )
}

/**
 * How a drawing looks, all of it.
 *
 * Offers only what the tool in question can use: a ruler is green or red
 * because of which way it points, so asking for its colour would do nothing.
 */
function StylePanel({ tool, style, onChange }) {
  const has = styleOptions(tool)
  return (
    <>
      {has.includes('color') && (
        <>
          <p className="cdr-label">Colour</p>
          <div className="cdr-swatches">
            {DRAWING_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                className="cdr-swatch"
                style={{ '--paint': c }}
                onClick={() => onChange({ color: c, color2: null })}
                aria-label={`Colour ${c}`}
                aria-pressed={!style.color2 && style.color === c}
              />
            ))}
          </div>
          <p className="cdr-label">Blend</p>
          <div className="cdr-blends">
            {DRAWING_GRADIENTS.map(({ label, colors: [color, color2] }) => (
              <button
                key={label}
                type="button"
                className="cdr-swatch"
                style={{ '--paint': paintOf({ color, color2 }) }}
                onClick={() => onChange({ color, color2 })}
                title={label}
                aria-label={`${label} blend`}
                aria-pressed={style.color === color && style.color2 === color2}
              />
            ))}
          </div>
        </>
      )}

      {has.includes('levels') && (
        <>
          <p className="cdr-label">Levels</p>
          <div className="cdr-levels">
            {FIB_LEVELS.map(({ level, color }) => {
              const on = style.levels.includes(level)
              return (
                <button
                  key={level}
                  type="button"
                  aria-pressed={on}
                  // The last one stays: with none there is no drawing.
                  disabled={on && style.levels.length === 1}
                  style={{ '--level': color }}
                  onClick={() =>
                    onChange({ levels: on ? style.levels.filter((l) => l !== level) : [...style.levels, level] })
                  }
                >
                  {level}
                </button>
              )
            })}
          </div>
        </>
      )}

      {has.includes('width') && (
        <Choices label="Weight" items={LINE_WIDTHS}>
          {(w) => (
            <button key={w} type="button" onClick={() => onChange({ width: w })} aria-label={`Weight ${w}`} aria-pressed={style.width === w}>
              <LineSample {...style} width={w} lineStyle="solid" />
            </button>
          )}
        </Choices>
      )}

      {has.includes('line') && (
        <Choices label="Line" items={LINE_STYLES}>
          {(l) => (
            <button
              key={l.id} type="button" title={l.label} aria-label={l.label} aria-pressed={style.lineStyle === l.id}
              onClick={() => onChange({ lineStyle: l.id })}
            >
              <LineSample {...style} lineStyle={l.id} />
            </button>
          )}
        </Choices>
      )}

      {has.includes('ends') && (
        <Choices label="Ends" items={LINE_ENDS}>
          {(e) => (
            <button
              key={e.id} type="button" title={e.label} aria-label={e.label} aria-pressed={style.ends === e.id}
              onClick={() => onChange({ ends: e.id })}
            >
              <LineSample {...style} lineStyle="solid" ends={e.id} />
            </button>
          )}
        </Choices>
      )}

      {has.includes('fill') && (
        <Choices label="Fill" items={FILLS}>
          {(f) => (
            <button
              key={f.label} type="button" title={f.label} aria-label={`${f.label} fill`} aria-pressed={style.fill === f.value}
              onClick={() => onChange({ fill: f.value })}
            >
              <span className="cdr-fill" style={{ '--paint': paintOf(style), '--strength': Math.min(1, f.value * 2.4) }} />
            </button>
          )}
        </Choices>
      )}
    </>
  )
}

/** The panel behind a button. `children` is what the button shows. */
export function StyleMenu({ tool, style: chosen, onChange, title, className, children, heading }) {
  const { open, toggle, close, wrapRef, buttonRef, floatRef } = useDismissable()
  const style = { ...chosen, ...OWN_COLORS[tool] }
  return (
    <div className="cdr-style" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`${className} ${open ? 'active' : ''}`}
        onClick={toggle}
        title={title}
        aria-label={title}
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        {children}
        <span className="cdr-style-dot" style={{ background: paintOf(style) }} aria-hidden="true" />
      </button>
      {open && (
        <FloatingMenu
          anchorRef={buttonRef} floatRef={floatRef} align="left" onDismiss={close}
          className="cdr-style-menu" role="dialog" aria-label={title}
        >
          <p className="cdr-menu-head">
            {heading}
            <LineSample {...style} length={56} />
          </p>
          <StylePanel tool={tool} style={style} onChange={onChange} />
        </FloatingMenu>
      )}
    </div>
  )
}

const after = (list, value) => list[(list.indexOf(value) + 1) % list.length]

/**
 * What is selected, and what can be done to it, beside the thing itself.
 *
 * `barRef` is placed by the chart, which knows where the drawing is on screen;
 * on a phone it stays along the bottom, clear of the finger.
 */
export function SelectionBar({ drawing, barRef, onChange, onText, onDuplicate, onDelete, onDone }) {
  const { tool } = drawing
  const has = styleOptions(tool)
  const input = useRef(null)
  const fresh = tool === 'text' && drawing.text === 'Note'

  // Placed by a click on the chart, so the browser gives the focus away after
  // the field appears; it is asked for once that has settled.
  useEffect(() => {
    if (!fresh) return undefined
    const t = window.setTimeout(() => input.current?.focus({ preventScroll: true }), 0)
    return () => window.clearTimeout(t)
    // Only as it is first selected.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="chart-hint is-selection" ref={barRef} role="toolbar" aria-label="Selected drawing">
      {tool === 'text' ? (
        <input
          ref={input}
          type="text"
          defaultValue={drawing.text}
          maxLength={MAX_NOTE}
          aria-label="Note text"
          onFocus={(e) => e.target.select()}
          onBlur={(e) => {
            const text = e.target.value.trim()
            if (text && text !== drawing.text) onText(text)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur()
          }}
        />
      ) : (
        <strong>{TOOLS.find((t) => t.id === tool)?.label}</strong>
      )}
      {has.length > 0 && (
        <StyleMenu
          tool={tool} style={{ levels: [], ...drawing }} onChange={onChange}
          title="Style" heading="Style" className="chart-hint-swatch"
        />
      )}
      {has.includes('width') && (
        <button
          type="button"
          onClick={() => onChange({ width: after(LINE_WIDTHS, drawing.width) })}
          title="Weight" aria-label={`Weight ${drawing.width}. Change`}
        >
          <svg viewBox="0 0 18 16" width="18" height="16" stroke="currentColor" strokeLinecap="round" aria-hidden="true">
            {LINE_WIDTHS.map((w, i) => (
              <path key={w} d={`M2 ${1.5 + i * 4}h14`} strokeWidth={w} className={w === drawing.width ? 'is-now' : ''} />
            ))}
          </svg>
        </button>
      )}
      {has.includes('line') && (
        <button
          type="button"
          onClick={() => onChange({ lineStyle: after(LINE_STYLES.map((l) => l.id), drawing.lineStyle) })}
          title="Line" aria-label={`Line ${drawing.lineStyle}. Change`}
        >
          <LineSample {...drawing} width={1.5} length={20} />
        </button>
      )}
      <span className="chart-hint-sep" aria-hidden="true" />
      <button type="button" onClick={onDuplicate} title="Duplicate" aria-label="Duplicate drawing"><Copy size={14} /></button>
      <button type="button" className="is-danger" onClick={onDelete} title="Delete" aria-label="Delete drawing"><Trash2 size={14} /></button>
      <button type="button" onClick={onDone} title="Done" aria-label="Done"><X size={14} /></button>
    </div>
  )
}
