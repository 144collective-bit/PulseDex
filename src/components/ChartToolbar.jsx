import { useState } from 'react'
import {
  CandlestickChart,
  LineChart,
  AreaChart,
  BarChart3,
  Activity,
  RotateCcw,
  Check,
  ChevronDown,
  Plus,
  SlidersHorizontal,
} from 'lucide-react'
import {
  CHART_TYPES, EMA_PERIODS, MAX_AVERAGES, OVERLAYS, PANES, SMA_PERIODS, fitParam, fitPeriod, studyColors, studyCount,
  studyFigures,
} from '../config/chartTools'
import { useDismissable } from '../hooks/useDismissable'
import FloatingMenu from './FloatingMenu'
import StudyColors from './chart/StudyColors'
import StudyGlyph from './chart/StudyGlyph'
import ThemePicker from './chart/ThemePicker'

export const TYPE_ICONS = {
  candles: CandlestickChart,
  bars: BarChart3,
  line: LineChart,
  area: AreaChart,
}

/**
 * One dropdown in the chart bar.
 *
 * Portalled, like the board's menus: the chart panel clips its own overflow
 * and sets a backdrop filter, which makes it a clipper, a stacking context and
 * a containing block all at once - a menu left inside it is cut off and
 * painted under the canvas.
 */
export function ToolMenu({ label, badge, active = badge > 0, title, children, wide = false, align = 'right' }) {
  const { open, toggle, close, wrapRef, buttonRef, floatRef } = useDismissable()

  return (
    <div className="chart-menu" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`chart-menu-btn ${active ? 'active' : ''}`}
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={title}
      >
        <span className="chart-menu-label">{label}</span>
        {badge > 0 && <span className="chart-menu-count font-mono">{badge}</span>}
        <ChevronDown size={11} className="chart-menu-caret" />
      </button>

      {open && (
        <FloatingMenu
          anchorRef={buttonRef}
          floatRef={floatRef}
          align={align}
          onDismiss={close}
          className={`chart-menu-panel ${wide ? 'is-wide' : ''}`}
          role="dialog"
          aria-label={title}
        >
          {typeof children === 'function' ? children(close) : children}
        </FloatingMenu>
      )}
    </div>
  )
}

/** A checkable row, shared by every menu here. */
function Row({ on, onClick, swatch, children }) {
  return (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={on}
      className={`cmp-item ${on ? 'is-on' : ''}`}
      onClick={onClick}
    >
      <Check size={11} className={on ? '' : 'is-hidden'} />
      {swatch && <span className="cmp-swatch" style={{ background: swatch }} aria-hidden="true" />}
      <span>{children}</span>
    </button>
  )
}

/** Chart type and scale: what belongs to the chart as a whole. */
export default function ChartToolbar({ settings, onTypeChange, onToggleLog }) {
  return (
    <div className="chart-tools">
      <div className="chart-type-group" role="group" aria-label="Chart type">
        {CHART_TYPES.map((t) => {
          const Icon = TYPE_ICONS[t.id]
          return (
            <button
              key={t.id}
              type="button"
              className={`chart-type-btn ${settings.type === t.id ? 'active' : ''}`}
              onClick={() => onTypeChange(t.id)}
              title={t.label}
              aria-label={t.label}
              aria-pressed={settings.type === t.id}
            >
              <Icon size={13} />
            </button>
          )
        })}
      </div>

      <span className="bar-sep" aria-hidden="true" />

      <button
        type="button"
        className={`chart-log-btn font-mono ${settings.logScale ? 'active' : ''}`}
        onClick={onToggleLog}
        aria-pressed={settings.logScale}
        title={
          settings.logScale
            ? 'Logarithmic scale — switch to linear'
            : 'Linear scale — switch to logarithmic'
        }
      >
        LOG
      </button>
    </div>
  )
}

/**
 * One number of a study.
 *
 * Drawn as it is typed, so a length can be tried by eye. Something half typed
 * or out of range is left alone until the box is, and then put right.
 */
