import { parseAbi } from 'viem'
import { PULSEX_FACTORY_V1, PULSEX_FACTORY_V2 } from '../config/dex'
import { fetchWithTimeout } from '../utils/http'
import { holdsBoth, mergePools } from '../utils/poolCompare'
import { fetchTokenPairs } from './poolDepth'
import { publicClient } from './rpc'

/**
 * Every pool two tokens share.
 *
 * DexScreener lists at most 30 pools for a token, so the pools of two busy
 * tokens can be missing from both their lists. The exchanges' own registries
 * know them all, so those are asked too. Each address here is the `factory()`
 * that exchange's pools report on chain. A search by name finds the pools of
 * exchanges on neither.
 */
const abi = parseAbi([
  'function getPair(address, address) view returns (address)',
  'function getPool(address, address, uint24) view returns (address)',
  'function poolByPair(address, address) view returns (address)',
])

const CLASSIC = [
  PULSEX_FACTORY_V1,
  PULSEX_FACTORY_V2,
  '0x5b9F077A77db37F3Be0A5b5d31BAeff4bc5C0bD7', // 9inch V2
  '0x556F4C3aAa6c6b76e1BBa0409D99D4a483b29997', // DexTop
  '0xE2332E5297b18a21DcE0E6ac461e821C353A00cA', // Pulse Rate
  '0xbeE82c502eC48a962510Aa4505595259C3ba631f', // EazySwap
  '0xA024e4574406BEf89e624c75758c700B5bED27C7', // Trench Dex
]
const CONCENTRATED = [
  '0xe50DbDC88E87a2C92984d794bcF3D1d76f619C68', // 9mm V3
  '0xCfd33C867C9F031AadfF7939Cb8086Ee5ae88c41', // 9inch V3
  '0x796fcbDC956b85797EFe21145Aa97599B7FB36a6', // LibertySwap
  '0x271Fd3BDBD6e56c16c8b32b9a72D635191c9ECcf', // PDEX V3
]
const FEES = [100, 500, 2500, 3000, 10_000, 20_000]
const SINGLE = ['0xeF72cbCcF4A807DfA1fbecd61DdB488fF8a05fa3'] // SwitchX

const NOWHERE = /^0x0{40}$/
/** The most addresses one listing request takes. */
const BATCH = 30

async function registeredPools(a, b) {
  const answers = await publicClient.multicall({
    allowFailure: true,
    contracts: [
      ...CLASSIC.map((address) => ({ address, abi, functionName: 'getPair', args: [a, b] })),
      ...CONCENTRATED.flatMap((address) => FEES.map((fee) => ({ address, abi, functionName: 'getPool', args: [a, b, fee] }))),
      ...SINGLE.map((address) => ({ address, abi, functionName: 'poolByPair', args: [a, b] })),
    ],
  })
  return answers.filter((r) => r.status === 'success' && !NOWHERE.test(r.result)).map((r) => r.result)
}

async function fetchPairs(path) {
  const res = await fetchWithTimeout(`https://api.dexscreener.com/latest/dex/${path}`)
  if (!res.ok) throw new Error(`Pools unavailable (${res.status})`)
  return (await res.json())?.pairs || []
}

export async function fetchRatioPairs(a, b, names) {
  const [sideA, sideB, registry, named] = await Promise.allSettled([
    fetchTokenPairs(a),
    fetchTokenPairs(b),
    registeredPools(a, b),
    names ? fetchPairs(`search?q=${encodeURIComponent(names)}`) : [],
  ])
  // With neither list there is no telling "no pools" from "no answer".
  if (sideA.status === 'rejected' && sideB.status === 'rejected') throw sideA.reason

  const listed = mergePools(mergePools(sideA.value, sideB.value), named.value).filter((p) => p.chainId === 'pulsechain' && holdsBoth(p, a, b))
  const have = new Set(listed.map((p) => p.pairAddress.toLowerCase()))
  const missing = (registry.value || []).filter((id) => !have.has(id.toLowerCase())).slice(0, BATCH)
  const extra = missing.length ? await fetchPairs(`pairs/pulsechain/${missing.join(',')}`).catch(() => []) : []
  return mergePools(listed, extra.filter((p) => holdsBoth(p, a, b)))
}
