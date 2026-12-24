-- CHANCE Stage 9: live-photo verification (honest, no fake badge)
-- Run in Supabase SQL Editor AFTER 003-014. Idempotent.
-- Rollback: drop table verification_requests; drop bucket verification-live
--   (delete objects first); profiles.verified behaviour returns to SQL010.
--
-- Privacy model:
-- * Live photo is private, never public, never shown on profile.
-- * User can insert/select own request and withdraw (delete) while pending.
-- * User can NEVER update status or profiles.verified (revoked SQL005/006).
-- * Decision is service-role/admin only via decide_verification().
-- * After a decision the live photo must be deleted by the service cleanup
--   step (see mark_verification_photo_deleted); retention target: delete
--   immediately after decision, hard maximum 30 days for pending/abandoned.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('verification-live','verification-live',false,5242880,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update
  set public=false, file_size_limit=5242880,
      allowed_mime_types=array['image/jpeg','image/png','image/webp'];

create table if not exists public.verification_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  storage_path text not null unique,
  pose text not null check (pose in (
    'Look at the camera and smile','Turn your head a little left',
    'Turn your head a little right','Raise one hand near your face',
    'Look up, then at the camera')),
  main_photo_url text,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  consent_at timestamptz not null,
  consent_version text not null default 'live-photo-v1',
  decision_reason text,
  decided_at timestamptz,
  photo_deleted_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists verification_requests_user_created
  on public.verification_requests(user_id, created_at desc);
create unique index if not exists verification_requests_one_pending
  on public.verification_requests(user_id) where status='pending';

alter table public.verification_requests enable row level security;
drop policy if exists verification_select_own on public.verification_requests;
create policy verification_select_own on public.verification_requests
  for select to authenticated using (user_id = auth.uid());
drop policy if exists verification_insert_own on public.verification_requests;
create policy verification_insert_own on public.verification_requests
  for insert to authenticated with check (
    user_id = auth.uid() and status='pending'
    and storage_path like auth.uid()::text || '/%'
    and consent_at is not null);
drop policy if exists verification_delete_pending_own on public.verification_requests;
create policy verification_delete_pending_own on public.verification_requests
  for delete to authenticated using (user_id = auth.uid() and status='pending');
-- No update policy for users: status can never be self-granted.
revoke all on public.verification_requests from public, anon, authenticated;
grant select, insert, delete on public.verification_requests to authenticated;

-- Abuse guard: max 5 requests per user per day.
create or replace function public.verification_rate_limit()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if (select count(*) from public.verification_requests
      where user_id=new.user_id and created_at > now()-interval '1 day') >= 5 then
    raise exception 'Too many verification attempts today';
  end if;
  return new;
end $$;
drop trigger if exists verification_rate_limit on public.verification_requests;
create trigger verification_rate_limit before insert on public.verification_requests
  for each row execute function public.verification_rate_limit();

-- Storage: own folder only. Insert/select/delete own; frontend deletes on
-- withdraw. No public read, no other-user read.
drop policy if exists verification_live_insert_own on storage.objects;
create policy verification_live_insert_own on storage.objects
  for insert to authenticated with check (
    bucket_id='verification-live'
    and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists verification_live_select_own on storage.objects;
create policy verification_live_select_own on storage.objects
  for select to authenticated using (
    bucket_id='verification-live'
    and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists verification_live_delete_own on storage.objects;
create policy verification_live_delete_own on storage.objects
  for delete to authenticated using (
    bucket_id='verification-live'
    and (storage.foldername(name))[1] = auth.uid()::text
    and exists (select 1 from public.verification_requests r
                where r.storage_path = name and r.user_id = auth.uid()
                  and r.status='pending'));

-- Admin/service decision ONLY. Call from a trusted server with service_role,
-- never from the browser. Approving sets the badge; rejecting clears it.
-- After calling, the service must delete the storage object, then call
-- mark_verification_photo_deleted(request_id).
create or replace function public.decide_verification(
  p_request_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer set search_path=public as $$
declare v_user uuid;
begin
  update public.verification_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decision_reason = p_reason, decided_at = now()
   where id = p_request_id and status='pending'
   returning user_id into v_user;
  if v_user is null then raise exception 'Request not pending'; end if;
  update public.profiles set verified = p_approve where id = v_user;
end $$;
revoke all on function public.decide_verification(uuid,boolean,text)
  from public, anon, authenticated;
grant execute on function public.decide_verification(uuid,boolean,text)
  to service_role;

create or replace function public.mark_verification_photo_deleted(p_request_id uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  update public.verification_requests
     set photo_deleted_at = now(), storage_path = 'deleted:' || id::text
   where id = p_request_id and decided_at is not null;
end $$;
revoke all on function public.mark_verification_photo_deleted(uuid)
  from public, anon, authenticated;
grant execute on function public.mark_verification_photo_deleted(uuid)
  to service_role;

-- Main-photo change pauses badge (re-assert SQL010 trigger).
create or replace function public.pause_verified_on_main_change()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if old.verified and new.avatar_url is distinct from old.avatar_url then
    new.verified := false;
  end if;
  return new;
end $$;
drop trigger if exists profiles_pause_verified on public.profiles;
create trigger profiles_pause_verified before update of avatar_url on public.profiles
  for each row execute function public.pause_verified_on_main_change();

notify pgrst, 'reload schema';
