-- ============================================================
-- CHANCE — Photo slots fix (second picture upload)
-- Run AFTER 010. SQL Editor > New query > Run.
-- Expect: Success. No rows returned. Idempotent, deletes nothing.
-- Old uploads could leave several profile_photos rows at
-- slot/position 0. Renumber each user's photos 0..5
-- (primary first, then oldest) so slots are unique.
-- ============================================================
with ranked as (
  select id,
    (row_number() over (
      partition by user_id
      order by is_primary desc, coalesce(slot, position, 9), created_at, id
    ) - 1) as rn
  from public.profile_photos
)
update public.profile_photos ph
set slot = ranked.rn, position = ranked.rn, is_primary = (ranked.rn = 0)
from ranked
where ranked.id = ph.id and ranked.rn <= 5;

-- Any rows beyond 6 keep their file but leave the slots.
with ranked as (
  select id,
    (row_number() over (
      partition by user_id
      order by is_primary desc, coalesce(slot, position, 9), created_at, id
    ) - 1) as rn
  from public.profile_photos
)
update public.profile_photos ph
set slot = null, is_primary = false
from ranked
where ranked.id = ph.id and ranked.rn > 5;

grant select, insert, update, delete on public.profile_photos to authenticated;
notify pgrst, 'reload schema';
