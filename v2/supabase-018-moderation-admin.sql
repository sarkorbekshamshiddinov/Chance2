-- ============================================================
-- CHANCE v2 — SQL018: secure moderation admin (Stage 12)
-- Run AFTER 003-017, in Supabase SQL Editor > New query > Run.
-- Expect: Success. No rows returned. Idempotent; deletes nothing.
--
-- Security model
-- * Roles live in user_roles. Authenticated/anon get NO table grants
--   and NO policies: nobody can self-assign admin/moderator from the
--   browser or direct API. Assign only from Supabase dashboard /
--   service role (exact bootstrap SQL is commented at the bottom and
--   in MODERATION.md; replace the placeholder email yourself).
-- * Queue/decide/assign/appeal-decide RPCs re-check the role inside
--   Postgres (security definer). Hiding the Admin row is only UX.
-- * moderation_actions is append-only: update/delete always raise.
--   It deliberately has no FK cascades, so account deletion cannot
--   rewrite or erase the audit trail (UUIDs + reason remain).
-- * Account status: active / warned / suspended / banned.
--   Warned can still use Chance. Suspended (until suspended_until)
--   and banned cannot discover, like, message, or use groups; their
--   profile/photos are hidden from others. They can still log in,
--   see the reason, appeal once per action, log out, delete account,
--   report for safety, and send feedback.
-- * Evidence is limited: reported profile fields (no DOB/email),
--   reporter first name, and at most 10 recent relevant messages
--   (text/place body or voice metadata only, never audio content).
--   New reports store that limited snapshot at report time; older
--   reports get the same limited context computed in the queue RPC.
--
-- Rollback: drop the new RPCs/tables/triggers and restore policies /
-- validate_like / discover / likes / groups functions from SQL014,
-- SQL005 and SQL016. Do NOT roll back by granting user_roles writes.
-- ============================================================

begin;

-- ------------------------------------------------------------
-- 1. Roles (service-assigned only) + account status
-- ------------------------------------------------------------
create table if not exists public.user_roles (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  role text not null check (role in ('admin','moderator')),
  assigned_by uuid,
  assigned_at timestamptz not null default now()
);
alter table public.user_roles enable row level security;
revoke all on table public.user_roles from public, anon, authenticated;
-- No policies and no grants for authenticated/anon, on purpose.

create table if not exists public.user_account_status (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  status text not null default 'active'
    check (status in ('active','warned','suspended','banned')),
  reason text check (reason is null or char_length(reason) <= 500),
  suspended_until timestamptz,
  warned_at timestamptz,
  banned_at timestamptz,
  last_action_id uuid,
  updated_by uuid,
  updated_at timestamptz not null default now(),
  constraint account_status_suspension_shape check (
    (status = 'suspended' and suspended_until is not null)
    or status <> 'suspended')
);
alter table public.user_account_status enable row level security;
revoke all on table public.user_account_status from public, anon, authenticated;
-- Read only through get_my_account_status(); write only through
-- moderator RPCs. No direct grants/policies for authenticated.

create or replace function public.moderation_role(p_user_id uuid default auth.uid())
returns text language sql stable security definer set search_path = public as $$
  select role from public.user_roles where user_id = p_user_id;
$$;
create or replace function public.is_moderator(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = p_user_id and role in ('admin','moderator'));
$$;
create or replace function public.is_admin(p_user_id uuid default auth.uid())
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.user_roles
                 where user_id = p_user_id and role = 'admin');
$$;
-- Effective status: an expired suspension is active again everywhere,
-- even before any cleanup job rewrites the stored row.
create or replace function public.account_status_of(p_user_id uuid)
returns text language sql stable security definer set search_path = public as $$
  select case
    when s.status = 'suspended' and s.suspended_until <= now() then 'active'
    else coalesce(s.status, 'active') end
  from (select 1) x
  left join public.user_account_status s on s.user_id = p_user_id;
