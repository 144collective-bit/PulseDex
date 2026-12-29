/**
 * The layer that paints drawings onto the price pane.
 *
 * lightweight-charts has no drawing tools - that is the paid product - but it
 * does expose series primitives, which is the supported way to render over a
 * pane with correct time and price coordinates. This is that: one primitive
 * holding every drawing, rather than one per drawing, because each primitive
 * costs a pane view and a renderer and they would all be drawing into the same
 * canvas anyway.
 *
 * State arrives through a mutable ref rather than a constructor argument. The
 * chart outlives any single React render, and rebuilding the primitive on
 * every state change would detach and reattach the layer several times a
 * second while a line is being dragged.
 */

import { hitTest, isFib, logicalAtTime } from '../../utils/chartDrawings'
import { barScale } from '../../utils/chartScale'
import { GAIN, LOSS, paintDrawing } from './drawingPaint'

/** How long the light that greets a new drawing takes to cross it. */
const BEAT_MS = 620

/** Above this many levels the scale would be all tags and no figures. */
const MAX_TAGS = 12

/**
 * Where a stored anchor sits on screen right now.
 *
 * Goes through logical coordinates rather than `timeToCoordinate`, which only
 * answers for times that exist in the loaded data and returns null otherwise -
 * so a trend line anchored off the left edge would vanish as soon as it
 * scrolled out of range, instead of continuing off the side of the chart the
 * way a drawing should. Logical coordinates extrapolate, so the line keeps
 * going and only its visible part is drawn.
 */
export function makeProjector({ chart, series, candles }) {
  const bars = barScale(chart.timeScale())

  return (point) => {
    const logical = logicalAtTime(candles, point.time)
    if (logical === null || !bars) return null
    const y = series.priceToCoordinate(point.price)
    return y === null ? null : { x: bars.xAt(logical), y }
  }
}

/**
 * The series as a drawing sees it: always in price.
 *
 * The scale can be showing market cap, which is the price times the supply.
 * Drawings are stored as prices regardless, so a line drawn on one is in the
 * right place on the other, and still is after tokens are burned.
 */
export function priceView(series, scale = 1) {
  return {
    priceToCoordinate: (price) => series.priceToCoordinate(price * scale),
    coordinateToPrice: (y) => {
      const v = series.coordinateToPrice(y)
      return v === null ? null : v / scale
    },
  }
}

/**
 * A primitive rendering every drawing on the pane.
 *
 * `stateRef.current` carries `{ drawings, draft, selectedId, candles }`; the
 * owner mutates it and calls `requestUpdate()`.
 */
