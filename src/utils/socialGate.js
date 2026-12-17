/**
 * Which API routes belong to the social section.
 *
 * Switching the section off in features.js hides it in the browser, and that
 * alone would leave every endpoint behind it answering anybody who calls it
 * directly - a message could still be posted with curl. The router asks this
 * before dispatching, so the flag closes the server as well as the page.
 *
 * The profile routes that the account settings page writes through - name,
 * bio, picture, banner - are not in the list on purpose, and those stay.
 * `profile/first-seen` is: it only feeds the public profile page.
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
