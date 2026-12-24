-- ============================================================
-- CHANCE — supabase-004-groups.sql  (Stage 1: real Groups)
-- Run in Supabase SQL Editor AFTER Phase 1, grants (001c),
-- Phase 2 and supabase-003-v2-fields.sql have succeeded.
-- Idempotent: safe to run again. Expect "Success. No rows returned".
-- No seed data: no fake real groups are created.
-- Exact meeting place is never stored; only area/city text.
-- ============================================================

create table if not exists public.groups (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 2 and 60),
  purpose text not null check (char_length(purpose) between 2 and 60),
  area text not null check (char_length(area) between 2 and 80),
  visibility text not null check (visibility in ('open', 'private')),
  event_at timestamptz not null,
  ends_at timestamptz,
  capacity integer not null default 12 check (capacity between 2 and 100),
  created_at timestamptz not null default now(),
  constraint groups_ends_after_event check (ends_at is null or ends_at > event_at)
);

create table if not exists public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  status text not null default 'joined'
    check (status in ('joined', 'requested', 'declined', 'blocked')),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table if not exists public.group_messages (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  sender_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null default 'text' check (kind in ('text', 'place')),
  body text not null check (char_length(body) between 1 and 2000),
  place_name text check (place_name is null or char_length(place_name) <= 120),
  place_kind text check (place_kind is null or char_length(place_kind) <= 60),
  place_area text check (place_area is null or char_length(place_area) <= 80),
  place_vibe text check (place_vibe is null or char_length(place_vibe) <= 60),
  created_at timestamptz not null default now()
);

create table if not exists public.group_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (id) on delete cascade,
  group_id uuid not null references public.groups (id) on delete cascade,
  reported_user_id uuid references public.profiles (id) on delete set null,
  reason text not null check (reason in ('spam', 'harassment', 'fake_profile', 'inappropriate_photo', 'underage', 'other')),
  details text check (details is null or char_length(details) <= 1000),
  status text not null default 'open' check (status in ('open', 'reviewed', 'actioned', 'dismissed')),
  created_at timestamptz not null default now()
);

create index if not exists groups_event_idx on public.groups (event_at);
create index if not exists group_members_user_idx on public.group_members (user_id, status);
create index if not exists group_messages_group_created_idx
  on public.group_messages (group_id, created_at);

-- Helpers (security definer: avoids RLS recursion on group_members)
create or replace function public.is_group_member(p_group_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id and status = 'joined'
  );
$$;

create or replace function public.is_group_admin(p_group_id uuid, p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.group_members
    where group_id = p_group_id and user_id = p_user_id
      and status = 'joined' and role = 'admin'
  );
$$;

alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_messages enable row level security;
alter table public.group_reports enable row level security;

-- GROUPS: metadata visible to signed-in users (area only, never exact place)
drop policy if exists "groups_select_all" on public.groups;
create policy "groups_select_all" on public.groups
  for select to authenticated using (true);

drop policy if exists "groups_insert_own" on public.groups;
create policy "groups_insert_own" on public.groups
  for insert to authenticated with check (owner_id = auth.uid());

drop policy if exists "groups_update_owner" on public.groups;
create policy "groups_update_owner" on public.groups
  for update to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

drop policy if exists "groups_delete_owner" on public.groups;
create policy "groups_delete_owner" on public.groups
  for delete to authenticated using (owner_id = auth.uid());

-- MEMBERS: own row, fellow members, or admin (join requests).
-- Joining/creating goes through RPCs below (capacity + status rules),
-- so there is deliberately no direct insert policy.
drop policy if exists "group_members_select" on public.group_members;
create policy "group_members_select" on public.group_members
  for select to authenticated
  using (
    user_id = auth.uid()
    or public.is_group_member(group_id)
    or public.is_group_admin(group_id)
  );

drop policy if exists "group_members_update_admin" on public.group_members;
create policy "group_members_update_admin" on public.group_members
  for update to authenticated
  using (public.is_group_admin(group_id))
  with check (public.is_group_admin(group_id));

drop policy if exists "group_members_delete" on public.group_members;
create policy "group_members_delete" on public.group_members
  for delete to authenticated
  using (user_id = auth.uid() or public.is_group_admin(group_id));

-- MESSAGES: joined members read + send (not after the group ended)
drop policy if exists "group_messages_select_member" on public.group_messages;
create policy "group_messages_select_member" on public.group_messages
  for select to authenticated using (public.is_group_member(group_id));

drop policy if exists "group_messages_insert_member" on public.group_messages;
create policy "group_messages_insert_member" on public.group_messages
  for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_group_member(group_id)
    and exists (
      select 1 from public.groups g
      where g.id = group_id and (g.ends_at is null or g.ends_at > now())
    )
  );

drop policy if exists "group_messages_delete_own" on public.group_messages;
create policy "group_messages_delete_own" on public.group_messages
  for delete to authenticated using (sender_id = auth.uid());

-- REPORTS
drop policy if exists "group_reports_insert_own" on public.group_reports;
create policy "group_reports_insert_own" on public.group_reports
  for insert to authenticated with check (reporter_id = auth.uid());

drop policy if exists "group_reports_select_own" on public.group_reports;
create policy "group_reports_select_own" on public.group_reports
  for select to authenticated using (reporter_id = auth.uid());

