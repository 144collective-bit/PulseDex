import { lazy, Suspense } from 'react'
import { loadWithRetry } from '../../utils/lazyRetry'

const load = () => loadWithRetry(() => import('./DetailChart'))
const DetailChart = lazy(load)

/** The chart library is large; fetch it once a press looks likely. */
export const warmChart = () => { load().catch(() => {}) }

/** A row of choices with a light that slides to the chosen one. */
export function Segments({ label, options, value, onChange }) {
  const at = options.findIndex((o) => o.id === value)
  return (
    <div className="hb-segments" role="group" aria-label={label} style={{ '--count': options.length, '--at': at }}>
      {options.map((o) => (
        <button key={o.id} type="button" aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  )
}

/** A chart, or what to say while there is none. `id` replays its entrance. */
export default function ChartFrame({ id, data, pending, ...chart }) {
  const waiting = <div className="hb-chart-wait" role="status"><span>Loading the chart</span></div>
  return (
    <div className="hb-chart">
      {data?.length > 2 ? (
        <Suspense fallback={waiting}>
          <div className="hb-chart-reveal" key={id}><DetailChart data={data} {...chart} /></div>
        </Suspense>
      ) : pending ? waiting : (
        <p className="hb-chart-none">The history is not available right now.</p>
      )}
    </div>
  )
}
