import { useRatioPrices } from '../../services/ratioPrices'
import { ratioKey } from '../../utils/ratioFavourites'
import { percent, plainSymbol, ratioText } from './format'
import { PoolMark } from './PoolMark'
import '../../styles/ratio-favourites.css'

/** Saved ratios in a row, each one tap from its pools. */
export default function RatioFavourites({ ratios, current, onOpen }) {
  const { data, isPending } = useRatioPrices(ratios)
  if (!ratios.length) return null
  return (
    <ul className="rf-row" aria-label="Saved ratios">
      {ratios.map((r) => {
        const key = ratioKey(r.a, r.b)
        const price = data?.get(key)
        return (
          <li key={key}>
            <button type="button" aria-pressed={current === undefined ? undefined : current === key} aria-haspopup={current === undefined ? 'dialog' : undefined} onClick={() => onOpen(r)}>
              <PoolMark pool={{ token: r.a, other: r.b }} size={24} />
              <span>
                <b>{plainSymbol(r.a)}/{plainSymbol(r.b)}</b>
                <span>
                  {price ? ratioText(price.rate) : isPending ? '…' : '—'}
                  {Number.isFinite(price?.change) && (
                    <em className={price.change < 0 ? 'is-down' : 'is-up'} title="Over the last 24 hours">{percent(price.change)}</em>
                  )}
                </span>
              </span>
            </button>
          </li>
        )
      })}
    </ul>
  )
}
