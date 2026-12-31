# Token page: animated hero showcase

**Why.** The token page and the board's token popup still wear the old flat look
while the pool page and token panel moved to neon glass. The page should feel
alive and look worth sharing.

**Scope.** `/token/<address>` and the Trenches popup, which stay one component.
Not the screener's token panel.

**Approaches considered.** Chart first (most useful above the fold), big hero
showcase (most dramatic, chart sits lower), or the current order restyled
(lowest risk). Chosen: **big hero showcase**, with "Alive" motion.

**Design**
- Hero: the project's own DexScreener banner, shown whole with the logo over
  its foot; tokens without one get a plain glow. Logo in a turning light ring;
  symbol, badges, links, then a large price whose digits roll and which flashes
  green or red when it moves.
- Glass stat tiles that rise in one after another, figures rolling into place.
- Bonding curve as an energy bar; a graduated token shows a completed one.
- Chart next, then insights beside trades (stacked on phones and in the popup).
- Links the token really has, from the launchpad and DexScreener, each with its
  platform's logo. The platform is read from the address, not from its label.
- Share makes an image: the token, its chart and its live figures, in the
  PulseDEX style, over its own banner if it has one. A popup shows it with ways
  to share, copy, download or post it. Drawn from the data rather than from the
  screen, because a graduated token's chart is DexScreener's and cannot be
  photographed. Launchpad candles stay in PLS, as on the page. DexScreener's
  artwork comes through `/api/art`, since a canvas may not be saved without it.
- A link to a token unfurls into the same image on X, Telegram and the like.
  Those sites read a page without running it, so `vercel.json` sends them, by
  name, to `/api/token-page`; people still get the app. `/api/token-card` draws
  the image with the popup's own painter. Anything it cannot draw becomes the
  site's picture, `public/link-preview.jpg`: a photograph of the live screener,
  taken again with `node scripts/build-link-image.mjs` when it has dated.
- A pair on the screener lives at `/pair/<pair address>`, and a link to one
  unfurls the same way. Every tab is at `/`, so a history entry carries the
  name of its tab and Back returns to it.
- Every link a token supplied, its deployer's X included, first opens a small
  bubble with the exact address and a safety note. "Don't ask again" covers that
  one address on that device, so trusting one Telegram group trusts no other.
- Trade (PulseX, or pump.tires while on the curve), save and share, with a bar
  that keeps the trade button in reach once those have scrolled away.
- Graduated tokens: live moves, volume, liquidity and buys against sells, and
  the market's own cap in place of the launchpad's.
- Trades open their transaction, wallets open in the explorer.
- Trades that arrive while watching slide in with a glow, whales brighter.

**Rules**
- Only real figures move. Nothing is simulated.
- Animate transform and opacity; colour only for brief flashes.
- Reduced motion turns all of it off and leaves the page complete.
- A direct link must be styled without visiting the board first (it was not:
  the stylesheet was only imported by the board).

**Plan**
1. `utils/liveFigures.js`: price-move and new-trade logic, tested first.
2. `RollingFigure.jsx`: digits that roll, plain text in the DOM.
3. Restructure `TrenchTokenModal.jsx`; import the styles it needs.
4. `styles/token-hero.css`.
5. Check desktop, phone, popup and reduced motion; lint, tests, build.

## Logo behind the chart (added 31 December)

The six core tokens have their logo faint behind the candles on their pair
pages, as on Home's boxes but fainter. It is matched by contract, never by
name, so a copycat token gets none. The header bar is unchanged.

## Banner in Token Info (added 31 December)

A project's own DexScreener banner sits as a 76px strip on one plate with the
pair and exchange, edged in the site's cyan and violet. It is matched by
contract, since copycats upload banners too. Its room is held while it loads.
With none, or one that fails, the panel is as it was.

PLS, PLSX, HEX, eHEX and INC have uploaded none, so they wear ones we drew, in
`public/tokens/banners`: name on the left, logo on the right, in the token's
colours. A project's own banner always comes first.
