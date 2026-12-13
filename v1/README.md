# Chance Version 1 (frontend only)

Clean new Chance build, separate from live Chance2. Nothing here is
pushed to GitHub and nothing connects to Supabase yet.

## Files (flat, GitHub Pages ready)
- `index.html` — all screens
- `style.css` — peach/cream/terracotta theme, light + warm dark mode
- `data.js` — example data layer with TODO markers for Supabase
- `app.js` — all local interactions

## Included
- Welcome, Login, Sign up (Back link at top of forms)
- Create profile: language, name, age, Man/Woman/Other, location search
  field (any city, exact location never shown), own photo upload preview
  or initials, grouped hobby chips, studies/work, looking for.
  Nothing preselected; validation requires explicit choices.
- Main bar only: Home, Groups, Matches. Settings behind the avatar
  circle top-right.
- Home: example profile cards (initials, no stock faces), like/pass,
  block, report.
- Groups (no map): My groups, For your interests, Other groups.
  Public Join / Private Request. Joined group opens group chat.
- Matches: matches + messages together, tap a match to chat, back arrow,
  send message locally.
- Voice messages in BOTH match chat and group chat: mic button next to
  the message input, tap to record (red dot, timer, animated waveform,
  Cancel / Send voice), max 2:00 with warning near the end, real
  recording via MediaRecorder/getUserMedia when available, kind
  fallback if permission is denied (nothing fake-sent), voice bubbles
  with play/pause, waveform fill, duration and 1x/1.5x/2x speed.
  Example voice bubbles in Anna match chat and Sunday football group
  chat (labelled example; plays a short sample tone, not a real voice).
  Settings toggle turns voice messages on/off (mic disabled when off).
  Recordings are local-only until Supabase Storage is connected.
- Settings: edit profile, language, dark mode, snooze with duration
  chips + snoozed screen with Wake up, log out, delete account
  (two confirmations).
- Profile/settings/state saved in localStorage on the device.

## Intentionally left for later
- Supabase: real auth, profile saving, photo upload to bucket,
  real profiles/likes/matches/messages, groups tables, block/report
  inserts, snooze/delete on server, email verification redirects.
- Version 2+: call links, music taste, filter circles,
  prompts like-with-comment, scam warning.
- Version 3+: 70/30 algorithm, spotlight, Chance Match, verified badge.
- Full app translation (language choice is saved, UI stays English).

## Untested / honest limits
- Not tested against Supabase (by design — no backend calls).
- Not pushed to GitHub; live Chance2 untouched.
- Example profiles/groups/matches are illustration only.
- Photo preview is local (data URL in localStorage); large photos may
  exceed localStorage limits — real upload comes with Supabase Storage.
- Voice recording not tested on a real device microphone in this
  environment; browser permission/format support varies (Safari vs
  Chrome). Long recordings stored as data URLs may exceed localStorage.

## Welcome / registration update
Compared with Chance2's registration page and added what V1 was missing:
heart+infinity logo mark with "chance." wordmark, big peach hero panel with
"Where connections become endless." headline and footer on welcome/login/
signup/forgot-password (stacked on phone, two columns on wider screens),
"Welcome to Chance / Your next chapter starts here", Get Started /
I Already Have an Account, 18+ and safety line, First Name + Confirm
Password on signup with the Chance2 password rule (8+, uppercase, lowercase,
number), Show/Hide password toggles, Remember Me + Forgot Password with a
reset-password screen, input focus rings, and a stepped profile form
(1 Basic Info, 2 Your Photo, 3 About Me with bio, 4 Interests, 5 Review)
with progress bar and a live review preview. First name from signup is
carried into the profile form. Still local/example data only; no real
reset email is sent until Supabase is connected.

## Who are you looking for? (feed filter)
Registration/create-profile now asks "Who are you looking for?" with
tappable Men / Women / Others chips — choose one or more, at least one
required, nothing preselected. This is separate from "What I'm looking
for" (Something real / Dates / New people / Chat first). The Home feed
filters strictly by this choice (Women only = no men, no Others; never
his own profile; never filled with wrong-gender profiles). Example
profiles include Man, Woman and Other (Alex). Settings has the same
chips and the feed updates immediately. Empty feed explains the choice
and offers Change in Settings / See examples again. Saved profiles
from before this field existed are asked to choose in Settings before
any feed is shown (no default to all). Choice persists in localStorage
and shows in the profile review preview and Settings summary.
