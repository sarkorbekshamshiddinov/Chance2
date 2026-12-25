# SQL019 — exact run sheet (founder)

Status: PREPARED, NOT RUN. Frontend v32 is the prerequisite and must be
live first (photo Replace/Make-main/Move/Delete + blocked list call the
SQL019 RPCs, with legacy fallback only while the functions do not exist).

## Before

1. Already done (founder-reported 2026-12-25): SQL011, SQL015, SQL016,
   SQL018 + Admin bootstrap (Admin row visible on phone).
2. Open Chance v32 on phone, confirm photos load, then test once:
   Edit Profile → photo Replace, Make main, Move, Delete (keep ≥2 photos
   after), and Account Settings → Blocked people list opens.
   If any photo action fails on v32, stop — do not run SQL019.
3. Supabase → SQL Editor → New query. Run the PREFLIGHT queries in the
   header of `supabase-019-core-rls-integrity.sql` (sections a–f) one
   block at a time and save/screenshot the output. This snapshot is the
   only record of the old Phase-1 policies SQL019 drops.
4. Preflight must show: duplicate photo slots = 0 rows, users with >6
   photos = 0, duplicate blocks/likes/matches/open-reports = 0,
   all storage buckets `public = false`.
   Note the no-DOB / under-18 / over-100 counts (SQL019 sets age NULL
   where DOB is missing; those profiles leave Discover until DOB is set
   in Edit Profile — founder decision assumed yes).
5. Supabase Dashboard → Settings → API: exposed schemas must be ONLY
   `public`. If `private` is exposed, remove it first (019 helpers must
   not become callable RPCs).

## Run

6. SQL Editor → New query → paste the WHOLE
   `supabase-019-core-rls-integrity.sql` file → Run, once.
7. Expected: **Success. No rows returned.**
   It is one transaction: any error rolls everything back, nothing is
   half-applied. If it errors, screenshot the exact error and stop.
   Do not re-run older SQL files (003–018) — they re-open wide grants.
   Re-running SQL019 itself is safe (idempotent).

## After — verify, in this order

8. Dashboard checks (section A at the end of the SQL file): only 019
   policies on core tables, no `qual = 'true'`, no `verified` /
   `date_of_birth` column grants to authenticated, unique indexes
   present, buckets private.
9. Phone app smoke (main account): login, Swipe loads, Edit Profile
   photos Replace/Make-main/Move/Delete, chat send, group open,
   Blocked people list shows name/avatar, Admin row still there.
10. Second account (computer/incognito): login, Swipe, like/match/chat
    with main account, block main → main disappears from Swipe/Chats
    and Blocked list shows the name; unblock → chat returns.
11. Two-account direct-API checks 1–20 at the end of the SQL file
    (anon key + each user's JWT, never service_role). Minimum before
    any real beta user: 1, 2, 3, 6, 8, 10, 11, 17, 18, 19.

## Rules after SQL019

- Never re-run SQL003–018 after 019 without re-running 019 and
  re-testing (older files silently regress grants/policies).
- Rollback is manual and re-opens SEC-01/03/04/05 — prefer fixing
  forward; steps are at the end of the SQL file.
- Delete-account server step, closed-app push, branded email and legal
  review are still separate blockers; SQL019 does not finish them.
