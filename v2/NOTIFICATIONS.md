# Chance notifications — setup (Stage 11, ?v=27)

## What already works after ?v=27 + SQL017
- **In-app toasts** (realtime): new match, new message, group message,
  someone liked you, group join request (admins), request approved.
  Respects Settings → Notifications toggles (Matches/Groups/Likes).
  Never for your own actions, never for the chat/group you have open,
  duplicates dropped by event id. Tap a toast to go there.
- **Dot badges**: Groups / Matches bottom bar, My groups, Chats, Likes
  subtabs (dot only, no numbers — founder rule).
- **Browser notifications**: Settings → Notifications → **Enable
  notifications** asks permission explicitly (never on page load).
  When permission is granted and the tab is hidden, realtime events
  also show a system notification via the service worker.
- **PWA**: `manifest.webmanifest` + peach heart-infinity icons
  (192/512) + `sw.js` (network-first, offline fallback, push handler,
  notification click focuses/opens Chance).

## Web Push (closed-app notifications) — founder setup, ~15 min
Push needs a VAPID key pair and a server sender. Nothing secret is in
the repo; do these steps once:

1. **Run SQL017** (`supabase-017-notifications-push.sql`) in the
   Supabase SQL Editor. Expect Success.
2. **Generate VAPID keys** on your computer:
   `npx web-push generate-vapid-keys`
3. **Public key** → paste into `push-config.js`
   (`vapidPublicKey: "B..."`). The public key is safe to publish.
   Commit/push (or ask Muse) so ?v=27 picks it up.
4. **Private key + secrets** → Supabase Dashboard → Edge Functions →
   Secrets (or CLI `supabase secrets set …`):
   - `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`
   - `VAPID_SUBJECT` = `mailto:your@email`
   - `CHANCE_PUSH_SECRET` = a long random string you invent
   Never paste the private key into chat, frontend, or GitHub.
5. **Deploy the sender**: `supabase/functions/send-push/index.ts`
   (Dashboard → Edge Functions → Deploy, or
   `supabase functions deploy send-push`). It reads
   `push_subscriptions` with the service role, respects
   `notify_matches/groups/likes`, deletes dead endpoints (404/410).
6. **Trigger it**: Database → Webhooks (or pg_net triggers) on
   `matches` INSERT, `messages` INSERT, `group_messages` INSERT,
   `user_likes` INSERT/UPDATE, `group_members` INSERT/UPDATE →
   POST to the function with header `x-chance-push-secret` and a
   small mapping payload `{user_id, category, title, body, url, tag}`.
   Keep bodies generic ("New message on chance.") — no message text
   in push payloads.

Until steps 2–5 are done the app is honest: Settings says
"Browser allowed. Push setup is finishing." and in-app + browser
notifications still work. No fake "push on".

## iPhone / iOS note
Safari only allows Web Push for **installed** web apps (iOS 16.4+):
Share → Add to Home Screen, open Chance from the home screen, then
Settings → Notifications → Enable notifications. In a normal Safari
tab the app shows this note instead of a broken button.

## Privacy rules
- Permission is explicit, per device; disabling removes the
  subscription row and unsubscribes the browser.
- Push payloads: title/body/url/tag only, generic text, no chat
  content, no exact location.
- Subscription endpoint/keys are visible only to their owner (RLS)
  and the service-role sender.
