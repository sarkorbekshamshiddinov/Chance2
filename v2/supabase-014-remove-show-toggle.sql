-- ============================================================
-- CHANCE — Remove "Show me in Swipe" (founder decision 2026-12-24)
-- Snooze is now the only way to hide. Run AFTER 013.
-- SQL Editor > New query > Run. Expect: Success. No rows returned.
-- Idempotent, deletes nothing. Columns stay harmless, forced true.
-- Rollback: restore RPCs/policies/trigger from 013.
-- ============================================================

alter table public.profiles
  add column if not exists snoozed_until timestamptz,
  add column if not exists show_profile boolean default true;

-- Everyone visible again (anyone hidden by the old switch returns).
update public.profiles set is_visible = true, show_profile = true
  where is_visible is distinct from true
     or show_profile is distinct from true;
alter table public.profiles
  alter column is_visible set default true,
  alter column show_profile set default true;
drop trigger if exists profiles_sync_visibility on public.profiles;
drop function if exists public.sync_profile_visibility();
-- Nobody can hide via direct API either; snooze only.
revoke insert (is_visible, show_profile) on public.profiles from authenticated;
revoke update (is_visible, show_profile) on public.profiles from authenticated;

-- Profiles readable unless snoozed (matched people always, chats work).
drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or snoozed_until is null or snoozed_until <= now()
    or exists (select 1 from public.matches m
      where (m.user_a=auth.uid() and m.user_b=profiles.id)
         or (m.user_b=auth.uid() and m.user_a=profiles.id))
  );

-- Snoozed profiles: photos not readable by others while snoozed.
drop policy if exists "profile_photos_select_visible" on public.profile_photos;
create policy "profile_photos_select_visible" on public.profile_photos
  for select to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.profiles p
               where p.id = profile_photos.user_id
                 and (p.snoozed_until is null or p.snoozed_until <= now())));

-- Like eligibility respects snooze only (both sides).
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
    where me.id=new.liker_id
      and (me.snoozed_until is null or me.snoozed_until <= now())
      and (p.snoozed_until is null or p.snoozed_until <= now())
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

-- Discover / Likes exclude snoozed only (both sides), so snooze
-- hides you from Swipe and Likes while chats/groups keep working.
-- Auto-wake: snoozed_until in the past simply stops excluding.
drop function if exists public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb);
create function public.get_discover_profiles_v2(
  p_limit integer default 20,p_age_min integer default 18,p_age_max integer default 100,
  p_verified_only boolean default false,p_interests jsonb default '[]'::jsonb)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,bio text,
  interests jsonb,gender text,intention text,verified boolean,studies_work text,photos jsonb,
  last_active_at timestamptz,headline text,education text,languages text[],
  height_cm integer,show_height boolean,star_sign text,prompts jsonb,
  summary_text text,summary_visible boolean)
language sql security definer set search_path=public as $$
  select p.id,p.first_name,
    coalesce(extract(year from age(current_date,p.date_of_birth))::int,p.age),
    p.location,p.avatar_url,p.bio,p.interests,p.gender,p.intention,p.verified,p.studies_work,
    coalesce((select jsonb_agg(ph.url order by ph.is_primary desc,ph.slot,ph.position,ph.created_at desc)
      from public.profile_photos ph where ph.user_id=p.id),'[]'::jsonb),
    p.last_active_at,p.headline,p.education,p.languages,
    case when p.show_height then p.height_cm end,p.show_height,
    case when p.show_star and p.date_of_birth is not null then
      (array['Capricorn','Aquarius','Pisces','Aries','Taurus','Gemini','Cancer',
             'Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn'])[
        case when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 119 then 1
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 218 then 2
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 320 then 3
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 419 then 4
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 520 then 5
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 620 then 6
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 722 then 7
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 822 then 8
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 922 then 9
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1022 then 10
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1121 then 11
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1221 then 12
             else 13 end]
    end,
    p.prompts,
    case when p.summary_visible then p.summary_text end,p.summary_visible
  from public.profiles p join public.profiles me on me.id=auth.uid()
  where p.id<>auth.uid()
    and (p.snoozed_until is null or p.snoozed_until <= now())
    and (me.snoozed_until is null or me.snoozed_until <= now())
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

drop function if exists public.get_likes_received(integer);
create function public.get_likes_received(p_limit integer default 50)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,bio text,
  interests jsonb,gender text,intention text,verified boolean,studies_work text,photos jsonb,
  like_message text,liked_at timestamptz,headline text,education text,languages text[],
  height_cm integer,show_height boolean,star_sign text,prompts jsonb,
  summary_text text,summary_visible boolean)
language sql security definer set search_path=public as $$
  select p.id,p.first_name,
    coalesce(extract(year from age(current_date,p.date_of_birth))::int,p.age),
    p.location,p.avatar_url,p.bio,p.interests,p.gender,p.intention,p.verified,p.studies_work,
    coalesce((select jsonb_agg(ph.url order by ph.is_primary desc,ph.slot,ph.position,ph.created_at desc)
      from public.profile_photos ph where ph.user_id=p.id),'[]'::jsonb),
    l.like_message,l.created_at,p.headline,p.education,p.languages,
    case when p.show_height then p.height_cm end,p.show_height,
    case when p.show_star and p.date_of_birth is not null then
      (array['Capricorn','Aquarius','Pisces','Aries','Taurus','Gemini','Cancer',
             'Leo','Virgo','Libra','Scorpio','Sagittarius','Capricorn'])[
        case when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 119 then 1
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 218 then 2
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 320 then 3
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 419 then 4
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 520 then 5
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 620 then 6
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 722 then 7
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 822 then 8
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 922 then 9
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1022 then 10
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1121 then 11
             when extract(month from p.date_of_birth)*100+extract(day from p.date_of_birth) <= 1221 then 12
             else 13 end]
    end,
    p.prompts,
    case when p.summary_visible then p.summary_text end,p.summary_visible
  from public.user_likes l
  join public.profiles p on p.id=l.liker_id
  join public.profiles me on me.id=auth.uid()
  where l.liked_id=auth.uid() and l.is_like
    and (p.snoozed_until is null or p.snoozed_until <= now())
    and (me.snoozed_until is null or me.snoozed_until <= now())
    and p.first_name is not null and p.avatar_url is not null
    and p.gender is not null and me.gender is not null
    and (case p.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(me.looking_for)
    and (case me.gender when 'Man' then 'Men' when 'Woman' then 'Women' else 'Others' end)=any(p.looking_for)
    and not exists(select 1 from public.user_likes mine where mine.liker_id=auth.uid() and mine.liked_id=p.id)
    and not exists(select 1 from public.blocks b where
      (b.blocker_id=auth.uid() and b.blocked_id=p.id) or (b.blocker_id=p.id and b.blocked_id=auth.uid()))
  order by l.created_at desc limit greatest(1,least(coalesce(p_limit,50),100));
$$;


revoke all on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb) from public, anon;
revoke all on function public.get_likes_received(integer) from public, anon;
grant execute on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb) to authenticated;
grant execute on function public.get_likes_received(integer) to authenticated;
notify pgrst, 'reload schema';
