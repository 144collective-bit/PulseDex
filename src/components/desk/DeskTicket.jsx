import { useAccount } from 'wagmi'
import { formatUnits } from 'viem'
import OutboundLink from '../OutboundLink'
import { DESK_OPEN, DESK_TEST } from '../../config/features'
import { VENUES } from '../../config/launchpads'
import { useDeskQuote } from '../../hooks/useDesk'
import { usePulsechainGuard } from '../../hooks/usePulsechainGuard'
import { useGasPrice, useTokenBalance } from '../../hooks/useTokenBalance'
import { legs, shareOf } from '../../services/curveTrade'
import { minimumReceivedRaw } from '../../services/swap'
import { estimateGasReserve, maxSpendable, parseAmountRaw } from '../../services/swapFlow'
import { explorerTxUrl } from '../../utils/explorer'
import { formatCompactCount, formatUsd } from '../../utils/formatters'

const PRESETS = {
  PLS: ['100000', '500000', '1000000', '5000000'],
  PLSX: ['100000', '500000', '1000000', '5000000'],
  HEX: ['500', '1000', '5000', '10000'],
}
const SLIPPAGES = [1, 3, 5, 10]
const IMPACT_BAD = 10

const STATUS = {
  checking: () => 'Checking the price and your balance…',
  approve: (s, from) => `Step 1 of 2: approve ${from.symbol} in your wallet. Only this amount.`,
  approving: () => 'Approval sent. Waiting for the chain…',
  sign: () => 'Confirm the trade in your wallet.',
  sending: (s) => `${s.side === 'buy' ? 'Buying' : 'Selling'} ${s.token.symbol}. Waiting for the chain…`,
  done: (s) => `${s.side === 'buy' ? 'Bought' : 'Sold'} ${s.token.symbol}.`,
  moved: () => 'The price moved past your slippage. Check the new amount and press again.',
  unknown: () => 'Sent, but the chain has not answered yet. Check the transaction before trying again.',
  failed: (s) => s.message,
}

