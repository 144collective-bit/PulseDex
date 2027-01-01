# Share card options

**Asked for:** choose the timeframe of a share card, and whether your own drawings and indicators stay on it.

## What was agreed

- Every share card has a timeframe picker. It opens on what the chart was on, and changing it leaves the chart alone.
- Screener pair cards also have two switches, Drawings and Indicators. Each appears only if there is something to turn on. Both start on, and the choice is remembered on the device.
- With either on, the card draws candles. With both off, or nothing to show, it keeps the glowing line.
- Indicators on the price are drawn over it, and the first with a scale of its own (RSI, MACD and so on) goes on a strip below, in place of volume.
- A card shows the newest 64 candles. Drawings show where they fit and are cut off at the edge. If none can be seen, the window says so.

## Approaches

1. **Paint the card from the chart's own figures and drawing painter (chosen).** One set of maths, and the card keeps its own look and size.
2. A screenshot of the live chart. Simple, but it carries the chart's size, toolbar state and zoom, and looks nothing like the other cards.
3. A second, simplified set of indicators for cards. They would drift from the chart.

## How it fits together

- `studyShapes` in `components/chart/studies.js` turns the open layout's settings into plain points. They are worked out on every candle loaded and then cut to the card, so an average reads the same as on the chart.
- `components/share/paintSetup.js` draws them, and hands drawings to the chart's own `paintDrawing`. It reaches the shared card painter as `card.paintChart`, because link previews are drawn on the server, which has no one's drawings and must not load browser code.
- `useSnapshot` makes a card once per choice, so arriving prices do not redraw an image someone is about to send.
- A refused price request is tried again up to three times. The card shows without a chart meanwhile, and the chart joins it when it comes. Until then it cannot be copied, downloaded or posted. If every try fails it stays locked and offers Try again. A pool the price source does not know has no history to wait for, so its card can be sent.

## Limits

- Home and Trenches cards have timeframes only: neither has drawings or indicators. Liquidity has no history, so no picker.
- Daily history goes back about six months at present, so a card for 1Y states the days it holds.
- Link previews on social sites are unchanged.
