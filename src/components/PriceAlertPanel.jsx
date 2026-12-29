import { useState } from 'react'
import { Activity, BellRing, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { describeStudyAlert, parseAmount } from '../utils/priceAlerts'
import { formatCryptoPrice } from '../utils/formatters'

/** An alert on the RSI or MACD the chart is showing. */
function StudyAlerts({ study, onAdd }) {
  const { interval, params } = study
  const [level, setLevel] = useState('70')
  const on = interval.toUpperCase()
  const target = Number(level)
  const valid = level.trim() !== '' && target > 0 && target < 100
  const rsi = (direction) => onAdd({ kind: 'rsi', interval, direction, level: target, params: params.rsi })
  const macd = (direction) => onAdd({ kind: 'macd', interval, direction, params: params.macd })

  return (
    <div className="study-alerts">
      <p className="cmp-group">On an indicator, {on} candles</p>
      <div className="study-alert">
        <label>
          RSI {params.rsi.length}
          <input
            type="text"
            inputMode="decimal"
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            aria-label="RSI level"
            aria-invalid={!valid}
          />
        </label>
        <button type="button" disabled={!valid} onClick={() => rsi('up')}>Above</button>
        <button type="button" disabled={!valid} onClick={() => rsi('down')}>Below</button>
      </div>
      <div className="study-alert">
        <span>MACD crosses</span>
        <button type="button" onClick={() => macd('up')}>Up</button>
        <button type="button" onClick={() => macd('down')}>Down</button>
      </div>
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
  const { alerts, add, remove } = usePriceAlerts(pairAddress)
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

      {study && <StudyAlerts study={study} onAdd={(spec) => add({ ...spec, pairAddress, tokenAddress, symbol })} />}

      {alerts.map((a) => {
        const onPrice = a.kind === 'price'
        const name = onPrice ? format(a.price * scale) : describeStudyAlert(a)
        const Icon = a.hitAt ? BellRing : !onPrice ? Activity : a.direction === 'up' ? TrendingUp : TrendingDown
        return (
          <div key={a.id} className={`price-alert-row ${a.hitAt ? 'is-hit' : ''}`}>
            <Icon size={13} />
            <span>{name}</span>
            <em>{a.hitAt ? 'reached' : !onPrice ? '' : a.direction === 'up' ? 'if it rises' : 'if it falls'}</em>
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
