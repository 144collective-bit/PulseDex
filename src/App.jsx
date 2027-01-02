import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react'
import RouteErrorBoundary from './components/RouteErrorBoundary'
import { loadWithRetry } from './utils/lazyRetry'
import { WagmiProvider } from 'wagmi'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { wagmiConfig } from './config/wagmi'
import { DEFAULT_PAIR_ADDRESS } from './config/pulsechain'
import { getPulsePair, getTopPulsePairs } from './services/dexscreener'
import { TrendingUp, Zap, Layers, Flame } from 'lucide-react'

import HomeView from './components/HomeView'
import { Waiting } from './components/States'
import { useTokenRoute } from './hooks/useTokenRoute'
import { useLaunchRoute } from './hooks/useLaunchRoute'
import { useProfileRoute } from './hooks/useProfileRoute'
import { usePlsPrice } from './hooks/usePumpTires'
import Navbar from './components/Navbar'
import MobileBottomNav from './components/MobileBottomNav'
import PriceAlertWatcher from './components/PriceAlertWatcher'
import TickerMarquee from './components/TickerMarquee'
import SidebarPairs from './components/SidebarPairs'
import SideTab from './components/SideTab'
import { useSidePanels } from './hooks/useSidePanels'
import './styles/side-panels.css'
import PairHeader from './components/PairHeader'
import TokenDetails from './components/TokenDetails'
import { SiweAuthProvider, useSiweAuth } from './context/SiweAuthContext'
import { NotificationsProvider } from './context/NotificationsContext'

/*
 * Tabs are fetched when they are first opened, not before.
 *
 * Only one of these is ever on screen, and the shell already mounts them that
 * way - but importing them statically still put every one into the first
 * download. Someone arriving to look at a price was paying for the charting
 * library and the trenches board before anything appeared.
 *
 * Home is deliberately not in this list. It is the landing page, so deferring
 * it would only add a round trip to the one view everybody sees.
 */
/*
 * Routes are loaded on demand, and a load can fail.
 *
 * `lazyRoute` is `lazy` with the one behaviour a hashed-chunk build needs: a
 * retry, then a reload, rather than an unhandled rejection that unmounts the
 * app. See src/utils/lazyRetry.js - the failure it exists for is a tab left
 * open across a deployment, which is every reader of a site that ships often.
 */
const lazyRoute = (importer) => lazy(() => loadWithRetry(importer))

const TokenPage = lazyRoute(() => import('./components/TokenPage'))
const TrenchesView = lazyRoute(() => import('./components/TrenchesView'))
const LaunchView = lazyRoute(() => import('./components/LaunchView'))
const SocialView = lazyRoute(() => import('./components/SocialView'))
const ProfilePage = lazyRoute(() => import('./components/social/ProfilePage'))
const MarketOverview = lazyRoute(() => import('./components/MarketOverview'))
const PortfolioSection = lazyRoute(() => import('./components/PortfolioSection'))
const ProfileView = lazyRoute(() => import('./components/ProfileView'))

/*
 * The screener's two heavy panels, split from the tab around them.
 *
 * The chart carries lightweight-charts and the drawing tools; the tape carries
 * the swap reconstruction. Neither is needed to render the pair header and the
 * sidebar, which is what the screener shows first.
 */
const TradingChart = lazyRoute(() => import('./components/TradingChart'))
const TradeHistory = lazyRoute(() => import('./components/TradeHistory'))

// Modals: opened by a deliberate action, so never part of a first load.
const WalletConnectModal = lazyRoute(() => import('./components/WalletConnectModal'))
const UserProfileModal = lazyRoute(() => import('./components/UserProfileModal'))
import { UserProfileProvider, useUserProfile } from './context/UserProfileContext'
import { FEATURES } from './config/features'

import './App.css'
// After App.css: the shared light and elevation levels, then the two bars.
import './styles/depth.css'
import './styles/header.css'
import './styles/nav-bars.css'
import { pairPath, readPairPath } from './utils/pairPath'
import { isPhoneBrowser } from './utils/walletTargets'
import { readScoped, subscribeScoped, writeScoped } from './utils/profileStorage'

