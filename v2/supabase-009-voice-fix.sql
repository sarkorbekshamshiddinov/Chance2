-- ============================================================
-- CHANCE v2 — supabase-009-voice-fix.sql
-- Run AFTER supabase-008 succeeded but voice send still failed
-- (group chat, "Voice not sent"). Idempotent; safe to re-run.
-- Expect "Success. No rows returned".
--
-- Hardening over 008:
--  1. Bucket mime allowlist becomes audio/* so a recorder type
--     like audio/webm;codecs=opus can never be rejected for its
--     codec parameter (frontend ?v=13 also sends base mime only).
--  2. Voice works in Matches, fails only in group chat, so the
--     group branch is made self-contained: can_access_voice_path
--     gains an explicit p_user_id argument, storage policies pass
--     auth.uid() explicitly, and membership/participant checks are
--     inlined in the security-definer helper (group: joined member
--     + group not ended) instead of nested default-arg
--     is_group_member/is_match_participant calls inside storage
--     RLS evaluation. The old group-only extra `exists (groups)`
--     subquery in the insert policy is removed (ended check now
--     lives in the helper; RPC still rejects ended groups).
--  3. send_group_voice inlines its joined-member check too.
--  4. Grants re-asserted; PostgREST schema cache reload notified.
-- Security model unchanged: private bucket, own-path insert only
-- inside a match you belong to / joined non-ended group, select
-- only participants/members, delete only own files, voice rows
-- only via RPCs validating membership/block/ended/duration/path
-- and that the object was uploaded.
-- Rollback: re-run supabase-008-voice.sql.
-- ============================================================

begin;

-- 1. Bucket: audio/* (codec parameters can never mismatch)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('voice-messages', 'voice-messages', false, 10485760, array['audio/*'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- 2. Explicit-uid path helper (+ keep the 008 one-arg wrapper)
create or replace function public.can_access_voice_path(p_path text, p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_kind text := split_part(coalesce(p_path, ''), '/', 1);
  v_conv text := split_part(coalesce(p_path, ''), '/', 2);
  v_owner text := split_part(coalesce(p_path, ''), '/', 3);
  v_file text := split_part(coalesce(p_path, ''), '/', 4);
  v_uuid_re constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_user_id is null then return false; end if;
  if v_file = '' or split_part(p_path, '/', 5) <> '' then return false; end if;
  if v_conv !~* v_uuid_re or v_owner !~* v_uuid_re then return false; end if;
  if v_kind = 'match' then
    return exists (select 1 from public.matches m
                   where m.id = v_conv::uuid
                     and (m.user_a = p_user_id or m.user_b = p_user_id));
  elsif v_kind = 'group' then
    return exists (select 1 from public.group_members gm
                   join public.groups g on g.id = gm.group_id
                   where gm.group_id = v_conv::uuid
                     and gm.user_id = p_user_id
                     and gm.status = 'joined'
                     and (g.ends_at is null or g.ends_at > now()));
  end if;
  return false;
end $$;

create or replace function public.can_access_voice_path(p_path text)
returns boolean language sql stable security definer set search_path = public as $$
  select public.can_access_voice_path(p_path, auth.uid());
$$;

revoke all on function public.can_access_voice_path(text, uuid) from public, anon;
revoke all on function public.can_access_voice_path(text) from public, anon;
revoke all on function public.is_match_participant(uuid, uuid) from public, anon;
revoke all on function public.is_group_member(uuid, uuid) from public, anon;
grant usage on schema public to authenticated;
grant execute on function public.can_access_voice_path(text, uuid),
  public.can_access_voice_path(text),
  public.is_match_participant(uuid, uuid),
  public.is_group_member(uuid, uuid) to authenticated;

-- 3. Storage policies: explicit auth.uid() everywhere
drop policy if exists "voice_insert_own" on storage.objects;
create policy "voice_insert_own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'voice-messages'
    and split_part(name, '/', 3) = auth.uid()::text
    and public.can_access_voice_path(name, auth.uid())
  );

drop policy if exists "voice_select_participant" on storage.objects;
create policy "voice_select_participant" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'voice-messages'
    and public.can_access_voice_path(name, auth.uid())
  );

drop policy if exists "voice_delete_own" on storage.objects;
create policy "voice_delete_own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'voice-messages'
    and split_part(name, '/', 3) = auth.uid()::text
  );

-- 4. Send RPCs: explicit uid into helpers (logic otherwise = 008)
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
  if not exists (select 1 from public.matches m
                 where m.id = p_match_id
                   and (m.user_a = v_uid or m.user_b = v_uid)) then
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
  if not exists (select 1 from public.group_members gm
                 where gm.group_id = p_group_id and gm.user_id = v_uid
                   and gm.status = 'joined') then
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

-- Refresh PostgREST so the RPCs are visible immediately.
notify pgrst, 'reload schema';
-- End 009. Frontend ?v=13 shows the exact stage/code/message if a
-- send still fails, so the next screenshot names the real cause.
