/**
 * The raised key under the selected section. There is one, and it travels.
 *
 * `beat` is what was selected: each new value draws the heartbeat once.
 */
export default function NavKey({ beat }) {
  return (
    <span className="nav-key" aria-hidden="true">
      <svg key={beat} viewBox="0 0 100 20" preserveAspectRatio="none">
        <path pathLength="1" d="M0 13H36L40 9L44 13H47L50 2L54 19L57 13H62L65 10L68 13H100" />
      </svg>
    </span>
  )
}
