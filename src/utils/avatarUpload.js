/**
 * Checking an uploaded picture, on the server.
 *
 * The browser already decodes, crops and re-encodes every image to a 256px
 * JPEG before it is sent - see src/utils/avatarImage.js. None of that is a
 * control. The endpoint is reachable with curl, so whatever arrives has to be
 * treated as bytes somebody chose rather than as the output of our own canvas.
 *
 * What is checked here is what can be checked without decoding an image:
 * the declared type, the real type from the file's first bytes, and the size.
 * Dimensions are not, because that needs an image library, and a decoder in a
 * serverless function is a large dependency and a large attack surface to add
 * for a limit the byte cap already makes moot.
 */

/**
 * The largest picture accepted, after decoding from base64.
 *
 * The browser produces 20-40KB at 256px, so this is several times what an
 * honest client sends - room for a different encoder without inviting someone
 * to fill a storage bucket a megabyte at a time.
 */
export const MAX_AVATAR_BYTES = 256 * 1024

/**
 * The largest banner accepted.
 *
 * Four times an avatar, because a banner legitimately is: it spans the page
 * where an avatar is 84 pixels across, and the same limit would force a
 * quality nobody would want behind their name.
 */
export const MAX_BANNER_BYTES = 1024 * 1024

/**
 * The largest image accepted on a post.
 *
 * Larger than a banner, because a post's image is the content rather than
 * decoration: it is fitted inside 1280 on the longest edge with the aspect
 * ratio kept (see fileToPostImage), and a screenshot of a chart at that size
 * is legitimately a few hundred kilobytes once the detail is in it. Two
 * megabytes is several times what the browser's own encode produces, which is
 * the same margin the avatar limit leaves - room for a different encoder
 * without inviting somebody to fill a bucket a megabyte at a time.
 */
export const MAX_POST_IMAGE_BYTES = 2 * 1024 * 1024

/**
 * The largest edge a stored post image may claim, which is what the
 * `image_w` / `image_h` checks in 0020 allow.
 *
 * The dimensions are sent by the browser alongside the bytes and are not
 * derived from them - decoding an image on the server to measure it means an
 * image library in a serverless function, which is a large dependency and a
 * large attack surface for two integers. So they are a claim, and the only
 * thing that rests on the claim is how much space the feed reserves before the
 * picture arrives: a wrong pair makes the layout jump, which is the same thing
 * that happens with no pair at all. Bounded so the claim cannot be absurd.
 */
export const MAX_POST_IMAGE_EDGE = 4096

/**
 * Are these usable dimensions for a post's image?
 *
 * Both present, both whole numbers, both inside the range the column allows.
 * 0020's `posts_image_shape` constraint requires all three of url, width and
 * height together or none, so a half-answer here has to be refused rather than
 * stored with a null beside it.
 *
 * @param {unknown} width
 * @param {unknown} height
 */
export function isPostImageSize(width, height) {
  const w = Number(width)
  const h = Number(height)
  return (
    Number.isInteger(w) &&
    Number.isInteger(h) &&
    w >= 1 &&
    h >= 1 &&
    w <= MAX_POST_IMAGE_EDGE &&
    h <= MAX_POST_IMAGE_EDGE
  )
}

/**
 * The first bytes of each format accepted, and what they really are.
 *
 * Checked because the declared type in a data URL is a claim by the sender.
 * A file announcing itself as image/png while holding something else would
 * otherwise be stored and served from our own domain under a name that says
 * it is a picture.
 */
const SIGNATURES = [
  { type: 'image/jpeg', ext: 'jpg', bytes: [0xff, 0xd8, 0xff] },
  { type: 'image/png', ext: 'png', bytes: [0x89, 0x50, 0x4e, 0x47] },
  { type: 'image/gif', ext: 'gif', bytes: [0x47, 0x49, 0x46, 0x38] },
  // WebP is RIFF....WEBP: the size sits between, so the tail is checked apart
  // from the head.
  { type: 'image/webp', ext: 'webp', bytes: [0x52, 0x49, 0x46, 0x46], at8: [0x57, 0x45, 0x42, 0x50] },
]

export const REJECTED_AVATAR = {
  notDataUrl: 'notDataUrl',
  tooLarge: 'tooLarge',
  unsupported: 'unsupported',
  mismatch: 'mismatch',
}

