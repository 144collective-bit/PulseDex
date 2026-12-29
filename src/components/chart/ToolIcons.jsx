/**
 * The drawing tools' own icons.
 *
 * Each is a small picture of what the tool leaves on the chart: the stroke in
 * the button's colour and the anchors, or the part that means something, in
 * its accent. All on a 20px grid, at one weight.
 */

const Dot = ({ x, y, r = 1.9 }) => <circle cx={x} cy={y} r={r} className="ti-dot" />

const DRAWN = {
  select: <path d="M5 3.5l10.5 5.6-4.6 1.4-2 4.7z" className="ti-fill" />,
  trend: <><path d="M4.6 15.4L15.4 4.6" /><Dot x={4} y={16} /><Dot x={16} y={4} /></>,
  ray: <><path d="M4.4 15.6L17 3M12.4 3H17v4.6" /><Dot x={4} y={16} /><Dot x={9.6} y={10.4} /></>,
  hline: <><path d="M2.5 10h5.4M12.1 10h5.4" /><Dot x={10} y={10} /><path d="M5 5.5h10M5 14.5h10" className="ti-faint" /></>,
  vline: <><path d="M10 2.5v5.4M10 12.1v5.4" /><Dot x={10} y={10} /><path d="M5.5 5v10M14.5 5v10" className="ti-faint" /></>,
  channel: <><path d="M3 11.5l11-8 3 5-11 8z" className="ti-wash" stroke="none" /><path d="M3 11.5l11-8M6 16.5l11-8" /><Dot x={3} y={11.5} r={1.6} /><Dot x={14} y={3.5} r={1.6} /><Dot x={11.5} y={12.5} r={1.6} /></>,
  fib: <><rect x="3" y="8.2" width="14" height="3.6" className="ti-wash" stroke="none" /><path d="M3 3.5h14M3 16.5h14" /><path d="M3 8.2h14M3 11.8h14" className="ti-accent" /></>,
  fibext: <><path d="M3 16.5l4-8 2.6 4" /><path d="M11.5 12.5h5.5M11.5 8h5.5" className="ti-accent" /><path d="M11.5 3.5h5.5" /><Dot x={3} y={16.5} r={1.6} /></>,
  long: <><path d="M3.5 3.5h13v7h-13z" className="ti-gain" /><path d="M3.5 13h13v3.5h-13z" className="ti-faint" /><path d="M10 9V5.4M8.2 7L10 5.2 11.8 7" /></>,
  short: <><path d="M3.5 9.5h13v7h-13z" className="ti-loss" /><path d="M3.5 3.5h13V7h-13z" className="ti-faint" /><path d="M10 11v3.6M8.2 13l1.8 1.8 1.8-1.8" /></>,
  measure: <><path d="M3.2 12.6l9.4-9.4 4.2 4.2-9.4 9.4z" className="ti-wash" /><path d="M6 9.8l1.8 1.8M8.4 7.4l1.2 1.2M10.8 5l1.8 1.8" className="ti-accent" /></>,
  rect: <><rect x="4" y="5" width="12" height="10" rx="1.5" className="ti-wash" /><Dot x={4} y={5} r={1.7} /><Dot x={16} y={15} r={1.7} /></>,
  text: <><path d="M3.5 4h13v9H9l-3.5 3.2V13h-2z" className="ti-wash" /><path d="M6.8 7.2h6.4M6.8 9.9h3.8" className="ti-accent" /></>,
  alert: <><path d="M5 13.4c1-1 1.2-2.2 1.2-4.4a3.8 3.8 0 017.6 0c0 2.2.2 3.4 1.2 4.4z" className="ti-wash" /><path d="M8.6 16.2c.8.7 2 .7 2.8 0" className="ti-accent" /><Dot x={14.6} y={5} r={1.8} /></>,
  magnet: <><path d="M4.5 4v6.2a5.5 5.5 0 0011 0V4h-3.4v6.2a2.1 2.1 0 01-4.2 0V4z" className="ti-wash" /><path d="M4.5 7h3.4M12.1 7h3.4" className="ti-accent" /></>,
  style: <><path d="M10 3a7 7 0 100 14c1.3 0 1.7-.8 1.4-1.7-.4-1.2.3-2 1.5-2h1.5A2.7 2.7 0 0017 10.5 7.2 7.2 0 0010 3z" className="ti-wash" /><Dot x={7} y={8} r={1.2} /><Dot x={10.5} y={6.2} r={1.2} /><Dot x={13.6} y={8.6} r={1.2} /></>,
  undo: <path d="M7 4L3.5 7.5 7 11M4 7.5h7.5a4.5 4.5 0 010 9H8" />,
  redo: <path d="M13 4l3.5 3.5L13 11M16 7.5H8.5a4.5 4.5 0 000 9H12" />,
  show: <><path d="M2.5 10S5.2 5 10 5s7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5z" /><Dot x={10} y={10} r={2.2} /></>,
  hide: <path d="M2.5 10S5.2 5 10 5s7.5 5 7.5 5-2.7 5-7.5 5-7.5-5-7.5-5zM4 16.5L16 3.5" />,
  clear: <><path d="M8 16.5L3.6 12.1a1.3 1.3 0 010-1.8l6.2-6.2a1.3 1.3 0 011.8 0l4.3 4.3a1.3 1.3 0 010 1.8L9.6 16.5z" className="ti-wash" /><path d="M6.7 7.2l6.1 6.1" className="ti-accent" /><path d="M8 16.5h9" /></>,
}

export default function ToolIcon({ name, size = 20 }) {
  return (
    <svg
      viewBox="0 0 20 20"
      width={size}
      height={size}
      className="tool-icon"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {DRAWN[name]}
    </svg>
  )
}