/**
 * Query defaults, set once.
 *
 * This was a bare `new QueryClient()`, which meant every hook in the app
 * improvised its own policy and the ones that forgot inherited React Query's
 * defaults - three retries with backoff on every failure, including the ones
 * that will never succeed. Against public APIs that rate-limit bursts, retrying
 * a 429 three times is how a brief limit becomes a sustained one.
 */
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      /*
       * Retry once, and not at all for answers that are final.
       *
       * A 404 and a 400 are the server's settled opinion; asking again wastes a
       * request and delays the error the reader needs to see. A timeout or a
       * 5xx is worth one more try, because those genuinely do pass.
       */
      retry: (failureCount, error) => {
        const status = error?.status
        if (status >= 400 && status < 500 && status !== 429) return false
        return failureCount < 1
      },
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),

      // Data that is one poll old is still worth showing while the next one is
      // in flight. Hooks that need fresher than this say so themselves.
      staleTime: 15_000,
      gcTime: 5 * 60_000,

      /*
       * No refetch on focus. Every tab switch and every return to the window
       * would otherwise refire every visible query at once - a burst that these
       * APIs answer with a rate limit, on the one interaction where the user is
       * most likely to be looking at the result.
       */
      refetchOnWindowFocus: false,
      refetchOnReconnect: true,

      /*
       * `placeholderData` is deliberately not set here.
       *
       * Keeping the previous response on screen is right for a poll of the same
       * thing and wrong for a change of subject: as a global default it would
       * show one token's price under the next token's name for as long as the
       * new request took. The hooks that poll one subject opt into it
       * individually, where the previous value really is an older answer to the
       * same question.
       */
    },
    mutations: { retry: false },
  },
})

/**
 * What a tab shows while its code is on the way.
 *
 * Reserves height rather than rendering nothing: an empty main element
 * collapses the page, the footer jumps up, and the whole layout snaps back a
 * moment later. On a fast connection this is never seen at all.
 */
function PanelLoading({ label }) {
  return (
    <div className="panel-loading glass-panel">
      <Waiting label={label} />
    </div>
  )
}

function TabLoading() {
  return (
    <div className="tab-loading">
      <Waiting label="Loading" hideLabel />
    </div>
  )
}

