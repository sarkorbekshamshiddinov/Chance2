-- ============================================================
-- CHANCE v2 — SQL019: core RLS deny-by-default + integrity
-- PREPARED 2026-12-25. DO NOT RUN without founder approval.
-- Audit refs: SEC-01, SEC-03, SEC-04, SEC-05, SEC-10,
--             SEC-12, SEC-13, SEC-16 (stage-1 audit 2026-12-25)
--
-- RUN ORDER (all in Supabase SQL Editor, one file at a time):
--   SQL011 -> SQL015 -> SQL016 -> SQL018 (+ admin bootstrap)
--   -> frontend v32 photo-RPC + blocked-list change (live
--      2026-12-25, falls back gracefully before this file)
--   -> SQL019 (this file) -> two-account direct-API tests.
-- Re-running SQL019 is intended to be idempotent. Re-running an
-- OLDER file after 019 can silently regress it (003 re-grants
-- table-wide CRUD; 014/018 restore wide profile policies;
-- 004/005 restore group grants). Never re-run older files
-- after 019 without re-running 019 and re-testing.
--
-- WHY COLUMN GRANTS ARE REBUILT FROM ZERO:
-- SQL003 granted table-wide SELECT/INSERT/UPDATE/DELETE.
-- Later files did e.g. REVOKE UPDATE (verified). In Postgres
-- privileges are additive: a column REVOKE does NOT subtract
-- from a table-level GRANT. So those revokes may never have
-- taken effect. 019 revokes ALL table privileges from
-- public/anon/authenticated, then grants only the columns
-- the v29 frontend actually uses (checked against app.js).
--
-- FRONTEND PREREQUISITES (done in v32, live before this file):
--  1. Replace / Make-main / Move / Delete-renumber call
--     chance_replace_my_photo() / chance_reorder_my_photos()
--     below, falling back to the legacy per-row path ONLY
--     when PostgREST reports the function missing (PGRST202,
--     i.e. this file has not run yet). Unique (user_id, slot)
--     and the 6-cap therefore no longer break photo actions.
--  2. Blocked-people list calls get_blocked_profiles()
--     below (own blocked only, id/name/age/avatar), falling
--     back pre-019 to direct select, then to names already
--     loaded on the device, then "Blocked person". Unblock
--     works in every state.
--  3. Legacy profiles with date_of_birth NULL get age=NULL
--     here and drop out of Discover/Likes/like eligibility
--     until DOB is set (Edit Profile). Founder decision:
--     force legacy DOB (audit LOG-02) — this file assumes yes.
--  4. Direct profile select for matched/group people still
--     exposes granted columns (height_cm, summary_text,
--     looking_for, snoozed_until) even when show_* is off:
--     column grants cannot mask per-row, and v29 loads its
--     OWN profile with the same column list. Full masking
--     needs get_my_profile() RPC + narrower direct grants
--     in a frontend release. Audience is now small, not zero.
--  5. delete_my_account_data() is NOT revoked here: v29
--     still calls it. Revoke it only after the server-side
--     delete-account Edge Function is live (see
--     DELETE_ACCOUNT_SERVER.md). Its body is not in the repo;
--     inspect it with the preflight query below.
--
-- PREFLIGHT — run these FIRST, separately, save the output.
-- 019 drops EVERY existing policy on the core tables (that is
-- the point: an unknown permissive Phase-1 policy would OR
-- with the new ones). Snapshot before you drop.
--
--   -- a) existing policies + grants (save this output!)
--   select schemaname, tablename, policyname, cmd, roles, qual, with_check
--     from pg_policies where schemaname in ('public','storage')
--     order by tablename, policyname;
--   select table_name, grantee, privilege_type
--     from information_schema.role_table_grants
--     where table_schema='public' order by table_name, grantee;
--   select table_name, column_name, grantee, privilege_type
--     from information_schema.column_privileges
--     where table_schema='public' order by table_name, column_name;
--   -- b) core tables/columns/FKs actually present?
--   select table_name, column_name, data_type, is_nullable
--     from information_schema.columns where table_schema='public'
--     order by table_name, ordinal_position;
--   select conname, conrelid::regclass, confrelid::regclass,
--          pg_get_constraintdef(oid) from pg_constraint
--     where connamespace='public'::regnamespace and contype='f';
--   -- c) unknown function bodies (delete_my_account_data!)
--   select proname, pg_get_functiondef(oid) from pg_proc
--     where pronamespace='public'::regnamespace
--       and proname in ('delete_my_account_data');
--   -- d) duplicates that will make 019 abort (fix first;
--   --    photo slots: run SQL011)
--   select user_id, slot, count(*) from public.profile_photos
--     where slot is not null group by 1,2 having count(*)>1;
--   select user_id, count(*) from public.profile_photos
--     group by 1 having count(*)>6;
--   select blocker_id, blocked_id, count(*) from public.blocks
--     group by 1,2 having count(*)>1;
--   select liker_id, liked_id, count(*) from public.user_likes
--     group by 1,2 having count(*)>1;
--   select user_a, user_b, count(*) from public.matches
--     group by 1,2 having count(*)>1;
--   select reporter_id, reported_id, count(*) from public.reports
--     where status in ('open','reviewing') group by 1,2 having count(*)>1;
--   -- e) DOB/age state (019 nulls age where DOB is null)
--   select count(*) filter (where date_of_birth is null) as no_dob,
--          count(*) filter (where date_of_birth >
--            (now() at time zone 'Europe/Warsaw')::date - interval '18 years')
--            as under_18,
--          count(*) filter (where date_of_birth <=
--            (now() at time zone 'Europe/Warsaw')::date - interval '101 years')
--            as over_100
--     from public.profiles;
--   -- f) buckets private? (SQL016) + exposed API schemas:
--   select id, public from storage.buckets;
--   -- Dashboard > Settings > API: exposed schemas must be
--   -- ONLY public (019 helpers live in schema "private";
--   -- if private is exposed, they become RPC-callable).
--
-- Expect: Success. No rows returned. One transaction: any
-- error (e.g. duplicate slots) rolls everything back.
-- ============================================================

begin;
set local lock_timeout = '10s';
set local statement_timeout = '120s';

