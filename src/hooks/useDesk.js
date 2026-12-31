import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useAccount, useWriteContract } from 'wagmi'
import { erc20Abi, formatUnits } from 'viem'
import { pulsechain } from '../config/pulsechain'
import { HEX, PLSX, PUMP_CURVE } from '../config/launchpads'
import { NATIVE_PLS } from '../config/dex'
import { getCurveTrades, getPadCoins } from '../services/deskFeed'
import { priceTrade, runTrade } from '../services/deskTrade'
import { getPairsByTokens } from '../services/dexscreener'
import { quoteSwap } from '../services/dex'
import { ledgerFor } from '../services/deskLedger'
import { fetchTokenHolders } from '../services/pulsescan'
import { publicClient } from '../services/rpc'
import { fetchWithTimeout } from '../utils/http'
import { useGraduatedMovers, usePlsPrice, useTokenColumn } from './usePumpTires'

const PLS = { symbol: 'PLS', address: null, decimals: 18 }

/** A pump.tires token as the desk has it. Graduated ones carry a USD price. */
export function fromPump(t) {
  return {
    venue: 'pump', address: t.address, curve: PUMP_CURVE, quote: PLS,
    name: t.name, symbol: t.symbol, imageCid: t.imageCid, description: t.description,
    price: t.isLaunched ? 0 : t.pricePls,
    priceUsd: t.priceUsd || 0,
    progress: t.isLaunched ? 100 : t.bondingProgress,
    createdAt: t.createdAt, graduated: t.isLaunched, pairAddress: t.pairAddress,
    change: t.isLaunched ? t.change24h ?? null : t.change5m,
  }
}

const flat = (query) => query.data?.pages.flatMap((p) => p.tokens) ?? []

