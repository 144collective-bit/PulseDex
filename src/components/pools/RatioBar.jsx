import { ArrowLeftRight, Bell, ChevronDown, Star } from 'lucide-react'
import TokenLogo from '../TokenLogo'
import { MOST_SAVED } from '../../utils/ratioFavourites'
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
export default function RatioBar({ a, b, rate, loading, saved, canSave, full, alertsOpen, alertsWaiting, onAlerts, onSave, onPick, onSwap }) {
  const [first, second] = [plainSymbol(a), plainSymbol(b)]
  return (
    <div className="pp-ratio">
      <Slot token={a} label="First token" onClick={() => onPick('a')} />
      <button type="button" className="pp-swap" onClick={onSwap} disabled={!b} aria-label="Swap the two tokens"><ArrowLeftRight size={17} /></button>
      <Slot token={b} label="Second token" onClick={() => onPick('b')} />
      <div className="pp-rate">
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
      {b && (
        <button
          type="button"
          className="pp-save is-alerts"
          aria-expanded={alertsOpen}
          aria-controls="ratio-alerts"
          aria-label={alertsWaiting ? `Ratio alerts, ${alertsWaiting} waiting` : 'Ratio alerts'}
          onClick={onAlerts}
        >
          <Bell size={17} aria-hidden="true" /> <span>Alert</span>{alertsWaiting > 0 && <em aria-hidden="true">{alertsWaiting}</em>}
        </button>
      )}
      {b && (
        <button
          type="button"
          className="pp-save"
          aria-pressed={saved}
          aria-label={`Save the ${first}/${second} ratio`}
          disabled={!saved && (!canSave || full)}
          title={!saved && full ? `${MOST_SAVED} saved. Take one out first.` : saved ? 'Take out of your saved ratios' : 'Keep it one tap away'}
          onClick={onSave}
        >
          <Star size={17} aria-hidden="true" /> <span>{saved ? 'Saved' : 'Save ratio'}</span>
        </button>
      )}
      </div>
    </div>
  )
}