-- ------------------------------------------------------------
-- 1. Private helpers. Schema "private" is NOT exposed by
--    PostgREST (verify in dashboard), so authenticated can
--    EXECUTE these inside RLS policies but cannot call them
--    as RPC oracles. All are security definer with fixed
--    search_path; auth.uid() is read inside, never passed
--    for another user except where noted.
-- ------------------------------------------------------------
create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- Account status (SQL018). True when 018 has not run, so 019
-- policies degrade to pre-018 behaviour instead of breaking.
-- If 018 is run AFTER 019, re-run 019 (idempotent).
create or replace function private.can_interact(p_user_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
declare v_status text;
begin
  if p_user_id is null then return false; end if;
  if to_regclass('public.user_account_status') is null then
    return true;
  end if;
  execute 'select case when status = ''suspended''
             and suspended_until <= now() then ''active''
             else status end
           from public.user_account_status where user_id = $1'
    into v_status using p_user_id;
  return coalesce(v_status, 'active') in ('active', 'warned');
end $$;

create or replace function private.profile_exists(p_user_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if p_user_id is null or to_regclass('public.profiles') is null then
    return false;
  end if;
  return exists (select 1 from public.profiles where id = p_user_id);
end $$;

create or replace function private.is_blocked_either(p_a uuid, p_b uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if p_a is null or p_b is null
     or to_regclass('public.blocks') is null then
    return false;
  end if;
  return exists (select 1 from public.blocks b
    where (b.blocker_id = p_a and b.blocked_id = p_b)
       or (b.blocker_id = p_b and b.blocked_id = p_a));
end $$;

create or replace function private.is_matched(p_a uuid, p_b uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if p_a is null or p_b is null
     or to_regclass('public.matches') is null then
    return false;
  end if;
  return exists (select 1 from public.matches m
    where (m.user_a = p_a and m.user_b = p_b)
       or (m.user_a = p_b and m.user_b = p_a));
end $$;

create or replace function private.shares_joined_group(p_a uuid, p_b uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if p_a is null or p_b is null
     or to_regclass('public.group_members') is null then
    return false;
  end if;
  return exists (select 1 from public.group_members mine
    join public.group_members theirs
      on theirs.group_id = mine.group_id
    where mine.user_id = p_a and theirs.user_id = p_b
      and mine.status = 'joined' and theirs.status = 'joined');
end $$;

-- Join-request admin may see the requester's profile row
-- (v29 loadJoinRequests). Requester consented by requesting.
create or replace function private.is_join_request_admin(p_requester uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if auth.uid() is null or p_requester is null
     or to_regclass('public.group_members') is null then
    return false;
  end if;
  return exists (select 1 from public.group_members mine
    join public.group_members theirs
      on theirs.group_id = mine.group_id
    where mine.user_id = auth.uid() and mine.status = 'joined'
      and mine.role = 'admin'
      and theirs.user_id = p_requester
      and theirs.status = 'requested');
end $$;

-- Direct profile/photo-row visibility (SEC-03): matched,
-- shared joined group, or join-request admin; block always
-- wins; suspended/banned hidden both ways (SQL018 model).
-- Strangers use Discover/Likes RPCs only. Snooze does NOT
-- hide matched/group people (chats keep working).
create or replace function private.can_view_profile(p_owner uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if auth.uid() is null or p_owner is null
     or p_owner = auth.uid() then
    return false;
  end if;
  if private.is_blocked_either(auth.uid(), p_owner) then
    return false;
  end if;
  if not private.can_interact(auth.uid())
     or not private.can_interact(p_owner) then
    return false;
  end if;
  return private.is_matched(auth.uid(), p_owner)
      or private.shares_joined_group(auth.uid(), p_owner)
      or private.is_join_request_admin(p_owner);
end $$;

create or replace function private.is_match_participant(p_match_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
begin
  if auth.uid() is null or p_match_id is null
     or to_regclass('public.matches') is null then
    return false;
  end if;
  return exists (select 1 from public.matches m
    where m.id = p_match_id
      and (m.user_a = auth.uid() or m.user_b = auth.uid()));
end $$;

-- Read a match chat: participant and not blocked either way
-- (unblock restores). Moderation snapshots are security
-- definer and unaffected.
create or replace function private.can_read_match(p_match_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
declare v_a uuid; v_b uuid;
begin
  if auth.uid() is null or to_regclass('public.matches') is null then
    return false;
  end if;
  select user_a, user_b into v_a, v_b
    from public.matches where id = p_match_id;
  if v_a is null then return false; end if;
  if auth.uid() <> v_a and auth.uid() <> v_b then return false; end if;
  return not private.is_blocked_either(v_a, v_b);
end $$;

create or replace function private.can_message_match(p_match_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
declare v_a uuid; v_b uuid;
begin
  if auth.uid() is null or to_regclass('public.matches') is null then
    return false;
  end if;
  select user_a, user_b into v_a, v_b
    from public.matches where id = p_match_id;
  if v_a is null then return false; end if;
  if auth.uid() <> v_a and auth.uid() <> v_b then return false; end if;
  if private.is_blocked_either(v_a, v_b) then return false; end if;
  return private.can_interact(v_a) and private.can_interact(v_b);
end $$;

-- Storage signing for profile photos (replaces SQL016/018
-- can_view_profile_photo in the storage policy; the public
-- function is then revoked from authenticated, SEC-10).
-- Stranger + owner not snoozed stays allowed: Discover
-- signing needs it. Added vs 016/018: the object must be a
-- current profile photo / avatar of the owner, so orphaned
-- or deleted-row objects stop being signable.
create or replace function private.can_view_profile_photo_path(p_path text)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
declare v_owner uuid; v_snoozed timestamptz;
begin
  if auth.uid() is null or p_path is null
     or to_regclass('public.profiles') is null then
    return false;
  end if;
  begin
    v_owner := split_part(p_path, '/', 1)::uuid;
  exception when others then
    return false;
  end;
  if v_owner = auth.uid() then return true; end if;
  if not private.profile_exists(v_owner) then return false; end if;
  if exists (select 1 from information_schema.columns
              where table_schema = 'public'
                and table_name = 'profiles'
                and column_name = 'snoozed_until') then
    execute 'select snoozed_until from public.profiles where id = $1'
      into v_snoozed using v_owner;
  end if;
  if private.is_blocked_either(auth.uid(), v_owner) then
    return false;
  end if;
  if not private.can_interact(auth.uid())
     or not private.can_interact(v_owner) then
    return false;
  end if;
  if not ((v_snoozed is null or v_snoozed <= now())
       or private.is_matched(auth.uid(), v_owner)
       or private.shares_joined_group(auth.uid(), v_owner)) then
    return false;
  end if;
  if to_regclass('public.profile_photos') is not null and exists (
       select 1 from public.profile_photos ph
       where ph.user_id = v_owner
         and (ph.storage_path = p_path or ph.url = p_path)) then
    return true;
  end if;
  return exists (select 1 from public.profiles p
    where p.id = v_owner and p.avatar_url = p_path);
end $$;

-- Own-photo path check (SEC-04). storage_path must be the
-- strict "<uid>/<file>" form. url/avatar_url may also be a
-- legacy public URL of the same own folder (pre-SQL016 rows);
-- signed URLs and external URLs are rejected on write.
create or replace function private.is_own_photo_path(
  p_user_id uuid, p_value text, p_strict boolean default false)
returns boolean language plpgsql immutable
set search_path = public, private as $$
begin
  if p_user_id is null or p_value is null then return false; end if;
  if p_value like p_user_id::text || '/%'
     and length(p_value) > length(p_user_id::text) + 1
     and p_value not like '%..%'
     and p_value not like '%//%' then
    return true;
  end if;
  if p_strict then return false; end if;
  return p_value ~ ('^https://[^/]+/storage/v1/object/public/'
                    || 'profile-photos/' || p_user_id::text || '/[^?]+$');
end $$;

revoke all on function private.can_interact(uuid),
  private.profile_exists(uuid),
  private.is_blocked_either(uuid, uuid),
  private.is_matched(uuid, uuid),
  private.shares_joined_group(uuid, uuid),
  private.is_join_request_admin(uuid),
  private.can_view_profile(uuid),
  private.is_match_participant(uuid),
  private.can_read_match(uuid),
  private.can_message_match(uuid),
  private.can_view_profile_photo_path(text),
  private.is_own_photo_path(uuid, text, boolean)
  from public, anon;
grant execute on function private.can_interact(uuid),
  private.profile_exists(uuid),
  private.is_blocked_either(uuid, uuid),
  private.is_matched(uuid, uuid),
  private.shares_joined_group(uuid, uuid),
  private.is_join_request_admin(uuid),
  private.can_view_profile(uuid),
  private.is_match_participant(uuid),
  private.can_read_match(uuid),
  private.can_message_match(uuid),
  private.can_view_profile_photo_path(text),
  private.is_own_photo_path(uuid, text, boolean)
  to authenticated;

-- ------------------------------------------------------------
-- 2. Migration helpers (owner-only; not granted to anyone)
-- ------------------------------------------------------------
create or replace function private.grant_columns(
  p_table text, p_privilege text, p_columns text[])
returns void language plpgsql
set search_path = public, private as $$
declare v_cols text;
begin
  if to_regclass('public.' || p_table) is null then
    raise notice 'SQL019: table public.% missing, skipped grant %',
      p_table, p_privilege;
    return;
  end if;
  select string_agg(quote_ident(column_name), ', ')
    into v_cols
    from information_schema.columns
   where table_schema = 'public' and table_name = p_table
     and column_name = any (p_columns);
  if v_cols is null then
    raise notice 'SQL019: no grantable % columns on public.%',
      p_privilege, p_table;
    return;
  end if;
  execute format('grant %s (%s) on public.%I to authenticated',
                 p_privilege, v_cols, p_table);
end $$;

create or replace function private.drop_all_policies(p_table text)
returns void language plpgsql
set search_path = public, private as $$
declare pol record;
begin
  if to_regclass('public.' || p_table) is null then
    raise notice 'SQL019: table public.% missing, skipped', p_table;
    return;
  end if;
  execute format('alter table public.%I enable row level security',
                 p_table);
  for pol in select policyname from pg_policies
              where schemaname = 'public' and tablename = p_table
  loop
    execute format('drop policy if exists %I on public.%I',
                   pol.policyname, p_table);
  end loop;
  execute format(
    'revoke all on public.%I from public, anon, authenticated',
    p_table);
end $$;

revoke all on function private.grant_columns(text, text, text[]),
  private.drop_all_policies(text)
  from public, anon, authenticated;

-- ------------------------------------------------------------
-- 3. profile_photos.storage_path (SEC-16: SQL016 and the
--    frontend already reference it; no earlier file creates
--    it) + slot column if SQL010 never ran. Backfill paths.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.profile_photos') is not null then
    execute 'alter table public.profile_photos
               add column if not exists storage_path text,
               add column if not exists slot integer';
    execute $q$
      update public.profile_photos
         set storage_path = case
               when url like user_id::text || '/%' then url
               when url like '%/profile-photos/' || user_id::text || '/%'
                 then split_part(split_part(url, '/profile-photos/', 2), '?', 1)
               else storage_path end
       where storage_path is null and url is not null
    $q$;
  else
    raise notice 'SQL019: public.profile_photos missing, skipped';
  end if;
  if to_regclass('public.verification_requests') is not null then
    execute 'alter table public.verification_requests
               add column if not exists decided_by uuid';
  end if;
end $$;

-- ------------------------------------------------------------
-- 4. Duplicate preflight inside the transaction. Abort with
--    a clear message instead of a raw index error halfway.
--    Fix the data (photo slots: SQL011), then re-run 019.
-- ------------------------------------------------------------
do $$
declare v_n bigint;
begin
  if to_regclass('public.profile_photos') is not null then
    select count(*) into v_n from (
      select 1 from public.profile_photos
       where slot is not null
       group by user_id, slot having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate (user_id, slot) '
        'groups in profile_photos. Run SQL011 / fix data first.', v_n;
    end if;
    select count(*) into v_n from (
      select 1 from public.profile_photos
       where storage_path is not null
       group by storage_path having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate storage_path '
        'values in profile_photos. Dedupe rows first.', v_n;
    end if;
    select count(*) into v_n from (
      select 1 from public.profile_photos
       group by user_id having count(*) > 6) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % users have >6 profile '
        'photos. Trim to 6 first (SQL011 parks extras at '
        'slot null; those rows must be deleted).', v_n;
    end if;
  end if;
  if to_regclass('public.blocks') is not null then
    select count(*) into v_n from (
      select 1 from public.blocks
       group by blocker_id, blocked_id having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate block pairs. '
        'Dedupe public.blocks first.', v_n;
    end if;
  end if;
  if to_regclass('public.user_likes') is not null then
    select count(*) into v_n from (
      select 1 from public.user_likes
       group by liker_id, liked_id having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate like pairs. '
        'Dedupe public.user_likes first.', v_n;
    end if;
  end if;
  if to_regclass('public.matches') is not null then
    select count(*) into v_n from (
      select 1 from public.matches
       group by user_a, user_b having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate match pairs. '
        'Dedupe public.matches first (messages point at them).', v_n;
    end if;
  end if;
  if to_regclass('public.reports') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'reports'
                    and column_name = 'status') then
    select count(*) into v_n from (
      select 1 from public.reports
       where status in ('open', 'reviewing')
       group by reporter_id, reported_id having count(*) > 1) d;
    if v_n > 0 then
      raise exception 'SQL019 abort: % duplicate open reports '
        'per reporter/reported pair. Close duplicates first.', v_n;
    end if;
  end if;
end $$;

-- ------------------------------------------------------------
-- 5. Deny by default: enable RLS, drop EVERY existing policy
--    on core tables, revoke ALL privileges. Policies and
--    column grants below are then the only way in.
--    (No FORCE RLS: security-definer RPCs/triggers owned by
--    postgres must keep working; service_role bypasses RLS.)
-- ------------------------------------------------------------
select private.drop_all_policies(name) from unnest(array[
  'profiles', 'profile_photos', 'user_likes', 'matches',
  'messages', 'blocks', 'reports', 'group_reports',
  'feedback', 'verification_requests'
]) as t(name);

grant usage on schema public to authenticated;

-- Column grants = exactly what v29 app.js reads/writes.
-- Anything not listed (profiles.verified / is_visible /
-- show_profile / date_of_birth / email, report queue fields,
-- verification decision fields, feedback status, ...) is
-- not selectable/insertable/updatable by authenticated.

-- profiles: select = PROFILE_COLS; insert/update = the
-- registration/edit upsert fields + snooze + avatar sync.
-- age stays writable because v29 sends it in the upsert;
-- the trigger in section 7 overwrites it from DOB (or null).
select private.grant_columns('profiles', 'select', array[
  'id','first_name','age','location','avatar_url','bio',
  'interests','gender','looking_for','intention','verified',
  'studies_work','headline','education','languages',
  'height_cm','show_height','show_star','prompts',
  'summary_text','summary_visible','snoozed_until']);
select private.grant_columns('profiles', 'insert', array[
  'id','first_name','age','date_of_birth','gender',
  'looking_for','location','intention','interests','bio',
  'studies_work','avatar_url','last_active_at','headline',
  'education','languages','height_cm','show_height',
  'show_star','prompts','summary_text','summary_visible',
  'snoozed_until']);
select private.grant_columns('profiles', 'update', array[
  'id','first_name','age','date_of_birth','gender',
  'looking_for','location','intention','interests','bio',
  'studies_work','avatar_url','last_active_at','headline',
  'education','languages','height_cm','show_height',
  'show_star','prompts','summary_text','summary_visible',
  'snoozed_until']);
-- No direct DELETE on profiles: account deletion is the
-- server-side flow (DELETE_ACCOUNT_SERVER.md).

select private.grant_columns('profile_photos', 'select', array[
  'id','user_id','storage_path','url','position','is_primary',
  'slot','created_at']);
select private.grant_columns('profile_photos', 'insert', array[
  'user_id','storage_path','url','position','is_primary','slot']);
select private.grant_columns('profile_photos', 'update', array[
  'storage_path','url','position','is_primary','slot']);
do $$ begin
  if to_regclass('public.profile_photos') is not null then
    grant delete on public.profile_photos to authenticated;
  end if;
end $$;

-- user_likes: recipient may select likes (not passes) so the
-- realtime like toast can fire; column list is minimal.
select private.grant_columns('user_likes', 'select', array[
  'id','liker_id','liked_id','is_like','like_message','created_at']);
select private.grant_columns('user_likes', 'insert', array[
  'liker_id','liked_id','is_like','like_message']);
select private.grant_columns('user_likes', 'update', array[
  'is_like','like_message']);
-- No DELETE: delete_match RPC (security definer) owns that.

-- matches: read own only. Create/delete only via trigger /
-- delete_match RPC. No direct insert/update/delete grants.
select private.grant_columns('matches', 'select', array[
  'id','user_a','user_b','created_at']);

-- messages: direct insert is text only (body); voice rows
-- only via send_voice_message RPC. No UPDATE grant.
select private.grant_columns('messages', 'select', array[
  'id','match_id','sender_id','body','message_type',
  'audio_path','duration_seconds','created_at']);
select private.grant_columns('messages', 'insert', array[
  'match_id','sender_id','body']);
do $$ begin
  if to_regclass('public.messages') is not null then
    grant delete on public.messages to authenticated;
  end if;
end $$;

select private.grant_columns('blocks', 'select', array[
  'blocker_id','blocked_id','created_at']);
select private.grant_columns('blocks', 'insert', array[
  'blocker_id','blocked_id']);
do $$ begin
  if to_regclass('public.blocks') is not null then
    grant delete on public.blocks to authenticated;
  end if;
end $$;

-- reports / group_reports: insert-only for users. No select
-- (queue is a security-definer RPC), no update, no delete.
-- Queue/evidence/appeal columns are not insertable (SEC-13).
select private.grant_columns('reports', 'insert', array[
  'reporter_id','reported_id','reason','details']);
select private.grant_columns('group_reports', 'insert', array[
  'reporter_id','group_id','reported_user_id','reason','details']);

-- feedback: insert-only, own columns only (SEC-13).
select private.grant_columns('feedback', 'insert', array[
  'user_id','category','message','contact','language',
  'app_version']);

-- verification_requests: own select/insert/withdraw-delete;
-- decision columns not insertable, no update at all (SEC-12).
select private.grant_columns('verification_requests', 'select', array[
  'id','user_id','storage_path','pose','main_photo_url','status',
  'consent_at','consent_version','decision_reason','decided_at',
  'created_at']);
select private.grant_columns('verification_requests', 'insert', array[
  'user_id','storage_path','pose','main_photo_url','consent_at',
  'consent_version']);
do $$ begin
  if to_regclass('public.verification_requests') is not null then
    grant delete on public.verification_requests to authenticated;
  end if;
end $$;

-- ------------------------------------------------------------
-- 6. Own/participant policies (the only policies on these
--    tables after section 5). Guarded per table.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.profiles') is not null then
    create policy "profiles_select_scoped" on public.profiles
      for select to authenticated using (
        id = auth.uid() or private.can_view_profile(id));
    create policy "profiles_insert_own" on public.profiles
      for insert to authenticated with check (id = auth.uid());
    create policy "profiles_update_own" on public.profiles
      for update to authenticated
      using (id = auth.uid()) with check (id = auth.uid());
    -- No delete policy: server-side deletion only.
  end if;

  if to_regclass('public.profile_photos') is not null then
    create policy "profile_photos_select_scoped"
      on public.profile_photos
      for select to authenticated using (
        user_id = auth.uid() or private.can_view_profile(user_id));
    create policy "profile_photos_insert_own"
      on public.profile_photos
      for insert to authenticated
      with check (user_id = auth.uid());
    create policy "profile_photos_update_own"
      on public.profile_photos
      for update to authenticated
      using (user_id = auth.uid())
      with check (user_id = auth.uid());
    create policy "profile_photos_delete_own"
      on public.profile_photos
      for delete to authenticated using (user_id = auth.uid());
  end if;

  if to_regclass('public.user_likes') is not null then
    create policy "user_likes_select_own_or_received_like"
      on public.user_likes
      for select to authenticated using (
        liker_id = auth.uid()
        or (liked_id = auth.uid() and is_like = true));
    create policy "user_likes_insert_own" on public.user_likes
      for insert to authenticated
      with check (liker_id = auth.uid() and liked_id <> auth.uid());
    create policy "user_likes_update_own" on public.user_likes
      for update to authenticated
      using (liker_id = auth.uid())
      with check (liker_id = auth.uid() and liked_id <> auth.uid());
  end if;

  if to_regclass('public.matches') is not null then
    create policy "matches_select_participant" on public.matches
      for select to authenticated using (
        user_a = auth.uid() or user_b = auth.uid());
    -- No insert/update/delete policies: forged matches are
    -- impossible direct; trigger + delete_match RPC only.
  end if;

  if to_regclass('public.messages') is not null then
    create policy "messages_select_participant" on public.messages
      for select to authenticated using (
        private.can_read_match(match_id));
    if exists (select 1 from information_schema.columns
                where table_schema = 'public'
                  and table_name = 'messages'
                  and column_name = 'message_type') then
      create policy "messages_insert_sender" on public.messages
        for insert to authenticated with check (
          sender_id = auth.uid()
          and message_type = 'text'
          and private.can_message_match(match_id));
    else
      create policy "messages_insert_sender" on public.messages
        for insert to authenticated with check (
          sender_id = auth.uid()
          and private.can_message_match(match_id));
    end if;
    create policy "messages_delete_own" on public.messages
      for delete to authenticated using (sender_id = auth.uid());
    -- No update policy.
  end if;

  if to_regclass('public.blocks') is not null then
    create policy "blocks_select_own" on public.blocks
      for select to authenticated using (blocker_id = auth.uid());
    create policy "blocks_insert_own" on public.blocks
      for insert to authenticated with check (
        blocker_id = auth.uid()
        and blocked_id <> auth.uid()
        and private.profile_exists(blocked_id));
    create policy "blocks_delete_own" on public.blocks
      for delete to authenticated using (blocker_id = auth.uid());
  end if;

  if to_regclass('public.reports') is not null then
    create policy "reports_insert_own" on public.reports
      for insert to authenticated with check (
        reporter_id = auth.uid()
        and reported_id <> auth.uid()
        and private.profile_exists(reported_id));
    -- No select/update/delete policies for users.
  end if;

  if to_regclass('public.group_reports') is not null then
    create policy "group_reports_insert_own"
      on public.group_reports
      for insert to authenticated with check (
        reporter_id = auth.uid()
        and (reported_user_id is null
             or reported_user_id <> auth.uid()));
  end if;

  if to_regclass('public.feedback') is not null then
    create policy "feedback_insert_own" on public.feedback
      for insert to authenticated with check (user_id = auth.uid());
  end if;

  if to_regclass('public.verification_requests') is not null then
    create policy "verification_select_own"
      on public.verification_requests
      for select to authenticated using (user_id = auth.uid());
    create policy "verification_insert_own"
      on public.verification_requests
      for insert to authenticated with check (
        user_id = auth.uid()
        and storage_path like auth.uid()::text || '/%');
    create policy "verification_delete_pending_own"
      on public.verification_requests
      for delete to authenticated using (
        user_id = auth.uid() and status = 'pending');
    -- No update policy: status can never be self-granted.
  end if;
end $$;

-- ------------------------------------------------------------
-- 7. Uniqueness + shape constraints (duplicates pre-checked
--    in section 4). NOT VALID constraints enforce new/updated
--    rows without failing on legacy rows; validate them
--    after data cleanup (see verification queries).
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.profile_photos') is not null then
    create unique index if not exists profile_photos_user_slot_unique
      on public.profile_photos (user_id, slot)
      where slot is not null;
    create unique index if not exists profile_photos_storage_path_unique
      on public.profile_photos (storage_path)
      where storage_path is not null;
    if not exists (select 1 from pg_constraint
                    where conname = 'profile_photos_slot_range_019') then
      alter table public.profile_photos
        add constraint profile_photos_slot_range_019
        check (slot is null or slot between 0 and 5) not valid;
    end if;
    -- Deliberately NO unique(is_primary): v29 briefly holds
    -- two primaries during replace; slot 0 is the main photo.
  end if;
  if to_regclass('public.blocks') is not null then
    create unique index if not exists blocks_pair_unique
      on public.blocks (blocker_id, blocked_id);
  end if;
  if to_regclass('public.user_likes') is not null then
    create unique index if not exists user_likes_pair_unique
      on public.user_likes (liker_id, liked_id);
  end if;
  if to_regclass('public.matches') is not null then
    create unique index if not exists matches_pair_unique
      on public.matches (user_a, user_b);
    if not exists (select 1 from pg_constraint
                    where conname = 'matches_ordered_pair_019') then
      alter table public.matches
        add constraint matches_ordered_pair_019
        check (user_a < user_b) not valid;
    end if;
  end if;
  if to_regclass('public.reports') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'reports'
                    and column_name = 'status') then
    create unique index if not exists reports_open_unique
      on public.reports (reporter_id, reported_id)
      where status in ('open', 'reviewing');
  end if;
end $$;

-- ------------------------------------------------------------
-- 8. DOB / age enforcement (SEC-05). Age is derived in
--    Europe/Warsaw time, never trusted from the client:
--    DOB present -> age overwritten; DOB null -> age null
--    (profile incomplete, out of Discover/Likes/likes).
--    Range 18-100 enforced on write. Avatar must be an own
--    profile-photos path (SEC-04) when it changes.
-- ------------------------------------------------------------
create or replace function public.sync_profile_age() returns trigger
language plpgsql set search_path = public, private as $$
begin
  if new.date_of_birth is not null then
    new.age := extract(year from age(
      (now() at time zone 'Europe/Warsaw')::date,
      new.date_of_birth))::int;
  else
    new.age := null;
  end if;
  return new;
end $$;

create or replace function private.profiles_integrity_019()
returns trigger language plpgsql
set search_path = public, private as $$
declare v_today date := (now() at time zone 'Europe/Warsaw')::date;
begin
  if new.date_of_birth is not null
     and (new.date_of_birth > v_today - interval '18 years'
          or new.date_of_birth <= v_today - interval '101 years') then
    raise exception 'date_of_birth out of range (18-100)';
  end if;
  if new.avatar_url is not null
     and (tg_op = 'INSERT'
          or new.avatar_url is distinct from old.avatar_url)
     and not private.is_own_photo_path(new.id, new.avatar_url) then
    raise exception 'avatar_url must be your own profile photo';
  end if;
  if new.last_active_at is not null
     and new.last_active_at > now() + interval '5 minutes' then
    new.last_active_at := now();
  end if;
  return new;
end $$;
revoke all on function private.profiles_integrity_019()
  from public, anon, authenticated;

do $$
begin
  if to_regclass('public.profiles') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'profiles'
                    and column_name = 'date_of_birth') then
    drop trigger if exists profiles_sync_age on public.profiles;
    create trigger profiles_sync_age
      before insert or update on public.profiles
      for each row execute function public.sync_profile_age();
    drop trigger if exists profiles_integrity_019 on public.profiles;
    create trigger profiles_integrity_019
      before insert or update on public.profiles
      for each row execute function private.profiles_integrity_019();
    -- Replace the UTC current_date DOB check (003) with a
    -- Warsaw-date 18-100 range. NOT VALID: legacy rows are
    -- excluded by age=NULL below, not by failing this file.
    alter table public.profiles
      drop constraint if exists profiles_dob_check;
    if not exists (select 1 from pg_constraint
                    where conname = 'profiles_dob_range_019') then
      alter table public.profiles
        add constraint profiles_dob_range_019 check (
          date_of_birth is null
          or (date_of_birth <=
                (now() at time zone 'Europe/Warsaw')::date
                - interval '18 years'
              and date_of_birth >
                (now() at time zone 'Europe/Warsaw')::date
                - interval '101 years')) not valid;
    end if;
    -- One-time data fix: stored age must match DOB exactly.
    -- NOTE: fires profile update triggers; an unknown
    -- Phase-1 updated_at trigger would bump every row.
    update public.profiles
       set age = case when date_of_birth is null then null
                      else extract(year from age(
                        (now() at time zone 'Europe/Warsaw')::date,
                        date_of_birth))::int end
     where age is distinct from
       case when date_of_birth is null then null
            else extract(year from age(
              (now() at time zone 'Europe/Warsaw')::date,
              date_of_birth))::int end;
  end if;
end $$;

-- Verified badge pauses when the main photo changes via
-- profiles.avatar_url (re-assert SQL010/015) ...
create or replace function public.pause_verified_on_main_change()
returns trigger language plpgsql security definer
set search_path = public, private as $$
begin
  if old.verified and new.avatar_url is distinct from old.avatar_url then
    new.verified := false;
  end if;
  return new;
end $$;
do $$
begin
  if to_regclass('public.profiles') is not null
     and exists (select 1 from information_schema.columns
                  where table_schema = 'public'
                    and table_name = 'profiles'
                    and column_name in ('verified', 'avatar_url')
                  group by table_name having count(*) = 2) then
    drop trigger if exists profiles_pause_verified on public.profiles;
    create trigger profiles_pause_verified
      before update of avatar_url on public.profiles
      for each row execute function public.pause_verified_on_main_change();
  end if;
end $$;

-- ------------------------------------------------------------
-- 9. profile_photos integrity (SEC-04): own-path only, cap
--    6, and ANY main-photo change through the photo row
--    (insert/update/delete of slot 0 / primary) pauses the
--    verified badge. Non-main changes do not.
-- ------------------------------------------------------------
create or replace function private.profile_photos_integrity_019()
returns trigger language plpgsql security definer
set search_path = public, private as $$
declare
  v_user uuid := coalesce(new.user_id, old.user_id);
  v_old_main boolean;
  v_new_main boolean;
begin
  if tg_op = 'INSERT' then
    -- Serialize cap checks per user.
    perform pg_advisory_xact_lock(
      hashtextextended('chance-photos:' || new.user_id::text, 0));
    if (select count(*) from public.profile_photos
         where user_id = new.user_id) >= 6 then
      raise exception 'photo limit reached (6)';
    end if;
    if new.storage_path is not null
       and not private.is_own_photo_path(
             new.user_id, new.storage_path, true) then
      raise exception 'storage_path must be your own photo path';
    end if;
    if new.url is not null
       and not private.is_own_photo_path(new.user_id, new.url) then
      raise exception 'url must be your own profile photo';
    end if;
    if new.storage_path is not null and new.url is not null
       and new.url like new.user_id::text || '/%'
       and new.url <> new.storage_path then
      raise exception 'url and storage_path must match';
    end if;
    if new.storage_path is null and new.url is null then
      raise exception 'photo path required';
    end if;
    -- Keep the two path columns in sync for new rows.
    if new.storage_path is null
       and new.url like new.user_id::text || '/%' then
      new.storage_path := new.url;
    end if;
    if new.url is null then
      new.url := new.storage_path;
    end if;
  elsif tg_op = 'UPDATE' then
    if new.user_id is distinct from old.user_id then
      raise exception 'photo owner cannot change';
    end if;
    if new.storage_path is distinct from old.storage_path
       and new.storage_path is not null
       and not private.is_own_photo_path(
             new.user_id, new.storage_path, true) then
      raise exception 'storage_path must be your own photo path';
    end if;
    if new.url is distinct from old.url
       and new.url is not null
       and not private.is_own_photo_path(new.user_id, new.url) then
      raise exception 'url must be your own profile photo';
    end if;
    if (new.storage_path is distinct from old.storage_path
        or new.url is distinct from old.url)
       and new.storage_path is not null and new.url is not null
       and new.url like new.user_id::text || '/%'
       and new.url <> new.storage_path then
      raise exception 'url and storage_path must match';
    end if;
  end if;

  -- chance_reorder_my_photos parks slots at NULL inside one
  -- transaction and pauses the badge itself if the main
  -- photo actually changes; skip per-row pausing there.
  if coalesce(current_setting('chance.skip_photo_pause', true), '')
       = 'on' then
    return coalesce(new, old);
  end if;
  v_old_main := tg_op <> 'INSERT'
    and (coalesce(old.is_primary, false) or old.slot = 0);
  v_new_main := tg_op <> 'DELETE'
    and (coalesce(new.is_primary, false) or new.slot = 0);
  if tg_op = 'INSERT' and v_new_main then
    update public.profiles set verified = false
     where id = v_user and verified;
  elsif tg_op = 'DELETE' and v_old_main then
    update public.profiles set verified = false
     where id = v_user and verified;
  elsif tg_op = 'UPDATE' and (v_old_main or v_new_main)
     and (new.url is distinct from old.url
          or new.storage_path is distinct from old.storage_path
          or new.is_primary is distinct from old.is_primary
          or new.slot is distinct from old.slot) then
    update public.profiles set verified = false
     where id = v_user and verified;
  end if;
  return coalesce(new, old);
end $$;
revoke all on function private.profile_photos_integrity_019()
  from public, anon, authenticated;

do $$
begin
  if to_regclass('public.profile_photos') is not null
     and to_regclass('public.profiles') is not null then
    drop trigger if exists profile_photos_integrity_019
      on public.profile_photos;
    create trigger profile_photos_integrity_019
      before insert or update or delete on public.profile_photos
      for each row
      execute function private.profile_photos_integrity_019();
  end if;
end $$;

-- Photo order / replace as single transactions, so the
-- unique slot index + cap do not break Make-main / Move /
-- Replace once the frontend calls these (prerequisite).
create or replace function public.chance_reorder_my_photos(
  p_photo_ids uuid[])
returns boolean language plpgsql security definer
set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
  v_count integer;
  v_main_path text;
  i integer;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if p_photo_ids is null
     or array_length(p_photo_ids, 1) is null
     or array_length(p_photo_ids, 1) > 6 then
    raise exception 'photo list must have 1-6 photos';
  end if;
  if (select count(distinct x) from unnest(p_photo_ids) x)
       <> array_length(p_photo_ids, 1) then
    raise exception 'duplicate photo in list';
  end if;
  select count(*) into v_count from public.profile_photos
   where user_id = v_uid and id = any (p_photo_ids);
  if v_count <> array_length(p_photo_ids, 1) then
    raise exception 'photo not found';
  end if;
  if (select count(*) from public.profile_photos
       where user_id = v_uid) <> v_count then
    raise exception 'list must contain all your photos';
  end if;
  -- Park slots at NULL first: unique index is partial.
  -- Per-row verified-pause is skipped for this transaction;
  -- the avatar_url update below pauses the badge if (and
  -- only if) the main photo path actually changes.
  perform set_config('chance.skip_photo_pause', 'on', true);
  update public.profile_photos
     set slot = null, is_primary = false
   where user_id = v_uid;
  for i in 1 .. array_length(p_photo_ids, 1) loop
    update public.profile_photos
       set slot = i - 1, position = i - 1, is_primary = (i = 1)
     where id = p_photo_ids[i] and user_id = v_uid;
  end loop;
  select coalesce(storage_path, url) into v_main_path
    from public.profile_photos
   where id = p_photo_ids[1] and user_id = v_uid;
  update public.profiles set avatar_url = v_main_path
   where id = v_uid;
  return true;
end $$;
revoke all on function public.chance_reorder_my_photos(uuid[])
  from public, anon;
grant execute on function public.chance_reorder_my_photos(uuid[])
  to authenticated;

create or replace function public.chance_replace_my_photo(
  p_photo_id uuid, p_storage_path text)
returns boolean language plpgsql security definer
set search_path = public, private as $$
declare
  v_uid uuid := auth.uid();
  v_is_main boolean;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if not private.is_own_photo_path(v_uid, p_storage_path, true) then
    raise exception 'storage_path must be your own photo path';
  end if;
  update public.profile_photos
     set storage_path = p_storage_path, url = p_storage_path
   where id = p_photo_id and user_id = v_uid
   returning (coalesce(is_primary, false) or slot = 0)
     into v_is_main;
  if not found then raise exception 'photo not found'; end if;
  if v_is_main then
    update public.profiles set avatar_url = p_storage_path
     where id = v_uid;
  end if;
  return true;
end $$;
revoke all on function public.chance_replace_my_photo(uuid, text)
  from public, anon;
grant execute on function public.chance_replace_my_photo(uuid, text)
  to authenticated;

-- Blocked-people list (v32): direct profile select cannot see
-- blocked people (block wins in can_view_profile), so return
-- the minimum the list renders, only for people the caller
-- themselves blocked. No looking_for/location/bio leakage.
create or replace function public.get_blocked_profiles()
returns table (id uuid, first_name text, age integer,
               avatar_url text)
language plpgsql stable security definer
set search_path = public, private as $$
begin
  if auth.uid() is null then return; end if;
  return query
    select p.id, p.first_name, p.age, p.avatar_url
      from public.blocks b
      join public.profiles p on p.id = b.blocked_id
     where b.blocker_id = auth.uid();
end $$;
revoke all on function public.get_blocked_profiles()
  from public, anon;
grant execute on function public.get_blocked_profiles()
  to authenticated;

-- ------------------------------------------------------------
-- 10. Like eligibility (SEC-01 identity, SEC-05 DOB +
--     completeness). Preserves SQL014 snooze + reciprocal
--     looking-for and SQL018 account-status behaviour.
--     Passes stay allowed for ineligible pairs (only identity,
--     block and restricted-account checks apply).
-- ------------------------------------------------------------
create or replace function public.validate_like() returns trigger
language plpgsql security definer
set search_path = public, private as $$
declare v_today date := (now() at time zone 'Europe/Warsaw')::date;
begin
  if auth.uid() is not null and new.liker_id <> auth.uid() then
    raise exception 'liker must be the signed-in user';
  end if;
  if new.liker_id = new.liked_id then
    raise exception 'cannot swipe yourself';
  end if;
  if not private.can_interact(new.liker_id) then
    raise exception 'account restricted';
  end if;
  if private.is_blocked_either(new.liker_id, new.liked_id) then
    raise exception 'blocked';
  end if;
  if new.is_like and not exists (
    select 1 from public.profiles me
    join public.profiles p on p.id = new.liked_id
    where me.id = new.liker_id
      and private.can_interact(me.id)
      and private.can_interact(p.id)
      and (me.snoozed_until is null or me.snoozed_until <= now())
      and (p.snoozed_until is null or p.snoozed_until <= now())
      -- Both complete, both DOB-proven 18-100 (SEC-05).
      and me.first_name is not null and p.first_name is not null
      and me.location is not null and p.location is not null
      and me.intention is not null and p.intention is not null
      and me.avatar_url is not null and p.avatar_url is not null
      and jsonb_array_length(coalesce(me.interests, '[]'::jsonb)) > 0
      and jsonb_array_length(coalesce(p.interests, '[]'::jsonb)) > 0
      and me.date_of_birth is not null
      and p.date_of_birth is not null
      and extract(year from age(v_today, me.date_of_birth))
            between 18 and 100
      and extract(year from age(v_today, p.date_of_birth))
            between 18 and 100
      and me.gender is not null and p.gender is not null
      and cardinality(me.looking_for) > 0
      and cardinality(p.looking_for) > 0
      and (case p.gender when 'Man' then 'Men'
                         when 'Woman' then 'Women'
                         else 'Others' end) = any (me.looking_for)
      and (case me.gender when 'Man' then 'Men'
                          when 'Woman' then 'Women'
                          else 'Others' end) = any (p.looking_for)
  ) then
    raise exception 'not eligible';
  end if;
  return new;
end $$;

do $$
begin
  if to_regclass('public.user_likes') is not null
     and to_regclass('public.profiles') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public'
             and table_name = 'profiles'
             and column_name in ('snoozed_until', 'date_of_birth',
               'gender', 'looking_for', 'intention', 'interests',
               'avatar_url', 'first_name', 'location')) = 9 then
    drop trigger if exists user_likes_validate on public.user_likes;
    create trigger user_likes_validate
      before insert or update on public.user_likes
      for each row execute function public.validate_like();
  else
    raise notice 'SQL019: validate_like trigger skipped '
      '(profiles columns missing — run 003/013/014 first)';
  end if;
end $$;

-- Discover / Likes wrappers: only when SQL018 renamed the
-- originals to *_unfiltered. Adds DOB + completeness for
-- BOTH sides on top of SQL018 status filtering. If the
-- unfiltered functions do not exist, 018 has not run:
-- warn and skip rather than guessing the current body.
do $$
begin
  if to_regprocedure(
       'public.get_discover_profiles_v2_unfiltered(integer,integer,integer,boolean,jsonb)')
       is not null
     and to_regprocedure('public.get_likes_received_unfiltered(integer)')
       is not null then
    execute $fn$
      create or replace function public.get_discover_profiles_v2(
        p_limit integer default 20, p_age_min integer default 18,
        p_age_max integer default 100,
        p_verified_only boolean default false,
        p_interests jsonb default '[]'::jsonb)
      returns table(id uuid, first_name text, age integer,
        location text, avatar_url text, bio text, interests jsonb,
        gender text, intention text, verified boolean,
        studies_work text, photos jsonb, last_active_at timestamptz,
        headline text, education text, languages text[],
        height_cm integer, show_height boolean, star_sign text,
        prompts jsonb, summary_text text, summary_visible boolean)
      language sql stable security definer
      set search_path = public, private as $body$
        select d.* from public.get_discover_profiles_v2_unfiltered(
            50, p_age_min, p_age_max, p_verified_only, p_interests) d
        join public.profiles p on p.id = d.id
        join public.profiles me on me.id = auth.uid()
        where private.can_interact(auth.uid())
          and private.can_interact(d.id)
          and p.date_of_birth is not null
          and me.date_of_birth is not null
          and extract(year from age(
                (now() at time zone 'Europe/Warsaw')::date,
                p.date_of_birth)) between 18 and 100
          and extract(year from age(
                (now() at time zone 'Europe/Warsaw')::date,
                me.date_of_birth)) between 18 and 100
          and p.first_name is not null and p.location is not null
          and p.intention is not null and p.avatar_url is not null
          and jsonb_array_length(coalesce(p.interests, '[]'::jsonb)) > 0
          and me.first_name is not null and me.location is not null
          and me.intention is not null and me.avatar_url is not null
          and jsonb_array_length(coalesce(me.interests, '[]'::jsonb)) > 0
          and cardinality(coalesce(me.looking_for, '{}')) > 0
          and cardinality(coalesce(p.looking_for, '{}')) > 0
        limit greatest(1, least(coalesce(p_limit, 20), 50))
      $body$
    $fn$;
    execute $fn$
      create or replace function public.get_likes_received(
        p_limit integer default 50)
      returns table(id uuid, first_name text, age integer,
        location text, avatar_url text, bio text, interests jsonb,
        gender text, intention text, verified boolean,
        studies_work text, photos jsonb, like_message text,
        liked_at timestamptz, headline text, education text,
        languages text[], height_cm integer, show_height boolean,
        star_sign text, prompts jsonb, summary_text text,
        summary_visible boolean)
      language sql stable security definer
      set search_path = public, private as $body$
        select l.* from public.get_likes_received_unfiltered(100) l
        join public.profiles p on p.id = l.id
        join public.profiles me on me.id = auth.uid()
        where private.can_interact(auth.uid())
          and private.can_interact(l.id)
          and p.date_of_birth is not null
          and me.date_of_birth is not null
          and extract(year from age(
                (now() at time zone 'Europe/Warsaw')::date,
                p.date_of_birth)) between 18 and 100
          and extract(year from age(
                (now() at time zone 'Europe/Warsaw')::date,
                me.date_of_birth)) between 18 and 100
          and p.first_name is not null and p.avatar_url is not null
          and me.first_name is not null and me.avatar_url is not null
        limit greatest(1, least(coalesce(p_limit, 50), 100))
      $body$
    $fn$;
    revoke all on function
      public.get_discover_profiles_v2_unfiltered(integer,integer,integer,boolean,jsonb),
      public.get_likes_received_unfiltered(integer)
      from public, anon, authenticated;
    revoke all on function
      public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb),
      public.get_likes_received(integer)
      from public, anon;
    grant execute on function
      public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb),
      public.get_likes_received(integer)
      to authenticated;
  else
    raise notice 'SQL019: Discover/Likes wrappers skipped '
      '(SQL018 unfiltered functions missing — run 018, '
      'then re-run 019)';
  end if;
end $$;

-- ------------------------------------------------------------
-- 11. Server-forced fields + rate limits (SEC-12, SEC-13).
--     Column grants already stop clients setting these;
--     triggers also fix defaults/timestamps server-side.
--     Rate caps are founder-adjustable starting points:
--     reports 20/day, group reports 20/day, feedback 10/day.
-- ------------------------------------------------------------
create or replace function private.reports_force_019()
returns trigger language plpgsql security definer
set search_path = public, private as $$
begin
  if (select count(*) from public.reports
       where reporter_id = new.reporter_id
         and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today';
  end if;
  new.status := 'open';
  new.created_at := now();
  -- evidence_snapshot is set by SQL018 capture trigger
  -- (fires first, alphabetical) and is NOT touched here.
  return new;
end $$;

create or replace function private.group_reports_force_019()
returns trigger language plpgsql security definer
set search_path = public, private as $$
begin
  if (select count(*) from public.group_reports
       where reporter_id = new.reporter_id
         and created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many reports today';
  end if;
  new.status := 'open';
  new.created_at := now();
  return new;
end $$;

create or replace function private.feedback_force_019()
returns trigger language plpgsql security definer
set search_path = public, private as $$
begin
  if (select count(*) from public.feedback
       where user_id = new.user_id
         and created_at > now() - interval '1 day') >= 10 then
    raise exception 'too many feedback messages today';
  end if;
  new.status := 'new';
  new.created_at := now();
  return new;
end $$;

revoke all on function private.reports_force_019(),
  private.group_reports_force_019(),
  private.feedback_force_019()
  from public, anon, authenticated;

do $$
begin
  if to_regclass('public.reports') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'reports'
             and column_name in ('status', 'created_at')) = 2 then
    drop trigger if exists reports_force_019 on public.reports;
    create trigger reports_force_019
      before insert on public.reports
      for each row execute function private.reports_force_019();
  end if;
  if to_regclass('public.group_reports') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public'
             and table_name = 'group_reports'
             and column_name in ('status', 'created_at')) = 2 then
    drop trigger if exists group_reports_force_019
      on public.group_reports;
    create trigger group_reports_force_019
      before insert on public.group_reports
      for each row
      execute function private.group_reports_force_019();
  end if;
  if to_regclass('public.feedback') is not null
     and (select count(*) from information_schema.columns
           where table_schema = 'public' and table_name = 'feedback'
             and column_name in ('status', 'created_at')) = 2 then
    drop trigger if exists feedback_force_019 on public.feedback;
    create trigger feedback_force_019
      before insert on public.feedback
      for each row execute function private.feedback_force_019();
  end if;
end $$;

-- Verification: attempt log survives withdraw-delete, so the
-- 5/day cap cannot be reset by deleting pending requests.
create table if not exists private.verification_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  created_at timestamptz not null default now()
);
create index if not exists verification_attempts_user_created
  on private.verification_attempts (user_id, created_at desc);
alter table private.verification_attempts enable row level security;
revoke all on private.verification_attempts
  from public, anon, authenticated;
do $$
begin
  -- Cascade with profile deletion (server delete flow).
  if to_regclass('public.profiles') is not null
     and not exists (select 1 from pg_constraint
                      where conname =
                        'verification_attempts_user_fk_019') then
    alter table private.verification_attempts
      add constraint verification_attempts_user_fk_019
      foreign key (user_id) references public.profiles(id)
      on delete cascade;
  end if;
end $$;

create or replace function public.verification_rate_limit()
returns trigger language plpgsql security definer
set search_path = public, private as $$
begin
  if (select count(*) from private.verification_attempts
       where user_id = new.user_id
         and created_at > now() - interval '1 day') >= 5 then
    raise exception 'Too many verification attempts today';
  end if;
  insert into private.verification_attempts (user_id)
  values (new.user_id);
  return new;
end $$;

create or replace function private.verification_force_019()
returns trigger language plpgsql security definer
set search_path = public, private as $$
declare v_avatar text;
begin
  select avatar_url into v_avatar
    from public.profiles where id = new.user_id;
  if v_avatar is null then
    raise exception 'main photo required before verification';
  end if;
  if not exists (select 1 from storage.objects o
                  where o.bucket_id = 'verification-live'
                    and o.name = new.storage_path) then
    raise exception 'live photo not uploaded';
  end if;
  -- Server snapshot: client-supplied main_photo_url ignored.
  new.main_photo_url := v_avatar;
  new.status := 'pending';
  new.consent_at := now();
  new.created_at := now();
  new.decision_reason := null;
  new.decided_at := null;
  new.photo_deleted_at := null;
  new.decided_by := null;
  return new;
end $$;
revoke all on function private.verification_force_019()
  from public, anon, authenticated;

do $$
begin
  if to_regclass('public.verification_requests') is not null then
    drop trigger if exists verification_rate_limit
      on public.verification_requests;
    create trigger verification_rate_limit
      before insert on public.verification_requests
      for each row execute function public.verification_rate_limit();
    drop trigger if exists verification_force_019
      on public.verification_requests;
    create trigger verification_force_019
      before insert on public.verification_requests
      for each row
      execute function private.verification_force_019();
  end if;
end $$;

-- Decision: service-role only (re-asserted), refuses to
-- approve if the main photo changed since submission, and
-- records the decider when there is one (dashboard = null).
create or replace function public.decide_verification(
  p_request_id uuid, p_approve boolean, p_reason text default null)
returns void language plpgsql security definer
set search_path = public, private as $$
declare
  v_user uuid;
  v_snapshot text;
  v_current text;
begin
  select user_id, main_photo_url into v_user, v_snapshot
    from public.verification_requests
   where id = p_request_id and status = 'pending'
   for update;
  if v_user is null then
    raise exception 'Request not pending';
  end if;
  select avatar_url into v_current
    from public.profiles where id = v_user;
  if p_approve and v_current is distinct from v_snapshot then
    raise exception 'main photo changed since verification request';
  end if;
  update public.verification_requests
     set status = case when p_approve then 'approved'
                       else 'rejected' end,
         decision_reason = p_reason,
         decided_at = now(),
         decided_by = auth.uid()
   where id = p_request_id;
  update public.profiles set verified = p_approve where id = v_user;
end $$;
revoke all on function public.decide_verification(uuid, boolean, text)
  from public, anon, authenticated;
grant execute on function public.decide_verification(uuid, boolean, text)
  to service_role;

-- Marking the live photo deleted now verifies it is gone.
create or replace function public.mark_verification_photo_deleted(
  p_request_id uuid)
returns void language plpgsql security definer
set search_path = public, private as $$
declare v_path text;
begin
  select storage_path into v_path
    from public.verification_requests
   where id = p_request_id and decided_at is not null;
  if v_path is null then
    raise exception 'Request not decided';
  end if;
  if v_path not like 'deleted:%' and exists (
       select 1 from storage.objects o
        where o.bucket_id = 'verification-live'
          and o.name = v_path) then
    raise exception 'live photo still exists in storage';
  end if;
  update public.verification_requests
     set photo_deleted_at = now(),
         storage_path = 'deleted:' || id::text
   where id = p_request_id;
end $$;
revoke all on function
  public.mark_verification_photo_deleted(uuid)
  from public, anon, authenticated;
grant execute on function
  public.mark_verification_photo_deleted(uuid)
  to service_role;

-- ------------------------------------------------------------
-- 12. Oracle functions (SEC-10). Helpers that RLS policies
--     call must stay executable by authenticated, so they
--     are self-guarded: asking about anyone but yourself
--     returns false. Internal security-definer callers all
--     pass auth.uid() (checked against SQL003-018 + app.js).
--     account_status_of / account_can_interact are called
--     server-side about OTHER users (Discover wrapper,
--     validate_like, moderation), so they cannot self-guard;
--     instead authenticated EXECUTE is revoked after the
--     policies that referenced them are replaced below.
--     Nested calls from security-definer functions run as
--     the function owner and keep working.
-- ------------------------------------------------------------
do $$
begin
  if to_regclass('public.group_members') is not null then
    execute $fn$
      create or replace function public.is_group_member(
        p_group_id uuid, p_user_id uuid default auth.uid())
      returns boolean language sql stable security definer
      set search_path = public, private as $body$
        select p_user_id is not null
           and (auth.uid() is null or p_user_id = auth.uid())
           and exists (select 1 from public.group_members
                        where group_id = p_group_id
                          and user_id = p_user_id
                          and status = 'joined')
      $body$
    $fn$;
    execute $fn$
      create or replace function public.is_group_admin(
        p_group_id uuid, p_user_id uuid default auth.uid())
      returns boolean language sql stable security definer
      set search_path = public, private as $body$
        select p_user_id is not null
           and (auth.uid() is null or p_user_id = auth.uid())
           and exists (select 1 from public.group_members
                        where group_id = p_group_id
                          and user_id = p_user_id
                          and status = 'joined' and role = 'admin')
      $body$
    $fn$;
    revoke all on function public.is_group_member(uuid, uuid),
      public.is_group_admin(uuid, uuid) from public, anon;
    grant execute on function public.is_group_member(uuid, uuid),
      public.is_group_admin(uuid, uuid) to authenticated;
  end if;

  if to_regclass('public.matches') is not null then
    execute $fn$
      create or replace function public.is_match_participant(
        p_match_id uuid, p_user_id uuid default auth.uid())
      returns boolean language sql stable security definer
      set search_path = public, private as $body$
        select p_user_id is not null
           and (auth.uid() is null or p_user_id = auth.uid())
           and exists (select 1 from public.matches m
                        where m.id = p_match_id
                          and (m.user_a = p_user_id
                               or m.user_b = p_user_id))
      $body$
    $fn$;
    revoke all on function public.is_match_participant(uuid, uuid)
      from public, anon;
    grant execute on function public.is_match_participant(uuid, uuid)
      to authenticated;
  end if;

  if to_regclass('public.user_roles') is not null then
    execute $fn$
      create or replace function public.is_moderator(
        p_user_id uuid default auth.uid())
      returns boolean language sql stable security definer
      set search_path = public, private as $body$
        select p_user_id is not null
           and (auth.uid() is null or p_user_id = auth.uid())
           and exists (select 1 from public.user_roles
                        where user_id = p_user_id
                          and role in ('admin', 'moderator'))
      $body$
    $fn$;
    execute $fn$
      create or replace function public.is_admin(
        p_user_id uuid default auth.uid())
      returns boolean language sql stable security definer
      set search_path = public, private as $body$
        select p_user_id is not null
           and (auth.uid() is null or p_user_id = auth.uid())
           and exists (select 1 from public.user_roles
                        where user_id = p_user_id
                          and role = 'admin')
      $body$
    $fn$;
    revoke all on function public.is_moderator(uuid),
      public.is_admin(uuid) from public, anon;
    grant execute on function public.is_moderator(uuid),
      public.is_admin(uuid) to authenticated;
  end if;
end $$;

-- Voice path helper: self-guard + block revokes match voice
-- signing (SEC-14). Group semantics unchanged from SQL009
-- (joined member, group not ended — ended-group voice
-- history stays unsignable; known residual, see audit).
create or replace function public.can_access_voice_path(
  p_path text, p_user_id uuid)
returns boolean language plpgsql stable security definer
set search_path = public, private as $$
declare
  v_kind text := split_part(coalesce(p_path, ''), '/', 1);
  v_conv text := split_part(coalesce(p_path, ''), '/', 2);
  v_owner text := split_part(coalesce(p_path, ''), '/', 3);
  v_file text := split_part(coalesce(p_path, ''), '/', 4);
  v_uuid_re constant text :=
    '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
  v_a uuid;
  v_b uuid;
begin
  if p_user_id is null then return false; end if;
  if auth.uid() is not null and p_user_id <> auth.uid() then
    return false;
  end if;
  if v_file = '' or split_part(p_path, '/', 5) <> '' then
    return false;
  end if;
  if v_conv !~* v_uuid_re or v_owner !~* v_uuid_re then
    return false;
  end if;
  if v_kind = 'match' then
    select user_a, user_b into v_a, v_b
      from public.matches where id = v_conv::uuid;
    if v_a is null then return false; end if;
    if p_user_id <> v_a and p_user_id <> v_b then
      return false;
    end if;
    return not private.is_blocked_either(v_a, v_b);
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
returns boolean language sql stable security definer
set search_path = public, private as $$
  select public.can_access_voice_path(p_path, auth.uid());
$$;

revoke all on function public.can_access_voice_path(text, uuid),
  public.can_access_voice_path(text) from public, anon;
grant execute on function public.can_access_voice_path(text, uuid),
  public.can_access_voice_path(text) to authenticated;

-- Replace policies that referenced account_can_interact /
-- can_view_profile_photo, then revoke those oracles.
do $$
begin
  if to_regclass('public.group_members') is not null then
    drop policy if exists "group_members_select"
      on public.group_members;
    create policy "group_members_select" on public.group_members
      for select to authenticated using (
        user_id = auth.uid()
        or (private.can_interact(auth.uid())
            and (public.is_group_admin(group_id)
                 or (status = 'joined'
                     and public.is_group_member(group_id)))));
  end if;
  if to_regclass('public.group_messages') is not null then
    drop policy if exists "group_messages_select_member"
      on public.group_messages;
    create policy "group_messages_select_member"
      on public.group_messages
      for select to authenticated using (
        private.can_interact(auth.uid())
        and public.is_group_member(group_id));
  end if;
  if exists (select 1 from pg_policies
              where schemaname = 'storage'
                and tablename = 'objects'
                and policyname = 'profile_photos_select_private') then
    drop policy "profile_photos_select_private" on storage.objects;
    create policy "profile_photos_select_private"
      on storage.objects
      for select to authenticated using (
        bucket_id = 'profile-photos'
        and private.can_view_profile_photo_path(name));
  else
    raise notice 'SQL019: profile-photos storage select policy '
      'not found (SQL016 not run?) — bucket privacy unchanged';
  end if;
end $$;

do $$
declare fn record;
begin
  for fn in
    select p.oid::regprocedure as sig
      from pg_proc p
     where p.pronamespace = 'public'::regnamespace
       and p.proname in (
         'account_status_of', 'account_can_interact',
         'moderation_role', 'can_view_profile_photo',
         'moderation_profile_snapshot',
         'get_discover_profiles_v2_unfiltered',
         'get_likes_received_unfiltered',
         'get_groups_unfiltered',
         -- trigger-only functions: never RPCs
         'validate_like', 'sync_profile_age',
         'pause_verified_on_main_change',
         'verification_rate_limit',
         'create_match_on_mutual_like', 'force_created_at',
         'enforce_message_account_status',
         'enforce_group_message_account_status',
         'enforce_group_account_status',
         'enforce_group_member_account_status',
         'enforce_match_account_status',
         'enforce_profile_account_status',
         'enforce_photo_account_status',
         'capture_report_evidence',
         'capture_group_report_evidence',
         'moderation_actions_immutable',
         'require_moderator')
  loop
    execute format('revoke all on function %s '
                   'from public, anon, authenticated', fn.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';

commit;

-- ============================================================
-- VERIFICATION — run separately AFTER 019, as dashboard
-- admin first, then as two test accounts via direct API
-- (anon key + each user's JWT; never service_role).
--
-- A. Shape checks (dashboard):
--   select tablename, policyname, cmd from pg_policies
--     where schemaname='public' order by 1,2;
--   -- expect: only the 019 policies on core tables;
--   -- no policy with qual='true' on core tables.
--   select table_name, column_name, privilege_type
--     from information_schema.column_privileges
--     where table_schema='public' and grantee='authenticated'
--     order by 1,2,3;
--   -- expect: no verified/is_visible/show_profile insert or
--   -- update, no date_of_birth select, no report queue cols.
--   select relname, relrowsecurity from pg_class
--     where relnamespace='public'::regnamespace and relkind='r';
--   select indexname from pg_indexes where schemaname='public'
--     and indexname like '%_unique' order by 1;
--   select conname, convalidated from pg_constraint
--     where conname like '%_019';
--   -- after legacy cleanup, validate each:
--   -- alter table public.profiles
--   --   validate constraint profiles_dob_range_019;
--   -- alter table public.profile_photos
--   --   validate constraint profile_photos_slot_range_019;
--   -- alter table public.matches
--   --   validate constraint matches_ordered_pair_019;
--   select id, public from storage.buckets;  -- all private
--   -- policies still referencing revoked oracles?
--   select tablename, policyname, qual, with_check
--     from pg_policies
--     where coalesce(qual,'') || coalesce(with_check,'')
--       ~ 'account_can_interact|account_status_of|can_view_profile_photo\(';
--   -- expect: no rows (private.* helpers are fine).
--
-- B. Two-account direct-API tests (A and B strangers, then
--    matched, then blocked; C = group-only, D = suspended):
--   1. B select profiles where id=A            -> 0 rows
--   2. B select profile_photos where user_id=A -> 0 rows
--   3. B update profiles set verified=true (own)-> permission denied
--   4. B insert profile with verified=true     -> permission denied
--   5. B update own date_of_birth=null, age=25 -> age becomes null;
--      B absent from Discover/Likes; like by B rejected
--   6. B insert matches (A,B)                  -> permission denied
--   7. B insert user_likes liker=A liked=B     -> rejected (identity)
--   8. B select messages of A-C match          -> 0 rows
--   9. B insert message into A-C match         -> rejected
--  10. matched A-B: select each other's profile/photos -> ok;
--      after A blocks B: both directions 0 rows, chat read
--      0 rows, voice sign denied; unblock restores
--  11. verified A: insert/update/delete slot-0 photo row,
--      swap primary via chance_reorder_my_photos,
--      chance_replace_my_photo on main -> verified=false each
--  12. A insert photo url='<B-uid>/x.jpg' or external URL
--      -> rejected; 7th photo -> rejected; duplicate slot
--      -> unique violation
--  13. A insert reports with status='actioned',
--      assigned_to=A, evidence_snapshot={}    -> permission denied;
--      plain report ok; same pair again while open -> unique
--  14. A insert feedback status='done'        -> permission denied
--  15. A insert verification_requests with
--      status='approved', decided_at=now(),
--      created_at='2020-01-01', main_photo_url='x'
--      -> permission denied / server-forced pending+now+
--         snapshot; withdraw + resubmit x6 in a day -> capped
--  16. A rpc is_group_member(group, B)        -> false
--      A rpc is_moderator(B)                  -> false
--      A rpc account_status_of(B)             -> permission denied
--      A rpc can_view_profile_photo('<B>/x')  -> permission denied
--      A rpc can_access_voice_path(path, B)   -> false
--  17. suspended D: direct select/insert/update on core
--      tables denied or 0 rows; appeal/report/feedback ok;
--      others cannot select D's profile/photos
--  18. anon (no JWT): every core table select/insert denied
-- 19. Blocked list: A blocks B -> A rpc
--      get_blocked_profiles() returns B id/name/age/avatar
--      only; B rpc get_blocked_profiles() does not return A
--      (unless B also blocked A); anon -> permission denied.
--  20. App smoke both accounts: register, edit, photo
--      add/replace/make-main/move/delete, swipe, like+text,
--      match, chat text+voice, group join/chat/voice,
--      block/unblock, report, feedback, snooze, verify
--      submit/withdraw, delete chat, logout/login.
--
-- ROLLBACK (manual, in order; there is no automatic undo
-- because 019 drops unknown Phase-1 policies — restore
-- those from the preflight snapshot if you saved it):
--   1. Re-grant table CRUD only as a last resort:
--      grant select, insert, update, delete on
--        public.profiles, public.profile_photos,
--        public.user_likes, public.matches, public.messages,
--        public.blocks, public.reports to authenticated;
--      (This re-opens SEC-01/03/04/05. Prefer fixing forward.)
--   2. Drop 019 triggers: profiles_integrity_019,
--      profile_photos_integrity_019, reports_force_019,
--      group_reports_force_019, feedback_force_019,
--      verification_force_019; restore validate_like /
--      sync_profile_age / verification_rate_limit /
--      decide_verification / mark_verification_photo_deleted
--      / oracle helpers from SQL005/014/015/016/018 files.
--   3. Drop unique indexes *_unique created here and
--      constraints *_019; drop chance_reorder_my_photos /
--      chance_replace_my_photo / get_blocked_profiles;
--      drop schema private cascade
--      only after policies referencing it are replaced.
--   4. Data changes are NOT rolled back: age=NULL where DOB
--      was null, storage_path backfill, decided_by column.
--      Age can be recomputed from DOB; legacy age-only
--      values are lost (they were unverifiable anyway).
-- ============================================================
-- End SQL019.
