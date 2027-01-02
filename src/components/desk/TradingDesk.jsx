import { useEffect, useState } from 'react'
import { Waiting } from '../States'
import { useAccount } from 'wagmi'
import DeskBags from './DeskBags'
import DeskCoins from './DeskCoins'
import DeskMarket from './DeskMarket'
import DeskTicket from './DeskTicket'
import { useBags, useDeskCoins, useDeskTrade, useQuoteUsd } from '../../hooks/useDesk'
import '../../styles/desk.css'

/**
 * The trading desk under the Trenches board: coins from pump.tires, PLSX.FUN
 * and Liberty Launch, traded against each platform's own contract.
 */
export default function TradingDesk({ onConnect }) {
  const { address } = useAccount()
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  useEffect(() => {
    const id = window.setTimeout(() => setQuery(search.trim()), 350)
    return () => window.clearTimeout(id)
  }, [search])

  const { coins, loading, failed } = useDeskCoins(query)
  const usdOf = useQuoteUsd()
  const bags = useBags(coins)
  const trade = useDeskTrade()

  const [picked, setPicked] = useState(null)
  const [side, setSide] = useState('buy')
  const [amount, setAmount] = useState('')
  const [slippage, setSlippage] = useState(3)

  // The list's copy is the fresh one; the picked copy survives a search that
  // no longer lists it. Before anything is picked, the leading curve is open.
  const first = loading.pump ? undefined : coins.filter((c) => !c.graduated).sort((a, b) => b.progress - a.progress)[0]
  const coin = picked ? coins.find((c) => c.address === picked.address) ?? picked : first

  // Held once shown, so a refresh cannot swap the coin under a typed amount.
  if (!picked && first) setPicked(first)

  const choose = (c, nextSide = 'buy', nextAmount = '') => {
    setPicked(c)
    setSide(nextSide)
    setAmount(nextAmount)
  }

  return (
    <div className="trading-desk">
      <header className="desk-title">
        <h2>Trading desk</h2>
        <p>Coins from pump.tires, PLSX.FUN and Liberty Launch in one place.</p>
      </header>
      <DeskCoins coins={coins} loading={loading} failed={failed} usdOf={usdOf} selected={coin} onSelect={(c) => choose(c)} search={search} onSearch={setSearch} />
      {coin ? (
        <>
          <DeskMarket key={coin.address} coin={coin} usdOf={usdOf} />
          <DeskTicket
            key={`ticket-${coin.address}`} coin={coin} side={side} amount={amount} slippage={slippage}
            onSide={(s) => { setSide(s); setAmount('') }} onAmount={setAmount} onSlippage={setSlippage}
            usdOf={usdOf} trade={trade} onConnect={onConnect}
          />
        </>
      ) : (
        <div className="desk-panel desk-market desk-wait"><Waiting label="Loading coins" /></div>
      )}
      <DeskBags bags={bags} connected={Boolean(address)} usdOf={usdOf} onSell={(c, amt) => choose(c, 'sell', amt)} />
    </div>
  )
}
