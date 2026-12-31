import { imageSize } from 'image-size'
import { createPublicClient, http } from 'viem'
import { SESSION_COOKIE, getCookie, readSession } from '../_lib/session.js'
import { isSameOrigin, rateLimit } from '../_lib/guard.js'
import { serviceClient } from '../_lib/supabase.js'
import { clearImages, storeImage } from '../_lib/avatars.js'
import { FEATURES } from '../../src/config/features.js'
import { decodeAvatar } from '../../src/utils/avatarUpload.js'
import { isAdminAddress, parseAdminAddresses } from '../../src/utils/chatAdmin.js'
import { LAUNCHES_PER_DAY, LAUNCH_PICTURE_SIZE, checkLaunch, launchIn } from '../../src/utils/launchRules.js'

/**
 * The picture, words and links PulseDEX keeps for coins launched here.
 *
 * GET     everything the site shows, and the coins a moderator has hidden
 * POST    without `tx`: may this wallet launch this? Asked before money moves.
 *         with `tx`: save the details of the coin that transaction launched
 * DELETE  ?address= hide a coin. Moderators only.
 *
 * Nothing about a coin is taken on the caller's word. Its address, name, symbol
 * and creator come from the chain, so details can only be saved by the wallet
 * that launched it, and every picture stored here cost somebody a real launch.
 */

const BUCKET = 'launches'
const DAY = 86_400
const ADDRESS = /^0x[0-9a-f]{40}$/
const FIELDS = 'address, creator, name, symbol, description, image_url, website, twitter, telegram, created_at'
const DOWN = 'Launch details are unavailable right now.'

