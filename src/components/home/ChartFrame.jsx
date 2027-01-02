import PulseChart from './PulseChart'
import { Waiting } from '../States'

/** A row of choices with a light that slides to the chosen one. */
export function Segments({ label, options, value, onChange }) {
  const at = options.findIndex((o) => o.id === value)
  return (
    <div className="hb-segments" role="group" aria-label={label} style={{ '--count': options.length, '--at': at }}>
      {options.map(({ id, label: text, icon: Icon }) => (
        <button key={id} type="button" aria-pressed={id === value} aria-label={Icon ? text : undefined} title={Icon ? text : undefined} onClick={() => onChange(id)}>
          {Icon ? <Icon size={17} aria-hidden="true" /> : text}
        </button>
      ))}
    </div>
  )
}

/** What the window added up to, above the chart that shows it. */
export function Readings({ items }) {
  return (
    <dl className="hb-readings">
      {items.map(([name, value, tone = '']) => <div key={name}><dt>{name}</dt><dd className={tone}>{value}</dd></div>)}
    </dl>
  )
}

/** A chart, or what to say while there is none. `id` replays its entrance. */
export default function ChartFrame({ id, data, pending, ...chart }) {
  return (
    <div className="hb-chart">
      {data?.length > 1 ? <PulseChart key={id} data={data} {...chart} /> : pending ? (
        <div className="hb-chart-wait"><Waiting label="Loading the chart" /></div>
      ) : (
        <p className="hb-chart-none">The history is not available right now.</p>
      )}
    </div>
  )
}
