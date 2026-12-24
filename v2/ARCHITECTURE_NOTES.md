# Architecture Notes
Static GitHub Pages /Chance2/v2/: index.html, style.css, app.js, lazy places-data.js (86,501 B) + 14 places-photos-<kind>.js chunks (114–345 KB each, total catalogue ~2.8 MB, not initial load).
Supabase publishable key frontend; Auth/Postgres/RLS/RPC/Realtime/Storage profile-photos. SQL 003 fields, 004 groups, 005 audit fixes run; 006 prepared not run.
Device-local: theme, filters, saved places, hidden groups/messages, group cleared timestamp, seen timestamps. Synced: profile, likes/matches/messages, groups/members/messages, blocks/reports. Saved places/hidden/seen should sync before multi-device beta (decision).
Fonts: DM Sans body/UI and DM Serif Display headings actually used in CSS.
No service-role/secret in frontend (comment mentions term only).
