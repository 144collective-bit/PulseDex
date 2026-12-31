/** The stretches of time a card can show. */
export function Timeframes({ options, value, onChange }) {
  return (
    <div className="share-times" role="group" aria-label="Timeframe" style={{ '--count': options.length }}>
      {options.map(({ id, label }) => (
        <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{label}</button>
      ))}
    </div>
  )
}

export function Switch({ label, on, onChange }) {
  return (
    <button type="button" className="share-switch" role="switch" aria-checked={on} onClick={() => onChange(!on)}>
      <i aria-hidden="true" />{label}
    </button>
  )
}
