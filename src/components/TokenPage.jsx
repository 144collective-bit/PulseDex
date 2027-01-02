import { useEffect } from 'react'
import { ArrowLeft, SearchX, ExternalLink } from 'lucide-react'
import { Blank, Waiting } from './States'
import TrenchTokenModal from './TrenchTokenModal'
import Glow from './pools/Glow'
import { useTokenDetail } from '../hooks/usePumpTires'
import { useTrenchWatchlist } from '../hooks/useTrenchWatchlist'

/**
 * Full-page view of a token, reached at /token/<address>.
 *
 * Renders the same panel as the board's modal so the two can never drift
 * apart - a modal is chrome around a body, and this is the other chrome. In
 * phase two, when tokens get claimable profiles, this is the page that grows
 * rather than a second implementation.
 */
export default function TokenPage({ address, plsPrice, onBack }) {
  const { data: token, isLoading, isError } = useTokenDetail(address)
  const { isWatched, toggle } = useTrenchWatchlist()

  // So a tab, a bookmark or a shared link says which token it is.
  const title = token ? `${token.symbol} · ${token.name} | PulseDEX` : null
  useEffect(() => {
    if (!title) return undefined
    const before = document.title
    document.title = title
    return () => {
      document.title = before
    }
  }, [title])

  return (
    <div className="token-page">
      <button type="button" className="token-page-back" onClick={onBack}>
        <ArrowLeft size={15} />
        <span>Back to the board</span>
      </button>

      {isLoading && !token && (
        <div className="token-page-loading">
          <span className="token-page-loading-mark"><Glow /></span>
          <Waiting label="Loading token" />
        </div>
      )}

      {isError && !token && (
        <div className="token-page-state is-error">
          <span>That token could not be loaded.</span>
        </div>
      )}

      {/* Resolved successfully with nothing to show. This page is fed by the
          bonding-curve launchpad, so any address that is not one of its
          launches - a major asset, a typo, a stale link - lands here. Without
          this branch the page rendered blank apart from the back button. */}
      {!isLoading && !isError && !token && (
        <div className="token-page-state is-empty">
          <Blank icon={SearchX} heading="h2" title="No launchpad token at this address">
          <p>
            This page covers tokens launched on the pump.tires bonding curve.
            {address ? ' ' : ''}
            {address && <code>{address}</code>} is not one of them — it may be a
            token that trades on the open market instead, or the link may be wrong.
          </p>
          <div className="token-page-state-actions">
            <button type="button" className="btn-sm" onClick={onBack}>
              Back to the board
            </button>
            {address && (
              <a
                className="btn-sm"
                href={`https://scan.pulsechain.com/token/${address}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on PulseScan
                <ExternalLink size={12} />
              </a>
            )}
          </div>
          </Blank>
        </div>
      )}

      {token && (
        <TrenchTokenModal
          key={token.address}
          token={token}
          plsPrice={plsPrice}
          isWatched={isWatched(token.address)}
          onToggleWatch={toggle}
          onClose={onBack}
          variant="page"
        />
      )}
    </div>
  )
}
