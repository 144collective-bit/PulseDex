import { useState } from 'react'
import { BellRing, Repeat, Trash2, TrendingDown, TrendingUp } from 'lucide-react'
import { parseAmount } from '../../utils/priceAlerts'
import { ratioKey } from '../../utils/ratioFavourites'
import { plainSymbol, ratioText } from './format'

const MOVES = [5, 10, -5, -10]

/** A level as somebody would type it: no grouping, no powers of ten. */
const typed = (v) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 4, useGrouping: false }).format(v)

function Row({ alert, onRemove, onRepeat }) {
  const name = `1 ${alert.a.symbol} = ${ratioText(alert.price)} ${alert.b.symbol}`
  const Icon = alert.hitAt ? BellRing : alert.direction === 'up' ? TrendingUp : TrendingDown
  return (
    <li className={alert.hitAt ? 'is-hit' : ''}>
      <Icon size={16} aria-hidden="true" />
      <span>
        <b>{name}</b>
        <small>{alert.hitAt ? 'Reached' : alert.armed ? (alert.direction === 'up' ? 'If it rises to this' : 'If it falls to this') : 'Went off. Waiting for it to come back.'}</small>
      </span>
      <button type="button" className="ra-repeat" aria-pressed={alert.repeat} aria-label={`Every time: ${name}`} onClick={() => onRepeat(alert.id, !alert.repeat)}>
        {alert.repeat && <Repeat size={12} aria-hidden="true" />}
        {alert.repeat ? 'Every time' : 'Once'}
      </button>
      <button type="button" className="ra-remove" aria-label={`Remove alert: ${name}`} onClick={() => onRemove(alert.id)}><Trash2 size={16} /></button>
    </li>
  )
}

/** Setting and reviewing ratio alerts, for the two tokens on the page and any others. */
export default function RatioAlerts({ a, b, rate, pool, alerts, onAdd, onRemove, onRepeat }) {
  const [text, setText] = useState('')
  const [problem, setProblem] = useState('')
  const [first, second] = [plainSymbol(a), plainSymbol(b)]
  const here = alerts.filter((x) => ratioKey(x.a, x.b) === ratioKey(a, b))
  const others = alerts.filter((x) => !here.includes(x))
  const ready = Boolean(pool) && rate > 0
  const level = parseAmount(text)

  const submit = (event) => {
    event.preventDefault()
    if (!level) {
      setProblem(`Type a number, like ${ready ? typed(rate * 1.05) : '0.0035'}.`)
      return
    }
    onAdd({ kind: 'ratio', pairAddress: pool, a: { address: a.address, symbol: first }, b: { address: b.address, symbol: second }, price: level, now: rate })
    setText('')
  }
  const change = (value) => {
    setText(value)
    setProblem('')
  }
  const rows = (list) => list.map((x) => <Row key={x.id} alert={x} onRemove={onRemove} onRepeat={onRepeat} />)

  return (
    <section className="ra-panel" id="ratio-alerts" aria-label="Ratio alerts">
      {ready && (
        <form onSubmit={submit}>
          <label htmlFor="ra-level">Tell me when 1 {first} reaches</label>
          <div className="ra-ask">
            <span className="ra-level">
              <input id="ra-level" inputMode="decimal" autoComplete="off" value={text} onChange={(e) => change(e.target.value)} placeholder={typed(rate)} aria-invalid={Boolean(problem)} aria-describedby="ra-note" />
              <em>{second}</em>
            </span>
            <span className="ra-moves" role="group" aria-label="Move from the ratio now">
              {MOVES.map((m) => (
                <button key={m} type="button" className={m > 0 ? 'is-up' : 'is-down'} aria-pressed={text === typed(rate * (1 + m / 100))} onClick={() => change(typed(rate * (1 + m / 100)))}>
                  {m > 0 ? '+' : ''}{m}%
                </button>
              ))}
            </span>
            <button type="submit" className="ra-add">Set alert</button>
          </div>
          <p id="ra-note" className={problem ? 'is-problem' : ''} role={problem ? 'alert' : undefined}>
            {problem || (level ? `Goes off if it ${level >= rate ? 'rises' : 'falls'} to ${ratioText(level)}. It is ${ratioText(rate)} now.` : 'Alerts only work while PulseDex is open.')}
          </p>
        </form>
      )}
      {here.length > 0 && <ul>{rows(here)}</ul>}
      {others.length > 0 && (
        <>
          <h3>Other ratios</h3>
          <ul>{rows(others)}</ul>
        </>
      )}
      {alerts.some((x) => x.repeat) && <p>Every time: after going off, it waits for the ratio to move back by 0.3% first.</p>}
    </section>
  )
}
