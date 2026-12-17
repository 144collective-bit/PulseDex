import { describe, it, expect } from 'vitest'
import { decodeAvatar, REJECTED_AVATAR, MAX_AVATAR_BYTES, MAX_POST_IMAGE_EDGE, isPostImageSize, isOwnStoredImageUrl } from './avatarUpload'

/*
 * Checking an uploaded picture.
 *
 * The browser resizes and re-encodes before sending, and none of that is a
 * control - the endpoint takes a POST from anywhere. These are the checks that
 * hold when the sender is curl rather than our own canvas.
 */

const toDataUrl = (type, bytes) => {
  const binary = String.fromCharCode(...bytes)
  return `data:${type};base64,${btoa(binary)}`
}

const JPEG = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const GIF = [0x47, 0x49, 0x46, 0x38, 0x39, 0x61]
const WEBP = [0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50]

describe('decodeAvatar', () => {
  it('accepts each format the profile editor can produce', () => {
    expect(decodeAvatar(toDataUrl('image/jpeg', JPEG))).toMatchObject({ ok: true, ext: 'jpg' })
    expect(decodeAvatar(toDataUrl('image/png', PNG))).toMatchObject({ ok: true, ext: 'png' })
    expect(decodeAvatar(toDataUrl('image/gif', GIF))).toMatchObject({ ok: true, ext: 'gif' })
    expect(decodeAvatar(toDataUrl('image/webp', WEBP))).toMatchObject({ ok: true, ext: 'webp' })
  })

  it('refuses a file whose bytes disagree with its label', () => {
    /*
     * The check that matters most. Without it, something announcing itself as
     * image/png while holding anything else would be stored and then served
     * from our own domain under a name saying it is a picture.
     */
    const lying = toDataUrl('image/png', JPEG)
    expect(decodeAvatar(lying)).toEqual({ ok: false, reason: REJECTED_AVATAR.mismatch })
  })

  it('refuses bytes that are not an image at all', () => {
    const html = [0x3c, 0x21, 0x44, 0x4f, 0x43, 0x54, 0x59, 0x50, 0x45] // <!DOCTYPE
    expect(decodeAvatar(toDataUrl('image/png', html))).toEqual({
      ok: false,
      reason: REJECTED_AVATAR.unsupported,
    })
  })

  it('refuses anything that is not a base64 image data URL', () => {
    for (const value of [
      undefined,
      null,
      42,
      '',
      'https://example.com/pic.png',
      'data:text/html;base64,PHNjcmlwdD4=',
      'data:image/png,notbase64',
    ]) {
      expect(decodeAvatar(value)).toEqual({ ok: false, reason: REJECTED_AVATAR.notDataUrl })
    }
  })

  it('refuses a picture past the size cap', () => {
    // Checked from the encoded length before decoding, so an oversized upload
    // is refused without being allocated.
    const huge = 'A'.repeat(Math.ceil((MAX_AVATAR_BYTES + 1024) * 4 / 3))
    expect(decodeAvatar(`data:image/jpeg;base64,${huge}`)).toEqual({
      ok: false,
      reason: REJECTED_AVATAR.tooLarge,
    })
  })

  it('returns the bytes it decoded, not the string it was given', () => {
    const result = decodeAvatar(toDataUrl('image/jpeg', JPEG))
    expect(result.ok).toBe(true)
    expect(Array.from(result.bytes)).toEqual(JPEG)
  })
})

/*
 * The dimensions a post's image claims.
 *
 * They are a claim and not a measurement: measuring would mean decoding the
 * image on the server, which is an image library in a serverless function -
 * a large dependency and a large attack surface for two integers. What rests
 * on the claim is only how much space the feed reserves before the picture
 * arrives, so a wrong pair makes the layout jump, which is what happens with
 * no pair at all. Bounded so it cannot be absurd, and refused outright when
 * half-answered, because 0020's posts_image_shape constraint wants all three
 * of url, width and height or none of them.
 */
