-- ============================================================
-- CHANCE — Phase 3: Version 2 core fields + RPCs
-- Run AFTER Phase 1, grants (001c) and Phase 2 have succeeded.
-- Supabase Dashboard > SQL Editor > New query > paste > Run.
-- Expect: Success. No rows returned.
-- Idempotent: safe to re-run. Does NOT delete data.
--
-- What it does:
--   1. Adds explicit-choice profile fields: date_of_birth,
--      gender (Man/Woman/Other), looking_for (Men/Women/Others),
--      intention, verified, studies_work.
--   2. Adds user_likes.like_message (text sent WITH a like;
--      delivered as first chat message only on mutual match).
--   3. get_discover_profiles_v2: mutual looking-for filter,
--      age / verified / interests filters, photos included,
--      excludes swiped + blocked either way.
--   4. get_likes_received: who liked you (RLS on user_likes
--      only lets you see likes YOU made, so this must be a
--      security-definer RPC; it never leaks passes).
--   5. delete_match: Delete chat ends the match + messages.
--   6. Match trigger now also delivers like_message texts.
-- ============================================================

-- ------------------------------------------------------------
-- 1. PROFILE FIELDS (nothing preselected: all nullable until
--    the user explicitly chooses in registration)
-- ------------------------------------------------------------

alter table public.profiles
  add column if not exists date_of_birth date,
  add column if not exists gender text,
  add column if not exists looking_for text[] not null default '{}',
  add column if not exists intention text,
  add column if not exists verified boolean not null default false,
  add column if not exists studies_work text;

alter table public.profiles
  drop constraint if exists profiles_gender_check,
  add constraint profiles_gender_check
    check (gender is null or gender in ('Man', 'Woman', 'Other'));

alter table public.profiles
  drop constraint if exists profiles_looking_for_check,
  add constraint profiles_looking_for_check
    check (looking_for <@ array['Men', 'Women', 'Others']::text[]);

alter table public.profiles
  drop constraint if exists profiles_intention_check,
  add constraint profiles_intention_check
    check (intention is null or intention in
      ('Something real', 'Dates', 'New people', 'Chat first'));

alter table public.profiles
  drop constraint if exists profiles_dob_check,
  add constraint profiles_dob_check
    check (date_of_birth is null or date_of_birth <= (current_date - interval '18 years'));

alter table public.profiles
  drop constraint if exists profiles_studies_work_check,
  add constraint profiles_studies_work_check
    check (studies_work is null or char_length(studies_work) <= 120);

create index if not exists profiles_gender_visible_idx
  on public.profiles (gender, is_visible);

-- ------------------------------------------------------------
-- 2. TEXT WITH LIKE
-- ------------------------------------------------------------

alter table public.user_likes
  add column if not exists like_message text;

alter table public.user_likes
  drop constraint if exists user_likes_like_message_check,
  add constraint user_likes_like_message_check
    check (like_message is null or char_length(like_message) between 1 and 500);

-- ------------------------------------------------------------
-- 3. MATCH TRIGGER — mutual like creates match and delivers
--    each side's like_message as the first chat messages.
--    Runs on insert AND update (like-back from Likes screen
--    may update an earlier pass row).
-- ------------------------------------------------------------

create or replace function public.create_match_on_mutual_like()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match_id uuid;
  v_other_message text;
begin
  if new.is_like then
    select l.like_message into v_other_message
    from public.user_likes l
    where l.liker_id = new.liked_id
      and l.liked_id = new.liker_id
      and l.is_like = true;

    if found then
      insert into public.matches (user_a, user_b)
      values (least(new.liker_id, new.liked_id),
              greatest(new.liker_id, new.liked_id))
      on conflict (user_a, user_b) do nothing
      returning id into v_match_id;

      -- Only deliver texts when this call created the match.
      if v_match_id is not null then
        if v_other_message is not null then
          insert into public.messages (match_id, sender_id, body)
          values (v_match_id, new.liked_id, v_other_message);
        end if;
        if new.like_message is not null then
          insert into public.messages (match_id, sender_id, body)
          values (v_match_id, new.liker_id, new.like_message);
        end if;
      end if;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists user_likes_create_match on public.user_likes;
create trigger user_likes_create_match
  after insert or update of is_like on public.user_likes
  for each row execute function public.create_match_on_mutual_like();

-- Allow updating your own like row (pass -> like back, add text).
drop policy if exists "likes_update_own" on public.user_likes;
create policy "likes_update_own" on public.user_likes
  for update to authenticated
  using (liker_id = auth.uid())
  with check (liker_id = auth.uid());

-- ------------------------------------------------------------
-- 4. DISCOVER V2
--    Feed shows ONLY the genders the user chose in looking_for,
--    and only people whose looking_for includes the user's
--    gender. No choice on either side = not shown (never
--    default to everyone).
-- ------------------------------------------------------------