export default function DeskTicket({ coin, side, amount, slippage, onSide, onAmount, onSlippage, usdOf, trade, onConnect }) {
  const { address } = useAccount()
  const guard = usePulsechainGuard()
  const { from, to } = legs(coin, side)
  const balance = useTokenBalance({ token: from, owner: address, enabled: Boolean(address) })
  const gasPrice = useGasPrice({ enabled: Boolean(address && from.isNative) })
  const quote = useDeskQuote({ coin, side, amount })
  const { state, busy, start, dismiss } = trade

  const amountRaw = parseAmountRaw(amount, from.decimals)
  const spendable = maxSpendable({
    balanceRaw: balance.data, isNative: Boolean(from.isNative), gasReserveRaw: estimateGasReserve(gasPrice.data),
  })
  const short = Boolean(address && amountRaw && balance.data !== undefined && amountRaw > spendable)
  const out = quote.data ? Number(formatUnits(quote.data.outRaw, to.decimals)) : null
  const least = quote.data ? Number(formatUnits(minimumReceivedRaw(quote.data.outRaw, slippage), to.decimals)) : null
  const usd = usdOf(coin.quote.symbol)
  const worth = usd && (side === 'buy' ? Number(amount) || 0 : out ?? 0) * usd
  const impact = quote.data?.impact
  const venue = VENUES[coin.venue]

  const press = () => start({ token: coin, side, amount, slippagePct: slippage, shownRaw: quote.data.outRaw })

  let button
  if (!DESK_OPEN) button = <button type="button" className="desk-go" disabled>Trading opens soon</button>
  else if (!address) button = <button type="button" className="desk-go" onClick={onConnect}>Connect wallet</button>
  else if (guard.isWrongChain) button = <button type="button" className="desk-go" onClick={guard.switchToPulsechain}>Switch to PulseChain</button>
  else {
    const label = busy ? 'Working…'
      : !amountRaw ? 'Enter an amount'
      : short ? `Not enough ${from.symbol}`
      : quote.isError || (quote.isSuccess && quote.data === null) ? 'No price for this trade'
      : !quote.data ? 'Getting a price…'
      : `${side === 'buy' ? 'Buy' : 'Sell'} ${coin.symbol}`
    button = (
      <button type="button" className={`desk-go is-${side}`} disabled={busy || short || !quote.data} onClick={press}>{label}</button>
    )
  }

  return (
    <section className="desk-panel desk-ticket" aria-label={`Trade ${coin.symbol}`}>
      <div className="desk-sides" role="group" aria-label="Buy or sell">
        <button type="button" className="is-buy" aria-pressed={side === 'buy'} onClick={() => onSide('buy')}>Buy {coin.symbol}</button>
        <button type="button" className="is-sell" aria-pressed={side === 'sell'} onClick={() => onSide('sell')}>Sell {coin.symbol}</button>
      </div>

      <label className="desk-amount">
        <span>You pay{address && balance.data !== undefined ? <em>Balance {formatCompactCount(Number(formatUnits(balance.data ?? 0n, from.decimals)))}</em> : null}</span>
        <div>
          <input inputMode="decimal" placeholder="0" value={amount} onChange={(e) => /^\d*\.?\d*$/.test(e.target.value) && onAmount(e.target.value)} />
          <b>{from.symbol}</b>
        </div>
      </label>
      <div className="desk-chips">
        {side === 'buy'
          ? PRESETS[coin.quote.symbol].map((p) => (
              <button key={p} type="button" className="desk-chip" aria-pressed={amount === p} onClick={() => onAmount(p)}>{formatCompactCount(Number(p), 0)}</button>
            ))
          : [25, 50, 100].map((pct) => (
              <button key={pct} type="button" className="desk-chip" disabled={!balance.data} onClick={() => onAmount(shareOf(balance.data, pct, 18))}>{pct}%</button>
            ))}
      </div>

      <dl className="desk-checks">
        <div className="desk-check is-main"><dt>You get about</dt><dd>{out !== null ? `${formatCompactCount(out)} ${to.symbol}` : '-'}</dd></div>
        <div className="desk-check"><dt>At least</dt><dd>{least !== null ? `${formatCompactCount(least)} ${to.symbol}` : '-'}</dd></div>
        <div className="desk-check"><dt>Worth</dt><dd>{worth ? formatUsd(worth) : '-'}</dd></div>
        <div className="desk-check"><dt>Price impact</dt><dd className={impact >= IMPACT_BAD ? 'is-bad' : ''}>{impact != null ? `${impact.toFixed(2)}%` : '-'}</dd></div>
        <div className="desk-check"><dt>Fee</dt><dd>{coin.graduated ? 'PulseX pool fee' : `${venue.fee} to ${venue.label}`}</dd></div>
      </dl>

      <div className="desk-slip">
        <span>Slippage</span>
        <div className="desk-chips" role="group" aria-label="Slippage">
          {SLIPPAGES.map((s) => (
            <button key={s} type="button" className="desk-chip" aria-pressed={slippage === s} onClick={() => onSlippage(s)}>{s}%</button>
          ))}
        </div>
      </div>

      {button}

      {state.step !== 'idle' && (
        <div className={`desk-status is-${state.step}`} role="status">
          <span>{STATUS[state.step](state, legs(state.token, state.side).from)}</span>
          {state.hash && <OutboundLink href={explorerTxUrl(state.hash)}>View transaction</OutboundLink>}
          {!busy && <button type="button" onClick={dismiss}>Dismiss</button>}
        </div>
      )}
      {guard.switchError && <p className="desk-note is-bad">{guard.switchError}</p>}
      {!DESK_OPEN && <p className="desk-note">Until then, <OutboundLink href={coin.graduated ? `https://dexscreener.com/pulsechain/${coin.pairAddress}` : venue.url(coin.address)}>open {coin.symbol} on {coin.graduated ? 'DexScreener' : venue.label}</OutboundLink>.</p>}
      {DESK_TEST && <p className="desk-note is-bad">Test mode. Trades here use real money.</p>}
      <p className="desk-note">Trades go from your wallet straight to the contract. PulseDEX adds no fee and never holds your coins.</p>
    </section>
  )
}