function MainApp() {
  // Storage below is scoped to the signed-in account.
  const { account, needsWallet, clearNeedsWallet } = useSiweAuth()
  // Read here so the profile modal can be mounted only while it is open, which
  // is what keeps its code out of the first download.
  const { isProfileModalOpen } = useUserProfile()
  // /pair/0x... opens the screener on that pair. Read once: after this the
  // address follows what is on screen, and Back is handled below.
  const [linkedPair] = useState(() => readPairPath(window.location.pathname))
  const [activeTab, setActiveTab] = useState(linkedPair ? 'screener' : 'home')

  // /token/<address> renders the full token page over the tab shell.
  const { tokenAddress, openToken, closeToken } = useTokenRoute()

  // /u/@handle and /u/0x... do the same for somebody's profile. The second
  // route to earn an exception from this app's state-based navigation, and for
  // the same reason as the first: it is a page people paste to each other.
  const { profileRoute, openProfile, closeProfile } = useProfileRoute()

  const { launching, openLaunch, closeLaunch } = useLaunchRoute()

  // Curve prices are PLS-denominated, so the token page needs the live rate.
  const { data: plsPrice } = usePlsPrice()

  /*
   * Changing tab has to leave the token route as well as set the tab. The token
   * page gates the whole content area, so without this the nav rendered as
   * normal but did nothing at all once a token was open - the tab state changed
   * underneath while the token page stayed mounted on top.
   */
  /*
   * Your own public page.
   *
   * Opened by address rather than by handle, deliberately: this is the one
   * link that has to work before somebody has chosen a name, which is exactly
   * the state a new account is in when it goes looking for its own profile.
   * The page itself resolves the handle and shows it.
   */
  const openMyProfile = useCallback(() => {
    if (account) openProfile({ address: account })
  }, [account, openProfile])

  /*
   * With the social section off, a public profile is not a page that exists.
   * A pasted /u/ link lands on Home rather than on somebody's posts, and the
   * buttons that lead there are not drawn (they get no handler below).
   */
  useEffect(() => {
    if (!FEATURES.social && profileRoute) closeProfile()
  }, [profileRoute, closeProfile])
  const shownProfile = FEATURES.social ? profileRoute : null

  const selectTab = (tab) => {
    closeToken()
    // Same reasoning for the profile page: it gates the content area too, so
    // leaving it mounted would give a nav that changes state and shows nothing.
    closeProfile()
    closeLaunch()
    setActiveTab(tab)
    setLinkFailed(false)
    // Every tab lives at "/", so the entry says which one Back should return to.
    window.history.replaceState({ tab }, '')
  }
  const [currentPair, setCurrentPair] = useState(null)
  // The same, for code that runs after a wait and must not undo a newer choice.
  const shownPair = useRef(null)
  const showPair = (pair) => {
    shownPair.current = pair
    setCurrentPair(pair)
    setLinkFailed(false)
  }
  const [linkFailed, setLinkFailed] = useState(false)
  const [topPairs, setTopPairs] = useState([])
  const [isLoadingTopPairs, setIsLoadingTopPairs] = useState(true)
  const panels = useSidePanels(activeTab === 'screener')
  /* The button just pressed goes away with its panel, or its tab. Focus moves
     to the one that undoes it, so the keyboard is not sent back to the top. */
  const movePanel = (side) => {
    panels.toggle(side)
    requestAnimationFrame(() => {
      const next = document.querySelector(`[data-opens="${side}"], [data-closes="${side}"]`)
      // Under the chart on a narrow window, where opening it would not show.
      next?.focus({ preventScroll: next.getBoundingClientRect().top < window.innerHeight })
    })
  }
  const [mobileScreenerTab, setMobileScreenerTab] = useState(linkedPair ? 'chart' : 'pairs') // 'pairs' | 'chart' | 'trades' | 'details'
  const [showWalletModal, setShowWalletModal] = useState(false)

  // Any sign-in button pressed on a phone with no wallet in the browser leads
  // to the list of ways in, rather than to a message saying there is none.
  useEffect(() => {
    if (needsWallet && isPhoneBrowser()) setShowWalletModal(true)
  }, [needsWallet])
  const closeWalletModal = useCallback(() => {
    setShowWalletModal(false)
    clearNeedsWallet()
  }, [clearNeedsWallet])

  /**
   * Watchlist: lowercase pair addresses, scoped to the signed-in account.
   *
   * A watch list says what someone is following, which is not something to
   * leave visible to the next person who signs in on a shared browser.
   */
  const [watchlist, setWatchlist] = useState(() => {
    try {
      const saved = readScoped('watchlist', account, null)
      return Array.isArray(saved) ? saved : []
    } catch {
      return []
    }
  })

  // Load default pair and top pairs on mount
  useEffect(() => {
    async function openFirstPair() {
      const linked = linkedPair && (await getPulsePair(linkedPair))
      const first = linked || (await getPulsePair(DEFAULT_PAIR_ADDRESS))
      // Somebody may have picked one while this was loading.
      if (shownPair.current || !first) return
      showPair(first)
      if (linkedPair && !linked) setLinkFailed(true)
    }

    async function initData() {
      setIsLoadingTopPairs(true)
      try {
        const opened = openFirstPair()
        const pairsList = await getTopPulsePairs()
        setTopPairs(pairsList)
        await opened
        if (!shownPair.current && pairsList.length > 0) showPair(pairsList[0])
      } catch (err) {
        console.error('Error initializing market data:', err)
      } finally {
        setIsLoadingTopPairs(false)
      }
    }

    initData()
    // The open pair as well, which the board's feed may not be carrying.
    async function refreshShown(pairs) {
      const address = shownPair.current?.pairAddress?.toLowerCase()
      if (!address) return
      const isShown = (p) => p?.pairAddress?.toLowerCase() === address
      const latest = pairs.find(isShown) || (await getPulsePair(address))
      if (!isShown(latest) || !isShown(shownPair.current)) return
      shownPair.current = latest
      setCurrentPair(latest)
    }

    const interval = setInterval(async () => {
      const pairs = await getTopPulsePairs()
      if (pairs.length > 0) setTopPairs(pairs)
      refreshShown(pairs)
    }, 20000)

    return () => clearInterval(interval)
  }, [linkedPair])

  // Back and forward: to a pair, or to the tab it was opened from.
  useEffect(() => {
    if (window.location.pathname === '/') window.history.replaceState({ tab: 'home' }, '')

    const onPop = async () => {
      const address = readPairPath(window.location.pathname)
      if (!address) {
        const tab = window.history.state?.tab
        if (tab) setActiveTab(tab)
        return
      }
      setActiveTab('screener')
      setMobileScreenerTab('chart')
      if (shownPair.current?.pairAddress?.toLowerCase() === address) return
      const pair = await getPulsePair(address)
      if (readPairPath(window.location.pathname) !== address) return
      if (pair) showPair(pair)
      else setLinkFailed(true)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  /*
   * Track this account's watchlist, and follow it when anything else changes it.
   *
   * The address change is the obvious case. The subscription is the important
   * one: more than one surface writes this same record, and holding a stale
   * copy here meant the next star toggled on the screener wrote that stale list
   * back and dropped whatever another had added.
   */
  useEffect(() => {
    const load = () => {
      const saved = readScoped('watchlist', account, null)
      setWatchlist(Array.isArray(saved) ? saved : [])
    }
    load()
    return subscribeScoped('watchlist', load)
  }, [account])

  const handleToggleWatchlist = (pairAddress) => {
    if (!pairAddress) return
    const addr = pairAddress.toLowerCase()
    // Saved outside a state updater, which has to be free of effects: saving
    // tells every listener, and in development, where React runs updaters
    // twice, the star came straight back off.
    const updated = watchlist.includes(addr) ? watchlist.filter((a) => a !== addr) : [...watchlist, addr]
    setWatchlist(updated)
    writeScoped('watchlist', account, updated)
  }

  // Select a pair from Search, Markets, or Watchlist
  const handleSelectPair = async (pair) => {
    if (!pair) return
    const chosen = typeof pair === 'string' ? await getPulsePair(pair) : pair
    if (chosen?.baseToken && chosen.quoteToken && chosen.pairAddress) {
      showPair(chosen)
      const path = pairPath(chosen.pairAddress) || '/'
      if (path !== window.location.pathname) {
        window.history.replaceState({ ...window.history.state, tab: activeTab }, '')
        window.history.pushState({ tab: 'screener' }, '', path)
        // The token and profile pages read the address too, and give way.
        window.dispatchEvent(new PopStateEvent('popstate'))
      }
    }
    setActiveTab('screener')
    setMobileScreenerTab('chart')
  }

  const isCurrentPairStarred = currentPair
    ? watchlist.includes(currentPair.pairAddress?.toLowerCase())
    : false

  return (
    <div className="app-shell">
      {/* Top Navbar */}
      <Navbar
        activeTab={launching ? 'trenches' : activeTab}
        setActiveTab={selectTab}
        onOpenPublicProfile={FEATURES.social ? openMyProfile : undefined}
        onSelectPair={handleSelectPair}
        watchlistCount={watchlist.length}
        onOpenWalletModal={() => setShowWalletModal(true)}
      />

      {/* Top Ticker Marquee */}
      <TickerMarquee
        pairs={topPairs}
        onSelectPair={handleSelectPair}
      />

      {/* Main Views */}
      <main className="app-main-content">
        {/* Above Suspense, so a chunk that never arrives is caught here
            rather than unmounting the app and leaving a white screen. Keyed on
            the current view, so moving to another tab clears a failure instead
            of leaving the message in place for every tab. */}
        <RouteErrorBoundary resetKey={`${activeTab}|${launching}|${tokenAddress || ''}|${profileRoute?.address || profileRoute?.handle || ''}`}>
        <Suspense fallback={<TabLoading />}>
        {/* A direct /token/<address> link takes over the content area; the tab
            shell stays mounted underneath so Back returns to it instantly. */}
        {shownProfile ? (
          <ProfilePage
            route={shownProfile}
            onOpenProfile={openProfile}
            onClose={closeProfile}
          />
        ) : tokenAddress ? (
          <TokenPage
            address={tokenAddress}
            plsPrice={plsPrice}
            onBack={closeToken}
          />
        ) : launching ? (
          <LaunchView
            onBack={() => selectTab('trenches')}
            onOpenToken={(address) => { closeLaunch(); openToken(address) }}
            onOpenWalletModal={() => setShowWalletModal(true)}
          />
        ) : (
        <>
        {activeTab === 'screener' && (
          <div className="screener-view-wrapper">
            {/* Mobile Screener Segment Control (Full-Width Responsive Menu) */}
            <div className="mobile-screener-switcher font-mono">
              <button
                className={`mobile-switcher-btn ${mobileScreenerTab === 'pairs' ? 'active' : ''}`}
                onClick={() => setMobileScreenerTab('pairs')}
              >
                <Flame size={13} />
                <span>Pairs</span>
              </button>
              <button
                className={`mobile-switcher-btn ${mobileScreenerTab === 'chart' ? 'active' : ''}`}
                onClick={() => setMobileScreenerTab('chart')}
              >
                <TrendingUp size={13} />
                <span>Chart</span>
              </button>
              <button
                className={`mobile-switcher-btn ${mobileScreenerTab === 'trades' ? 'active' : ''}`}
                onClick={() => setMobileScreenerTab('trades')}
              >
                <Zap size={13} />
                <span>Swaps</span>
              </button>
              <button
                className={`mobile-switcher-btn ${mobileScreenerTab === 'details' ? 'active' : ''}`}
                onClick={() => setMobileScreenerTab('details')}
              >
                <Layers size={13} />
                <span>Token Info</span>
              </button>
            </div>

            <div className={`screener-pro-layout ${panels.leftClosed ? 'left-closed' : ''} ${panels.rightClosed ? 'right-closed' : ''} mobile-tab-${mobileScreenerTab}`}>
              {panels.leftClosed && <SideTab side="left" label="Pairs" onOpen={() => movePanel('left')} />}
              {panels.rightClosed && <SideTab side="right" label="Token" onOpen={() => movePanel('right')} />}

              {/* Left Pairs Sidebar. Closed is hidden, not gone: its search and
                  filters are still there when it opens again. */}
              <div
                className={`screener-sidebar-wrapper ${mobileScreenerTab === 'pairs' ? 'mobile-show' : 'mobile-hide'}`}
                hidden={panels.leftClosed}
              >
                <SidebarPairs
                  pairs={topPairs}
                  isLoading={isLoadingTopPairs}
                  currentPair={currentPair}
                  onSelectPair={handleSelectPair}
                  watchlist={watchlist}
                  onToggleWatchlist={handleToggleWatchlist}
                  onClose={panels.hasSides ? () => movePanel('left') : undefined}
                />
              </div>

              {/* Middle Main Column: Pair Header + Chart + Trade Feed */}
              <div className={`screener-main-col ${mobileScreenerTab === 'chart' || mobileScreenerTab === 'trades' ? 'mobile-show' : 'mobile-hide'}`}>
                {linkFailed && (
                  <p className="chart-fallback-note" role="status">
                    That link's pair could not be loaded, so this is {currentPair?.baseToken?.symbol || 'another one'}.
                  </p>
                )}
                <PairHeader
                  pair={currentPair}
                  full={!panels.hasSides || panels.rightClosed}
                  isStarred={isCurrentPairStarred}
                  onToggleStar={() =>
                    currentPair && handleToggleWatchlist(currentPair.pairAddress)
                  }
                />
                {/*
                  A boundary each, rather than sharing the tab's.
                  Under one boundary the whole screener - header, sidebar,
                  token details - would wait behind the charting library, and
                  the reader would watch a spinner instead of the parts that
                  were ready to paint.
                */}
                <div className={mobileScreenerTab === 'chart' ? 'mobile-show' : 'mobile-hide-on-mobile'}>
                  <Suspense fallback={<PanelLoading label="Loading chart" />}>
                    <TradingChart
                      pair={currentPair}
                      pairAddress={currentPair?.pairAddress || DEFAULT_PAIR_ADDRESS}
                      focused={panels.focused}
                      onToggleFocus={panels.hasSides ? () => panels.toggle('both') : undefined}
                    />
                  </Suspense>
                </div>
                <div className={mobileScreenerTab === 'trades' ? 'mobile-show' : 'mobile-hide-on-mobile'}>
                  <Suspense fallback={<PanelLoading label="Loading trades" />}>
                    <TradeHistory pair={currentPair} isPairLoading={isLoadingTopPairs} />
                  </Suspense>
                </div>
              </div>

              {/* Right Side Column: Token Details */}
              <div
                className={`screener-side-col ${mobileScreenerTab === 'details' ? 'mobile-show' : 'mobile-hide'}`}
                hidden={panels.rightClosed}
              >
                <TokenDetails
                  pair={currentPair}
                  isPairLoading={isLoadingTopPairs}
                  allPairs={topPairs}
                  onSelectPair={handleSelectPair}
                  isStarred={isCurrentPairStarred}
                  onToggleStar={() =>
                    currentPair && handleToggleWatchlist(currentPair.pairAddress)
                  }
                  watchlistCount={watchlist.length}
                  onClose={panels.hasSides ? () => movePanel('right') : undefined}
                />
              </div>
            </div>
          </div>
        )}

        {activeTab === 'home' && (
          <HomeView onSelectPairForChart={handleSelectPair} />
        )}

        {activeTab === 'trenches' && (
          <TrenchesView onOpenTokenPage={openToken} onOpenLaunch={openLaunch} onOpenWalletModal={() => setShowWalletModal(true)} />
        )}

        {FEATURES.social && activeTab === 'social' && (
          <SocialView onOpenProfile={openProfile} />
        )}

        {FEATURES.markets && activeTab === 'markets' && (
          <MarketOverview
            pairs={topPairs}
            isLoading={isLoadingTopPairs}
            onSelectPair={handleSelectPair}
            watchlist={watchlist}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {/* Watchlist now lives inside the portfolio section rather than in
            its own nav slot - both are ways of tracking assets you care about. */}
        {(activeTab === 'portfolio' || activeTab === 'watchlist') && (
          <PortfolioSection
            watchlist={watchlist}
            pairs={topPairs}
            onSelectPair={handleSelectPair}
            onToggleWatchlist={handleToggleWatchlist}
          />
        )}

        {FEATURES.profile && activeTab === 'profile' && (
          <ProfileView onOpenPublicProfile={FEATURES.social ? openMyProfile : undefined} />
        )}

        </>
        )}
        </Suspense>
        </RouteErrorBoundary>
      </main>

      {/* Mobile Native Bottom Navigation */}
      <PriceAlertWatcher />
      <MobileBottomNav
        activeTab={launching ? 'trenches' : activeTab}
        setActiveTab={selectTab}
        watchlistCount={watchlist.length}
      />

      {/*
        Both modals are mounted only while open, which is what makes splitting
        them worth anything: rendered unconditionally they would each return
        null on the first paint and still have fetched their own code to do it.
        No fallback - a modal that has not appeared yet should show nothing,
        not a spinner over the page.
      */}
      {showWalletModal && (
        <RouteErrorBoundary resetKey="wallet-modal">
          <Suspense fallback={null}>
            <WalletConnectModal isOpen onClose={closeWalletModal} />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Global User Profile & Settings Modal */}
      {FEATURES.profile && isProfileModalOpen && (
        <RouteErrorBoundary resetKey="profile-modal">
          <Suspense fallback={null}>
            <UserProfileModal />
          </Suspense>
        </RouteErrorBoundary>
      )}

      {/* Global Auth Sign Up / Sign In Modal */}
    </div>
  )
}

export default function App() {
  return (
    <WagmiProvider config={wagmiConfig}>
      <QueryClientProvider client={queryClient}>
        <SiweAuthProvider>
          {/* Inside the auth provider, which it reads to know whether there
              is anybody to have notifications, and outside everything that
              draws the unread count. */}
          <NotificationsProvider>
          <UserProfileProvider>
            <MainApp />
          </UserProfileProvider>
          </NotificationsProvider>
        </SiweAuthProvider>
      </QueryClientProvider>
    </WagmiProvider>
  )
}

