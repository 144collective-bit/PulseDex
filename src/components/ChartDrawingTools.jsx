import { useEffect, useState } from 'react'
import {
  MousePointer2,
  TrendingUp,
  MoveUpRight,
  Minus,
  Columns3,
  SeparatorVertical,
  AlignJustify,
  ChartNoAxesGantt,
  Ruler,
  Square,
  Type,
  CirclePlus,
  CircleMinus,
  Bell,
  Undo2,
  Redo2,
  Eye,
  EyeOff,
  Eraser,
  Palette,
  Magnet,
  Check,
} from 'lucide-react'
import {
  TOOLS, TOOL_GROUPS, DRAWING_COLORS, LINE_WIDTHS, LINE_STYLES, FIB_LEVELS, isFib,
} from '../utils/chartDrawings'
import { useDismissable } from '../hooks/useDismissable'
import FloatingMenu from './FloatingMenu'

const TOOL_ICONS = {
  trend: TrendingUp,
  ray: MoveUpRight,
  hline: Minus,
  channel: Columns3,
  vline: SeparatorVertical,
  fib: AlignJustify,
  fibext: ChartNoAxesGantt,
  measure: Ruler,
  rect: Square,
  text: Type,
  long: CirclePlus,
  short: CircleMinus,
}

const spec = (id) => TOOLS.find((t) => t.id === id)

/**
 * One family of tools behind one button.
 *
 * Twelve tools down a rail is taller than the chart beside it. The button
 * wears the icon of whichever was used last, so the group says what it holds.
 */
function ToolGroup({ group, tool, onToolChange }) {
  const { open, setOpen, toggle, close, wrapRef, buttonRef, floatRef } = useDismissable()
  const [last, setLast] = useState(group.tools[0])
  const active = group.tools.includes(tool)
  const shown = active ? tool : last
  const Icon = TOOL_ICONS[shown]
  const single = group.tools.length === 1

  const pick = (id) => {
    setLast(id)
    setOpen(false)
    onToolChange(tool === id ? null : id)
  }

  return (
    <div className="cdr-group" ref={wrapRef}>
      <button
        ref={buttonRef}
        type="button"
        className={`cdr-btn ${active ? 'active' : ''}`}
        onClick={() => (single ? pick(shown) : toggle())}
        title={single ? `${group.label} · ${spec(shown).key.toUpperCase()}` : group.label}
        aria-label={group.label}
        aria-pressed={single ? active : undefined}
        aria-haspopup={single ? undefined : 'menu'}
        aria-expanded={single ? undefined : open}
      >
        <Icon size={15} />
        {!single && <span className="cdr-more" aria-hidden="true" />}
      </button>
      {open && (
        <FloatingMenu
          anchorRef={buttonRef}
          floatRef={floatRef}
          align="left"
          onDismiss={close}
          className="chart-menu-panel is-wide"
          role="menu"
          aria-label={group.label}
        >
          <p className="cmp-group">{group.label}</p>
          {group.tools.map((id) => {
            const t = spec(id)
            const ItemIcon = TOOL_ICONS[id]
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={`cmp-item cmp-tool ${tool === id ? 'is-on' : ''}`}
                onClick={() => pick(id)}
              >
                <ItemIcon size={15} />
                <span>
                  {t.label}
                  <small>{t.hint}</small>
                </span>
                <kbd>{t.key.toUpperCase()}</kbd>
              </button>
            )
          })}
        </FloatingMenu>
      )}
    </div>
  )
}

