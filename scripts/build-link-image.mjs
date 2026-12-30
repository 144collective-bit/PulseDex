/**
 * Draw public/link-preview.jpg, the picture a link to the site unfurls into.
 *
 * Run by hand when the brand changes: node scripts/build-link-image.mjs
 */
import { readFile, writeFile } from 'node:fs/promises'
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas'
import { paintSiteCard } from '../src/utils/drawShareCard.js'

const at = (path) => new URL(`../${path}`, import.meta.url)
for (const weight of [500, 700]) {
  GlobalFonts.register(await readFile(at(`api/_fonts/Inter-${weight}.ttf`)), 'Inter', { weight })
}

const canvas = createCanvas(1290, 675)
paintSiteCard(canvas.getContext('2d'), await loadImage(await readFile(at('public/PulseDex.png'))), createCanvas, 1290)
await writeFile(at('public/link-preview.jpg'), await canvas.encode('jpeg', 92))
