# Home: cards that open into a detail box

**Why.** The core token cards and the four summary tiles looked pressable and
did nothing. Pressing one should show the same thing in better detail, in the
animated PulseDEX look, with an image worth posting.

**Approaches considered.** Grow from the card (chosen), a 3D flip, or a centred
reveal. Growing keeps the reader oriented and is quick enough to use often.

**Design**
- One native `<dialog>`. Its panel starts exactly over the pressed card, scaled
  evenly so nothing is stretched, with a copy of the card fading out on top. It
  springs to full size and shrinks back into the card on close. Escape, a press
  outside, the close button and Back all close it.
- One chart painter, `src/utils/pulseChart.js`, draws every line, bar and
  candle in the boxes and on every share image, link previews included. The
  line is smoothed without passing its own points, so it shows no false highs.
- Token box: the chart leads on the left (glowing line or candles, 24 hours to
  a year), the figures stand in a rail on the right, momentum runs beneath.
- Tile box: the total, its chart over 24 hours, 7 or 30 days, and every token's
  part in it. Pressing a token turns the box into that token's box.
- Liquidity has no free history, so it gets a ring of who holds it instead of
  an invented line.
- Share: tokens use the site's share image. Totals get a new one, drawn by the
  same painter, with the chart or ring beside the ranked tokens.
- Tokens wear their own brand colours, taken from their logos. Brands share
  hues, so every token is also named beside its colour, on the ring too.
- Reduced motion gets a plain fade.

**Not included.** Pool lists in the box, and links that open a box directly.

## The board itself

The cards and tiles wear the same look as the boxes they open into.

- **Token card:** lit in its token's brand gradient, with the last 24 hours as a glowing band under the price. Supply, burned and trade count live in the box only. With fewer than 8 prints or no trades in the day, the band says there is no chart rather than drawing one.
- **Tiles:** cap and average as lines, volume as bars, liquidity as one bar split by token, since no source has its history.
