import { serviceClient, anonClient } from '../_lib/supabase.js'
import { FEATURES } from '../../src/config/features.js'
import { needsDatabase } from '../../src/utils/socialGate.js'
import { MESSAGE_FIELDS, NOTIFICATION_FIELDS, POST_FIELDS, PUBLIC_PROFILE_FIELDS, ROOM_FIELDS, CLAIM_FIELDS, FOLLOWER_FIELDS, FOLLOWEE_FIELDS, LINK_PREVIEW_FIELDS } from '../../src/config/queries.js'

/**
 * Does this deployment actually work?
 *
 * Every other check in this project stops at the seam between our code and a
 * service. Lint reads syntax, the suite runs pure functions, check:api imports
 * modules without calling them, and the build compiles the client. A select
 * string is text, so it is valid JavaScript whatever it says - the first thing
 * to disagree is Postgres, in production, in front of people. That has now
 * happened twice: an ambiguous embed took the chat down, and had been quietly
 * breaking the feed for a day before anybody looked.
 *
 * This runs the real query strings - imported from src/config/queries.js, not
 * copied - against the real database, and says which ones worked. A smoke test
 * then needs one request to know whether a deployment is sound.
 *
 * Deliberately readable by anyone. It reports whether our own queries parse,
 * which is a fact about our schema rather than about anybody's data, and no
 * row is ever returned: every query asks for a `head` count. The alternative,
 * putting it behind the moderator list, would mean the check that tells us the
 * site is broken is one CI cannot reach.
 */
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET')
    return res.status(405).json({ error: 'Method not allowed' })
  }

  const checks = []

  /*
   * Which commit this is.
   *
   * Here because of a specific failure. A rollback pins production, so every
   * deploy afterwards builds, goes green, reports itself ready - and never
   * takes the domain. The fix sat serving nobody for ten minutes while its own
   * deployment URL answered perfectly, which is what was checked.
   *
   * Reporting the commit turns "did this build work" into "is this what the
   * domain is serving", and those are not the same question. A smoke test can
   * compare it against the commit it expected and fail loudly when they
   * differ.
   */
  const commit = process.env.VERCEL_GIT_COMMIT_SHA || null

  /*
   * Configuration first, and reported rather than thrown.
   *
   * A deployment with no Supabase keys is misconfigured, not broken - the app
   * says "chat is not configured here" and works otherwise. Saying which it is
   * turns "the smoke test failed" into something actionable.
   */
  /*
   * Two clients, because two different questions are being asked.
   *
   * `reader` is whichever connection exists. The selects below are the part
   * that has actually broken in production - a column a migration never added,
   * an embed PostgREST cannot disambiguate - and none of that depends on which
   * key asks: a `profiles` embed with two paths to it fails identically for
   * the anon key and the service role.
   *
   * So a deployment holding only the anon key can still prove its schema. That
   * is what lets a Preview build verify a pull request against the real
   * database without being handed the production service role key, which would
   * give every branch full write access to live data before anybody reviewed
   * it.
   */
  const db = serviceClient()
  const reader = db || anonClient()

  /*
   * With the social section switched off nothing reads the database, and the
   * keys may be gone on purpose. That is the expected state, so it passes -
   * and says why, so a reader of the response is not left guessing.
   */
  if (needsDatabase(FEATURES) || reader) {
    checks.push({ name: 'supabase-configured', ok: Boolean(reader) })
  } else {
    checks.push({ name: 'supabase-configured', ok: true, note: 'not needed: the social section is off' })
  }
  checks.push({ name: 'session-secret', ok: (process.env.SESSION_SECRET || '').length >= 32 })

  if (reader) {
    /*
     * The queries themselves. `head: true` asks for a count and no rows, so
     * this exercises exactly the parsing and relationship resolution that
     * breaks, and returns nobody's messages while doing it.
     */
    checks.push(await query(reader, 'messages-select', 'messages', MESSAGE_FIELDS))
    checks.push(await query(reader, 'posts-select', 'posts', POST_FIELDS))
    checks.push(await query(reader, 'profiles-select', 'profiles', PUBLIC_PROFILE_FIELDS))
    checks.push(await query(reader, 'reactions-table', 'message_reactions', 'emoji'))
    checks.push(await query(reader, 'follows-table', 'follows', 'follower'))
    /*
     * The follow graph with the people attached, both directions.
     *
     * The bare column above proves the table exists and says nothing about
     * the half that actually breaks. `follows` reaches `profiles` twice, so
     * each of these names a foreign key constraint by string - and those names
     * were generated by 0008's inline `references` rather than written down.
     * 0019 verifies they exist when a human runs it; these two say so from the
     * deployment, which is the check CI can reach.
     *
     * Both, because they are different constraints: one could be renamed and
     * the other not, and then followers would load and following would not.
     */
    checks.push(await query(reader, 'followers-select', 'follows', FOLLOWER_FIELDS))
    checks.push(await query(reader, 'following-select', 'follows', FOLLOWEE_FIELDS))
    // Added by 0010. A deployment whose migration has not been run reports
    // this as failing instead of presenting as a feed that will not load.
    checks.push(await query(reader, 'mentions-table', 'post_mentions', 'address'))
    /*
     * Added by 0011. Both halves: the table, and the function that counts
     * against it. A function is the one thing here that can be absent while
     * every table it touches is present - `create or replace` on a deployment
     * whose migration has not been run leaves the app asking PostgREST for an
     * RPC that does not exist, which presents as a sidebar with no badges and
     * no reason why.
     */
    checks.push(await query(reader, 'room-reads-table', 'room_reads', 'room'))
    /*
     * The room list, which as of 0014 lives in the database rather than only
     * in src/config/rooms.js. Anon-readable, because both the sidebar's token
     * rooms and the token page read it straight from the browser.
     */
    checks.push(await query(reader, 'rooms-select', 'rooms', ROOM_FIELDS))
    /*
     * Dev claims. Anon-readable by policy, but only the live ones - so this
     * passing proves the table and the select, not that the policy is right.
     * What it does catch is the shape drifting, which is how the badge would
     * silently stop being drawn.
     */
    checks.push(await query(reader, 'claims-select', 'token_claims', CLAIM_FIELDS))
    /*
     * Added by 0020. The posts select above already covers the three image
     * columns, `edited_at`, `quote_id` and the reactions embed - it is the
     * same POST_FIELDS the feed uses, which is the point of this file. These
     * two are the tables that select does not reach.
     *
     * `link_previews` is anon-readable because the browser reads a cached
     * preview straight from it; `post_reactions` likewise, under the posts
     * they sit on.
     */
    checks.push(await query(reader, 'post-reactions-table', 'post_reactions', 'emoji'))
    checks.push(await query(reader, 'link-previews-select', 'link_previews', LINK_PREVIEW_FIELDS))
  }

  /*
   * The tables with no read policy at all, which only the service role can
   * reach. A failure here means moderation or the inbox is broken even though
   * everything a visitor can see still works.
   *
   * Absent rather than failed when there is no service role key. A Preview
   * deployment is not misconfigured for lacking one - it is deliberately
   * without it - and reporting that as a failure would make every preview red
   * and teach everybody to ignore the colour.
   */
  if (reader) {
    // The unread-count function, called the way the endpoint calls it. An
    // address nobody holds returns no rows, which is a pass: the question is
    // whether the function exists and its body still parses.
    const probe = await reader.rpc('unread_counts', { reader: '0x' + '0'.repeat(40) })
    checks.push(
      probe.error
        ? { name: 'unread-counts-fn', ok: false, error: probe.error.message }
        : { name: 'unread-counts-fn', ok: true }
    )
  }

  if (db) {
    /*
     * `note_room_message` is deliberately not probed here, unlike
     * `unread_counts` above.
     *
     * That one is a read and calling it costs nothing. This one writes - it
     * creates a room and bumps its count - and this endpoint is polled. A
     * probe would add a message to the Lounge's tally every time anybody
     * checked whether the site was up, which is a health check quietly
     * corrupting the thing it is reporting on. The `rooms` select above
     * proves the table and its shape; the function is exercised by posting.
     */

    checks.push(await query(db, 'blocked-table', 'blocked', 'address'))
    checks.push(await query(db, 'reports-table', 'post_reports', 'id'))
    /*
     * The whole select the inbox uses, not just a column from the table.
     * Checking `kind` alone proved the table existed and said nothing about
     * the embed beside it - which is the half that actually breaks.
     */
    checks.push(await query(db, 'notifications-select', 'notifications', NOTIFICATION_FIELDS))
    /*
     * Bookmarks, with the service role and only with it.
     *
     * The table has no read policy for any browser-facing role, so this check
     * belongs here rather than above - and it failing means the Saved tab is
     * broken while everything a visitor can see still works. Checked with the
     * service role is also the only way to check it at all: the anon key
     * reading this table correctly returns nothing whether the table is there
     * or not.
     */
    checks.push(await query(db, 'bookmarks-table', 'post_bookmarks', 'post_id'))

    /*
     * 0021's two tables, both private for the same reason as the ones above
     * and both checked here for the same reason: the anon key reading either
     * correctly returns nothing whether the table exists or not, so the
     * service role is the only thing that can tell the difference.
     *
     * A failure on `muted` means the mute control throws for everybody who
     * presses it. A failure on `moderation_log` means every moderator action
     * still works and none of them is being recorded - which is the quieter
     * and worse of the two, because nothing on screen would say so. That is
     * the whole reason it is probed rather than trusted.
     */
    checks.push(await query(db, 'muted-table', 'muted', 'address'))
    checks.push(await query(db, 'moderation-log-table', 'moderation_log', 'id, action'))

    /*
     * The hidden columns, read through `posts` rather than assumed.
     *
     * POST_FIELDS names them, so a deployment whose 0021 has not been run has
     * a feed that will not load at all - and this is what turns that into
     * "this column is missing" rather than a blank page with no reason given.
     * The same mechanism that was missing when the reply foreign key went
     * astray.
     */
    checks.push(await query(db, 'posts-hidden-columns', 'posts', 'id, hidden_at, hidden_by'))
  } else if (reader) {
    checks.push({ name: 'service-role', ok: true, note: 'absent: private tables not checked' })
  }

  const ok = checks.every((check) => check.ok)

  /*
   * 503 when something is wrong, so a smoke test can judge on the status code
   * alone and anything watching a URL notices without parsing a body.
   */
  return res.status(ok ? 200 : 503).json({ ok, commit, checks })
}