const startsWith = (bytes, expected, offset = 0) =>
  expected.every((b, i) => bytes[offset + i] === b)

/**
 * Turn a data URL into bytes worth storing, or say why not.
 *
 * The size limit is a parameter rather than the constant it used to be,
 * because a banner is legitimately several times an avatar and one number
 * cannot serve both without being wrong for one of them.
 *
 * @param {unknown} dataUrl
 * @param {number} [maxBytes]
 * @returns {{ ok: true, bytes: Uint8Array, type: string, ext: string }
 *          | { ok: false, reason: string }}
 */
export function decodeAvatar(dataUrl, maxBytes = MAX_AVATAR_BYTES) {
  if (typeof dataUrl !== 'string') return { ok: false, reason: REJECTED_AVATAR.notDataUrl }

  const match = /^data:(image\/[a-z+]+);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim())
  if (!match) return { ok: false, reason: REJECTED_AVATAR.notDataUrl }

  const [, declared, encoded] = match

  /*
   * Size is checked from the encoded length before decoding, not after.
   * Base64 is four characters per three bytes, so the size is known without
   * allocating anything - which matters when the point of the check is to
   * refuse something too big to want in memory.
   */
  const approxBytes = Math.floor((encoded.length * 3) / 4)
  if (approxBytes > maxBytes) return { ok: false, reason: REJECTED_AVATAR.tooLarge }

  let bytes
  try {
    bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
  } catch {
    return { ok: false, reason: REJECTED_AVATAR.notDataUrl }
  }

  if (bytes.length > maxBytes) return { ok: false, reason: REJECTED_AVATAR.tooLarge }

  const signature = SIGNATURES.find(
    (s) => startsWith(bytes, s.bytes) && (!s.at8 || startsWith(bytes, s.at8, 8)),
  )
  if (!signature) return { ok: false, reason: REJECTED_AVATAR.unsupported }

  // The bytes win over the label. A file claiming to be a PNG while being
  // something else is refused rather than quietly stored as what it is.
  if (signature.type !== declared) return { ok: false, reason: REJECTED_AVATAR.mismatch }

  return { ok: true, bytes, type: signature.type, ext: signature.ext }
}

/**
 * Is this URL an image this account uploaded to the post-image bucket?
 *
 * The check the publish path applies to an image URL that arrived in a
 * request body. It used to ask only for https and a path segment named after
 * the bucket, on the argument that nothing but our own upload endpoint could
 * produce a URL of that shape. Anybody can: `https://elsewhere.example/
 * post-images/x.jpg` is that shape, and accepting it let a post carry an image
 * hosted wherever its author liked - which hands that host the IP address of
 * every reader who scrolls past, and lets the picture be swapped after the
 * post is up.
 *
 * So the origin is checked, against the Supabase project this deployment is
 * itself configured with. That differs between production, preview and local,
 * which is fine: the handler only ever runs in one of them and compares with
 * its own. With no project configured nothing passes, because there is then
 * no upload this could have come from.
 *
 * And the folder is checked against the poster's own address, which is where
 * the upload endpoint put it. Without that, one account could attach another
 * account's uploaded picture to its own post.
 *
 * @param {unknown} value the URL from the request
 * @param {{ supabaseUrl?: string, bucket: string, address: string }} expected
 * @returns {boolean}
 */
export function isOwnStoredImageUrl(value, { supabaseUrl, bucket, address } = {}) {
  if (typeof value !== 'string' || value.length > 500) return false
  if (typeof supabaseUrl !== 'string' || !bucket || typeof address !== 'string' || !address) {
    return false
  }

  let url
  let home
  try {
    url = new URL(value)
    home = new URL(supabaseUrl)
  } catch {
    return false
  }

  if (url.protocol !== 'https:' || url.origin !== home.origin) return false
  if (url.username || url.password || url.search || url.hash) return false

  const prefix = `/storage/v1/object/public/${bucket}/${address.toLowerCase()}/`
  if (!url.pathname.startsWith(prefix)) return false

  // One file name and nothing else: no further folders, no dot segments that
  // survived parsing as encoded text.
  return /^[A-Za-z0-9._-]+$/.test(url.pathname.slice(prefix.length))
}
