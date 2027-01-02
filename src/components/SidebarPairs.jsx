import { useMemo, useState } from 'react'
import { BadgeCheck, ChevronLeft, CloudOff, Search, Star, X } from 'lucide-react'
import { Blank } from './States'
import Glow from './pools/Glow'
import RollingFigure from './RollingFigure'
import Sparkline from './Sparkline'
import TokenLogo from './TokenLogo'
import { useWatchlistPairs } from '../hooks/useWatchlistPairs'
import { formatCryptoPrice } from '../utils/formatters'
import { dayLine, isCore, LIST_EXCHANGES, LIST_TABS, listPairs, moveOf, roughUsd } from '../utils/pairList'
import { venueName } from '../utils/poolCompare'
import '../styles/sparkline.css'
import '../styles/pairs-list.css'

function PairRow({ pair, selected, starred, onSelect, onStar }) {
  const base = pair.baseToken?.symbol || 'Token'
  const quote = pair.quoteToken?.symbol || 'PLS'
  const move = moveOf(pair)
  const tone = move > 0 ? 'up' : move < 0 ? 'down' : 'flat'
  const line = useMemo(() => dayLine(pair), [pair])
  const exchange = venueName(pair)

  return (
    <li className={`pl-row ${selected ? 'is-selected' : ''}`}>
      {selected && <Glow />}
      <button
        type="button"
        className={`pl-star ${starred ? 'is-on' : ''}`}
        aria-pressed={starred}
        aria-label={`Save ${base} / ${quote}`}
        title={starred ? 'Remove from saved' : 'Save this pair'}
        onClick={() => onStar(pair.pairAddress)}
      >
        <Star size={14} fill={starred ? 'currentColor' : 'none'} aria-hidden="true" />
      </button>
      <button type="button" className="pl-open" aria-current={selected || undefined} onClick={() => onSelect(pair)}>
        <span className="pl-logo">
          <TokenLogo symbol={base} address={pair.baseToken?.address} customUrl={pair.info?.imageUrl} size={34} />
          {isCore(pair) && <BadgeCheck size={16} role="img" aria-label="Official contract" />}
        </span>
        <span className="pl-name">
          <b>{base}</b>
          <span>/ {quote}</span>
        </span>
        <span className="pl-line">
          {line && <Sparkline values={line.values} positions={line.positions} tone={tone === 'flat' ? 'accent' : tone} showDot={false} />}
        </span>
        <span className="pl-price"><RollingFigure still text={formatCryptoPrice(pair.priceUsd)} value={Number(pair.priceUsd)} /></span>
        <span className="pl-meta">
          {/* Nearly every pair is on PulseX, so only the others are named. */}
          {!exchange.startsWith('PulseX') && <em>{exchange}</em>}
          <span>Liq {roughUsd(pair.liquidity?.usd)}</span>
          <span className="pl-vol">Vol {roughUsd(pair.volume?.h24)}</span>
        </span>
        <span className={`pl-move is-${tone}`}>{move === null ? '–' : `${move > 0 ? '+' : ''}${move.toFixed(2)}%`}</span>
      </button>
    </li>
  )
}

/** The screener's list of pairs to choose from. */
export default function SidebarPairs({
  pairs = [],
  isLoading = false,
  currentPair,
  onSelectPair,
  watchlist = [],
  onToggleWatchlist,
  onClose,
}) {
  const [tab, setTab] = useState('hot')
  const [text, setText] = useState('')
  const [exchange, setExchange] = useState('all')
  const { watchlistPairs, isLoading: loadingSaved } = useWatchlistPairs(watchlist, pairs)

  const shown = useMemo(
    () => listPairs({ pairs, watched: watchlistPairs, tab, exchange, text, open: currentPair }),
    [pairs, watchlistPairs, tab, exchange, text, currentPair]
  )

  const saved = tab === 'watchlist'
  const waiting = saved ? loadingSaved : isLoading && pairs.length === 0
  const narrowed = Boolean(text.trim()) || exchange !== 'all'
  const current = currentPair?.pairAddress?.toLowerCase()

  return (
    <aside className="sidebar-pairs-container glass-panel pl" aria-label="Pairs">
      <div className="pl-head">
        <div className="pl-tabs" role="group" aria-label="Which pairs to list">
          {LIST_TABS.map(({ id, label }) => (
            <button key={id} type="button" aria-pressed={tab === id} onClick={() => setTab(id)}>{label}</button>
          ))}
          <button
            type="button"
            className="is-saved"
            aria-pressed={saved}
            aria-label={`Saved pairs, ${watchlist.length}`}
            title="Saved pairs"
            onClick={() => setTab('watchlist')}
          >
            <Star size={14} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
            {watchlist.length > 0 && watchlist.length}
          </button>
        </div>
        {onClose && (
          <button
            type="button"
            className="sidebar-collapse-btn"
            data-closes="left"
            onClick={onClose}
            title="Close the pairs panel ( [ )"
            aria-label="Close the pairs panel"
          >
            <ChevronLeft size={15} />
          </button>
        )}
      </div>

      <div className="pl-search">
        <Search size={15} aria-hidden="true" />
        <input
          type="text"
          placeholder="Find a pair in this list"
          aria-label="Find a pair in this list"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        {text && (
          <button type="button" onClick={() => setText('')} aria-label="Clear search"><X size={14} /></button>
        )}
      </div>
      <div className="pl-exchanges" role="group" aria-label="Exchange">
        {LIST_EXCHANGES.map(({ id, label }) => (
          <button key={id} type="button" aria-pressed={exchange === id} onClick={() => setExchange(id)}>{label}</button>
        ))}
      </div>

      <div className="pl-caption">
        <span role="status">{waiting ? 'Loading pairs' : `${shown.length} ${shown.length === 1 ? 'pair' : 'pairs'}`}</span>
        <span>Last 24 hours</span>
      </div>

      {shown.length > 0 ? (
        <ul className="sidebar-list pl-list">
          {shown.map((p) => (
            <PairRow
              key={p.pairAddress}
              pair={p}
              selected={p.pairAddress?.toLowerCase() === current}
              starred={watchlist.includes(p.pairAddress?.toLowerCase())}
              onSelect={onSelectPair}
              onStar={onToggleWatchlist}
            />
          ))}
        </ul>
      ) : waiting ? (
        <ul className="sidebar-list pl-list" aria-hidden="true">
          {Array.from({ length: 9 }, (_, i) => <li key={i} className="pl-row is-waiting"><i className="wait-bar" /><i className="wait-bar" /><i className="wait-bar" /></li>)}
        </ul>
      ) : (
        <div className="sidebar-list pl-empty">
          {narrowed ? (
            <Blank small icon={Search} title="No pairs here match that">
              <button type="button" className="btn-sm" onClick={() => { setText(''); setExchange('all') }}>Show all pairs</button>
            </Blank>
          ) : saved ? (
            <Blank small icon={Star} title="No saved pairs yet">
              <p>Press the star beside a pair to keep it here.</p>
            </Blank>
          ) : (
            <Blank small icon={CloudOff} title="The pairs could not be loaded">
              <p>They are tried again every 20 seconds.</p>
            </Blank>
          )}
        </div>
      )}
    </aside>
  )
}
