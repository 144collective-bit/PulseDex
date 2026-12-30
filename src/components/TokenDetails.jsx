import { useState, useMemo, useRef } from 'react'
import {
  ArrowLeftRight,
  Copy,
  Check,
  ExternalLink,
  Globe,
  Send,
  Star,
  Bell,
  MoreVertical,
  X,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Layers,
} from 'lucide-react'
import TokenLogo from './TokenLogo'
import SwapPanel from './dex/SwapPanel'
import VenueLinks from './dex/VenueLinks'
import { holdsToken } from '../utils/poolCompare'
import Glow from './pools/Glow'
import PoolPage from './pools/PoolPage'
import RatioFavourites from './pools/RatioFavourites'
import { NATIVE_PLS_PLACEHOLDER as NATIVE_PLS_ADDRESS } from '../config/dex'
import { useUserProfile } from '../context/UserProfileContext'
import { formatCryptoPrice, safeExternalUrl } from '../utils/formatters'
import { useDismissable } from '../hooks/useDismissable'
import { usePriceAlerts } from '../hooks/usePriceAlerts'
import { useRatioFavourites } from '../hooks/useRatioFavourites'
import { tradersIn, useTraders } from '../services/traders'
import FloatingMenu from './FloatingMenu'
import PriceAlertPanel from './PriceAlertPanel'
import '../styles/dex.css'
import '../styles/chart-pro.css'
import '../styles/token-panel.css'


const HOW_SPLIT = 'Every trade in this pool added up from the blockchain, in dollars at the time of each one'
const NO_SPLIT = 'What was bought and sold could not be read just now'
const HOW_COUNTED = 'Different wallets that traded in this pool, counted on the blockchain. One that bought and sold is in both sides.'
const NO_COUNT = 'The wallets could not be counted just now'

