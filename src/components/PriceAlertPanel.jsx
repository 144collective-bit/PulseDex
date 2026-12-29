import { useState } from 'react'
import { Activity, BellRing, Plus, Repeat, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { studyLabel } from '../config/chartTools'
import { createStudyAlert, describeStudyAlert, parseAmount, sameStudyAlert } from '../utils/priceAlerts'
import { crosshairTime } from '../utils/chartFormat'
import { formatCryptoPrice } from '../utils/formatters'

/** Two sides of one study, each pressed to set an alert and again to take it off. */
function StudyAlert({ label, children, up, down, study, isSet, onToggle, disabled = false }) {
  return (
    <div className="study-alert">
      <span>
        {label}
        {children}
      </span>
      {[['up', up], ['down', down]].map(([direction, word]) => {
        const spec = { ...study, direction }
        return (
          <button
            key={direction}
            type="button"
            className={`is-${direction}`}
            disabled={disabled}
            aria-pressed={!disabled && isSet(spec)}
            aria-label={`${label}: ${word}`}
            onClick={() => onToggle(spec)}
          >
            {word}
          </button>
        )
      })}
    </div>
  )
}

/** Alerts on the studies the chart can show, at the settings it has for them. */
function StudyAlerts({ study, ...rest }) {
  const { interval, params } = study
  const [level, setLevel] = useState('70')
  const target = Number(level)
  const valid = level.trim() !== '' && target > 0 && target < 100
  const on = (kind, more) => ({ kind, interval, params: params[kind], ...more })

  return (
    <div className="study-alerts">
      <p className="cmp-group">On an indicator, {interval.toUpperCase()} candles</p>
      <StudyAlert label={studyLabel('supertrend', study)} up="Buy" down="Sell" study={on('supertrend')} {...rest} />
      <StudyAlert label="MACD crosses" up="Up" down="Down" study={on('macd')} {...rest} />
      <StudyAlert label="Stochastic crosses" up="Up" down="Down" study={on('stoch')} {...rest} />
      <StudyAlert
        label={studyLabel('rsi', study)} up="Above" down="Below" disabled={!valid} study={on('rsi', { level: target })} {...rest}
      >
        <input
          type="text"
          inputMode="decimal"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
          aria-label="RSI level"
          aria-invalid={!valid}
        />
      </StudyAlert>
      <p className="cmp-note">Stochastic counts a cross up only while oversold, and down only while overbought.</p>
    </div>
  )
}

/**
 * Set and review the alerts on one pair. Shared by the chart and token panel.
 *
 * `scale` and `format` let the chart show them as market caps when that is what
 * its axis counts; they are kept as prices either way. `study` is the timeframe
 * and indicator settings in use, which only the chart has.
 */
export default function PriceAlertPanel({
  pairAddress, tokenAddress = null, symbol, price, scale = 1, format = formatCryptoPrice, unit = 'price', study = null,
}) {
  const { alerts, add, remove, repeat } = usePriceAlerts(pairAddress)
  const [text, setText] = useState('')
  const [bad, setBad] = useState(false)

  const submit = (event) => {
    event.preventDefault()
    const typed = parseAmount(text)
    if (!typed || !(price > 0)) {
      setBad(true)
      return
    }
    add({ pairAddress, symbol, price: typed / scale, now: price })
    setText('')
  }

  const full = (spec) => ({ ...spec, pairAddress, tokenAddress, symbol })
  const waitingFor = (spec) => {
    const wanted = createStudyAlert(full(spec))
    return alerts.find((a) => !a.hitAt && sameStudyAlert(wanted, a))
  }
  const toggle = (spec) => {
    const set = waitingFor(spec)
    if (set) remove(set.id)
    else add(full(spec))
  }

  return (
    <div className="price-alert-panel">
      <form onSubmit={submit}>
        <input
          type="text"
          inputMode="decimal"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            setBad(false)
          }}
          placeholder={unit === 'cap' ? 'Market cap, e.g. 500M' : 'Price in dollars'}
          aria-label={unit === 'cap' ? 'Alert market cap' : 'Alert price in dollars'}
          aria-invalid={bad}
        />
        <button type="submit" aria-label="Add alert">
          <Plus size={14} />
        </button>
      </form>
      {bad && <p className="price-alert-error">Type a number, like {unit === 'cap' ? '500M' : '0.0000035'}.</p>}

      {study && <StudyAlerts study={study} isSet={(spec) => Boolean(waitingFor(spec))} onToggle={toggle} />}

      {alerts.map((a) => {
        const onPrice = a.kind === 'price'
        const name = onPrice ? format(a.price * scale) : describeStudyAlert(a)
        const Icon = a.hitAt ? BellRing : !onPrice ? Activity : a.direction === 'up' ? TrendingUp : TrendingDown
        const note = a.hitAt
          ? 'reached'
          : onPrice
            ? a.direction === 'up' ? 'if it rises' : 'if it falls'
            : a.lastAt && `last ${crosshairTime(a.lastAt, a.interval === '1d')}`
        return (
          <div key={a.id} className={`price-alert-row ${onPrice ? '' : 'on-study'} ${a.hitAt ? 'is-hit' : ''}`}>
            <Icon size={13} />
            <div>
              <span>{name}</span>
              {note && <em>{note}</em>}
            </div>
            {!onPrice && (
              <button
                type="button"
                className="price-alert-repeat"
                aria-pressed={a.repeat}
                aria-label={`Every time: ${name}`}
                onClick={() => repeat(a.id, !a.repeat)}
              >
                {a.repeat ? <Repeat size={11} /> : null}
                {a.repeat ? 'Every time' : 'Once'}
              </button>
            )}
            <button type="button" onClick={() => remove(a.id)} aria-label={`Remove alert: ${name}`}>
              <Trash2 size={13} />
            </button>
          </div>
        )
      })}
      {study && <p className="cmp-note">Indicator alerts wait for the candle to close.</p>}
      <p className="cmp-note">Alerts only work while PulseDex is open.</p>
    </div>
  )
}
