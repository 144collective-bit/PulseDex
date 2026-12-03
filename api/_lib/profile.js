/**
 * Make sure this address has a profile row, without touching one that exists.
 *
 * Signing in does not create a profile; the first write does. Most tables
 * point at `profiles` with a foreign key - who read a room, who made a group,
 * who archived it, who revoked a claim - so any write on behalf of an account
 * that has only ever signed in is refused by the database for a reason the
 * person cannot see. Posting and claiming already did this inline. The
 * endpoints that did not were the ones a lurker or a new moderator reaches
 * first: unread counts never worked for anybody who had not yet posted.
 *
 * `ignoreDuplicates` inserts when absent and does nothing when present, so an
 * account that has chosen a handle cannot lose it here.
 *
 * @returns {Promise<boolean>} false when the row could not be ensured
 */
export async function ensureProfile(db, address) {
  const { error } = await db
    .from('profiles')
    .upsert({ address }, { onConflict: 'address', ignoreDuplicates: true })

  if (error) {
    console.error('profile: ensuring the row failed:', error.message)
    return false
  }
  return true
}
