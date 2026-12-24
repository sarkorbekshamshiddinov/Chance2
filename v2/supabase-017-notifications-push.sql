-- Chance v2 Stage 11: notifications + Web Push subscriptions.
-- Run in Supabase SQL Editor AFTER frontend ?v=27 is live. Idempotent.
-- What it does:
--  1. push_subscriptions table: one row per browser/device subscription,
--     endpoint + p256dh/auth keys, per-category prefs synced from the app.
--     RLS: a user can only see/insert/update/delete THEIR OWN rows.
--     The send-push Edge Function reads rows with the service role
--     (server secret, never in frontend/GitHub).
--  2. Adds matches / messages / group_messages / group_members /
--     user_likes to the supabase_realtime publication so in-app
--     notification toasts receive INSERT/UPDATE events. RLS on those
--     tables still decides who receives what.
-- Rollback: drop table public.push_subscriptions; and
--   alter publication supabase_realtime drop table ... (per table).

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) between 20 and 2048),
  p256dh text not null check (char_length(p256dh) between 20 and 512),
  auth text not null check (char_length(auth) between 8 and 512),
  notify_matches boolean not null default true,
  notify_groups boolean not null default true,
  notify_likes boolean not null default true,
  user_agent text check (user_agent is null or char_length(user_agent) <= 512),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_idx
  on public.push_subscriptions (user_id);

alter table public.push_subscriptions enable row level security;

drop policy if exists "push_subscriptions_select_own" on public.push_subscriptions;
create policy "push_subscriptions_select_own" on public.push_subscriptions
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "push_subscriptions_insert_own" on public.push_subscriptions;
create policy "push_subscriptions_insert_own" on public.push_subscriptions
  for insert to authenticated with check (user_id = auth.uid());
drop policy if exists "push_subscriptions_update_own" on public.push_subscriptions;
create policy "push_subscriptions_update_own" on public.push_subscriptions
  for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
drop policy if exists "push_subscriptions_delete_own" on public.push_subscriptions;
create policy "push_subscriptions_delete_own" on public.push_subscriptions
  for delete to authenticated using (user_id = auth.uid());

revoke all on table public.push_subscriptions from public, anon;
grant select, insert, update, delete on table public.push_subscriptions to authenticated;

-- Realtime for in-app notification toasts (idempotent add).
do $$
declare t text;
begin
  foreach t in array array['matches','messages','group_messages','group_members','user_likes']
  loop
    if exists (select 1 from pg_tables where schemaname = 'public' and tablename = t)
       and not exists (
         select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t)
    then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
