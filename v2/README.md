# Chance Version 2 — connected core (live at /Chance2/v2/)

New design from the visualization core, connected to the proven
Supabase backend (project `denkrcmpwsleqvxkqoog`). Live:
https://sarkorbekshamshiddinov.github.io/Chance2/v2/
Chance2 root and `v1/` are untouched. SQL 003, 004 and 005 have been run;
the two-account test (discover / match / message) and real Groups
create/join/chat test work.

## Files

- `index.html` — shell, DM Sans / DM Serif Display, Supabase JS CDN,
  cache-busted assets (`?v=7`)
- `style.css` — peach/cream/terracotta, Light / Warm cocoa / True
  black, liquid-glass bars, phone-first + desktop layout
- `app.js` — auth, 3-chapter registration, Swipe, Likes,
  Matches/Chats, Settings/Edit Profile, real Groups, Places 175
- `places-data.js` — exact 175-place visualization catalogue
  metadata, lazy-loaded only when Places/picker/chat place needs it
- `places-photos-<kind>.js` — real Warsaw photos split by kind,
  lazy-loaded per displayed section (WebP data URIs, UTF-8 push)
- `supabase-003-v2-fields.sql` — profile fields, text-with-like,
  looking-for feed, Likes RPC, delete-match RPC. Already run.
- `supabase-004-groups.sql` — real Groups tables/RLS/RPCs/realtime.
  Already run.

## What works

- Welcome, signup (email confirmation state), login, forgot,
  password recovery; token refresh never wipes typing.
- Registration 3 chapters: Basics (name, dd/mm/yyyy birth date,
  derived age 18+, I am Man/Woman/Other, Looking for
  Men/Women/Others, city, 1 photo with cover-fit drag/zoom crop in
  Swipe shape, no guide lines), Looking for (7 intentions),
  Interests. Nothing preselected; Continue unlocks when complete.
  Completing the account is only in Settings, Edit Profile.
- Swipe edge-to-edge, no logo, Warsaw pill left, Filters and profile
  circle separate glass buttons, tap left/right of centre changes
  picture, name tap profile, glass Pass/Text/Like, no like popup,
  Text rides with the like only. Minimum filters: age (nothing
  preselected), verified, interests. No fake distance.
- Likes free: square pictures, picture tap changes, name tap
  profile, text-with-like, Pass / Like back.
- Chats: deduplicated conversations, last-message preview and time,
  unread dot, realtime, date separators, pinned composer with
  Date place only behind +, long-press message menu,
  Delete chat / Block / Report spam with details and block-too.
- Groups Explore / My groups / Places. Explore search and date
  panel; My groups Approve/Decline, requests, hidden, ended.
  New group: name, 9 purposes, event date/time, duration
  1/2/3 hours or All evening, where (area only), max-people
  stepper, Open/Private, Create unlocks when complete. Group chat
  realtime, info/members, admin remove member, Leave/Delete/Hide/
  Report, long-press actions, Date place only behind +.
- Places: exact 175 visualization places (Coffee/Football/Shopping
  20, Computer gaming 15, ten sections of 10), minimum 8 picks,
  search finds the rest, Kind/Vibe/Budget zł/Distance/When/How long
  filters with no numbers, Save and Saved list, real-photo detail,
  separate Send to chooser (Matches and My groups, explicit
  recipient and Send), sending stays in Places, shared place card
  in chat opens the same detail.
- Settings behind profile circle: right-side panel, equal rows
  Edit Profile / Language / Theme / Notifications / Feedback /
  Account Settings. Language (English/Polski/O'zbekcha/Русский/Українська),
  Theme Light/Cocoa/Black and notification toggles (Matches/Groups/
  Likes, device-saved, push later) work in-panel. Feedback form
  (category/message/optional contact) needs SQL013. Account Settings:
  Login email (own session email, only you see it) + Change password
  (current-password re-authentication, strength meter, optional sign out
  other devices; no SQL). Snooze only (no show/hide switch), Snooze 1 day/3 days/1 week/1 month (SQL013;
  chats/groups remain, wake anytime), Blocked people + Unblock,
  Log out and Delete account separated.
- Empty / loading / error states; no developer SQL text in the UI.

## Honest visualization gaps (next stages)

- Voice messages work in Matches and Groups (SQL008+009 run, confirmed 2026-12-24)
  in Supabase before sending works; before that the mic records
  and honestly says voice is not switched on yet.
- first-time hints, live-photo verification, push notifications,
  music/lifestyle completion, ambient edge-colour blend, book
  transitions, and distance/location derivation are not built yet.
- Feedback + snooze need SQL013 run in Supabase; before that they
  honestly say setup is finishing.
- Delete chat deletes match and messages for both people (open
  product decision).
- Delete account wipes app data; deleting the auth user row needs
  a server-side step. Moderation admin built in ?v=28; needs SQL018 run + founder admin bootstrap (MODERATION.md) before the Admin row appears.

## Test order

1. Open the v2 link in a fresh tab, phone and computer incognito.
2. Log in with both test accounts; check Swipe/Filters/Likes/Chats.
3. Groups: create Open and Private, request/approve/decline, group
   chat both ways, send a place to a match and a group.
4. Screenshot anything ugly or broken, with the button tapped.
