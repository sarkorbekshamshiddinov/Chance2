# Verification manual review — founder guide

How to check a live-photo verification request by hand in Supabase.
Prerequisite: `supabase-015-verification.sql` has been run (Success) and the
user has submitted from Edit Profile → Verification (status shows pending).

**Golden rules**

- Never copy the `service_role` key into the app, GitHub, chat, or a browser.
  You do not need it: the Supabase dashboard SQL Editor already runs with
  admin (postgres) rights, which is how the decision functions are called.
- The live photo is private. Never download it to a shared place, screenshot
  it, send it to anyone, or keep a copy. Open it, compare, decide, delete it.
- The badge means only "live photo matched the main profile photo".
  It is not identity verification.

## 1. See pending requests

Supabase dashboard → **SQL Editor** → New query → Run:

```sql
select r.id as request_id, r.created_at, p.first_name, p.age, p.location,
       r.pose, r.storage_path, r.main_photo_url, p.avatar_url as current_main
from public.verification_requests r
join public.profiles p on p.id = r.user_id
where r.status = 'pending'
order by r.created_at;
```

No rows = nobody is waiting. Copy the `request_id` and `storage_path`
(it looks like `<user_id>/<file>.jpg`) of the request you will check.
Also note `pose` — the live photo should show that pose.

## 2. Open the private live photo

Dashboard → **Storage** → bucket **`verification-live`** → open the folder
named with the user id (first part of `storage_path`) → click the file.
The dashboard preview shows the photo because you are the project admin;
the bucket itself is private (`public=false`), so no public link exists.
If preview does not load, use the file's **⋯ menu → Download** on your own
computer only, and delete the download right after deciding.
Do not use "Get URL" / share a signed URL with anyone.

## 3. Compare with the main profile photo

Open `main_photo_url` from the query result (the main photo at submit time)
in a browser tab, side by side with the live photo. Also check
`current_main`: if it differs, the user changed their main photo after
submitting — compare against `main_photo_url`, and if the current main is a
different person/photo, reject and let them re-verify.

Approve only if all are true:

- Same person in both photos, face clearly visible in the live photo.
- The live photo matches the requested `pose`.
- It looks like a real live capture (not a photo of a screen/printout,
  no obvious filter face-swap, only one person).

Reject if: different person, face hidden/blurry/dark, group photo, wrong
pose, or anything doubtful. Rejection is safe — the user can retry
(max 5 attempts/day) in better light.

## 4. Approve or reject (SQL Editor)

Replace the UUID with the `request_id` from step 1. Run exactly one:

```sql
-- Approve: status -> approved, profiles.verified -> true (badge appears)
select public.decide_verification(
  'PASTE-REQUEST-ID-HERE', true, 'Live photo matches main photo');
```

```sql
-- Reject: status -> rejected, profiles.verified -> false
select public.decide_verification(
  'PASTE-REQUEST-ID-HERE', false, 'Could not confirm: face not clear');
```

Notes:

- The reason is stored and shown to the user, so keep it short and kind
  (e.g. "Photo too dark, try in daylight", "Main photo changed, verify again").
- The function only works on a `pending` request; running it twice errors
  with "Request not pending" — that is expected, nothing breaks.
- Users can never call this themselves: execute is revoked from
  `anon`/`authenticated` and granted only to `service_role`/dashboard admin.
- Changing the main photo later automatically pauses the badge
  (trigger from SQL010/015), so approval cannot be reused for a new face.

## 5. Delete the live photo immediately after deciding

Privacy promise: the live photo is deleted after the decision
(hard maximum 30 days for pending/abandoned requests — do not wait).

1. Dashboard → **Storage** → `verification-live` → user folder →
   select the file → **Delete**. Delete any local download too.
2. Mark it deleted in SQL Editor (same request id):

```sql
select public.mark_verification_photo_deleted('PASTE-REQUEST-ID-HERE');
```

This stamps `photo_deleted_at` and replaces `storage_path` with
`deleted:<id>`, so the record proves deletion without keeping the path.

## 6. Verify the result

```sql
select r.id, r.status, r.decided_at, r.photo_deleted_at, p.verified
from public.verification_requests r
join public.profiles p on p.id = r.user_id
where r.id = 'PASTE-REQUEST-ID-HERE';
```

Expected: `approved` + `verified = true`, or `rejected` + `verified = false`,
and `photo_deleted_at` filled. The user sees the new status in
Edit Profile → Verification on next open.

## Housekeeping

- Check the pending queue regularly; stale pending photos must be decided
  or deleted within 30 days at the latest.
- Abandoned pending requests (user never returns): delete the storage file,
  then the request row in SQL Editor
  (`delete from public.verification_requests where id = '...';`).
- Keep dashboard access founder-only, with MFA on the Supabase account.
  Anyone with dashboard access can see live photos and approve badges.
- Later automation (AWS CompareFaces EU etc.) is assessed in
  `VERIFICATION_PROVIDERS.md`; manual review stays the fallback for
  borderline cases and appeals.
