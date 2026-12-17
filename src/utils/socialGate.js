/**
 * Which API routes belong to the social section.
 *
 * Switching the section off in features.js hides it in the browser, and that
 * alone would leave every endpoint behind it answering anybody who calls it
 * directly - a message could still be posted with curl. The router asks this
 * before dispatching, so the flag closes the server as well as the page.
 *
 * The profile routes are in the list too. A name, picture, bio and links
 * were only ever published to the server so that chat could show them; the
 * account settings page keeps them on the device either way, so with nowhere
 * to show them there is nothing left to publish.
 */
export const SOCIAL_ROUTES = Object.freeze([
  'chat/block',
  'chat/messages',
  'chat/reactions',
  'chat/reads',
  'follows',
  'links/preview',
  'me/affinity',
  'me/limits',
  'moderation/hide',
  'moderation/log',
  'mutes',
  'notifications',
  'posts',
  'posts/bookmarks',
  'posts/image',
  'posts/reactions',
  'posts/report',
  'profile',
  'profile/avatar',
  'profile/banner',
  'profile/first-seen',
  'rooms/groups',
  'token/claim',
])

/**
 * Is this route switched off?
 *
 * @param {string|null} key a route key as `routeKey` returns it
 * @param {{ social?: boolean }} features the feature flags
 * @returns {boolean}
 */
export function isRouteOff(key, features) {
  if (!key) return false
  if (features?.social) return false
  return SOCIAL_ROUTES.includes(key)
}

/**
 * Does this deployment need a database at all?
 *
 * Only the social section reads or writes one. With it switched off,
 * Supabase can be unconfigured on purpose, and /api/health has to report
 * that as the expected state rather than as a broken deployment - otherwise
 * the smoke test after every deploy goes red and teaches everybody to ignore
 * it.
 *
 * @param {{ social?: boolean }} features the feature flags
 * @returns {boolean}
 */
export function needsDatabase(features) {
  return Boolean(features?.social)
}
