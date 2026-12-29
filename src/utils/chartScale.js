/**
 * Between bar positions and pixels, exactly as the chart itself does it.
 *
 * The library converts whole bars only - a fraction comes back as 0 - so this
 * is its own sum, worked from the range it reports. That range runs between the
 * centres of a first and a last bar while the plot runs half a bar past each,
 * which is what the halves are for: stretching one across the other instead put
 * everything up to half a candle out, one way on the left and the other on the
 * right.
 */
export function barScale(timeScale) {
  const range = timeScale?.getVisibleLogicalRange()
  const width = timeScale?.width()
  if (!range || !(width > 0) || !(range.to >= range.from)) return null
  const spacing = width / (range.to - range.from + 1)
  return {
    range,
    width,
    spacing,
    xAt: (logical) => (logical - range.from + 0.5) * spacing - 1,
    logicalAt: (x) => (x + 1) / spacing + range.from - 0.5,
  }
}