export default function TokenDetails({
  pair,
  allPairs = [],
  onSelectPair,
  isStarred = false,
  onToggleStar,
  watchlistCount = 0,
  onClose,
}) {
  const { triggerSound } = useUserProfile()
  const [copiedToken, setCopiedToken] = useState(false)
  const [timeframe, setTimeframe] = useState('24H') // '5M', '1H', '6H', '24H'
  const [showMoreSocials, setShowMoreSocials] = useState(false)
  const alertMenu = useDismissable()
  const traderCounts = useTraders(pair?.pairAddress)
  const { alerts } = usePriceAlerts(pair?.pairAddress)
  const alertsWaiting = pair ? alerts.filter((a) => !a.hitAt).length : 0
  const [choosingPool, setChoosingPool] = useState(null) // 'all', 'ratio', or a saved ratio
  const ratioButton = useRef(null)
  const { ratios: savedRatios } = useRatioFavourites()
  // A pool may list the token second. Choosing one must not change whose pools these are.
  const [chosen, setChosen] = useState(null)
  const poolsOf = chosen && chosen.pool === pair?.pairAddress ? chosen.token : pair?.baseToken

  // By address, not symbol: a copy of a coin is not another pool of it.
  const otherPools = useMemo(() => {
    if (!pair || !allPairs || !allPairs.length) return []
    const current = pair.pairAddress?.toLowerCase()
    return allPairs.filter((p) => p.pairAddress?.toLowerCase() !== current && holdsToken(p, poolsOf?.address))
  }, [pair, allPairs, poolsOf?.address])

  if (!pair) {
    return (
      <div className="dex-sidebar-card">
        <div className="dex-empty-state">
          <p>Select a token pair to view live details</p>
        </div>
      </div>
    )
  }

  const base = pair.baseToken || {}
  const quote = pair.quoteToken || {}

  // Determine swap tokens for the selected pair
  const isBaseNative =
    !base.address ||
    base.address.toLowerCase() === NATIVE_PLS_ADDRESS.toLowerCase() ||
    base.symbol?.toUpperCase() === 'PLS' ||
    base.symbol?.toUpperCase() === 'WPLS'

  const swapFrom = isBaseNative
    ? (quote.address || NATIVE_PLS_ADDRESS)
    : NATIVE_PLS_ADDRESS

  const swapTo = isBaseNative
    ? (quote.address || '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39')
    : (base.address || '0x2b591e99afE9f32eAA6214f7B7629768c40Eeb39')

  const copyToClipboard = (text) => {
    if (!text) return
    navigator.clipboard.writeText(text)
    setCopiedToken(true)
    triggerSound('click')
    setTimeout(() => setCopiedToken(false), 2000)
  }

  // Format currency / numbers cleanly like DexScreener
  const formatUsdPrice = (price) => {
    return formatCryptoPrice(price)
  }

  const formatNativePrice = (price, quoteSym) => {
    const num = Number(price || 0)
    if (num === 0) return `0.00 ${quoteSym || ''}`
    let formatted = num < 0.0001 ? num.toFixed(6) : num < 1 ? num.toFixed(4) : num < 1000 ? num.toFixed(4) : num.toLocaleString(undefined, { maximumFractionDigits: 2 })
    return `${formatted} ${quoteSym || ''}`
  }

  const formatCompact = (val) => {
    const num = Number(val || 0)
    if (num >= 1_000_000_000) return `$${(num / 1_000_000_000).toFixed(1)}B`
    if (num >= 1_000_000) return `$${(num / 1_000_000).toFixed(1)}M`
    if (num >= 1_000) return `$${(num / 1_000).toFixed(0)}K`
    const cents = Number.isInteger(num) ? 0 : 2
    return `$${num.toLocaleString('en-US', { minimumFractionDigits: cents, maximumFractionDigits: 2 })}`
  }

  const formatPercentChange = (val) => {
    const num = Number(val || 0)
    const isPositive = num >= 0
    const text = `${isPositive ? '' : ''}${num.toFixed(2)}%`
    return {
      text,
      isPositive,
      className: isPositive ? 'dex-text-green' : 'dex-text-red',
    }
  }

  // Map timeframe to keys in dexscreener pair object
  const tfKeyMap = {
    '5M': 'm5',
    '1H': 'h1',
    '6H': 'h6',
    '24H': 'h24',
  }

  const activeKey = tfKeyMap[timeframe] || 'h24'

  // Dynamic TXNS & Volume based on selected timeframe
  // What the listing leaves out is nothing traded, never a stand-in figure.
  const currentTxns = pair.txns?.[activeKey] || { buys: 0, sells: 0 }
  const totalTxnsCount = (currentTxns.buys || 0) + (currentTxns.sells || 0)
  const buyTxnPercent = totalTxnsCount > 0 ? (currentTxns.buys / totalTxnsCount) * 100 : 50


  // Wallets that signed a trade here, counted from the chain. No count is a dash.
  const traders = tradersIn(traderCounts.data, activeKey, base.address)
  const traderSides = traders ? traders.buyers + traders.sellers : 0
  const buyersPercent = traderSides > 0 ? (traders.buyers / traderSides) * 100 : 50
  const counting = traderCounts.countable && traderCounts.isPending
  const bothSidesUsd = traders?.boughtUsd == null ? 0 : traders.boughtUsd + traders.soldUsd
  // The two sides and their total come from one reading, so they always add up.
  // The listing refreshes at other moments, and stands in only without one.
  const totalVolume = traders?.boughtUsd == null ? Number(pair.volume?.[activeKey] || 0) : bothSidesUsd
  const boughtPercent = bothSidesUsd > 0 ? (traders.boughtUsd / bothSidesUsd) * 100 : 50
  const sideVolume = (usd) => (usd != null ? formatCompact(usd) : counting ? '…' : '—')
  const splitHint = traders?.boughtUsd != null || counting ? HOW_SPLIT : NO_SPLIT
  const walletCount = (n) => (traders ? n.toLocaleString() : counting ? '…' : '—')

  // Social Links extraction
  const websites = pair.info?.websites || []
  const socials = pair.info?.socials || []
  const websiteUrl = safeExternalUrl(websites[0]?.url, `https://scan.pulsechain.com/token/${base.address}`)
  const twitterObj = socials.find((s) => s.type?.toLowerCase() === 'twitter' || s.platform?.toLowerCase() === 'twitter')
  const twitterUrl = safeExternalUrl(twitterObj?.url, `https://twitter.com/search?q=%24${base.symbol}`)
  const telegramObj = socials.find((s) => s.type?.toLowerCase() === 'telegram' || s.platform?.toLowerCase() === 'telegram')
  const telegramUrl = safeExternalUrl(telegramObj?.url, 'https://t.me/PulseChainCom')


  return (
    <div className="dex-sidebar-card tp-card">
      {/* Top Header Row with Logo, Name & Actions */}
      <div className="dex-header-bar">
        <div className="dex-header-left">
          <div className="dex-logo-avatar">
            <TokenLogo
              symbol={base.symbol}
              address={base.address}
              customUrl={pair.info?.imageUrl}
              size={26}
            />
          </div>
          <span className="dex-header-token-name">{base.symbol || 'TOKEN'}</span>
        </div>
        <div className="dex-header-right">
          <button className="dex-control-icon-btn" title="More Options">
            <MoreVertical size={16} />
          </button>
          {onClose && (
            <button
              type="button"
              className="dex-control-icon-btn panel-close-btn"
              data-closes="right"
              onClick={onClose}
              title="Close the token panel ( ] )"
              aria-label="Close the token panel"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Main Token Subheader */}
      <div className="dex-token-intro">
        <div className="dex-pair-headline">
          <span className="dex-base-sym">{base.symbol}</span>
          <button
            className="dex-copy-icon-btn"
            onClick={() => copyToClipboard(base.address || pair.pairAddress)}
            title="Copy Contract Address"
          >
            {copiedToken ? (
              <Check size={13} className="dex-text-green" />
            ) : (
              <Copy size={13} />
            )}
          </button>
          <span className="dex-slash">/</span>
          <span className="dex-quote-sym">{quote.symbol}</span>
        </div>

        {/* Chain & DEX Breadcrumbs + Other Pools Button */}
        <div className="dex-breadcrumbs-row">
          <div className="dex-chain-pill">
            <span className="dex-pulse-gradient-dot"></span>
            <span>PulseChain</span>
          </div>
          <span className="dex-breadcrumb-arrow">&gt;</span>
          <div className="dex-exchange-pill">
            <span className="dex-pulsex-x">X</span>
            <span>{pair.dexId ? (pair.dexId.charAt(0).toUpperCase() + pair.dexId.slice(1)) : 'PulseX'}</span>
            <span className="dex-version-chip">{pair.labels?.[0] || 'V1'}</span>
          </div>
        </div>

        <div className="tp-ways">
          <button type="button" className="pp-open" aria-haspopup="dialog" onClick={() => setChoosingPool('all')}>
            <Glow />
            <Layers size={15} aria-hidden="true" />
            <span>Choose pool</span>
            <em>{otherPools.length > 0 ? `${otherPools.length + 1} pools` : 'See all'}</em>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
          <button ref={ratioButton} type="button" className="tp-ratio" aria-haspopup="dialog" title="Pick two tokens and see every pool that trades them" onClick={() => setChoosingPool('ratio')}>
            <ArrowLeftRight size={15} aria-hidden="true" /> Ratio
          </button>
        </div>
        <RatioFavourites ratios={savedRatios} onOpen={setChoosingPool} />

        {/* Social / Info Buttons */}
        <div className="dex-social-links-row">
          <a
            href={websiteUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="dex-social-pill"
          >
            <Globe size={13} />
            <span>Website</span>
          </a>
          <a
            href={twitterUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="dex-social-pill"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
            </svg>
            <span>Twitter</span>
          </a>
          <a
            href={telegramUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="dex-social-pill"
          >
            <Send size={13} />
            <span>Telegram</span>
          </a>
          <button
            className={`dex-social-pill dex-social-more-btn ${showMoreSocials ? 'active' : ''}`}
            onClick={() => setShowMoreSocials(!showMoreSocials)}
          >
            {showMoreSocials ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>

        {/* Expanded Links Dropdown */}
        {showMoreSocials && (
          <div className="dex-expanded-links-panel">
            <a
              href={`https://scan.pulsechain.com/address/${base.address}`}
              target="_blank"
              rel="noopener noreferrer"
              className="dex-sublink"
            >
              <span>PulseScan Contract</span>
              <ExternalLink size={12} />
            </a>
            <a
              href={`https://dexscreener.com/pulsechain/${pair.pairAddress}`}
              target="_blank"
              rel="noopener noreferrer"
              className="dex-sublink"
            >
              <span>DexScreener Official</span>
              <ExternalLink size={12} />
            </a>
          </div>
        )}
      </div>

      {/* 2-Column Price Grid */}
      <div className="dex-price-cards-grid">
        <div className="dex-metric-card">
          <span className="dex-card-label">Price in dollars</span>
          <span className="dex-card-value font-mono">
            {formatUsdPrice(pair.priceUsd)}
          </span>
        </div>
        <div className="dex-metric-card">
          <span className="dex-card-label">Price in {quote.symbol}</span>
          <span className="dex-card-value font-mono">
            {formatNativePrice(pair.priceNative, quote.symbol)}
          </span>
        </div>
      </div>

      {/* 3-Column Metrics Grid (Liquidity, FDV, MktCap) */}
      <div className="dex-trio-metrics-grid">
        <div className="dex-metric-card">
          <span className="dex-card-label">Liquidity</span>
          <span className="dex-card-value font-mono">
            {pair.liquidity?.usd ? formatCompact(pair.liquidity.usd) : '—'}
          </span>
        </div>
        <div className="dex-metric-card">
          <span className="dex-card-label has-dashed-border">FDV</span>
          <span className="dex-card-value font-mono">
            {pair.fdv ? formatCompact(pair.fdv) : '—'}
          </span>
        </div>
        <div className="dex-metric-card">
          <span className="dex-card-label has-dashed-border">Market cap</span>
          <span className="dex-card-value font-mono">
            {pair.marketCap || pair.fdv ? formatCompact(pair.marketCap || pair.fdv) : '—'}
          </span>
        </div>
      </div>

      {/* 4-Column Timeframes (5M, 1H, 6H, 24H) */}
      <div className="dex-timeframes-bar">
        {['5M', '1H', '6H', '24H'].map((tf) => {
          const changeData = formatPercentChange(pair.priceChange?.[tfKeyMap[tf]])
          const isActive = timeframe === tf
          return (
            <button
              key={tf}
              className={`dex-timeframe-tab ${isActive ? 'active' : ''}`}
              onClick={() => setTimeframe(tf)}
            >
              <span className="dex-tf-title">{tf}</span>
              <span className={`dex-tf-percent font-mono ${changeData.className}`}>
                {changeData.text}
              </span>
            </button>
          )
        })}
      </div>

      {/* Activity Breakdown (TXNS, VOLUME) */}
      <div className="dex-activity-section">
        {/* Row 1: TXNS */}
        <div className="dex-activity-row">
          <div className="dex-act-main-col">
            <span className="dex-act-label">Trades</span>
            <span className="dex-act-main-num font-mono">
              {totalTxnsCount.toLocaleString()}
            </span>
          </div>
          <div className="dex-act-split-col">
            <div className="dex-act-split-header">
              <div className="dex-act-subgroup">
                <span className="dex-act-label">Buys</span>
                <span className="dex-act-sub-num font-mono">
                  {(currentTxns.buys || 0).toLocaleString()}
                </span>
              </div>
              <div className="dex-act-subgroup text-right">
                <span className="dex-act-label">Sells</span>
                <span className="dex-act-sub-num font-mono">
                  {(currentTxns.sells || 0).toLocaleString()}
                </span>
              </div>
            </div>
            {/* Split Progress Bar */}
            <div className="dex-dual-progress-bar">
              <div
                className="dex-progress-segment dex-progress-buy"
                style={{ width: `${buyTxnPercent}%` }}
              ></div>
              <div
                className="dex-progress-segment dex-progress-sell"
                style={{ width: `${100 - buyTxnPercent}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Row 2: VOLUME */}
        <div className="dex-activity-row" aria-busy={counting}>
          <div className="dex-act-main-col">
            <span className="dex-act-label">Volume</span>
            <span className="dex-act-main-num font-mono">
              {formatCompact(totalVolume)}
            </span>
          </div>
          <div className="dex-act-split-col">
            <div className="dex-act-split-header">
              <div className="dex-act-subgroup">
                <span className="dex-act-label" title={splitHint}>Bought</span>
                <span className="dex-act-sub-num font-mono">
                  {sideVolume(traders?.boughtUsd)}
                </span>
              </div>
              <div className="dex-act-subgroup text-right">
                <span className="dex-act-label" title={splitHint}>Sold</span>
                <span className="dex-act-sub-num font-mono">
                  {sideVolume(traders?.soldUsd)}
                </span>
              </div>
            </div>
            {/* Split Progress Bar */}
            <div className={`dex-dual-progress-bar${bothSidesUsd ? '' : ' is-empty'}`}>
              <div
                className="dex-progress-segment dex-progress-buy"
                style={{ width: `${boughtPercent}%` }}
              ></div>
              <div
                className="dex-progress-segment dex-progress-sell"
                style={{ width: `${100 - boughtPercent}%` }}
              ></div>
            </div>
          </div>
        </div>

        {/* Row 3: TRADERS */}
        {traderCounts.countable && (
          <div className="dex-activity-row" aria-busy={counting}>
            <div className="dex-act-main-col">
              <span className="dex-act-label" title={HOW_COUNTED}>Traders</span>
              <span className="dex-act-main-num font-mono" title={traders || counting ? undefined : NO_COUNT}>
                {walletCount(traders?.wallets)}
              </span>
            </div>
            <div className="dex-act-split-col">
              <div className="dex-act-split-header">
                <div className="dex-act-subgroup">
                  <span className="dex-act-label" title={HOW_COUNTED}>Buyers</span>
                  <span className="dex-act-sub-num font-mono">{walletCount(traders?.buyers)}</span>
                </div>
                <div className="dex-act-subgroup text-right">
                  <span className="dex-act-label" title={HOW_COUNTED}>Sellers</span>
                  <span className="dex-act-sub-num font-mono">{walletCount(traders?.sellers)}</span>
                </div>
              </div>
              <div className={`dex-dual-progress-bar${traderSides ? '' : ' is-empty'}`}>
                <div className="dex-progress-segment dex-progress-buy" style={{ width: `${buyersPercent}%` }}></div>
                <div className="dex-progress-segment dex-progress-sell" style={{ width: `${100 - buyersPercent}%` }}></div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Action Buttons: Watchlist + Alerts */}
      <div className="dex-bottom-actions-grid">
        <button
          className={`dex-action-pill-btn ${isStarred ? 'starred' : ''}`}
          onClick={onToggleStar}
        >
          <Star
            size={14}
            className={isStarred ? 'fill-yellow-400 text-yellow-400' : 'text-white'}
          />
          <span>Watchlist</span>
          <span className="dex-action-counter-chip">{watchlistCount}</span>
        </button>

        {/* This used to light up and do nothing. */}
        <div className="dex-alert-wrap" ref={alertMenu.wrapRef}>
          <button
            ref={alertMenu.buttonRef}
            className={`dex-action-pill-btn ${alertsWaiting ? 'active' : ''}`}
            onClick={alertMenu.toggle}
            aria-haspopup="dialog"
            aria-expanded={alertMenu.open}
          >
            <Bell size={14} />
            <span>Alerts</span>
            {alertsWaiting > 0 && <span className="dex-action-counter-chip">{alertsWaiting}</span>}
          </button>
          {alertMenu.open && (
            <FloatingMenu
              anchorRef={alertMenu.buttonRef}
              floatRef={alertMenu.floatRef}
              align="right"
              onDismiss={alertMenu.close}
              className="chart-menu-panel is-wide"
              role="dialog"
              aria-label="Price alerts"
            >
              <PriceAlertPanel
                pairAddress={pair.pairAddress}
                symbol={pair.baseToken?.symbol}
                price={Number(pair.priceUsd)}
              />
            </FloatingMenu>
          )}
        </div>
      </div>

      {/* ⚡ Instant DEX Aggregator Widget for Selected Token */}
      <div className="dex-token-swap-widget-card">
        {/* Our own panel, quoting PulseX directly, in place of the third-party
            aggregator embed that used to sit here. */}
        <SwapPanel
          key={`token-swap-${base.address || quote.address}`}
          initialFrom={swapFrom}
          initialTo={swapTo}
          compact
        />
      </div>

      {/* One card per venue that actually has a pool for this token, so every
          link lands on real liquidity rather than an empty pair. */}
      <VenueLinks pairs={[pair, ...otherPools]} />

      {choosingPool && (
        <PoolPage
          token={{ ...poolsOf, logo: poolsOf === pair.baseToken ? pair.info?.imageUrl : undefined }}
          known={[pair, ...otherPools]}
          current={pair.pairAddress}
          startRatio={choosingPool === 'all' ? undefined : choosingPool === 'ratio' ? { a: poolsOf, b: poolsOf === pair.baseToken || poolsOf?.address?.toLowerCase() === base.address?.toLowerCase() ? quote : base } : choosingPool}
          onSelect={(p, of) => {
            triggerSound('click')
            setChosen({ pool: p.pairAddress, token: of })
            onSelectPair?.(p)
          }}
          onClose={() => {
            setChoosingPool(null)
            // The saved ratio that opened it may have been taken out meanwhile.
            requestAnimationFrame(() => {
              if (document.activeElement === document.body) ratioButton.current?.focus({ preventScroll: true })
            })
          }}
        />
      )}
    </div>
  )
}
