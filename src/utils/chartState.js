/** The source has no history for this pool, as against not having answered. */
export const isNoHistory = (error) => Boolean(error?.noHistory)

/**
 * Where a share card's price history has got to.
 *
 * `waiting` while it is being asked for, and `lost` once every try was refused,
 * when `retry` asks again. A token that has no history is neither.
 *
 * @param {object[]} queries  Results from React Query.
 */
export function chartState(queries) {
  const refused = queries.filter((q) => q.isLoadingError && !isNoHistory(q.error))
  // A query that is switched off stays pending, and would be waited on for good.
  const waiting = queries.some((q) => q.isPending && q.fetchStatus !== 'idle')
  return { waiting, lost: !waiting && refused.length > 0, retry: () => refused.forEach((q) => q.refetch()) }
}