-- ------------------------------------------------------------
-- RPCs
-- ------------------------------------------------------------
create or replace function public.get_groups()
returns table (
  id uuid, owner_id uuid, name text, purpose text, area text,
  visibility text, event_at timestamptz, ends_at timestamptz,
  capacity integer, created_at timestamptz,
  member_count bigint, places_left integer,
  my_status text, my_role text, request_count bigint
)
language sql stable security definer set search_path = public as $$
  select g.id, g.owner_id, g.name, g.purpose, g.area, g.visibility,
         g.event_at, g.ends_at, g.capacity, g.created_at,
         coalesce(mc.cnt, 0),
         greatest(g.capacity - coalesce(mc.cnt, 0)::integer, 0),
         mine.status, mine.role,
         case when mine.role = 'admin' and mine.status = 'joined'
              then coalesce(rc.cnt, 0) else 0 end
  from public.groups g
  left join lateral (
    select count(*) as cnt from public.group_members m
    where m.group_id = g.id and m.status = 'joined'
  ) mc on true
  left join lateral (
    select count(*) as cnt from public.group_members m
    where m.group_id = g.id and m.status = 'requested'
  ) rc on true
  left join public.group_members mine
    on mine.group_id = g.id and mine.user_id = auth.uid()
  order by g.event_at asc;
$$;

create or replace function public.create_group(
  p_name text, p_purpose text, p_area text, p_visibility text,
  p_event_at timestamptz, p_ends_at timestamptz, p_capacity integer
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  insert into public.groups (owner_id, name, purpose, area, visibility, event_at, ends_at, capacity)
  values (auth.uid(), trim(p_name), trim(p_purpose), trim(p_area),
          p_visibility, p_event_at, p_ends_at, p_capacity)
  returning id into v_id;
  insert into public.group_members (group_id, user_id, role, status)
  values (v_id, auth.uid(), 'admin', 'joined');
  return v_id;
end;
$$;

create or replace function public.join_group(p_group_id uuid)
returns text
language plpgsql security definer set search_path = public as $$
declare
  v_group public.groups%rowtype;
  v_mine public.group_members%rowtype;
  v_count integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into v_group from public.groups where id = p_group_id;
  if not found then raise exception 'group not found'; end if;
  if v_group.ends_at is not null and v_group.ends_at <= now() then
    raise exception 'group ended';
  end if;
  select * into v_mine from public.group_members
   where group_id = p_group_id and user_id = auth.uid();
  if found then
    if v_mine.status = 'blocked' then raise exception 'blocked from this group'; end if;
    return v_mine.status;  -- joined / requested / declined stays as-is
  end if;
  if v_group.visibility = 'private' then
    insert into public.group_members (group_id, user_id, role, status)
    values (p_group_id, auth.uid(), 'member', 'requested');
    return 'requested';
  end if;
  select count(*) into v_count from public.group_members
   where group_id = p_group_id and status = 'joined';
  if v_count >= v_group.capacity then raise exception 'group full'; end if;
  insert into public.group_members (group_id, user_id, role, status)
  values (p_group_id, auth.uid(), 'member', 'joined');
  return 'joined';
end;
$$;

create or replace function public.decide_join_request(
  p_group_id uuid, p_user_id uuid, p_approve boolean
) returns text
language plpgsql security definer set search_path = public as $$
declare v_capacity integer; v_count integer;
begin
  if not public.is_group_admin(p_group_id) then raise exception 'admin only'; end if;
  if p_approve then
    select capacity into v_capacity from public.groups where id = p_group_id;
    select count(*) into v_count from public.group_members
     where group_id = p_group_id and status = 'joined';
    if v_count >= v_capacity then raise exception 'group full'; end if;
  end if;
  update public.group_members
     set status = case when p_approve then 'joined' else 'declined' end,
         joined_at = now()
   where group_id = p_group_id and user_id = p_user_id and status = 'requested';
  if not found then raise exception 'request not found'; end if;
  return case when p_approve then 'joined' else 'declined' end;
end;
$$;

create or replace function public.send_group_place(
  p_group_id uuid, p_name text, p_kind text, p_area text, p_vibe text
) returns uuid
language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  if not public.is_group_member(p_group_id) then raise exception 'members only'; end if;
  if exists (select 1 from public.groups
             where id = p_group_id and ends_at is not null and ends_at <= now()) then
    raise exception 'group ended';
  end if;
  insert into public.group_messages
    (group_id, sender_id, kind, body, place_name, place_kind, place_area, place_vibe)
  values (p_group_id, auth.uid(), 'place',
          '📍 Date place: ' || p_name, p_name, p_kind, p_area, p_vibe)
  returning id into v_id;
  return v_id;
end;
$$;

-- Grants: RLS still decides row access; grants only open the door.
grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.groups, public.group_members, public.group_messages, public.group_reports
  to authenticated;
grant execute on function public.is_group_member(uuid, uuid) to authenticated;
grant execute on function public.is_group_admin(uuid, uuid) to authenticated;
grant execute on function public.get_groups() to authenticated;
grant execute on function public.create_group(text, text, text, text, timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.join_group(uuid) to authenticated;
grant execute on function public.decide_join_request(uuid, uuid, boolean) to authenticated;
grant execute on function public.send_group_place(uuid, text, text, text, text) to authenticated;

-- Realtime (guarded: safe to re-run)
do $$
declare t text;
begin
  foreach t in array array['groups', 'group_members', 'group_messages'] loop
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
    ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
