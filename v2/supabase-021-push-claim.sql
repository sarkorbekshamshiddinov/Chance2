-- Chance SQL021: push subscription claim (account switch on same device).
-- Prepared 2026-12-25, NOT run. Run after SQL019/020, any time before
-- closed-app push activation. Idempotent.
-- Why: push_subscriptions.endpoint is unique and RLS is own-row only,
-- so account B on a device where account A enabled push cannot upsert
-- the endpoint row (it belongs to A) and would keep receiving A's
-- pushes. This RPC lets the signed-in user who physically holds the
-- subscription (endpoint + p256dh + auth keys from their browser)
-- claim it: other rows for that endpoint are deleted, own row upserted.
create or replace function public.claim_push_subscription(
  p_endpoint text, p_p256dh text, p_auth text,
  p_notify_matches boolean, p_notify_groups boolean, p_notify_likes boolean,
  p_user_agent text default null
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'sign in required'; end if;
  if char_length(coalesce(p_endpoint,'')) not between 20 and 2048
     or char_length(coalesce(p_p256dh,'')) not between 20 and 512
     or char_length(coalesce(p_auth,'')) not between 8 and 512 then
    raise exception 'invalid subscription';
  end if;
  delete from public.push_subscriptions
   where endpoint = p_endpoint and user_id <> auth.uid();
  insert into public.push_subscriptions as ps
    (user_id, endpoint, p256dh, auth, notify_matches, notify_groups,
     notify_likes, user_agent, updated_at, last_seen_at)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth,
          coalesce(p_notify_matches,true), coalesce(p_notify_groups,true),
          coalesce(p_notify_likes,true), left(p_user_agent,512), now(), now())
  on conflict (endpoint) do update set
    p256dh = excluded.p256dh, auth = excluded.auth,
    notify_matches = excluded.notify_matches,
    notify_groups = excluded.notify_groups,
    notify_likes = excluded.notify_likes,
    user_agent = excluded.user_agent,
    updated_at = now(), last_seen_at = now()
  where ps.user_id = auth.uid();
end $$;
revoke all on function public.claim_push_subscription(text,text,text,boolean,boolean,boolean,text)
  from public, anon;
grant execute on function public.claim_push_subscription(text,text,text,boolean,boolean,boolean,text)
  to authenticated;
notify pgrst, 'reload schema';
-- Verify: enable push as A, sign in as B on same browser, open Chance:
-- select user_id, left(endpoint,40) from public.push_subscriptions;
-- endpoint row must belong to B only.
-- Rollback: drop function public.claim_push_subscription(text,text,text,boolean,boolean,boolean,text);
