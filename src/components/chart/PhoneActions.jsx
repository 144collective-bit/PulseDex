import {
  ArrowLeftRight, CandlestickChart, Check, ExternalLink, Maximize2, Minimize2, MoreHorizontal, RefreshCw, Share2,
} from 'lucide-react'
import { CHART_TYPES } from '../../config/chartTools'
import { useDismissable } from '../../hooks/useDismissable'
import FloatingMenu from '../FloatingMenu'
import { TYPE_ICONS } from '../ChartToolbar'

/**
 * What the chart's header and the end of its bar hold on a wide screen.
 *
 * On a phone those were a row of their own above the candles. The two that are
 * reached for stay beside the timeframes, and the rest are behind one button.
 */
export default function PhoneActions({ actions, settings, onTypeChange, onToggleLog, onRefresh, isFetching }) {
  const { open, toggle, close, wrapRef, buttonRef, floatRef } = useDismissable()
  const { swapUrl, isFullscreen, onFullscreen, onShare, copied, onEmbed, dexUrl } = actions
  const then = (run) => () => {
    run()
    close()
  }

  return (
    <div className="chart-phone-actions" ref={wrapRef}>
      {swapUrl && (
        <a href={swapUrl} target="_blank" rel="noopener noreferrer" className="cpa-btn is-trade" aria-label="Trade on PulseX">
          <ArrowLeftRight size={16} />
        </a>
      )}
      <button
        type="button"
        className="cpa-btn"
        onClick={onFullscreen}
        aria-label={isFullscreen ? 'Exit full screen' : 'Full screen chart'}
      >
        {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
      </button>
      <button
        ref={buttonRef}
        type="button"
        className={`cpa-btn ${open ? 'active' : ''}`}
        onClick={toggle}
        aria-label="More chart options"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <MoreHorizontal size={18} />
      </button>

      {open && (
        <FloatingMenu
          anchorRef={buttonRef} floatRef={floatRef} align="right" onDismiss={close}
          className="chart-menu-panel cpa-menu" role="dialog" aria-label="More chart options"
        >
          <div className="cpa-types" role="group" aria-label="Chart type">
            {CHART_TYPES.map((t) => {
              const Icon = TYPE_ICONS[t.id]
              return (
                <button key={t.id} type="button" aria-pressed={settings.type === t.id} onClick={() => onTypeChange(t.id)}>
                  <Icon size={17} />
                  {t.label}
                </button>
              )
            })}
          </div>
          <button type="button" className="cpa-row" role="switch" aria-checked={settings.logScale} onClick={onToggleLog}>
            <span>Log scale</span>
            <i aria-hidden="true" />
          </button>
          <button type="button" className="cpa-row" onClick={then(onRefresh)} disabled={isFetching}>
            <span>Refresh</span>
            <RefreshCw size={16} />
          </button>
          {/* Stays open, to say that it was done. */}
          <button type="button" className="cpa-row" onClick={onShare}>
            <span aria-live="polite">{copied ? 'Link copied' : 'Copy link'}</span>
            {copied ? <Check size={16} /> : <Share2 size={16} />}
          </button>
          <button type="button" className="cpa-row" onClick={then(onEmbed)}>
            <span>Use the DexScreener chart</span>
            <CandlestickChart size={16} />
          </button>
          <a href={dexUrl} target="_blank" rel="noopener noreferrer" className="cpa-row" onClick={close}>
            <span>Open on DexScreener</span>
            <ExternalLink size={16} />
          </a>
        </FloatingMenu>
      )}
    </div>
  )
}
