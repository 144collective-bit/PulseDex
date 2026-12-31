import { decodeAbiParameters, formatUnits, hexToNumber, numberToHex } from 'viem'
import { BLOCK_SECONDS, LIBERTY_FROM, PAD_ABI, PAD_CREATED, PLSXFUN_PADS } from '../config/launchpads.js'
import { isValidCid } from '../utils/tokenImage.js'
import { publicClient } from './rpc.js'

/**
 * Coins and trades read straight from the PLSX.FUN and Liberty Launch
 * contracts. pump.tires has a feed of its own, in services/pumptires.js, and
 * Liberty's list of coins is read on the server, in api/_lib/liberty.js.
 */

const PADS_FROM = 27_400_000n // before the first pad was deployed
const PAD_BOUGHT = '0xa346c9b6b1dfa233c4e22df6edefbede1e77cf1be483d68a0607ac9c55bf969d'
const PAD_SOLD = '0xee84864366e77ce8d7f1a48f5c756ff78d817d81f284f465448961b15b702d12'
const LIBERTY_BOUGHT = '0xcd60aa75dea3072fbc07ae6d7d856b5dc5f4eee88854f5b4abf7b680ef8bc50f'
const LIBERTY_SOLD = '0x7ceac0b8ee1aa05d6bffe30efcb415d68896c61a7fc61e16d6ec0a7056e93ab0'

const getLogs = (address, topics, fromBlock) =>
  publicClient.request({
    method: 'eth_getLogs',
    params: [{ address, topics, fromBlock: numberToHex(fromBlock), toBlock: 'latest' }],
  })
const addressIn = (topic) => `0x${topic.slice(-40)}`

/** The picture and pitch a creator attached, from the data: URI in the event. */
export function readMetadata(uri) {
  try {
    const [head, body] = uri.split(',', 2)
    if (!head.startsWith('data:application/json')) return {}
    const text = head.endsWith(';base64')
      ? new TextDecoder().decode(Uint8Array.from(atob(body), (c) => c.charCodeAt(0)))
      : decodeURIComponent(body)
    const json = JSON.parse(text)
    const image = typeof json.image === 'string' ? json.image : ''
    const cid = image.replace(/^ipfs:\/\/(ipfs\/)?/, '').replace(/^https?:\/\/[^/]+\/ipfs\//, '')
    return {
      imageCid: isValidCid(cid) ? cid : null,
      description: typeof json.description === 'string' ? json.description : '',
    }
  } catch {
    return {}
  }
}

async function padCoins(padConfig) {
  const { curve, quote, goal } = padConfig
  const logs = await getLogs(curve, [PAD_CREATED], PADS_FROM)
  const coins = await Promise.all(logs.map(async (log) => {
    const address = addressIn(log.topics[1])
    const [name, symbol, uri] = decodeAbiParameters(
      [{ type: 'string' }, { type: 'string' }, { type: 'string' }, { type: 'uint256' }, { type: 'uint256' }],
      log.data,
    )
    const read = (functionName, args) => publicClient.readContract({ address: curve, abi: PAD_ABI, functionName, args })
    const [, pair, , raised, launched, createdAt] = await read('tokenInfo', [address])
    let price = 0
    if (!launched) {
      const [out, fee] = await read('getSellAmountOut', [address, 10n ** 21n]).catch(() => [0n, 0n])
      price = Number(formatUnits(out + fee, quote.decimals)) / 1000
    }
    const got = Number(formatUnits(raised, quote.decimals))
    return {
      venue: 'plsxfun', address, curve, quote, name, symbol, price, raised: got,
      progress: launched ? 100 : Math.min(100, (got / goal) * 100),
      createdAt: Number(createdAt), graduated: launched, pairAddress: launched ? pair : null,
      ...readMetadata(uri),
    }
  }))
  return coins
}

/** Every coin launched on PLSX.FUN's own curves. One pad failing keeps the rest. */
export async function getPadCoins() {
  const pads = await Promise.allSettled(PLSXFUN_PADS.map(padCoins))
  if (pads.every((p) => p.status === 'rejected')) throw pads[0].reason
  return pads.flatMap((p) => (p.status === 'fulfilled' ? p.value : []))
}

/** One curve trade out of its log. Exported for the tests. */
export function readTrade(log, token, head) {
  const words = log.data.slice(2).match(/.{64}/g)?.map((w) => BigInt(`0x${w}`)) ?? []
  const buy = log.topics[0] === PAD_BOUGHT || log.topics[0] === LIBERTY_BOUGHT
  const pad = token.venue === 'plsxfun'
  const [first, second] = words
  const quoteRaw = buy ? first : second
  const tokenRaw = buy ? second : first
  const paid = Number(formatUnits(quoteRaw, token.quote.decimals))
  const tokens = Number(formatUnits(tokenRaw, 18))
  return {
    id: `${log.transactionHash}-${log.logIndex}`,
    txHash: log.transactionHash,
    type: buy ? 'buy' : 'sell',
    paid,
    tokens,
    price: tokens > 0 ? paid / tokens : 0,
    wallet: addressIn(log.topics[pad ? 2 : 1]),
    time: pad && words[5]
      ? Number(words[5])
      : head.time - (head.block - hexToNumber(log.blockNumber)) * BLOCK_SECONDS,
  }
}

/** Every trade on a PLSX.FUN or Liberty curve, newest first. */
export async function getCurveTrades(token) {
  const pad = token.venue === 'plsxfun'
  const topics = pad
    ? [[PAD_BOUGHT, PAD_SOLD], `0x${token.address.slice(2).toLowerCase().padStart(64, '0')}`]
    : [[LIBERTY_BOUGHT, LIBERTY_SOLD]]
  const [logs, block] = await Promise.all([
    getLogs(token.curve, topics, pad ? PADS_FROM : LIBERTY_FROM),
    publicClient.getBlock(),
  ])
  const head = { time: Number(block.timestamp), block: Number(block.number) }
  return logs.map((log) => readTrade(log, token, head)).reverse()
}

/** Candles from trades, for the curves nobody publishes a chart of. */
export function candlesFrom(trades, seconds) {
  const out = []
  for (const t of [...trades].reverse()) {
    if (!(t.price > 0)) continue
    const time = Math.floor(t.time / seconds) * seconds
    const last = out.at(-1)
    if (last?.time === time) {
      last.high = Math.max(last.high, t.price)
      last.low = Math.min(last.low, t.price)
      last.close = t.price
    } else {
      const open = last?.close ?? t.price
      out.push({ time, open, high: Math.max(open, t.price), low: Math.min(open, t.price), close: t.price })
    }
  }
  return out
}
