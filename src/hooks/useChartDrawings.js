import { useCallback, useEffect, useRef, useState } from 'react'
import { useSiweAuth } from '../context/SiweAuthContext'
import { readScoped, writeScoped } from '../utils/profileStorage'
import { drawingsName } from '../utils/chartLayoutStore'
import {
  createDrawing,
  normalizeDrawings,
  hitTest,
  timeAtLogical,
  barStep,
  magnetize,
  clicksFor,
  moveAnchor,
  positionPoints,
  HIT_TOLERANCE,
  DEFAULT_STYLE,
} from '../utils/chartDrawings'
import { barScale } from '../utils/chartScale'

/** Below this a press is a click, not a drag - a hand is never quite still. */
const DRAG_THRESHOLD = 3

/** A press this far from where it began is drawing the shape, not placing a point. */
const PLACE_THRESHOLD = 12

/** A fingertip covers what a cursor points at. */
const TOUCH_TOLERANCE = 16

const MAX_HISTORY = 60

/**
 * Drawings for one pool: state, interaction and storage.
 *
 * Stored per pool and per account, because a trend line means nothing on a
 * different pair. Guests keep theirs on the device; signing in scopes them to
 * the account, which is the same arrangement the watchlist and the board
 * filters use. Each chart layout has a set of its own.
 */
