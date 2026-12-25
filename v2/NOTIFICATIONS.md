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

How it works once set up: Supabase **Database Webhooks** POST the
changed row to the `send-push` Edge Function. The function derives
the recipients, category and generic title/body/url/tag itself
server-side (message recipient = the other match participant, group
message = joined members except the sender, join request = group
admins, approved = the requester, like = the liked person, match =
both people). It respects per-device `notify_matches/groups/likes`
prefs and blocks, deletes dead subscriptions (404/410), and never
puts message text, like text or names in a push payload. You do
**not** write any payload mapping in the webhook — leave the
default payload exactly as Supabase sends it.

Do the steps in this order. Dashboard steps are first; a CLI
alternative follows where one exists.

### 1. Run SQL017
Run `supabase-017-notifications-push.sql` in the Supabase SQL
Editor. Expect **Success**. (Creates `push_subscriptions`.)

### 2. Generate the VAPID key pair (on your own computer)
```sh
npx web-push generate-vapid-keys
```
It prints a **Public Key** and a **Private Key**.
- Public key → paste into `push-config.js`
  (`vapidPublicKey: "B..."`), commit/push so the app picks it up.
  The public key is safe to publish.
- Private key → only into Supabase Edge Function secrets (step 4).
  Never paste it into chat, the frontend, or GitHub.
- The public key in `push-config.js` and the `VAPID_PUBLIC_KEY`
  secret must be the **same** key, or subscriptions will fail.
- Rotating VAPID keys later breaks existing subscriptions: every
  user must turn notifications off/on again. Generate once, keep.

### 3. Invent the shared secret
The function only accepts requests carrying this secret, because
Database Webhooks send no user login token (see step 5). Generate
a long random value locally and keep it in your password manager:
```sh
openssl rand -hex 32
```
The same value goes in two places: the `CHANCE_PUSH_SECRET` Edge
Function secret (step 4) and the `x-chance-push-secret` header of
every webhook (step 6). Never put it in the repo, frontend or chat.

### 4. Add the Edge Function secrets
**Dashboard:** Supabase Dashboard → your project → **Edge
Functions → Secrets** (Manage secrets) → add each of these:
- `VAPID_PUBLIC_KEY` = the public key from step 2
- `VAPID_PRIVATE_KEY` = the private key from step 2
- `VAPID_SUBJECT` = `mailto:your@email` (your real contact email)
- `CHANCE_PUSH_SECRET` = the random value from step 3

Do **not** add `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` —
Supabase provides those to Edge Functions automatically.

**CLI alternative:** put the four lines above in a file **outside**
the repo (so it can never be committed), e.g. `~/push-secrets.env`:
```
VAPID_PUBLIC_KEY=B...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:your@email
CHANCE_PUSH_SECRET=...
```
then:
```sh
supabase link --project-ref <project-ref>
supabase secrets set --env-file ~/push-secrets.env
```
`<project-ref>` is the ref in your Dashboard URL
(`supabase.com/dashboard/project/<project-ref>`). Delete
`~/push-secrets.env` afterwards, or keep it only in your password
manager. Do not type secret values directly on the command line —
they would stay in your shell history.

### 5. Deploy `send-push` with JWT verification OFF
**Dashboard:** **Edge Functions → Deploy a new function** → name it
exactly `send-push` → paste the whole contents of
`supabase/functions/send-push/index.ts` → Deploy. Then open the
function's **Settings** and turn **Verify JWT / Enforce JWT
verification OFF** (if the toggle is shown during creation, choose
off there).

**CLI alternative** (from the folder containing `supabase/`):
```sh
supabase functions deploy send-push --no-verify-jwt
```
Use `--no-verify-jwt` on **every** CLI deploy of this function, or
the deploy turns JWT verification back on.

Why off: a Database Webhook is not a logged-in user, so it sends
no user JWT; with verification on, Supabase rejects every webhook
with 401 before the function code runs. The function is still
protected — it rejects every request that does not carry the exact
`x-chance-push-secret` header from step 3. (This is only for
`send-push`; `delete-account` keeps JWT verification ON.)

Your function URL is:
`https://<project-ref>.supabase.co/functions/v1/send-push`

### 6. Create the five Database Webhooks
**Dashboard only** (the CLI cannot create Database Webhooks; do
not hand-write pg_net SQL for this — it would need the secret
stored in the database). **Database → Webhooks → Create a new
webhook**, once per row of this table:

