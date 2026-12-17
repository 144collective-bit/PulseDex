/**
 * Which API routes belong to the social section.
 *
 * Switching the section off in features.js hides it in the browser, and that
 * alone would leave every endpoint behind it answering anybody who calls it
 * directly - a message could still be posted with curl. The router asks this
 * before dispatching, so the flag closes the server as well as the page.
 *
 * Profile routes are not in the list on purpose. The account settings page
 * still writes a name and a picture through them, and those stay.
 */
export const SOCIAL_ROUTES = Object.freeze([
  'chat/block',
  'chat/messages',
  'chat/reactions',
  'follows',
  'notifications',
  'posts',
  'posts/report',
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
