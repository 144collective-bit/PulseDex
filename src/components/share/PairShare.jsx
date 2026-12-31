import { useMemo, useState } from 'react'
import { useSiweAuth } from '../../context/SiweAuthContext'
import { useChartSettings } from '../../hooks/useChartSettings'
import { PATIENT, usePairCandles } from '../../hooks/usePairCandles'
import { useSnapshot } from '../../hooks/useSnapshot'
import { studyColors } from '../../config/chartTools'
import { CHART_INTERVALS, INTERVAL_SECONDS } from '../../services/geckoterminal'
import { normalizeDrawings } from '../../utils/chartDrawings'
import { drawingsName } from '../../utils/chartLayoutStore'
import { pairPath } from '../../utils/pairPath'
import { readScoped, writeScoped } from '../../utils/profileStorage'
import { pairCard, usable } from '../../utils/shareCard'
import { tokenBanner } from '../../utils/tokenBanner'
import { logoCandidates } from '../../utils/tokenLogos'
import { studyShapes } from '../chart/studies'
import { paintSetup, reaches } from './paintSetup'
import ShareDialog, { RETRYING } from './ShareDialog'
import { Switch, Timeframes } from './ShareOptions'

const CHOICES = 'share_card'
const TIMES = CHART_INTERVALS.map(({ id }) => ({ id, label: id.toUpperCase() }))

/**
 * Share the pair on the screener, with the reader's own chart setup on it.
 *
 * It opens on the chart's timeframe; choosing another leaves the chart alone.
 */
export default function PairShare({ pair, onClose }) {
  const { account } = useSiweAuth()
  const { settings, layoutId } = useChartSettings()
  const { baseToken: base, pairAddress } = pair
  const [interval, setInterval] = useState(settings.interval)
  // Both are on until they are turned off, which is remembered.
  const [choices, setChoices] = useState(() => ({ drawings: true, indicators: true, ...readScoped(CHOICES, account, {}) }))
  const choose = (patch) => {
    const next = { ...choices, ...patch }
    setChoices(next)
    writeScoped(CHOICES, account, next)
  }

  const drawings = useMemo(
    () => normalizeDrawings(readScoped(drawingsName(pairAddress, layoutId), account, null)?.items),
    [pairAddress, layoutId, account]
  )
  const { data, isPending, failureCount } = usePairCandles(pairAddress, base?.address, interval, PATIENT)
  // Without candles, this only says which studies are on.
  const studies = useMemo(() => studyShapes([], settings, interval), [settings, interval])
  const hasStudies = Boolean(studies.overlays.length || studies.panes.length || studies.profile)
  const withDrawings = choices.drawings && drawings.length > 0
  const withStudies = choices.indicators && hasStudies

  // One failed try is enough to go without a chart, rather than wait for more.
  const card = useSnapshot([interval, Boolean(data), withDrawings, withStudies].join('|'), !isPending || failureCount > 0, () => {
    const history = usable(data)
    const candles = studyColors('candles', settings)
    return {
      ...pairCard({ pair, seconds: INTERVAL_SECONDS[interval], candles: data }),
      logos: logoCandidates({ symbol: base?.symbol, address: base?.address, customUrl: pair.info?.imageUrl }),
      banner: tokenBanner([pair], base?.address),
      ...((withDrawings || withStudies) && {
        paintChart: paintSetup,
        setup: {
          history,
          sides: [candles.up, candles.down],
          drawings: withDrawings ? drawings : [],
          studies: withStudies ? studyShapes(history, settings, interval) : null,
        },
      }),
    }
  })

  const outside = card?.setup?.drawings.length > 0 && card.candles.length > 1 && !card.setup.drawings.some((d) => reaches(d, card.candles))

  return (
    <ShareDialog
      card={card}
      url={`${window.location.origin}${pairPath(pairAddress) || '/'}`}
      hint={isPending && failureCount > 0 ? RETRYING : outside ? 'Your drawings are outside what this timeframe shows. Try another one.' : ''}
      options={
        <>
          <Timeframes options={TIMES} value={interval} onChange={setInterval} />
          {(drawings.length > 0 || hasStudies) && (
            <div className="share-switches">
              {drawings.length > 0 && <Switch label="Drawings" on={choices.drawings} onChange={(on) => choose({ drawings: on })} />}
              {hasStudies && <Switch label="Indicators" on={choices.indicators} onChange={(on) => choose({ indicators: on })} />}
            </div>
          )}
        </>
      }
      onClose={onClose}
    />
  )
}
