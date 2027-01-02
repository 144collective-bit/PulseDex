import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeftRight, ArrowUp, Check, CloudOff, Layers, Scale, Search, X } from 'lucide-react'
import { Blank, Waiting } from '../States'
import { usePriceAlerts } from '../../hooks/usePriceAlerts'
import { useRatioFavourites } from '../../hooks/useRatioFavourites'
import { useTokenPools } from '../../hooks/useTokenPools'
import { formatCryptoPrice } from '../../utils/formatters'
import { arrangePools, pickPools, tryTrade, warningsFor } from '../../utils/poolCompare'
import { pricingPool, ratioKey } from '../../utils/ratioFavourites'
import TokenLogo from '../TokenLogo'
import { amount, dollars, percent, plainSymbol, ratioText, sizeText, strain } from './format'
import Glow from './Glow'
import PoolCompare from './PoolCompare'
import PoolDetails from './PoolDetails'
import { Exchange, PoolMark } from './PoolMark'
import RatioAlerts from './RatioAlerts'
import RatioBar from './RatioBar'
import RatioFavourites from './RatioFavourites'
import SwitchMoment from './SwitchMoment'
import TokenPicker from './TokenPicker'
import '../../styles/pools.css'

const SIZES = [100, 500, 1000, 5000]
const MOST_COMPARED = 3
const COLUMNS = [
  { id: 'price', label: 'Price' },
  { id: 'liquidity', label: 'Liquidity' },
  { id: 'volume', label: '24h volume' },
  { id: 'trade', label: 'Moves price' },
]
const PICKS = [
  { id: 'cheapest', label: 'Best price' },
  { id: 'deepest', label: 'Deepest' },
  { id: 'busiest', label: 'Most traded' },
]

/** The coin on the other side of the pool in use, where a ratio starts. */
const inUse = (known, current, token) => {
  const pair = (known || []).find((p) => p.pairAddress?.toLowerCase() === current?.toLowerCase())
  if (!pair) return null
  return pair.baseToken?.address?.toLowerCase() === token.address?.toLowerCase() ? pair.quoteToken : pair.baseToken
}

/**
 * Where a token's pool is chosen.
 *
 * A real dialog, so it sits over the whole site whatever it was opened from,
 * keeps the keyboard inside, and gives focus back when it closes.
 *
 * @param {object} token     Whose pools: address, symbol, and a logo if known.
 * @param {object[]} known   Pairs already at hand, to open with.
 * @param {boolean} fixed    Those are all of them; look no further.
 * @param {string} current   Address of the pool in use.
 * @param {object} startRatio  Open on the pools two tokens share, as { a, b }.
 */
