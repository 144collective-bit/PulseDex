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
- Token box: live price, chart (15m to 1d), four windows of momentum, market
  and supply figures, order flow, burned share, full chart and copy address.
- Tile box: the total, its chart over 24 hours, 7 or 30 days, and every token's
  part in it. Pressing a token turns the box into that token's box.
- Liquidity has no free history, so it gets a ring of who holds it instead of
  an invented line.
- Share: tokens use the site's share image. Totals get a new one, drawn by the
  same painter, with the chart or ring beside the ranked tokens.
- Reduced motion gets a plain fade.

**Not included.** Pool lists in the box, and links that open a box directly.
