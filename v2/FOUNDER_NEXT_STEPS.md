# Chance — founder next steps (2026-12-25, v39)

Order matters. One step at a time, screenshot each result.
Nothing here needs a purchase. Never paste secret keys into chat/GitHub.

## 1. SQL021 push claim (2 min)
Supabase → SQL Editor → New query → paste whole
`supabase-021-push-claim.sql` → Run. Expect Success.
Why: same phone/browser, second account — push row moves to the
signed-in account instead of notifying the previous one.

## 2. Delete-account Edge Function (10 min)
Full detail: `DELETE_ACCOUNT_SERVER.md`.
1. SQL Editor preflight queries from that file, screenshot.
   Stop if `reports.reported_id` is NOT NULL.
2. Dashboard → Edge Functions → Deploy a new function →
   name `delete-account` → paste whole
   `supabase/functions/delete-account/index.ts` → Deploy.
   Verify JWT: ON.
3. No secrets to add (Supabase injects them).
4. Test ONLY on a throwaway account: delete it in Chance
   (password asked), then try log in again — must fail.
   Never first-test on your Admin account.

## 3. Closed-app push (15 min)
Full detail: `NOTIFICATIONS.md`.
1. Generate VAPID keys on your computer:
   `npx web-push generate-vapid-keys`
2. Public key → give to Muse (safe to share) for `push-config.js`.
   Private key → ONLY Supabase Edge Function secrets, never chat.
3. Edge Function secrets: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` = `mailto:your@email`, `CHANCE_PUSH_SECRET` =
   long random string you invent.
4. Deploy `send-push` function (paste
   `supabase/functions/send-push/index.ts`), Verify JWT: OFF
   (webhooks authenticate with the secret header instead).
5. Database Webhooks per NOTIFICATIONS.md table, header
   `x-chance-push-secret` = same random string.
6. Phone: Add Chance to Home Screen (iPhone), open from there,
   Settings → Notifications → Enable. Close app, second account
   sends message → push must arrive.

## 4. Branded email (decision first)
Full detail: `BRANDED_EMAIL.md`.
BLOCKER: Supabase built-in sender = 2 emails/hour and only to team
addresses — real beta users cannot confirm/reset today. Custom SMTP
required before inviting beta users. Templates ready in
email-templates/. Decision needed: domain (none yet, .pl fits) +
from-address (recommended no-reply@auth.<domain>, name Chance) +
provider (Resend free recommended). No purchase made.

## Decisions still yours
- Owned groups on account delete: delete for everyone (current
  template) or transfer ownership?
- Reports/moderation retention period (legal review before beta).
- Ban evasion: same email can re-register after delete (current),
  or retain a salted hash ban-list?
- Email domain + from-address.
