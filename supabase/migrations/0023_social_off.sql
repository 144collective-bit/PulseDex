/*
 * Close the chat and forum to readers.
 *
 * The social section is switched off in src/config/features.js, which hides
 * it in the browser and makes api/router.js refuse every chat and forum
 * endpoint. That still left the old way in: the browser reads messages and
 * posts straight from Supabase with the public key, so anybody holding that
 * key - it is in every page's bundle - could keep reading them.
 *
 * This drops the policies that granted that read. Row level security stays
 * on, and with no select policy a table answers every reader with no rows
 * rather than an error, so /api/health keeps passing and nothing in the app
 * breaks; it just has nothing to show. The service role, which the API uses,
 * is not subject to these policies and is unaffected.
 *
 * Kept on purpose: "anyone may read profiles". A name and a picture are what
 * the account settings page edits, and they are not chat or forum content.
 *
 * Nothing is deleted. Every row is still there.
 *
 * Run by hand. Safe to run twice, and safe on a database that has not had
 * migrations 0011-0022 yet - each table is checked before its policy is
 * touched. Run it again after 0011-0022 if those are run later: some of them
 * create a read policy of their own (rooms, claims, post reactions, link
 * previews) and would otherwise reopen it.
 *
 * To undo: re-run the `create policy ... for select` statements from 0001,
 * 0005, 0007, 0008, 0010, 0015, 0018 and 0020, and set `social: true` in
 * features.js.
 */

do $$
declare
  p record;
begin
  for p in
    select * from (values
      ('messages',          'anyone may read messages that are not removed'),
      ('message_reactions', 'anyone may read reactions'),
      ('posts',             'anyone may read posts that are not removed'),
      ('post_mentions',     'anyone may read post mentions'),
      ('post_reactions',    'anyone may read post reactions'),
      ('link_previews',     'anyone may read link previews'),
      ('follows',           'anyone may read follows'),
      ('rooms',             'anyone may read rooms'),
      ('room_gate_changes', 'anyone may read gate changes'),
      ('token_claims',      'anyone may read live claims')
    ) as t(tbl, policy)
  loop
    if to_regclass('public.' || p.tbl) is not null then
      execute format('drop policy if exists %I on public.%I', p.policy, p.tbl);
    end if;
  end loop;
end
$$;

-- Realtime reads through the same policies, so live chat stops with this
-- too. Tell PostgREST to forget anything it cached about them.
notify pgrst, 'reload schema';
