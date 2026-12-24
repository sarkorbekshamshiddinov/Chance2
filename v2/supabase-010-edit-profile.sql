-- ============================================================
-- CHANCE — Stage 5: Edit Profile chapters + photos 6
-- Run AFTER 003/005/006/007. SQL Editor > New query > Run.
-- Expect: Success. No rows returned. Idempotent, deletes nothing.
-- Rollback: drop added columns/trigger; restore RPCs from 005.
-- ============================================================

alter table public.profiles
  add column if not exists headline text,
  add column if not exists education text,
  add column if not exists languages text[] not null default '{}',
  add column if not exists height_cm integer,
  add column if not exists show_height boolean not null default false,
  add column if not exists show_star boolean not null default false,
  add column if not exists prompts jsonb not null default '[]'::jsonb,
  add column if not exists summary_text text,
  add column if not exists summary_visible boolean not null default false;

alter table public.profiles
  drop constraint if exists profiles_headline_check,
  add constraint profiles_headline_check
    check (headline is null or char_length(headline) <= 80),
  drop constraint if exists profiles_education_check,
  add constraint profiles_education_check
    check (education is null or education in
      ('School','College','University','Master''s','PhD','Other education')),
  drop constraint if exists profiles_languages_check,
  add constraint profiles_languages_check
    check (languages <@ array['English','Polski','O''zbekcha','Русский',
      'Українська','Deutsch','Français','Español']::text[]),
  drop constraint if exists profiles_height_check,
  add constraint profiles_height_check
    check (height_cm is null or height_cm between 120 and 230),
  drop constraint if exists profiles_prompts_check,
  add constraint profiles_prompts_check
    check (jsonb_typeof(prompts) = 'array' and jsonb_array_length(prompts) <= 3),
  drop constraint if exists profiles_summary_check,
  add constraint profiles_summary_check
    check (summary_text is null or char_length(summary_text) <= 240);

alter table public.profile_photos
  add column if not exists slot integer;
update public.profile_photos
  set slot = least(greatest(coalesce(position, 0), 0), 5)
  where slot is null;
alter table public.profile_photos
  drop constraint if exists profile_photos_slot_check,
  add constraint profile_photos_slot_check check (slot between 0 and 5),
  drop constraint if exists profile_photos_position_check,
  add constraint profile_photos_position_check check (position between 0 and 5);
create index if not exists profile_photos_user_slot_idx
  on public.profile_photos (user_id, slot);

-- Own-photo row access (storage bucket policies already exist).
alter table public.profile_photos enable row level security;
drop policy if exists "profile_photos_select_visible" on public.profile_photos;
create policy "profile_photos_select_visible" on public.profile_photos
  for select to authenticated using (
    user_id = auth.uid()
    or exists (select 1 from public.profiles p
               where p.id = profile_photos.user_id and p.is_visible));
drop policy if exists "profile_photos_insert_own" on public.profile_photos;
create policy "profile_photos_insert_own" on public.profile_photos
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "profile_photos_update_own" on public.profile_photos;
create policy "profile_photos_update_own" on public.profile_photos
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "profile_photos_delete_own" on public.profile_photos;
create policy "profile_photos_delete_own" on public.profile_photos
  for delete to authenticated using (user_id = auth.uid());
grant select, insert, update, delete on public.profile_photos to authenticated;
grant usage on schema public to authenticated;

-- Changing the main photo pauses a verified badge until re-checked.
-- (verified itself stays revoked from direct user updates, SQL005/006.)
create or replace function public.pause_verified_on_main_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if old.verified and new.avatar_url is distinct from old.avatar_url then
    new.verified := false;
  end if;
  return new;
end $$;
drop trigger if exists profiles_pause_verified on public.profiles;
create trigger profiles_pause_verified
  before update of avatar_url on public.profiles
  for each row execute function public.pause_verified_on_main_change();

-- Discover / Likes now carry Edit Profile fields. Height only when
-- show_height; star sign computed server-side only when show_star
-- (date_of_birth itself is never returned); summary only when visible.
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

revoke all on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb) from public, anon;
revoke all on function public.get_likes_received(integer) from public, anon;
grant execute on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb) to authenticated;
grant execute on function public.get_likes_received(integer) to authenticated;
notify pgrst, 'reload schema';
