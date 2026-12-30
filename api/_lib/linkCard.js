import { readFile } from 'node:fs/promises'
import { imageSize } from 'image-size'
import { CARD, paintShareCard } from '../../src/utils/drawShareCard.js'
import { dexArtId, GRADUATED_SECONDS, launchpadCard, pairCard } from '../../src/utils/shareCard.js'
import { getCandles, getPlsPrice, plsToUsd } from '../../src/services/pumptires.js'
import { ipfsCandidates } from '../../src/utils/tokenImage.js'
import { tokenBanner } from '../../src/utils/tokenBanner.js'
import { tokenMarket } from '../../src/utils/tokenMarket.js'
import { getHourly, getPairs } from './market.js'
import { dexArtUrl, fetchPicture } from './pictures.js'

/**
 * The share image, drawn on the server for a link to a token.
 *
 * The same painter as the popup, so a link and a shared picture look alike.
 */

/** X crops to 1.91:1, and would take the frame's edges off a 16:9 picture. */
export const LINK = { width: 1290, height: CARD.height, scale: 1.5 }

/** Largest side to decode. A small file can still unpack into gigabytes. */
const MOST_PIXELS = 4096
const PICTURE_MS = 4000

/** What the curve's own page opens on. */
const CURVE_SECONDS = 300

// Loaded on the first card rather than with the module: every route shares one
// function, and this is a native library none of the others needs.
let opened = null
function openStudio() {
  opened ??= (async () => {
    const { createCanvas, GlobalFonts, loadImage } = await import('@napi-rs/canvas')
    // Each address is written out for the bundler to find.
    const fonts = await Promise.all([
      readFile(new URL('../_fonts/Inter-500.ttf', import.meta.url)),
      readFile(new URL('../_fonts/Inter-600.ttf', import.meta.url)),
      readFile(new URL('../_fonts/Inter-700.ttf', import.meta.url)),
      readFile(new URL('../_fonts/Inter-800.ttf', import.meta.url)),
    ])
    // Without its weight stated, the last one loaded is used for all of them.
    fonts.forEach((font, i) => GlobalFonts.register(font, 'Inter', { weight: 500 + i * 100 }))
    const wordmark = await loadImage(await readFile(new URL('../../public/PulseDex.png', import.meta.url)))
    return { createCanvas, loadImage, wordmark }
  })().catch((err) => {
    opened = null
    throw err
  })
  return opened
}

/** The first of these that is a picture we can draw, or null. */
async function firstPicture(urls, loadImage) {
  for (const url of urls.filter(Boolean)) {
    try {
      const { bytes } = await fetchPicture(url, PICTURE_MS)
      const { width, height } = imageSize(bytes)
      if (width > 0 && height > 0 && Math.max(width, height) <= MOST_PIXELS) return await loadImage(bytes)
    } catch {
      // Try the next one.
    }
  }
  return null
}

/**
 * The server has Inter and no other font, so what it cannot draw is left out
 * rather than shown as empty boxes.
 */
export const drawableText = (text) =>
  String(text || '').replace(/[^\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}\u0020-\u007e\u00a0-\u00ff\u2010-\u2027\u20a0-\u20bf]/gu, '').replace(/\s+/g, ' ').trim()

/** Paint a card as a JPEG, its text cut to what the font holds. */
function render({ createCanvas, wordmark }, card, address, art) {
  const symbol = drawableText(card.symbol) || `${address.slice(0, 6)}…${address.slice(-4)}`
  const canvas = createCanvas(LINK.width * LINK.scale, LINK.height * LINK.scale)
  const ctx = canvas.getContext('2d')
  ctx.scale(LINK.scale, LINK.scale)
  paintShareCard(ctx, { ...card, symbol, name: drawableText(card.name) }, { wordmark, ...art }, createCanvas, LINK.width)
  return canvas.encode('jpeg', 88)
}

/** @returns {Promise<Buffer>} A pair on the screener, as it stands. */
export async function drawPairLinkCard(pair) {
  const { baseToken: base, pairAddress, info } = pair
  const [studio, candles] = await Promise.all([openStudio(), getHourly(pairAddress, base.address)])
  const [logo, banner] = await Promise.all([
    firstPicture([dexArtUrl(dexArtId(info?.imageUrl), 'logo')], studio.loadImage),
    firstPicture([dexArtUrl(dexArtId(tokenBanner([pair], base.address)), 'banner')], studio.loadImage),
  ])
  return render(studio, pairCard({ pair, seconds: 3600, candles }), base.address, { logo, banner })
}

/** @returns {Promise<Buffer>} A launchpad token, as it stands. */
export async function drawLinkCard(token) {
  const { address } = token
  const seconds = token.isLaunched ? GRADUATED_SECONDS : CURVE_SECONDS
  const [studio, plsPrice, candles, pairs] = await Promise.all([
    openStudio(),
    getPlsPrice(),
    getCandles(address, seconds),
    token.isLaunched ? getPairs(address) : [],
  ])
  // Every figure on it is in dollars; without a rate they would all read $0.
  if (!plsPrice) throw new Error('No PLS price')

  const market = tokenMarket(pairs, address)
  const [logo, banner] = await Promise.all([
    firstPicture(ipfsCandidates(token.imageCid), studio.loadImage),
    firstPicture([dexArtUrl(dexArtId(tokenBanner(pairs, address)), 'banner')], studio.loadImage),
  ])

  const card = launchpadCard({
    token,
    priceUsd: plsToUsd(token.pricePls, plsPrice),
    marketCap: market?.marketCap ?? plsToUsd(token.marketValuePls, plsPrice),
    market,
    holders: token.holders.length,
    seconds,
    candles,
  })
  return render(studio, card, address, { logo, banner })
}
