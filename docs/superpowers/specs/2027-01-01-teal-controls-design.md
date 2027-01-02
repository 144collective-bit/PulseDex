# Teal controls

**Why.** The navigation bars moved to a faded teal. Every other button still used bright
cyan-to-green or cyan-to-purple, so the two looked like different apps.

**Goal.** One teal for every button and tab, quiet enough that it does not take over the page.

**Approaches.** Mocked up on five pages at phone and computer sizes. Considered: everything as strong
as Sign in (too heavy), only the main action in teal (selected tabs still clash), and three strengths.
Three strengths was picked.

| Strength | Tokens | For |
| --- | --- | --- |
| Main | `--act-main*` | The action a page is for: Trade, Connect Wallet, Save, Share card |
| Selected | `--act-on*` | The chosen tab, filter, range or tool |
| Quiet | `--act-quiet*` | Everything else |

The tokens live in `src/styles/theme.css`. Each control's own rule uses them, so there is no override
sheet. The travelling light, the selected pair, Choose pool, Ratio, the price boxes and the pool picker
lost their purple as well.

**Kept.** Price green and red, token and exchange colours, the logo, the page background, and warnings.
The desk's Buy stays green and Sell stays red, in the same lit-to-dark finish.

## Links, icons and small marks

`--pulse-cyan` is now a teal (`#3cc2bd`), bright enough to read as text on the dark panels. Links, icons,
dots, badges, progress bars and focus rings all take it from there. Price lines are data, so they have
`--line-cyan` and keep the brighter colour, as do the chart's drawing and indicator colours. The logo,
avatars, token art and share card pictures keep theirs as well.

## Loading and empty screens

They had grown a dozen looks: spinners, bare text, grey browser buttons. `src/components/States.jsx` has
two pieces. `Waiting` is the logo's heartbeat with a line saying what is on its way. `Blank` is a teal
medallion with what is missing and, where there is one, the way out. Placeholder bars share `--wait-fill`.

A panel whose question has not been asked yet is waiting, not empty: Live Trades and the swaps table used
to say there were no trades before they had anything to look up. Errors keep their red.

## Balance pass

- Names and figures use the app's own face. The typewriter face is for small
  capital labels, addresses and hashes.
- In a trade row the chip, the wash and (on the Screener) the dollar figure
  carry the side. Amounts are white, addresses grey.
- In a Trenches row the ticker keeps its width and the longer name gives way.
- Portfolio, Trenches, the desk and the token page share Home's page edge.
- Purple is left to token, exchange and logo colours. A link with no colour of
  its own is teal rather than the browser's default.
- Chat and the dashboard use `Waiting` and `Blank`. Both are hidden today.

## The launch page

- Same edge, heading and divider as Portfolio. The two lower panels end on one
  line: the description takes up the spare height.
- Fields are dark wells with a faint teal edge that lights on focus. A box with
  a mistake keeps its red edge under the pointer.
- The curve is a faded teal line, and the buyer's own part stays bright green.
- A switched-off `.desk-go` is quiet teal, here and on the trading desk.

## The trading desk

- The dark well (`--well*` in `theme.css`) and the quiet chips are now shared
  by the desk and the launch page, so neither page restyles the other's parts.
- Amount chips share the row evenly, three or four of them. Slippage, filters
  and candle lengths stay compact.
- Buy stays green and sell stays red. The chart and the launchpads' colours are
  as they were.

## The Trenches board

- The star sits on the coin's picture, so figures reach the panel's edge.
  On phones it keeps its own column, sized for a thumb.
- No dash where a coin has not traded in five minutes.
- Buttons and figures use the app's face. The typewriter face stays on small
  caps labels and addresses.
