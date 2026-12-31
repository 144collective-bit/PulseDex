import { useState, useMemo, useEffect, useRef, useCallback } from 'react'
import { ArrowDown, Flame, Search, X } from 'lucide-react'
import TrenchColumn from './TrenchColumn'
import TrenchTicker from './TrenchTicker'
import TrenchActivityFeed from './TrenchActivityFeed'
import TrenchDexMovers from './TrenchDexMovers'
import TrenchTokenModal from './TrenchTokenModal'
import TrenchFilterBar from './TrenchFilterBar'
import TrenchAlerts from './TrenchAlerts'
import TrenchTabs from './TrenchTabs'
import EcosystemDirectory from './EcosystemDirectory'
import { useGlobalActivity, usePlsPrice, useTokenColumn, useProtocolStats } from '../hooks/usePumpTires'
import { useTrenchBoardView } from '../hooks/useTrenchBoardView'
import { useTrenchWatchlist } from '../hooks/useTrenchWatchlist'
import { useMediaQuery } from '../hooks/useMediaQuery'
import { useBoardAlerts } from '../hooks/useBoardAlerts'
import { useBoardKeyboard } from '../hooks/useBoardKeyboard'
import { TRENCH_COLUMNS } from '../config/pumptires'
import { FEATURES } from '../config/features'
import { formatUsd, formatCompactCount } from '../utils/formatters'
import { applyBoardView } from '../utils/trenchBoard'
import { assessTokens } from '../utils/trenchQuality'
import { advanceSeen, countUnseen } from '../utils/unseen'
import DeskMount from './desk/DeskMount'
import '../styles/trenches.css'
// After trenches.css, so the rules it deliberately restates win.
import '../styles/trenches-controls.css'
// Last: the one-panel phone layout, which outranks both of the above below 900px.
import '../styles/trenches-phone.css'

/**
 * The board's panels in reading order, for the phone's tab bar and its swipe.
 * The three token columns come from the launchpad config; the two rails follow.
 */
const PANEL_TABS = [
  ...TRENCH_COLUMNS.map((col) => ({ id: col.id, label: col.shortTitle, accent: col.accent })),
  { id: 'activity', label: 'Trades', accent: 'purple' },
  { id: 'movers', label: 'Movers', accent: 'green' },
]

/** The token columns, which are the only panels the filter bar acts on. */
const TOKEN_PANELS = new Set(TRENCH_COLUMNS.map((col) => col.id))

/** Sideways travel, in px, before a touch counts as a swipe between panels. */
const SWIPE_DISTANCE = 56

/**
 * Live bonding-curve board for the pump.tires launchpad.
 *
 * Three columns (new / closest to graduating / graduated) plus a merged trade
 * tape and a DEX mover panel for tokens that have already migrated to PulseX.
 * The board is read-only public data. Trading lives in the desk below it.
 *
 * The previous curated link directory lives on in EcosystemDirectory.jsx and is
 * restored by setting FEATURES.trenchesLive to false.
 */
