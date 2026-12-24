-- CHANCE 006 — trust/operations hardening. PREPARED, NOT RUN.
-- Approval required before production execution. Idempotent.
-- Rollback: drop added report columns/indexes; re-grant insert(verified)
-- only if a trusted verification process replaces this protection.
begin;
-- Verified cannot be self-granted at profile creation either.
revoke insert (verified) on public.profiles from authenticated;
-- Moderation queue fields. No moderator role/policy is created here;
-- review must happen through a trusted server/admin process.
alter table public.reports add column if not exists status text not null default 'open'
  check (status in ('open','reviewing','actioned','dismissed'));
alter table public.reports add column if not exists reviewed_at timestamptz;
alter table public.group_reports add column if not exists status text not null default 'open'
  check (status in ('open','reviewing','actioned','dismissed'));
alter table public.group_reports add column if not exists reviewed_at timestamptz;
create index if not exists reports_status_created_idx on public.reports(status, created_at desc);
create index if not exists group_reports_status_created_idx on public.group_reports(status, created_at desc);
-- Reporters must not set moderation state.
revoke update on public.reports from authenticated;
revoke update on public.group_reports from authenticated;
commit;
