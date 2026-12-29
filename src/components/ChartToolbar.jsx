import {
  CandlestickChart,
  LineChart,
  AreaChart,
  BarChart3,
  Activity,
  RotateCcw,
  Check,
  ChevronDown,
} from 'lucide-react'
import { CHART_TYPES, EMA_PERIODS, OVERLAYS, PANES, RSI_PERIODS, SMA_PERIODS, studyCount } from '../config/chartTools'
import { useDismissable } from '../hooks/useDismissable'
import FloatingMenu from './FloatingMenu'

const TYPE_ICONS = {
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
 * Every study in one menu, on every screen.
 *
 * They were in two places - averages and RSI in the drawing rail, the rest in
 * the bar - and the rail is not there on a phone, so neither were they.
 */
export function IndicatorMenu({ settings, onUpdate, onToggleMa, onTogglePane, onSetRsiPeriod, onReset }) {
  const averages = (kind, list) => (
    <div className="cmp-grid">
      {list.map(({ period, color }) => (
        <Row key={period} on={settings[kind].includes(period)} swatch={color} onClick={() => onToggleMa(kind, period)}>
          {period}
        </Row>
      ))}
    </div>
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
      <p className="cmp-group">On the candles</p>
      {OVERLAYS.map((o) => (
        <Row key={o.id} on={settings[o.id]} swatch={o.color} onClick={() => onUpdate({ [o.id]: !settings[o.id] })}>
          {o.label}
        </Row>
      ))}
      <p className="cmp-group">Exponential average</p>
      {averages('ema', EMA_PERIODS)}
      <p className="cmp-group">Simple average</p>
      {averages('sma', SMA_PERIODS)}
      <p className="cmp-group">Below the chart</p>
      {PANES.map((p) => (
        <Row key={p.id} on={Boolean(settings.panes[p.id])} onClick={() => onTogglePane(p.id)}>
          {p.id === 'rsi' ? `RSI ${settings.rsiPeriod}` : p.label}
        </Row>
      ))}
      <div className="cmp-periods" role="group" aria-label="RSI period">
        <span>RSI period</span>
        {RSI_PERIODS.map((period) => (
          <button
            key={period}
            type="button"
            className={settings.panes.rsi && settings.rsiPeriod === period ? 'active' : ''}
            onClick={() => onSetRsiPeriod(period)}
          >
            {period}
          </button>
        ))}
      </div>
      <div className="cmp-foot">
        <button type="button" className="cmp-reset" onClick={onReset}>
          <RotateCcw size={11} />
          <span>Reset chart</span>
        </button>
        <span className="cmp-note">Remembered for next time</span>
      </div>
    </ToolMenu>
  )
}
