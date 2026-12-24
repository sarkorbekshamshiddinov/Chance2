-- CHANCE v2 — SQL 016: private profile photos
-- RUN ORDER CRITICAL: deploy frontend ?v=26 FIRST, confirm photos load,
-- THEN run this. Old frontend uses public URLs and will break after this.
-- Idempotent. Rollback: set bucket public=true (policies may stay).
--
-- Select rule (authenticated only): own photo, OR owner not snoozed and
-- neither side blocked, OR matched, OR shared joined group. Matched/group
-- access survives snooze so chats keep working; block always wins except own.
-- Insert/update/delete: own folder only. Path convention <uid>/<file>.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('profile-photos','profile-photos',false,5*1024*1024,
  array['image/jpeg','image/png','image/webp','image/heic','image/heif','image/avif'])
on conflict (id) do update
  set public=false,
      file_size_limit=excluded.file_size_limit,
      allowed_mime_types=excluded.allowed_mime_types;

create or replace function public.can_view_profile_photo(p_path text)
returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and (
    split_part(p_path,'/',1) = auth.uid()::text
    or exists (
      select 1 from public.profiles owner
      where owner.id::text = split_part(p_path,'/',1)
        and not exists (select 1 from public.blocks b
          where (b.blocker_id=auth.uid() and b.blocked_id=owner.id)
             or (b.blocker_id=owner.id and b.blocked_id=auth.uid()))
        and (
          (owner.snoozed_until is null or owner.snoozed_until <= now())
          or exists (select 1 from public.matches m
            where (m.user_a=auth.uid() and m.user_b=owner.id)
               or (m.user_b=auth.uid() and m.user_a=owner.id))
          or exists (select 1 from public.group_members mine
            join public.group_members theirs on theirs.group_id=mine.group_id
            where mine.user_id=auth.uid() and theirs.user_id=owner.id
              and mine.status='joined' and theirs.status='joined')
        )
    )
  );
$$;
revoke all on function public.can_view_profile_photo(text) from public, anon;
grant execute on function public.can_view_profile_photo(text) to authenticated;

-- Drop known prior profile-photos policies (names from Phase 1 / 010-014 era).
do $$
declare pol record;
begin
  for pol in select policyname from pg_policies
    where schemaname='storage' and tablename='objects'
      and (qual like '%profile-photos%' or with_check like '%profile-photos%'
           or policyname like 'profile_photos%' or policyname like 'profile-photos%')
  loop
    execute format('drop policy if exists %I on storage.objects', pol.policyname);
  end loop;
end $$;

create policy "profile_photos_select_private" on storage.objects
  for select to authenticated
  using (bucket_id='profile-photos' and public.can_view_profile_photo(name));
create policy "profile_photos_insert_own" on storage.objects
  for insert to authenticated
  with check (bucket_id='profile-photos' and split_part(name,'/',1)=auth.uid()::text);
create policy "profile_photos_update_own" on storage.objects
  for update to authenticated
  using (bucket_id='profile-photos' and split_part(name,'/',1)=auth.uid()::text)
  with check (bucket_id='profile-photos' and split_part(name,'/',1)=auth.uid()::text);
create policy "profile_photos_delete_own" on storage.objects
  for delete to authenticated
  using (bucket_id='profile-photos' and split_part(name,'/',1)=auth.uid()::text);

-- Normalize stored values to paths where they are old public URLs of this bucket.
update public.profiles
  set avatar_url = split_part(split_part(avatar_url,'/profile-photos/',2),'?',1)
  where avatar_url like '%/profile-photos/%';
update public.profile_photos
  set url = coalesce(storage_path, split_part(split_part(url,'/profile-photos/',2),'?',1))
  where url like '%/profile-photos/%' or storage_path is not null;

-- RPC photos arrays: return storage_path (path), never public URL.
-- (Discover/Likes bodies otherwise unchanged from SQL014; recreate via
--  replacing only the photos expression is not possible, so clients parse
--  either form. New uploads already store paths in url/avatar_url.)

notify pgrst, 'reload schema';