/** Every coin the desk can trade, from all three launchpads. */
export function useDeskCoins(search) {
  const bonding = useTokenColumn('top_bonding', search)
  const fresh = useTokenColumn('created_timestamp', search)
  const movers = useGraduatedMovers()
  const pads = useQuery({
    queryKey: ['desk', 'pads'],
    queryFn: async () => {
      const coins = await getPadCoins()
      const done = coins.filter((c) => c.graduated)
      const pairs = done.length ? await getPairsByTokens(done.map((c) => c.address)) : []
      return coins.map((c) => {
        if (!c.graduated) return c
        const own = pairs
          .filter((p) => p.baseToken?.address?.toLowerCase() === c.address.toLowerCase())
          .sort((a, b) => (b.liquidity?.usd || 0) - (a.liquidity?.usd || 0))[0]
        // After graduation it trades on PulseX, where PLS buys it.
        return { ...c, quote: PLS, priceUsd: Number(own?.priceUsd || 0), change: own?.priceChange?.h24 ?? null }
      })
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  const liberty = useQuery({
    queryKey: ['desk', 'liberty'],
    queryFn: async () => {
      const res = await fetchWithTimeout('/api/liberty-coins', { timeout: 30_000 })
      if (!res.ok) throw new Error('Could not load the Liberty coins')
      return (await res.json()).coins
    },
    refetchInterval: 120_000,
    staleTime: 60_000,
  })

  const coins = useMemo(() => {
    const byAddress = new Map()
    const add = (c) => byAddress.set(c.address.toLowerCase(), c)
    ;[...flat(bonding), ...flat(fresh)].map(fromPump).filter((c) => !c.graduated).forEach(add)
    ;(movers.data ?? []).map(fromPump).forEach(add)
    ;(pads.data ?? []).forEach(add)
    ;(liberty.data ?? []).forEach(add)
    return [...byAddress.values()]
  }, [bonding, fresh, movers.data, pads.data, liberty.data])

  return {
    coins,
    loading: { pump: bonding.isLoading, plsxfun: pads.isLoading, liberty: liberty.isLoading },
    failed: { pump: false, plsxfun: pads.isError, liberty: liberty.isError },
  }
}

/** What one unit of a coin's quote currency is worth in USD. */
export function useQuoteUsd() {
  const { data: pls } = usePlsPrice()
  const { data: inPls } = useQuery({
    queryKey: ['desk', 'quote-prices'],
    queryFn: async () => {
      const to = { address: NATIVE_PLS, decimals: 18 }
      const [plsx, hex] = await Promise.all([
        quoteSwap({ from: { address: PLSX, decimals: 18 }, to, amount: '1' }),
        quoteSwap({ from: { address: HEX, decimals: 8 }, to, amount: '1' }),
      ])
      return { PLSX: plsx?.amountOut ?? null, HEX: hex?.amountOut ?? null }
    },
    refetchInterval: 60_000,
    staleTime: 30_000,
  })
  return useCallback(
    (symbol) => (symbol === 'PLS' ? pls || null : pls && inPls?.[symbol] ? pls * inPls[symbol] : null),
    [pls, inPls],
  )
}

/** Price in the coin's own quote currency, whichever way its source gives it. */
export function priceInQuote(coin, usdOf) {
  if (!coin.graduated) return coin.price || 0
  const usd = usdOf(coin.quote.symbol)
  return usd ? coin.priceUsd / usd : 0
}

export function useCurveTrades(coin) {
  const enabled = Boolean(coin) && coin.venue !== 'pump' && !coin.graduated
  return useQuery({
    queryKey: ['desk', 'trades', coin?.address],
    queryFn: () => getCurveTrades(coin),
    enabled,
    refetchInterval: 20_000,
    staleTime: 10_000,
  })
}

/** Largest holders, with the curve and the pool left out: neither is a person. */
export function useHolders(coin) {
  return useQuery({
    queryKey: ['desk', 'holders', coin?.address],
    queryFn: async () => {
      const { items } = await fetchTokenHolders(coin.address)
      const skip = [coin.curve, coin.pairAddress].filter(Boolean).map((a) => a.toLowerCase())
      return items
        .map((h) => ({ address: h.address?.hash ?? '', balance: Number(formatUnits(BigInt(h.value || 0), 18)) }))
        .filter((h) => h.address && !skip.includes(h.address.toLowerCase()))
    },
    enabled: Boolean(coin),
    staleTime: 60_000,
  })
}

/** What the connected wallet holds of the coins on the desk. */
export function useBags(coins) {
  const { address } = useAccount()
  const key = useMemo(() => coins.map((c) => c.address).sort().join(','), [coins])
  const { data } = useQuery({
    queryKey: ['desk', 'bags', address, key],
    queryFn: async () => {
      const list = key.split(',')
      const res = await publicClient.multicall({
        batchSize: 60_000,
        contracts: list.map((a) => ({ address: a, abi: erc20Abi, functionName: 'balanceOf', args: [address] })),
      })
      return Object.fromEntries(list.map((a, i) => [a, res[i].result ?? 0n]).filter(([, v]) => v > 0n))
    },
    enabled: Boolean(address && key),
    placeholderData: (prev, q) => (q?.queryKey[2] === address ? prev : undefined),
    refetchInterval: 30_000,
  })
  return useMemo(
    () =>
      coins
        .filter((c) => data?.[c.address])
        .map((c) => ({
          coin: c,
          raw: data[c.address],
          balance: Number(formatUnits(data[c.address], 18)),
          entry: ledgerFor(address, c.address),
        })),
    [coins, data, address],
  )
}

export function useDeskQuote({ coin, side, amount }) {
  const [settled, setSettled] = useState(amount)
  useEffect(() => {
    const id = window.setTimeout(() => setSettled(amount), 300)
    return () => window.clearTimeout(id)
  }, [amount])
  const query = useQuery({
    queryKey: ['desk', 'quote', coin?.address, side, settled],
    queryFn: () => priceTrade({ token: coin, side, amount: settled }),
    enabled: Boolean(coin) && Number(settled) > 0,
    refetchInterval: 10_000,
    staleTime: 5_000,
    retry: 1,
  })
  // A quote for the amount typed a moment ago is not a quote for this one.
  return { ...query, data: settled === amount ? query.data : undefined }
}

/*
 * The trade in progress, held outside React so that leaving the tab and coming
 * back still shows it, and so a second trade cannot start over the first.
 */
let current = { step: 'idle' }
const listeners = new Set()
const publish = (next) => {
  current = next
  listeners.forEach((l) => l())
}
const subscribe = (l) => {
  listeners.add(l)
  return () => listeners.delete(l)
}
const BUSY = new Set(['checking', 'approve', 'approving', 'sign', 'sending'])

export function useDeskTrade() {
  const state = useSyncExternalStore(subscribe, () => current, () => current)
  const { address } = useAccount()
  const { writeContractAsync } = useWriteContract()
  const queryClient = useQueryClient()

  const start = useCallback(
    async (trade) => {
      if (BUSY.has(current.step) || !address) return
      await runTrade({
        ...trade,
        owner: address,
        write: (call) => writeContractAsync({ ...call, account: address, chainId: pulsechain.id }),
        onStep: publish,
      })
      queryClient.invalidateQueries({ queryKey: ['desk'] })
      queryClient.invalidateQueries({ queryKey: ['tokenBalance'] })
    },
    [address, writeContractAsync, queryClient],
  )
  return { state, busy: BUSY.has(state.step), start, dismiss: () => publish({ step: 'idle' }) }
}
