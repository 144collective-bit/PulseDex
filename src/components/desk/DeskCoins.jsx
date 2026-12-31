import { useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import TrenchTokenLogo from '../TrenchTokenLogo'
import { VENUES } from '../../config/launchpads'
import { priceInQuote } from '../../hooks/useDesk'
import { formatCryptoPrice, formatTimeAgo } from '../../utils/formatters'

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'pump', label: 'pump.tires' },
  { id: 'plsxfun', label: 'PLSX.FUN' },
  { id: 'liberty', label: 'Liberty' },
]
const SORTS = {
  progress: { label: 'Closest to graduating', by: (a, b) => a.graduated - b.graduated || b.progress - a.progress },
  newest: { label: 'Newest', by: (a, b) => b.createdAt - a.createdAt },
}
const LIMIT = 80

export default function DeskCoins({ coins, loading, failed, usdOf, selected, onSelect, search, onSearch }) {
  const [venue, setVenue] = useState('all')
  const [sort, setSort] = useState('progress')

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase()
    return coins
      .filter((c) => venue === 'all' || c.venue === venue)
      .filter((c) => !q || `${c.name} ${c.symbol} ${c.address}`.toLowerCase().includes(q))
      .sort(SORTS[sort].by)
      .slice(0, LIMIT)
  }, [coins, venue, sort, search])

  const pending = venue === 'all' ? Object.values(loading).some(Boolean) : loading[venue]
  const down = Object.keys(failed).filter((v) => failed[v] && (venue === 'all' || venue === v))

  return (
    <section className="desk-panel desk-coins" aria-label="Coins">
      <div className="desk-search">
        <Search size={14} aria-hidden="true" />
        <input
          type="search" value={search} onChange={(e) => onSearch(e.target.value)}
          placeholder="Name, symbol or address" aria-label="Search coins to trade"
        />
      </div>
      <div className="desk-chips" role="group" aria-label="Launchpad">
        {FILTERS.map((f) => (
          <button key={f.id} type="button" className="desk-chip" aria-pressed={venue === f.id} onClick={() => setVenue(f.id)}>
            {f.label}
          </button>
        ))}
      </div>
      <select className="desk-sort" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort coins">
        {Object.entries(SORTS).map(([id, s]) => <option key={id} value={id}>{s.label}</option>)}
      </select>

      <ul className="desk-list">
        {rows.map((c) => {
          const usd = usdOf(c.quote.symbol)
          const price = priceInQuote(c, usdOf)
          return (
            <li key={c.address}>
              <button type="button" className="desk-row" aria-pressed={selected?.address === c.address} onClick={() => onSelect(c)}>
                <TrenchTokenLogo cid={c.imageCid} address={c.address} symbol={c.symbol} size={32} />
                <span className="desk-row-id">
                  <b>{c.symbol}</b>
                  <small><i className={`desk-venue is-${c.venue}`}>{VENUES[c.venue].label}</i> {c.createdAt ? formatTimeAgo(c.createdAt) : ''}</small>
                </span>
                <span className="desk-row-num">
                  <b>{usd && price ? formatCryptoPrice(price * usd) : '-'}</b>
                  <small>{c.graduated ? 'On PulseX' : `${c.progress.toFixed(1)}%`}</small>
                </span>
              </button>
            </li>
          )
        })}
        {!rows.length && !pending && !down.length && <li className="desk-note">No coins match.</li>}
        {pending && <li className="desk-note">Loading coins…</li>}
        {down.map((v) => <li key={v} className="desk-note is-bad">{VENUES[v].label} could not be read. Trying again.</li>)}
      </ul>
    </section>
  )
}
