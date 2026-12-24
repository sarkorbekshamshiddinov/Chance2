-- ============================================================
-- CHANCE v2 — supabase-008-voice.sql  (Stage 3: voice messages)
-- Run in Supabase SQL Editor AFTER Phase 1, grants (001c), Phase 2,
-- supabase-003, 004, 005, 006 and 007 have succeeded.
-- Idempotent: safe to run again. Expect "Success. No rows returned".
--
-- Private bucket "voice-messages" (never public). Path convention:
--   match/<match_id>/<sender_uid>/<file>
--   group/<group_id>/<sender_uid>/<file>
-- Storage RLS: insert only own path inside a match you belong to /
-- a group you joined (not ended); select only match participants /
-- joined group members (frontend plays via short-lived signed URL);
-- delete only your own files. Voice rows are created ONLY through
-- send_voice_message / send_group_voice (direct insert stays text),
-- which validate participant/member, block, ended group, duration
-- and that the uploaded object exists under your own path.
-- Rollback: drop the two RPCs + storage policies; delete bucket
-- objects then the bucket; drop audio_path/duration_seconds/
-- message_type columns and restore body NOT NULL + old checks.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Message columns + shape constraints
-- ------------------------------------------------------------
alter table public.messages
  add column if not exists message_type text not null default 'text',
  add column if not exists audio_path text,
  add column if not exists duration_seconds integer;
alter table public.messages alter column body drop not null;
alter table public.messages drop constraint if exists messages_body_check;
alter table public.messages drop constraint if exists messages_message_type_check;
alter table public.messages drop constraint if exists messages_voice_shape_check;
alter table public.messages
  add constraint messages_message_type_check
    check (message_type in ('text', 'voice')),
  add constraint messages_voice_shape_check check (
    (message_type = 'text'
      and body is not null and char_length(body) between 1 and 2000
      and audio_path is null and duration_seconds is null)
    or
    (message_type = 'voice'
      and body is null
      and audio_path is not null and char_length(audio_path) between 10 and 300
      and duration_seconds between 1 and 120)
  );
create unique index if not exists messages_audio_path_unique
  on public.messages (audio_path) where audio_path is not null;

alter table public.group_messages
  add column if not exists audio_path text,
  add column if not exists duration_seconds integer;
alter table public.group_messages alter column body drop not null;
alter table public.group_messages drop constraint if exists group_messages_body_check;
alter table public.group_messages drop constraint if exists group_messages_kind_check;
alter table public.group_messages drop constraint if exists group_messages_voice_shape_check;
alter table public.group_messages
  add constraint group_messages_kind_check
    check (kind in ('text', 'place', 'voice')),
  add constraint group_messages_voice_shape_check check (
    (kind = 'text'
      and body is not null and char_length(body) between 1 and 2000
      and audio_path is null and duration_seconds is null
      and place_name is null)
    or
    (kind = 'place'
      and body is not null and char_length(body) between 1 and 2000
      and audio_path is null and duration_seconds is null
      and place_name is not null)
    or
    (kind = 'voice'
      and body is null
      and audio_path is not null and char_length(audio_path) between 10 and 300
      and duration_seconds between 1 and 120
      and place_name is null and place_kind is null
      and place_area is null and place_vibe is null)
  );
create unique index if not exists group_messages_audio_path_unique
  on public.group_messages (audio_path) where audio_path is not null;

-- ------------------------------------------------------------
-- 2. Helpers (security definer: storage policies call these)
-- ------------------------------------------------------------
create or replace function public.is_match_participant(
  p_match_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select p_user_id is not null and exists (
    select 1 from public.matches m
    where m.id = p_match_id and (m.user_a = p_user_id or m.user_b = p_user_id)
  );
$$;

-- Parse a voice path; returns true only for the exact convention and
-- only when auth.uid() may access that conversation. Malformed paths
-- (non-uuid segments) return false instead of raising.
create or replace function public.can_access_voice_path(p_path text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_kind text := split_part(coalesce(p_path, ''), '/', 1);
  v_conv text := split_part(coalesce(p_path, ''), '/', 2);
  v_owner text := split_part(coalesce(p_path, ''), '/', 3);
  v_file text := split_part(coalesce(p_path, ''), '/', 4);
  v_uuid_re constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if auth.uid() is null then return false; end if;
  if v_file = '' or split_part(p_path, '/', 5) <> '' then return false; end if;
  if v_conv !~* v_uuid_re or v_owner !~* v_uuid_re then return false; end if;
  if v_kind = 'match' then
    return public.is_match_participant(v_conv::uuid);
  elsif v_kind = 'group' then
    return public.is_group_member(v_conv::uuid);
  end if;
  return false;
end $$;

revoke all on function public.is_match_participant(uuid, uuid) from public, anon;
revoke all on function public.can_access_voice_path(text) from public, anon;
grant execute on function public.is_match_participant(uuid, uuid),
  public.can_access_voice_path(text) to authenticated;

-- ------------------------------------------------------------
-- 3. Private bucket + storage policies
-- ------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-messages', 'voice-messages', false, 10485760,
        array['audio/webm', 'audio/mp4', 'audio/ogg', 'audio/mpeg'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "voice_insert_own" on storage.objects;
create policy "voice_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'voice-messages'
    and split_part(name, '/', 3) = auth.uid()::text
    and public.can_access_voice_path(name)
    and (split_part(name, '/', 1) <> 'group'
         or exists (select 1 from public.groups g
                    where g.id::text = split_part(name, '/', 2)
                      and (g.ends_at is null or g.ends_at > now())))
  );

drop policy if exists "voice_select_participant" on storage.objects;
create policy "voice_select_participant" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'voice-messages'
    and public.can_access_voice_path(name)
  );

drop policy if exists "voice_delete_own" on storage.objects;
create policy "voice_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'voice-messages'
    and split_part(name, '/', 3) = auth.uid()::text
  );
