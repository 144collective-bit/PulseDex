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
