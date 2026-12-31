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

## Two styles: Classic and Glow

The first glowing version changed the feel of the site too much, so it became a quieter option. This replaces anything above about light, glow and tinted panels on the page itself.

- **Classic** is the default: the board as it was before.
- **Glow** keeps the same plain dark cards. The day's price gets its own thin line in the token's brand colours, and supply, burned and trade count are left to the box.
- **Boxes** are plain dark panels in both. Glow draws the token's line in its brand colours with a faint light.
- **Token share images** carry the token's logo large behind the price, faded
  out before the chart, in place of a banner: only PRVX has one, and the six
  should look like a set.
- **The large logos** of PLSX, HEX, eHEX, INC and PRVX are our own 800px
  redraws in `public/tokens/large`, as the market's are only 200 to 320px.
  Small logos are untouched.
- **A token's box** has the same large logo behind its chart, in both styles.
  The Home cards do not.
- **A box wears its token's colours** faintly, in both styles: a hairline round
  it, a tint behind the name, and the top edge of each panel. A total's box
  uses the site's colours. A token's share image has its frame to match.
- **Share images** keep the full neon: they are made to stand out in a feed.
- **The switch** is in profile settings, and in the header on Home for people who are not signed in. It is kept for the device (`src/hooks/useHomeStyle.js`).
- **Tile lines:** Classic draws about 41 days, faintly, tinted by the last 24 hours. Volume is a trailing 24 hour total, like its figure. Glow draws 24 hours.
- **Card lines:** Classic draws every hour fetched, about 41 days, and its label says how many. Glow draws the last 24 hours. Either is left out when the token barely traded in that time.