/**
 * Run one select and report whether the database accepted it.
 *
 * The error message is included, and that is a considered choice. These
 * failures name our own tables and columns - "more than one relationship was
 * found for 'messages' and 'profiles'" - which anyone holding the anon key can
 * discover anyway, and without it a red smoke test says only that something is
 * wrong. The message is what makes it a diagnosis.
 */
/**
 * Run one select and say whether the database accepted it.
 *
 * Not `head: true`, and that is the whole point of this function's shape. A
 * HEAD request gets a status and no body, so PostgREST's explanation of what
 * it disliked never arrives and supabase-js builds an error whose message is
 * the empty string. The result is a health check that reports a failure and
 * refuses to name it - which is exactly what happened the first time one of
 * these went red against a real database, and cost a deploy cycle to work
 * out. One row is a cheap price for an error that says something.
 *
 * `code`, `details` and `hint` come along for the same reason. PostgREST puts
 * the useful part in different fields depending on what went wrong: a missing
 * column is in `message`, an ambiguous embed is in `details`, and `hint`
 * often names the exact constraint to use.
 */
async function query(db, name, table, select) {
  const { error } = await db.from(table).select(select).limit(1)
  if (!error) return { name, ok: true }

  return {
    name,
    ok: false,
    // Never an empty string. A check that has failed always says something,
    // even if all it can say is that the error arrived empty.
    error: error.message || error.details || error.hint || 'no message',
    ...(error.code ? { code: error.code } : {}),
    ...(error.details ? { details: error.details } : {}),
    ...(error.hint ? { hint: error.hint } : {}),
  }
}
