-- CHANCE 005 — logic/security audit fixes 2026-12-24
-- Run AFTER 003 and 004, new query, once. Idempotent where practical.
-- Rollback: policies/functions can be restored from 001/003/004 files;
-- intention check widening is safe to keep. No data is deleted except
-- delete_match now also deletes the two like rows (unmatch semantics).

begin;

-- 1. Intentions: app offers 7, old check allowed 4
alter table public.profiles drop constraint if exists profiles_intention_check;
alter table public.profiles add constraint profiles_intention_check
  check (intention is null or intention in
    ('Something real','Long-term','Dates','Short-term','New people','Chat first','Not sure yet'));

-- Pass must not carry stale like text
update public.user_likes set like_message=null where is_like=false and like_message is not null;
alter table public.user_likes drop constraint if exists user_likes_pass_no_message;
alter table public.user_likes add constraint user_likes_pass_no_message
  check (is_like or like_message is null);

-- 2. Age derived from DOB; verified not self-writable
create or replace function public.sync_profile_age() returns trigger
language plpgsql set search_path=public as $$
begin
  if new.date_of_birth is not null then
    new.age := extract(year from age(current_date,new.date_of_birth))::int;
  end if;
  return new;
end $$;
drop trigger if exists profiles_sync_age on public.profiles;
create trigger profiles_sync_age before insert or update on public.profiles
  for each row execute function public.sync_profile_age();
revoke update (verified) on public.profiles from authenticated;
-- DOB private: no direct column select for other users. Own DOB via RPC below.
revoke select (date_of_birth) on public.profiles from authenticated;
create or replace function public.get_my_date_of_birth() returns date
language sql stable security definer set search_path=public as $$
  select date_of_birth from public.profiles where id=auth.uid();
$$;
revoke all on function public.get_my_date_of_birth() from public, anon;
grant execute on function public.get_my_date_of_birth() to authenticated;

-- Matched people can see each other even if hidden from Swipe
drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible" on public.profiles
  for select to authenticated using (
    is_visible=true or id=auth.uid()
    or exists (select 1 from public.matches m
      where (m.user_a=auth.uid() and m.user_b=profiles.id)
         or (m.user_b=auth.uid() and m.user_a=profiles.id))
  );

-- 3. Match trigger: advisory lock (simultaneous likes), block check
create or replace function public.create_match_on_mutual_like()
returns trigger language plpgsql security definer set search_path=public as $$
declare v_match_id uuid; v_other_message text;
begin
  if new.is_like then
    perform pg_advisory_xact_lock(hashtextextended(
      least(new.liker_id,new.liked_id)::text||greatest(new.liker_id,new.liked_id)::text,0));
    if exists (select 1 from public.blocks b where
      (b.blocker_id=new.liker_id and b.blocked_id=new.liked_id) or
      (b.blocker_id=new.liked_id and b.blocked_id=new.liker_id)) then
      return new;
    end if;
    select l.like_message into v_other_message from public.user_likes l
     where l.liker_id=new.liked_id and l.liked_id=new.liker_id and l.is_like=true;
    if found then
      insert into public.matches(user_a,user_b)
      values(least(new.liker_id,new.liked_id),greatest(new.liker_id,new.liked_id))
      on conflict(user_a,user_b) do nothing returning id into v_match_id;
      if v_match_id is not null then
        if v_other_message is not null then
          insert into public.messages(match_id,sender_id,body) values(v_match_id,new.liked_id,v_other_message);
        end if;
        if new.like_message is not null then
          insert into public.messages(match_id,sender_id,body) values(v_match_id,new.liker_id,new.like_message);
        end if;
      end if;
    end if;
  end if;
  return new;
end $$;

