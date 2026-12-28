/**
 * How much has arrived on a panel since it was last open.
 *
 * Measured by time rather than by remembering which rows were seen. The board's
 * columns page as they scroll, so a set of addresses would call every older row
 * that "load more" brings in a new arrival; an older row is never later than
 * the newest one already seen.
 *
 * A feed is `{ key, times, shown }`: `times` for everything loaded, `shown`
 * for what the panel's filters let through. The mark moves on the first and the
 * count reads the second, so a tab never promises a row its panel is hiding.
 */

/**
 * Move the marks on. Returns the same object when nothing moved, so it can be
 * held in state without causing a render on every poll.
 *
 * A feed seen for the first time only sets its mark: opening the board is not
 * fifteen launches happening at once.
 */
export function advanceSeen(seen, feeds, activeId) {
  let next = seen
  for (const [id, feed] of Object.entries(feeds)) {
    if (!feed?.times?.length) continue
    const mark = seen[feed.key]
    if (mark !== undefined && id !== activeId) continue

    const newest = Math.max(...feed.times)
    if (mark === undefined || newest > mark) next = { ...next, [feed.key]: newest }
  }
  return next
}

/** Unseen arrivals per panel. Zero for the open one, by way of its mark. */
export function countUnseen(seen, feeds) {
  const counts = {}
  for (const [id, feed] of Object.entries(feeds)) {
    const mark = feed ? seen[feed.key] : undefined
    counts[id] = mark === undefined ? 0 : (feed.shown || []).filter((t) => t > mark).length
  }
  return counts
}

/** Two digits is all a tab has room for. */
export function formatUnseen(count) {
  return count > 99 ? '99+' : String(count)
}
