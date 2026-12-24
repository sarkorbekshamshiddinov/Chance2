# Chance moderation admin (Stage 12)

Frontend `?v=28` + `supabase-018-moderation-admin.sql`.
SQL018 is prepared, not run by Muse. Run it only in the Supabase
SQL Editor, after SQL003–017.

## Founder bootstrap (exact steps)

1. Open Supabase → SQL Editor → New query.
2. Paste all of `supabase-018-moderation-admin.sql`, Run.
   Expect: **Success. No rows returned.**
3. New query. Replace `YOUR-EMAIL@example.com` with the email you log
   in to Chance with (not your Supabase password, no keys):

```sql
insert into public.user_roles (user_id, role)
select id, 'admin' from auth.users
where lower(email) = lower('YOUR-EMAIL@example.com')
on conflict (user_id) do update set role = 'admin', assigned_at = now();
```

4. Check it worked (expect one row, `role = admin`):

```sql
select u.email, r.role from public.user_roles r
join auth.users u on u.id = r.user_id;
```

5. Close the old Chance tab, open
   https://sarkorbekshamshiddinov.github.io/Chance2/v2/ fresh,
   log in, tap your profile circle. **Admin** appears under
   Account Settings only for admin/moderator accounts.

Never put a `service_role` key in the app, GitHub, or chat. Roles can
only be assigned from the Supabase dashboard / a trusted server:
`user_roles` has no grants or policies for signed-in users, so nobody
can make themselves admin from the browser or direct API.

## Adding / removing a moderator

Same dashboard-only SQL, with their Chance login email:

```sql
insert into public.user_roles (user_id, role)
select id, 'moderator' from auth.users
where lower(email) = lower('YOUR-EMAIL@example.com')
on conflict (user_id) do update set role = 'moderator', assigned_at = now();
```

Remove a role (dashboard only):

```sql
delete from public.user_roles
where user_id = (select id from auth.users
                 where lower(email) = lower('YOUR-EMAIL@example.com'));
```

Hierarchy enforced in Postgres: moderators can action regular users
only; admins can action moderators; nobody can action themselves or
another admin in the app (admins are dashboard-only). Prefer a second
reviewer for appeals when one exists; a sole founder admin can still
decide so appeals never get stuck.

## Queue workflow

Admin → Open / Reviewing / Actioned / Dismissed / Appeals.

- **Assign to me** moves Open → Reviewing and writes an audit row.
- **Evidence** is limited on purpose: reported profile (name, age,
  city, photo, bio, interests, verified, account status — no email,
  no date of birth), reporter name, report details, at most 10 recent
  relevant messages (text, or voice duration only — never audio),
  and up to 5 earlier actions. New reports snapshot that limited
  context at report time so deleted messages cannot erase evidence.
- **Dismiss / Warn / Suspend / Ban** always ask for a short reason in
  a confirm sheet. Suspend also needs an explicit duration
  (1 day / 3 days / 1 week / 1 month in the UI; SQL allows 1–90 days).
  Nothing is preselected.
- Every assign, decision, appeal decision and reactivation is an
  append-only `moderation_actions` row. Update/delete always fail in
  Postgres, including for moderators.

## Account status effects

| Status | Effect |
| --- | --- |
| active | Normal. |
| warned | Normal use; warning + reason shown in Account Settings; can appeal once. |
| suspended | Until the end time: hidden from Swipe/Likes/profile/photos, cannot like, message, create/join groups, group-message, or edit profile/photos. Login shows the reason, end time (Warsaw), one appeal, log out, delete account. Auto-active again after the end time. |
| banned | Same as suspended, with no end time. |

Enforcement is in Postgres (RPC wrappers for Discover/Likes/Groups,
`validate_like`, message/group/match/profile/photo triggers, profile
and photo policies), so direct API calls cannot bypass it. Reporting
for safety, feedback, appeal, logout and account deletion stay open
while restricted.

## Appeals

One appeal per warn/suspend/ban action (`moderation_appeals.action_id`
is unique), 10–1000 characters, from Account Settings or the
suspended/banned screen. Admin → Appeals → Uphold or Overturn, always
with a reason. Overturn restores the previous status only if that
action is still the latest restriction; a newer restriction stays.

## Privacy and retention

- Moderators see only the limited evidence above. Do not screenshot
  or share queue evidence outside the moderation team.
- Audit rows keep UUIDs, action and reason even after account
  deletion (no FK cascade), so decisions stay accountable. Set a
  retention period in the privacy policy before public beta and
  review old report evidence snapshots for deletion/anonymisation.
- Reasons are shown to the actioned user: keep them short, kind and
  factual. Never include reporter identity in the reason.

## Test after SQL018 + bootstrap

1. Founder account: profile circle → Admin row visible; queue loads.
2. Second (non-admin) account: no Admin row.
3. Report the second account from the founder account, decide
   **Warn** with a reason; second account sees the warning in
   Account Settings and can appeal once; decide the appeal.
4. Suspend the second account 1 day: it disappears from the founder
   Swipe/Likes, cannot message or use groups, and login shows the
   suspended screen with reason/end/appeal. Overturn the appeal and
   confirm normal use returns.
5. Dismiss a test report; confirm it moves to Dismissed.