export function useChartDrawings(poolAddress, layoutId = null) {
  const { account } = useSiweAuth()
  const key = poolAddress ? drawingsName(poolAddress, layoutId) : null

  const [drawings, setDrawings] = useState([])
  const [tool, setTool] = useState(null)
  const [selectedId, setSelectedId] = useState(null)
  const [draft, setDraft] = useState(null)
  const [magnet, setMagnet] = useState(false)
  const [hidden, setHidden] = useState(false)

  // The set as it is right now, ahead of React's next render: several pointer
  // moves can land between two of those, and each has to build on the last.
  const current = useRef([])
  const history = useRef({ past: [], future: [] })
  const [depth, setDepth] = useState({ undo: 0, redo: 0 })
  const syncDepth = () =>
    setDepth({ undo: history.current.past.length, redo: history.current.future.length })

  /*
   * The style new drawings take, and the one the style menu edits when nothing
   * is selected. Selecting a drawing points the menu at that drawing instead,
   * so one control serves both "what will I draw" and "restyle this".
   */
  const [style, setStyle] = useState(DEFAULT_STYLE)

  // Guards the write-back, so the first render after a pair or account change
  // cannot persist the previous one's drawings into the new scope.
  const loadedFor = useRef(null)

  useEffect(() => {
    if (!key) return
    const scope = `${key}|${account || 'guest'}`
    current.current = normalizeDrawings(readScoped(key, account, null)?.items)
    history.current = { past: [], future: [] }
    syncDepth()
    setDrawings(current.current)
    setHidden(false)
    setSelectedId(null)
    setDraft(null)
    setTool(null)
    loadedFor.current = scope
  }, [key, account])

  const persist = useCallback(
    (items) => {
      if (!key || loadedFor.current !== `${key}|${account || 'guest'}`) return
      writeScoped(key, account, { items })
    },
    [key, account]
  )

  const put = useCallback(
    (next) => {
      current.current = next
      setDrawings(next)
      persist(next)
    },
    [persist]
  )

  /** Remember the set as it stands, so undo can come back to it. */
  const checkpoint = useCallback(() => {
    const { past } = history.current
    history.current = { past: [...past, current.current].slice(-MAX_HISTORY), future: [] }
    syncDepth()
  }, [])

  /*
   * `track: false` is for the moves inside one drag. The drag takes a single
   * checkpoint as it starts; one per pointer move would make undo crawl back
   * along the path the hand took.
   */
  const commit = useCallback(
    (updater, { track = true } = {}) => {
      if (track) checkpoint()
      put(typeof updater === 'function' ? updater(current.current) : updater)
    },
    [checkpoint, put]
  )

  const step = useCallback(
    (from, to) => {
      const stack = history.current[from]
      if (!stack.length) return
      history.current = {
        ...history.current,
        [from]: stack.slice(0, -1),
        [to]: [...history.current[to], current.current],
      }
      put(stack.at(-1))
      setSelectedId(null)
      setDraft(null)
      syncDepth()
    },
    [put]
  )
  const undo = useCallback(() => step('past', 'future'), [step])
  const redo = useCallback(() => step('future', 'past'), [step])

  const remove = useCallback(
    (id) => {
      commit((prev) => prev.filter((d) => d.id !== id))
      setSelectedId((cur) => (cur === id ? null : cur))
    },
    [commit]
  )

  /** A second one like it, a little later in time, and in hand to be moved. */
  const duplicate = useCallback(
    (id, seconds) => {
      const from = current.current.find((d) => d.id === id)
      if (!from) return
      const points = from.points.map((p) => ({ ...p, time: p.time + seconds }))
      const made = { ...createDrawing(from.tool, points, from), ...(from.text ? { text: from.text } : {}) }
      commit((prev) => [...prev, made])
      setSelectedId(made.id)
    },
    [commit]
  )

  const clearAll = useCallback(() => {
    commit([])
    setSelectedId(null)
    setDraft(null)
  }, [commit])

  /**
   * Apply a style change to the selection, or to the pen when nothing is held.
   *
   * Restyling the selection also moves the pen, so the next line drawn matches
   * the one just adjusted rather than reverting to whatever came before it.
   */
  const applyStyle = useCallback(
    (patch) => {
      setStyle((prev) => ({ ...prev, ...patch }))
      if (!selectedId) return
      // Back through the same check storage uses, so a level is only ever put
      // on something that has levels.
      commit((prev) => normalizeDrawings(prev.map((d) => (d.id === selectedId ? { ...d, ...patch } : d))))
    },
    [selectedId, commit]
  )

  /** The style the menu should show: the selection's, or the pen's. */
  const activeStyle = selectedId
    ? drawings.find((d) => d.id === selectedId) || style
    : style

  /*
   * Delete removes the selected drawing.
   *
   * Ignored while the reader is typing: this listens on the document, and a
   * chart open behind the search box must not eat a backspace meant for it.
   */
  useEffect(() => {
    if (!selectedId) return undefined

    const onKeyDown = (e) => {
      const el = document.activeElement
      const typing = el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
      if (typing) return

      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove(selectedId)
      }
      if (e.key === 'Escape') setSelectedId(null)
    }

    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [selectedId, remove])

  /** Undo and redo, by the keys everything else uses for them. */
  useEffect(() => {
    const onKeyDown = (e) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return
      const el = document.activeElement
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)) return
      const key = e.key.toLowerCase()
      const back = key === 'z' && !e.shiftKey
      const forward = (key === 'z' && e.shiftKey) || key === 'y'
      // Only taken when there is something to take it for.
      if (back && history.current.past.length) undo()
      else if (forward && history.current.future.length) redo()
      else return
      e.preventDefault()
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [undo, redo])

  /** Escape cancels a half-drawn shape and puts the pointer back. */
  useEffect(() => {
    if (!tool) return undefined
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return
      setDraft(null)
      setTool(null)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [tool])

  return {
    drawings,
    tool,
    setTool,
    style,
    activeStyle,
    applyStyle,
    magnet,
    setMagnet,
    selectedId,
    setSelectedId,
    draft,
    setDraft,
    commit,
    remove,
    duplicate,
    clearAll,
    checkpoint,
    undo,
    redo,
    canUndo: depth.undo > 0,
    canRedo: depth.redo > 0,
    hidden,
    setHidden,
    hasDrawings: drawings.length > 0,
  }
}

/**
 * Turn raw pointer events into drawing actions.
 *
 * Kept apart from the state above because it needs live access to the chart -
 * to convert pixels into a time and a price - which only exists once the chart
 * has been built. The caller wires it up when that happens and tears it down
 * when the chart goes.
 */
/**
 * The fractional bar position under a pixel.
 *
 * `coordinateToLogical` looks like the right call and is not: it rounds to the
 * nearest bar internally, so every anchor landed on a candle however carefully
 * it was placed - four clicks three pixels apart produced two distinct times.
 */
function logicalAtX(chart, x) {
  const ts = chart.timeScale()
  // Falls back to the rounded value rather than failing: a snapped anchor is
  // worse than a free one, but far better than no anchor at all.
  return barScale(ts)?.logicalAt(x) ?? ts.coordinateToLogical(x)
}

