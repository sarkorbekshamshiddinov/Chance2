-- =====================================================================
-- SQL022 — Chance public website waitlist
-- STATUS: PREPARED, NOT EXECUTED. Founder must run this in the Supabase
-- SQL Editor before the website waitlist can accept signups. Until then
-- the website honestly shows "waitlist is not open yet".
-- Isolated from dating profiles. No public SELECT. Duplicate-safe.
-- =====================================================================
begin;

create table if not exists public.waitlist_signups (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  city text not null default 'Warsaw',
  interest text check (interest in ('dating','groups','both')),
  locale text check (locale in ('en','pl','uz','ru','uk')),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create unique index if not exists waitlist_signups_email_lower_idx
  on public.waitlist_signups (lower(email));

alter table public.waitlist_signups enable row level security;

-- Deny-default: no policies for anon/authenticated. All access goes
-- through the RPC below (security definer) or the dashboard/service role.
revoke all on table public.waitlist_signups from anon, authenticated;

create or replace function public.join_waitlist(
  p_email text,
  p_city text default 'Warsaw',
  p_interest text default null,
  p_locale text default 'en'
) returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]{2,}$' or length(v_email) > 254 then
    raise exception 'invalid_email';
  end if;
  if p_interest is not null and p_interest not in ('dating','groups','both') then
    raise exception 'invalid_interest';
  end if;
  insert into public.waitlist_signups (email, city, interest, locale)
  values (
    v_email,
    left(coalesce(nullif(trim(p_city), ''), 'Warsaw'), 80),
    p_interest,
    case when p_locale in ('en','pl','uz','ru','uk') then p_locale else 'en' end
  )
  on conflict (lower(email)) do nothing;
  if found then
    return 'joined';
  end if;
  return 'duplicate';
end;
$$;

revoke all on function public.join_waitlist(text, text, text, text) from public;
grant execute on function public.join_waitlist(text, text, text, text) to anon, authenticated;

commit;

-- Spam notes: honeypot field on the website, unique email, strict
-- validation. Add Cloudflare Turnstile / hCaptcha verification in an
-- Edge Function before public promotion if abuse appears. Rate limiting
-- per IP is not possible in pure SQL; monitor signup volume in the
-- dashboard (Table Editor -> waitlist_signups, service role only).
