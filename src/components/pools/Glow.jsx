import '../../styles/glow.css'

/**
 * A light that travels round the edge of whatever holds it.
 *
 * Only a turn of one layer, which the graphics card does by itself: animating
 * the gradient would repaint the whole edge every frame.
 */
export default function Glow({ tone = '' }) {
  return <span className={`glow ${tone && `is-${tone}`}`} aria-hidden="true"><i /></span>
}
