/**
 * A wash between two levels of a study, across the width of its pane.
 *
 * What makes an RSI readable at a glance is seeing the line leave the band, and
 * two ruled lines alone do not say which side of them is the inside.
 */
export function createBandPrimitive(top, bottom, color) {
  let series = null
  const renderer = {
    draw(target) {
      target.useMediaCoordinateSpace(({ context, mediaSize }) => {
        const y1 = series?.priceToCoordinate(top) ?? null
        const y2 = series?.priceToCoordinate(bottom) ?? null
        if (y1 === null || y2 === null) return
        context.fillStyle = color
        context.fillRect(0, y1, mediaSize.width, y2 - y1)
      })
    },
  }
  const views = [{ renderer: () => renderer, zOrder: () => 'bottom' }]
  return {
    attached: (param) => { series = param.series },
    detached: () => { series = null },
    paneViews: () => views,
    updateAllViews: () => {},
  }
}