| Webhook name | Table | Events |
|---|---|---|
| `chance-push-matches` | `matches` | INSERT |
| `chance-push-messages` | `messages` | INSERT |
| `chance-push-group-messages` | `group_messages` | INSERT |
| `chance-push-likes` | `user_likes` | INSERT, UPDATE |
| `chance-push-group-members` | `group_members` | INSERT, UPDATE |

For every webhook, set exactly:
- **Type:** HTTP Request, **Method:** POST
- **URL:** `https://<project-ref>.supabase.co/functions/v1/send-push`
- **HTTP Headers:** add
  - `Content-Type` = `application/json`
  - `x-chance-push-secret` = the value from step 3
- **No** `Authorization` header, and **no custom payload** — the
  default Supabase payload (`{type, table, record, old_record}`)
  is what the function parses.

UPDATE is enabled for likes/group members so pass→like and
requested→joined transitions notify; the function ignores every
other update (declines, role changes, unlikes) with a quiet 200.

### 7. Turn push on for a device, then test
1. Open Chance, Settings → Notifications → **Enable
   notifications**, allow permission. This saves a
   `push_subscriptions` row for that device. (iPhone: installed
   PWA only — see the iOS note below.)
2. **Direct test** (sends one generic push to your own devices).
   Get your user UUID from Dashboard → Authentication → Users.
   The secret is read without echoing it; nothing secret is typed
   into this file or left in shell history:
   ```sh
   read -s CHANCE_PUSH_SECRET; export CHANCE_PUSH_SECRET
   curl -s -X POST \
     "https://<project-ref>.supabase.co/functions/v1/send-push" \
     -H "Content-Type: application/json" \
     -H "x-chance-push-secret: $CHANCE_PUSH_SECRET" \
     -d '{"user_id":"<your-user-uuid>","category":"matches","event":"message"}'
   ```
   Expect `{"ok":true,"event":"message","recipients":1,"sent":1,...}`
   and a "New message" notification. `sent:0, skipped:1` means the
   Matches toggle is off for that device; `sent:0, skipped:0`
   means no subscription row yet (step 7.1 not done, or the public
   key in `push-config.js` does not match the secret).
   The direct shape is `{user_id, category, event?, actor_id?,
   url?}` — any `title`/`body`/`tag` you send is ignored; the
   function always chooses generic text itself.
3. **Auth test:** repeat the curl **without** the
   `x-chance-push-secret` header → expect `401 {"error":
   "unauthorized"}`. If you get 401 *with* the header, JWT
   verification is still on (step 5) or the header value differs
   from the `CHANCE_PUSH_SECRET` secret (step 3/4).
4. **Webhook test:** with two accounts, like / match / message /
   send a group message / request to join a group, with the
   receiving app closed. Each should arrive as one generic push
   that opens the right chat/group/Likes. A like that creates a
   match sends only the match push, not both. Deliveries and
   responses are visible under Database → Webhooks (each webhook's
   log) and Edge Functions → send-push → Logs; logs show counts
   and generic errors only, never message text.

Until steps 2–6 are done the app is honest: Settings says
"Browser allowed. Push setup is finishing." and in-app + browser
notifications still work. No fake "push on".

### Rotating secrets later
- **Push secret:** change `CHANCE_PUSH_SECRET` in Edge Function
  secrets **and** the `x-chance-push-secret` header on all five
  webhooks (same new value everywhere, or pushes stop with 401).
- **VAPID keys:** avoid; see step 2. If you must, update
  `push-config.js` + both VAPID secrets together and ask users to
  re-enable notifications.

## iPhone / iOS note
Safari only allows Web Push for **installed** web apps (iOS 16.4+):
Share → Add to Home Screen, open Chance from the home screen, then
Settings → Notifications → Enable notifications. In a normal Safari
tab the app shows this note instead of a broken button.

## Privacy rules
- Permission is explicit, per device; disabling removes the
  subscription row and unsubscribes the browser.
- Push payloads: generic title/body/url/tag only, chosen
  server-side — no chat or like content, no names, no exact
  location. Webhook records are re-read from the database before
  sending, so a stale or forged row notifies nobody.
- Subscription endpoint/keys are visible only to their owner (RLS)
  and the service-role sender.
- Blocked senders and suspended/banned recipients get no push
  where the actor is known; per-device category toggles always win.
