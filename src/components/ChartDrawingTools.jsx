import { useEffect, useState } from 'react'
import { TOOLS, TOOL_GROUPS } from '../utils/chartDrawings'
import { useDismissable } from '../hooks/useDismissable'
import FloatingMenu from './FloatingMenu'
import ToolIcon from './chart/ToolIcons'
import { StyleMenu } from './chart/DrawingStyle'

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
        <ToolIcon name={shown} />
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
            return (
              <button
                key={id}
                type="button"
                role="menuitem"
                className={`cmp-item cmp-tool ${tool === id ? 'is-on' : ''}`}
                onClick={() => pick(id)}
              >
                <ToolIcon name={id} size={22} />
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
        <ToolIcon name="select" />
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
        <ToolIcon name="alert" />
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
        <ToolIcon name="magnet" />
      </button>

      <StyleMenu
        tool={selectedId ? style.tool : tool}
        style={style}
        onChange={onStyleChange}
        title={selectedId ? 'Style the selected drawing' : 'Style for new drawings'}
        heading={selectedId ? 'Selected drawing' : 'New drawings'}
        className="cdr-btn"
      >
        <ToolIcon name="style" />
      </StyleMenu>

      <span className="cdr-sep" aria-hidden="true" />

      <button
        type="button"
        className="cdr-btn"
        onClick={onUndo}
        disabled={!canUndo}
        title="Undo · Ctrl Z"
        aria-label="Undo drawing"
      >
        <ToolIcon name="undo" />
      </button>
      <button
        type="button"
        className="cdr-btn"
        onClick={onRedo}
        disabled={!canRedo}
        title="Redo · Ctrl Shift Z"
        aria-label="Redo drawing"
      >
        <ToolIcon name="redo" />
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
        <ToolIcon name={hidden ? 'hide' : 'show'} />
      </button>

      <button
        type="button"
        className="cdr-btn"
        onClick={onClearAll}
        disabled={!hasDrawings}
        title="Clear every drawing on this pair"
        aria-label="Clear all drawings"
      >
        <ToolIcon name="clear" />
      </button>
    </div>
  )
}