-- Likes: only is_like/like_message updatable; eligibility trigger
revoke update on public.user_likes from authenticated;
grant update (is_like, like_message) on public.user_likes to authenticated;
create or replace function public.validate_like() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if exists (select 1 from public.blocks b where
    (b.blocker_id=new.liker_id and b.blocked_id=new.liked_id) or
    (b.blocker_id=new.liked_id and b.blocked_id=new.liker_id)) then
    raise exception 'blocked';
  end if;
  if new.is_like and not exists (
    select 1 from public.profiles me join public.profiles p on p.id=new.liked_id
    where me.id=new.liker_id and me.is_visible and p.is_visible
      and me.gender is not null and p.gender is not null
      and cardinality(me.looking_for)>0 and cardinality(p.looking_for)>0
      and (case p.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(me.looking_for)
      and (case me.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(p.looking_for)
  ) then raise exception 'not eligible'; end if;
  return new;
end $$;
drop trigger if exists user_likes_validate on public.user_likes;
create trigger user_likes_validate before insert or update on public.user_likes
  for each row execute function public.validate_like();

-- Messages: no messaging across a block; server timestamps
drop policy if exists "messages_insert_sender" on public.messages;
create policy "messages_insert_sender" on public.messages
  for insert to authenticated with check (
    sender_id=auth.uid()
    and exists (select 1 from public.matches m where m.id=match_id
      and (m.user_a=auth.uid() or m.user_b=auth.uid())
      and not exists (select 1 from public.blocks b where
        (b.blocker_id=m.user_a and b.blocked_id=m.user_b) or
        (b.blocker_id=m.user_b and b.blocked_id=m.user_a)))
  );
create or replace function public.force_created_at() returns trigger
language plpgsql set search_path=public as $$
begin new.created_at:=now(); return new; end $$;
drop trigger if exists messages_force_created on public.messages;
create trigger messages_force_created before insert on public.messages
  for each row execute function public.force_created_at();
drop trigger if exists group_messages_force_created on public.group_messages;
create trigger group_messages_force_created before insert on public.group_messages
  for each row execute function public.force_created_at();

-- delete_match = unmatch: also remove like rows so rematch is possible
-- only through a fresh mutual like in Swipe.
create or replace function public.delete_match(p_match_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare v_a uuid; v_b uuid;
begin
  delete from public.matches where id=p_match_id
    and (user_a=auth.uid() or user_b=auth.uid())
    returning user_a,user_b into v_a,v_b;
  if v_a is null then return false; end if;
  delete from public.user_likes where
    (liker_id=v_a and liked_id=v_b) or (liker_id=v_b and liked_id=v_a);
  return true;
end $$;

-- 4. Discover/Likes completeness + derived age + primary photo first.
-- (Full function bodies replace 003 versions with added predicates.)
create or replace function public.get_discover_profiles_v2(
  p_limit integer default 20,p_age_min integer default 18,p_age_max integer default 100,
  p_verified_only boolean default false,p_interests jsonb default '[]'::jsonb)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,bio text,
  interests jsonb,gender text,intention text,verified boolean,studies_work text,photos jsonb,last_active_at timestamptz)
language sql security definer set search_path=public as $$
  select p.id,p.first_name,
    coalesce(extract(year from age(current_date,p.date_of_birth))::int,p.age),
    p.location,p.avatar_url,p.bio,p.interests,p.gender,p.intention,p.verified,p.studies_work,
    coalesce((select jsonb_agg(ph.url order by ph.is_primary desc,ph.position,ph.created_at desc)
      from public.profile_photos ph where ph.user_id=p.id),'[]'::jsonb),
    p.last_active_at
  from public.profiles p join public.profiles me on me.id=auth.uid()
  where p.is_visible and me.is_visible and p.id<>auth.uid()
    and p.first_name is not null and p.location is not null and p.intention is not null
    and p.avatar_url is not null and jsonb_array_length(coalesce(p.interests,'[]'::jsonb))>0
    and coalesce(extract(year from age(current_date,p.date_of_birth))::int,p.age)
        between greatest(18,coalesce(p_age_min,18)) and least(100,coalesce(p_age_max,100))
    and p.gender is not null and me.gender is not null
    and cardinality(me.looking_for)>0 and cardinality(p.looking_for)>0
    and (case p.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(me.looking_for)
    and (case me.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(p.looking_for)
    and (not coalesce(p_verified_only,false) or p.verified)
    and (coalesce(jsonb_array_length(p_interests),0)=0 or exists(
      select 1 from jsonb_array_elements_text(p_interests) w where p.interests @> to_jsonb(w)))
    and not exists(select 1 from public.user_likes l where l.liker_id=auth.uid() and l.liked_id=p.id)
    and not exists(select 1 from public.blocks b where
      (b.blocker_id=auth.uid() and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=auth.uid()))
  order by p.last_active_at desc nulls last
  limit greatest(1,least(coalesce(p_limit,20),50));
$$;
create or replace function public.get_likes_received(p_limit integer default 50)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,bio text,
  interests jsonb,gender text,intention text,verified boolean,studies_work text,photos jsonb,
  like_message text,liked_at timestamptz)
language sql security definer set search_path=public as $$
  select p.id,p.first_name,
    coalesce(extract(year from age(current_date,p.date_of_birth))::int,p.age),
    p.location,p.avatar_url,p.bio,p.interests,p.gender,p.intention,p.verified,p.studies_work,
    coalesce((select jsonb_agg(ph.url order by ph.is_primary desc,ph.position,ph.created_at desc)
      from public.profile_photos ph where ph.user_id=p.id),'[]'::jsonb),
    l.like_message,l.created_at
  from public.user_likes l
  join public.profiles p on p.id=l.liker_id
  join public.profiles me on me.id=auth.uid()
  where l.liked_id=auth.uid() and l.is_like and p.is_visible
    and p.first_name is not null and p.avatar_url is not null
    and p.gender is not null and me.gender is not null
    and (case p.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(me.looking_for)
    and (case me.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(p.looking_for)
    and not exists(select 1 from public.user_likes mine where mine.liker_id=auth.uid() and mine.liked_id=p.id)
    and not exists(select 1 from public.blocks b where
      (b.blocker_id=auth.uid() and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=auth.uid()))
  order by l.created_at desc limit greatest(1,least(coalesce(p_limit,50),100));
$$;

-- 5. Groups hardening
drop policy if exists "group_members_update_admin" on public.group_members;
drop policy if exists "group_members_delete" on public.group_members;
drop policy if exists "groups_insert_own" on public.groups;
drop policy if exists "groups_update_owner" on public.groups;
revoke insert,update,delete on public.group_members from authenticated;
revoke insert,update on public.groups from authenticated;
drop policy if exists "group_members_select" on public.group_members;
create policy "group_members_select" on public.group_members
  for select to authenticated using (
    user_id=auth.uid() or public.is_group_admin(group_id)
    or (status='joined' and public.is_group_member(group_id)));
-- direct group messages: text only; place via RPC
drop policy if exists "group_messages_insert_member" on public.group_messages;
create policy "group_messages_insert_member" on public.group_messages
  for insert to authenticated with check (
    sender_id=auth.uid() and kind='text' and public.is_group_member(group_id)
    and exists(select 1 from public.groups g where g.id=group_id
      and (g.ends_at is null or g.ends_at>now())));

create or replace function public.create_group(
  p_name text,p_purpose text,p_area text,p_visibility text,
  p_event_at timestamptz,p_ends_at timestamptz,p_capacity integer)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if p_purpose not in ('Drinks','Football','Coffee','Food','Cinema','Music','Gym','Walks','Other')
    then raise exception 'choose a purpose'; end if;
  if p_event_at is null or p_event_at<=now() then raise exception 'pick a future date and time'; end if;
  if p_ends_at is null or p_ends_at<=p_event_at or p_ends_at>p_event_at+interval '12 hours'
    then raise exception 'invalid duration'; end if;
  insert into public.groups(owner_id,name,purpose,area,visibility,event_at,ends_at,capacity)
  values(auth.uid(),trim(p_name),p_purpose,trim(p_area),p_visibility,p_event_at,p_ends_at,p_capacity)
  returning id into v_id;
  insert into public.group_members(group_id,user_id,role,status)
  values(v_id,auth.uid(),'admin','joined');
  return v_id;
end $$;

create or replace function public.join_group(p_group_id uuid) returns text
language plpgsql security definer set search_path=public as $$
declare v_group public.groups%rowtype; v_mine public.group_members%rowtype; v_count integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  select * into v_group from public.groups where id=p_group_id for update;
  if not found then raise exception 'group not found'; end if;
  if v_group.ends_at is not null and v_group.ends_at<=now() then raise exception 'group ended'; end if;
  if exists(select 1 from public.blocks b where
    (b.blocker_id=auth.uid() and b.blocked_id=v_group.owner_id) or
    (b.blocker_id=v_group.owner_id and b.blocked_id=auth.uid())) then raise exception 'blocked'; end if;
  select * into v_mine from public.group_members where group_id=p_group_id and user_id=auth.uid();
  if found then
    if v_mine.status='blocked' then raise exception 'blocked from this group'; end if;
    return v_mine.status;
  end if;
  select count(*) into v_count from public.group_members where group_id=p_group_id and status='joined';
  if v_count>=v_group.capacity then raise exception 'group full'; end if;
  if v_group.visibility='private' then
    insert into public.group_members(group_id,user_id,role,status) values(p_group_id,auth.uid(),'member','requested');
    return 'requested';
  end if;
  insert into public.group_members(group_id,user_id,role,status) values(p_group_id,auth.uid(),'member','joined');
  return 'joined';
end $$;

create or replace function public.decide_join_request(p_group_id uuid,p_user_id uuid,p_approve boolean)
returns text language plpgsql security definer set search_path=public as $$
declare v_group public.groups%rowtype; v_count integer;
begin
  if p_approve is null then raise exception 'choose approve or decline'; end if;
  if not public.is_group_admin(p_group_id) then raise exception 'admin only'; end if;
  select * into v_group from public.groups where id=p_group_id for update;
  if v_group.ends_at is not null and v_group.ends_at<=now() then raise exception 'group ended'; end if;
  if p_approve then
    if exists(select 1 from public.blocks b where
      (b.blocker_id=auth.uid() and b.blocked_id=p_user_id) or
      (b.blocker_id=p_user_id and b.blocked_id=auth.uid())) then raise exception 'blocked'; end if;
    select count(*) into v_count from public.group_members where group_id=p_group_id and status='joined';
    if v_count>=v_group.capacity then raise exception 'group full'; end if;
  end if;
  update public.group_members set status=case when p_approve then 'joined' else 'declined' end,joined_at=now()
   where group_id=p_group_id and user_id=p_user_id and status='requested';
  if not found then raise exception 'request not found'; end if;
  return case when p_approve then 'joined' else 'declined' end;
end $$;

create or replace function public.cancel_group_request(p_group_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare n integer; begin
  delete from public.group_members where group_id=p_group_id and user_id=auth.uid() and status='requested';
  get diagnostics n=row_count; return n>0; end $$;
create or replace function public.leave_group(p_group_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare n integer; begin
  delete from public.group_members gm using public.groups g
   where gm.group_id=p_group_id and gm.user_id=auth.uid() and gm.status='joined'
     and gm.role<>'admin' and g.id=p_group_id and g.owner_id<>auth.uid();
  get diagnostics n=row_count; return n>0; end $$;
create or replace function public.remove_group_member(p_group_id uuid,p_user_id uuid) returns boolean
language plpgsql security definer set search_path=public as $$
declare n integer; begin
  if not public.is_group_admin(p_group_id) then raise exception 'admin only'; end if;
  delete from public.group_members gm using public.groups g
   where gm.group_id=p_group_id and gm.user_id=p_user_id and gm.status='joined'
     and gm.role<>'admin' and g.id=p_group_id and g.owner_id<>p_user_id;
  get diagnostics n=row_count; return n>0; end $$;

-- get_groups: signed-in only, bounded, no owner_id exposure change kept for
-- delete-owner UI check; ended groups only if caller is a member.
create or replace function public.get_groups()
returns table(id uuid,owner_id uuid,name text,purpose text,area text,visibility text,
  event_at timestamptz,ends_at timestamptz,capacity integer,created_at timestamptz,
  member_count bigint,places_left integer,my_status text,my_role text,request_count bigint)
language sql stable security definer set search_path=public as $$
  select g.id,g.owner_id,g.name,g.purpose,g.area,g.visibility,g.event_at,g.ends_at,
    g.capacity,g.created_at,coalesce(mc.cnt,0),
    greatest(g.capacity-coalesce(mc.cnt,0)::int,0),mine.status,mine.role,
    case when mine.role='admin' and mine.status='joined' then coalesce(rc.cnt,0) else 0 end
  from public.groups g
  left join lateral(select count(*) cnt from public.group_members m
    where m.group_id=g.id and m.status='joined') mc on true
  left join lateral(select count(*) cnt from public.group_members m
    where m.group_id=g.id and m.status='requested') rc on true
  left join public.group_members mine on mine.group_id=g.id and mine.user_id=auth.uid()
  where auth.uid() is not null
    and (g.ends_at is null or g.ends_at>now() or mine.status='joined')
  order by g.event_at asc limit 200;
$$;

-- Place allowlist (current 24-place catalogue)
create or replace function public.send_group_place(
  p_group_id uuid,p_name text,p_kind text,p_area text,p_vibe text)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if p_name not in ('Łazienki Park','Coffee Karma','Hala Koszyki','Big Book Cafe','Kinoteka',
    'BUW Library','Copernicus Science Centre','BUW Roof Garden','Ogród Saski','National Museum',
    'Wedel Chocolate Lounge','Bar Studio','POLIN Museum','Palace of Culture Terrace',
    'Vistula Boulevards','Elektrownia Powiśle','Skaryszewski Park','Mokotów Field','Arena Futbolu',
    'Catharsis Gaming','Złote Tarasy','Westfield Mokotów','Westfield Arkadia','Fabryka Norblina')
    then raise exception 'unknown place'; end if;
  if not public.is_group_member(p_group_id) then raise exception 'members only'; end if;
  if exists(select 1 from public.groups where id=p_group_id and ends_at is not null and ends_at<=now())
    then raise exception 'group ended'; end if;
  insert into public.group_messages(group_id,sender_id,kind,body,place_name,place_kind,place_area,place_vibe)
  values(p_group_id,auth.uid(),'place','📍 Date place: '||p_name,p_name,p_kind,p_area,p_vibe)
  returning id into v_id; return v_id;
end $$;

-- Reports: dedupe open group reports
create unique index if not exists group_reports_open_unique
  on public.group_reports(reporter_id,group_id,reason) where status='open';

-- Revoke public/anon execute on all group + v2 RPCs, grant authenticated
revoke all on function public.get_groups() from public,anon;
revoke all on function public.create_group(text,text,text,text,timestamptz,timestamptz,integer) from public,anon;
revoke all on function public.join_group(uuid) from public,anon;
revoke all on function public.decide_join_request(uuid,uuid,boolean) from public,anon;
revoke all on function public.send_group_place(uuid,text,text,text,text) from public,anon;
revoke all on function public.cancel_group_request(uuid) from public,anon;
revoke all on function public.leave_group(uuid) from public,anon;
revoke all on function public.remove_group_member(uuid,uuid) from public,anon;
revoke all on function public.is_group_member(uuid,uuid) from public,anon;
revoke all on function public.is_group_admin(uuid,uuid) from public,anon;
grant execute on function public.get_groups(),public.join_group(uuid),
  public.decide_join_request(uuid,uuid,boolean),
  public.send_group_place(uuid,text,text,text,text),
  public.cancel_group_request(uuid),public.leave_group(uuid),
  public.remove_group_member(uuid,uuid),
  public.is_group_member(uuid,uuid),public.is_group_admin(uuid,uuid) to authenticated;
grant execute on function public.create_group(text,text,text,text,timestamptz,timestamptz,integer) to authenticated;

commit;
-- End 005. Frontend ?v=6 expects cancel/leave/remove RPCs; deploy frontend
-- only after this SQL succeeds, or those three actions will error.
