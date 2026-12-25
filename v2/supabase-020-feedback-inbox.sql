-- ============================================================
-- CHANCE — SQL020: Admin Feedback inbox (prepared, NOT run)
-- Run AFTER SQL013 (feedback table), SQL018 (moderation roles)
-- and SQL019 (core RLS). Safe to re-run. One transaction.
--
-- Why: feedback is insert-only (SQL013/SQL019) — nobody can read
-- it in the app. These two RPCs let admin/moderator accounts
-- read the inbox and mark items reviewed/done. Regular users
-- still cannot read anyone's feedback, including their own.
-- Until this runs, check feedback in Supabase Dashboard →
-- Table Editor → feedback.
-- ============================================================
begin;

create or replace function public.get_feedback_inbox(
  p_limit integer default 100)
returns jsonb language plpgsql stable security definer
set search_path = public as $$
declare v_result jsonb;
begin
  perform public.require_moderator();
  select coalesce(jsonb_agg(row_to_json(x) order by x.created_at desc), '[]'::jsonb)
    into v_result
  from (
    select f.id, f.category, f.message, f.contact, f.language,
           f.app_version, f.status, f.created_at,
           jsonb_build_object(
             'id', p.id, 'first_name', p.first_name,
             'age', p.age, 'location', p.location,
             'avatar_url', p.avatar_url) as user
    from public.feedback f
    left join public.profiles p on p.id = f.user_id
    order by f.created_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 200))
  ) x;
  return v_result;
end $$;
revoke all on function public.get_feedback_inbox(integer)
  from public, anon;
grant execute on function public.get_feedback_inbox(integer)
  to authenticated;

create or replace function public.set_feedback_status(
  p_feedback_id uuid, p_status text)
returns void language plpgsql security definer
set search_path = public as $$
begin
  perform public.require_moderator();
  if p_status not in ('new','read','done') then
    raise exception 'invalid status';
  end if;
  update public.feedback set status = p_status
   where id = p_feedback_id;
  if not found then raise exception 'feedback not found'; end if;
end $$;
revoke all on function public.set_feedback_status(uuid, text)
  from public, anon;
grant execute on function public.set_feedback_status(uuid, text)
  to authenticated;

commit;

-- Verify (as admin in the app): Settings → Admin → Feedback tab
-- lists submissions; Mark reviewed / Done changes the tag.
-- Verify (as a normal user, direct API): both RPCs must fail
-- with 'moderator only'; select on public.feedback stays denied.
-- Rollback: drop function public.get_feedback_inbox(integer);
--           drop function public.set_feedback_status(uuid, text);
