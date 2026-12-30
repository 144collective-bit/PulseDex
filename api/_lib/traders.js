/**
 * How many wallets really traded in a pool, read from the chain.
 *
 * A Swap event names a sender and a recipient, and neither is reliably a
 * person: both are usually a router. The one address that is always the
 * trader's own is the one that signed the transaction, so every swap is traced
 * back to its transaction and counted by that.
 *
 * It is a few megabytes of reading for a busy pool, which is why it happens
 * here, once, and not on every visitor's phone.
 */

const ENDPOINTS = ['https://rpc.pulsechain.com', 'https://pulsechain.publicnode.com']

const V2_SWAP = '0xd78ad95fa46c994b6551d0da85fc275fe613ce37657fb8d5e3d130840159d822'
const V3_SWAP = '0xc42079f94a6350d7e6235f29174924f928cc2ac818eb64fed8004e115fbcca67'
// PancakeSwap V3's spelling, which 9mm, 9inch, PDEX and LibertySwap share.
const CAKE_SWAP = '0x19b47279256b2a23a1665c810c8d55a1758940ee09377d4f8d26497a3577dc83'

export const WINDOWS = { m5: 300, h1: 3600, h6: 21_600, h24: 86_400 }

const BLOCK_SECONDS = 10.36
const BATCH = 250
const LANES = 4
/** More transactions than this in a day and the count is not attempted. */
const MAX_TXS = 30_000

const hex = (n) => `0x${Math.max(0, n).toString(16)}`

async function post(body, signal) {
  let failure
  for (const url of ENDPOINTS) {
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal,
      })
      if (!res.ok) throw new Error(`Node returned ${res.status}`)
      const json = await res.json()
      if (Array.isArray(json) !== Array.isArray(body)) throw new Error('Unexpected node response')
      if (json.error) throw new Error(json.error.message || 'Node error')
      return json
    } catch (err) {
      // A contract that refuses the question will refuse it everywhere.
      if (signal?.aborted || /revert/i.test(err.message)) throw err
      failure = err
    }
  }
  throw failure
}

const call = async (method, params, signal) =>
  (await post({ jsonrpc: '2.0', id: 1, method, params }, signal)).result

/**
 * Which way did token0 go? Returns 'sold', 'bought' or null.
 *
 * Null is not a trade. Some swaps only borrow a coin and hand it back in the
 * same breath, so one side never moves: on the main PLSX pool that was 303 of
 * a day's 1,339 events, all from six wallets.
 */
export function sideOf(log) {
  const words = (log.data || '0x').slice(2).match(/.{64}/g) || []
  const at = (i) => BigInt(`0x${words[i] || '0'}`)
  const signed = (i) => BigInt.asIntN(256, at(i))
  const v2 = log.topics?.[0] === V2_SWAP
  if (words.length < (v2 ? 4 : 2)) return null
  // Positive is into the pool: the trader gave it up.
  const net0 = v2 ? at(0) - at(2) : signed(0)
  const net1 = v2 ? at(1) - at(3) : signed(1)
  if (net0 === 0n || net1 === 0n) return null
  return net0 > 0n ? 'sold' : 'bought'
}

/**
 * Count the wallets in each window.
 *
 * A wallet that did both is one trader, one buyer and one seller. A window with
 * a trade whose signer is unknown is null, never a slightly low number.
 *
 * @param {Array} logs swap events
 * @param {Map<string, string>} senders transaction hash to wallet
 * @param {Record<string, number>} cutoffs window to its first block
 */
export function countTraders(logs, senders, cutoffs) {
  const windows = {}
  for (const [name, first] of Object.entries(cutoffs)) {
    const all = new Set()
    const sold = new Set()
    const bought = new Set()
    let complete = true
    let trades = 0
    for (const log of logs) {
      if (Number(log.blockNumber) < first) continue
      const side = sideOf(log)
      if (!side) continue
      const wallet = senders.get(log.transactionHash)
      if (!wallet) {
        complete = false
        break
      }
      trades += 1
      all.add(wallet)
      if (side === 'sold') sold.add(wallet)
      if (side === 'bought') bought.add(wallet)
    }
    windows[name] = complete
      ? { trades, wallets: all.size, sold0: sold.size, bought0: bought.size }
      : null
  }
  return windows
}

/** The first block of a window. Blocks are nearly even, so a few corrections land on it. */
async function blockAt(time, head, signal) {
  let n = head.number - Math.round((head.time - time) / BLOCK_SECONDS)
  for (let i = 0; i < 5; i += 1) {
    const block = await call('eth_getBlockByNumber', [hex(n), false], signal)
    const off = Math.round((time - Number(block.timestamp)) / BLOCK_SECONDS)
    if (!off) break
    n += off
  }
  return Math.min(n, head.number)
}

/*
 * Who signed what, kept while this instance is warm. A mined transaction's
 * signer never changes, so a refresh only has to look up the new ones.
 */
const known = new Map()
const KEEP = 60_000

async function sendersOf(hashes, signal) {
  const found = new Map()
  const missing = []
  for (const hash of hashes) {
    const wallet = known.get(hash)
    if (wallet) found.set(hash, wallet)
    else missing.push(hash)
  }

  const lane = async () => {
    while (missing.length) {
      const chunk = missing.splice(0, BATCH)
      const rows = await post(
        chunk.map((hash, id) => ({
          jsonrpc: '2.0', id, method: 'eth_getTransactionByHash', params: [hash],
        })),
        signal,
      )
      for (const row of rows) {
        const wallet = row?.result?.from?.toLowerCase()
        if (!wallet) continue
        found.set(row.result.hash, wallet)
        known.set(row.result.hash, wallet)
      }
    }
  }
  await Promise.all(Array.from({ length: LANES }, lane))

  // Oldest first, which is the order a Map keeps.
  for (const hash of known.keys()) {
    if (known.size <= KEEP) break
    known.delete(hash)
  }
  return found
}

/**
 * @returns {Promise<{token0: string, at: number, windows: object} | null>}
 *   null when the address is not a pool, or is too busy to count.
 */
export async function readTraders(pool, signal) {
  const [slot, latest] = await Promise.all([
    call('eth_call', [{ to: pool, data: '0x0dfe1681' }, 'latest'], signal).catch((err) => {
      if (signal?.aborted || !/revert/i.test(err.message)) throw err
      return null
    }),
    call('eth_getBlockByNumber', ['latest', false], signal),
  ])
  if (slot?.length !== 66) return null

  const head = { number: Number(latest.number), time: Number(latest.timestamp) }
  const names = Object.keys(WINDOWS)
  const firsts = await Promise.all(names.map((n) => blockAt(head.time - WINDOWS[n], head, signal)))
  const cutoffs = Object.fromEntries(names.map((n, i) => [n, firsts[i]]))

  const logs = await call('eth_getLogs', [{
    address: pool,
    fromBlock: hex(cutoffs.h24),
    toBlock: hex(head.number),
    topics: [[V2_SWAP, V3_SWAP, CAKE_SWAP]],
  }], signal)
  if (!Array.isArray(logs)) throw new Error('Unexpected node response')

  const hashes = new Set(logs.map((l) => l.transactionHash))
  if (hashes.size > MAX_TXS) return null

  const senders = await sendersOf(hashes, signal)
  return {
    token0: `0x${slot.slice(-40)}`.toLowerCase(),
    at: head.time * 1000,
    windows: countTraders(logs, senders, cutoffs),
  }
}