$$;
create or replace function public.account_can_interact(p_user_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.account_status_of(p_user_id) in ('active','warned');
$$;
revoke all on function public.moderation_role(uuid) from public, anon, authenticated;
revoke all on function public.is_moderator(uuid) from public, anon;
revoke all on function public.is_admin(uuid) from public, anon;
revoke all on function public.account_status_of(uuid) from public, anon;
revoke all on function public.account_can_interact(uuid) from public, anon;
grant execute on function public.is_moderator(uuid) to authenticated;
grant execute on function public.is_admin(uuid) to authenticated;
grant execute on function public.account_status_of(uuid) to authenticated;
grant execute on function public.account_can_interact(uuid) to authenticated;

create or replace function public.get_my_moderation_role()
returns text language sql stable security definer set search_path = public as $$
  select public.moderation_role(auth.uid());
$$;
revoke all on function public.get_my_moderation_role() from public, anon;
grant execute on function public.get_my_moderation_role() to authenticated;

-- ------------------------------------------------------------
-- 2. Immutable audit + appeals (one appeal per action)
-- ------------------------------------------------------------
create table if not exists public.moderation_actions (
  id uuid primary key default gen_random_uuid(),
  report_id uuid,
  group_report_id uuid,
  target_user_id uuid,
  actor_id uuid,
  action text not null check (action in (
    'assign','dismiss','warn','suspend','ban','reactivate',
    'appeal_upheld','appeal_overturned')),
  reason text check (reason is null or char_length(reason) <= 500),
  duration_days integer check (duration_days is null or duration_days between 1 and 90),
  previous_status text check (previous_status is null or previous_status in
    ('active','warned','suspended','banned')),
  new_status text check (new_status is null or new_status in
    ('active','warned','suspended','banned')),
  suspended_until timestamptz,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists moderation_actions_target_created_idx
  on public.moderation_actions (target_user_id, created_at desc);
create index if not exists moderation_actions_report_idx
  on public.moderation_actions (report_id, created_at desc);
create index if not exists moderation_actions_group_report_idx
  on public.moderation_actions (group_report_id, created_at desc);
alter table public.moderation_actions enable row level security;
revoke all on table public.moderation_actions from public, anon, authenticated;
drop policy if exists moderation_actions_select_moderator on public.moderation_actions;
create policy moderation_actions_select_moderator on public.moderation_actions
  for select to authenticated using (public.is_moderator());
grant select on public.moderation_actions to authenticated;
-- Insert only from security-definer RPCs; update/delete never.

create or replace function public.moderation_actions_immutable()
returns trigger language plpgsql set search_path = public as $$
begin
  raise exception 'moderation actions are immutable';
end $$;
drop trigger if exists moderation_actions_no_update on public.moderation_actions;
create trigger moderation_actions_no_update
  before update or delete on public.moderation_actions
  for each row execute function public.moderation_actions_immutable();

create table if not exists public.moderation_appeals (
  id uuid primary key default gen_random_uuid(),
  action_id uuid not null unique references public.moderation_actions(id),
  user_id uuid not null references public.profiles(id) on delete cascade,
  message text not null check (char_length(message) between 10 and 1000),
  status text not null default 'pending'
    check (status in ('pending','upheld','overturned')),
  decided_by uuid,
  decision_reason text check (decision_reason is null or char_length(decision_reason) <= 500),
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists moderation_appeals_status_created_idx
  on public.moderation_appeals (status, created_at);
alter table public.moderation_appeals enable row level security;
revoke all on table public.moderation_appeals from public, anon, authenticated;
drop policy if exists moderation_appeals_select_own_or_moderator on public.moderation_appeals;
create policy moderation_appeals_select_own_or_moderator on public.moderation_appeals
  for select to authenticated
  using (user_id = auth.uid() or public.is_moderator());
grant select on public.moderation_appeals to authenticated;
-- Insert/decide only through RPCs below.

-- ------------------------------------------------------------
-- 3. Report queue fields (both report tables)
-- ------------------------------------------------------------
alter table public.reports
  add column if not exists assigned_to uuid,
  add column if not exists action_taken text,
  add column if not exists decision_reason text,
  add column if not exists reviewed_by uuid,
  add column if not exists evidence_snapshot jsonb,
  add column if not exists appeal_status text,
  add column if not exists appeal_id uuid;
alter table public.group_reports
  add column if not exists assigned_to uuid,
  add column if not exists action_taken text,
  add column if not exists decision_reason text,
  add column if not exists reviewed_by uuid,
  add column if not exists evidence_snapshot jsonb,
  add column if not exists appeal_status text,
  add column if not exists appeal_id uuid;

-- Normalize status vocabularies to open/reviewing/actioned/dismissed.
update public.reports set status = 'reviewing' where status = 'reviewed';
update public.group_reports set status = 'reviewing' where status = 'reviewed';
alter table public.reports drop constraint if exists reports_status_check;
alter table public.reports add constraint reports_status_check
  check (status in ('open','reviewing','actioned','dismissed'));
alter table public.group_reports drop constraint if exists group_reports_status_check;
alter table public.group_reports add constraint group_reports_status_check
  check (status in ('open','reviewing','actioned','dismissed'));
alter table public.reports drop constraint if exists reports_action_taken_check;
alter table public.reports add constraint reports_action_taken_check
  check (action_taken is null or action_taken in ('dismiss','warn','suspend','ban'));
alter table public.group_reports drop constraint if exists group_reports_action_taken_check;
alter table public.group_reports add constraint group_reports_action_taken_check
  check (action_taken is null or action_taken in ('dismiss','warn','suspend','ban'));
alter table public.reports drop constraint if exists reports_appeal_status_check;
alter table public.reports add constraint reports_appeal_status_check
  check (appeal_status is null or appeal_status in ('pending','upheld','overturned'));
alter table public.group_reports drop constraint if exists group_reports_appeal_status_check;
alter table public.group_reports add constraint group_reports_appeal_status_check
  check (appeal_status is null or appeal_status in ('pending','upheld','overturned'));

create index if not exists reports_queue_idx
  on public.reports (status, created_at);
create index if not exists group_reports_queue_idx
  on public.group_reports (status, created_at);

-- Reporters can insert their own report (existing policies) but can
-- never set queue state, assignee, action, evidence or appeal fields.
revoke insert (status, assigned_to, action_taken, decision_reason,
               reviewed_by, reviewed_at, evidence_snapshot,
               appeal_status, appeal_id)
  on public.reports from authenticated;
revoke insert (status, assigned_to, action_taken, decision_reason,
               reviewed_by, reviewed_at, evidence_snapshot,
               appeal_status, appeal_id)
  on public.group_reports from authenticated;
revoke update, delete on public.reports from authenticated;
revoke update, delete on public.group_reports from authenticated;

-- ------------------------------------------------------------
-- 4. Limited evidence snapshot at report time
-- ------------------------------------------------------------
create or replace function public.moderation_profile_snapshot(p_user_id uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select case when p.id is null then null else jsonb_build_object(
    'id', p.id, 'first_name', p.first_name, 'age', p.age,
    'location', p.location, 'avatar_url', p.avatar_url,
    'bio', left(coalesce(p.bio,''), 500),
    'interests', coalesce(p.interests,'[]'::jsonb),
    'intention', p.intention, 'verified', coalesce(p.verified,false),
    'account_status', public.account_status_of(p.id))
  end
  from (select 1) x left join public.profiles p on p.id = p_user_id;
$$;
revoke all on function public.moderation_profile_snapshot(uuid)
  from public, anon, authenticated;

create or replace function public.capture_report_evidence()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_messages jsonb := '[]'::jsonb;
begin
  -- Last 10 direct messages between reporter and reported, if matched.
  select coalesce(jsonb_agg(m order by m.created_at), '[]'::jsonb) into v_messages
  from (
    select msg.sender_id, p.first_name as sender_name,
           case when msg.message_type = 'voice' then null
                else left(coalesce(msg.body,''), 500) end as body,
           coalesce(msg.message_type,'text') as message_type,
           msg.duration_seconds, msg.created_at
    from public.messages msg
    join public.matches mt on mt.id = msg.match_id
    left join public.profiles p on p.id = msg.sender_id
    where ((mt.user_a = new.reporter_id and mt.user_b = new.reported_id)
        or (mt.user_a = new.reported_id and mt.user_b = new.reporter_id))
      and msg.created_at <= now()
    order by msg.created_at desc limit 10
  ) m;
  new.evidence_snapshot := jsonb_build_object(
    'captured_at', now(),
    'reported_profile', public.moderation_profile_snapshot(new.reported_id),
    'reporter', public.moderation_profile_snapshot(new.reporter_id),
    'messages', v_messages);
  return new;
exception when others then
  -- Evidence capture must never block a safety report.
  new.evidence_snapshot := jsonb_build_object('captured_at', now());
  return new;
end $$;
drop trigger if exists reports_capture_evidence on public.reports;
create trigger reports_capture_evidence
  before insert on public.reports
  for each row execute function public.capture_report_evidence();

create or replace function public.capture_group_report_evidence()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_messages jsonb := '[]'::jsonb; v_group jsonb;
begin
  select jsonb_build_object('id',g.id,'name',g.name,'purpose',g.purpose,
           'area',g.area,'visibility',g.visibility,'event_at',g.event_at,
           'ends_at',g.ends_at,'owner_id',g.owner_id)
    into v_group from public.groups g where g.id = new.group_id;
  select coalesce(jsonb_agg(m order by m.created_at), '[]'::jsonb) into v_messages
  from (
    select gm.sender_id, p.first_name as sender_name,
           case when gm.kind = 'voice' then null
                else left(coalesce(gm.body,''), 500) end as body,
           gm.kind as message_type, gm.duration_seconds, gm.created_at
    from public.group_messages gm
    left join public.profiles p on p.id = gm.sender_id
    where gm.group_id = new.group_id
      and (new.reported_user_id is null or gm.sender_id = new.reported_user_id
           or gm.sender_id = new.reporter_id)
    order by gm.created_at desc limit 10
  ) m;
  new.evidence_snapshot := jsonb_build_object(
    'captured_at', now(), 'group', v_group,
    'reported_profile', public.moderation_profile_snapshot(new.reported_user_id),
    'reporter', public.moderation_profile_snapshot(new.reporter_id),
    'messages', v_messages);
  return new;
exception when others then
  new.evidence_snapshot := jsonb_build_object('captured_at', now());
  return new;
end $$;
drop trigger if exists group_reports_capture_evidence on public.group_reports;
create trigger group_reports_capture_evidence
  before insert on public.group_reports
  for each row execute function public.capture_group_report_evidence();

-- ------------------------------------------------------------
-- 5. Own status + appeal once
-- ------------------------------------------------------------
create or replace function public.get_my_account_status()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_status text; v_row public.user_account_status%rowtype;
        v_action public.moderation_actions%rowtype; v_appeal public.moderation_appeals%rowtype;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  v_status := public.account_status_of(v_uid);
  select * into v_row from public.user_account_status where user_id = v_uid;
  if v_row.last_action_id is not null then
    select * into v_action from public.moderation_actions where id = v_row.last_action_id;
  end if;
  select * into v_appeal from public.moderation_appeals
   where user_id = v_uid order by created_at desc limit 1;
  return jsonb_build_object(
    'status', v_status,
    'reason', case when v_status = 'active' then null else v_row.reason end,
    'suspended_until', case when v_status = 'suspended' then v_row.suspended_until else null end,
    'warned_at', v_row.warned_at, 'banned_at', v_row.banned_at,
    'action_id', v_action.id, 'action', v_action.action,
    'action_at', v_action.created_at,
    'can_appeal', v_action.id is not null
      and v_action.action in ('warn','suspend','ban')
      and not exists (select 1 from public.moderation_appeals ap
                      where ap.action_id = v_action.id),
    'appeal_status', v_appeal.status,
    'appeal_decision_reason', v_appeal.decision_reason,
    'appeal_decided_at', v_appeal.decided_at);
end $$;
revoke all on function public.get_my_account_status() from public, anon;
grant execute on function public.get_my_account_status() to authenticated;

create or replace function public.submit_moderation_appeal(
  p_action_id uuid, p_message text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_action public.moderation_actions%rowtype; v_id uuid;
begin
  if v_uid is null then raise exception 'not signed in'; end if;
  if char_length(btrim(coalesce(p_message,''))) not between 10 and 1000 then
    raise exception 'appeal message must be 10-1000 characters';
  end if;
  select * into v_action from public.moderation_actions where id = p_action_id;
  if v_action.id is null or v_action.target_user_id <> v_uid
     or v_action.action not in ('warn','suspend','ban') then
    raise exception 'this action cannot be appealed';
  end if;
  insert into public.moderation_appeals (action_id, user_id, message)
  values (p_action_id, v_uid, btrim(p_message))
  returning id into v_id;
  update public.reports set appeal_status = 'pending', appeal_id = v_id
   where id = v_action.report_id;
  update public.group_reports set appeal_status = 'pending', appeal_id = v_id
   where id = v_action.group_report_id;
  return v_id;
exception when unique_violation then
  raise exception 'you already appealed this action';
end $$;
revoke all on function public.submit_moderation_appeal(uuid,text) from public, anon;
grant execute on function public.submit_moderation_appeal(uuid,text) to authenticated;

-- ------------------------------------------------------------
-- 6. Moderator queue / assign / decide / appeal decide
-- ------------------------------------------------------------
create or replace function public.require_moderator()
returns text language plpgsql stable security definer set search_path = public as $$
declare v_role text := public.moderation_role(auth.uid());
begin
  if v_role is null then raise exception 'moderator only'; end if;
  return v_role;
end $$;
revoke all on function public.require_moderator() from public, anon, authenticated;

create or replace function public.get_moderation_queue(
  p_status text default 'open', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_result jsonb;
begin
  perform public.require_moderator();
  if p_status not in ('open','reviewing','actioned','dismissed') then
    raise exception 'invalid status';
  end if;
  with unified as (
    select 'report'::text as source, r.id, r.created_at, r.status, r.reason,
           r.details, r.reporter_id, r.reported_id as target_user_id,
           null::uuid as group_id, r.assigned_to, r.action_taken,
           r.decision_reason, r.reviewed_by, r.reviewed_at,
           r.appeal_status, r.evidence_snapshot
    from public.reports r where r.status = p_status
    union all
    select 'group_report', gr.id, gr.created_at, gr.status, gr.reason,
           gr.details, gr.reporter_id, gr.reported_user_id,
           gr.group_id, gr.assigned_to, gr.action_taken,
           gr.decision_reason, gr.reviewed_by, gr.reviewed_at,
           gr.appeal_status, gr.evidence_snapshot
    from public.group_reports gr where gr.status = p_status
  ), limited as (
    select * from unified order by created_at asc
    limit greatest(1, least(coalesce(p_limit,50), 100))
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'source', l.source, 'id', l.id, 'created_at', l.created_at,
    'status', l.status, 'reason', l.reason, 'details', l.details,
    'reporter', public.moderation_profile_snapshot(l.reporter_id),
    'reported', public.moderation_profile_snapshot(l.target_user_id),
    'target_user_id', l.target_user_id, 'group_id', l.group_id,
    'group', case when l.group_id is null then null else (
      select jsonb_build_object('id',g.id,'name',g.name,'purpose',g.purpose,
        'area',g.area,'visibility',g.visibility,'event_at',g.event_at,
        'ends_at',g.ends_at,'owner_id',g.owner_id)
      from public.groups g where g.id = l.group_id) end,
    'assigned_to', l.assigned_to,
    'assignee', public.moderation_profile_snapshot(l.assigned_to),
    'action_taken', l.action_taken, 'decision_reason', l.decision_reason,
    'reviewed_by', l.reviewed_by, 'reviewed_at', l.reviewed_at,
    'appeal_status', l.appeal_status,
    'target_status', case when l.target_user_id is null then null
                          else public.account_status_of(l.target_user_id) end,
    'evidence', coalesce(l.evidence_snapshot, jsonb_build_object(
      'reported_profile', public.moderation_profile_snapshot(l.target_user_id),
      'reporter', public.moderation_profile_snapshot(l.reporter_id),
      'messages', '[]'::jsonb)),
    'prior_actions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id',a.id,'action',a.action,'reason',a.reason,
        'duration_days',a.duration_days,'created_at',a.created_at,
        'actor', public.moderation_profile_snapshot(a.actor_id))
        order by a.created_at desc)
      from (select * from public.moderation_actions ma
            where ma.target_user_id = l.target_user_id
            order by ma.created_at desc limit 5) a), '[]'::jsonb)
  ) order by l.created_at asc), '[]'::jsonb)
  into v_result from limited l;
  return v_result;