export default function PoolPage({ token, known, fixed = false, title, current, startRatio, onSelect, onClose }) {
  const ref = useRef(null)
  // Two tokens, and the pools they share. Without it, every pool of one token.
  const [pairOf, setPairOf] = useState(() => startRatio || { a: token, b: inUse(known, current, token) })
  const [ratio, setRatio] = useState(Boolean(startRatio))
  const [picking, setPicking] = useState(null)
  const subject = ratio ? pairOf.a : token
  const other = ratio ? pairOf.b : null
  const { pools: found, reference, loading, failed, retry, depths, measuring, unmeasured } = useTokenPools(subject.address, known, fixed, other && { address: other.address, names: `${subject.symbol} ${other.symbol}` })
  const pools = useMemo(() => (ratio && !other ? [] : found), [ratio, other, found])
  const { ratios, toggle: toggleSaved, reprice, full } = useRatioFavourites()
  const thisRatio = other ? ratioKey(subject, other) : null
  const pricedBy = other && !loading ? pricingPool(pools) : null
  const { alerts: everyAlert, add: addAlert, remove: removeAlert, repeat: repeatAlert, reprice: repriceAlerts } = usePriceAlerts()
  const ratioAlerts = useMemo(() => everyAlert.filter((a) => a.kind === 'ratio'), [everyAlert])
  const [alerting, setAlerting] = useState(false)
  const [text, setText] = useState('')
  const [exchange, setExchange] = useState('')
  const [hideTiny, setHideTiny] = useState(true)
  const [order, setOrder] = useState({ sort: 'liquidity', ascending: false })
  const [side, setSide] = useState('buy')
  const [size, setSize] = useState('500')
  const [picked, setPicked] = useState(null)
  const [compared, setCompared] = useState([])
  // On a phone the list, the details and the comparison take turns.
  const [view, setView] = useState('list')
  const [switching, setSwitching] = useState(null)
  // The list arrives one row after another, but only when it is a new list.
  const [arriving, setArriving] = useState(true)

  useEffect(() => {
    const dialog = ref.current
    const opener = document.activeElement
    dialog.showModal()
    const root = document.documentElement
    const before = root.style.overflow
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = before
      dialog.close()
      // React has already taken the page off the screen, so the browser can't hand this back itself.
      opener?.focus?.({ preventScroll: true })
    }
  }, [])

  useEffect(() => {
    if (!arriving) return undefined
    const timer = setTimeout(() => setArriving(false), 1100)
    return () => clearTimeout(timer)
  }, [arriving])

  useEffect(() => {
    if (!pricedBy) return
    reprice(pairOf.a, pairOf.b, pricedBy)
    repriceAlerts(pairOf.a, pairOf.b, pricedBy)
  }, [pricedBy, reprice, repriceAlerts, pairOf])

  const usd = Math.min(Number(size) || 0, 1e9)
  const asked = { side, usd }
  const trades = useMemo(
    () => new Map(pools.map((p) => [p.id, tryTrade(p, depths?.get(p.id), { side, usd, reference })])),
    [pools, depths, side, usd, reference]
  )
  const picks = useMemo(() => pickPools(pools, trades), [pools, trades])
  const exchanges = useMemo(() => [...new Set(pools.map((p) => p.exchange))].sort(), [pools])
  const { shown, hidden } = arrangePools(pools, { text, exchange, hideTiny, ...order, current, trades })

  const byId = (id) => pools.find((p) => p.id === id)
  const isCurrent = (p) => p.id === current?.toLowerCase()
  const open = byId(picked) || pools.find(isCurrent) || pools[0]
  const together = compared.map(byId).filter(Boolean)
  const deepest = pools[0]?.liquidity || 1
  const totals = pools.reduce((t, p) => ({ liquidity: t.liquidity + p.liquidity, volume: t.volume + p.volume }), { liquidity: 0, volume: 0 })

  const look = (id) => {
    setPicked(id)
    setView('details')
  }
  const toggle = (id) => {
    const next = compared.includes(id) ? compared.filter((c) => c !== id) : [...compared, id].slice(0, MOST_COMPARED)
    setCompared(next)
    if (view === 'compare' && !next.length) setView('list')
  }
  const sortBy = (sort) => setOrder((o) => ({ sort, ascending: o.sort === sort && !o.ascending }))
  const restart = () => {
    setPicked(null)
    setCompared([])
    setExchange('')
    setText('')
    setView('list')
    setPicking(null)
    setArriving(true)
  }
  const showRatio = (on) => {
    if (on === ratio) return
    setRatio(on)
    restart()
  }
  const setTokens = (next) => {
    setPairOf(next)
    restart()
  }
  const finish = () => {
    onSelect(switching.pair, subject)
    onClose()
  }

  return (
    <dialog
      ref={ref}
      className="pp-page"
      aria-labelledby="pp-title"
      onCancel={(e) => {
        e.preventDefault()
        if (switching) return
        if (picking) setPicking(null)
        else if (view === 'compare') setView('list')
        else onClose()
      }}
      onClick={(e) => e.target === ref.current && !switching && onClose()}
    >
      <div className="pp-sheet" data-view={view} data-arriving={arriving || undefined} inert={Boolean(switching)}>
        <header className="pp-head">
          {other ? (
            <PoolMark pool={{ token: subject, other }} size={36} />
          ) : (
            <TokenLogo symbol={subject.symbol} address={subject.address} customUrl={subject.logo} size={38} />
          )}
          <div className="pp-head-text">
            <h2 id="pp-title">{ratio ? (other ? `${plainSymbol(subject)} / ${plainSymbol(other)} ratio` : 'Ratio') : title || `Choose a ${token.symbol} pool`}</h2>
            <p>
              {pools.length} {pools.length === 1 ? 'pool' : 'pools'} on {exchanges.length} {exchanges.length === 1 ? 'exchange' : 'exchanges'}
              <span>{dollars(totals.liquidity)} liquidity</span>
              <span>{dollars(totals.volume)} traded in 24h</span>
            </p>
          </div>
          <button type="button" className="pp-close" onClick={onClose} aria-label="Close"><X size={20} /></button>
        </header>

        {view === 'compare' ? (
          <PoolCompare pools={together} trades={trades} asked={asked} isCurrent={isCurrent} ratio={ratio} onRemove={toggle} onSelect={setSwitching} onBack={() => setView('list')} />
        ) : (
          <div className="pp-body">
            <div className="pp-main">
              {picking ? (
                <TokenPicker
                  label={picking === 'a' ? 'First token' : 'Second token'}
                  against={picking === 'a' ? pairOf.b : pairOf.a}
                  onSelect={(t) => setTokens({ ...pairOf, [picking]: t })}
                  onBack={() => setPicking(null)}
                />
              ) : (
                <>
                {!fixed && (
                  <div className="pp-modes" role="group" aria-label="Which pools">
                    <button type="button" aria-pressed={!ratio} onClick={() => showRatio(false)}><Layers size={15} aria-hidden="true" /> All {token.symbol} pools</button>
                    <button type="button" aria-pressed={ratio} onClick={() => showRatio(true)}><ArrowLeftRight size={15} aria-hidden="true" /> Ratio</button>
                  </div>
                )}
                {ratio && <RatioFavourites ratios={ratios} current={thisRatio} onOpen={(r) => setTokens({ a: r.a, b: r.b })} />}
                {ratio && (
                  <RatioBar
                    saved={ratios.some((r) => ratioKey(r.a, r.b) === thisRatio)}
                    canSave={Boolean(pricedBy)}
                    full={full}
                    alertsOpen={alerting}
                    alertsWaiting={ratioAlerts.filter((x) => !x.hitAt && ratioKey(x.a, x.b) === thisRatio).length}
                    onAlerts={() => setAlerting(!alerting)}
                    onSave={() => toggleSaved({ a: pairOf.a, b: pairOf.b, pool: pricedBy })}
                    a={pairOf.a} b={pairOf.b} rate={pools[0]?.rate} loading={loading} onPick={setPicking} onSwap={() => setTokens({ a: pairOf.b, b: pairOf.a })} />
                )}
                {other && alerting && (
                  <RatioAlerts
                    key={`${subject.address}-${other.address}`}
                    a={subject}
                    b={other}
                    pool={pricedBy}
                    rate={byId(pricedBy)?.rate}
                    alerts={ratioAlerts}
                    onAdd={addAlert}
                    onRemove={removeAlert}
                    onRepeat={repeatAlert}
                  />
                )}
                {(pools.length > 0 || !ratio) && (
                  <>
                  <div className="pp-ask">
                    <span className="pp-seg" role="group" aria-label="Trade side">
                      <button type="button" aria-pressed={side === 'buy'} onClick={() => setSide('buy')}>Buy</button>
                      <button type="button" aria-pressed={side === 'sell'} onClick={() => setSide('sell')}>Sell</button>
                    </span>
                    <label className="pp-size">
                      <span aria-hidden="true">$</span>
                      <input
                        aria-label="Trade size in dollars"
                        inputMode="decimal"
                        value={size}
                        onChange={(e) => /^\d{0,9}(\.\d{0,2})?$/.test(e.target.value) && setSize(e.target.value)}
                      />
                    </label>
                    <span className="pp-sizes" role="group" aria-label="Common sizes">
                      {SIZES.map((s) => (
                        <button key={s} type="button" aria-pressed={usd === s} onClick={() => setSize(String(s))}>
                          ${s >= 1000 ? `${s / 1000}K` : s}
                        </button>
                      ))}
                    </span>
                    <small>{unmeasured ? 'The pools could not be measured right now.' : measuring ? 'Measuring the pools…' : 'Estimates only. Nothing is traded here.'}</small>
                  </div>

                  {pools.length > 1 && (
                    <div className="pp-picks">
                      {PICKS.map(({ id, label }) => {
                        const p = byId(picks[id])
                        const t = p && trades.get(p.id)
                        // Its place is kept while the pools are measured, so the others don't jump.
                        if (!p) return id === 'cheapest' && measuring && <span key={id} className="pp-pick-wait">Finding the best price…</span>
                        return (
                          <button key={id} type="button" className={`is-${id}`} aria-pressed={open?.id === p.id} onClick={() => look(p.id)}>
                            {id === 'cheapest' && <Glow tone="green" />}
                            <em>{id === 'cheapest' ? `${label} for ${sizeText(usd)}` : label}</em>
                            <b>{p.token.symbol}/{p.other.symbol}</b>
                            <Exchange pool={p} />
                            <strong>
                              {id === 'deepest' && dollars(p.liquidity)}
                              {id === 'busiest' && `${dollars(p.volume)} in 24h`}
                              {id === 'cheapest' && (side === 'buy' ? `${amount(t.tokens)} ${p.token.symbol}` : `${dollars(t.worth)} back`)}
                            </strong>
                          </button>
                        )
                      })}
                    </div>
                  )}

                  <div className="pp-tools">
                    <label className="pp-search">
                      <Search size={15} aria-hidden="true" />
                      <input type="search" value={text} onChange={(e) => setText(e.target.value)} placeholder="Search coin, exchange or address" aria-label="Search pools" />
                    </label>
                    <select value={exchange} onChange={(e) => setExchange(e.target.value)} aria-label="Exchange">
                      <option value="">All exchanges</option>
                      {exchanges.map((e) => <option key={e}>{e}</option>)}
                    </select>
                    <select className="pp-sort" value={order.sort} onChange={(e) => setOrder({ sort: e.target.value, ascending: false })} aria-label="Sort by">
                      <option value="liquidity">Most liquidity</option>
                      <option value="volume">Most volume</option>
                      <option value="trade">Best price for your size</option>
                      <option value="price">Highest price</option>
                      <option value="newest">Newest</option>
                    </select>
                  </div>

                  <div className="pp-cols" role="group" aria-label="Sort by">
                    <span>Pool</span>
                    {COLUMNS.map(({ id, label }) => (
                      <button key={id} type="button" aria-pressed={order.sort === id} onClick={() => sortBy(id)}>
                        {ratio && id === 'price' ? 'Ratio' : label}
                        {order.sort === id && (order.ascending ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                      </button>
                    ))}
                    <span />
                  </div>

                  </>
                )}

                <ul className="pp-list">
                  {shown.map((p, i) => {
                    const t = trades.get(p.id)
                    const warnings = warningsFor(p)
                    const on = compared.includes(p.id)
                    return (
                      <li key={p.id} style={{ '--i': Math.min(i, 12) }} className={`${open?.id === p.id ? 'is-open' : ''} ${isCurrent(p) ? 'is-current' : ''}`}>
                        {open?.id === p.id && <Glow />}
                        <button type="button" className="pp-row" aria-pressed={open?.id === p.id} onClick={() => look(p.id)}>
                          <PoolMark pool={p} />
                          <span className="pp-name">
                            <b>
                              {p.token.symbol}/{p.other.symbol}
                              {isCurrent(p) && <span className="pp-tag is-now">In use</span>}
                              {p.step && <span className="pp-tag">Route step</span>}
                            </b>
                            <span>
                              <Exchange pool={p} />
                              {warnings.slice(0, 2).map((w) => <span key={w.id} className="pp-tag is-warn">{w.label}</span>)}
                            </span>
                            {p.ambiguous && <small>{p.other.name}</small>}
                          </span>
                          <span className="pp-cell is-price">{ratio ? ratioText(p.rate) : formatCryptoPrice(p.price)}</span>
                          <span className="pp-cell is-liquidity">
                            {dollars(p.liquidity)}
                            <i aria-hidden="true"><i style={{ width: `${Math.max(1.5, Math.sqrt(p.liquidity / deepest) * 100)}%` }} /></i>
                          </span>
                          <span className="pp-cell is-volume">{dollars(p.volume)}</span>
                          <span className={`pp-cell is-trade ${t?.filled ? `is-${strain(t.move)}` : ''}`}>
                            {t ? (t.filled ? percent(t.move) : 'Too small') : measuring ? '…' : 'No data'}
                          </span>
                        </button>
                        <button
                          type="button"
                          className="pp-pin"
                          aria-pressed={on}
                          disabled={!on && compared.length >= MOST_COMPARED}
                          onClick={() => toggle(p.id)}
                          aria-label={`Compare ${p.token.symbol}/${p.other.symbol} on ${p.exchange}`}
                          title={!on && compared.length >= MOST_COMPARED ? 'Three at a time. Take one out first.' : 'Compare'}
                        >
                          {on ? <Check size={15} /> : <Scale size={15} />}
                        </button>
                      </li>
                    )
                  })}
                </ul>

                {!shown.length && !(ratio && !other) && (
                  <div className="pp-empty">
                    {loading ? <Waiting label="Finding pools" /> : <Blank small icon={failed ? CloudOff : Layers} title={text || exchange
                        ? 'No pools match. Try another search or exchange.'
                        : failed
                          ? 'The pools could not be loaded.'
                          : ratio
                            ? 'These two have no pool of their own. A swap between them goes through another coin, usually PLS.'
                            : 'No pools found for this token.'} />}
                  </div>
                )}
                {failed && <button type="button" className="pp-more" onClick={() => retry()}>Try loading the pools again</button>}
                {(hidden > 0 || !hideTiny) && (
                  <button type="button" className="pp-more" onClick={() => setHideTiny(!hideTiny)}>
                    {hideTiny ? `Show ${hidden} ${hidden === 1 ? 'pool' : 'pools'} under $1K` : 'Hide pools under $1K'}
                  </button>
                )}
                </>
              )}
            </div>

            {open && (
              <PoolDetails
                pool={open}
                trade={trades.get(open.id)}
                asked={asked}
                measuring={measuring}
                isCurrent={isCurrent(open)}
                ratio={ratio}
                comparing={compared.includes(open.id)}
                canCompare={compared.length < MOST_COMPARED}
                onCompare={() => toggle(open.id)}
                onSelect={() => setSwitching(open)}
                onBack={() => setView('list')}
              />
            )}
          </div>
        )}

        {view !== 'compare' && together.length > 0 && (
          <div className="pp-tray">
            <span>
              {together.map((p) => <PoolMark key={p.id} pool={p} size={22} />)}
              <em>{together.length === 1 ? 'Add another to compare' : `${together.length} pools picked`}</em>
            </span>
            <button type="button" className="pp-second" onClick={() => setCompared([])}>Clear</button>
            <button type="button" className="pp-go" disabled={together.length < 2} onClick={() => setView('compare')}>Compare</button>
          </div>
        )}
      </div>
      {switching ? <SwitchMoment pool={switching} onDone={finish} /> : <Glow tone="edge" />}
    </dialog>
  )
}
