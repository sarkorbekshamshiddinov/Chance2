# Chance Version 2 — connected core (live at /Chance2/v2/)

New design from the visualization core, connected to the proven
Supabase backend (project `denkrcmpwsleqvxkqoog`). Live:
https://sarkorbekshamshiddinov.github.io/Chance2/v2/
Chance2 root and `v1/` are untouched. The 003 SQL has been run and
the two-account test (discover / match / message) works.

## Files

- `index.html` — shell, Supabase JS CDN, cache-busted assets (`?v=4`)
- `style.css` — peach/cream/terracotta, Light / Warm cocoa / True black,
  liquid-glass bars, phone-first
- `app.js` — auth, 3-chapter registration, Swipe, Likes, Matches/Chats,
  Settings/Edit Profile, real Groups (Stage 1), Places minimum
- `places-data.js` — real Warsaw place photos (optimized, embedded
  as data URIs because GitHub snapshot push is UTF-8 only)
- `supabase-004-groups.sql` — **Stage 1 real Groups**: run once in
  Supabase SQL Editor after 003. Groups/members/messages/reports,
  RLS + grants, join/create/approve/send-place RPCs, realtime.
  Until it runs, Groups shows a setup banner + labelled examples.
- `supabase-003-v2-fields.sql` — **must be run once** in Supabase
  SQL Editor (after Phase 1 + grants + Phase 2). Expect
  "Success. No rows returned." Idempotent, deletes nothing.

## What the SQL adds

- `profiles.date_of_birth, gender, looking_for, intention, verified,
  studies_work` with checks (Man/Woman/Other, Men/Women/Others, 18+)
- `user_likes.like_message` — text sent with a like, delivered as the
  first chat message only on mutual match (trigger)
- `get_discover_profiles_v2` — feed shows only chosen looking-for
  groups, both ways; age/verified/interests filters; photos included;
  excludes swiped and blocked
- `get_likes_received` — Likes screen (RLS hides received likes, so
  this is a security-definer RPC; passes are never revealed)
- `delete_match` — Delete chat ends match + messages for both
  (open product question; change in SQL if decided otherwise)
- `likes_update_own` policy (pass → like back), grants re-asserted

Passes were already stored (`user_likes.is_like = false`), so no
passes table was needed.

## What works in the frontend

- Welcome → signup (email confirmation state) / login / forgot /
  password-recovery link handling, session listener
- Registration 3 chapters: Basics (name, birth date → derived age
  18+, I am, Looking for, city, 1 photo with drag/zoom crop in Swipe
  shape, no guide lines, upload to `profile-photos` bucket +
  `profile_photos` row + `avatar_url`), Looking for (intention,
  optional bio/studies-work), Interests. Nothing preselected.
- Existing accounts with missing new fields are sent through
  registration to choose explicitly before entering the feed.
- Swipe edge-to-edge, initials fallback (no stock faces, no broken
  image alt), tap left/right of centre changes picture, name tap
  opens profile, glass Pass/Text/Like, no like popup, Text = send
  with like, minimum filters (age, verified, interests). No distance
  filter — location is city text only, so distance would be fake.
- Likes (free): like back / pass, like-message shown, profile view
- Matches/Chats: deduplicated conversations, last message, realtime
  chat, send text, Delete chat / Block / Report spam flows
- Places: minimum 8 example Warsaw places with real photos, search
  finds the rest, Send to… a match (real message). Groups: example
  group cards with preview sheet, clearly labelled, no fake chat.
- Responsive desktop layout (wide shell, 4-column Places, centered
  Swipe/chat/settings); phone layout unchanged.
- Settings behind profile circle (Swipe has no logo; Filters is a
  separate glass button), Edit Profile, theme, show/hide in Swipe,
  log out, delete account data (`delete_my_account_data` RPC)
- Empty / loading / error states; if the 003 SQL has not run, the
  app still opens on the old schema with a clear setup banner instead
  of a blank crash

## Honest gaps / pending

- Voice messages: not in v2 yet (messages table is text-only; needs
  audio storage bucket + policies). Chat is text only for now.
- Groups are an empty state; Places are example data (labelled).
  Send place to group needs real groups first.
- Language: English only in v2 (v1 translations not ported yet).
- Verified badge displays `profiles.verified`; live-photo
  verification flow/provider is not built yet, so nobody can earn
  the badge in-app yet.
- Delete account wipes app data; deleting the auth user row itself
  still needs a server-side step (service role must never be in
  frontend code).
- Photo moderation, notifications, snooze duration choices: later.

## Test order when ready

1. `supabase-003-v2-fields.sql` already run in Supabase SQL Editor.
2. Live at `/Chance2/v2/` (Auth redirect `Chance2/**` covers it).
3. Account A: log in, complete new fields, check Swipe.
4. Account B (incognito): sign up, confirm email, register with
   looking-for that includes A, like A with a text.
5. A: Likes shows B + text, like back, match, text is first message,
   chat both ways, Delete/Block/Report checks.