end $$;
revoke all on function public.get_moderation_queue(text,integer) from public, anon;
grant execute on function public.get_moderation_queue(text,integer) to authenticated;

create or replace function public.get_moderation_appeals(
  p_status text default 'pending', p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_result jsonb;
begin
  perform public.require_moderator();
  if p_status not in ('pending','upheld','overturned') then
    raise exception 'invalid status';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'action_id', a.action_id, 'message', a.message,
    'status', a.status, 'created_at', a.created_at,
    'decided_by', a.decided_by, 'decision_reason', a.decision_reason,
    'decided_at', a.decided_at,
    'user', public.moderation_profile_snapshot(a.user_id),
    'target_status', public.account_status_of(a.user_id),
    'action', (select jsonb_build_object(
        'id',ma.id,'action',ma.action,'reason',ma.reason,
        'duration_days',ma.duration_days,'suspended_until',ma.suspended_until,
        'previous_status',ma.previous_status,'new_status',ma.new_status,
        'created_at',ma.created_at,
        'actor', public.moderation_profile_snapshot(ma.actor_id))
      from public.moderation_actions ma where ma.id = a.action_id)
  ) order by a.created_at asc), '[]'::jsonb)
  into v_result
  from (select * from public.moderation_appeals
        where status = p_status order by created_at asc
        limit greatest(1, least(coalesce(p_limit,50),100))) a;
  return v_result;
