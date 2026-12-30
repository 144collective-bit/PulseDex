import { ArrowLeftRight, ChevronDown } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import { plainSymbol, ratioText } from './format'

function Slot({ token, label, onClick }) {
  return (
    <button type="button" className={`pp-slot ${token ? '' : 'is-empty'}`} onClick={onClick} aria-label={token ? `${label}: ${plainSymbol(token)}. Change` : `Choose the ${label.toLowerCase()}`}>
      {token && <TokenLogo symbol={token.symbol} address={token.address} customUrl={token.logo} size={30} />}
      <span>
        <small>{label.split(' ')[0]}</small>
        <b>{token ? plainSymbol(token) : 'Choose'}</b>
      </span>
      <ChevronDown size={16} aria-hidden="true" />
    </button>
  )
}

/** The two tokens whose shared pools are listed, and what one is in the other. */
export default function RatioBar({ a, b, rate, loading, onPick, onSwap }) {
  const [first, second] = [plainSymbol(a), plainSymbol(b)]
  return (
    <div className="pp-ratio">
      <Slot token={a} label="First token" onClick={() => onPick('a')} />
      <button type="button" className="pp-swap" onClick={onSwap} disabled={!b} aria-label="Swap the two tokens"><ArrowLeftRight size={17} /></button>
      <Slot token={b} label="Second token" onClick={() => onPick('b')} />
      <p aria-live="polite">
        {!b ? (
          'Choose a second token to see every pool that trades the two directly.'
        ) : rate > 0 ? (
          <>
            <strong>1 {first} = {ratioText(rate)} {second}</strong>
            <span>1 {second} = {ratioText(1 / rate)} {first}</span>
          </>
        ) : loading ? (
          'Finding their pools…'
        ) : (
          `No pool trades ${first} and ${second} directly.`
        )}
      </p>
    </div>
  )
}
