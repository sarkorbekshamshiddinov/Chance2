-- CHANCE v2 — supabase-007: swipe_profile RPC
-- Run AFTER supabase-005 (and 006 if already run). Idempotent.
-- Why: SQL005 revoked table-wide UPDATE on user_likes and granted only
-- update(is_like, like_message). PostgREST upsert generates
-- INSERT ... ON CONFLICT DO UPDATE SET liker_id=..., liked_id=..., ...
-- which needs UPDATE on the conflict columns too, so Like/Pass failed with
-- "permission denied for table user_likes". This RPC does the upsert
-- server-side; validate_like + match triggers still fire.
-- Rollback: drop function public.swipe_profile(uuid,boolean,text);
-- (frontend then falls back to insert/update-columns path automatically)

create or replace function public.swipe_profile(
  p_liked_id uuid,
  p_is_like boolean,
  p_like_message text default null
) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated'; end if;
  if p_liked_id is null or p_liked_id = v_uid then
    raise exception 'invalid profile';
  end if;
  if p_is_like is null then raise exception 'invalid swipe'; end if;
  if not exists (select 1 from public.profiles where id = p_liked_id) then
    raise exception 'profile not found';
  end if;
  -- Block / eligibility / looking-for are enforced by the
  -- user_likes_validate trigger (SQL005); match creation by
  -- user_likes_create_match trigger (SQL003/005 advisory lock).
  insert into public.user_likes (liker_id, liked_id, is_like, like_message)
  values (v_uid, p_liked_id, p_is_like,
          case when p_is_like then nullif(btrim(coalesce(p_like_message,'')),'')
               else null end)
  on conflict (liker_id, liked_id) do update
    set is_like = excluded.is_like,
        like_message = excluded.like_message;
  return true;
end $$;

revoke all on function public.swipe_profile(uuid, boolean, text)
  from public, anon;
grant execute on function public.swipe_profile(uuid, boolean, text)
  to authenticated;
