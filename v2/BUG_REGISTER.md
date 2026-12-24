# Bug Register
## Confirmed fixed this session
- P2 Places Send to… wrapped two lines desktop. Fix nowrap + flex ratio. Regression static test.
- P2 Places catalogue load failure left skeleton/toast loop, no retry. Fix placesLoadError + Try again. Regression test.
- P2 Photo chunk failure could retry repeatedly on renders. Fix failed-kind set until Places retry.
- P1 Delete account copy promised photos deleted while RPC only deletes profile cascade, storage/auth survive. Fix frontend own-folder storage cleanup before RPC; auth row remains BLOCKED server step.
- SECURITY RISK Supabase CDN floating @2. Fix pin exact 2.121.0 (version resolved live 2026-12-24). SRI not added: jsDelivr warns dynamic minified file, do not use SRI; self-host/vendor is future option.
## Security risk prepared migration, not run
- Profiles insert may self-set verified=true: SQL005 revoked update only. SQL006 revokes insert(verified), adds report moderation status/indexes, revokes report update. Approval required.
## Missing capability
- Report moderation operation/roles/appeals; live verification process; notifications; voice; complete auth deletion; analytics.
## Suspected/blocked
- Actual Supabase schema/RLS/storage may differ from SQL files; no schema dump/admin access in session. BLOCKED.
- Browser E2E/screenshots unavailable in VM. BLOCKED.
- Public profile-photos bucket: photos may be URL-accessible; privacy decision required.
## Previously fixed
See chance-v2-logic-audit-2026-12-24.md and regression.test.js 25/25.
- P1 Swipe Like/Pass "permission denied for table user_likes" (phone screenshot 2026-12-24). Root cause: SQL005 revoked table UPDATE, granted update(is_like,like_message); PostgREST upsert DO UPDATE sets liker_id/liked_id too. Fix ?v=9: saveSwipe() prefers swipe_profile RPC (supabase-007, not run yet), falls back to insert + on 23505 update(is_like,like_message) so it works before SQL007. likeBack same path. Regression 29/29.
- P1 iPhone chat composer at top under browser bar, keyboard bottom, black void (screenshot 2026-12-24). Root cause: chat in normal flow height:var(--vvh), no visualViewport offsetTop tracking, no body scroll lock; iOS scrolled document to focused composer, header/messages off-screen. Fix ?v=10: .chat position:fixed top:var(--vvt) height:var(--vvh), vv resize+scroll listeners, body.chat-open scroll lock, kb-open composer margin, 16px textarea (no auto-zoom), focus/blur settle + scrollChat, sheets follow visual viewport. Regression CSS/logic assertions; real iPhone retest still needed.
- P2 Places Filters iPhone: Clear all/Show places sticky footer overlapped middle content, Budget chips scrolled behind it; Any distance/Any time preselected. Root cause: openSheet wraps html in outer .sheet-scroll, footer sticky inside that scroll region. Fix ?v=11: .sheet flex column max-height visual viewport, has-foot sheets outer non-scrolling, inner .sheet-scroll only scroll area with bottom padding, footer static flex:none pinned with background/border/safe-area. People Filters same pattern. Place single-choice defaults null (no selection = any), legacy "any" normalized, Clear/deselect to none. Regression tests added.

- Voice send failed after SQL008 Success (group zdfsev, 2026-12-24): generic error hid cause. ?v=13 normalizes mime + surfaces exact stage/code/message; SQL009 (audio/* bucket, explicit-uid path helper/policies/RPC helpers) prepared, awaiting founder run + retest.

- P1 Second picture could not upload (iPhone, 2026-12-24, SQL010 Success). Causes fixed ?v=16: old duplicate rows all slot/position 0 hid photos and occupied main; avatar-only main had no profile_photos row so adding slot 1 promoted it to avatar and emptied main; catch deleted uploaded file even after row insert leaving broken row; generic error hid stage; iOS hidden file input + HEIC type rejection. Fix normalizePhotoSlots, ensureMainPhotoRow, avatar sync slot0 only, exact stage/code toast + console, visually-hidden input, HEIC accept. SQL011 renumbers slots server-side. Regression 84/84.

- P1 Any-picture upload rejected on iPhone (screenshot 2026-12-24, 3 photos saved then "Choose a JPG, PNG or WebP"). Root cause: MIME allowlist of 5 types rejected iPhone variants (heic-sequence/AVIF/empty type) before decode; slot label pill centred over face. Fix ?v=17: accept image/*, any image type/extension, createImageBitmap EXIF orientation + Image fallback, normalize JPEG max2400 (EXIF stripped), HEIC native-fail fallback heic2any 0.0.4 lazy pinned cdnjs, exact format error, 25MB limit, slot label bottom-left small pill. Regression added.
- P2 Flagship originals over 25 MB rejected (founder question 2026-12-24). Fix ?v=18: 100MB client limit, header-dimension parse + createImageBitmap resize during decode (max 2400px, 240MP cap), adaptive JPEG under 2MB, exact size/MP errors, SQL012 bucket cap prepared. Regression 101/101.