describe('isPostImageSize', () => {
  it('accepts an ordinary pair', () => {
    expect(isPostImageSize(1280, 720)).toBe(true)
    expect(isPostImageSize(1, 1)).toBe(true)
    expect(isPostImageSize(MAX_POST_IMAGE_EDGE, MAX_POST_IMAGE_EDGE)).toBe(true)
  })

  it('accepts numbers that arrived as strings, since JSON is loose', () => {
    expect(isPostImageSize('800', '600')).toBe(true)
  })

  it('refuses a half-answer', () => {
    expect(isPostImageSize(1280, null)).toBe(false)
    expect(isPostImageSize(null, 720)).toBe(false)
    expect(isPostImageSize(undefined, undefined)).toBe(false)
  })

  it('refuses anything past the column check', () => {
    expect(isPostImageSize(MAX_POST_IMAGE_EDGE + 1, 100)).toBe(false)
    expect(isPostImageSize(100, MAX_POST_IMAGE_EDGE + 1)).toBe(false)
  })

  it('refuses zero, negatives and fractions', () => {
    expect(isPostImageSize(0, 100)).toBe(false)
    expect(isPostImageSize(100, 0)).toBe(false)
    expect(isPostImageSize(-10, 10)).toBe(false)
    expect(isPostImageSize(10.5, 10)).toBe(false)
  })

  it('refuses anything that is not a number at all', () => {
    expect(isPostImageSize('wide', 'tall')).toBe(false)
    expect(isPostImageSize({}, [])).toBe(false)
    expect(isPostImageSize(NaN, NaN)).toBe(false)
    expect(isPostImageSize(Infinity, 100)).toBe(false)
  })
})

/*
 * The check on an image URL that arrives in a post. The one it replaced asked
 * only for https and a path segment named after the bucket, which any host can
 * serve - and an image hotlinked from elsewhere tells that host who read the
 * post.
 */
describe('isOwnStoredImageUrl', () => {
  const ME = '0x' + 'a'.repeat(40)
  const expected = { supabaseUrl: 'https://proj.supabase.co', bucket: 'post-images', address: ME }
  const mine = `https://proj.supabase.co/storage/v1/object/public/post-images/${ME}/1700000000000-ab12cd.jpg`

  it('accepts what the upload endpoint returns', () => {
    expect(isOwnStoredImageUrl(mine, expected)).toBe(true)
  })

  it('refuses the same path on somebody else’s host', () => {
    expect(isOwnStoredImageUrl('https://evil.example/post-images/x.jpg', expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace('proj.supabase.co', 'evil.example'), expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace('proj.', 'proj.supabase.co.evil.'), expected)).toBe(false)
  })

  it('refuses another account’s folder and another bucket', () => {
    expect(isOwnStoredImageUrl(mine.replace(ME, '0x' + 'b'.repeat(40)), expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace('post-images', 'avatars'), expected)).toBe(false)
  })

  it('refuses anything but one plain file name under that folder', () => {
    expect(isOwnStoredImageUrl(mine.replace('/1700', '/sub/1700'), expected)).toBe(false)
    expect(isOwnStoredImageUrl(`${mine}?x=1`, expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace(`${ME}/`, `${ME}/..%2F`), expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace('https:', 'http:'), expected)).toBe(false)
    expect(isOwnStoredImageUrl(mine.replace('https://', 'https://u:p@'), expected)).toBe(false)
  })

  it('refuses everything when the deployment has no project configured', () => {
    expect(isOwnStoredImageUrl(mine, { ...expected, supabaseUrl: undefined })).toBe(false)
    expect(isOwnStoredImageUrl(mine, { ...expected, supabaseUrl: 'not a url' })).toBe(false)
    expect(isOwnStoredImageUrl(mine)).toBe(false)
  })

  it('refuses every shape that is not a URL', () => {
    for (const value of [null, undefined, '', 7, {}, 'javascript:alert(1)', 'x'.repeat(600)]) {
      expect(isOwnStoredImageUrl(value, expected)).toBe(false)
    }
  })
})
