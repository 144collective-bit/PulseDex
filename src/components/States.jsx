import '../styles/states.css'

const BEAT = 'M0 32h70l8-14 12 34 14-48 16 52 10-24h110'

/** Something is on its way: the heartbeat from the logo, and what it is waiting for. */
export function Waiting({ label, small = false, hideLabel = false }) {
  return (
    <div className={`wait${small ? ' is-small' : ''}`} role="status">
      <svg viewBox="0 0 240 60" aria-hidden="true">
        <path d={BEAT} />
        <path className="wait-beat" pathLength="100" d={BEAT} />
      </svg>
      <span className={hideLabel ? 'sr-only' : 'wait-label'}>{label}</span>
    </div>
  )
}

/**
 * Nothing to show, and why. Children are the way out: a line of help, a button.
 * `heading` is for the large ones that stand in for a whole page.
 */
export function Blank({ icon: Icon, title, heading, small = false, children }) {
  const Title = heading ?? 'p'
  return (
    <div className={`blank${small ? ' is-small' : ''}`}>
      <span className="blank-mark" aria-hidden="true">
        <svg viewBox="0 0 240 60"><path d="M0 30h40l6-9 8 20 8-28 9 30 6-13h87l6-9 8 20 8-28 9 30 6-13h39" /></svg>
        <span><Icon size={small ? 18 : 30} strokeWidth={1.8} /></span>
      </span>
      <Title className="blank-title">{title}</Title>
      {children}
    </div>
  )
}