export default function TrenchesView({ onOpenTokenPage, onOpenWalletModal, onOpenLaunch }) {
  const [search, setSearch] = useState('')
  const [phoneDesk, setPhoneDesk] = useState(false)

  /*
   * The header is desktop-only.
   *
   * Identity, the launchpad totals and a full-width search field cost about a
   * third of a phone screen before the board begins - and the board is the
   * reason anyone opened this page. The totals are context rather than
   * something to act on, the title repeats the tab that was just tapped, and
   * the search survives as a magnifier in the filter row, which is already the
   * one compact strip of controls. On a wide screen there is room for all of
   * it, so nothing changes there.
   */
  const narrow = useMediaQuery('(max-width: 900px)')
  const [selectedToken, setSelectedToken] = useState(null)

  /*
   * Which panel a phone is showing.
   *
   * Below 900px the board shows one panel at full width instead of squeezing
   * them side by side: two columns abreast left each row about 170px, which
   * cut every name and pushed graduations, the tape and the movers a long
   * scroll below. The comparison between columns is a tap or a swipe away
   * instead of being on screen in a form nobody could read.
   */
  const [panel, setPanel] = useState('new')
  const boardRef = useRef(null)

  const showPanel = useCallback((id) => {
    setPanel(id)
    // A new panel starts at its top: if the last one was scrolled deep, bring
    // the board back up under the tabs rather than landing mid-list.
    const board = boardRef.current
    if (board && board.getBoundingClientRect().top < 0) {
      board.scrollIntoView({ block: 'start' })
    }
  }, [])

  // Swipe sideways across the board to move along the tabs.
  const touchRef = useRef(null)
  const onTouchStart = (e) => {
    const t = e.touches[0]
    touchRef.current = e.touches.length === 1 ? { x: t.clientX, y: t.clientY } : null
  }
  const onTouchEnd = (e) => {
    const start = touchRef.current
    touchRef.current = null
    if (!start || !narrow) return
    const t = e.changedTouches[0]
    const dx = t.clientX - start.x
    const dy = t.clientY - start.y
    // Mostly sideways, or it is a scroll that drifted.
    if (Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * 1.6) return
    const index = PANEL_TABS.findIndex((p) => p.id === panel)
    const next = PANEL_TABS[index + (dx < 0 ? 1 : -1)]
    if (next) showPanel(next.id)
  }

  const { data: plsPrice } = usePlsPrice()
  const { data: stats } = useProtocolStats()

  const {
    filters,
    updateFilters,
    resetFilters,
    quality,
    updateQuality,
    orders,
    setColumnOrder,
    reportCounts,
    totals,
  } = useTrenchBoardView()

  const { watchedSet, isWatched, toggle: toggleWatch, count: watchlistCount } =
    useTrenchWatchlist()

  const onBoardKeyDown = useBoardKeyboard()

  // Unfiltered King-of-the-Hill list, shared with the matching column through
  // React Query's cache — this drives the ticker and the trade tape's targets.
  const { data: kothData } = useTokenColumn('top_bonding', '')

  const kothTokens = useMemo(
    () => kothData?.pages.flatMap((p) => p.tokens) || [],
    [kothData]
  )

  // The tape merges per-token feeds, so keep the target list small and stable.
  const activityAddresses = useMemo(
    () => kothTokens.slice(0, 10).map((t) => t.address),
    [kothTokens]
  )

  const tokenIndex = useMemo(() => {
    const index = {}
    kothTokens.forEach((t) => {
      index[t.address] = t
    })
    return index
  }, [kothTokens])

  // Debounce the search so typing doesn't fire a request per keystroke.
  const [debouncedSearch, setDebouncedSearch] = useState('')
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedSearch(search.trim()), 350)
    return () => window.clearTimeout(id)
  }, [search])

  /*
   * The other two columns' lists, for the alert diffing below.
   *
   * These are the same queries the columns themselves run - React Query serves
   * both callers from one cache entry, so subscribing here costs no extra
   * requests. The New column's key follows whichever feed it is reading.
   */
  const { data: newData } = useTokenColumn(orders.new.feed, debouncedSearch)
  const { data: gradData } = useTokenColumn('launch_timestamp', debouncedSearch)

  const newTokens = useMemo(
    () => newData?.pages.flatMap((p) => p.tokens) || [],
    [newData]
  )
  const gradTokens = useMemo(
    () => gradData?.pages.flatMap((p) => p.tokens) || [],
    [gradData]
  )

  const { newAddresses, alerts, dismiss } = useBoardAlerts({
    // The first page only. Scrolling loads older rows into these lists, and
    // diffing those would announce a graduation from last month as news.
    newTokens: newData?.pages[0]?.tokens,
    gradTokens: gradData?.pages[0]?.tokens,
    kothTokens,
    // A search narrows every column, so arrivals and departures are the query
    // changing rather than the launchpad moving.
    enabled: !debouncedSearch,
  })

  /*
   * What the phone's tabs count: arrivals on the panels you are not looking at.
   *
   * New Launches, Graduations and the tape are the three things that arrive.
   * King of the Hill and Movers are rankings of what is already here, so they
   * carry no number. A search narrows the lists, so counting waits it out.
   */
  const { data: tape } = useGlobalActivity(activityAddresses)
  const feeds = useMemo(() => {
    if (!narrow || debouncedSearch) return {}
    const view = { sort: 'default', filters, plsPrice, watchedSet }
    const feed = (key, tokens, shown, time) => ({
      key,
      times: tokens.map(time),
      shown: shown.map(time),
    })
    const newShown = applyBoardView(newTokens, {
      ...view,
      variant: 'new',
      quality,
      verdicts: assessTokens(newTokens).verdicts,
    })
    const gradShown = applyBoardView(gradTokens, { ...view, variant: 'grad' })
    const trades = tape || []
    return {
      new: feed(`new:${orders.new.feed}`, newTokens, newShown, (t) => t.createdAt),
      grad: feed('grad', gradTokens, gradShown, (t) => t.launchedAt),
      activity: feed('activity', trades, trades, (t) => t.timestamp),
    }
  }, [narrow, debouncedSearch, filters, plsPrice, watchedSet, newTokens, gradTokens, tape, quality, orders.new.feed])

  // Adjusted while rendering rather than in an effect, so an opened tab never
  // paints once with the number it is about to lose.
  const [seen, setSeen] = useState({})
  const marks = advanceSeen(seen, feeds, panel)
  if (marks !== seen) setSeen(marks)
  const unseen = countUnseen(marks, feeds)

  if (!FEATURES.trenchesLive) {
    return <EcosystemDirectory />
  }

  /*
   * Wide screens have the desk under the board. A phone's list keeps loading as
   * it scrolls, so nothing under it is ever reached: there the button swaps one
   * for the other instead.
   */
  const onPhoneDesk = narrow && phoneDesk
  const toDesk = () => {
    if (!narrow) return document.getElementById('trading-desk')?.scrollIntoView({ block: 'start' })
    setPhoneDesk(!phoneDesk)
    window.scrollTo(0, 0)
  }
  const jump = (
    <button type="button" className="desk-jump" onClick={toDesk}>
      {onPhoneDesk ? 'Back to the board' : 'Trading desk'}
      {!narrow && <ArrowDown size={13} aria-hidden="true" />}
    </button>
  )
  const actions = (
    <div className="desk-jumps">
      {jump}
      <button type="button" className="desk-jump is-launch" onClick={onOpenLaunch}>Launch a coin</button>
    </div>
  )

  return (
    <>
    {narrow && actions}
    <div className="trenches-live-page" hidden={onPhoneDesk}>
      {/* Header: identity, launchpad totals, search. Desktop only - see above. */}
      {!narrow && (
      <header className="trenches-live-head">
        <div className="tlh-brand">
          <div className="trenches-badge">
            <Flame size={13} className="text-pulse-yellow animate-pulse" />
            <span>THE TRENCHES</span>
            <span className="trenches-live-tag">LIVE</span>
          </div>
          {actions}
          <p className="tlh-sub">
            Bonding-curve launches on PulseChain, straight from the pump.tires feed.
          </p>
        </div>

        {stats && (
          <div className="tlh-stats font-mono">
            <div className="tlh-stat">
              <span className="tlh-stat-label">Tokens</span>
              <span className="tlh-stat-val">{formatCompactCount(stats.totalTokens)}</span>
            </div>
            <div className="tlh-stat">
              <span className="tlh-stat-label">Graduated</span>
              <span className="tlh-stat-val text-pulse-green">
                {formatCompactCount(stats.totalLaunches)}
              </span>
            </div>
            <div className="tlh-stat">
              <span className="tlh-stat-label">Volume</span>
              <span className="tlh-stat-val">{formatUsd(stats.totalVolumeUsd)}</span>
            </div>
            <div className="tlh-stat">
              <span className="tlh-stat-label">Fees Burned</span>
              <span className="tlh-stat-val text-pulse-purple">
                {formatUsd(stats.feesBurnedUsd)}
              </span>
            </div>
          </div>
        )}

        <div className="tlh-search">
          <Search size={13} className="tlh-search-icon" />
          <input
            type="text"
            className="tlh-search-input font-mono"
            placeholder="Search name, symbol or address…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search launchpad tokens"
          />
          {search && (
            <button
              type="button"
              className="tlh-search-clear"
              onClick={() => setSearch('')}
              aria-label="Clear search"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </header>
      )}

      {/* King-of-the-hill ticker */}
      <TrenchTicker
        tokens={kothTokens}
        plsPrice={plsPrice}
        onSelectToken={setSelectedToken}
      />

      {/* Phone: the tab bar that picks the one panel on screen. */}
      {narrow && <TrenchTabs tabs={PANEL_TABS} active={panel} counts={unseen} onChange={showPanel} />}

      {/* The filters act on token rows, so the two rails go without the bar. */}
      {(!narrow || TOKEN_PANELS.has(panel)) && (
      <TrenchFilterBar
        filters={filters}
        onChange={updateFilters}
        onReset={resetFilters}
        shown={totals.shown}
        loaded={totals.loaded}
        watchlistCount={watchlistCount}
        search={search}
        onSearchChange={setSearch}
      />
      )}

      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions --
          the handler only ever acts on a focused row, which is a button. */}
      <div
        ref={boardRef}
        className="trenches-board"
        data-panel={panel}
        onKeyDown={onBoardKeyDown}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {/*
          Launch quality is New Launches' own control: passing the handler is
          what gives a column the menu, and only that column gets it.
        */}
        {TRENCH_COLUMNS.map((col) => (
          <div key={col.id} id={`trench-panel-${col.id}`} className={`trenches-slot slot-${col.id}`}>
            <TrenchColumn
              title={col.title}
              shortTitle={col.shortTitle}
              filter={orders[col.id].feed}
              feeds={col.feeds}
              accent={col.accent}
              variant={col.id}
              search={debouncedSearch}
              plsPrice={plsPrice}
              onSelectToken={setSelectedToken}
              sort={orders[col.id].sort}
              onSortChange={(sort) => setColumnOrder(col.id, { sort })}
              onFeedChange={(feed) => setColumnOrder(col.id, { feed })}
              filters={filters}
              onResetFilters={resetFilters}
              watchedSet={watchedSet}
              isWatched={isWatched}
              onToggleWatch={toggleWatch}
              onCounts={reportCounts}
              newAddresses={col.id === 'new' ? newAddresses : null}
              quality={col.id === 'new' ? quality : null}
              onQualityChange={col.id === 'new' ? updateQuality : null}
            />
          </div>
        ))}

        <div id="trench-panel-activity" className="trenches-slot slot-activity">
          <TrenchActivityFeed
            addresses={activityAddresses}
            tokenIndex={tokenIndex}
            onSelectToken={setSelectedToken}
          />
        </div>

        <div id="trench-panel-movers" className="trenches-slot slot-movers">
          <TrenchDexMovers onSelectToken={setSelectedToken} />
        </div>
      </div>

      <TrenchAlerts alerts={alerts} onDismiss={dismiss} onSelectToken={setSelectedToken} />

      {selectedToken && (
        <TrenchTokenModal
          token={selectedToken}
          plsPrice={plsPrice}
          isWatched={isWatched(selectedToken.address)}
          onToggleWatch={toggleWatch}
          onClose={() => setSelectedToken(null)}
          onOpenFullPage={(t) => {
            setSelectedToken(null)
            onOpenTokenPage?.(t.address)
          }}
        />
      )}
    </div>
    {(!narrow || phoneDesk) && <DeskMount onConnect={onOpenWalletModal} />}
    </>
  )
}
