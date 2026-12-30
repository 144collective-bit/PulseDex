import { useState } from 'react'
import { Eye, EyeOff, SlidersHorizontal, X } from 'lucide-react'
import { useDismissable } from '../../hooks/useDismissable'
import FloatingMenu from '../FloatingMenu'

/**
 * One study's readout: what it is, what it says, and what to do with it.
 *
 * The buttons lie over the end of the chip rather than after it. Making room
 * for them would shuffle every chip along as the pointer crossed the row.
 *
 * `children` is the study's settings, or nothing where it has none.
 */
export default function StudyChip({ study, hidden, note = null, onHide, onRemove, children }) {
  const { open, setOpen, wrapRef, buttonRef, floatRef } = useDismissable()
  // Its settings are open only while it is, so whatever closes one closes both.
  const [wantsSettings, setWantsSettings] = useState(false)
  const tuning = open && wantsSettings

  return (
    <div
      ref={wrapRef}
      className={`study-chip ${study.period ? 'is-average' : ''} ${open ? 'is-open' : ''} ${hidden ? 'is-hidden' : ''}`}
      style={{ '--ink': study.color }}
    >
      <button
        ref={buttonRef}
        type="button"
        className="study-read"
        aria-expanded={open}
        aria-label={`${study.label}${hidden ? ', hidden' : ''}. Show its controls`}
        onClick={() => {
          setWantsSettings(false)
          setOpen(!open)
        }}
      >
        <i aria-hidden="true" />
        <strong>{study.label}</strong>
        {note && <em>{note}</em>}
        {!hidden && study.state && (
          <small className={`is-${study.state.tone}`} style={study.state.color && { '--tone': study.state.color }}>{study.state.text}</small>
        )}
        {!hidden && study.values.map((v, i) => (
          <span key={i} className={v.minor ? 'is-minor' : ''}>
            {v.label && <em>{v.label}</em>}
            <b style={{ color: v.color }}>{v.text}</b>
          </span>
        ))}
      </button>

      <div className="study-acts">
        <button type="button" onClick={onHide} aria-label={`${hidden ? 'Show' : 'Hide'} ${study.label}`} title={hidden ? 'Show' : 'Hide'}>
          {hidden ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
        {children && (
          <button type="button" onClick={() => { setWantsSettings(!tuning); setOpen(true) }} aria-expanded={tuning} aria-label={`${study.label} settings`} title="Settings">
            <SlidersHorizontal size={13} />
          </button>
        )}
        <button type="button" onClick={onRemove} aria-label={`Remove ${study.label}`} title="Remove">
          <X size={14} />
        </button>
      </div>

      {tuning && (
        <FloatingMenu
          anchorRef={buttonRef}
          floatRef={floatRef}
          onDismiss={() => setWantsSettings(false)}
          className="chart-menu-panel study-settings"
          role="dialog"
          aria-label={`${study.label} settings`}
        >
          <p className="study-settings-title">{study.label}</p>
          {children}
        </FloatingMenu>
      )}
    </div>
  )
}