create or replace function public.get_discover_profiles_v2(
  p_limit integer default 20,
  p_age_min integer default 18,
  p_age_max integer default 100,
  p_verified_only boolean default false,
  p_interests jsonb default '[]'::jsonb
)
returns table (
  id uuid,
  first_name text,
  age integer,
  location text,
  avatar_url text,
  bio text,
  interests jsonb,
  gender text,
  intention text,
  verified boolean,
  studies_work text,
  photos jsonb,
  last_active_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    p.id, p.first_name, p.age, p.location, p.avatar_url, p.bio,
    p.interests, p.gender, p.intention, p.verified, p.studies_work,
    coalesce((
      select jsonb_agg(ph.url order by ph.position, ph.created_at)
      from public.profile_photos ph where ph.user_id = p.id
    ), '[]'::jsonb) as photos,
    p.last_active_at
  from public.profiles p
  join public.profiles me on me.id = auth.uid()
  where p.is_visible = true
    and p.id <> auth.uid()
    and p.age is not null
    and p.age between greatest(18, coalesce(p_age_min, 18))
                  and least(100, coalesce(p_age_max, 100))
    and p.gender is not null
    and me.gender is not null
    and cardinality(me.looking_for) > 0
    and cardinality(p.looking_for) > 0
    -- candidate is in a group I chose to see
    and (case p.gender
           when 'Man' then 'Men'
           when 'Woman' then 'Women'
           else 'Others' end) = any (me.looking_for)
    -- candidate chose to see my group
    and (case me.gender
           when 'Man' then 'Men'
           when 'Woman' then 'Women'
           else 'Others' end) = any (p.looking_for)
    and (not coalesce(p_verified_only, false) or p.verified = true)
    and (
      coalesce(jsonb_array_length(p_interests), 0) = 0
      or exists (
        select 1 from jsonb_array_elements_text(p_interests) wanted
        where p.interests @> to_jsonb(wanted)
      )
    )
    and not exists (
      select 1 from public.user_likes l
      where l.liker_id = auth.uid() and l.liked_id = p.id
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
  order by p.last_active_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 50));
$$;

revoke all on function public.get_discover_profiles_v2(integer, integer, integer, boolean, jsonb) from public;
grant execute on function public.get_discover_profiles_v2(integer, integer, integer, boolean, jsonb) to authenticated;

-- ------------------------------------------------------------
-- 5. LIKES RECEIVED (free) — people who liked you and whom
--    you have not swiped yet. Passes are never revealed.
-- ------------------------------------------------------------

create or replace function public.get_likes_received(p_limit integer default 50)
returns table (
  id uuid,
  first_name text,
  age integer,
  location text,
  avatar_url text,
  bio text,
  interests jsonb,
  gender text,
  intention text,
  verified boolean,
  studies_work text,
  photos jsonb,
  like_message text,
  liked_at timestamptz
)
language sql
security definer
set search_path = public
as $$
  select
    p.id, p.first_name, p.age, p.location, p.avatar_url, p.bio,
    p.interests, p.gender, p.intention, p.verified, p.studies_work,
    coalesce((
      select jsonb_agg(ph.url order by ph.position, ph.created_at)
      from public.profile_photos ph where ph.user_id = p.id
    ), '[]'::jsonb) as photos,
    l.like_message,
    l.created_at as liked_at
  from public.user_likes l
  join public.profiles p on p.id = l.liker_id
  where l.liked_id = auth.uid()
    and l.is_like = true
    and p.is_visible = true
    and not exists (
      select 1 from public.user_likes mine
      where mine.liker_id = auth.uid() and mine.liked_id = p.id
    )
    and not exists (
      select 1 from public.blocks b
      where (b.blocker_id = auth.uid() and b.blocked_id = p.id)
         or (b.blocker_id = p.id and b.blocked_id = auth.uid())
    )
  order by l.created_at desc
  limit greatest(1, least(coalesce(p_limit, 50), 100));
$$;

revoke all on function public.get_likes_received(integer) from public;
grant execute on function public.get_likes_received(integer) to authenticated;

-- ------------------------------------------------------------
-- 6. DELETE CHAT — participant only; deletes match, messages
--    cascade. (Open product question: does delete end match
--    for both? This implements yes; change here if decided no.)
-- ------------------------------------------------------------

create or replace function public.delete_match(p_match_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_deleted integer;
begin
  delete from public.matches
  where id = p_match_id
    and (user_a = auth.uid() or user_b = auth.uid());
  get diagnostics v_deleted = row_count;
  return v_deleted > 0;
end;
$$;

revoke all on function public.delete_match(uuid) from public;
grant execute on function public.delete_match(uuid) to authenticated;

-- ------------------------------------------------------------
-- 7. GRANTS — re-assert (RLS alone is not enough)
-- ------------------------------------------------------------

grant usage on schema public to authenticated;
grant select, insert, update, delete
  on public.profiles, public.profile_photos, public.user_likes,
     public.matches, public.messages, public.blocks, public.reports
  to authenticated;

do $$
begin
  if exists (select 1 from pg_proc where proname = 'delete_my_account_data') then
    execute 'grant execute on function public.delete_my_account_data() to authenticated';
  end if;
end $$;

-- End of Phase 3 migration.
-- After running: existing accounts must complete the new
-- explicit fields (gender / looking_for) in Version 2
-- registration before they appear in anyone's feed.
