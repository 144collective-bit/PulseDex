import { useState } from 'react'
import { Check, LayoutTemplate, Pencil, Plus, Trash2 } from 'lucide-react'
import { MAIN_LAYOUT_NAME, MAX_LAYOUT_NAME, STARTERS, describeSettings } from '../config/chartLayouts'
import { ToolMenu } from './ChartToolbar'

/** One saved layout: open it, rename it, or delete it after a second press. */
function LayoutRow({ layout, on, onSelect, onRename, onRemove }) {
  const [mode, setMode] = useState(null)
  const [text, setText] = useState(layout.name)

  if (mode === 'rename') {
    return (
      <form
        className="layout-form"
        onSubmit={(e) => {
          e.preventDefault()
          if (text.trim()) onRename(text)
          setMode(null)
        }}
      >
        <input
          autoFocus
          type="text"
          value={text}
          maxLength={MAX_LAYOUT_NAME}
          onChange={(e) => setText(e.target.value)}
          onFocus={(e) => e.target.select()}
          aria-label={`New name for ${layout.name}`}
        />
        <button type="submit" aria-label="Save name">
          <Check size={14} />
        </button>
      </form>
    )
  }

  if (mode === 'remove') {
    return (
      <div className="layout-confirm" role="alertdialog" aria-label={`Delete ${layout.name}?`}>
        <p>
          Delete <strong>{layout.name}</strong> and its drawings?
        </p>
        <button type="button" autoFocus onClick={() => setMode(null)}>
          Keep
        </button>
        <button type="button" className="is-danger" onClick={onRemove}>
          Delete
        </button>
      </div>
    )
  }

  return (
    <div className={`layout-row ${on ? 'is-on' : ''}`}>
      <button type="button" className="layout-pick" aria-pressed={on} onClick={onSelect}>
        <Check size={12} className={on ? '' : 'is-hidden'} />
        <span>
          {layout.name}
          <small>{describeSettings(layout.settings)}</small>
        </span>
      </button>
      {onRename && (
        <>
          <button
            type="button"
            className="layout-act"
            aria-label={`Rename ${layout.name}`}
            title="Rename"
            onClick={() => {
              setText(layout.name)
              setMode('rename')
            }}
          >
            <Pencil size={13} />
          </button>
          <button
            type="button"
            className="layout-act is-danger"
            aria-label={`Delete ${layout.name}`}
            title="Delete"
            onClick={() => setMode('remove')}
          >
            <Trash2 size={13} />
          </button>
        </>
      )}
    </div>
  )
}

/**
 * The reader's saved chart setups.
 *
 * `main` is the settings of the chart outside any layout, which is where the
 * reader's setup and drawings were before layouts existed.
 */
export default function ChartLayoutMenu({ layouts, activeId, main, actions }) {
  const [name, setName] = useState('')
  const [error, setError] = useState(null)

  const active = layouts.find((l) => l.id === activeId)
  const starters = STARTERS.filter((s) => !layouts.some((l) => l.starter === s.id))

  return (
    <ToolMenu
      label={
        <>
          <LayoutTemplate size={13} />
          <span className="chart-label-tight chart-layout-name">{active ? active.name : 'Layouts'}</span>
        </>
      }
      active={Boolean(active)}
      title={active ? `Chart layout: ${active.name}` : 'Chart layouts'}
      align="left"
      wide
    >
      {(close) => (
        <div className="layout-panel">
          <p className="cmp-group">Your layouts</p>
          <LayoutRow
            layout={{ name: MAIN_LAYOUT_NAME, settings: main }}
            on={!active}
            onSelect={() => {
              actions.select(null)
              close()
            }}
          />
          {layouts.map((l) => (
            <LayoutRow
              key={l.id}
              layout={l}
              on={l.id === activeId}
              onSelect={() => {
                actions.select(l.id)
                close()
              }}
              onRename={(next) => setError(actions.rename(l.id, next))}
              onRemove={() => setError(actions.remove(l.id))}
            />
          ))}

          {starters.length > 0 && <p className="cmp-group">Start from</p>}
          {starters.map((s) => (
            <div key={s.id} className="layout-row">
              <button
                type="button"
                className="layout-pick"
                onClick={() => {
                  const problem = actions.addStarter(s.id)
                  setError(problem)
                  if (!problem) close()
                }}
              >
                <Plus size={12} />
                <span>
                  {s.name}
                  <small>{s.blurb}</small>
                </span>
              </button>
            </div>
          ))}

          <p className="cmp-group">Save this chart as</p>
          <form
            className="layout-form"
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) {
                setError('Give it a name first.')
                return
              }
              const problem = actions.saveAs(name)
              setError(problem)
              if (problem) return
              setName('')
              close()
            }}
          >
            <input
              type="text"
              value={name}
              maxLength={MAX_LAYOUT_NAME}
              onChange={(e) => {
                setName(e.target.value)
                setError(null)
              }}
              placeholder="Layout name"
              aria-label="Name for the new layout"
            />
            <button type="submit" aria-label="Save as new layout">
              <Plus size={14} />
            </button>
          </form>
          {error && (
            <p className="layout-error" role="alert">
              {error}
            </p>
          )}
          <p className="cmp-note">Changes and drawings save to the open layout, in this browser.</p>
        </div>
      )}
    </ToolMenu>
  )
}
