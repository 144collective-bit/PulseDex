/**
 * Make public/link-preview.jpg, the picture a link to the site unfurls into:
 * the live screener, photographed, beside the name.
 *
 * Run by hand when the screener's look or its prices have dated:
 * node scripts/build-link-image.mjs
 */
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'

const PLSX = 'https://www.pulsedex.net/pair/0x1b45b9148791d3a104184cd5dfe5ce57193a3ee9'
// As in smoke-browser.mjs: a sandbox's own Chromium, or the one Playwright has.
const SANDBOX_CHROMIUM = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium'

const at = (path) => new URL(`../${path}`, import.meta.url)
const inline = async (path, type) => `data:${type};base64,${(await readFile(at(path))).toString('base64')}`

const browser = await chromium.launch(existsSync(SANDBOX_CHROMIUM) ? { executablePath: SANDBOX_CHROMIUM } : {})
try {
  const site = await browser.newPage({ viewport: { width: 1440, height: 1000 }, deviceScaleFactor: 2 })
  // Wait for what is in the picture, so one still loading is never kept.
  const candles = site.waitForResponse((res) => res.url().includes('/api/candles') && res.ok(), { timeout: 30_000 })
  await site.goto(PLSX)
  await Promise.all([
    candles,
    site.waitForSelector('.pl-row:not(.is-waiting) .pl-price', { timeout: 30_000 }),
    site.waitForSelector('.ticker-item', { timeout: 30_000 }),
  ])
  await site.waitForTimeout(6000)
  const screen = `data:image/png;base64,${(await site.screenshot()).toString('base64')}`

  const fonts = await Promise.all([500, 700, 800].map(async (weight) =>
    `@font-face { font-family: Inter; font-weight: ${weight}; src: url(${await inline(`api/_fonts/Inter-${weight}.ttf`, 'font/ttf')}) }`))

  const card = await browser.newPage({ viewport: { width: 1290, height: 675 }, deviceScaleFactor: 1.5 })
  await card.setContent(`<!doctype html><style>
    ${fonts.join('\n')}
    * { box-sizing: border-box; margin: 0 }
    body {
      position: relative; width: 1290px; height: 675px; overflow: hidden; font: 500 29px/1.38 Inter; color: #f5f9ff;
      background: radial-gradient(820px 560px at 100% -6%, rgba(139, 92, 246, .42), transparent),
        radial-gradient(760px 520px at 0 106%, rgba(0, 229, 255, .27), transparent), #050a15;
    }
    body > * { position: absolute; left: 66px }
    .frame {
      inset: 14px; padding: 1.5px; border-radius: 26px;
      background: linear-gradient(120deg, #00e5ff, rgba(0, 229, 255, .14) 32%, rgba(139, 92, 246, .18) 66%, #8b5cf6);
      mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0);
    }
    .screen {
      left: 588px; top: 84px; width: 1010px; height: 602px; overflow: hidden; border-radius: 20px;
      border: 1.5px solid rgba(125, 220, 255, .5); box-shadow: 0 0 90px rgba(0, 229, 255, .32), 0 40px 90px #000;
      transform: perspective(1900px) rotateY(-13deg) rotateX(3deg); transform-origin: 0 50%;
    }
    /* From the ticker down: the brand is already on the left. */
    .screen img { display: block; width: 100%; margin-top: -98px }
    .brand { top: 62px; display: flex; align-items: center; gap: 16px }
    .brand svg { height: 50px; filter: drop-shadow(0 0 16px rgba(0, 229, 255, .95)) }
    .brand div { width: 270px; height: 27px; background: url(${await inline('public/PulseDex.png', 'image/png')}) 0 -13.5px / 270px auto no-repeat }
    h1 { top: 206px; font-size: 82px; font-weight: 800; line-height: 1.03; letter-spacing: -.035em }
    h1 span { color: transparent; background: linear-gradient(95deg, #00e5ff, #00ff9d); background-clip: text }
    .what { top: 408px; color: #b9c8de }
    .where { top: 584px; font-size: 25px; font-weight: 700 }
  </style>
  <div class="frame"></div>
  <div class="screen"><img src="${screen}"></div>
  <div class="brand">
    <svg viewBox="150 215 725 590"><polyline points="185,543 293,543 318,468 378,600 432,257 510,763 543,545 610,545 668,433 727,543 838,543" fill="none" stroke="#fff" stroke-width="42" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <div></div>
  </div>
  <h1>PulseChain,<br><span>live.</span></h1>
  <div class="what">Charts, trades and<br>portfolios in one place</div>
  <div class="where">pulsedex.net</div>`)
  await card.evaluate(() => document.fonts.ready)
  await writeFile(at('public/link-preview.jpg'), await card.screenshot({ type: 'jpeg', quality: 88 }))
} finally {
  await browser.close()
}