end $$;
revoke all on function public.get_moderation_appeals(text,integer) from public, anon;
grant execute on function public.get_moderation_appeals(text,integer) to authenticated;

create or replace function public.assign_moderation_report(
  p_source text, p_report_id uuid, p_assign_to_me boolean default true)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_target uuid; v_n integer;
begin
  perform public.require_moderator();
  v_target := case when coalesce(p_assign_to_me,true) then v_uid else null end;
  if p_source = 'report' then
    update public.reports
       set assigned_to = v_target,
           status = case when v_target is not null and status='open'
                         then 'reviewing' else status end
     where id = p_report_id and status in ('open','reviewing');
  elsif p_source = 'group_report' then
    update public.group_reports
       set assigned_to = v_target,
           status = case when v_target is not null and status='open'
                         then 'reviewing' else status end
     where id = p_report_id and status in ('open','reviewing');
  else raise exception 'invalid source';
  end if;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'report not open'; end if;
  insert into public.moderation_actions
    (report_id, group_report_id, actor_id, action, metadata)
  values (case when p_source='report' then p_report_id end,
          case when p_source='group_report' then p_report_id end,
          v_uid, 'assign',
          jsonb_build_object('assigned_to', v_target));
  return true;
end $$;
revoke all on function public.assign_moderation_report(text,uuid,boolean) from public, anon;
grant execute on function public.assign_moderation_report(text,uuid,boolean) to authenticated;