export function attachDrawingHandlers({ element, getContext, state, actions }) {
  let press = null
  // Where the press that placed the last anchor began, while it is still down.
  let placing = null

  const setPanning = (on) =>
    getContext()?.chart.applyOptions({ handleScroll: on, handleScale: on })

  const toPoint = (event) => {
    const ctx = getContext()
    if (!ctx) return null

    const rect = element.getBoundingClientRect()
    const x = event.clientX - rect.left
    const y = event.clientY - rect.top

    // Below the candles are the studies, which have scales of their own. A
    // price read off one of those would put the anchor somewhere unseen.
    if (y < 0 || y > ctx.paneHeight) return null

    const price = ctx.series.coordinateToPrice(y)
    const logical = logicalAtX(ctx.chart, x)
    if (price === null || !(price > 0) || logical === null) return null

    const candles = ctx.candles || []
    if (!candles.length) return null

    /*
     * Anchors land wherever the reader put them.
     *
     * They used to snap to the nearest candle, which made a line impossible to
     * place between two bars or past the last one - and on a daily chart that
     * is a whole day of slack. The time is interpolated from the fractional
     * bar position instead, and extrapolated beyond either end, so a drawing
     * can sit anywhere on the plane. The magnet below is how snapping comes
     * back, when it is wanted.
     */
    const free = { x, y, time: timeAtLogical(candles, logical), price }
    if (free.time === null) return null

    if (!state().magnet) return free

    const snapped = magnetize(candles, logical, price)
    return snapped ? { x, y, ...snapped } : free
  }

  /** Put down one anchor, and finish the shape if that was its last. */
  const place = (s, point) => {
    const points = [...(s.draft?.points || []), { time: point.time, price: point.price }]

    if (points.length < clicksFor(s.tool)) {
      actions.setDraft({ tool: s.tool, points, preview: null, ...s.style })
      return
    }

    let anchors = points
    if (s.tool === 'long' || s.tool === 'short') {
      // About a fifth of what is on screen: large enough to grab at any zoom.
      const { chart, candles } = getContext()
      const range = chart.timeScale().getVisibleLogicalRange()
      const bar = barStep(candles) || 3600
      anchors = positionPoints(s.tool, points[0], bar * (range ? (range.to - range.from) / 5 : 20))
    }

    const made = createDrawing(s.tool, anchors, s.style)
    actions.commit((prev) => [...prev, made])
    actions.setDraft(null)
    // One shape per selection, like every charting package: the reader goes
    // back to the pointer rather than drawing a second by accident.
    actions.setTool(null)
    // Left selected, so its handles are out and its note can be typed.
    actions.setSelectedId(made.id)
  }

  const onPointerDown = (event) => {
    if (event.button !== 0) return
    const ctx = getContext()
    const point = toPoint(event)
    if (!ctx || !point) return

    const s = state()

    // Placing a new shape.
    if (s.tool === 'alert') {
      actions.placeAlert(point.price)
      actions.setTool(null)
      event.preventDefault()
      return
    }

    if (s.tool) {

      /*
       * Only committed anchors accumulate here.
       *
       * The rubber-band point the pointer drags around lives in `preview`, not
       * in `points`. It was being written into `points` so that the renderer
       * could see it, and the next click then appended to that - so moving the
       * mouse between the two clicks of a trend line, which everyone does,
       * saved it with three anchors instead of two.
       */
      place(s, point)
      placing = { x: point.x, y: point.y }

      event.preventDefault()
      return
    }

    // Otherwise: select, and possibly begin a drag.
    const project = ctx.project()
    const tolerance = event.pointerType === 'touch' ? TOUCH_TOLERANCE : HIT_TOLERANCE
    const hit = s.hidden ? null : hitTest(s.drawings, point.x, point.y, project, tolerance)

    actions.setSelectedId(hit ? hit.drawing.id : null)

    if (hit) {
      press = {
        id: hit.drawing.id,
        handle: hit.handle,
        startX: point.x,
        startY: point.y,
        origin: hit.drawing,
        moved: false,
      }
      // Stop the chart panning under a drawing being dragged.
      event.preventDefault()
      event.stopPropagation()
      setPanning(false)
    }
  }

  const onPointerMove = (event) => {
    const s = state()

    // Rubber-band the shape being placed, without disturbing its anchors.
    if (s.tool && s.draft?.points?.length) {
      const point = toPoint(event)
      if (!point) return
      actions.setDraft({ ...s.draft, preview: { time: point.time, price: point.price } })
      return
    }

    if (!press) return

    const point = toPoint(event)
    if (!point) return

    if (!press.moved && Math.hypot(point.x - press.startX, point.y - press.startY) < DRAG_THRESHOLD) {
      return
    }
    if (!press.moved) actions.checkpoint()
    press.moved = true

    const ctx = getContext()
    const candles = ctx.candles || []
    const startPrice = ctx.series.coordinateToPrice(press.startY)
    const startLogical = logicalAtX(ctx.chart, press.startX)
    const startTime = timeAtLogical(candles, startLogical ?? 0)
    if (startPrice === null || startLogical === null || startTime === null) return

    /*
     * Moved by a time difference rather than a whole number of bars.
     *
     * Shifting by bar index snapped the whole shape to the grid on every drag,
     * so a line nudged a few pixels either jumped a full bar or did not move
     * at all. A time delta moves it by exactly what the hand did.
     */
    const timeDelta = point.time - startTime
    const priceDelta = point.price - startPrice

    const shiftTime = (time) => time + timeDelta

    /*
     * Read the press into locals before handing the updater to React.
     *
     * `press` is cleared on pointerup, and React runs a state updater when it
     * gets to it rather than when it is called - so a drag that ended in the
     * same tick had the updater dereferencing null and taking the whole page
     * down with it. The values it needs are copied out while they still exist.
     */
    const { id: pressId, handle, origin } = press

    actions.commit((prev) =>
      prev.map((d) => {
        if (d.id !== pressId) return d

        // A handle moves one anchor; the body moves all of them together.
        const points =
          handle === null
            ? origin.points.map((p) => ({ time: shiftTime(p.time), price: p.price + priceDelta }))
            : moveAnchor(origin, handle, { time: point.time, price: point.price })

        // A price is never zero or less, so a shape stops at the floor whole
        // rather than losing the anchors that went through it.
        return points.every((p) => p.price > 0) ? { ...d, points } : d
      }),
      { track: false }
    )
  }

  const endPress = (event) => {
    /*
     * Press, drag and let go draws a two-point shape in one movement.
     *
     * On a phone it is the only comfortable way: a tap says where a point went
     * once it is already there, a drag shows the line before it is let go.
     */
    if (placing) {
      const from = placing
      placing = null
      const s = state()
      const point = event?.type === 'pointerup' ? toPoint(event) : null
      if (s.draft && point && Math.hypot(point.x - from.x, point.y - from.y) > PLACE_THRESHOLD) {
        place(s, point)
      }
    }
    if (!press) return
    press = null
    setPanning(true)
  }

  // Stops the page scrolling away under a finger that is drawing.
  const onTouchMove = (event) => {
    if (press || placing) event.preventDefault()
  }

  /*
   * Both listeners capture, and the move one sits on the window.
   *
   * The chart library binds its own handlers to the same canvas for panning
   * and the crosshair, and they stop the event propagating - so a bubbling
   * `pointermove` listener never fired and a drag moved nothing at all, while
   * `pointerdown` worked because it was already capturing. On the window it
   * also keeps following a drag that leaves the chart, which is exactly when a
   * line is being stretched to the edge.
   */
  element.addEventListener('pointerdown', onPointerDown, true)
  element.addEventListener('touchmove', onTouchMove, { passive: false, capture: true })
  window.addEventListener('pointermove', onPointerMove, true)
  window.addEventListener('pointerup', endPress, true)
  window.addEventListener('pointercancel', endPress, true)

  return () => {
    element.removeEventListener('pointerdown', onPointerDown, true)
    element.removeEventListener('touchmove', onTouchMove, { capture: true })
    window.removeEventListener('pointermove', onPointerMove, true)
    window.removeEventListener('pointerup', endPress, true)
    window.removeEventListener('pointercancel', endPress, true)
    endPress()
  }
}
