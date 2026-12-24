# Changelog
## ?v=14 — 2026-12-24
Stage 4 languages 5: English, Polski, O'zbekcha, Русский, Українська. Settings → Language picker (native names, check on current), persisted on device (chanceV2Language; no profile language field exists, no SQL), applies immediately to all screens/sheets/toasts/errors/empty states/registration/filters/groups/places UI/chat/voice/settings/edit, aria-labels/placeholders/titles, dynamic counts/names patterns, common server errors. User content, group/place names unchanged (DOM pass skips user-content subtrees). Dates/times use language locale with Europe/Warsaw timezone. i18n.js dictionary 420 rows + 32 patterns; coverage audit 314 extracted UI strings, 0 real missing.
## ?v=13 — 2026-12-24
Voice send fix after SQL008 Success but group voice failed with generic error: recorder mime normalized to base type everywhere (blob type + upload contentType, audio/x-m4a→audio/mp4), exact safe stage/code/message now shown in UI and console ([Chance voice] upload|send) instead of "check connection". supabase-009-voice-fix.sql prepared (run needed): bucket allowlist audio/* so codec parameters cannot mismatch, can_access_voice_path explicit-uid overload with storage policies passing auth.uid() explicitly, send RPCs pass uid explicitly to member/participant helpers, grants re-asserted, PostgREST schema reload notified. Security model unchanged.
## ?v=12 — 2026-12-24
Stage 3 voice messages: mic in match + group composer (chat + stays Date place only), tap record with permission, red dot/timer/live waveform, Cancel, stop to preview play, Send voice, max 2:00 with warning at 1:50 and auto-stop, Safari mp4 mime fallback, voice bubble play/pause + waveform progress + duration + 1/1.5/2x speed, signed-URL playback from private bucket, realtime, long-press Delete for everyone (own) cleans storage, mic-denied/unsupported/upload-fail retry states. supabase-008-voice.sql prepared, NOT run: private voice-messages bucket, path-scoped storage RLS (match/group participants only), message_type/kind voice shape constraints, send_voice_message/send_group_voice RPCs validating participant/member/block/ended/duration/path. Frontend graceful before SQL008 (fallback selects; send explains not switched on, keeps recording for retry).
## ?v=8 — 2026-12-24
Places Send nowrap; Places load error retry; photo chunk failure guard; delete-account storage cleanup; Supabase JS pinned 2.121.0; engineering docs; SQL006 prepared not run.
## ?v=7 — Places 175 exactly, lazy catalogue/photos, commit 33baac7.
## ?v=6 — deep logic/security audit fixes, SQL005, commit 5c4e6b7.
## ?v=5 — editorial design + button audit.
## ?v=9 — 2026-12-24
Swipe permission fix: swipe_profile RPC preferred, insert/update-columns fallback; supabase-007 prepared.
## ?v=10 — 2026-12-24
iPhone chat keyboard fix: chat fixed to visual viewport (offsetTop tracked), body scroll lock in chat, composer pinned above keyboard, sheets follow visual viewport.
## ?v=11 — 2026-12-24
Places/people Filters sheet: footer pinned bottom (flex column, inner scroll only), no sticky overlap over Budget chips. Place Budget/Distance/When/How long defaults no longer preselected: no selection means any, Clear resets to none, tapping selected chip deselects.
