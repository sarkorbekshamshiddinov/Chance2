# Chance — server-side account deletion plan (SEC-07)

**Status: frontend wired in v39, function NOT deployed. Founder deploy steps below.**
Template: `supabase/functions/delete-account/index.ts`
Audit ref: SEC-07 (stage-1 audit 2026-12-25). Run/deploy order is at the end.

## Why

Today (v29) Delete account, from the browser:

1. lists/removes `profile-photos/<uid>/` and `verification-live/<uid>/`
   (verification errors ignored),
2. calls `delete_my_account_data()` — a Phase-1 RPC whose **body is not in
   this repo** and has never been reviewed,
3. signs out.

What it does **not** do: delete the Supabase **auth user** (same email +
password can sign straight back in and make a fresh profile), delete
**voice-message objects**, delete **push subscriptions**, or prove what
happens to matches/messages/groups/reports/blocks. The UI copy
("Your profile, uploaded photos, likes, matches and messages are deleted.
This cannot be undone.") is therefore not yet true.

Only a server holding the **service-role key** can call
`auth.admin.deleteUser()`. That key must never reach the frontend, GitHub,
or chat — so deletion moves to a Supabase Edge Function.

## Design (template implements this)

```
Browser (signed in)                Edge Function delete-account
───────────────────                ────────────────────────────
confirm sheet (type/confirm)
  + password re-auth (decision 1)
POST /functions/v1/delete-account
  Authorization: Bearer <user JWT>
  { confirm: "DELETE" }      ───▶  verify JWT via auth.getUser()
                                   uid := token subject ONLY
                                   (body user_id mismatch → 403)
                                   service-role client (env only)
                                   1 collect storage paths
                                   2 delete push_subscriptions
                                   3 remove storage objects
                                     profile-photos / verification-live
                                     / voice-messages (DB-known paths)
                                   4 delete app data (explicit order)
                                   5 auth.admin.deleteUser(uid)  LAST
  ◀─── 200 { deleted, removed:{…counts} }
signOut() locally, clear
localStorage, back to welcome
```

Rules baked into the template:

- **Auth verified in code** even though `verify_jwt=true` is also set at
  deploy: uid comes only from the verified token; nobody can delete
  another account by passing an id.
- **Secrets from environment only**: `SUPABASE_URL`,
  `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_ANON_KEY` are auto-provided to
  Edge Functions; optional `CHANCE_ALLOWED_ORIGIN` (defaults to the
  GitHub Pages origin). CORS is pinned to that one origin.
- **Idempotent / retryable**: storage + data first, auth user last. Any
  failure returns a generic 500 with a step name (no DB errors, paths,
  email, or tokens in the response or logs); the user can sign in and
  retry — already-deleted things are simply gone. If the auth delete
  itself fails, the account is an empty shell that can still sign in
  and retry, which is the safe failure direction.
- **Explicit deletes, no cascade assumptions**: Phase-1 FKs are unknown,
  so the template deletes in FK-safe order table by table and checks
  every error. Tables that may not exist yet (verification, push,
  moderation) are treated as already-done; everything else fails closed.
- **Pinned dependency**: `npm:@supabase/supabase-js@2.121.0` (same version
  the frontend pins), not a floating `@2`.

## What gets deleted / kept

| Data | Template behaviour | Note |
|---|---|---|
| Auth user (email/password, sessions) | **Deleted last** | Re-login with same credentials then fails; same email can register as a brand-new account |
| Profile row, profile photos (rows + `profile-photos` objects incl. orphans in own folder) | Deleted | |
| Verification requests + `verification-live` objects | Deleted | `private.verification_attempts` (SQL019) cascades from profile |
| Voice objects sent by user (match + group) | Deleted via DB `audio_path`s | **Orphan uploads** (recorded/uploaded, never sent) not covered — see gaps |
| Matches + all messages in them (both sides) | Deleted | Other person loses the chat — matches current delete-chat semantics |
| Own group messages | Deleted | Other members keep the rest of the group history |
| Owned groups | **Deleted for everyone** | ⚠️ Decision 2: delete vs transfer ownership |
| Group memberships | Deleted | |
| Likes (both directions), blocks (both directions) | Deleted | |
| Push subscriptions | Deleted first | Stops notifications immediately |
| Feedback | Deleted | Contains free text + optional contact |
| Reports **by** the user | Deleted | |
| Reports **against** the user (+ group reports) | **Anonymised**: `reported_id`, `evidence_snapshot`, `details` cleared | ⚠️ Decision 3: retention period / legal basis. Needs `reported_id` nullable — preflight below |
| `moderation_actions` | **Kept** (UUID + action + reason, no profile FK; SQL018 design) | ⚠️ Decision 3: how long |
| Moderation appeals / account status / roles | Deleted | A banned user who deletes erases their ban — see ban evasion |
| localStorage on the device | Frontend clears on success | Hints/theme/language keys are device-level; clear user-scoped keys at minimum |

## Decisions needed before deploy (founder / legal)

1. **Step-up authentication.** A stolen unlocked phone/session can delete
   the account. Options: (a) frontend re-authenticates with current
   password immediately before calling the function (recommended,
   matches change-password flow); (b) type-to-confirm only;
   (c) MFA later. Checking JWT age server-side is weak (refresh makes
   it recent) and is deliberately not in the template.
2. **Owned groups**: delete for everyone (template), transfer to
   longest-joined admin/member, or block deletion until ownership is
   handed over/deleted manually.
3. **Retention**: reports/evidence/moderation audit retention period and
   legal basis (GDPR: erasure vs legitimate interest for safety).
   Template anonymises reports against the user immediately and keeps
   `moderation_actions` indefinitely — both need a written period and
   a cleanup job, plus privacy-policy copy. Qualified legal review
   before public beta (audit §K).
4. **Ban evasion**: after deletion, same email can re-register clean.
   Closing this means retaining something (e.g. salted hash of email +
   ban reason + expiry in a service-only table, proposed SQL020) —
   which is itself personal-data retention needing decision 3.
   Template retains nothing.
5. **Grace period?** Immediate hard delete (template) vs
   deactivate-then-delete after N days (recoverable, but data retained
   longer and copy must say so). App-store rules expect in-app deletion
   to actually delete; if a grace period is chosen it must be disclosed.
6. **Copy**: until this is live, delete-account copy must not claim
   complete erasure. After: state plainly what is deleted, what
   anonymised moderation records remain, and that chats disappear for
   the other person too.

## Preflight (dashboard, before deploy)

```sql
-- FK behaviour the template must survive (especially reports):
select conname, conrelid::regclass, confrelid::regclass,
       pg_get_constraintdef(oid)
  from pg_constraint
 where connamespace = 'public'::regnamespace and contype = 'f';
-- reported_id must be nullable for anonymisation:
select table_name, column_name, is_nullable
  from information_schema.columns
 where table_schema = 'public'
   and ((table_name = 'reports' and column_name = 'reported_id')
     or (table_name = 'group_reports'
         and column_name = 'reported_user_id'));
-- What does the current RPC actually do? (then retire it)
select pg_get_functiondef(oid) from pg_proc
 where pronamespace = 'public'::regnamespace
   and proname = 'delete_my_account_data';
-- Buckets that must exist / be private:
select id, public from storage.buckets;
```

If `reported_id` is `NOT NULL`, choose before deploy: alter it nullable
(small SQL020), or delete reports against the user instead of
anonymising (decision 3). The template fails closed in that case —
deletion stops before the auth user is touched and can be retried.

## Deploy (exact founder steps, in this order)

Already done 2026-12-25: SQL011/015/016/018+Admin, SQL019, SQL020.
Frontend v39 already calls this function (password re-auth first;
legacy browser cleanup only if the function returns 404/not-found,
reported honestly as profile-only deletion). So deploy = function only.

1. Run the Preflight queries above in SQL Editor, screenshot output.
   If `reports.reported_id` is NOT NULL, stop and tell Muse (small
   alter SQL needed before deploy, or decision 3 changes).
2. Dashboard route (no CLI): Supabase Dashboard → **Edge Functions** →
   **Deploy a new function** → name exactly `delete-account` → paste
   the whole `supabase/functions/delete-account/index.ts` → Deploy.
   Keep **Verify JWT** ON (default) for this function.
   CLI alternative from the `chance-v2` folder:
   `supabase functions deploy delete-account --project-ref denkrcmpwsleqvxkqoog`
3. Secrets: none to add. Supabase auto-injects `SUPABASE_URL`,
   `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` into Edge
   Functions. Optional `CHANCE_ALLOWED_ORIGIN` only if the app origin
   changes from `https://sarkorbekshamshiddinov.github.io`.
   Never copy the service-role key into chat/GitHub/frontend.
4. Test on **throwaway accounts only** (script below). Never test
   first on the founder/Admin account.
5. Only after a throwaway delete fully passes: revoke the old RPC
   (`revoke all on function public.delete_my_account_data()
   from public, anon, authenticated;` — or drop it) in a follow-up SQL,
   so the unreviewed path cannot be called direct-API.
6. Update privacy copy + `PROJECT_STATUS.md` ("Partial: delete account"
   → done, with retention wording from decision 3).

## Test script (two/three throwaway accounts)

Setup: A matched + chatted (text + voice) with B; A in a group with B
(group voice sent); A owns a group; A has photos, a verification
request, push subscription (or a manual `push_subscriptions` row),
feedback, a report by A, a report against A with evidence, a block
each way. Then delete A and verify:

- [ ] Wrong/absent JWT → 401; body `user_id` of B with A's JWT → 403;
      missing `confirm` → 400; B untouched in all three.
- [ ] A login with old email/password **fails**; password reset for
      that email does not resurrect the account.
- [ ] B: match/chat with A gone; group history has no A messages;
      A-owned group gone (or transferred, per decision 2).
- [ ] Storage: `profile-photos/<A>/`, `verification-live/<A>/` empty;
      A's voice objects return 404/403 on signed-URL attempt.
- [ ] DB: no rows for A in profiles, profile_photos, user_likes,
      matches, messages, blocks, feedback, verification_requests,
      push_subscriptions, group_members; reports by A gone; reports
      against A anonymised; `moderation_actions` for A still present.
- [ ] Retry: call again with a fresh A2 account, kill/fail a step
      (e.g. temporarily wrong bucket name in a staging copy), confirm
      sign-in still works and a second call completes.
- [ ] Suspended/banned account can still delete (018 model), and the
      ban-evasion consequence matches decision 4.
- [ ] Response/logs contain no email, paths, message text, or keys.

## Known gaps / follow-ups

- **Orphan voice uploads** (uploaded, never sent, or send failed after
  upload) survive: they sit under `voice-messages/match/<id>/<uid>/…`
  and `group/<id>/<uid>/…` with no DB row. Fix options: service-only
  SQL helper over `storage.objects` returning the user's voice paths
  (proposed SQL020, called by this function), or a periodic orphan
  sweep job (also cleans photo/verification orphans for live users).
- **Backups**: Supabase point-in-time backups retain deleted data until
  they age out — normal, but the privacy policy should say so.
- **Other devices**: deleting the auth user kills refresh tokens;
  already-issued access tokens live until expiry (≤1 h default) but
  have no profile/data left to reach. Frontend sign-out covers the
  deleting device.
- **Rate limiting**: in-memory per-instance guard only. Abuse surface
  is self-deletion, so this is acceptable; revisit if step-up auth
  (decision 1) is skipped.