/** A short line drawn in the given style, so the menu shows rather than tells. */
function StylePreview({ color, width, lineStyle }) {
  const dash = LINE_STYLES.find((l) => l.id === lineStyle)?.dash
  return (
    <svg viewBox="0 0 34 8" className="cdr-preview" aria-hidden="true">
      <line
        x1="1"
        y1="4"
        x2="33"
        y2="4"
        stroke={color}
        strokeWidth={width}
        strokeDasharray={dash ? dash.join(' ') : undefined}
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * The drawing rail beside the chart.
 *
 * Vertical and on the left, where every charting package puts it - the muscle
 * memory is worth more than the novelty of moving it.
 *
 * Colour used to sit here as six permanent swatches. It has moved into a style
 * menu with the width and the dash pattern, because a rail is for choosing
 * what to do and a menu is for how it should look - and because that menu can
 * now edit the selected drawing as well as set the pen, which a row of
 * swatches could not.
 */
export default function ChartDrawingTools({
  tool,
  onToolChange,
  style,
  onStyleChange,
  magnet,
  onToggleMagnet,
  selectedId,
  onClearAll,
  hasDrawings,
  hidden,
  onToggleHidden,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) {
  const styleMenu = useDismissable()

  /*
   * Single-key shortcuts, the way every charting package has them.
   *
   * Ignored while typing, so the search box and the swap inputs keep their
   * letters, and ignored with a modifier held, so browser shortcuts still work.
   */
  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return

      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return

      const key = event.key.toLowerCase()
      const match = TOOLS.find((t) => t.key === key)

      if (match) {
        event.preventDefault()
        onToolChange(tool === match.id ? null : match.id)
      } else if (key === 'v') {
        event.preventDefault()
        onToolChange(null)
      } else if (key === 'a') {
        event.preventDefault()
        onToolChange(tool === 'alert' ? null : 'alert')
      } else if (key === 'm') {
        event.preventDefault()
        onToggleMagnet()
      }
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [tool, onToolChange, onToggleMagnet])

  return (
    <div
      className="chart-draw-rail"
      role="toolbar"
      aria-label="Drawing tools"
      aria-orientation="vertical"
    >
      <button
        type="button"
        className={`cdr-btn ${tool === null ? 'active' : ''}`}
        onClick={() => onToolChange(null)}
        title="Select and move · V"
        aria-label="Select"
        aria-pressed={tool === null}
      >
        <MousePointer2 size={14} />
      </button>

      <span className="cdr-sep" aria-hidden="true" />

      {TOOL_GROUPS.map((group) => (
        <ToolGroup key={group.id} group={group} tool={tool} onToolChange={onToolChange} />
      ))}

      <button
        type="button"
        className={`cdr-btn ${tool === 'alert' ? 'active' : ''}`}
        onClick={() => onToolChange(tool === 'alert' ? null : 'alert')}
        title="Price alert · A — click the price to be told about"
        aria-label="Place a price alert"
        aria-pressed={tool === 'alert'}
      >
        <Bell size={14} />
      </button>

      <span className="cdr-sep" aria-hidden="true" />

      <button
        type="button"
        className={`cdr-btn ${magnet ? 'active' : ''}`}
        onClick={onToggleMagnet}
        title={
          magnet
            ? 'Magnet on · M — anchors snap to the nearest open, high, low or close'
            : 'Magnet off · M — anchors land anywhere'
        }
        aria-label="Magnet"
        aria-pressed={magnet}
      >
        <Magnet size={14} />
      </button>

      <div className="cdr-style" ref={styleMenu.wrapRef}>
        <button
          ref={styleMenu.buttonRef}
          type="button"
          className={`cdr-btn ${styleMenu.open ? 'active' : ''}`}
          onClick={styleMenu.toggle}
          title={selectedId ? 'Style the selected drawing' : 'Style for new drawings'}
          aria-label="Line style"
          aria-haspopup="dialog"
          aria-expanded={styleMenu.open}
        >
          <Palette size={14} />
          <span className="cdr-style-dot" style={{ background: style.color }} aria-hidden="true" />
        </button>

        {styleMenu.open && (
          <FloatingMenu
            anchorRef={styleMenu.buttonRef}
            floatRef={styleMenu.floatRef}
            align="left"
            onDismiss={styleMenu.close}
            className="cdr-style-menu"
            role="dialog"
            aria-label="Line style"
          >
            <p className="cdr-menu-head">
              {selectedId ? 'Selected drawing' : 'New drawings'}
              <StylePreview {...style} />
            </p>

            <p className="cmp-group">Colour</p>
            <div className="cdr-swatches">
              {DRAWING_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={`cdr-swatch ${style.color === c ? 'active' : ''}`}
                  style={{ background: c }}
                  onClick={() => onStyleChange({ color: c })}
                  aria-label={`Colour ${c}`}
                  aria-pressed={style.color === c}
                />
              ))}
            </div>

            <p className="cmp-group">Weight</p>
            <div className="cdr-widths">
              {LINE_WIDTHS.map((w) => (
                <button
                  key={w}
                  type="button"
                  className={`cdr-width ${style.width === w ? 'active' : ''}`}
                  onClick={() => onStyleChange({ width: w })}
                  aria-label={`Line weight ${w}`}
                  aria-pressed={style.width === w}
                >
                  <span style={{ height: `${w}px`, background: style.color }} />
                </button>
              ))}
            </div>

            {isFib(selectedId ? style.tool : tool) && (
              <>
                <p className="cmp-group">Levels</p>
                <div className="cdr-levels">
                  {FIB_LEVELS.map(({ level, color }) => {
                    const on = style.levels.includes(level)
                    return (
                      <button
                        key={level}
                        type="button"
                        aria-pressed={on}
                        // The last one stays: with none there is no drawing.
                        disabled={on && style.levels.length === 1}
                        style={{ '--level': color }}
                        onClick={() =>
                          onStyleChange({
                            levels: on ? style.levels.filter((l) => l !== level) : [...style.levels, level],
                          })
                        }
                      >
                        {level}
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            <p className="cmp-group">Pattern</p>
            {LINE_STYLES.map((l) => (
              <button
                key={l.id}
                type="button"
                role="menuitemradio"
                aria-checked={style.lineStyle === l.id}
                className={`cmp-item ${style.lineStyle === l.id ? 'is-on' : ''}`}
                onClick={() => onStyleChange({ lineStyle: l.id })}
              >
                <Check size={11} className={style.lineStyle === l.id ? '' : 'is-hidden'} />
                <StylePreview color={style.color} width={style.width} lineStyle={l.id} />
                <span>{l.label}</span>
              </button>
            ))}
          </FloatingMenu>
        )}
      </div>

      <span className="cdr-sep" aria-hidden="true" />

      <button
        type="button"
        className="cdr-btn"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo · Ctrl Z"
        aria-label="Undo drawing"
      >
        <Undo2 size={14} />
      </button>
      <button
        type="button"
        className="cdr-btn"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo · Ctrl Shift Z"
        aria-label="Redo drawing"
      >
        <Redo2 size={14} />
      </button>
      <button
        type="button"
        className={`cdr-btn ${hidden ? 'active' : ''}`}
        onClick={onToggleHidden}
        disabled={!hasDrawings}
        title={hidden ? 'Show drawings' : 'Hide drawings'}
        aria-label={hidden ? 'Show drawings' : 'Hide drawings'}
        aria-pressed={hidden}
      >
        {hidden ? <EyeOff size={14} /> : <Eye size={14} />}
      </button>

      <button
        type="button"
        className="cdr-btn"
        onClick={onClearAll}
        disabled={!hasDrawings}
        title="Clear every drawing on this pair"
        aria-label="Clear all drawings"
      >
        <Eraser size={14} />
      </button>

    </div>
  )
}
