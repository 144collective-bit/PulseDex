import { useState } from 'react'
import { BellRing, Plus, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { parseAmount } from '../utils/priceAlerts'
import { formatCryptoPrice } from '../utils/formatters'

/**
 * Set and review the alerts on one pair. Shared by the chart and token panel.
 *
 * `scale` and `format` let the chart show them as market caps when that is what
 * its axis counts; they are kept as prices either way.
 */
export default function PriceAlertPanel({ pairAddress, symbol, price, scale = 1, format = formatCryptoPrice, unit = 'price' }) {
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

      {alerts.map((a) => (
        <div key={a.id} className={`price-alert-row ${a.hitAt ? 'is-hit' : ''}`}>
          {a.hitAt ? <BellRing size={13} /> : a.direction === 'up' ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
          <span>{format(a.price * scale)}</span>
          <em>{a.hitAt ? 'reached' : a.direction === 'up' ? 'if it rises' : 'if it falls'}</em>
          <button type="button" onClick={() => remove(a.id)} aria-label={`Remove alert at ${format(a.price * scale)}`}>
            <Trash2 size={13} />
          </button>
        </div>
      ))}
      <p className="cmp-note">Alerts only work while PulseDex is open.</p>
    </div>
  )
}
