/**
 * Feature visibility flags.
 *
 * Everything switched off here is hidden from the UI only — no code is deleted.
 * Flip a flag back to `true` to restore that section exactly as it was.
 */
export const FEATURES = {
  /** Profile page, reachable from the account menu.
   *
   *  On while wallet sign-in is live: the account menu offers a Profile item,
   *  and a menu item that leads to a blank page is worse than no menu item.
   *  The page itself still reads from the device-local profile store - the
   *  server-backed version lands with the database. */
  profile: true,

  /** Retired. Password sign-in was replaced by wallet sign-in, which is always
   *  available and needs no flag - the account button is the entry point. This
   *  stays only because the mobile wallet menu still reads it inside a
   *  commented-out block. */
  auth: false,

  /**
   *  Candles built from the pool's own Swap events rather than an aggregator.
   *
   *  An experiment, off by default, and it replaces the series rather than
   *  merging into it - the two are not in the same units. The aggregator quotes
   *  in USD; this quotes in the pool's own quote token, which is what the swaps
   *  actually say. Laying one over the other would put a five-order-of-
   *  magnitude cliff in the middle of the chart.
   *
   *  Converting to USD is possible but not free: it needs the quote token's
   *  price per candle, not now. Measured against GeckoTerminal with a single
   *  spot rate, the error runs about 1% an hour back and 0.15% at the latest
   *  candle - which is the conversion drifting, not the candles.
   *
   *  What it buys, once finished: no rate limit, no third-party outage, candles
   *  for pairs too new to be indexed, and a live tail that updates as swaps
   *  land instead of on a thirty-second poll.
   */
  onchainCandles: false,

  /** Markets tab. */
  markets: false,

  /** The DEX terminal and the swap inside it.
   *
   *  Off, and no longer reachable: the tab it lived in is the social page now.
   *  Nothing is deleted - DexTerminal.jsx, SwapPanel.jsx, the swap services
   *  and their two thousand lines of tests are all still here, and the flag is
   *  still read - but there is no longer a nav item that leads to them.
   *
   *  Restoring the terminal therefore takes more than flipping this back: it
   *  needs a tab again. What this flag still does on its own is guarantee the
   *  code cannot render by accident while that is true. */
  dexLive: false,

  /** Signing in the swap panel: approvals and the swap call itself.
   *
   *  Three things had to land before a trader would not pay for them, and all
   *  three now have: a balance check with gas headroom, so selling every last
   *  PLS cannot produce a transaction with nothing left to pay for itself; a
   *  re-quote immediately before signing, since a floor derived from a
   *  twelve-second-old quote reverts against a pool that has moved; and tokens
   *  that tax transfers, which `getAmountsOut` over-quotes - the swap is now
   *  simulated before signing and floored against what will actually arrive.
   *
   *  Now true, deliberately and with the gap named: no transaction has ever
   *  been signed through this path. Everything above is tested, simulated and
   *  mutation-checked, and none of that is the same as a trade made with real
   *  money on a real wallet.
   *
   *  Now false, and the reason is worth keeping rather than deleting. It was
   *  switched on deliberately with the gap named: everything below was tested,
   *  simulated and mutation-checked, and no transaction had ever been signed
   *  through it. That gap never closed, and the swap is now gone from the app,
   *  so this is off - two independent reasons nothing here can move funds. */
  dexSwapLive: false,

  /** Signing trades on the Trenches trading desk.
   *
   *  Off until a real buy and a real sell have gone through it from a wallet.
   *  Every trade it builds has been simulated against the live contracts, and
   *  that is not the same thing. While it is off the desk still shows live
   *  coins and quotes; `?desk=test` opens trading in one browser tab, which is
   *  how that first trade gets made. */
  deskTrading: false,

  /** Launching a coin on pump.tires from the /launch page.
   *
   *  Off until one real launch has gone through it. Off closes the server too:
   *  api/_routes/launches.js then only listens to the wallets in
   *  ADMIN_ADDRESSES, so `?launch=test` shows the button to anybody but only a
   *  moderator can use it. */
  launchpad: false,

  /** The social section: chat rooms, the feed, posts, follows, notifications
   *  and the public /u/ profile pages.
   *
   *  Off, by decision: the site is a market tool again for now. Off means
   *  more than hidden here - the tab leaves both navs, a pasted /u/ link lands
   *  on Home, the notification poll stops, and api/router.js refuses every
   *  chat and forum endpoint (src/utils/socialGate.js), so nothing can be
   *  posted by calling the API directly either. Reading old messages straight
   *  from Supabase is closed by migration 0023, which has to be run by hand.
   *
   *  Nothing is deleted. The account settings page, its name and picture, and
   *  the token pages all stay. Turning this back on also needs 0023 reversed,
   *  or every room and feed will load empty. */
  social: false,

  /** The Trenches tab shows the live pump.tires bonding-curve board. When
   *  false it falls back to the curated ecosystem link directory, which is
   *  kept intact in EcosystemDirectory.jsx. */
  trenchesLive: true,
}

/** Tabs shown in the main nav, in order. */
export const VISIBLE_TABS = [
  'home',
  'dashboard',
  'screener',
  'trenches',
  // Where 'dex' was. The swap terminal is switched off and unreachable; the
  // slot it occupied is the conversation now.
  ...(FEATURES.social ? ['social'] : []),
  ...(FEATURES.markets ? ['markets'] : []),
  'portfolio',
  // Profile is deliberately absent. It is reachable from the account button
  // and nowhere else - a nav tab beside it would be a second door to the same
  // room, which is the thing the single account control exists to avoid.
]

export const isTabVisible = (tab) => VISIBLE_TABS.includes(tab)

/**
 * Whether this tab was opened with `?desk=test` or `?launch=test`. Read once as
 * the app starts, because the router rewrites the address soon after, and kept
 * for the tab.
 */
function readTest(name) {
  const key = `pulsedex:${name}-test`
  try {
    if (new URLSearchParams(window.location.search).get(name) === 'test') window.sessionStorage.setItem(key, '1')
    return window.sessionStorage.getItem(key) === '1'
  } catch {
    return false
  }
}

export const DESK_TEST = readTest('desk')
export const DESK_OPEN = FEATURES.deskTrading || DESK_TEST
export const LAUNCH_TEST = readTest('launch')
export const LAUNCH_OPEN = FEATURES.launchpad || LAUNCH_TEST