create or replace function public.decide_moderation_report(
  p_source text, p_report_id uuid, p_action text,
  p_reason text default null, p_duration_days integer default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_role text; v_target uuid;
  v_prev text; v_new text; v_until timestamptz; v_action_id uuid;
  v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
  v_report_status text;
begin
  v_role := public.require_moderator();
  if p_action not in ('dismiss','warn','suspend','ban') then
    raise exception 'invalid action';
  end if;
  if p_action in ('warn','suspend','ban')
     and char_length(coalesce(v_reason,'')) not between 3 and 500 then
    raise exception 'a short reason is required';
  end if;
  if p_action = 'suspend'
     and (p_duration_days is null or p_duration_days not between 1 and 90) then
    raise exception 'choose suspension days 1-90';
  end if;

  if p_source = 'report' then
    select reported_id, status into v_target, v_report_status
      from public.reports where id = p_report_id for update;
  elsif p_source = 'group_report' then
    select reported_user_id, status into v_target, v_report_status
      from public.group_reports where id = p_report_id for update;
  else raise exception 'invalid source';
  end if;
  if v_report_status is null then raise exception 'report not found'; end if;
  if v_report_status not in ('open','reviewing') then
    raise exception 'report already decided';
  end if;
  if p_action <> 'dismiss' and v_target is null then
    raise exception 'this report has no reported user to action';
  end if;
  if v_target = v_uid then raise exception 'you cannot action yourself'; end if;
  -- Hierarchy: moderators action regular users only; admins may action
  -- moderators, never another admin (service/dashboard only).
  if v_target is not null and public.moderation_role(v_target) = 'admin' then
    raise exception 'admins can only be actioned from the dashboard';
  end if;
  if v_target is not null and v_role = 'moderator'
     and public.moderation_role(v_target) is not null then
    raise exception 'moderators cannot action moderators';
  end if;

  v_prev := case when v_target is null then null
                 else public.account_status_of(v_target) end;
  if p_action = 'warn' and v_prev in ('suspended','banned') then
    raise exception 'account is already restricted more strongly';
  end if;
  if p_action = 'suspend' and v_prev = 'banned' then
    raise exception 'account is already banned';
  end if;
  v_new := case p_action
    when 'dismiss' then v_prev
    when 'warn' then 'warned'
    when 'suspend' then 'suspended'
    when 'ban' then 'banned' end;
  v_until := case when p_action = 'suspend'
                  then now() + make_interval(days => p_duration_days) end;

  insert into public.moderation_actions
    (report_id, group_report_id, target_user_id, actor_id, action, reason,
     duration_days, previous_status, new_status, suspended_until)
  values (case when p_source='report' then p_report_id end,
          case when p_source='group_report' then p_report_id end,
          v_target, v_uid, p_action, v_reason,
          case when p_action='suspend' then p_duration_days end,
          v_prev, v_new, v_until)
  returning id into v_action_id;

  if p_action <> 'dismiss' then
    insert into public.user_account_status
      (user_id, status, reason, suspended_until, warned_at, banned_at,
       last_action_id, updated_by, updated_at)
    values (v_target, v_new, v_reason, v_until,
            case when p_action='warn' then now() end,
            case when p_action='ban' then now() end,
            v_action_id, v_uid, now())
    on conflict (user_id) do update set
      status = excluded.status, reason = excluded.reason,
      suspended_until = excluded.suspended_until,
      warned_at = coalesce(excluded.warned_at, public.user_account_status.warned_at),
      banned_at = coalesce(excluded.banned_at, public.user_account_status.banned_at),
      last_action_id = excluded.last_action_id,
      updated_by = excluded.updated_by, updated_at = now();
  end if;

  if p_source = 'report' then
    update public.reports set
      status = case when p_action='dismiss' then 'dismissed' else 'actioned' end,
      assigned_to = coalesce(assigned_to, v_uid),
      action_taken = p_action, decision_reason = v_reason,
      reviewed_by = v_uid, reviewed_at = now()
    where id = p_report_id;
  else
    update public.group_reports set
      status = case when p_action='dismiss' then 'dismissed' else 'actioned' end,
      assigned_to = coalesce(assigned_to, v_uid),
      action_taken = p_action, decision_reason = v_reason,
      reviewed_by = v_uid, reviewed_at = now()
    where id = p_report_id;
  end if;
  return jsonb_build_object('action_id', v_action_id, 'action', p_action,
    'target_user_id', v_target, 'new_status', v_new,
    'suspended_until', v_until);
end $$;
revoke all on function public.decide_moderation_report(text,uuid,text,text,integer)
  from public, anon;
grant execute on function public.decide_moderation_report(text,uuid,text,text,integer)
  to authenticated;

create or replace function public.decide_moderation_appeal(
  p_appeal_id uuid, p_overturn boolean, p_reason text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid(); v_role text;
  v_appeal public.moderation_appeals%rowtype;
  v_action public.moderation_actions%rowtype;
  v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
  v_prev text; v_new text; v_audit_id uuid; v_latest uuid;
begin
  v_role := public.require_moderator();
  if p_overturn is null then raise exception 'choose uphold or overturn'; end if;
  if char_length(coalesce(v_reason,'')) not between 3 and 500 then
    raise exception 'a short reason is required';
  end if;
  select * into v_appeal from public.moderation_appeals
   where id = p_appeal_id for update;
  if v_appeal.id is null then raise exception 'appeal not found'; end if;
  if v_appeal.status <> 'pending' then raise exception 'appeal already decided'; end if;
  if v_appeal.user_id = v_uid then raise exception 'you cannot decide your own appeal'; end if;
  if public.moderation_role(v_appeal.user_id) = 'admin' then
    raise exception 'admins can only be actioned from the dashboard';
  end if;
  if v_role = 'moderator' and public.moderation_role(v_appeal.user_id) is not null then
    raise exception 'moderators cannot action moderators';
  end if;
  select * into v_action from public.moderation_actions where id = v_appeal.action_id;
  v_prev := public.account_status_of(v_appeal.user_id);
  v_new := v_prev;

  if p_overturn then
    -- Restore only if this action is still the latest restriction;
    -- a newer warn/suspend/ban stays in force.
    select id into v_latest from public.moderation_actions
     where target_user_id = v_appeal.user_id
       and action in ('warn','suspend','ban')
     order by created_at desc limit 1;
    if v_latest = v_action.id then
      v_new := case when v_action.previous_status in ('active','warned')
                    then v_action.previous_status else 'active' end;
      insert into public.user_account_status
        (user_id, status, reason, suspended_until, last_action_id, updated_by, updated_at)
      values (v_appeal.user_id, v_new, v_reason, null, null, v_uid, now())
      on conflict (user_id) do update set
        status = excluded.status, reason = excluded.reason,
        suspended_until = null, last_action_id = null,
        updated_by = excluded.updated_by, updated_at = now();
    end if;
  end if;

  insert into public.moderation_actions
    (report_id, group_report_id, target_user_id, actor_id, action, reason,
     previous_status, new_status, metadata)
  values (v_action.report_id, v_action.group_report_id, v_appeal.user_id,
          v_uid, case when p_overturn then 'appeal_overturned' else 'appeal_upheld' end,
          v_reason, v_prev, v_new,
          jsonb_build_object('appeal_id', v_appeal.id,
                             'appealed_action_id', v_action.id))
  returning id into v_audit_id;

  update public.moderation_appeals set
    status = case when p_overturn then 'overturned' else 'upheld' end,
    decided_by = v_uid, decision_reason = v_reason, decided_at = now()
  where id = p_appeal_id;
  update public.reports set
    appeal_status = case when p_overturn then 'overturned' else 'upheld' end
  where id = v_action.report_id;
  update public.group_reports set
    appeal_status = case when p_overturn then 'overturned' else 'upheld' end
  where id = v_action.group_report_id;
  return jsonb_build_object('appeal_id', v_appeal.id,
    'status', case when p_overturn then 'overturned' else 'upheld' end,
    'new_status', v_new, 'audit_action_id', v_audit_id);
end $$;
revoke all on function public.decide_moderation_appeal(uuid,boolean,text)
  from public, anon;
grant execute on function public.decide_moderation_appeal(uuid,boolean,text)
  to authenticated;

-- Direct reactivation for mistakes (audited; hierarchy rules apply).
create or replace function public.reactivate_account(
  p_user_id uuid, p_reason text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_uid uuid := auth.uid(); v_role text; v_prev text; v_id uuid;
        v_reason text := nullif(btrim(coalesce(p_reason,'')), '');
begin
  v_role := public.require_moderator();
  if p_user_id = v_uid then raise exception 'you cannot action yourself'; end if;
  if public.moderation_role(p_user_id) = 'admin' then
    raise exception 'admins can only be actioned from the dashboard';
  end if;
  if v_role = 'moderator' and public.moderation_role(p_user_id) is not null then
    raise exception 'moderators cannot action moderators';
  end if;
  if char_length(coalesce(v_reason,'')) not between 3 and 500 then
    raise exception 'a short reason is required';
  end if;
  v_prev := public.account_status_of(p_user_id);
  insert into public.moderation_actions
    (target_user_id, actor_id, action, reason, previous_status, new_status)
  values (p_user_id, v_uid, 'reactivate', v_reason, v_prev, 'active')
  returning id into v_id;
  insert into public.user_account_status
    (user_id, status, reason, suspended_until, last_action_id, updated_by, updated_at)
  values (p_user_id, 'active', v_reason, null, null, v_uid, now())
  on conflict (user_id) do update set status='active', reason=excluded.reason,
    suspended_until=null, last_action_id=null,
    updated_by=excluded.updated_by, updated_at=now();
  return jsonb_build_object('action_id', v_id, 'new_status', 'active');
end $$;
revoke all on function public.reactivate_account(uuid,text) from public, anon;
grant execute on function public.reactivate_account(uuid,text) to authenticated;

-- ------------------------------------------------------------
-- 7. Enforcement: profiles, photos, likes, messages, groups
-- ------------------------------------------------------------
-- Profiles: own always; others only when both sides can interact
-- (active/warned), target not snoozed, or matched while both can
-- interact. Suspended/banned people disappear from Swipe/Likes/
-- chats/groups for everyone else.
drop policy if exists "profiles_select_visible" on public.profiles;
create policy "profiles_select_visible" on public.profiles
  for select to authenticated using (
    id = auth.uid()
    or (public.account_can_interact(auth.uid())
        and public.account_can_interact(id)
        and ((snoozed_until is null or snoozed_until <= now())
             or exists (select 1 from public.matches m
               where (m.user_a=auth.uid() and m.user_b=profiles.id)
                  or (m.user_b=auth.uid() and m.user_a=profiles.id))))
  );

drop policy if exists "profile_photos_select_visible" on public.profile_photos;
create policy "profile_photos_select_visible" on public.profile_photos
  for select to authenticated using (
    user_id = auth.uid()
    or (public.account_can_interact(auth.uid())
        and public.account_can_interact(user_id)
        and exists (select 1 from public.profiles p
                    where p.id = profile_photos.user_id
                      and (p.snoozed_until is null or p.snoozed_until <= now())))
  );

-- Private photo bucket signing follows the same rule (SQL016 + status).
create or replace function public.can_view_profile_photo(p_path text)
returns boolean language sql stable security definer set search_path=public as $$
  select auth.uid() is not null and (
    split_part(p_path,'/',1) = auth.uid()::text
    or exists (
      select 1 from public.profiles owner
      where owner.id::text = split_part(p_path,'/',1)
        and public.account_can_interact(auth.uid())
        and public.account_can_interact(owner.id)
        and not exists (select 1 from public.blocks b
          where (b.blocker_id=auth.uid() and b.blocked_id=owner.id)
             or (b.blocker_id=owner.id and b.blocked_id=auth.uid()))
        and (
          (owner.snoozed_until is null or owner.snoozed_until <= now())
          or exists (select 1 from public.matches m
            where (m.user_a=auth.uid() and m.user_b=owner.id)
               or (m.user_b=auth.uid() and m.user_a=owner.id))
          or exists (select 1 from public.group_members mine
            join public.group_members theirs on theirs.group_id=mine.group_id
            where mine.user_id=auth.uid() and theirs.user_id=owner.id
              and mine.status='joined' and theirs.status='joined')
        )
    )
  );
$$;
revoke all on function public.can_view_profile_photo(text) from public, anon;
grant execute on function public.can_view_profile_photo(text) to authenticated;

-- Likes/swipes: restricted accounts cannot swipe at all, and nobody
-- can like a restricted account (validate_like from SQL014 + status).
create or replace function public.validate_like() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  if not public.account_can_interact(new.liker_id) then
    raise exception 'account restricted';
  end if;
  if exists (select 1 from public.blocks b where
    (b.blocker_id=new.liker_id and b.blocked_id=new.liked_id) or
    (b.blocker_id=new.liked_id and b.blocked_id=new.liker_id)) then
    raise exception 'blocked';
  end if;
  if new.is_like and not exists (
    select 1 from public.profiles me join public.profiles p on p.id=new.liked_id
    where me.id=new.liker_id
      and public.account_can_interact(me.id)
      and public.account_can_interact(p.id)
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

-- Discover / Likes / Groups are security-definer RPCs, so wrap the
-- existing bodies with status filtering. Renaming happens once; the
-- *_unfiltered bodies are revoked from authenticated so direct API
-- calls cannot bypass the wrapper.
do $$
begin
  if to_regprocedure('public.get_discover_profiles_v2_unfiltered(integer,integer,integer,boolean,jsonb)') is null
     and to_regprocedure('public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb)') is not null then
    alter function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb)
      rename to get_discover_profiles_v2_unfiltered;
  end if;
  if to_regprocedure('public.get_likes_received_unfiltered(integer)') is null
     and to_regprocedure('public.get_likes_received(integer)') is not null then
    alter function public.get_likes_received(integer)
      rename to get_likes_received_unfiltered;
  end if;
  if to_regprocedure('public.get_groups_unfiltered()') is null
     and to_regprocedure('public.get_groups()') is not null then
    alter function public.get_groups() rename to get_groups_unfiltered;
  end if;
end $$;

create or replace function public.get_discover_profiles_v2(
  p_limit integer default 20, p_age_min integer default 18,
  p_age_max integer default 100, p_verified_only boolean default false,
  p_interests jsonb default '[]'::jsonb)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,
  bio text,interests jsonb,gender text,intention text,verified boolean,
  studies_work text,photos jsonb,last_active_at timestamptz,headline text,
  education text,languages text[],height_cm integer,show_height boolean,
  star_sign text,prompts jsonb,summary_text text,summary_visible boolean)
language sql stable security definer set search_path = public as $$
  select d.* from public.get_discover_profiles_v2_unfiltered(
      50, p_age_min, p_age_max, p_verified_only, p_interests) d
  where public.account_can_interact(auth.uid())
    and public.account_can_interact(d.id)
  limit greatest(1, least(coalesce(p_limit,20), 50));
$$;

create or replace function public.get_likes_received(p_limit integer default 50)
returns table(id uuid,first_name text,age integer,location text,avatar_url text,
  bio text,interests jsonb,gender text,intention text,verified boolean,
  studies_work text,photos jsonb,like_message text,liked_at timestamptz,
  headline text,education text,languages text[],height_cm integer,
  show_height boolean,star_sign text,prompts jsonb,summary_text text,
  summary_visible boolean)
language sql stable security definer set search_path = public as $$
  select l.* from public.get_likes_received_unfiltered(100) l
  where public.account_can_interact(auth.uid())
    and public.account_can_interact(l.id)
  limit greatest(1, least(coalesce(p_limit,50), 100));
$$;

create or replace function public.get_groups()
returns table(id uuid,owner_id uuid,name text,purpose text,area text,
  visibility text,event_at timestamptz,ends_at timestamptz,capacity integer,
  created_at timestamptz,member_count bigint,places_left integer,
  my_status text,my_role text,request_count bigint)
language sql stable security definer set search_path = public as $$
  select g.* from public.get_groups_unfiltered() g
  where public.account_can_interact(auth.uid())
    and (public.account_can_interact(g.owner_id) or g.my_status = 'joined');
$$;

revoke all on function public.get_discover_profiles_v2_unfiltered(integer,integer,integer,boolean,jsonb)
  from public, anon, authenticated;
revoke all on function public.get_likes_received_unfiltered(integer)
  from public, anon, authenticated;
revoke all on function public.get_groups_unfiltered()
  from public, anon, authenticated;
revoke all on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb)
  from public, anon;
revoke all on function public.get_likes_received(integer) from public, anon;
revoke all on function public.get_groups() from public, anon;
grant execute on function public.get_discover_profiles_v2(integer,integer,integer,boolean,jsonb)
  to authenticated;
grant execute on function public.get_likes_received(integer) to authenticated;
grant execute on function public.get_groups() to authenticated;

-- Messages (direct, place and voice RPCs all insert here): neither
-- side may be suspended/banned. Trigger covers every insert path.
create or replace function public.enforce_message_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_other uuid;
begin
  if not public.account_can_interact(new.sender_id) then
    raise exception 'account restricted';
  end if;
  select case when m.user_a = new.sender_id then m.user_b else m.user_a end
    into v_other from public.matches m where m.id = new.match_id;
  if v_other is not null and not public.account_can_interact(v_other) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists messages_account_status on public.messages;
create trigger messages_account_status before insert on public.messages
  for each row execute function public.enforce_message_account_status();

create or replace function public.enforce_group_message_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.account_can_interact(new.sender_id) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists group_messages_account_status on public.group_messages;
create trigger group_messages_account_status before insert on public.group_messages
  for each row execute function public.enforce_group_message_account_status();

-- Groups: restricted accounts cannot create groups, join/request, or
-- be approved; group history/members are not readable while restricted.
create or replace function public.enforce_group_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.account_can_interact(new.owner_id) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists groups_account_status on public.groups;
create trigger groups_account_status before insert on public.groups
  for each row execute function public.enforce_group_account_status();

create or replace function public.enforce_group_member_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status in ('joined','requested')
     and not public.account_can_interact(new.user_id) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists group_members_account_status on public.group_members;
create trigger group_members_account_status
  before insert or update of status on public.group_members
  for each row execute function public.enforce_group_member_account_status();

drop policy if exists "group_members_select" on public.group_members;
create policy "group_members_select" on public.group_members
  for select to authenticated using (
    user_id = auth.uid()
    or (public.account_can_interact(auth.uid())
        and (public.is_group_admin(group_id)
             or (status = 'joined' and public.is_group_member(group_id))))
  );
drop policy if exists "group_messages_select_member" on public.group_messages;
create policy "group_messages_select_member" on public.group_messages
  for select to authenticated using (
    public.account_can_interact(auth.uid())
    and public.is_group_member(group_id));

-- Matches cannot form with a restricted account (belt and braces;
-- validate_like already blocks the like that would create it).
create or replace function public.enforce_match_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not public.account_can_interact(new.user_a)
     or not public.account_can_interact(new.user_b) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists matches_account_status on public.matches;
create trigger matches_account_status before insert on public.matches
  for each row execute function public.enforce_match_account_status();

-- Restricted accounts cannot edit their profile or photos to evade
-- review. Service/moderator RPCs do not update profiles; auth.uid()
-- is null for service-role work, so only self-edits are blocked.
create or replace function public.enforce_profile_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and auth.uid() = new.id
     and not public.account_can_interact(new.id) then
    raise exception 'account restricted';
  end if;
  return new;
end $$;
drop trigger if exists profiles_account_status on public.profiles;
create trigger profiles_account_status before update on public.profiles
  for each row execute function public.enforce_profile_account_status();

create or replace function public.enforce_photo_account_status()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_user uuid := coalesce(new.user_id, old.user_id);
begin
  if auth.uid() is not null and auth.uid() = v_user
     and not public.account_can_interact(v_user) then
    raise exception 'account restricted';
  end if;
  return coalesce(new, old);
end $$;
drop trigger if exists profile_photos_account_status on public.profile_photos;
create trigger profile_photos_account_status
  before insert or update on public.profile_photos
  for each row execute function public.enforce_photo_account_status();

notify pgrst, 'reload schema';
commit;

-- ============================================================
-- FOUNDER BOOTSTRAP — run separately, AFTER the SQL above succeeds.
-- Replace YOUR-EMAIL@example.com with the email you log in to Chance
-- with. Run it in the Supabase SQL Editor (dashboard admin rights).
-- Never put a service_role key in the app or GitHub.
--
-- insert into public.user_roles (user_id, role)
-- select id, 'admin' from auth.users
-- where lower(email) = lower('YOUR-EMAIL@example.com')
-- on conflict (user_id) do update set role = 'admin', assigned_at = now();
--
-- Check it worked (expect one row, role = admin):
-- select u.email, r.role from public.user_roles r
-- join auth.users u on u.id = r.user_id;
--
-- Add a moderator later the same way with role = 'moderator' and
-- their Chance login email. Remove a role only from the dashboard:
-- delete from public.user_roles
-- where user_id = (select id from auth.users
--                  where lower(email) = lower('YOUR-EMAIL@example.com'));
-- ============================================================