export function createDrawingPrimitive(stateRef) {
  let chart = null
  let series = null
  let requestUpdate = null
  let hovered = null
  let beat = null
  /** Where figures were last painted, as [x, y, width, height]. */
  let covered = []

  /** How far along the light is on this drawing, asking for the next frame if so. */
  const beatOf = (id) => {
    if (beat?.id !== id) return null
    const t = (performance.now() - beat.from) / BEAT_MS
    if (t >= 1) {
      beat = null
      return null
    }
    requestAnimationFrame(() => requestUpdate?.())
    return t
  }

  const renderer = {
    draw(target) {
      // Media coordinate space: CSS pixels, matching what the hit-testing and
      // the mouse handlers work in. The bitmap space would need every
      // coordinate scaled by device pixel ratio for no gain here.
      target.useMediaCoordinateSpace((scope) => {
        const state = stateRef.current
        if (!chart || !series || !state) return

        // `context`, not `ctx` - the rendering scope names it in full, and
        // destructuring the wrong key yields undefined rather than an error,
        // so the layer silently drew nothing at all.
        const { context: ctx, mediaSize } = scope
        const view = priceView(series, state.scale)
        const project = makeProjector({ chart, series: view, candles: state.candles })
        covered = []
        const env = {
          cover: (...box) => covered.push(box),
          yAt: (price) => view.priceToCoordinate(price),
          // Labels are given prices and print what the scale counts.
          format: (price) => state.format(price * state.scale),
          candles: state.candles,
          formatVolume: state.formatVolume,
          // Cards stay under the readouts, which would print through them.
          top: Math.min(state.clearTop?.() ?? 46, mediaSize.height * 0.45),
        }

        // The one in hand goes last, so its card is over its neighbours.
        const order = state.hidden ? [] : [...state.drawings].sort(
          (a, b) => (a.id === state.selectedId) - (b.id === state.selectedId)
        )
        for (const d of order) {
          const pts = d.points.map(project)
          if (pts.some((p) => !p)) continue
          const mode = d.id === state.selectedId ? 'selected' : d.id === hovered ? 'hover' : 'rest'
          paintDrawing(ctx, d, pts, mediaSize, mode, env, beatOf(d.id))
        }

        /*
         * The one under construction, dashed so it reads as provisional.
         *
         * Its anchors and the point under the pointer are joined only here,
         * for drawing - the draft itself keeps them apart so a click can never
         * mistake the preview for a placed anchor.
         */
        const draft = state.draft
        if (draft?.points?.length) {
          const live = draft.preview ? [...draft.points, draft.preview] : draft.points
          const pts = live.map(project)
          if (!pts.some((p) => !p)) {
            paintDrawing(ctx, { ...draft, points: live }, pts, mediaSize, 'ghost', env)
          }
        }
      })
    },
  }

  const paneView = {
    renderer: () => renderer,
    zOrder: () => 'top',
  }

  /** A tag on the price or time scale, in the drawing's own colour. */
  const tag = (text, color, coordinate) => ({
    text: () => text,
    textColor: () => '#04121a',
    backColor: () => color,
    coordinate: () => coordinate ?? -100,
    visible: () => coordinate !== null,
    tickVisible: () => false,
  })

  const visibleDrawings = () => {
    const state = stateRef.current
    return !chart || !series || !state || state.hidden ? [] : state.drawings
  }

  return {
    attached(param) {
      chart = param.chart
      series = param.series
      requestUpdate = param.requestUpdate
    },
    /** Whether a point is under a card or a tag, near enough to touch one. */
    covers: (x, y) => covered.some(([l, t, w, h]) => x > l - 7 && x < l + w + 7 && y > t - 7 && y < t + h + 7),
    detached() {
      chart = null
      series = null
      requestUpdate = null
    },
    paneViews: () => [paneView],

    /** Price levels are always tagged; anything else while it is selected. */
    priceAxisViews: () => {
      const { scale, selectedId, format } = stateRef.current
      const marks = visibleDrawings().flatMap((d) => {
        // In the colour the line has where it meets the scale.
        if (d.tool === 'hline') return [[d.points[0].price, d.color2 || d.color]]
        if (d.id !== selectedId || d.tool === 'vline' || d.tool === 'text') return []
        if (d.tool === 'long' || d.tool === 'short') {
          return d.points.map((p, i) => [p.price, ['#e2e8f0', GAIN, LOSS][i]])
        }
        if (isFib(d.tool) || d.tool === 'measure') return d.points.map((p) => [p.price, '#e2e8f0'])
        return d.points.slice(0, 2).map((p, i) => [p.price, (i && d.color2) || d.color])
      })
      return marks
        .slice(-MAX_TAGS)
        .map(([price, color]) => tag(format(price * scale), color, series.priceToCoordinate(price * scale)))
    },
    timeAxisViews: () => {
      const drawings = visibleDrawings().filter((d) => d.tool === 'vline')
      if (!drawings.length) return []
      const project = makeProjector({
        chart, series: priceView(series, stateRef.current.scale), candles: stateRef.current.candles,
      })
      return drawings.slice(-MAX_TAGS).map((d) =>
        tag(stateRef.current.formatTime(Math.round(d.points[0].time)), d.color2 || d.color, project(d.points[0])?.x ?? null)
      )
    },

    /** Lights the drawing under the pointer, and says it can be picked up. */
    hitTest(x, y) {
      const state = stateRef.current
      const project = makeProjector({ chart, series: priceView(series, state.scale), candles: state.candles })
      const hit = state.busy ? null : hitTest(visibleDrawings(), x, y, project)
      this.hover(hit?.drawing.id ?? null)
      return hit && {
        cursorStyle: hit.handle === null ? 'pointer' : 'grab', externalId: hit.drawing.id, zOrder: 'top',
      }
    },
    hover(id) {
      if (hovered === id) return
      hovered = id
      requestUpdate?.()
    },

    updateAllViews: () => {},
    /** Called by the owner when the drawing state changes. */
    refresh: () => requestUpdate?.(),
    /** Run the light once along a drawing that has just been placed. */
    greet(id) {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
      beat = { id, from: performance.now() }
      requestUpdate?.()
    },
  }
}
