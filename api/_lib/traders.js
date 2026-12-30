/**
 * How many wallets really traded in a pool, and how much, read from the chain.
 *
 * A Swap event names a sender and a recipient, and neither is reliably a
 * person: both are usually a router. The one address that is always the
 * trader's own is the one that signed the transaction, so every swap is traced
 * back to its transaction and counted by that.
 *
 * It is a few megabytes of reading for a busy pool, which is why it happens
 * here, once, and not on every visitor's phone.
 */

import { decodeFunctionResult, encodeFunctionData, parseAbi } from 'viem'
import { MARKS, dollarMarks, markBlocks } from './dollars.js'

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
 * What went into the pool less what came out, for each token, or null.
 *
 *
 * Null is not a trade. Some swaps only borrow a coin and hand it back in the
 * same breath, so one side never moves: on the main PLSX pool that was 303 of
 * a day's 1,339 events, all from six wallets.
 */
export function netOf(log) {
  const words = (log.data || '0x').slice(2).match(/.{64}/g) || []
  const at = (i) => BigInt(`0x${words[i] || '0'}`)
  const signed = (i) => BigInt.asIntN(256, at(i))
  const v2 = log.topics?.[0] === V2_SWAP
  if (words.length < (v2 ? 4 : 2)) return null
  // Positive is into the pool: the trader gave it up.
  const net0 = v2 ? at(0) - at(2) : signed(0)
  const net1 = v2 ? at(1) - at(3) : signed(1)
  return net0 === 0n || net1 === 0n ? null : [net0, net1]
}

/** Which way did token0 go? Returns 'sold', 'bought' or null. */
export function sideOf(log) {
  const net = netOf(log)
  return net && (net[0] > 0n ? 'sold' : 'bought')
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
 * @param {((net: bigint[], block: number) => number) | null} valueOf a trade in
 *   dollars when it happened. Without it the dollars are null, never zero.
 */
export function countTraders(logs, senders, cutoffs, valueOf = null) {
  const windows = {}
  for (const [name, first] of Object.entries(cutoffs)) {
    const all = new Set()
    const sold = new Set()
    const bought = new Set()
    let complete = true
    let trades = 0
    let soldUsd = 0
    let boughtUsd = 0
    for (const log of logs) {
      if (Number(log.blockNumber) < first) continue
      const net = netOf(log)
      if (!net) continue
      const side = sideOf(log)
      const wallet = senders.get(log.transactionHash)
      if (!wallet) {
        complete = false
        break
      }
      trades += 1
      all.add(wallet)
      if (side === 'sold') sold.add(wallet)
      if (side === 'bought') bought.add(wallet)
      const usd = valueOf ? valueOf(net, Number(log.blockNumber)) : 0
      if (side === 'sold') soldUsd += usd
      else boughtUsd += usd
    }
    windows[name] = complete
      ? {
          trades, wallets: all.size, sold0: sold.size, bought0: bought.size,
          soldUsd0: valueOf ? soldUsd : null, boughtUsd0: valueOf ? boughtUsd : null,
        }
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

const MULTICALL = '0xca11bde05977b3631167028862be2a173976ca11'
const TRY_ALL = parseAbi([
  'function tryAggregate(bool, (address, bytes)[]) view returns ((bool success, bytes returnData)[])',
])
/** Questions about the past in flight at once. */
const PAST_LANES = 12

/**
 * Many contract reads, each `[to, data, block]`. A refused one is null.
 *
 * One question for each block, sent side by side: the node answers a batch in
 * turn, and going back to a different block for each is most of the work.
 */
async function readMany(calls, signal) {
  const out = Array(calls.length).fill(null)
  const byBlock = new Map()
  calls.forEach(([to, data, block], i) => {
    const at = block == null ? 'latest' : hex(block)
    byBlock.set(at, [...(byBlock.get(at) || []), { i, call: [to, data] }])
  })
  const waiting = [...byBlock]
  const lane = async () => {
    while (waiting.length) {
      const [at, group] = waiting.shift()
      const data = encodeFunctionData({ abi: TRY_ALL, args: [false, group.map((g) => g.call)] })
      const result = await call('eth_call', [{ to: MULTICALL, data }, at], signal)
      const rows = decodeFunctionResult({ abi: TRY_ALL, data: result })
      rows.forEach((row, n) => {
        if (row.success) out[group[n].i] = row.returnData
      })
    }
  }
  await Promise.all(Array.from({ length: PAST_LANES }, lane))
  return out
}

/**
 * @returns {Promise<{token0: string, at: number, windows: object} | null>}
 *   null when the address is not a pool, or is too busy to count.
 */
export async function readTraders(pool, signal) {
  const token = (data) =>
    call('eth_call', [{ to: pool, data }, 'latest'], signal).catch((err) => {
      if (signal?.aborted || !/revert/i.test(err.message)) throw err
      return null
    })
  const [slot, slot1, latest] = await Promise.all([
    token('0x0dfe1681'),
    token('0xd21220a7'),
    call('eth_getBlockByNumber', ['latest', false], signal),
  ])
  if (slot?.length !== 66 || slot1?.length !== 66) return null
  const [token0, token1] = [slot, slot1].map((s) => `0x${s.slice(-40)}`.toLowerCase())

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

  const [senders, valueOf] = await Promise.all([
    sendersOf(hashes, signal),
    // The wallets are still worth having when the dollars cannot be read.
    dollarMarks([token0, token1], markBlocks(cutoffs.h24, head.number, MARKS), (calls) => readMany(calls, signal))
      .catch((err) => {
        if (signal?.aborted) throw err
        return null
      }),
  ])
  return {
    token0,
    at: head.time * 1000,
    windows: countTraders(logs, senders, cutoffs, valueOf),
  }
}