-- No update policy: uploads are create-only (upsert stays off).

-- ------------------------------------------------------------
-- 4. Direct insert stays text-only; own-message delete for matches
--    (block rule from SQL005 preserved verbatim + type guard)
-- ------------------------------------------------------------
drop policy if exists "messages_insert_sender" on public.messages;
create policy "messages_insert_sender" on public.messages
  for insert to authenticated with check (
    sender_id = auth.uid()
    and message_type = 'text'
    and exists (select 1 from public.matches m where m.id = match_id
      and (m.user_a = auth.uid() or m.user_b = auth.uid())
      and not exists (select 1 from public.blocks b where
        (b.blocker_id = m.user_a and b.blocked_id = m.user_b) or
        (b.blocker_id = m.user_b and b.blocked_id = m.user_a)))
  );

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own" on public.messages
  for delete to authenticated using (sender_id = auth.uid());

-- group_messages direct insert is already kind='text' only (SQL005).

-- ------------------------------------------------------------
-- 5. Send RPCs — the only way to create a voice row
-- ------------------------------------------------------------
create or replace function public.send_voice_message(
  p_match_id uuid, p_audio_path text, p_duration_seconds integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_duration_seconds is null or p_duration_seconds not between 1 and 120 then
    raise exception 'invalid duration';
  end if;
  if p_audio_path is null
     or p_audio_path not like 'match/' || p_match_id::text || '/' || v_uid::text || '/%' then
    raise exception 'invalid audio path';
  end if;
  if not public.is_match_participant(p_match_id) then
    raise exception 'match not found';
  end if;
  if exists (select 1 from public.matches m
             join public.blocks b
               on (b.blocker_id = m.user_a and b.blocked_id = m.user_b)
               or (b.blocker_id = m.user_b and b.blocked_id = m.user_a)
             where m.id = p_match_id) then
    raise exception 'blocked';
  end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'voice-messages' and o.name = p_audio_path) then
    raise exception 'audio not uploaded';
  end if;
  insert into public.messages (match_id, sender_id, message_type, body, audio_path, duration_seconds)
  values (p_match_id, v_uid, 'voice', null, p_audio_path, p_duration_seconds)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.send_group_voice(
  p_group_id uuid, p_audio_path text, p_duration_seconds integer)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_duration_seconds is null or p_duration_seconds not between 1 and 120 then
    raise exception 'invalid duration';
  end if;
  if p_audio_path is null
     or p_audio_path not like 'group/' || p_group_id::text || '/' || v_uid::text || '/%' then
    raise exception 'invalid audio path';
  end if;
  if not public.is_group_member(p_group_id) then
    raise exception 'members only';
  end if;
  if exists (select 1 from public.groups g
             where g.id = p_group_id and g.ends_at is not null and g.ends_at <= now()) then
    raise exception 'group ended';
  end if;
  if not exists (select 1 from storage.objects o
                 where o.bucket_id = 'voice-messages' and o.name = p_audio_path) then
    raise exception 'audio not uploaded';
  end if;
  insert into public.group_messages (group_id, sender_id, kind, body, audio_path, duration_seconds)
  values (p_group_id, v_uid, 'voice', null, p_audio_path, p_duration_seconds)
  returning id into v_id;
  return v_id;
end $$;

revoke all on function public.send_voice_message(uuid, text, integer) from public, anon;
revoke all on function public.send_group_voice(uuid, text, integer) from public, anon;
grant execute on function public.send_voice_message(uuid, text, integer),
  public.send_group_voice(uuid, text, integer) to authenticated;

commit;
-- End 008. Frontend ?v=12 is graceful before this runs: chats keep
-- working (voice columns are probed with a fallback select) and the
-- mic explains voice is not switched on yet instead of faking a send.
