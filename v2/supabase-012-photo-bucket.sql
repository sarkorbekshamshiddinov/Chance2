-- CHANCE v2 — SQL 012: profile-photos bucket limits for flagship photos
-- Run in Supabase SQL Editor AFTER Phase 1 (bucket exists). Idempotent.
--
-- Why: the app now accepts originals up to 100 MB, but it NEVER uploads the
-- original. The browser downscales to max 2400px and adaptively encodes
-- JPEG under 2 MB; the cropped upload is 900x1200 JPEG under 2 MB.
-- So the bucket does not need a 100 MB limit — it needs a limit safely
-- above the compressed upload, and a MIME allowlist so nobody can bypass
-- the client and store huge originals or non-images directly.
--
-- Phase 1 created the bucket with no file_size_limit / allowed_mime_types
-- (NULL = project-global defaults, which may be lower than expected).
-- This sets an explicit 5 MB cap (compressed upload is <2 MB, headroom
-- for older app versions) and image-only MIME types.
-- Public/private is NOT changed here (separate privacy decision).
-- Rollback: update storage.buckets set file_size_limit = null,
--   allowed_mime_types = null where id = 'profile-photos';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-photos', 'profile-photos', true,
  5 * 1024 * 1024,
  array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/avif']
)
on conflict (id) do update
  set file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Verify (optional, run separately):
-- select id, public, file_size_limit, allowed_mime_types
-- from storage.buckets where id = 'profile-photos';