function NumberField({ spec, value, onChange }) {
  const [text, setText] = useState(null)
  const shown = text ?? String(value)
  const type = (raw) => {
    setText(raw)
    const fitted = fitParam(spec, raw)
    if (fitted !== null && fitted === Number(raw)) onChange(fitted)
  }
  return (
    <label className="cmp-field">
      <span>{spec.label}</span>
      <input
        type="text"
        inputMode="decimal"
        value={shown}
        onChange={(e) => type(e.target.value)}
        onBlur={() => {
          const fitted = fitParam(spec, shown)
          if (fitted !== null && fitted !== value) onChange(fitted)
          setText(null)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
          if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
          e.preventDefault()
          setText(null)
          onChange(fitParam(spec, value + (e.key === 'ArrowUp' ? spec.step : -spec.step)))
        }}
      />
    </label>
  )
}

/** A study's numbers, wherever they are being changed from. */
export function StudyParams({ study, settings, onSetParams }) {
  const values = settings.params[study.id]
  const changed = study.params.some((p) => values[p.key] !== p.def)
  if (!study.params.length) return null
  return (
    <div className="cmp-params">
      {study.params.map((p) =>
        p.options ? (
          <div key={p.key} className="cmp-field" role="group" aria-label={p.label}>
            <span>{p.label}</span>
            <div className="cmp-choice">
              {p.options.map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  className={values[p.key] === id ? 'active' : ''}
                  aria-pressed={values[p.key] === id}
                  onClick={() => onSetParams(study.id, { [p.key]: id })}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <NumberField key={p.key} spec={p} value={values[p.key]} onChange={(v) => onSetParams(study.id, { [p.key]: v })} />
        )
      )}
      {changed && (
        <button type="button" className="cmp-reset" onClick={() => onSetParams(study.id, null)}>
          <RotateCcw size={11} />
          <span>Defaults</span>
        </button>
      )}
    </div>
  )
}

/**
 * The length of an average, changed as a whole.
 *
 * Unlike a study's numbers it is not applied while it is typed: an average is
 * known by its length, so 1 on the way to 100 would be a different line.
 */
export function AverageLength({ period, taken, onChange }) {
  const [text, setText] = useState(String(period))
  const next = fitPeriod(text.trim())
  const clash = next !== period && taken.includes(next)
  return (
    <form
      className="cmp-params"
      onSubmit={(e) => {
        e.preventDefault()
        if (next !== null && next !== period && !clash) onChange(next)
      }}
    >
      <label className="cmp-field">
        <span>Length</span>
        <input type="text" inputMode="numeric" value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      {clash && <p className="cmp-note">That length is already on the chart.</p>}
      <button type="submit" className="cmp-apply" disabled={next === null || next === period || clash}>Change length</button>
    </form>
  )
}

/** A study: its switch, and behind the button beside it, its numbers. */
function StudyRow({ study, settings, on, onToggle, onSetParams, onSetColor, expanded, onExpand }) {
  const values = settings.params[study.id]
  const changed = study.params.some((p) => values[p.key] !== p.def) || Boolean(settings.colors[study.id])
  const figures = studyFigures(study, settings)
  return (
    <>
      <div className={`cmp-study ${on ? 'is-on' : ''}`}>
        <button type="button" role="menuitemcheckbox" aria-checked={on} className="cmp-item cmp-tile" onClick={onToggle}>
          <StudyGlyph id={study.id} colors={studyColors(study.id, settings)} />
          <span>
            <b>{study.name}{figures && <em>{figures}</em>}</b>
            <small>{study.about}</small>
          </span>
          <i className="cmp-knob" aria-hidden="true" />
        </button>
        <button
          type="button"
          className={`cmp-tune ${expanded ? 'is-open' : ''} ${changed ? 'is-changed' : ''}`}
          onClick={onExpand}
          aria-expanded={expanded}
          aria-label={`${study.name} settings`}
          title={`${study.name} settings`}
        >
          <SlidersHorizontal size={12} />
        </button>
      </div>
      {expanded && (
        <>
          <StudyParams study={study} settings={settings} onSetParams={onSetParams} />
          <StudyColors id={study.id} settings={settings} onSetColor={onSetColor} />
        </>
      )}
    </>
  )
}

/** The usual averages, any others in use, and a box to add one. */
function Averages({ kind, list, settings, onToggleMa }) {
  const [text, setText] = useState('')
  const active = settings[kind]
  const usual = list.map((o) => o.period)
  const periods = [...new Set([...usual, ...active])].sort((a, b) => a - b)
  const full = active.length >= MAX_AVERAGES

  const add = (event) => {
    event.preventDefault()
    const period = fitPeriod(text.trim())
    if (period === null || full) return
    if (!active.includes(period)) onToggleMa(kind, period)
    setText('')
  }

  return (
    <div className="cmp-grid">
      {periods.map((period) => (
        <Row
          key={period}
          on={active.includes(period)}
          swatch={studyColors(`${kind}${period}`, settings).line}
          onClick={() => (active.includes(period) || !full) && onToggleMa(kind, period)}
        >
          {period}
        </Row>
      ))}
      <form className="cmp-add" onSubmit={add}>
        <input
          type="text"
          inputMode="numeric"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={full ? `${MAX_AVERAGES} at most` : 'Other'}
          disabled={full}
          aria-label={`Add ${kind.toUpperCase()} length`}
        />
        <button type="submit" disabled={full || !text.trim()} aria-label={`Add ${kind.toUpperCase()}`}>
          <Plus size={12} />
        </button>
      </form>
    </div>
  )
}

/**
 * Every study in one menu, on every screen.
 *
 * They were in two places - averages and RSI in the drawing rail, the rest in
 * the bar - and the rail is not there on a phone, so neither were they.
 */
export function IndicatorMenu({ settings, onUpdate, onToggleMa, onTogglePane, onSetParams, onSetColor, onReset }) {
  const [open, setOpen] = useState(null)
  const row = (study, on, onToggle) => (
    <StudyRow
      key={study.id}
      study={study}
      settings={settings}
      on={on}
      onToggle={onToggle}
      onSetParams={onSetParams}
      onSetColor={onSetColor}
      expanded={open === study.id}
      onExpand={() => {
        // Opening a study's settings is asking for that study.
        if (open !== study.id && !on) onToggle()
        setOpen(open === study.id ? null : study.id)
      }}
    />
  )

  return (
    <ToolMenu
      label={
        <>
          <Activity size={13} />
          <span className="chart-label-tight">Indicators</span>
        </>
      }
      badge={studyCount(settings)}
      title="Indicators"
      align="left"
      wide
    >
      <div className="cmp-studies">
      <ThemePicker settings={settings} onUpdate={onUpdate} onSetColor={onSetColor} />
      <p className="cmp-group">On the candles</p>
      {OVERLAYS.map((o) => row(o, settings[o.id], () => onUpdate({ [o.id]: !settings[o.id] })))}
      <p className="cmp-group">Exponential average</p>
      <Averages kind="ema" list={EMA_PERIODS} settings={settings} onToggleMa={onToggleMa} />
      <p className="cmp-group">Simple average</p>
      <Averages kind="sma" list={SMA_PERIODS} settings={settings} onToggleMa={onToggleMa} />
      <p className="cmp-group">Below the chart</p>
      {PANES.map((p) => row(p, Boolean(settings.panes[p.id]), () => onTogglePane(p.id)))}
      <div className="cmp-foot">
        <button type="button" className="cmp-reset" onClick={onReset}>
          <RotateCcw size={11} />
          <span>Reset chart</span>
        </button>
        <span className="cmp-note">Remembered for next time</span>
      </div>
      </div>
    </ToolMenu>
  )
}