const chain = createPublicClient({ transport: http('https://rpc.pulsechain.com', { timeout: 10_000, retryCount: 1 }) })

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (!['GET', 'POST', 'DELETE'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST, DELETE')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const reading = req.method === 'GET'
  const limited = rateLimit(req, reading
    ? { key: 'launches-read', limit: 60, windowMs: 60_000 }
    : { key: 'launches-write', limit: 20, windowMs: 600_000 })
  if (!limited.ok) {
    res.setHeader('Retry-After', String(limited.retryAfter))
    return res.status(429).json({ error: 'Too many requests. Try again shortly.' })
  }

  const db = serviceClient()
  if (!db) return res.status(503).json({ error: DOWN })

  try {
    if (reading) return await list(res, db)

    if (!isSameOrigin(req)) return res.status(403).json({ error: 'Request did not come from this site.' })
    const session = await readSession(getCookie(req, SESSION_COOKIE)).catch(() => null)
    const wallet = session?.sub
    if (!wallet) return res.status(401).json({ error: 'Sign in first.' })
    const admin = isAdminAddress(wallet, parseAdminAddresses(process.env.ADMIN_ADDRESSES))

    if (req.method === 'DELETE') return await hide(req, res, db, wallet, admin)

    if (!FEATURES.launchpad && !admin) return res.status(403).json({ error: 'Launching is not open yet.' })
    const refusal = await whyNot(db, wallet)
    if (refusal) return res.status(403).json({ error: refusal })
    return req.body?.tx === undefined ? precheck(req, res) : await save(req, res, db, wallet)
  } catch (err) {
    console.error('launches:', err.message)
    return res.status(503).json({ error: DOWN })
  }
}

/** Rows, or a throw: a database that did not answer is never read as "no". */
async function rows(query) {
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return data || []
}

async function list(res, db) {
  const [launches, hidden] = await Promise.all([
    rows(db.from('launches').select(FIELDS).order('created_at', { ascending: false }).limit(500)),
    rows(db.from('hidden_tokens').select('address').order('hidden_at', { ascending: false }).limit(1000)),
  ])
  const gone = new Set(hidden.map((h) => h.address))
  res.setHeader('Cache-Control', 's-maxage=60, stale-while-revalidate=300')
  return res.status(200).json({
    hidden: [...gone],
    launches: launches.filter((l) => !gone.has(l.address)).map((l) => ({
      address: l.address, creator: l.creator, name: l.name, symbol: l.symbol, description: l.description,
      imageUrl: l.image_url, website: l.website, twitter: l.twitter, telegram: l.telegram, createdAt: l.created_at,
    })),
  })
}

/** Counted in the database, so it holds across every server. */
async function whyNot(db, wallet) {
  const since = new Date(Date.now() - DAY * 1000).toISOString()
  const [blocked, recent] = await Promise.all([
    rows(db.from('blocked').select('address').eq('address', wallet).limit(1)),
    rows(db.from('launches').select('address').eq('creator', wallet).gte('created_at', since).limit(LAUNCHES_PER_DAY)),
  ])
  if (blocked.length) return 'This wallet cannot launch here.'
  if (recent.length >= LAUNCHES_PER_DAY) return `A wallet can launch ${LAUNCHES_PER_DAY} coins a day here.`
  return null
}

/** A JPEG of the size our own page makes. Anything else was not made by it. */
function readPicture(dataUrl) {
  const image = decodeAvatar(dataUrl)
  if (!image.ok || image.type !== 'image/jpeg') return null
  try {
    const { type, width, height } = imageSize(image.bytes)
    return type === 'jpg' && width === LAUNCH_PICTURE_SIZE && height === LAUNCH_PICTURE_SIZE ? image : null
  } catch {
    return null
  }
}

const badPicture = (res) => res.status(400).json({ error: 'That picture could not be read. Pick another.' })
const badDetails = (res, errors) => res.status(400).json({ error: Object.values(errors)[0], errors })

function precheck(req, res) {
  const checked = checkLaunch(req.body)
  if (!checked.ok) return badDetails(res, checked.errors)
  if (!readPicture(req.body.image)) return badPicture(res)
  return res.status(200).json({ ok: true })
}

async function save(req, res, db, wallet) {
  const { tx, image: dataUrl } = req.body
  if (typeof tx !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(tx)) return res.status(400).json({ error: 'That is not a transaction.' })
  const image = readPicture(dataUrl)
  if (!image) return badPicture(res)

  const receipt = await chain.getTransactionReceipt({ hash: tx }).catch((err) => {
    if (err?.name === 'TransactionReceiptNotFoundError') return null
    throw err
  })
  const coin = launchIn(receipt)
  if (!coin) return res.status(400).json({ error: 'That transaction did not launch a coin on pump.tires.' })
  if (coin.creator !== wallet) return res.status(403).json({ error: 'Only the wallet that launched a coin can describe it.' })
  if (Date.now() / 1000 - coin.at > DAY) return res.status(400).json({ error: 'Details can only be added within a day of launching.' })

  const checked = checkLaunch({ ...req.body, name: coin.name, symbol: coin.symbol })
  if (!checked.ok) return badDetails(res, checked.errors)

  const [saved, hidden] = await Promise.all([
    rows(db.from('launches').select('address').eq('address', coin.address).limit(1)),
    rows(db.from('hidden_tokens').select('address').eq('address', coin.address).limit(1)),
  ])
  if (hidden.length) return res.status(403).json({ error: 'This coin has been hidden.' })
  // Saved once and never edited, so a coin cannot change its links after people buy.
  if (saved.length) return res.status(200).json({ address: coin.address })

  const imageUrl = await storeImage(db, { bucket: BUCKET, address: coin.address, image })
  const { value } = checked
  const { error } = await db.from('launches').insert({
    address: coin.address, creator: wallet, tx: tx.toLowerCase(), name: coin.name, symbol: coin.symbol,
    description: value.description, image_url: imageUrl,
    website: value.website, twitter: value.twitter, telegram: value.telegram,
  })
  // 23505: the same save arrived twice at once. The first one holds.
  if (error && error.code !== '23505') throw new Error(error.message)
  return res.status(200).json({ address: coin.address })
}

async function hide(req, res, db, wallet, admin) {
  if (!admin) return res.status(403).json({ error: 'Only a moderator can do that.' })
  const address = (new URL(req.url, 'http://localhost').searchParams.get('address') || '').toLowerCase()
  if (!ADDRESS.test(address)) return res.status(400).json({ error: 'A coin address is required.' })
  const { error } = await db.from('hidden_tokens').upsert({ address, hidden_by: wallet }, { onConflict: 'address' })
  if (error) throw new Error(error.message)
  // Its picture too, or the file would still open at its own address.
  await clearImages(db, { bucket: BUCKET, address })
  return res.status(200).json({ address })
}
